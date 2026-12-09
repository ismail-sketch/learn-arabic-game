/**
 * Общие слова приложения (`learning_words` в Supabase).
 *
 * GET  — публичный список опубликованных слов для всех семей (включая
 *        эмодзи и адрес картинки).
 * POST — только админ:
 *   { action: 'add',    arabic, meaningRu, emoji } — добавить слово;
 *   { action: 'delete', id }                       — удалить слово.
 *
 * Service role key используется только здесь, на сервере.
 * Слова-дубликаты (по нормализованному арабскому тексту) не добавляются:
 * возвращаем 409, фронтенд показывает подсказку «уже есть».
 */

interface VercelRequest {
  method?: string
  body?: unknown
  headers?: Record<string, string | string[] | undefined>
}

interface VercelResponse {
  status(code: number): VercelResponse
  setHeader(name: string, value: string): void
  json(body: unknown): void
}

interface WordBody {
  action?: string
  id?: string
  arabic?: string
  meaningRu?: string
  emoji?: string
}

interface SupabaseWord {
  id: string
  arabic: string
  meaning_ru: string
  emoji: string | null
  image_url: string | null
  audio_url: string | null
}

function config() {
  return {
    url: process.env.SUPABASE_URL?.replace(/\/$/, ''),
    key: process.env.SUPABASE_SERVICE_ROLE_KEY?.replace(/\s/g, '')
  }
}

function sendError(response: VercelResponse, status: number, message: string): void {
  response.status(status).json({ error: message })
}

function cookie(request: VercelRequest): string | null {
  const value = request.headers?.cookie
  const text = Array.isArray(value) ? value.join(';') : value
  return text?.match(/sad_auth=([^;]+)/)?.[1] ?? null
}

async function supabase(path: string, init: RequestInit = {}): Promise<Response> {
  const { url, key } = config()
  if (!url || !key) throw new Error('Supabase API is not configured yet')
  return fetch(`${url}${path}`, {
    ...init,
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) }
  })
}

async function currentUser(token: string): Promise<{ id: string } | null> {
  const result = await supabase('/auth/v1/user', { headers: { Authorization: `Bearer ${token}` } })
  return result.ok ? (await result.json() as { id: string }) : null
}

async function roleOf(token: string): Promise<{ role: string } | null> {
  const user = await currentUser(token)
  if (!user) return null
  const result = await supabase(`/rest/v1/family_members?select=role&user_id=eq.${encodeURIComponent(user.id)}&active=eq.true&limit=1`)
  if (!result.ok) return null
  const rows = await result.json() as { role: string }[]
  return rows[0] ? { role: rows[0].role } : null
}

async function requireAdmin(request: VercelRequest): Promise<boolean> {
  const token = cookie(request)
  if (!token) return false
  const role = await roleOf(token)
  return role?.role === 'admin'
}

/** Нормализация арабского текста — как в src/lib/words.ts. */
function normalizeArabic(text: string): string {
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

function mapWord(word: SupabaseWord) {
  return {
    id: word.id,
    arabic: word.arabic,
    meaningRu: word.meaning_ru,
    emoji: word.emoji ?? undefined,
    imageUrl: word.image_url ?? undefined,
    audioUrl: word.audio_url ?? undefined
  }
}

export default async function handler(request: VercelRequest, response: VercelResponse): Promise<void> {
  const origin = request.headers?.origin
  const originValue = Array.isArray(origin) ? origin[0] : origin
  const allowedOrigin = originValue === 'https://ismail-sketch.github.io' || originValue === 'http://localhost:5173'
    ? originValue
    : 'https://learn-arabic-game.vercel.app'
  response.setHeader('Access-Control-Allow-Origin', allowedOrigin)
  response.setHeader('Vary', 'Origin')
  response.setHeader('Access-Control-Allow-Credentials', 'true')
  response.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  response.setHeader('Access-Control-Allow-Headers', 'Content-Type')

  if (request.method === 'OPTIONS') {
    response.status(204).json({})
    return
  }

  try {
    if (request.method === 'GET') {
      const baseUrl = process.env.SUPABASE_URL?.replace(/\/$/, '')
      const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.replace(/\s/g, '')
      if (!baseUrl || !serviceKey) {
        response.status(200).json([])
        return
      }
      const query = new URLSearchParams({
        select: 'id,arabic,meaning_ru,emoji,image_url,audio_url',
        scope: 'eq.published',
        status: 'eq.published',
        order: 'updated_at.desc'
      })
      const result = await fetch(`${baseUrl}/rest/v1/learning_words?${query}`, {
        headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` }
      })
      if (!result.ok) {
        const detail = (await result.text()).slice(0, 300)
        sendError(response, 502, `Supabase request failed: ${detail}`)
        return
      }
      const rows = (await result.json()) as SupabaseWord[]
      response.setHeader('Cache-Control', 'public, max-age=30')
      response.status(200).json(rows.map(mapWord))
      return
    }

    if (request.method !== 'POST') {
      sendError(response, 405, 'Only GET and POST are available')
      return
    }

    const body = (request.body ?? {}) as WordBody

    if (body.action === 'delete') {
      if (!(await requireAdmin(request))) { sendError(response, 403, 'Admin access required'); return }
      const id = typeof body.id === 'string' ? body.id.trim() : ''
      if (!/^[0-9a-f-]{36}$/i.test(id)) { sendError(response, 400, 'Invalid word id'); return }
      const result = await supabase(
        `/rest/v1/learning_words?id=eq.${encodeURIComponent(id)}&scope=eq.published`,
        { method: 'DELETE' }
      )
      if (!result.ok) { sendError(response, 502, 'Could not delete the word'); return }
      response.status(200).json({ ok: true })
      return
    }

    if (body.action === 'add') {
      if (!(await requireAdmin(request))) { sendError(response, 403, 'Admin access required'); return }

      const arabic = (body.arabic ?? '').trim()
      const meaningRu = (body.meaningRu ?? '').trim()
      const emoji = (body.emoji ?? '').trim().slice(0, 8)
      if (!arabic || !meaningRu) { sendError(response, 400, 'Word and meaning are required'); return }
      if (arabic.length > 80 || meaningRu.length > 80) { sendError(response, 400, 'Word is too long'); return }

      const existing = await supabase(
        '/rest/v1/learning_words?select=id,arabic,meaning_ru&scope=eq.published&status=eq.published'
      )
      let duplicate: { arabic: string; meaning_ru: string } | null = null
      if (existing.ok) {
        const rows = await existing.json() as { arabic: string; meaning_ru: string }[]
        const target = normalizeArabic(arabic)
        duplicate = rows.find((row) => normalizeArabic(row.arabic) === target) ?? null
      }
      if (duplicate) { sendError(response, 409, 'duplicate'); return }

      const insert = await supabase('/rest/v1/learning_words', {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          arabic,
          meaning_ru: meaningRu,
          emoji: emoji || null,
          category: 'general',
          scope: 'published',
          status: 'published'
        })
      })
      if (!insert.ok) {
        const detail = (await insert.text()).slice(0, 300)
        sendError(response, 502, `Could not add the word: ${detail}`)
        return
      }
      const inserted = (await insert.json()) as SupabaseWord[]
      const created = inserted[0]
      if (!created) { sendError(response, 502, 'Word was not created'); return }
      response.status(200).json({ word: mapWord(created) })
      return
    }

    sendError(response, 400, 'Unknown words action')
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Words API failed'
    sendError(response, 500, message)
  }
}