import { chromium } from 'playwright-core'

const BASE = 'http://127.0.0.1:4173'
const EXEC = '/usr/bin/chromium'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const fail = (msg) => { console.error('✗ ' + msg); process.exitCode = 1 }
const ok = (msg) => console.log('✓ ' + msg)

const browser = await chromium.launch({ executablePath: EXEC, headless: true })
// 空缓存：全新上下文，不带任何历史存储/缓存。
const context = await browser.newContext()
const page = await context.newPage()

const jsLoads = []
let phase = 'initial'
page.on('response', async (resp) => {
  const url = resp.url()
  if (!url.startsWith(BASE)) return
  const type = resp.headers()['content-type'] || ''
  if (!type.includes('javascript') && !url.endsWith('.js')) return
  let bytes = Number(resp.headers()['content-length'])
  if (!bytes) {
    try { bytes = (await resp.body()).length } catch { bytes = 0 }
  }
  jsLoads.push({ phase, url: url.replace(BASE, ''), bytes })
})

const sumPhase = (name) =>
  jsLoads.filter((l) => l.phase === name).reduce((s, l) => s + l.bytes, 0)
const chunkLoaded = (part) => jsLoads.some((l) => l.url.includes(part))

// ── 1. 直达班组交接（冷启动），统计展开对账前的同源 JS 解码体积 ──────────────
phase = 'initial'
await page.goto(BASE + '/turnover', { waitUntil: 'networkidle' })
await page.waitForSelector('[data-testid="turnover-card-1"]')
const initialBytes = sumPhase('initial')
console.log(`展开对账前同源 JS 解码体积：${initialBytes} 字节`)
if (initialBytes <= 150000) ok('展开对账前体积 ≤ 150000')
else fail(`展开对账前体积超限：${initialBytes}`)

if (!chunkLoaded('ReconciliationPanel')) ok('对账专用分块尚未加载')
else fail('对账分块在打开对账前就被加载')

// 两张交接单都待确认，回执计数为 0
for (const id of [1, 2]) {
  const status = await page.textContent(`[data-testid="turnover-status-${id}"]`)
  const count = await page.textContent(`[data-testid="turnover-count-${id}"]`)
  if (status?.trim() === '待确认' && count?.trim() === '0') ok(`交接单 ${id} 初始为待确认、回执 0 条`)
  else fail(`交接单 ${id} 初始状态异常：${status}/${count}`)
}

// ── 2. 打开夜班对账：当班报表只含夜班窗口读数，0600 与 K80 不在其中 ─────────
await page.click('[data-testid="open-recon-1"]')
await page.waitForSelector('[data-testid="reconciliation-panel"]')
await sleep(100)
if (chunkLoaded('ReconciliationPanel')) ok('展开对账后才加载对账专用分块')
else fail('展开对账后仍未加载对账分块')

const nightLines = await page.$$eval(
  '[data-testid^="onduty-line-"]',
  (els) => els.map((e) => e.getAttribute('data-testid').replace('onduty-line-', '')),
)
if (nightLines.includes('1') && nightLines.includes('2') && !nightLines.includes('3') && !nightLines.includes('4'))
  ok('夜班当班报表含 0540/0555，不含日班 0600 与 K80')
else fail('夜班当班报表窗口归属错误：' + nightLines.join(','))
await page.click('[data-testid="recon-close"]')

// ── 3. 只确认压力原记录 P-K08-0540，交接单仍待确认 ──────────────────────────
await page.click('a.nav-item:has-text("压力记录")')
await page.waitForSelector('[data-testid="row-1"]')
await page.click('[data-testid="action-1-确认记录"]')
await page.waitForFunction(
  () => document.querySelector('[data-testid="row-1"][data-status="已确认"]') !== null,
)
ok('P-K08-0540 已在压力台账确认')

await page.click('a.nav-item:has-text("班组交接")')
await page.waitForSelector('[data-testid="turnover-card-1"]')
const stillPending = await page.textContent('[data-testid="turnover-status-1"]')
if (stillPending?.trim() === '待确认') ok('仅确认压力原记录时夜班交接单仍待确认')
else fail('打开对账/确认压力后交接单被提前办理：' + stillPending)

// ── 4. 接班员实际办理夜班交接，回执只有 P-K08-0540 ──────────────────────────
await page.click('[data-testid="action-1-确认记录"]')
await page.waitForFunction(
  () => document.querySelector('[data-testid="turnover-status-1"]')?.textContent?.trim() === '已确认',
)
ok('夜班交接单已办成（已确认）')
const nightCount = await page.textContent('[data-testid="turnover-count-1"]')
if (nightCount?.trim() === '1') ok('夜班回执签收 1 条压力记录')
else fail('夜班回执条数异常：' + nightCount)

await page.click('[data-testid="open-recon-1"]')
await page.waitForSelector('[data-testid="receipt-1"]')
const receiptItems = await page.$$eval(
  '[data-testid^="receipt-item-"]',
  (els) => els.map((e) => e.getAttribute('data-testid').replace('receipt-item-', '')),
)
if (receiptItems.length === 1 && receiptItems[0] === '1') ok('夜班回执仅含 P-K08-0540')
else fail('夜班回执内容错误：' + receiptItems.join(','))
await page.click('[data-testid="recon-close"]')

// ── 5. 迟到确认 P-K08-0555，进入迟到待办并由夜班补签 ────────────────────────
await page.click('a.nav-item:has-text("压力记录")')
await page.waitForSelector('[data-testid="row-2"]')
await page.click('[data-testid="action-2-确认记录"]')
await page.waitForFunction(
  () => document.querySelector('[data-testid="row-2"][data-status="已确认"]') !== null,
)
ok('P-K08-0555 迟到确认')

