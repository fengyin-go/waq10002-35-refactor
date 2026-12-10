import type {
  EntryRow,
  PressureRecordView,
  ReconcileTuple,
  ShiftWindow,
} from '@/data/types'

// 压力记录与班组交接共用的记录口径：
// 两处报表都从这里取班次窗口、原班次归属和对账四元组，避免各算各的。
// 时刻一律按 UTC+08:00 解释，窗口为半开区间 [开始, 结束)，
// 因此 06:00 整的读数归 06:00 开班的日班，而不是前一个夜班。

const TIME_ZONE_OFFSET_MS = 8 * 60 * 60 * 1000

export const PRESSURE_MODULE = 'pressure'
export const TURNOVER_MODULE = 'turnover'

/** 把「YYYY-MM-DD HH:mm」一类本地时刻按 UTC+08:00 解析为毫秒时间戳。 */
export function parseWallTime(text: string): number | null {
  const match = String(text ?? '').trim().match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/)
  if (!match) {
    return null
  }
  const [, year, month, day, hour, minute, second] = match
  const utcMilliseconds = Date.UTC(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
    Number(second ?? 0),
  )
  if (Number.isNaN(utcMilliseconds)) {
    return null
  }
  // 输入是 UTC+8 的挂钟时刻：减去 8 小时换算成真正的 UTC 瞬时。
  return utcMilliseconds - TIME_ZONE_OFFSET_MS
}

export function nowStamp(): number {
  return Date.now()
}

/** 把毫秒时间戳按 UTC+08:00 还原成「YYYY-MM-DD HH:mm」挂钟时刻。 */
export function formatWallTime(stamp: number): string {
  const shifted = new Date(stamp + TIME_ZONE_OFFSET_MS)
  const pad = (value: number) => String(value).padStart(2, '0')
  return [
    shifted.getUTCFullYear(),
    '-',
    pad(shifted.getUTCMonth() + 1),
    '-',
    pad(shifted.getUTCDate()),
    ' ',
    pad(shifted.getUTCHours()),
    ':',
    pad(shifted.getUTCMinutes()),
  ].join('')
}

function textOf(row: EntryRow, field: string): string {
  return String(row[field] ?? '').trim()
}

/** 从班组交接原单换算出本班的半开时间窗口。 */
export function toShiftWindow(row: EntryRow): ShiftWindow | null {
  const start = parseWallTime(textOf(row, '交接开始'))
  const end = parseWallTime(textOf(row, '交接结束'))
  const station = textOf(row, '交接区段')
  if (start === null || end === null || !station || end <= start) {
    return null
  }
  return {
    turnoverId: Number(row.id),
    turnoverCode: textOf(row, '登记编号'),
    station,
    shift: textOf(row, '班次'),
    start,
    end,
  }
}

export function shiftWindows(turnoverRows: EntryRow[]): ShiftWindow[] {
  return turnoverRows
    .map(toShiftWindow)
    .filter((window): window is ShiftWindow => window !== null)
    .sort((a, b) => a.start - b.start)
}

function findOwner(windows: ShiftWindow[], station: string, time: number): ShiftWindow | null {
  return (
    windows.find(
      (window) =>
        window.station === station && time >= window.start && time < window.end,
    ) ?? null
  )
}

/** 压力原记录的统一只读视图，原班次在归属窗口算出后一并给出。 */
export function viewPressure(row: EntryRow, windows: ShiftWindow[]): PressureRecordView {
  const code = textOf(row, '登记编号')
  const station = textOf(row, '记录桩号')
  const timeText = textOf(row, '记录时刻')
  const time = parseWallTime(timeText)
  const owner = time === null ? null : findOwner(windows, station, time)
  return {
    pressureId: Number(row.id),
    code,
    station,
    timeText,
    time,
    value: textOf(row, '压力数值'),
    status: textOf(row, '状态') || String(row.status ?? ''),
    confirmed: row.status === '已确认',
    owner,
    ownerLabel: owner ? `${owner.turnoverCode}（${owner.shift}）` : '未排班',
  }
}

export function viewPressureRows(rows: EntryRow[], windows: ShiftWindow[]): PressureRecordView[] {
  return rows
    .map((row) => viewPressure(row, windows))
    .sort((a, b) => {
      if (a.time === null || b.time === null) {
        return a.code.localeCompare(b.code)
      }
      return a.time - b.time
    })
}

/** 对账四元组：当班报表和迟到对账都按这同一批字段核对。 */
export function toTuple(view: PressureRecordView): ReconcileTuple {
  return {
    pressureId: view.pressureId,
    code: view.code,
    timeText: view.timeText,
    value: view.value,
    station: view.station,
    ownerCode: view.owner?.turnoverCode ?? '',
    ownerShift: view.owner?.shift ?? '未排班',
  }
}

/** 一条压力原记录是否落在指定班次窗口内（半开区间，同站点）。 */
export function isRecordInWindow(view: PressureRecordView, window: ShiftWindow): boolean {
  return (
    view.time !== null &&
    view.station === window.station &&
    view.time >= window.start &&
    view.time < window.end
  )
}
