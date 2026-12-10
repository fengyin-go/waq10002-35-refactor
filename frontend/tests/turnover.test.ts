import { beforeEach, describe, expect, it } from 'vitest'

import {
  bootstrapData,
  createEntry,
  listEntries,
  loadOverview,
  runAction,
} from '@/api/local-service'
import {
  getLatePool,
  getOnDutyReport,
  getPressureReport,
  getPressureViews,
  getTurnoverReceipt,
  getTurnoverReceipts,
  lateCollectByNext,
  lateSignToOrigin,
  resetTurnoverReceipts,
} from '@/api/turnover-service'
import { resetRows } from '@/data/local-store'
import { MODULES } from '@/data/modules'
import { parseWallTime } from '@/domain/shift-caliber'

// K08 试办场景：两张待确认交接单 + 四条压力原记录的完整流转。
describe('K08 压力记录与班组交接统一口径', () => {
  beforeEach(async () => {
    await bootstrapData()
    for (const m of MODULES) {
      await resetRows(m.key)
    }
    resetTurnoverReceipts()
  })

  function idByCode(module: string, code: string): number {
    const row = listEntries(module).items.find((item) => item['登记编号'] === code)
    if (!row) throw new Error(`缺少测试数据 ${module}/${code}`)
    return Number(row.id)
  }

  const NIGHT = () => idByCode('turnover', 'JJ-P-1208')
  const DAY = () => idByCode('turnover', 'JJ-P-1209')
  const P0540 = () => idByCode('pressure', 'P-K08-0540')
  const P0555 = () => idByCode('pressure', 'P-K08-0555')
  const P0600 = () => idByCode('pressure', 'P-K08-0600')
  const PK80 = () => idByCode('pressure', 'P-K80-0600')

  it('UTC+8 半开窗口：06:00 整归日班，05:55 归夜班，K80 不属 K08', async () => {
    const views = getPressureViews()
    const byCode = Object.fromEntries(views.map((view) => [view.code, view]))
    expect(byCode['P-K08-0540'].owner?.turnoverCode).toBe('JJ-P-1208')
    expect(byCode['P-K08-0555'].owner?.turnoverCode).toBe('JJ-P-1208')
    expect(byCode['P-K08-0600'].owner?.turnoverCode).toBe('JJ-P-1209')
    // 隔壁 K80 站点没有对应窗口，原班次为未排班，绝不进 K08 回执。
    expect(byCode['P-K80-0600'].owner).toBeNull()
    expect(byCode['P-K80-0600'].station).toBe('K80')
  })

  it('挂钟时刻按 UTC+08:00 解析：06:00 恰为夜班结束、日班开始', async () => {
    const nightEnd = parseWallTime('2026-12-09 06:00')
    const dayStart = parseWallTime('2026-12-09 06:00')
    const reading = parseWallTime('2026-12-09 06:00')
    expect(nightEnd).toBe(dayStart)
    expect(reading).toBe(dayStart)
    expect(parseWallTime('2026-12-08 18:00')).toBe(
      Date.UTC(2026, 11, 8, 10, 0),
    )
  })

  it('只看对账或确认压力原记录时，交接单仍是待确认', async () => {
    expect(getOnDutyReport(NIGHT()).length).toBeGreaterThan(0)
    expect(getLatePool()).toEqual([])
    expect((await runAction('pressure', P0540(), '确认记录')).ok).toBe(true)
    const turnover = listEntries('turnover').items.find((row) => Number(row.id) === NIGHT())
    expect(turnover?.status).toBe('待确认')
    expect(getTurnoverReceipts()).toHaveLength(0)
  })

  it('夜班确认前必须先确认 05:40；确认夜班后回执只有 P-K08-0540', async () => {
    await runAction('pressure', P0540(), '确认记录')
    const result = await runAction('turnover', NIGHT(), '确认记录')
    expect(result.ok).toBe(true)
    const receipt = getTurnoverReceipt(NIGHT())
    expect(receipt).toBeDefined()
    expect(receipt?.items.map((item) => item.code)).toEqual(['P-K08-0540'])
    // 四元组逐字段落台账。
    const item = receipt!.items[0]
    expect(item.timeText).toBe('2026-12-09 05:40')
    expect(item.value).toBe('2.45 MPa')
    expect(item.ownerCode).toBe('JJ-P-1208')
    expect(item.ownerShift).toBe('夜班')
    expect(item.late).toBe(false)
    // 交接单状态已办成，原编号与状态照常可查。
    const row = listEntries('turnover').items.find((r) => Number(r.id) === NIGHT())
    expect(row?.status).toBe('已确认')
    expect(row?.['登记编号']).toBe('JJ-P-1208')
  })

  it('夜班回执不含 05:55（当时未确认）也不含 K80 与日班 06:00', async () => {
    await runAction('pressure', P0540(), '确认记录')
    await runAction('turnover', NIGHT(), '确认记录')
    const codes = getTurnoverReceipt(NIGHT())!.items.map((item) => item.code)
    expect(codes).not.toContain('P-K08-0555')
    expect(codes).not.toContain('P-K08-0600')
    expect(codes).not.toContain('P-K80-0600')
  })

  it('迟到确认 P-K08-0555：夜班已办成、日班待确认时进入迟到待办', async () => {
    await runAction('pressure', P0540(), '确认记录')
    await runAction('turnover', NIGHT(), '确认记录')
    expect((await runAction('pressure', P0555(), '确认记录')).ok).toBe(true)
    const pool = getLatePool()
    const late = pool.find((line) => line.code === 'P-K08-0555')
    expect(late).toBeDefined()
    expect(late?.ownerCode).toBe('JJ-P-1208')
    expect(late?.originReceiptCode).toBe('JJ-P-1208')
    // 日班还没办成，下一班回执尚不可用。
    expect(late?.nextReceiptCode).toBe('')
    // 日班新记录 0600 此时未确认，不混进迟到待办。
    expect(pool.some((line) => line.code === 'P-K08-0600')).toBe(false)
  })

  it('迟到记录由夜班另行补签：追加到已办成的原回执，可追溯原班次', async () => {
    await runAction('pressure', P0540(), '确认记录')
    await runAction('turnover', NIGHT(), '确认记录')
    await runAction('pressure', P0555(), '确认记录')
    const result = lateSignToOrigin(NIGHT(), P0555())
    expect(result.ok).toBe(true)
    const receipt = getTurnoverReceipt(NIGHT())!
    expect(receipt.items.map((item) => item.code)).toEqual(['P-K08-0540', 'P-K08-0555'])
    const lateItem = receipt.items.find((item) => item.pressureId === P0555())!
    expect(lateItem.late).toBe(true)
    expect(lateItem.ownerCode).toBe('JJ-P-1208')
    expect(lateItem.ownerShift).toBe('夜班')
    // 补签后不再是待办。
    expect(getLatePool().some((line) => line.code === 'P-K08-0555')).toBe(false)
  })

  it('迟到记录随日班补收：标明原属夜班，落在日班回执上', async () => {
    await runAction('pressure', P0540(), '确认记录')
    await runAction('turnover', NIGHT(), '确认记录')
    await runAction('pressure', P0555(), '确认记录')
    await runAction('pressure', P0600(), '确认记录')
    // 日班尚未办成，补收被拒绝。
    expect(lateCollectByNext(DAY(), P0555()).ok).toBe(false)
    await runAction('turnover', DAY(), '确认记录')
    // 日班回执只含本班新记录 0600，不自动吞迟到记录。
    expect(getTurnoverReceipt(DAY())!.items.map((i) => i.code)).toEqual(['P-K08-0600'])
    const result = lateCollectByNext(DAY(), P0555())
    expect(result.ok).toBe(true)
    const dayReceipt = getTurnoverReceipt(DAY())!
    const lateItem = dayReceipt.items.find((item) => item.pressureId === P0555())!
    expect(lateItem.late).toBe(true)
    expect(lateItem.ownerCode).toBe('JJ-P-1208')
    expect(lateItem.ownerShift).toBe('夜班')
    // 夜班原回执仍只有 0540。
    expect(getTurnoverReceipt(NIGHT())!.items.map((i) => i.code)).toEqual(['P-K08-0540'])
    expect(getLatePool()).toEqual([])
  })

  it('日班 P-K08-0600 照常办理，且 K80 读数不进 K08 日班回执', async () => {
    await runAction('pressure', P0540(), '确认记录')
    await runAction('turnover', NIGHT(), '确认记录')
    await runAction('pressure', P0600(), '确认记录')
    await runAction('pressure', PK80(), '确认记录')
    await runAction('turnover', DAY(), '确认记录')
    const codes = getTurnoverReceipt(DAY())!.items.map((item) => item.code)
    expect(codes).toEqual(['P-K08-0600'])
    expect(codes).not.toContain('P-K80-0600')
  })

  it('重复确认已办成的交接单不会为同一迟到记录再生成回执', async () => {
    await runAction('pressure', P0540(), '确认记录')
    await runAction('turnover', NIGHT(), '确认记录')
    await runAction('pressure', P0555(), '确认记录')
    lateSignToOrigin(NIGHT(), P0555())
    const before = getTurnoverReceipt(NIGHT())!.items.length
    const repeat = await runAction('turnover', NIGHT(), '确认记录')
    expect(repeat.ok).toBe(true)
    expect(repeat.message).toContain('未重复生成回执')
    expect(getTurnoverReceipt(NIGHT())!.items).toHaveLength(before)
    // 再次补签同一笔被拒绝。
    expect(lateSignToOrigin(NIGHT(), P0555()).ok).toBe(false)
    expect(getLatePool()).toEqual([])
  })

  it('已交接的迟到记录再次对账不显示为待办（日班补收路径）', async () => {
    await runAction('pressure', P0540(), '确认记录')
    await runAction('turnover', NIGHT(), '确认记录')
    await runAction('pressure', P0555(), '确认记录')
    await runAction('pressure', P0600(), '确认记录')
    await runAction('turnover', DAY(), '确认记录')
    lateCollectByNext(DAY(), P0555())
    expect(getLatePool().some((line) => line.code === 'P-K08-0555')).toBe(false)
  })

  it('压力当班报表与交接当班报表同源同四元组', async () => {
    await runAction('pressure', P0540(), '确认记录')
    await runAction('turnover', NIGHT(), '确认记录')
    const pressureLine = getPressureReport().find((line) => line.code === 'P-K08-0540')!
    const dutyLine = getOnDutyReport(NIGHT()).find((line) => line.code === 'P-K08-0540')!
    for (const field of ['code', 'timeText', 'value', 'station', 'ownerCode', 'ownerShift'] as const) {
      expect(pressureLine[field]).toBe(dutyLine[field])
    }
    expect(pressureLine.receipted).toBe(true)
    expect(pressureLine.receiptTurnoverCode).toBe('JJ-P-1208')
  })

  it('运营概览沿用原统计口径：回执台账不计入登记总量/待处理/异常', async () => {
    const before = loadOverview()
    await runAction('pressure', P0540(), '确认记录')
    await runAction('turnover', NIGHT(), '确认记录')
    await runAction('pressure', P0555(), '确认记录')
    lateSignToOrigin(NIGHT(), P0555())
    const after = loadOverview()
    // 模块数量与各模块 created 不变（回执写在独立键里）。
    expect(after.cards.find((c) => c.label === '业务模块')?.value).toBe(
      before.cards.find((c) => c.label === '业务模块')?.value,
    )
    const turnoverModule = after.modules.find((m) => m.name === '班组交接')!
    expect(turnoverModule.created).toBe(2)
    // 待处理仅随交接/压力状态流转变化，与回执条数无关。
    const pressureModule = after.modules.find((m) => m.name === '压力记录')!
    expect(pressureModule.created).toBe(4)
  })

  it('压力台账仍区分草稿和待确认，确认不改变台账字段口径', async () => {
    const created = createEntry('pressure', {
      压力数值: '1.90 MPa',
      记录桩号: 'K08',
      记录时刻: '2026-12-09 07:00',
      登记编号: 'P-K08-0700',
      负责人: '日班记录员',
      生效版本: 'v1',
      附注: '新登记草稿',
    })
    expect(created.ok).toBe(true)
    const draft = listEntries('pressure').items.find((r) => r['登记编号'] === 'P-K08-0700')!
    expect(draft.status).toBe('草稿')
    expect((await runAction('pressure', Number(draft.id), '提交确认')).ok).toBe(true)
    expect(
      listEntries('pressure').items.find((r) => Number(r.id) === Number(draft.id))?.status,
    ).toBe('待确认')
  })
})