await page.click('a.nav-item:has-text("班组交接")')
await page.click('[data-testid="open-recon-1"]')
await page.waitForSelector('[data-testid="late-line-2"]')
ok('迟到对账显示 P-K08-0555 待办，与日班新记录区分')
await page.click('[data-testid="late-origin-2"]')
await page.waitForSelector('[data-testid="receipt-item-2"].is-late')
const afterSign = await page.$$eval(
  '[data-testid^="receipt-item-"]',
  (els) => els.map((e) => e.getAttribute('data-testid').replace('receipt-item-', '')),
)
if (afterSign.includes('1') && afterSign.includes('2')) ok('夜班补签后回执含 0540 与迟到的 0555')
else fail('夜班补签结果错误：' + afterSign.join(','))
// 补签后不再是待办
const stillLate = await page.$('[data-testid="late-line-2"]')
if (!stillLate) ok('已交接的迟到记录再次对账不显示为待办')
else fail('迟到记录补签后仍出现在待办')

// ── 6. 刷新页面：回执持久化，原编号/状态仍可查 ───────────────────────────────
await page.reload({ waitUntil: 'networkidle' })
await page.waitForSelector('[data-testid="turnover-card-1"]')
const codeText = await page.textContent('[data-testid="turnover-card-1"]')
const afterReloadStatus = await page.textContent('[data-testid="turnover-status-1"]')
if (codeText?.includes('JJ-P-1208') && afterReloadStatus?.trim() === '已确认')
  ok('刷新后夜班原单编号 JJ-P-1208 与已确认状态照常可查')
else fail('刷新后夜班原单信息丢失')
await page.click('[data-testid="open-recon-1"]')
await page.waitForSelector('[data-testid="receipt-item-2"].is-late')
const persisted = await page.$$eval(
  '[data-testid^="receipt-item-"]',
  (els) => els.map((e) => e.getAttribute('data-testid').replace('receipt-item-', '')),
)
if (persisted.includes('1') && persisted.includes('2')) ok('刷新后交接回执仍可查到实际接下的压力记录')
else fail('刷新后回执丢失：' + persisted.join(','))

// 重复提交已确认交接单，不能再给同一迟到记录生成回执
await page.click('[data-testid="recon-close"]')
const beforeDup = await page.textContent('[data-testid="turnover-count-1"]')
await page.click('[data-testid="action-1-确认记录"]')
await sleep(200)
const afterDup = await page.textContent('[data-testid="turnover-count-1"]')
if (beforeDup === afterDup) ok('重复确认已办成交接单未重复生成回执')
else fail('重复确认导致回执变化：' + beforeDup + ' -> ' + afterDup)

// ── 7. 日班 P-K08-0600 照常办理，K80 不进 K08 日班回执 ───────────────────────
await page.click('a.nav-item:has-text("压力记录")')
await page.waitForSelector('[data-testid="row-3"]')
await page.click('[data-testid="action-3-确认记录"]')
await page.waitForFunction(
  () => document.querySelector('[data-testid="row-3"][data-status="已确认"]') !== null,
)
await page.click('a.nav-item:has-text("班组交接")')
await page.click('[data-testid="action-2-确认记录"]')
await page.waitForFunction(
  () => document.querySelector('[data-testid="turnover-status-2"]')?.textContent?.trim() === '已确认',
)
const dayCount = await page.textContent('[data-testid="turnover-count-2"]')
if (dayCount?.trim() === '1') ok('日班回执签收 1 条（P-K08-0600）')
else fail('日班回执条数异常：' + dayCount)
await page.click('[data-testid="open-recon-2"]')
await page.waitForSelector('[data-testid="receipt-2"]')
const dayItems = await page.$$eval(
  '[data-testid^="receipt-item-"]',
  (els) => els.map((e) => e.getAttribute('data-testid').replace('receipt-item-', '')),
)
if (dayItems.length === 1 && dayItems[0] === '3') ok('日班回执仅 P-K08-0600，K80 未进入')
else fail('日班回执内容错误：' + dayItems.join(','))
const k80Receipt = await page.$('[data-testid="receipt-item-4"]')
if (!k80Receipt) ok('隔壁 K80 读数未出现在任何 K08 回执')
else fail('K80 读数误入 K08 回执')

// ── 8. 运营概览仍按原口径统计 ────────────────────────────────────────────────
await page.click('[data-testid="recon-close"]')
await page.click('a.nav-item:has-text("运营概览")')
await page.waitForSelector('.stat-card')
const cards = await page.$$eval('.stat-card', (els) =>
  els.map((e) => ({ label: e.querySelector('.stat-label')?.textContent, value: e.querySelector('.stat-value')?.textContent })),
)
console.log('运营概览卡片：', JSON.stringify(cards))
const turnoverRow = await page.textContent('table.data-table tr:has-text("班组交接")')
const pressureRowOverview = await page.textContent('table.data-table tr:has-text("压力记录")')
if (turnoverRow?.includes('2') && pressureRowOverview?.includes('4'))
  ok('运营概览登记总量沿用原口径（交接 2、压力 4），回执未计入')
else fail('运营概览口径被回执污染：' + turnoverRow + ' / ' + pressureRowOverview)

await browser.close()
if (process.exitCode) { console.error('\n存在失败用例'); process.exit(1) }
console.log('\n全部端到端用例通过')
