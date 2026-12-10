import type { TurnoverReceipt } from './types'

// 交接回执台账：压力记录的确认结果不直接写进交接单，
// 只有接班员实际办成交接时，签收的压力记录才落到这份独立台账。
// 单独使用一个 localStorage 键，不混入 pipeline-patrol:entries，
// 因此运营概览的登记总量、待处理、异常合计口径完全不受影响。

const STORAGE_KEY = 'pipeline-patrol:turnover-receipts'

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function readStorage(): TurnoverReceipt[] {
  if (typeof window === 'undefined' || !window.localStorage) {
    return []
  }
  const raw = window.localStorage.getItem(STORAGE_KEY)
  if (!raw) {
    return []
  }
  try {
    const parsed = JSON.parse(raw) as TurnoverReceipt[]
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

let cache: TurnoverReceipt[] | null = null

export function listReceipts(): TurnoverReceipt[] {
  if (cache === null) {
    cache = readStorage()
  }
  return cache
}

export function getReceipt(turnoverId: number): TurnoverReceipt | undefined {
  return listReceipts().find((receipt) => receipt.turnoverId === turnoverId)
}

function persist(rows: TurnoverReceipt[]): void {
  cache = rows
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(rows))
  }
}

export function upsertReceipt(receipt: TurnoverReceipt): TurnoverReceipt[] {
  const rows = listReceipts()
  const index = rows.findIndex((item) => item.turnoverId === receipt.turnoverId)
  const next = [...rows]
  if (index >= 0) {
    next[index] = clone(receipt)
  } else {
    next.push(clone(receipt))
  }
  persist(next)
  return next
}

/** 仅清空回执台账，业务模块的 entries 不受影响（测试用）。 */
export function resetReceipts(): TurnoverReceipt[] {
  persist([])
  return listReceipts()
}

export function receiptStorageKey(): string {
  return STORAGE_KEY
}
