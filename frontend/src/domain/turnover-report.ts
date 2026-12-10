import type {
  EntryRow,
  ReceiptPressureItem,
  ReconcileTuple,
  TurnoverReceipt,
} from '@/data/types'
import {
  formatWallTime,
  isRecordInWindow,
  shiftWindows,
  toShiftWindow,
  toTuple,
  viewPressureRows,
} from './shift-caliber'

// 交接报表与回执规则：与压力记录报表共用 shift-caliber 的同一套记录口径。
// 本模块只被懒加载的 turnover-service 引用，不进入应用入口。

/** 当班报表里的一行：对账四元组 + 当前确认/签收状态。 */
export type OnDutyLine = ReconcileTuple & {
  status: string
  confirmed: boolean
  receipted: boolean
  receiptTurnoverCode: string
}

/** 迟到对账里的一行：原班次回执与后续班次的补收去向。 */
export type LateLine = ReconcileTuple & {
  originTurnoverId: number
  originReceiptCode: string
  nextTurnoverId: number | null
  nextReceiptCode: string
}

export type ReceiptResult = {
  ok: boolean
  message: string
  receipt?: TurnoverReceipt
}

function receiptHolding(receipts: TurnoverReceipt[], pressureId: number): TurnoverReceipt | undefined {
  return receipts.find((receipt) => receipt.items.some((item) => item.pressureId === pressureId))
}

/** 当班报表：按交接单窗口圈定同一站点的压力原记录，逐笔给出确认与签收状态。 */
export function buildOnDutyReport(
  turnoverRow: EntryRow,
  pressureRows: EntryRow[],
  turnoverRows: EntryRow[],
  receipts: TurnoverReceipt[],
): OnDutyLine[] {
  const windows = shiftWindows(turnoverRows)
  const window = toShiftWindow(turnoverRow)
  if (!window) {
    return []
  }
  return viewPressureRows(pressureRows, windows)
    .filter((view) => isRecordInWindow(view, window))
    .map((view) => {
      const holder = receiptHolding(receipts, view.pressureId)
      return {
        ...toTuple(view),
        status: view.status,
        confirmed: view.confirmed,
        receipted: Boolean(holder),
        receiptTurnoverCode: holder?.turnoverCode ?? '',
      }
    })
}

/**
 * 迟到对账：已确认、原班次交接已办成、但还没进任何回执的压力原记录。
 * 一旦补签/补收进任意回执，就不再出现在待办里。
 */
export function buildLatePool(
  turnoverRows: EntryRow[],
  pressureRows: EntryRow[],
  receipts: TurnoverReceipt[],
): LateLine[] {
  const windows = shiftWindows(turnoverRows)
  const confirmedById = new Map(turnoverRows.map((row) => [Number(row.id), row.status === '已确认']))
  return viewPressureRows(pressureRows, windows)
    .filter((view) => view.confirmed && view.owner !== null)
    .filter((view) => !receiptHolding(receipts, view.pressureId))
    .filter((view) => confirmedById.get(view.owner!.turnoverId) === true)
    .map((view) => {
      const owner = view.owner!
      const originReceipt = receipts.find((item) => item.turnoverId === owner.turnoverId)
      const nextWindow =
        windows.find(
          (candidate) =>
            candidate.station === owner.station &&
            candidate.start >= owner.end &&
            candidate.turnoverId !== owner.turnoverId,
        ) ?? null
      const nextReceipt = nextWindow
        ? receipts.find((item) => item.turnoverId === nextWindow.turnoverId)
        : undefined
      return {
        ...toTuple(view),
        originTurnoverId: owner.turnoverId,
        originReceiptCode: originReceipt?.turnoverCode ?? '',
        nextTurnoverId: nextWindow?.turnoverId ?? null,
        nextReceiptCode: nextReceipt?.turnoverCode ?? '',
      }
    })
}

/** 按交接单窗口生成回执内容：只收本窗口内、站点一致且已确认的压力原记录。 */
export function buildReceipt(
  turnoverRow: EntryRow,
  pressureRows: EntryRow[],
  turnoverRows: EntryRow[],
  stamp: number,
): TurnoverReceipt | null {
  const windows = shiftWindows(turnoverRows)
  const window = toShiftWindow(turnoverRow)
  if (!window) {
    return null
  }
  const confirmedAt = formatWallTime(stamp)
  const items: ReceiptPressureItem[] = viewPressureRows(pressureRows, windows)
    .filter((view) => isRecordInWindow(view, window) && view.confirmed)
    .map((view) => ({ ...toTuple(view), late: false, addedAt: confirmedAt }))
  return {
    turnoverId: Number(turnoverRow.id),
    turnoverCode: String(turnoverRow['登记编号'] ?? ''),
    station: window.station,
    shift: window.shift,
    confirmedAt,
    items,
  }
}

/** 迟到记录追加到一份已办成的回执；四元组里保留原班次，便于追溯。 */
export function appendLateItem(
  receipt: TurnoverReceipt,
  pressureRow: EntryRow,
  turnoverRows: EntryRow[],
  stamp: number,
): ReceiptResult {
  const windows = shiftWindows(turnoverRows)
  const view = viewPressureRows([pressureRow], windows)[0]
  if (!view || !view.confirmed) {
    return { ok: false, message: '该压力原记录尚未确认，不能补签' }
  }
  if (receipt.items.some((item) => item.pressureId === view.pressureId)) {
    return { ok: false, message: '该迟到记录已在交接回执中，不能重复生成回执' }
  }
  const item: ReceiptPressureItem = {
    ...toTuple(view),
    late: true,
    addedAt: formatWallTime(stamp),
  }
  const next: TurnoverReceipt = {
    ...receipt,
    items: [...receipt.items, item],
  }
  return { ok: true, message: '迟到记录已追加到交接回执', receipt: next }
}
