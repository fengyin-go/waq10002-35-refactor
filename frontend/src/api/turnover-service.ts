import { listRows } from '@/data/local-store'
import {
  getReceipt,
  listReceipts,
  resetReceipts,
  upsertReceipt,
} from '@/data/receipt-store'
import type {
  ActionResult,
  PressureRecordView,
  TurnoverReceipt,
} from '@/data/types'
import * as turnoverDomain from '@/domain/turnover-report'
import * as pressureDomain from '@/domain/pressure-report'
import { nowStamp, shiftWindows, viewPressureRows } from '@/domain/shift-caliber'
import { emitReceiptsChanged } from './receipt-events'

// 压力记录与班组交接的全部对账/回执逻辑集中在本模块，
// 由交接/压力页动态加载，不进入应用入口，保证首屏资源最小。

/** 办理交接：幂等。已办成的交接单重复确认只回回执，不再生成新的签收内容。 */
export function confirmTurnoverReceipt(turnoverId: number): ActionResult {
  const turnoverRows = listRows('turnover')
  const turnoverRow = turnoverRows.find((row) => Number(row.id) === turnoverId)
  if (!turnoverRow) {
    return { ok: false, message: `没有找到编号为 ${turnoverId} 的班组交接` }
  }
  const existing = getReceipt(turnoverId)
  if (existing) {
    return { ok: true, message: '该交接单已办成，回执已存在，未重复生成回执' }
  }
  const receipt = turnoverDomain.buildReceipt(
    turnoverRow,
    listRows('pressure'),
    turnoverRows,
    nowStamp(),
  )
  if (!receipt) {
    return { ok: false, message: '交接窗口或时刻不完整，无法生成交接回执' }
  }
  upsertReceipt(receipt)
  emitReceiptsChanged()
  return {
    ok: true,
    message: `班组交接已确认，交接回执签收 ${receipt.items.length} 条压力记录`,
  }
}

/** 迟到记录由原班次（夜班）另行补签，追加到那份已办成的原回执上。 */
export function lateSignToOrigin(turnoverId: number, pressureId: number): ActionResult {
  const receipt = getReceipt(turnoverId)
  if (!receipt) {
    return { ok: false, message: '原班次交接尚未办成，不能补签，请先办理原交接单' }
  }
  const pressureRow = listRows('pressure').find((row) => Number(row.id) === pressureId)
  if (!pressureRow) {
    return { ok: false, message: '没有找到这笔压力原记录' }
  }
  const result = turnoverDomain.appendLateItem(receipt, pressureRow, listRows('turnover'), nowStamp())
  if (!result.ok || !result.receipt) {
    return { ok: false, message: result.message }
  }
  upsertReceipt(result.receipt)
  emitReceiptsChanged()
  return { ok: true, message: result.message }
}

/** 迟到记录随下一班（日班）补收，标明原属班次，落到下一班已办成的回执上。 */
export function lateCollectByNext(turnoverId: number, pressureId: number): ActionResult {
  const receipt = getReceipt(turnoverId)
  if (!receipt) {
    return { ok: false, message: '该班次交接尚未办成，不能补收，请先办理交接单' }
  }
  const pressureRow = listRows('pressure').find((row) => Number(row.id) === pressureId)
  if (!pressureRow) {
    return { ok: false, message: '没有找到这笔压力原记录' }
  }
  const result = turnoverDomain.appendLateItem(receipt, pressureRow, listRows('turnover'), nowStamp())
  if (!result.ok || !result.receipt) {
    return { ok: false, message: result.message }
  }
  upsertReceipt(result.receipt)
  emitReceiptsChanged()
  return { ok: true, message: result.message }
}

/** 交接单的当班报表：四元组与压力台账报表同源。 */
export function getOnDutyReport(turnoverId: number): turnoverDomain.OnDutyLine[] {
  const turnoverRows = listRows('turnover')
  const turnoverRow = turnoverRows.find((row) => Number(row.id) === turnoverId)
  if (!turnoverRow) {
    return []
  }
  return turnoverDomain.buildOnDutyReport(
    turnoverRow,
    listRows('pressure'),
    turnoverRows,
    listReceipts(),
  )
}

/** 迟到对账待办：已确认、原班次已交接、尚未进任何回执的压力原记录。 */
export function getLatePool(): turnoverDomain.LateLine[] {
  return turnoverDomain.buildLatePool(listRows('turnover'), listRows('pressure'), listReceipts())
}

export function getTurnoverReceipts(): TurnoverReceipt[] {
  return listReceipts()
}

export function getTurnoverReceipt(turnoverId: number): TurnoverReceipt | undefined {
  return getReceipt(turnoverId)
}

/** 压力台账的当班报表视图，确认/签收状态与交接侧完全同口径。 */
export function getPressureReport(): pressureDomain.PressureReportLine[] {
  return pressureDomain.buildPressureReport(listRows('pressure'), listRows('turnover'), listReceipts())
}

/** 压力原记录统一口径视图（编号、时刻、数值、原班次）。 */
export function getPressureViews(): PressureRecordView[] {
  return viewPressureRows(listRows('pressure'), shiftWindows(listRows('turnover')))
}

export function resetTurnoverReceipts(): void {
  resetReceipts()
}
