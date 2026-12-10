/** 工作台的记录、分页结果与操作回执。 */

export type EntryRow = {
  id: number
  status: string
  pending: boolean
  abnormal: boolean
  [field: string]: string | number | boolean
}

export type ModuleMeta = {
  key: string
  name: string
  entity: string
  desc: string
  fields: string[]
  statuses: string[]
  actions: string[]
  actionTargets: Record<string, string>
  hold?: { action: string; source: string; match_field: string; source_status: string; message: string } | null
  metrics: string[]
}

export type PageResult = {
  items: EntryRow[]
  total: number
  page: number
  size: number
}

export type ActionResult = {
  ok: boolean
  message: string
}

export type OverviewResult = {
  cards: { label: string; value: number }[]
  modules: { name: string; created: number; pending: number; abnormal: number }[]
}

/** 班次窗口：由班组交接单换算出的 UTC+8 半开时间区间 [start, end)。 */
export type ShiftWindow = {
  turnoverId: number
  turnoverCode: string
  station: string
  shift: string
  start: number
  end: number
}

/** 压力原记录经过统一口径换算后的只读视图。 */
export type PressureRecordView = {
  pressureId: number
  code: string
  station: string
  timeText: string
  time: number | null
  value: string
  status: string
  confirmed: boolean
  owner: ShiftWindow | null
  ownerLabel: string
}

/** 对账四元组：编号、记录时刻、数值、原班次，两处报表共用同一份口径。 */
export type ReconcileTuple = {
  pressureId: number
  code: string
  timeText: string
  value: string
  station: string
  ownerCode: string
  ownerShift: string
}

/** 交接回执里实际签收的一条压力记录。 */
export type ReceiptPressureItem = ReconcileTuple & {
  late: boolean
  addedAt: string
}

/** 交接回执：交接单实际办成后落到独立台账，供接班员签收。 */
export type TurnoverReceipt = {
  turnoverId: number
  turnoverCode: string
  station: string
  shift: string
  confirmedAt: string
  items: ReceiptPressureItem[]
}
