import type { EntryRow, TurnoverReceipt } from '@/data/types'
import { shiftWindows, toTuple, viewPressureRows } from './shift-caliber'

// 压力台账的当班报表读取器：与班组交接对账共用 shift-caliber 记录口径。
// 本模块只被懒加载的 turnover-service 引用，不进入应用入口。

export type PressureReportLine = ReturnType<typeof toTuple> & {
  status: string
  confirmed: boolean
  receipted: boolean
  receiptTurnoverCode: string
}

/** 压力台账的当班报表视图：只读，不改变草稿/待确认的台账口径。 */
export function buildPressureReport(
  pressureRows: EntryRow[],
  turnoverRows: EntryRow[],
  receipts: TurnoverReceipt[],
): PressureReportLine[] {
  const windows = shiftWindows(turnoverRows)
  return viewPressureRows(pressureRows, windows).map((view) => {
    const holder = receipts.find((receipt) =>
      receipt.items.some((item) => item.pressureId === view.pressureId),
    )
    return {
      ...toTuple(view),
      status: view.status,
      confirmed: view.confirmed,
      receipted: Boolean(holder),
      receiptTurnoverCode: holder?.turnoverCode ?? '',
    }
  })
}
