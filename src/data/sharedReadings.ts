/**
 * Сочетания букв для тренажёра чтения — те, что админ добавляет всем семьям.
 *
 * Хранятся в Supabase (`learning_readings`, scope/status = published),
 * доступ через Vercel API `/api/readings`. Админ добавляет и удаляет их,
 * семья видит опубликованные сочетания. Фронтенд не обращается к Supabase
 * напрямую, поэтому service role key остаётся только на сервере.
 */

import { useEffect, useState } from 'react'
import { apiFetchOptions, apiUrl } from './api'

const CACHE_KEY = 'sad-bukv:shared-readings:v1'

export interface SharedReading {
  id: string
  arabic: string
  translit: string
}

let cache: SharedReading[] | null = null
let loading: Promise<SharedReading[]> | null = null
const listeners = new Set<() => void>()

function readCache(): SharedReading[] {
  if (cache) return cache
  try {
    const parsed = JSON.parse(localStorage.getItem(CACHE_KEY) ?? '[]') as unknown
    cache = Array.isArray(parsed) ? (parsed as SharedReading[]) : []
  } catch {
    cache = []
  }
  return cache
}

function writeCache(next: SharedReading[]): void {
  cache = next
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(next))
  } catch {
    // Переполненное хранилище не должно мешать игре: сочетания подгрузятся снова.
  }
  for (const listener of listeners) listener()
}

export function loadSharedReadings(): Promise<SharedReading[]> {
  if (loading) return loading
  loading = (async () => {
    try {
      const response = await fetch(apiUrl('/api/readings'), { ...apiFetchOptions, method: 'GET' })
      if (!response.ok) return readCache()
      const data = (await response.json()) as SharedReading[]
      const next: SharedReading[] = []
      for (const item of data) {
        if (typeof item.id === 'string' && typeof item.arabic === 'string' && typeof item.translit === 'string') {
          next.push({ id: item.id, arabic: item.arabic, translit: item.translit })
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

export async function addSharedReading(arabic: string, translit: string): Promise<SharedReading> {
  const response = await fetch(apiUrl('/api/readings'), {
    ...apiFetchOptions,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'add', arabic, translit })
  })
  const data = (await response.json().catch(() => null)) as
    | { reading?: SharedReading; error?: string }
    | null
  if (!response.ok) {
    throw new Error(data?.error ?? `HTTP ${response.status}`)
  }
  if (!data?.reading) throw new Error('add-failed')
  const next = [data.reading, ...readCache()]
  writeCache(next)
  return data.reading
}

export async function deleteSharedReading(id: string): Promise<void> {
  const response = await fetch(apiUrl('/api/readings'), {
    ...apiFetchOptions,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'delete', id })
  })
  if (!response.ok) {
    const data = (await response.json().catch(() => null)) as { error?: string } | null
    throw new Error(data?.error ?? `HTTP ${response.status}`)
  }
  writeCache(readCache().filter((r) => r.id !== id))
}

export function useSharedReadings(): SharedReading[] {
  const [readings, setReadings] = useState<SharedReading[]>(readCache)
  useEffect(() => {
    const update = () => setReadings([...readCache()])
    listeners.add(update)
    void loadSharedReadings()
    return () => {
      listeners.delete(update)
    }
  }, [])
  return readings
}
