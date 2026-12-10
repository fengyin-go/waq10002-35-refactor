import { chromium } from 'playwright-core'

const BASE = 'http://127.0.0.1:4173'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const fail = (m) => { console.error('✗ ' + m); process.exitCode = 1 }
const ok = (m) => console.log('✓ ' + m)

const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true })
const context = await browser.newContext() // 空缓存
const page = await context.newPage()

const byId = (id) => `[data-testid="${id}"]`
const confirmPressure = async (rowId) => {
  await page.click('a.nav-item:has-text("压力记录")')
  await page.waitForSelector(byId(`row-${rowId}`))
  await page.click(byId(`action-${rowId}-确认记录`))
  await page.waitForFunction(
    (id) => document.querySelector(`[data-testid="row-${id}"][data-status="已确认"]`) !== null,
    rowId,
  )
}

await page.goto(BASE + '/turnover', { waitUntil: 'networkidle' })
await page.waitForSelector(byId('turnover-card-1'))

// 先确认 0540，办理夜班；再迟到确认 0555（夜班已办成、日班待确认）
await confirmPressure(1)
await page.click('a.nav-item:has-text("班组交接")')
await page.click(byId('action-1-确认记录'))
await page.waitForFunction(
  () => document.querySelector('[data-testid="turnover-status-1"]')?.textContent?.trim() === '已确认',
)
await confirmPressure(2)
await confirmPressure(3) // 日班 0600 也确认

// 日班尚未办成时，「随下一班补收」按钮应禁用
await page.click('a.nav-item:has-text("班组交接")')
await page.click(byId('open-recon-1'))
await page.waitForSelector(byId('late-line-2'))
const disabled = await page.getAttribute(byId('late-next-2'), 'disabled')
if (disabled !== null) ok('日班未办成时「随下一班补收」禁用')
else fail('日班未办成时补收按钮应禁用')
const originReceiptBefore = await page.$$eval(
  '[data-testid^="receipt-item-"]',
  (els) => els.map((e) => e.getAttribute('data-testid')),
)
await page.click(byId('recon-close'))

// 办理日班
await page.click(byId('action-2-确认记录'))
await page.waitForFunction(
  () => document.querySelector('[data-testid="turnover-status-2"]')?.textContent?.trim() === '已确认',
)
const dayCount = await page.textContent(byId('turnover-count-2'))
if (dayCount?.trim() === '1') ok('日班办成时回执仅 0600，未自动吞迟到记录')
else fail('日班回执提前包含迟到记录：' + dayCount)

// 打开夜班对账，迟到仍待办；改走「随下一班补收」
await page.click(byId('open-recon-1'))
await page.waitForSelector(byId('late-line-2'))
await page.click(byId('late-next-2'))
await sleep(150)
const poolGone = await page.$(byId('late-line-2'))
if (!poolGone) ok('随日班补收后迟到记录不再是待办')
else fail('补收后迟到记录仍在待办')
await page.click(byId('recon-close'))

// 日班回执：含 0600 与迟到的 0555，且 0555 标明原属夜班
await page.click(byId('open-recon-2'))
await page.waitForSelector(byId('receipt-2'))
await page.waitForSelector(byId('receipt-item-2'))
const dayItems = await page.$$eval(byId('receipt-2') + ' [data-testid^="receipt-item-"]', (els) =>
  els.map((e) => ({ id: e.getAttribute('data-testid'), late: e.classList.contains('is-late'), text: e.textContent })),
)
console.log(JSON.stringify(dayItems, null, 0))
const late = dayItems.find((i) => i.id === 'receipt-item-2')
const own = dayItems.find((i) => i.id === 'receipt-item-3')
if (late?.late && late.text.includes('JJ-P-1208') && late.text.includes('夜班'))
  ok('日班补收的 0555 标明原属夜班 JJ-P-1208')
else fail('补收记录原班次标注错误')
if (own && !own.late) ok('日班本班 0600 正常签收且非迟到')
else fail('日班 0600 状态错误')

// 夜班原回执仍只有 0540
await page.click(byId('recon-close'))
await page.click(byId('open-recon-1'))
await page.waitForSelector(byId('receipt-1'))
const nightItems = await page.$$eval(byId('receipt-1') + ' [data-testid^="receipt-item-"]', (els) =>
  els.map((e) => e.getAttribute('data-testid')),
)
if (nightItems.length === 1 && nightItems[0] === 'receipt-item-1')
  ok('夜班原回执仍只有 P-K08-0540，追加记录落在日班回执且可追溯')
else fail('夜班原回执被污染：' + nightItems.join(','))

await browser.close()
if (process.exitCode) { console.error('\n存在失败用例'); process.exit(1) }
console.log('\n随日班补收路径全部通过')
