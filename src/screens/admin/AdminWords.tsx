import { useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { BigButton } from '../../components/BigButton'
import { WordIllustration } from '../../components/WordIllustration'
import { letters } from '../../data/letters'
import { WORD_EMOJIS } from '../../data/wordEmojis'
import { deleteWordImage, readImageFile, uploadWordImage, useWordImages } from '../../data/wordImages'
import { addSharedWord, deleteSharedWord, loadSharedWords, useSharedWords } from '../../data/sharedWords'
import { normalizeArabic, sameArabicWord } from '../../lib/words'

interface AdminWord {
  key: string
  word: string
  meaning: string
  emoji?: string
  builtIn: boolean
}

type Filter = 'all' | 'builtin' | 'custom' | 'image'

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'Все' },
  { id: 'image', label: 'Без картинки' },
  { id: 'builtin', label: 'Встроенные' },
  { id: 'custom', label: 'Добавленные' }
]

/** Словарь приложения: добавление слов, поиск и иллюстрации. */
export function AdminWords() {
  const wordImages = useWordImages()
  const sharedWords = useSharedWords()
  const wordFileInput = useRef<HTMLInputElement | null>(null)
  const wordFileKey = useRef<string | null>(null)

  const [newArabic, setNewArabic] = useState('')
  const [newMeaning, setNewMeaning] = useState('')
  const [newEmoji, setNewEmoji] = useState(WORD_EMOJIS[0])
  const [wordBusy, setWordBusy] = useState(false)
  const [wordError, setWordError] = useState('')
  const [wordNotice, setWordNotice] = useState('')
  const [imageError, setImageError] = useState('')
  const [imageBusy, setImageBusy] = useState<string | null>(null)

  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')

  const wordRows: AdminWord[] = [
    ...letters.map((letter) => ({
      key: letter.id,
      word: letter.word,
      meaning: letter.wordRu,
      builtIn: true
    })),
    ...sharedWords.map((item) => ({
      key: item.id,
      word: item.arabic,
      meaning: item.meaningRu,
      emoji: item.emoji,
      builtIn: false
    }))
  ]

  const counts: Record<Filter, number> = {
    all: wordRows.length,
    image: wordRows.filter((row) => !wordImages[row.key]).length,
    builtin: wordRows.filter((row) => row.builtIn).length,
    custom: wordRows.filter((row) => !row.builtIn).length
  }

  const visible = wordRows.filter((row) => {
    if (filter === 'builtin' && !row.builtIn) return false
    if (filter === 'custom' && row.builtIn) return false
    if (filter === 'image' && wordImages[row.key]) return false
    const needle = normalizeArabic(query)
    if (!needle) return true
    return (
      normalizeArabic(row.word).includes(needle) ||
      row.meaning.toLowerCase().includes(query.trim().toLowerCase())
    )
  })

  function pickWordImage(key: string) {
    setImageError('')
    wordFileKey.current = key
    wordFileInput.current?.click()
  }

  async function onWordFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    const key = wordFileKey.current
    e.target.value = ''
    wordFileKey.current = null
    if (!file || !key) return
    setImageBusy(key)
    setImageError('')
    try {
      const dataUrl = await readImageFile(file)
      await uploadWordImage('word', key, dataUrl)
    } catch (uploadError) {
      const message = uploadError instanceof Error ? uploadError.message : ''
      setImageError(
        message === 'too-large'
          ? 'Файл больше 2 МБ'
          : message === 'unsupported'
            ? 'Подходят PNG, JPG или WebP'
            : 'Не удалось загрузить картинку'
      )
    } finally {
      setImageBusy(null)
    }
  }

  async function resetWordImage(key: string) {
    setImageBusy(key)
    setImageError('')
    try {
      await deleteWordImage('word', { key })
    } catch {
      setImageError('Не удалось сбросить картинку')
    } finally {
      setImageBusy(null)
    }
  }

  async function submitWord(e: FormEvent) {
    e.preventDefault()
    const arabic = newArabic.trim()
    const meaning = newMeaning.trim()
    if (!arabic || !meaning) {
      setWordError('Заполните слово и его значение')
      return
    }
    const duplicate = wordRows.find((row) => sameArabicWord(row.word, arabic))
    if (duplicate) {
      setWordError(`Такое слово уже есть: ${duplicate.word} — ${duplicate.meaning}`)
      setWordNotice('')
      return
    }
    // Кто-то мог добавить слово в другой вкладке: сверяемся со свежим
    // списком. Окончательную проверку всё равно делает API.
    const fresh = await loadSharedWords()
    const freshDuplicate = fresh.find((row) => sameArabicWord(row.arabic, arabic))
    if (freshDuplicate) {
      setWordError(`Такое слово уже есть: ${freshDuplicate.arabic} — ${freshDuplicate.meaningRu}`)
      setWordNotice('')
      return
    }

    setWordBusy(true)
    setWordError('')
    setWordNotice('')
    try {
      await addSharedWord(arabic, meaning, newEmoji)
      setNewArabic('')
      setNewMeaning('')
      setWordNotice(`Слово добавлено: ${arabic} — ${meaning}`)
    } catch (addError) {
      const message = addError instanceof Error ? addError.message : ''
      setWordError(message === 'duplicate' ? 'Такое слово уже есть' : 'Не удалось добавить слово')
    } finally {
      setWordBusy(false)
    }
  }

  async function removeSharedWord(item: AdminWord) {
    if (!window.confirm(`Удалить слово «${item.word}» (${item.meaning})?`)) return
    setWordBusy(true)
    setWordError('')
    setWordNotice('')
    try {
      // Картинку слова убираем из хранилища, затем саму запись.
      if (wordImages[item.key]) {
        await deleteWordImage('word', { key: item.key }).catch(() => undefined)
      }
      await deleteSharedWord(item.key)
      setWordNotice(`Слово удалено: ${item.word}`)
    } catch {
      setWordError('Не удалось удалить слово')
    } finally {
      setWordBusy(false)
    }
  }

  return (
    <section className="admin-section">
      <header className="admin-section__head">
        <div>
          <h2 className="admin-section__title">Словарь приложения</h2>
          <p className="muted">
            {counts.all} слов: {counts.builtin} встроенных и {counts.custom} добавленных.
          </p>
        </div>
      </header>

      <div className="admin-words">
        <form className="admin-card admin-words__form word-form" onSubmit={(e) => void submitWord(e)}>
          <h3 className="admin-card__title">Новое слово</h3>
          <label className="field">
            <span>Слово (арабский)</span>
            <input
              value={newArabic}
              onChange={(e) => {
                setNewArabic(e.target.value)
                setWordError('')
                setWordNotice('')
              }}
              placeholder="بَيْت"
              lang="ar"
              dir="rtl"
            />
          </label>
          <label className="field">
            <span>Значение (русский)</span>
            <input
              value={newMeaning}
              onChange={(e) => {
                setNewMeaning(e.target.value)
                setWordError('')
                setWordNotice('')
              }}
              placeholder="дом"
            />
          </label>
          <div className="field">
            <span>Картинка-эмодзи</span>
            <div className="emoji-picker">
              {WORD_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  className={`emoji-pick ${newEmoji === emoji ? 'emoji-pick--active' : ''}`}
                  onClick={() => setNewEmoji(emoji)}
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>
          {wordError && <p className="field-error">{wordError}</p>}
          {wordNotice && <p className="field-ok">{wordNotice}</p>}
          <BigButton type="submit" full disabled={wordBusy}>
            {wordBusy ? 'Добавляем…' : '＋ Добавить слово'}
          </BigButton>
          <p className="muted admin-card__note">
            Эмодзи — временная картинка. Загрузите своё изображение в списке справа.
          </p>
        </form>

        <div className="admin-words__list">
          <div className="admin-toolbar">
            <input
              className="admin-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Поиск: باب или дверь"
              lang="ar"
            />
            <div className="admin-chips admin-chips--wrap">
              {FILTERS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`admin-chip ${filter === item.id ? 'admin-chip--active' : ''}`}
                  onClick={() => setFilter(item.id)}
                >
                  {item.id === 'image' ? item.label : `${item.label} ${counts[item.id]}`}
                </button>
              ))}
            </div>
          </div>

          <input
            ref={wordFileInput}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="visually-hidden"
            onChange={(e) => void onWordFile(e)}
          />
          {imageError && <p className="admin-alert">{imageError}</p>}

          {visible.length === 0 ? (
            <div className="admin-empty">
              <p>
                {filter === 'custom'
                  ? 'Вы ещё не добавляли слов — форма слева.'
                  : filter === 'image'
                    ? 'У всех слов уже есть свои картинки.'
                    : 'Ничего не найдено. Попробуйте другой запрос.'}
              </p>
            </div>
          ) : (
            <ul className="admin-word-grid">
              {visible.map((row) => (
                <li key={row.key} className="admin-word">
                  <div className="admin-word__main">
                    <span className="admin-word__picture">
                      <WordIllustration
                        wordId={row.key}
                        label={row.meaning}
                        imageUrl={wordImages[row.key]}
                        emoji={row.emoji}
                      />
                    </span>
                    <span className="admin-word__text">
                      <strong className="lat" lang="ar" dir="rtl">{row.word}</strong>
                      <small>{row.meaning}</small>
                    </span>
                    <span className="admin-word__tags">
                      {row.builtIn ? (
                        <span className="admin-tag">встроенное</span>
                      ) : (
                        <span className="admin-tag admin-tag--custom">добавленное</span>
                      )}
                      {wordImages[row.key] && (
                        <span className="admin-tag admin-tag--ok">своя картинка</span>
                      )}
                    </span>
                  </div>
                  <div className="admin-word__actions">
                    <BigButton
                      variant="soft"
                      className="admin-btn"
                      disabled={imageBusy === row.key || wordBusy}
                      onClick={() => pickWordImage(row.key)}
                    >
                      {imageBusy === row.key ? '…' : wordImages[row.key] ? 'Заменить' : 'Загрузить'}
                    </BigButton>
                    {wordImages[row.key] && (
                      <BigButton
                        variant="ghost"
                        className="admin-btn"
                        disabled={imageBusy === row.key || wordBusy}
                        onClick={() => void resetWordImage(row.key)}
                      >
                        Сбросить
                      </BigButton>
                    )}
                    {!row.builtIn && (
                      <BigButton
                        variant="ghost"
                        className="admin-btn admin-btn--danger"
                        disabled={imageBusy === row.key || wordBusy}
                        onClick={() => void removeSharedWord(row)}
                      >
                        Удалить
                      </BigButton>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  )
}
