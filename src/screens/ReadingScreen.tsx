import { useState } from 'react'
import { useNavigate, Navigate } from 'react-router-dom'
import { readingLevels, sampleSession, type ReadingItem } from '../data/syllables'
import { useApp, useActiveProfile } from '../state/AppState'
import { strings } from '../data/i18n'
import type { UiLang } from '../types'
import { BigButton } from '../components/BigButton'
import { Sun } from '../components/Sun'

function levelTitle(id: number, lang: UiLang): string {
  const t = strings[lang]
  if (id === 1) return t.readingLevel1
  if (id === 2) return t.readingLevel2
  if (id === 3) return t.readingLevel3
  return t.readingLevel4
}

/**
 * Тренажёр чтения. Общий для всех возрастов: ребёнок читает вслух пример,
 * затем открывает русскую транскрипцию и проверяет себя.
 */
export function ReadingScreen() {
  const navigate = useNavigate()
  const { state, unlockReadingLevels } = useApp()
  const profile = useActiveProfile()
  const t = strings[state.settings.uiLang]

  const [levelId, setLevelId] = useState<number | null>(null)
  const [items, setItems] = useState<ReadingItem[]>([])
  const [idx, setIdx] = useState(0)
  const [revealed, setRevealed] = useState(false)

  if (!profile) return <Navigate to="/" replace />

  const unlockedLevels = state.readingByProfile[profile.id]?.unlockedLevels ?? 1
  const level = levelId ? readingLevels.find((l) => l.id === levelId) : undefined
  const item = level ? items[idx] : undefined
  const finished = Boolean(level) && idx >= items.length

  function openLevel(id: number) {
    const lvl = readingLevels.find((l) => l.id === id)
    if (!lvl) return
    setLevelId(id)
    setItems(sampleSession(lvl.items))
    setIdx(0)
    setRevealed(false)
  }

  function next() {
    if (level && idx + 1 >= items.length && level.id < readingLevels.length) {
      unlockReadingLevels(level.id + 1)
    }
    setIdx((i) => i + 1)
    setRevealed(false)
  }

  function backToMenu() {
    setLevelId(null)
    setItems([])
    setIdx(0)
    setRevealed(false)
  }

  // ---- Меню уровней ----
  if (!level) {
    return (
      <div className="screen">
        <header className="lesson__head">
          <button className="back" type="button" onClick={() => navigate('/garden')}>←</button>
          <div className="lesson__route">
            <span className="lesson__route-label">{t.reading}</span>
            <div className="lesson__steps"><span className="step step--active" /></div>
          </div>
          <span className="lesson__spacer" />
        </header>

        <div className="exercise">
          <Sun size={92} face={state.settings.sunFace} mood="idle" />
          <h2 className="exercise__title">{t.readingTitle}</h2>
          <p className="exercise__hint">{t.readingHint}</p>
        </div>

        <div className="reading-levels">
          {readingLevels.map((lvl) => {
            const locked = lvl.id > unlockedLevels
            const done = lvl.id < unlockedLevels
            return (
              <button
                key={lvl.id}
                type="button"
                className={`reading-level ${locked ? 'reading-level--locked' : ''}`}
                onClick={() => !locked && openLevel(lvl.id)}
                disabled={locked}
              >
                <span className="reading-level__num">{t.readingLevel} {lvl.id}</span>
                <span className="reading-level__title">{levelTitle(lvl.id, state.settings.uiLang)}</span>
                <span className="reading-level__mark">{locked ? '🔒' : done ? '✓' : ''}</span>
              </button>
            )
          })}
        </div>
      </div>
    )
  }

  // ---- Уровень пройден ----
  if (finished) {
    return (
      <div className="screen">
        <header className="lesson__head">
          <button className="back" type="button" onClick={backToMenu}>←</button>
          <div className="lesson__route">
            <span className="lesson__route-label">{t.reading}</span>
          </div>
          <span className="lesson__spacer" />
        </header>

        <div className="exercise lesson__done">
          <Sun size={120} face={state.settings.sunFace} mood="happy" />
          <h2 className="exercise__title">{t.readingDone}</h2>
          <div className="lesson__star">⭐</div>
          <div className="lesson__buttons">
            <BigButton variant="soft" full onClick={backToMenu}>{t.done}</BigButton>
          </div>
        </div>
      </div>
    )
  }

  // ---- Упражнение ----
  return (
    <div className="screen">
      <header className="lesson__head">
        <button className="back" type="button" onClick={backToMenu}>←</button>
        <div className="lesson__route">
          <span className="lesson__route-label">{levelTitle(level.id, state.settings.uiLang)}</span>
          <div className="lesson__steps">
            {items.map((_, i) => (
              <span key={i} className={`step ${i <= idx ? 'step--active' : ''}`} />
            ))}
          </div>
        </div>
        <span className="lesson__counter">{Math.min(idx + 1, items.length)}/{items.length}</span>
      </header>

      <div className="exercise">
        <h2 className="exercise__title">{t.readingTitle}</h2>
        <p className="exercise__hint">{t.readingReadAloud}</p>

        <div className="reading-stage">
          <span className="reading-stage__glyph" lang="ar" dir="rtl">{item!.arabic}</span>
          {revealed && <span className="reading-stage__translit">{item!.translit}</span>}
        </div>

        {revealed ? (
          <BigButton size="lg" full onClick={next}>{t.next}</BigButton>
        ) : (
          <BigButton size="lg" full onClick={() => setRevealed(true)}>{t.readingShow}</BigButton>
        )}
      </div>
    </div>
  )
}
