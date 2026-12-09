# Инструкция для нового чата — «Сад букв» / Learn Arabic Game

Проект: «Сад букв» — детская PWA для изучения арабского алфавита (фусха), мусульманский контекст, возраст 3–12 лет.

GitHub: https://github.com/ismail-sketch/learn-arabic-game  Ветка: `main`
Vercel: https://learn-arabic-game.vercel.app/  → `/api/health`, `/api/auth`, `/api/family-state`, `/api/words`, `/api/word-images`
GitHub Pages: https://ismail-sketch.github.io/learn-arabic-game/
Supabase: проект `zkqskpdrxymtzmovuurr`, публичный бакет `learning-media`

## Окружение
- Windows, PowerShell. Рабочая папка: `D:\Web\Games_with_AI` (git-репозиторий).
- Node v24, npm 11. Сборка: `npm run build` (= `tsc --noEmit && vite build`). Дев-сервер: `npm run dev -- --port 5173` (запускать в фоне; иногда фоновый процесс отваливается — просто перезапустить).
- Chrome: `C:\Program Files\Google\Chrome\Application\chrome.exe` (для headless-проверок).
- Временная папка для файлов: `C:\Users\Komplugansk\AppData\Local\Temp\opencode`.

## Правила работы (обязательно)
1. Первый шаг — `git status --short --branch`. Ожидается чистое дерево и `main...origin/main`.
2. Перед завершением этапа — `npm run build` (должен пройти без ошибок).
3. После успешной сборки — отдельный `git commit` с осмысленным сообщением (`feat:`, `fix:`, `chore:`).
4. Затем `git push origin main`. В ответе сообщить номер коммита.
5. Не сбрасывать и не удалять существующие изменения. Секреты не просить в чат.
6. Ручные шаги в Vercel/Supabase объяснять коротко и безопасно: идемпотентные SQL-скрипты в `supabase/schema.sql`, без секретов в репозитории.
7. Отвечать по-русски, кратко и по делу. Эмодзи в тексте — по минимуму.

