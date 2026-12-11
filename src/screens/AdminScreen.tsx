import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../state/AuthState'
import { authRepository, type RegistrationRequest } from '../data/auth'
import { letters } from '../data/letters'
import { useSharedWords } from '../data/sharedWords'
import { useWordImages } from '../data/wordImages'
import { AdminOverview } from './admin/AdminOverview'
import { AdminRequests } from './admin/AdminRequests'
import { AdminWords } from './admin/AdminWords'
import { AdminReadings } from './admin/AdminReadings'

type AdminTab = 'overview' | 'requests' | 'words' | 'readings'

const TABS: { id: AdminTab; label: string; hint: string }[] = [
  { id: 'overview', label: 'Обзор', hint: 'Сводка' },
  { id: 'requests', label: 'Заявки семей', hint: 'Доступы' },
  { id: 'words', label: 'Словарь', hint: 'Слова и картинки' },
  { id: 'readings', label: 'Сочетания', hint: 'Тренажёр чтения' }
]

/**
 * Панель администратора: слева разделы, справа содержимое.
 * На узких экранах меню превращается в горизонтальные вкладки.
 */
export function AdminScreen() {
  const navigate = useNavigate()
  const { session, logout } = useAuth()
  const [tab, setTab] = useState<AdminTab>('overview')
  const [requests, setRequests] = useState<RegistrationRequest[]>([])
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const sharedWords = useSharedWords()
  const wordImages = useWordImages()

  const pending = requests.filter((item) => item.status === 'pending').length
  const approved = requests.filter((item) => item.status === 'approved').length
  const wordKeys = [...letters.map((letter) => letter.id), ...sharedWords.map((word) => word.id)]
  const withPictures = wordKeys.filter((key) => wordImages[key]).length

  async function loadRequests() {
    try {
      setRequests(await authRepository.requests())
      setError('')
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Не удалось загрузить заявки')
    }
  }

  useEffect(() => {
    void loadRequests()
  }, [])

  async function review(id: string, action: 'approve' | 'reject') {
    setBusyId(id)
    setError('')
    try {
      await authRepository.review(id, action)
      await loadRequests()
    } catch (reviewError) {
      setError(reviewError instanceof Error ? reviewError.message : 'Не удалось обработать заявку')
    } finally {
      setBusyId(null)
    }
  }

  async function resend(id: string) {
    setBusyId(id)
    setError('')
    try {
      await authRepository.resendInvite(id)
      setError('Письмо для установки пароля отправлено повторно.')
    } catch (resendError) {
      setError(resendError instanceof Error ? resendError.message : 'Не удалось отправить приглашение')
    } finally {
      setBusyId(null)
    }
  }

  async function toggleAccess(item: RegistrationRequest) {
    if (!window.confirm(`Изменить доступ семьи ${item.name}?`)) return
    setBusyId(item.id)
    setError('')
    try {
      await authRepository.setFamilyActive(item.id, false)
      setError('Доступ семьи заблокирован.')
    } catch (accessError) {
      setError(accessError instanceof Error ? accessError.message : 'Не удалось изменить доступ')
    } finally {
      setBusyId(null)
    }
  }

  async function deleteFamily(item: RegistrationRequest) {
    if (!window.confirm(`Удалить пользователя ${item.email}?`)) return
    if (!window.confirm('Это удалит аккаунт, семью и связанные данные. Действие необратимо. Продолжить?')) return
    setBusyId(item.id)
    setError('')
    try {
      await authRepository.deleteFamily(item.id)
      await loadRequests()
      setError('Пользователь и семейный доступ удалены.')
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Не удалось удалить пользователя')
    } finally {
      setBusyId(null)
    }
  }

  async function signOut() {
    await logout()
    navigate('/auth', { replace: true })
  }

  return (
    <div className="screen admin">
      <header className="admin__head">
        <div className="admin__brand">
          <p className="admin__eyebrow">АДМИНИСТРИРОВАНИЕ</p>
          <h1 className="admin__title">Панель управления</h1>
          <p className="admin__subtitle">Заявки семей и словарь приложения</p>
        </div>
        <div className="admin__head-actions">
          <button type="button" className="admin-pill" onClick={() => navigate('/')}>
            ← В приложение
          </button>
          <button type="button" className="admin-pill admin-pill--danger" onClick={() => void signOut()}>
            Выйти
          </button>
        </div>
      </header>

      <div className="admin__layout">
        <nav className="admin-nav" aria-label="Разделы панели">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`admin-nav__item ${tab === item.id ? 'admin-nav__item--active' : ''}`}
              aria-current={tab === item.id ? 'page' : undefined}
              onClick={() => setTab(item.id)}
            >
              <span className="admin-nav__label">
                {item.label}
                <small>{item.hint}</small>
              </span>
              {item.id === 'requests' && pending > 0 && (
                <span className="admin-nav__badge">{pending}</span>
              )}
            </button>
          ))}
        </nav>

        <div className="admin__content">
          {tab === 'overview' && (
            <AdminOverview
              session={session}
              stats={{
                pending,
                approved,
                totalWords: letters.length + sharedWords.length,
                addedWords: sharedWords.length,
                withPictures
              }}
              onOpen={setTab}
            />
          )}
          {tab === 'requests' && (
            <AdminRequests
              requests={requests}
              error={error}
              busyId={busyId}
              onReview={(id, action) => void review(id, action)}
              onResend={(id) => void resend(id)}
              onToggleAccess={(item) => void toggleAccess(item)}
              onDeleteFamily={(item) => void deleteFamily(item)}
              onReload={() => void loadRequests()}
            />
          )}
          {tab === 'words' && <AdminWords />}
          {tab === 'readings' && <AdminReadings />}
        </div>
      </div>
    </div>
  )
}
