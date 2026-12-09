interface Props {
  session: { familyId?: string } | null
  stats: {
    pending: number
    approved: number
    totalWords: number
    addedWords: number
    withPictures: number
  }
  onOpen: (tab: 'requests' | 'words') => void
}

/** Главный экран админки: короткая сводка и переходы в разделы. */
export function AdminOverview({ session, stats, onOpen }: Props) {
  return (
    <section className="admin-section">
      <header className="admin-section__head">
        <div>
          <h2 className="admin-section__title">Обзор</h2>
          <p className="muted">Что происходит с заявками и словарём приложения.</p>
        </div>
      </header>

      <div className="admin-stats">
        <button type="button" className="admin-stat" onClick={() => onOpen('requests')}>
          <span className="admin-stat__value">{stats.pending}</span>
          <span className="admin-stat__label">заявок ожидают</span>
          <span className="admin-stat__hint">Открыть заявки →</span>
        </button>
        <button type="button" className="admin-stat" onClick={() => onOpen('requests')}>
          <span className="admin-stat__value">{stats.approved}</span>
          <span className="admin-stat__label">семей одобрено</span>
          <span className="admin-stat__hint">Список семей →</span>
        </button>
        <button type="button" className="admin-stat" onClick={() => onOpen('words')}>
          <span className="admin-stat__value">{stats.totalWords}</span>
          <span className="admin-stat__label">слов всего</span>
          <span className="admin-stat__hint">Словарь →</span>
        </button>
        <button type="button" className="admin-stat" onClick={() => onOpen('words')}>
          <span className="admin-stat__value">{stats.withPictures}</span>
          <span className="admin-stat__label">своих картинок</span>
          <span className="admin-stat__hint">Иллюстрации →</span>
        </button>
      </div>

      <div className="admin-card">
        <h3 className="admin-card__title">Доступ</h3>
        <dl className="admin-info">
          <div className="admin-info__row">
            <dt>Роль</dt>
            <dd><span className="admin-tag admin-tag--ok">администратор</span></dd>
          </div>
          <div className="admin-info__row">
            <dt>Семья</dt>
            <dd>{session?.familyId ?? 'не указана'}</dd>
          </div>
          <div className="admin-info__row">
            <dt>Всего добавлено слов</dt>
            <dd>{stats.addedWords}</dd>
          </div>
        </dl>
        <p className="muted admin-card__note">
          Новые слова доступны всем семьям сразу после добавления. Встроенные
          примеры букв изменить нельзя, но можно заменить их иллюстрации.
        </p>
      </div>
    </section>
  )
}
