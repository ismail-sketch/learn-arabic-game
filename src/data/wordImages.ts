/**
 * Картинки слов, загруженные через Vercel API в Supabase Storage.
 *
 * Два вида картинок:
 *  - `word`   — публичные иллюстрации встроенных слов, публикует админ;
 *  - `family` — картинки к своим словам, загружает родитель. URL такой
 *               картинки хранится прямо в слове внутри состояния семьи.
 *
 * Фронтенд не обращается к Supabase напрямую: и список, и загрузка,
 * и удаление идут через `/api/word-images`. Если сети нет, используется
 * последняя загруженная копия списка из localStorage.
 */

import { useEffect, useState } from 'react'
import { apiFetchOptions, apiUrl } from './api'

const CACHE_KEY = 'sad-bukv:word-images:v1'
/** Ограничение совпадает с сервером: 2 МБ на картинку. */
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024

export type ImageScope = 'word' | 'family'

export interface UploadedImage {
  url: string
  path: string
}

let cache: Record<string, string> | null = null
let loading: Promise<Record<string, string>> | null = null
const listeners = new Set<() => void>()

function readCache(): Record<string, string> {
  if (cache) return cache
  try {
    const parsed = JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}') as unknown
    cache = parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {}
  } catch {
    cache = {}
  }
  return cache
}

function writeCache(next: Record<string, string>): void {
  cache = next
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(next))
  } catch {
    // Переполненное хранилище не должно ломать игру: картинки подгрузятся снова.
  }
  for (const listener of listeners) listener()
}

/** Публичные иллюстрации встроенных слов (публикуются админом). */
export function loadWordImages(): Promise<Record<string, string>> {
  if (loading) return loading
  loading = (async () => {
    try {
      const response = await fetch(apiUrl('/api/word-images'), {
        ...apiFetchOptions,
        method: 'GET'
      })
      if (!response.ok) return readCache()
      const data = (await response.json()) as { images?: Record<string, string> }
      const next: Record<string, string> = {}
      for (const [key, url] of Object.entries(data.images ?? {})) {
        if (typeof key === 'string' && typeof url === 'string' && /^https?:\/\//.test(url)) {
          next[key] = url
        }
      }
      writeCache(next)
      return next
    } catch {
      return readCache()
    } finally {
      loading = null
    }
  })()
  return loading
}

/** Путь объекта в бакете по публичному URL — нужен для удаления. */
export function wordImagePath(url: string | undefined): string | null {
  if (!url) return null
  const match = url.match(/\/storage\/v1\/object\/public\/learning-media\/(.+)$/)
  return match ? decodeURIComponent(match[1]) : null
}

/** Читает файл в data-URL, проверяя тип и размер. */
export function readImageFile(file: File): Promise<string> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
    return Promise.reject(new Error('unsupported'))
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return Promise.reject(new Error('too-large'))
  }
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('read'))
    reader.readAsDataURL(file)
  })
}

/** Загружает картинку слова. `word` — только админ, `family` — любой родитель. */
export async function uploadWordImage(
  scope: ImageScope,
  key: string,
  dataUrl: string
): Promise<UploadedImage> {
  const response = await fetch(apiUrl('/api/word-images'), {
    ...apiFetchOptions,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'upload', scope, key, dataUrl })
  })
  const data = (await response.json().catch(() => null)) as
    | { url?: string; path?: string; error?: string }
    | null
  if (!response.ok || !data?.url || !data.path) {
    throw new Error(data?.error ?? `HTTP ${response.status}`)
  }
  if (scope === 'word') {
    writeCache({ ...readCache(), [key]: data.url })
  }
  return { url: data.url, path: data.path }
}

/** Удаляет картинку: общую — по ключу слова, семейную — по пути объекта. */
export async function deleteWordImage(
  scope: ImageScope,
  ref: { key?: string; path?: string }
): Promise<void> {
  const response = await fetch(apiUrl('/api/word-images'), {
    ...apiFetchOptions,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'delete', scope, key: ref.key, path: ref.path })
  })
  if (!response.ok) {
    const data = (await response.json().catch(() => null)) as { error?: string } | null
    throw new Error(data?.error ?? `HTTP ${response.status}`)
  }
  if (scope === 'word' && ref.key) {
    const next = { ...readCache() }
    delete next[ref.key]
    writeCache(next)
  }
}

/** Подписывается на список иллюстраций и подгружает его при монтировании. */
export function useWordImages(): Record<string, string> {
  const [images, setImages] = useState<Record<string, string>>(readCache)
  useEffect(() => {
    const update = () => setImages({ ...readCache() })
    listeners.add(update)
    void loadWordImages()
    return () => {
      listeners.delete(update)
    }
  }, [])
  return images
}
