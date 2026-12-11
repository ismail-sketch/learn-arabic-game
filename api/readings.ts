/**
 * Сочетания букв для тренажёра чтения (`learning_readings` в Supabase).
 *
 * GET  — публичный список опубликованных сочетаний для всех семей.
 * POST — только админ:
 *   { action: 'add',    arabic, translit } — добавить сочетание;
 *   { action: 'delete', id }                — удалить сочетание.
 *
 * Service role key используется только здесь, на сервере. Дубликаты по
 * точному арабскому тексту не добавляются (для чтения огласовки важны,
 * поэтому нормализацию «без огласовок» здесь не применяем).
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

interface ReadingBody {
  action?: string
  id?: string
  arabic?: string
  translit?: string
}

interface SupabaseReading {
  id: string
  arabic: string
  translit: string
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

function mapReading(reading: SupabaseReading) {
  return {
    id: reading.id,
    arabic: reading.arabic,
    translit: reading.translit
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
        select: 'id,arabic,translit',
        scope: 'eq.published',
        status: 'eq.published',
        order: 'updated_at.desc'
      })
      const result = await fetch(`${baseUrl}/rest/v1/learning_readings?${query}`, {
        headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` }
      })
      if (!result.ok) {
        const detail = (await result.text()).slice(0, 300)
        sendError(response, 502, `Supabase request failed: ${detail}`)
        return
      }
      const rows = (await result.json()) as SupabaseReading[]
      response.setHeader('Cache-Control', 'public, max-age=30')
      response.status(200).json(rows.map(mapReading))
      return
    }

    if (request.method !== 'POST') {
      sendError(response, 405, 'Only GET and POST are available')
      return
    }

    const body = (request.body ?? {}) as ReadingBody

    if (body.action === 'delete') {
      if (!(await requireAdmin(request))) { sendError(response, 403, 'Admin access required'); return }
      const id = typeof body.id === 'string' ? body.id.trim() : ''
      if (!/^[0-9a-f-]{36}$/i.test(id)) { sendError(response, 400, 'Invalid reading id'); return }
      const result = await supabase(
        `/rest/v1/learning_readings?id=eq.${encodeURIComponent(id)}&scope=eq.published`,
        { method: 'DELETE' }
      )
      if (!result.ok) { sendError(response, 502, 'Could not delete the reading'); return }
      response.status(200).json({ ok: true })
      return
    }

    if (body.action === 'add') {
      if (!(await requireAdmin(request))) { sendError(response, 403, 'Admin access required'); return }

      const arabic = (body.arabic ?? '').trim()
      const translit = (body.translit ?? '').trim()
      if (!arabic || !translit) { sendError(response, 400, 'Reading and transliteration are required'); return }
      if (arabic.length > 80 || translit.length > 80) { sendError(response, 400, 'Reading is too long'); return }

      const existing = await supabase(
        '/rest/v1/learning_readings?select=id,arabic&scope=eq.published&status=eq.published'
      )
      if (existing.ok) {
        const rows = await existing.json() as { arabic: string }[]
        if (rows.some((row) => row.arabic === arabic)) { sendError(response, 409, 'duplicate'); return }
      }

      const insert = await supabase('/rest/v1/learning_readings', {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          arabic,
          translit,
          scope: 'published',
          status: 'published'
        })
      })
      if (!insert.ok) {
        const detail = (await insert.text()).slice(0, 300)
        sendError(response, 502, `Could not add the reading: ${detail}`)
        return
      }
      const inserted = (await insert.json()) as SupabaseReading[]
      const created = inserted[0]
      if (!created) { sendError(response, 502, 'Reading was not created'); return }
      response.status(200).json({ reading: mapReading(created) })
      return
    }

    sendError(response, 400, 'Unknown readings action')
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Readings API failed'
    sendError(response, 500, message)
  }
}
