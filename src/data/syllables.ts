import { letters } from './letters'

/**
 * Данные тренажёра чтения.
 *
 * Ребёнок учится читать по нарастающей: одна буква с огласовкой → две
 * соединённые буквы → три буквы → четыре буквы. Звука нет — вместо него
 * показывается русская транскрипция, которую можно открыть после попытки
 * прочитать вслух.
 *
 * Огласовки (короткие гласные) представлены диакритиками: фатха (َ), касра
 * (ِ), дамма (ُ). Уровень 1 генерируется из списка букв, уровни 2–4 — вручную
 * подобранные сочетания, которые реально встречаются в арабском языке.
 */

export interface ReadingItem {
  id: string
  /** Арабский текст с огласовками */
  arabic: string
  /** Русская транскрипция */
  translit: string
}

export interface ReadingLevel {
  id: number
  items: ReadingItem[]
}

const FATHA = '\u064E'
const KASRA = '\u0650'
const DAMMA = '\u064F'

// Русская транскрипция берётся из `letters.soundRu` — той же, что ребёнок
// видит в уроках букв. Для касры/даммы конечную «а» заменяем на «и»/«у».
function vowel(base: string, v: 'i' | 'u'): string {
  return base.slice(0, -1) + (v === 'i' ? 'и' : 'у')
}

/** Уровень 1: каждая буква с фатхой, касрой и даммой. */
function level1(): ReadingItem[] {
  const items: ReadingItem[] = []
  for (const letter of letters) {
    const base = letter.soundRu
    items.push({ id: `${letter.id}-a`, arabic: letter.char + FATHA, translit: base })
    // Алиф — долгий гласный, с касрой/даммой сам по себе не читается.
    if (letter.id === 'alif') continue
    items.push({ id: `${letter.id}-i`, arabic: letter.char + KASRA, translit: vowel(base, 'i') })
    items.push({ id: `${letter.id}-u`, arabic: letter.char + DAMMA, translit: vowel(base, 'u') })
  }
  return items
}

function level(items: ReadonlyArray<readonly [string, string]>): ReadingItem[] {
  return items.map(([arabic, translit], i) => ({ id: `w${i}`, arabic, translit }))
}

export const readingLevels: ReadingLevel[] = [
  {
    id: 1,
    items: level1()
  },
  {
    id: 2,
    items: level([
      ['بَمَ', 'бама'],
      ['مَلِ', 'мали'],
      ['كَتَ', 'ката'],
      ['فَرِ', 'фари'],
      ['سَمَ', 'сама'],
      ['نَجَ', 'наджа'],
      ['رَبَ', 'раба'],
      ['جَلِ', 'джали'],
      ['حَمَ', 'хама'],
      ['طَلَ', 'тала'],
      ['دَرَ', 'дара'],
      ['زَرَ', 'зара']
    ])
  },
  {
    id: 3,
    items: level([
      ['كَتَبَ', 'катаба'],
      ['ذَهَبَ', 'захаба'],
      ['جَلَسَ', 'джаляса'],
      ['فَتَحَ', 'фатаха'],
      ['شَرِبَ', 'шариба'],
      ['أَكَلَ', 'акаля'],
      ['حَمَلَ', 'хамаля'],
      ['نَزَلَ', 'назаля'],
      ['نَظَرَ', 'назара'],
      ['دَرَسَ', 'дараса'],
      ['رَكِبَ', 'ракиба'],
      ['غَسَلَ', 'гасаля']
    ])
  },
  {
    id: 4,
    items: level([
      ['كِتَاب', 'китаб'],
      ['مَكْتَب', 'мактаб'],
      ['مَلْعَب', 'мальаб'],
      ['كُرْسِيّ', 'курсий'],
      ['طَرِيق', 'тарик'],
      ['صَبَاح', 'сабах'],
      ['سَمَاء', 'сама'],
      ['شِتَاء', 'шита'],
      ['جِدَار', 'джидар'],
      ['حِمَار', 'химар'],
      ['دَفْتَر', 'дафтар'],
      ['غُرَاب', 'гураб']
    ])
  }
]

export function shuffleItems<T>(arr: T[]): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export function getReadingLevel(id: number): ReadingLevel | undefined {
  return readingLevels.find((l) => l.id === id)
}

/**
 * Набор примеров для одного захода: уровень 1 держим по порядку букв
 * (фатха-касра-дамма одной буквы подряд), остальные перемешиваем.
 */
export function buildSession(level: ReadingLevel): ReadingItem[] {
  return level.id === 1 ? level.items : shuffleItems(level.items)
}
