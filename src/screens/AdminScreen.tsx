import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { BigButton } from '../components/BigButton'
import { WordIllustration } from '../components/WordIllustration'
import { letters } from '../data/letters'
import { WORD_EMOJIS } from '../data/wordEmojis'
import { deleteWordImage, readImageFile, uploadWordImage, useWordImages } from '../data/wordImages'
import { addSharedWord, deleteSharedWord, loadSharedWords, useSharedWords } from '../data/sharedWords'
import { sameArabicWord } from '../lib/words'
import { useAuth } from '../state/AuthState'
import { authRepository, type RegistrationRequest } from '../data/auth'

interface AdminWord {
  key: string
  word: string
  meaning: string
  emoji?: string
  builtIn: boolean
}

export function AdminScreen() {
  const navigate = useNavigate()
  const { session, logout } = useAuth()
  const [requests, setRequests] = useState<RegistrationRequest[]>([])
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [imageError, setImageError] = useState('')
  const [imageBusy, setImageBusy] = useState<string | null>(null)
  const wordImages = useWordImages()
  const sharedWords = useSharedWords()
  const wordFileInput = useRef<HTMLInputElement | null>(null)
  const wordFileKey = useRef<string | null>(null)

  // Добавление нового общего слова
  const [newArabic, setNewArabic] = useState('')
  const [newMeaning, setNewMeaning] = useState('')
  const [newEmoji, setNewEmoji] = useState(WORD_EMOJIS[0])
  const [wordBusy, setWordBusy] = useState(false)
  const [wordError, setWordError] = useState('')
  const [wordNotice, setWordNotice] = useState('')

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
    // На случай если кто-то добавил слово в другой вкладке: сверяемся со
    // свежим списком с сервера. Окончательную проверку всё равно делает API.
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

  async function loadRequests() {
    try { setRequests(await authRepository.requests()); setError('') }
    catch (error) { setError(error instanceof Error ? error.message : 'Не удалось загрузить заявки') }
  }

  useEffect(() => { void loadRequests() }, [])

  async function review(id: string, action: 'approve' | 'reject') {
    setBusyId(id); setError('')
    try { await authRepository.review(id, action); await loadRequests() }
    catch (error) { setError(error instanceof Error ? error.message : 'Не удалось обработать заявку') }
    finally { setBusyId(null) }
  }

  async function resend(id: string) {
    setBusyId(id); setError('')
    try {
      await authRepository.resendInvite(id)
      setError('Письмо для установки пароля отправлено повторно.')
    }
    catch (error) { setError(error instanceof Error ? error.message : 'Не удалось отправить приглашение') }
    finally { setBusyId(null) }
  }

  async function toggleAccess(item: RegistrationRequest) {
    const block = window.confirm(`Изменить доступ семьи ${item.name}?`)
    if (!block) return
    setBusyId(item.id); setError('')
    try { await authRepository.setFamilyActive(item.id, false); setError('Доступ семьи заблокирован.') }
    catch (error) { setError(error instanceof Error ? error.message : 'Не удалось изменить доступ') }
    finally { setBusyId(null) }
  }

  async function deleteFamily(item: RegistrationRequest) {
    if (!window.confirm(`Удалить пользователя ${item.email}?`)) return
    if (!window.confirm('Это удалит аккаунт, семью и связанные данные. Действие необратимо. Продолжить?')) return
    setBusyId(item.id); setError('')
    try { await authRepository.deleteFamily(item.id); await loadRequests(); setError('Пользователь и семейный доступ удалены.') }
    catch (error) { setError(error instanceof Error ? error.message : 'Не удалось удалить пользователя') }
    finally { setBusyId(null) }
  }

  async function signOut() {
    await logout()
    navigate('/auth', { replace: true })
  }

  return (
    <div className="screen screen--center">
      <div className="card">
        <h1 className="app-title">Панель администратора</h1>
        <p className="muted">Вы вошли с правами администратора.</p>
        <div className="card">
          <h2 className="card__title">Статус доступа</h2>
          <p><strong>Роль:</strong> admin</p>
          <p><strong>Семья:</strong> {session?.familyId ?? 'не указана'}</p>
        </div>
        <p className="muted">Управление заявками семей и словами приложения.</p>
        <div className="card">
          <h2 className="card__title">Заявки семей</h2>
          {error && <p className="muted">{error}</p>}
          {requests.length === 0 && <p className="muted">Заявок пока нет.</p>}
          {requests.map(item => <div className="admin-request" key={item.id}>
            <div>
              <strong>{item.name}</strong><br />
              <span>{item.email}</span><br />
              <small>{item.status === 'pending' ? 'Ожидает' : item.status === 'approved' ? 'Одобрена' : 'Отклонена'}</small>
              {item.registered && <span className="admin-request__registered">✓ Зарегистрирован</span>}
            </div>
            {item.status === 'pending' && <div className="admin-request__actions">
              <BigButton disabled={busyId === item.id} onClick={() => review(item.id, 'approve')}>Одобрить</BigButton>
              <BigButton variant="ghost" disabled={busyId === item.id} onClick={() => review(item.id, 'reject')}>Отклонить</BigButton>
            </div>}
            {item.status === 'approved' && <div className="admin-request__actions">
              {!item.registered && <BigButton disabled={busyId === item.id} onClick={() => resend(item.id)}>Повторить приглашение</BigButton>}
              <BigButton variant="ghost" disabled={busyId === item.id} onClick={() => toggleAccess(item)}>Заблокировать</BigButton>
              <BigButton variant="ghost" disabled={busyId === item.id} onClick={() => deleteFamily(item)}>Удалить</BigButton>
            </div>}
            {item.status === 'rejected' && <div className="admin-request__actions">
              <BigButton variant="ghost" disabled={busyId === item.id} onClick={() => deleteFamily(item)}>Удалить заявку</BigButton>
            </div>}
          </div>)}
        </div>

        <div className="card">
          <h2 className="card__title">Слова приложения</h2>
          <p className="muted">
            Все слова, которые видят семьи: встроенные примеры букв и добавленные вами.
            Встроенное слово нельзя удалить, но можно заменить его картинку.
            Новое слово сразу доступно во всех семьях.
          </p>

          <form className="word-form" onSubmit={(e) => void submitWord(e)}>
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
          </form>

          <input
            ref={wordFileInput}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="visually-hidden"
            onChange={(e) => void onWordFile(e)}
          />
          {imageError && <p className="field-error">{imageError}</p>}

          <ul className="word-image-list">
            {wordRows.map((row) => (
              <li key={row.key} className="word-image-list__item">
                <span className="word-image-list__picture">
                  <WordIllustration
                    wordId={row.key}
                    label={row.meaning}
                    imageUrl={wordImages[row.key]}
                    emoji={row.emoji}
                  />
                </span>
                <span className="word-image-list__text">
                  <strong className="lat" lang="ar" dir="rtl">{row.word}</strong>
                  <small>{row.meaning}{row.builtIn ? ' · встроенное' : ''}</small>
                </span>
                <span className="word-image-list__actions">
                  <BigButton
                    variant="soft"
                    disabled={imageBusy === row.key || wordBusy}
                    onClick={() => pickWordImage(row.key)}
                  >
                    {imageBusy === row.key ? '…' : wordImages[row.key] ? 'Заменить' : 'Загрузить'}
                  </BigButton>
                  {wordImages[row.key] && (
                    <BigButton
                      variant="ghost"
                      disabled={imageBusy === row.key || wordBusy}
                      onClick={() => void resetWordImage(row.key)}
                    >
                      Сбросить
                    </BigButton>
                  )}
                  {!row.builtIn && (
                    <BigButton
                      variant="ghost"
                      disabled={imageBusy === row.key || wordBusy}
                      onClick={() => void removeSharedWord(row)}
                    >
                      Удалить
                    </BigButton>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <BigButton variant="soft" full onClick={() => navigate('/')}>Вернуться в приложение</BigButton>
        <BigButton variant="ghost" full onClick={signOut}>Выйти</BigButton>
      </div>
    </div>
  )
}