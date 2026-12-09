import { useState } from 'react'
import { BigButton } from '../../components/BigButton'
import type { RegistrationRequest } from '../../data/auth'

type Filter = 'all' | 'pending' | 'approved' | 'rejected'

interface Props {
  requests: RegistrationRequest[]
  error: string
  busyId: string | null
  onReview: (id: string, action: 'approve' | 'reject') => void
  onResend: (id: string) => void
  onToggleAccess: (item: RegistrationRequest) => void
  onDeleteFamily: (item: RegistrationRequest) => void
  onReload: () => void
}

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'Все' },
  { id: 'pending', label: 'Ожидают' },
  { id: 'approved', label: 'Одобрены' },
  { id: 'rejected', label: 'Отклонены' }
]

function statusLabel(status: RegistrationRequest['status']): string {
  if (status === 'pending') return 'Ожидает'
  return status === 'approved' ? 'Одобрена' : 'Отклонена'
}

/** Заявки семей на регистрацию: фильтер по статусу и действия админа. */
export function AdminRequests({
  requests,
  error,
  busyId,
  onReview,
  onResend,
  onToggleAccess,
  onDeleteFamily,
  onReload
}: Props) {
  const [filter, setFilter] = useState<Filter>('all')

  const counts: Record<Filter, number> = {
    all: requests.length,
    pending: requests.filter((item) => item.status === 'pending').length,
    approved: requests.filter((item) => item.status === 'approved').length,
    rejected: requests.filter((item) => item.status === 'rejected').length
  }
  const visible = requests.filter((item) => filter === 'all' || item.status === filter)

  return (
    <section className="admin-section">
      <header className="admin-section__head">
        <div>
          <h2 className="admin-section__title">Заявки семей</h2>
          <p className="muted">Одобрение, приглашения и управление доступом.</p>
        </div>
        <BigButton variant="ghost" className="admin-btn" onClick={onReload}>
          Обновить
        </BigButton>
      </header>

      <div className="admin-chips" role="tablist" aria-label="Фильтр заявок">
        {FILTERS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={filter === item.id}
            className={`admin-chip ${filter === item.id ? 'admin-chip--active' : ''}`}
            onClick={() => setFilter(item.id)}
          >
            {item.label} <span className="admin-chip__count">{counts[item.id]}</span>
          </button>
        ))}
      </div>

      {error && <p className="admin-alert">{error}</p>}

      {visible.length === 0 ? (
        <div className="admin-empty">
          <p>Заявок в этом разделе нет.</p>
        </div>
      ) : (
        <ul className="admin-request-list">
          {visible.map((item) => (
            <li key={item.id} className="admin-request">
              <div className="admin-request__head">
                <div className="admin-request__who">
                  <strong>{item.name}</strong>
                  <span className="admin-request__email">{item.email}</span>
                </div>
                <span className={`admin-tag admin-tag--${item.status}`}>
                  {statusLabel(item.status)}
                </span>
              </div>
              {item.registered && (
                <span className="admin-tag admin-tag--registered">✓ Зарегистрирован</span>
              )}
              <div className="admin-request__actions">
                {item.status === 'pending' && (
                  <>
                    <BigButton className="admin-btn" disabled={busyId === item.id} onClick={() => onReview(item.id, 'approve')}>
                      Одобрить
                    </BigButton>
                    <BigButton variant="ghost" className="admin-btn" disabled={busyId === item.id} onClick={() => onReview(item.id, 'reject')}>
                      Отклонить
                    </BigButton>
                  </>
                )}
                {item.status === 'approved' && (
                  <>
                    {!item.registered && (
                      <BigButton className="admin-btn" disabled={busyId === item.id} onClick={() => onResend(item.id)}>
                        Повторить приглашение
                      </BigButton>
                    )}
                    <BigButton variant="ghost" className="admin-btn" disabled={busyId === item.id} onClick={() => onToggleAccess(item)}>
                      Заблокировать
                    </BigButton>
                    <BigButton variant="ghost" className="admin-btn admin-btn--danger" disabled={busyId === item.id} onClick={() => onDeleteFamily(item)}>
                      Удалить
                    </BigButton>
                  </>
                )}
                {item.status === 'rejected' && (
                  <BigButton variant="ghost" className="admin-btn admin-btn--danger" disabled={busyId === item.id} onClick={() => onDeleteFamily(item)}>
                    Удалить заявку
                  </BigButton>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}