import { useState, type FormEvent } from 'react'
import { BigButton } from '../../components/BigButton'
import { addSharedReading, deleteSharedReading, useSharedReadings } from '../../data/sharedReadings'

/** Сочетания для тренажёра чтения: добавление и удаление общих сочетаний. */
export function AdminReadings() {
  const readings = useSharedReadings()
  const [arabic, setArabic] = useState('')
  const [translit, setTranslit] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function submit(e: FormEvent) {
    e.preventDefault()
    const nextArabic = arabic.trim()
    const nextTranslit = translit.trim()
    if (!nextArabic || !nextTranslit) {
      setError('Заполните сочетание и транскрипцию')
      return
    }
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await addSharedReading(nextArabic, nextTranslit)
      setArabic('')
      setTranslit('')
      setNotice(`Сочетание добавлено: ${nextArabic} — ${nextTranslit}`)
    } catch (addError) {
      const message = addError instanceof Error ? addError.message : ''
      setError(message === 'duplicate' ? 'Такое сочетание уже есть' : 'Не удалось добавить сочетание')
    } finally {
      setBusy(false)
    }
  }

  async function remove(id: string) {
    if (!window.confirm('Удалить это сочетание?')) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await deleteSharedReading(id)
      setNotice('Сочетание удалено')
    } catch {
      setError('Не удалось удалить сочетание')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="admin-section">
      <header className="admin-section__head">
        <div>
          <h2 className="admin-section__title">Сочетания для чтения</h2>
          <p className="muted">{readings.length} сочетаний — видны всем семьям в тренажёре чтения.</p>
        </div>
      </header>

      <div className="admin-words">
        <form className="admin-card admin-words__form word-form" onSubmit={(e) => void submit(e)}>
          <h3 className="admin-card__title">Новое сочетание</h3>
          <label className="field">
            <span>Сочетание (арабский)</span>
            <input
              value={arabic}
              onChange={(e) => {
                setArabic(e.target.value)
                setError('')
                setNotice('')
              }}
              placeholder="بَمَ"
              lang="ar"
              dir="rtl"
            />
          </label>
          <label className="field">
            <span>Транскрипция (русский)</span>
            <input
              value={translit}
              onChange={(e) => {
                setTranslit(e.target.value)
                setError('')
                setNotice('')
              }}
              placeholder="бама"
            />
          </label>
          {error && <p className="field-error">{error}</p>}
          {notice && <p className="field-ok">{notice}</p>}
          <BigButton type="submit" full disabled={busy}>
            {busy ? 'Добавляем…' : '＋ Добавить сочетание'}
          </BigButton>
        </form>

        <div className="admin-words__list">
          {readings.length === 0 ? (
            <div className="admin-empty">
              <p>Сочетаний пока нет — добавьте слева.</p>
            </div>
          ) : (
            <ul className="admin-word-grid">
              {readings.map((reading) => (
                <li key={reading.id} className="admin-word">
                  <div className="admin-word__main">
                    <span className="admin-word__text">
                      <strong className="lat" lang="ar" dir="rtl">{reading.arabic}</strong>
                      <small>{reading.translit}</small>
                    </span>
                  </div>
                  <div className="admin-word__actions">
                    <BigButton
                      variant="ghost"
                      className="admin-btn admin-btn--danger"
                      disabled={busy}
                      onClick={() => void remove(reading.id)}
                    >
                      Удалить
                    </BigButton>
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
