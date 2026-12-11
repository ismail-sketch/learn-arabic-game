import { useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp, useActiveProfile } from '../state/AppState'
import type { CustomWord } from '../types'
import { letters } from '../data/letters'
import { strings } from '../data/i18n'
import { WORD_EMOJIS } from '../data/wordEmojis'
import { loadSharedWords } from '../data/sharedWords'
import { sameArabicWord } from '../lib/words'
import {
  deleteWordImage,
  readImageFile,
  uploadWordImage,
  wordImagePath
} from '../data/wordImages'
import { BigButton } from '../components/BigButton'
import { WordIllustration } from '../components/WordIllustration'

const EMOJIS = WORD_EMOJIS

export function SettingsScreen() {
  const navigate = useNavigate()
  const {
    state,
    updateSettings,
    removeProfile,
    resetProgress,
    addCustomWord,
    setCustomWordImage,
    removeCustomWord,
    addCustomReading,
    removeCustomReading
  } = useApp()
  const profile = useActiveProfile()
  const t = strings[state.settings.uiLang]
  const s = state.settings

  const [word, setWord] = useState('')
  const [meaning, setMeaning] = useState('')
  const [emoji, setEmoji] = useState(EMOJIS[0])
  /** Выбранный файл ещё не загружен: отправим вместе с добавлением слова. */
  const [formImage, setFormImage] = useState<string | null>(null)
  const [imageBusy, setImageBusy] = useState(false)
  const [imageError, setImageError] = useState('')
  const [wordError, setWordError] = useState('')
  const [wordNotice, setWordNotice] = useState('')
  const [rowBusyId, setRowBusyId] = useState<string | null>(null)

  const [reading, setReading] = useState('')
  const [translit, setTranslit] = useState('')
  const [readingError, setReadingError] = useState('')
  const [readingNotice, setReadingNotice] = useState('')

  const fileInput = useRef<HTMLInputElement | null>(null)
  /** 'form' — картинка для нового слова, иначе id слова из списка. */
  const fileTarget = useRef<string | null>(null)

  function imageErrorText(error: unknown): string {
    const message = error instanceof Error ? error.message : ''
    if (message === 'too-large') return t.imageTooLarge
    if (message === 'unsupported') return t.imageUnsupported
    return t.imageUploadFailed
  }

  function requestFile(target: string) {
    setImageError('')
    fileTarget.current = target
    fileInput.current?.click()
  }

  async function onFileChosen(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    const target = fileTarget.current
    e.target.value = ''
    fileTarget.current = null
    if (!file || !target) return

    if (target === 'form') {
      try {
        setFormImage(await readImageFile(file))
      } catch (error) {
        setImageError(imageErrorText(error))
      }
      return
    }

    setRowBusyId(target)
    try {
      const dataUrl = await readImageFile(file)
      const uploaded = await uploadWordImage('family', target, dataUrl)
      const previous = state.customWords.find((w) => w.id === target)?.imageUrl
      setCustomWordImage(target, uploaded.url)
      // Старый файл больше не нужен — убираем его из хранилища.
      if (previous && previous !== uploaded.url) {
        void deleteWordImage('family', { path: wordImagePath(previous) ?? undefined }).catch(() => undefined)
      }
    } catch (error) {
      setImageError(imageErrorText(error))
    } finally {
      setRowBusyId(null)
    }
  }

  async function clearWordImage(item: CustomWord) {
    setRowBusyId(item.id)
    setImageError('')
    try {
      await deleteWordImage('family', { path: wordImagePath(item.imageUrl) ?? undefined })
    } catch {
      // Файл мог уже исчезнуть: ссылку всё равно убираем.
    } finally {
      setRowBusyId(null)
    }
    setCustomWordImage(item.id, '')
  }

  function deleteWord(item: CustomWord) {
    if (item.imageUrl) {
      void deleteWordImage('family', { path: wordImagePath(item.imageUrl) ?? undefined }).catch(() => undefined)
    }
    removeCustomWord(item.id)
  }

  async function submitWord(e: FormEvent) {
    e.preventDefault()
    const nextWord = word.trim()
    if (!nextWord) return

    // Дубликатом считается совпадение с любым из источников: встроенные слова,
    // общие слова приложения или уже добавленные слова этой семьи.
    const shared = await loadSharedWords()
    const existing = [
      ...letters.map((l) => ({ word: l.word, meaning: l.wordRu })),
      ...shared.map((w) => ({ word: w.arabic, meaning: w.meaningRu })),
      ...state.customWords.map((w) => ({ word: w.word, meaning: w.meaning }))
    ]
    const duplicate = existing.find((item) => sameArabicWord(item.word, nextWord))
    if (duplicate) {
      setWordError(`${t.wordExists}: ${duplicate.word} — ${duplicate.meaning}`)
      setWordNotice('')
      return
    }
    setWordError('')

    let imageUrl: string | undefined
    if (formImage) {
      setImageBusy(true)
      setImageError('')
      try {
        const key = `w${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
        const uploaded = await uploadWordImage('family', key, formImage)
        imageUrl = uploaded.url
      } catch (error) {
        setImageError(imageErrorText(error))
      } finally {
        setImageBusy(false)
      }
    }

    addCustomWord(nextWord, meaning.trim(), emoji, imageUrl)
    setWord('')
    setMeaning('')
    setFormImage(null)
    setWordError('')
    setWordNotice(`${t.wordSaved}: ${nextWord}`)
  }

  function submitReading(e: FormEvent) {
    e.preventDefault()
    const nextArabic = reading.trim()
    const nextTranslit = translit.trim()
    if (!nextArabic || !nextTranslit) return
    const exists = state.customReadings.some((r) => r.arabic === nextArabic)
    if (exists) {
      setReadingError(t.readingExists)
      setReadingNotice('')
      return
    }
    setReadingError('')
    addCustomReading(nextArabic, nextTranslit)
    setReading('')
    setTranslit('')
    setReadingNotice(`${t.readingSaved}: ${nextArabic}`)
  }

  async function refreshApp() {
    if (!window.confirm(`${t.refreshApp}?\n${t.refreshAppHint}`)) return
    try {
      if ('caches' in window) {
        const names = await caches.keys()
        await Promise.all(names.map((name) => caches.delete(name)))
      }
      if ('serviceWorker' in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations()
        await Promise.all(registrations.map((registration) => registration.update()))
      }
    } finally {
      // localStorage не очищаем: там находятся прогресс и локальная копия семьи.
      window.location.reload()
    }
  }

  return (
    <div className="screen settings">
      <header className="lesson__head">
        <button className="back" type="button" onClick={() => navigate(-1)}>
          ←
        </button>
        <h1 className="settings__title">{t.settings}</h1>
        <div className="lesson__spacer" />
      </header>

      <section className="card">
        <div className="setting-row">
          <span className="setting-row__label">{t.interfaceLang}</span>
          <div className="segmented">
            <button
              className={s.uiLang === 'ru' ? 'seg seg--active' : 'seg'}
              type="button"
              onClick={() => updateSettings({ uiLang: 'ru' })}
            >
              Русский
            </button>
            <button
              className={s.uiLang === 'ar' ? 'seg seg--active' : 'seg'}
              type="button"
              onClick={() => updateSettings({ uiLang: 'ar' })}
            >
              العربية
            </button>
          </div>
        </div>

        <div className="setting-row">
          <span className="setting-row__label">
            {t.sunFace}
            <small className="setting-row__hint">{t.sunFaceHint}</small>
          </span>
          <button
            type="button"
            className={`switch ${s.sunFace ? 'switch--on' : ''}`}
            onClick={() => updateSettings({ sunFace: !s.sunFace })}
            aria-pressed={s.sunFace}
          >
            <span className="switch__knob" />
          </button>
        </div>

        <div className="setting-row">
          <span className="setting-row__label">{s.muted ? t.audioOff : t.audioOn}</span>
          <button
            type="button"
            className={`switch ${!s.muted ? 'switch--on' : ''}`}
            onClick={() => updateSettings({ muted: !s.muted })}
            aria-pressed={!s.muted}
          >
            <span className="switch__knob" />
          </button>
        </div>
      </section>

      <section className="card">
        <h2 className="card__title">{t.myWords}</h2>
        <input
          ref={fileInput}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="visually-hidden"
          onChange={(e) => void onFileChosen(e)}
        />
        <form className="word-form" onSubmit={(e) => void submitWord(e)}>
          <label className="field">
            <span>{t.wordField}</span>
            <input
              value={word}
              onChange={(e) => {
                setWord(e.target.value)
                setWordError('')
                setWordNotice('')
              }}
              placeholder="بَيْت"
              lang="ar"
              dir="rtl"
            />
          </label>
          <label className="field">
            <span>{t.meaningField}</span>
            <input
              value={meaning}
              onChange={(e) => setMeaning(e.target.value)}
              placeholder="дом"
            />
          </label>
          <div className="field">
            <span>{t.emojiField}</span>
            <div className="emoji-picker">
              {EMOJIS.map((e) => (
                <button
                  key={e}
                  type="button"
                  className={`emoji-pick ${emoji === e ? 'emoji-pick--active' : ''}`}
                  onClick={() => setEmoji(e)}
                >
                  {e}
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <span>{t.pictureField}</span>
            <div className="image-field">
              {formImage ? (
                <img className="image-field__preview" src={formImage} alt="" />
              ) : (
                <span className="image-field__empty">🖼️</span>
              )}
              <div className="image-field__actions">
                <BigButton
                  type="button"
                  variant="soft"
                  disabled={imageBusy}
                  onClick={() => requestFile('form')}
                >
                  {formImage ? t.changeImage : t.uploadImage}
                </BigButton>
                {formImage && (
                  <button
                    type="button"
                    className="danger"
                    onClick={() => setFormImage(null)}
                    aria-label={t.removeImage}
                  >
                    ✕
                  </button>
                )}
              </div>
            </div>
            {imageBusy && <small className="muted">{t.imageUploading}</small>}
          </div>
          {wordError && <p className="field-error">{wordError}</p>}
          {wordNotice && <p className="field-ok">{wordNotice}</p>}
          {imageError && <p className="field-error">{imageError}</p>}
          <BigButton type="submit" full disabled={imageBusy}>
            ＋ {t.addWord}
          </BigButton>
        </form>

        <ul className="word-list">
          {state.customWords.length === 0 && <li className="muted">{t.emptyWords}</li>}
          {state.customWords.map((w) => (
            <li key={w.id} className="word-list__item">
              <span className="word-list__picture">
                <WordIllustration
                  wordId={w.id}
                  label={w.meaning}
                  imageUrl={w.imageUrl}
                  emoji={w.emoji}
                />
              </span>
              <span className="word-list__word lat" lang="ar" dir="rtl">
                {w.word}
              </span>
              <span className="word-list__meaning">{w.meaning}</span>
              <button
                type="button"
                className="icon-btn"
                disabled={rowBusyId === w.id}
                onClick={() => requestFile(w.id)}
                aria-label={w.imageUrl ? t.changeImage : t.uploadImage}
                title={w.imageUrl ? t.changeImage : t.uploadImage}
              >
                {rowBusyId === w.id ? '…' : '📷'}
              </button>
              {w.imageUrl && (
                <button
                  type="button"
                  className="icon-btn icon-btn--danger"
                  disabled={rowBusyId === w.id}
                  onClick={() => void clearWordImage(w)}
                  aria-label={t.removeImage}
                  title={t.removeImage}
                >
                  🚫
                </button>
              )}
              <button
                type="button"
                className="danger"
                onClick={() => deleteWord(w)}
                aria-label={t.remove}
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="card">
        <h2 className="card__title">{t.myReadings}</h2>
        <form className="word-form" onSubmit={(e) => void submitReading(e)}>
          <label className="field">
            <span>{t.readingArabicField}</span>
            <input
              value={reading}
              onChange={(e) => {
                setReading(e.target.value)
                setReadingError('')
                setReadingNotice('')
              }}
              placeholder="بَمَ"
              lang="ar"
              dir="rtl"
            />
          </label>
          <label className="field">
            <span>{t.readingTranslitField}</span>
            <input
              value={translit}
              onChange={(e) => {
                setTranslit(e.target.value)
                setReadingError('')
                setReadingNotice('')
              }}
              placeholder="бама"
            />
          </label>
          {readingError && <p className="field-error">{readingError}</p>}
          {readingNotice && <p className="field-ok">{readingNotice}</p>}
          <BigButton type="submit" full>
            ＋ {t.addReading}
          </BigButton>
        </form>

        <ul className="word-list">
          {state.customReadings.length === 0 && <li className="muted">{t.emptyReadings}</li>}
          {state.customReadings.map((r) => (
            <li key={r.id} className="word-list__item">
              <span className="word-list__word lat" lang="ar" dir="rtl">
                {r.arabic}
              </span>
              <span className="word-list__meaning">{r.translit}</span>
              <button
                type="button"
                className="danger"
                onClick={() => removeCustomReading(r.id)}
                aria-label={t.remove}
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="card">
        <h2 className="card__title">{t.whoPlays}</h2>
        <ul className="profile-list">
          {state.profiles.map((p) => (
            <li key={p.id} className="profile-list__item">
              <span className="profile-list__avatar">{p.avatar}</span>
              <span className="profile-list__name">{p.name}</span>
              <span className="profile-list__track">{strings[s.uiLang][p.track]}</span>
              <button
                type="button"
                className="danger"
                onClick={() => {
                  if (window.confirm(t.confirmDelete)) removeProfile(p.id)
                }}
              >
                ✕
              </button>
            </li>
          ))}
          {state.profiles.length === 0 && <li className="muted">{t.noProfilesYet}</li>}
        </ul>
      </section>

      {profile && (
        <section className="card">
          <h2 className="card__title">{profile.name}</h2>
          <BigButton
            variant="ghost"
            full
            onClick={() => {
              if (window.confirm(t.resetConfirm)) resetProgress()
            }}
          >
            {t.resetProgress}
          </BigButton>
        </section>
      )}

      <section className="card settings__refresh">
        <h2 className="card__title">{t.refreshApp}</h2>
        <p className="muted">{t.refreshAppHint}</p>
        <BigButton variant="soft" full onClick={() => void refreshApp()}>
          {t.refreshApp}
        </BigButton>
      </section>

      <p className="settings__about lat">حديقة الحروف · Сад букв · v0.2</p>
    </div>
  )
}