## Архитектура
React 18 + TypeScript + Vite + vite-plugin-pwa + React Router (`HashRouter`). Схема: PWA → Vercel API → Supabase (Auth/Database/Storage). Фронтенд НИКОГДА не обращается к Supabase напрямую; service role key хранится только в env Vercel (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`).

`apiUrl()` в `src/data/api.ts` направляет `/api/*` на `https://learn-arabic-game.vercel.app`, если приложение открыто с `github.io`; иначе — относительные пути. `apiFetchOptions = { credentials: 'include' }` — cookie-сессия `sad_auth`.

PWA: `registerType: 'prompt'`, кнопка «Обновить приложение» чистит Cache Storage, localStorage не трогает. Иконки: SVG-фавиконка + PNG 192/512/maskable в `public/icons/` + apple-touch-icon. Базовый путь сборки: `/learn-arabic-game/` на GitHub Pages, `/` на Vercel (`VERCEL` env).

## Ключевые файлы (актуально на коммит 600a857)
- `src/App.tsx` — маршруты, `SessionBar`, `PlayerLevelBar`, `ProtectedRoutes` (без сессии → `/auth`).
- `src/main.tsx` — `AuthProvider` + `AppProvider` + `HashRouter`, `registerSW({ immediate: false })`.
- `src/state/AuthState.tsx` — сессия. `src/state/AppState.tsx` — игровое состояние, изоляция по семье, очередь синхронизации.
- `src/data/storage.ts` — localStorage-репозиторий; ключ семьи `sad-bukv:family:<familyId>`, старый `sad-bukv:v2` не удалять.
- `src/data/auth.ts`, `familySync.ts`, `api.ts` — клиент API, синхронизация семьи.
- `src/data/letters.ts` — 28 букв: `id, char, nameAr, nameRu, soundRu, ttsName, ttsSound, dotCount, dotSide, order, family, word, wordRu, wordEmoji, ttsWord`.
- `src/data/letterShapes.ts` — точные SVG-контуры 28 букв из Noto Naskh Arabic (SIL OFL), viewBox 320×320, `letterShapes[id].outline`; сгенерировано, руками не править без новой генерации.
- `src/data/wordImages.ts` — загруженные картинки: публичный список + загрузка/удаление через `/api/word-images`, кэш в localStorage `sad-bukv:word-images:v1`, хук `useWordImages()`.
- `src/data/sharedWords.ts` — общие слова приложения (Supabase `learning_words`), кэш `sad-bukv:shared-words:v1`, хуки `useSharedWords`, функции `addSharedWord/deleteSharedWord/loadSharedWords`.
- `src/data/wordEmojis.ts` — общий набор эмодзи для картинок слов.
- `src/data/i18n.ts` — строки RU/AR (интерфейс, ошибки, подсказки).
- `src/lib/trace.ts` — обводка: маска буквы, `evaluateTrace`, `traceRules`, `isTraceSuccess`, `remaining`.
- `src/lib/words.ts` — `normalizeArabic`, `sameArabicWord` (проверка дублей с игнорированием огласовок).
- `src/lib/audio.ts` — записи из `public/audio/`, fallback на TTS; `hasRecording(key)`, manifest.
- `src/lib/review.ts`, `useSpeak.ts`.
- `src/lessons/TraceLetter.tsx`, `ListenTap.tsx`, `ReadWord.tsx`.
- `src/screens/*` — Profiles, Garden, Lesson, Review, WordGame, Settings, Auth, PasswordSetup, Admin.
- `src/screens/AdminScreen.tsx` + `src/screens/admin/{AdminOverview,AdminRequests,AdminWords}.tsx` — панель админа.
- `src/components/*` — Sun, Plant, BedScene, ParentGate, SpeakerButton, BigButton, WordIllustration, LetterText.
- `api/*.ts` — `auth`, `family-state`, `words`, `word-images`, `health`.
- `supabase/schema.sql` — полная идемпотентная схема (выполняется вручную в SQL Editor).
- `src/data/content.ts` — остаточный неиспользуемый файл (`starterWords`), можно удалить позже.

## Модель доступа и синхронизации
- Регистрация только по заявке + одобрение админом. Роли проверяются на сервере (`requireAdmin` в каждом API).
- Роли: `parent` (своя семья) и `admin`. Детская часть — после авторизации семьи.
- localStorage: `sad-bukv:family:<familyId>` + `sad-bukv:sync` (localChangedAt/lastSyncedAt). Старый `sad-bukv:v2` не удалять.
- Сервер приоритетнее, если не старше локального; сохранение через очередь; повторная отправка по online/visibilitychange; без подтверждённой связи push не делать.

## Контент и данные
- **28 встроенных букв**: текст в `src/data/letters.ts`, контуры в `src/data/letterShapes.ts`. У каждой — слово-пример (`word/wordRu/wordEmoji`).
- **Картинки слов — два уровня:**
  - `word` — публичные иллюстрации встроенных слов, публикует админ; таблица `public.word_images` (key, url, path). Кэш `sad-bukv:word-images:v1`, хук `useWordImages()`.
  - `family` — картинки своих слов семьи, URL хранится в самом слове (`CustomWord.imageUrl`). Удалять можно только файлы своей семьи (префикс `word-images/family/<familyId>/`).
- **Общие слова приложения** (`learning_words`): добавляет/удаляет админ через `/api/words` POST; scope=status='published' видны всем семьям. Кэш `sad-bukv:shared-words:v1`. Эмодзи — колонка `emoji` (добавлена миграцией).
- **Свои слова семьи** (`CustomWord`): родитель добавляет в Настройках. `emoji` — запасная картинка, `imageUrl` — загруженный файл.
- **Дубликаты**: при добавлении (админ и родитель) слово сверяется со всеми источниками (встроенные, общие, свои) через `sameArabicWord` — игнорируются огласовки: `أَسَد` = `اسد`, `مَدْرَسَة` = `مدرسة`. Сервер дополнительно отвечает 409 `duplicate`.
- **Игра «Слова»** (`WordGameScreen`): очередь из 8 слов. Сначала свои слова семьи (гарантированно), затем общие слова приложения, затем встроенные. Картинка: `imageUrl` своего слова → загруженная `word`-картинка → SVG/эмодзи.

## Что реализовано (недавние коммиты)
- `600a857` — переработана админ-панель: 3 раздела (Обзор / Заявки / Словарь), боковое меню на десктопе, вкладки на мобильном, фильтры и поиск слов. Код разбит на `src/screens/admin/*`.
- `3dcaf94` — общие слова приложения + проверка дублей (админ и родитель).
- `6b834aa` — загружаемые картинки слов в админке и настройках (PNG/JPG/WebP до 2 МБ через `/api/word-images`).
- `3e61d6a` — PNG-иконки PWA (192/512/maskable + apple-touch-icon).
- `59cecbf` — обводка буквы засчитывается только при полной обводке (coverage=1 на всех дорожках), непройденные точки подсвечиваются.
- `54ec87a` — точные контуры 28 букв из Noto Naskh для обводки.

## Ручные шаги в Supabase (важно!)
Схема в `supabase/schema.sql` идемпотентна. Откройте Supabase → SQL Editor → вставьте весь файл → Run. Это создаёт: `learning_words` (с колонкой `emoji`), `word_images`, `families`, `family_members`, `registration_requests`, `family_app_state`, RLS-политики, публичный бакет `learning-media`. Повторный запуск безопасен (`if not exists`, `add column if not exists`). Без этого: загрузка общих картинок и добавление слов дают ошибки с подсказкой «примените schema.sql».

## Незавершённые задачи (backlog)
1. Миграция `sad-bukv:v2` → аккаунт семьи по подтверждению.
2. Админ-редактор аудио: загрузка MP3 через Vercel API в Supabase Storage, привязка к буквам/словам, замена/удаление, fallback на текущие файлы и TTS.
3. Полноценный офлайн + APK (Capacitor/WebView, нативное хранилище).
4. Rate limit повторных писем (Supabase email) + обратный отсчёт.
5. Настройка SMTP в Supabase.
6. Удалить остаточный `src/data/content.ts` (не импортируется).

## Ограничения контента (строго)
- Без изображений людей; животные — только силуэтами без глаз/рта/носа/мимики; без персонажей с лицами; без музыки.
- Священные тексты не использовать как игровые предметы/награды; религиозный контент — только после ручной проверки.
- Голосовые записи заменяемы; браузерный TTS — временный fallback.
- Возрастные дорожки: sprout 3–4 (Росточек/برعم), flower 5–6 (Цветочек/زهرة), tree 7–9 (Деревце/شجرة).

## Тестирование и проверка
- Дев-сервер: `npm run dev -- --port 5173` (в фоне). Страницы открывать во встроенном браузере (`tools.browser`).
- Headless-проверки: Chrome `--headless=new --dump-dom` / `--screenshot` для замеров размеров и сетки. Временные preview-страницы (`*.html` + `*-preview.tsx` в корне) создавать и удалять перед коммитом.
- Обводка букв: диспатчить `PointerEvent` на `.trace-svg`, сэмплируя путь через `getPointAtLength` контура; проверять `coverage=1` и `isTraceSuccess` для всех 28 букв × 3 дорожки.
- Поиск/дубликаты слов: вводить в форму, проверять подсказку `.field-error` / `.field-ok`.
- Перед коммитом: `git status --short` — убедиться, что временные файлы удалены, `dist/` и `node_modules/` в `.gitignore`.

## Текущее состояние
- Ветка: `main`, синхронизировано с `origin/main`. Дерево чистое. Последний коммит: `600a857 feat: redesign admin panel with sections and responsive layout`.
- `HANDOFF-new-chat.md` (этот файл) — не коммитить; удалить после переноса контекста.