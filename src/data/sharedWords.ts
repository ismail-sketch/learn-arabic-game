/**
 * Общие слова приложения — те, что админ добавляет ко всем семьям.
 *
 * Хранятся в Supabase (`learning_words`, scope/status = published),
 * доступ через Vercel API `/api/words`. Семья видит опубликованные слова,
 * админ может добавлять и удалять их. Фронтенд не обращается к Supabase
 * напрямую, поэтому service role key остаётся только на сервере.
 *
 * Картинка такого слова — это обычная запись в `word_images` с key = id слова
 * (см. `src/data/wordImages.ts`), поэтому здесь мы не храним файлы отдельно.
 */

import { useEffect, useState } from 'react'
import { apiFetchOptions, apiUrl } from './api'

const CACHE_KEY = 'sad-bukv:shared-words:v1'

export interface SharedWord {
  id: string
  arabic: string
  meaningRu: string
  emoji?: string
  imageUrl?: string
}

let cache: SharedWord[] | null = null
let loading: Promise<SharedWord[]> | null = null
const listeners = new Set<() => void>()

function readCache(): SharedWord[] {
  if (cache) return cache
  try {
    const parsed = JSON.parse(localStorage.getItem(CACHE_KEY) ?? '[]') as unknown
    cache = Array.isArray(parsed) ? (parsed as SharedWord[]) : []
  } catch {
    cache = []
  }
  return cache
}

function writeCache(next: SharedWord[]): void {
  cache = next
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(next))
  } catch {
    // Переполненное хранилище не должно мешать игре: слова подгрузятся снова.
  }
  for (const listener of listeners) listener()
}

export function loadSharedWords(): Promise<SharedWord[]> {
  if (loading) return loading
  loading = (async () => {
    try {
      const response = await fetch(apiUrl('/api/words'), { ...apiFetchOptions, method: 'GET' })
      if (!response.ok) return readCache()
      const data = (await response.json()) as SharedWord[]
      const next: SharedWord[] = []
      for (const item of data) {
        if (typeof item.id === 'string' && typeof item.arabic === 'string') {
          next.push({
            id: item.id,
            arabic: item.arabic,
            meaningRu: typeof item.meaningRu === 'string' ? item.meaningRu : '',
            emoji: typeof item.emoji === 'string' ? item.emoji : undefined,
            imageUrl: typeof item.imageUrl === 'string' ? item.imageUrl : undefined
          })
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

export async function addSharedWord(
  arabic: string,
  meaningRu: string,
  emoji: string
): Promise<SharedWord> {
  const response = await fetch(apiUrl('/api/words'), {
    ...apiFetchOptions,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'add', arabic, meaningRu, emoji })
  })
  const data = (await response.json().catch(() => null)) as
    | { word?: SharedWord; error?: string }
    | null
  if (!response.ok) {
    throw new Error(data?.error ?? `HTTP ${response.status}`)
  }
  if (!data?.word) throw new Error('add-failed')
  const next = [data.word, ...readCache()]
  writeCache(next)
  return data.word
}

export async function deleteSharedWord(id: string): Promise<void> {
  const response = await fetch(apiUrl('/api/words'), {
    ...apiFetchOptions,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'delete', id })
  })
  if (!response.ok) {
    const data = (await response.json().catch(() => null)) as { error?: string } | null
    throw new Error(data?.error ?? `HTTP ${response.status}`)
  }
  writeCache(readCache().filter((w) => w.id !== id))
}

export function useSharedWords(): SharedWord[] {
  const [words, setWords] = useState<SharedWord[]>(readCache)
  useEffect(() => {
    const update = () => setWords([...readCache()])
    listeners.add(update)
    void loadSharedWords()
    return () => {
      listeners.delete(update)
    }
  }, [])
  return words
}
