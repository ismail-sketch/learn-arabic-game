import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { BigButton } from '../components/BigButton'
import { WordIllustration } from '../components/WordIllustration'
import { letters } from '../data/letters'
import { deleteWordImage, readImageFile, uploadWordImage, useWordImages } from '../data/wordImages'
import { useAuth } from '../state/AuthState'
import { authRepository, type RegistrationRequest } from '../data/auth'

export function AdminScreen() {
  const navigate = useNavigate()
  const { session, logout } = useAuth()
  const [requests, setRequests] = useState<RegistrationRequest[]>([])
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [imageError, setImageError] = useState('')
  const [imageBusy, setImageBusy] = useState<string | null>(null)
  const wordImages = useWordImages()
  const wordFileInput = useRef<HTMLInputElement | null>(null)
  const wordFileKey = useRef<string | null>(null)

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
        <p className="muted">Управление заявками семей и иллюстрациями общих слов.</p>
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
          <h2 className="card__title">Иллюстрации слов</h2>
          <p className="muted">
            Загрузите свою картинку к слову — она заменит стандартную для всех семей.
            PNG, JPG или WebP до 2 МБ.
          </p>
          <input
            ref={wordFileInput}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="visually-hidden"
            onChange={(e) => void onWordFile(e)}
          />
          {imageError && <p className="field-error">{imageError}</p>}
          <ul className="word-image-list">
            {letters.map((letter) => (
              <li key={letter.id} className="word-image-list__item">
                <span className="word-image-list__picture">
                  <WordIllustration
                    wordId={letter.id}
                    label={letter.wordRu}
                    imageUrl={wordImages[letter.id]}
                  />
                </span>
                <span className="word-image-list__text">
                  <strong className="lat" lang="ar" dir="rtl">{letter.word}</strong>
                  <small>{letter.wordRu}</small>
                </span>
                <span className="word-image-list__actions">
                  <BigButton
                    variant="soft"
                    disabled={imageBusy === letter.id}
                    onClick={() => pickWordImage(letter.id)}
                  >
                    {imageBusy === letter.id ? '…' : wordImages[letter.id] ? 'Заменить' : 'Загрузить'}
                  </BigButton>
                  {wordImages[letter.id] && (
                    <BigButton
                      variant="ghost"
                      disabled={imageBusy === letter.id}
                      onClick={() => void resetWordImage(letter.id)}
                    >
                      Сбросить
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
