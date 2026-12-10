import type { EntryRow } from './types'

// 本地持久化：数据放在 localStorage 里，刷新、关掉再打开都还在。
// 示例数据体量大，只在首次播种或重置时动态加载，不压进首屏入口。
const STORAGE_KEY = 'pipeline-patrol:entries'

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

let seedPromise: Promise<Record<string, EntryRow[]>> | null = null

async function loadSeed(): Promise<Record<string, EntryRow[]>> {
  if (!seedPromise) {
    seedPromise = import('./seed').then((module) => clone(module.SEED_ROWS))
  }
  return seedPromise
}

async function readStorage(): Promise<Record<string, EntryRow[]>> {
  const fallback = await loadSeed()
  if (typeof window === 'undefined' || !window.localStorage) {
    return fallback
  }
  const raw = window.localStorage.getItem(STORAGE_KEY)
  if (!raw) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(fallback))
    return fallback
  }
  try {
    const parsed = JSON.parse(raw) as Record<string, EntryRow[]>
    return { ...fallback, ...parsed }
  } catch {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(fallback))
    return fallback
  }
}

let cache: Record<string, EntryRow[]> | null = null
let readyPromise: Promise<Record<string, EntryRow[]>> | null = null

/** 确保本地数据已播种；多次调用复用同一个 Promise。 */
export function ensureRows(): Promise<Record<string, EntryRow[]>> {
  if (cache !== null) {
    return Promise.resolve(cache)
  }
  if (!readyPromise) {
    readyPromise = readStorage().then((rows) => {
      cache = rows
      return rows
    })
  }
  return readyPromise
}

export function allRows(): Record<string, EntryRow[]> {
  if (cache === null) {
    // 同步兜底：测试与首屏挂载前 ensureRows() 已先行播种，正常不会走到这里。
    throw new Error('本地数据尚未播种，请先 await ensureRows()')
  }
  return cache
}

export function listRows(key: string): EntryRow[] {
  return allRows()[key] ?? []
}

export function saveRows(key: string, rows: EntryRow[]): void {
  const next = { ...allRows(), [key]: rows }
  cache = next
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  }
}

export async function resetRows(key: string): Promise<EntryRow[]> {
  const seed = await loadSeed()
  const rows = clone(seed[key] ?? [])
  saveRows(key, rows)
  return rows
}

export function storageKey(): string {
  return STORAGE_KEY
}
