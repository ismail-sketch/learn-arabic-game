/**
 * Картинки слов.
 *
 * GET  — публичный список иллюстраций встроенных слов (публикует админ).
 * POST — загрузка/удаление картинки:
 *   { action: 'upload', scope: 'word',   key, dataUrl } — только админ;
 *   { action: 'upload', scope: 'family', key, dataUrl } — родитель своей семьи;
 *   { action: 'delete', scope, key? , path? }.
 *
 * Файлы лежат в публичном бакете Supabase Storage `learning-media`.
 * Service role key используется только здесь, на сервере.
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

interface WordImageBody {
  action?: string
  scope?: string
  key?: string
  dataUrl?: string
  path?: string
}

const BUCKET = 'learning-media'
/** 2 МБ — столько же, сколько проверяет фронтенд. */
const MAX_BYTES = 2 * 1024 * 1024
const EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp'
}

function config() {
  return {
    url: process.env.SUPABASE_URL?.replace(/\/$/, ''),
    key: process.env.SUPABASE_SERVICE_ROLE_KEY?.replace(/\s/g, '')
  }
}

function fail(response: VercelResponse, status: number, error: string): void {
  response.status(status).json({ error })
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

async function roleOf(token: string): Promise<{ id: string; role: string } | null> {
  const user = await currentUser(token)
  if (!user) return null
  const result = await supabase(`/rest/v1/family_members?select=family_id,role&user_id=eq.${encodeURIComponent(user.id)}&active=eq.true&limit=1`)
  if (!result.ok) return null
  const rows = await result.json() as { family_id: string; role: string }[]
  return rows[0] ? { id: rows[0].family_id, role: rows[0].role } : null
}

function encodePath(path: string): string {
  return path.split('/').map(encodeURIComponent).join('/')
}

function publicUrl(path: string): string {
  const { url } = config()
  return `${url}/storage/v1/object/public/${BUCKET}/${encodePath(path)}`
}

async function uploadObject(path: string, contentType: string, bytes: Buffer): Promise<boolean> {
  const { url, key } = config()
  if (!url || !key) return false
  const result = await fetch(`${url}/storage/v1/object/${BUCKET}/${encodePath(path)}`, {
    method: 'POST',
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': contentType,
      'x-upsert': 'true'
    },
    body: bytes
  })
  return result.ok
}

async function deleteObject(path: string): Promise<void> {
  const { url, key } = config()
  if (!url || !key) return
  await fetch(`${url}/storage/v1/object/${BUCKET}/${encodePath(path)}`, {
    method: 'DELETE',
    headers: { apikey: key, Authorization: `Bearer ${key}` }
  })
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
  if (request.method === 'OPTIONS') { response.status(204).json({}); return }

  try {
    if (request.method === 'GET') {
      // Публичный список. Если таблицу ещё не создали (SQL применяется
      // вручную), не роняем игру — просто отдаём пустой список.
      const result = await supabase('/rest/v1/word_images?select=key,url&order=updated_at.desc')
      if (!result.ok) { response.status(200).json({ images: {} }); return }
      const rows = await result.json() as { key?: string; url?: string }[]
      const images: Record<string, string> = {}
      for (const row of rows) {
        if (row.key && row.url) images[row.key] = row.url
      }
      response.setHeader('Cache-Control', 'public, max-age=30')
      response.status(200).json({ images }); return
    }

    if (request.method !== 'POST') { fail(response, 405, 'Only GET and POST are available'); return }

    const body = (request.body ?? {}) as WordImageBody
    if (body.action !== 'upload' && body.action !== 'delete') {
      fail(response, 400, 'Unknown word image action'); return
    }

    const token = cookie(request)
    const role = token ? await roleOf(token) : null
    if (!role) { fail(response, 401, 'Family authentication required'); return }

    const scope = body.scope === 'word' ? 'word' : body.scope === 'family' ? 'family' : null
    if (!scope) { fail(response, 400, 'Unknown image scope'); return }
    if (scope === 'word' && role.role !== 'admin') { fail(response, 403, 'Admin access required'); return }

    if (body.action === 'delete') {
      if (scope === 'word') {
        const key = typeof body.key === 'string' ? body.key : ''
        if (!/^[a-zA-Z0-9_-]{1,64}$/.test(key)) { fail(response, 400, 'Invalid word key'); return }
        const stored = await supabase(`/rest/v1/word_images?key=eq.${encodeURIComponent(key)}&select=path&limit=1`)
        if (stored.ok) {
          const rows = await stored.json() as { path?: string }[]
          if (rows[0]?.path) await deleteObject(rows[0].path)
        }
        await supabase(`/rest/v1/word_images?key=eq.${encodeURIComponent(key)}`, { method: 'DELETE' })
        response.status(200).json({ ok: true }); return
      }
      // Семейная картинка: удалять можно только объекты своей семьи.
      const path = typeof body.path === 'string' ? body.path : ''
      const prefix = `word-images/family/${role.id}/`
      if (!path.startsWith(prefix)) { fail(response, 403, 'Invalid image path'); return }
      await deleteObject(path)
      response.status(200).json({ ok: true }); return
    }

    const key = typeof body.key === 'string' ? body.key : ''
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(key)) { fail(response, 400, 'Invalid word key'); return }

    const dataUrl = typeof body.dataUrl === 'string' ? body.dataUrl : ''
    const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl)
    if (!match) { fail(response, 400, 'Only PNG, JPEG or WebP images are supported'); return }
    const contentType = match[1]
    const base64 = match[2]
    const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0
    const bytes = (base64.length * 3) / 4 - padding
    if (!Number.isFinite(bytes) || bytes <= 0 || bytes > MAX_BYTES) {
      fail(response, 400, 'Image must be under 2 MB'); return
    }

    const prefix = scope === 'word' ? 'word-images' : `word-images/family/${role.id}`
    const path = `${prefix}/${key}-${Date.now()}.${EXTENSIONS[contentType]}`
    if (!await uploadObject(path, contentType, Buffer.from(base64, 'base64'))) {
      fail(response, 502, 'Could not upload the image'); return
    }

    if (scope === 'family') {
      response.status(200).json({ ok: true, url: publicUrl(path), path }); return
    }

    const mapping = await supabase('/rest/v1/word_images', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ key, url: publicUrl(path), path, updated_at: new Date().toISOString() })
    })
    if (!mapping.ok) {
      await deleteObject(path)
      fail(response, 502, 'Could not save the image. Apply supabase/schema.sql to create word_images'); return
    }
    response.status(200).json({ ok: true, url: publicUrl(path), path })
  } catch (error) {
    fail(response, 500, error instanceof Error ? error.message : 'Word image failed')
  }
}