/**
 * Сравнение арабских слов для проверки дублей.
 *
 * Ребёнок и родитель могут набрать слово с огласовками или без, с разными
 * формами алифа. Считаем такие варианты одним словом: убираем харакат и
 * татвиль, приводим алиф/йа/вав/та-марбуту к базовым буквам.
 */
export function normalizeArabic(text: string): string {
  return text
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim()
}

export function sameArabicWord(a: string, b: string): boolean {
  const left = normalizeArabic(a)
  const right = normalizeArabic(b)
  return left.length > 0 && left === right
}