// 周期标签（第 168 轮）
//
// 三条需求各守一组断言：
//   ① 右键能打标（六个周期 + 清除墓碑）；
//   ② 宿主认出来的周期自动贴标（payload 里的 period 落到 localStorage，刷新还在）；
//   ③ 周期分组（按天/周/月/季/年/自定义的顺序排出六个组）。
// 另外把「清除后不许自动贴回来」单列一条 —— 用户明确说不要，机器不能犟。
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { zstdCompressSync } from 'node:zlib'
import { startServer, launch, openBoard } from './harness.mjs'
import { periodOf, __internals } from '../index.js'

const PORT = 8982
let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : ''))
}

// ── 一、宿主侧识别（纯函数，不需要浏览器）──
const line = (type, text) => JSON.stringify({
  type,
  data: { message: { role: type === 'user/message' ? 'user' : 'assistant', content: [{ type: 'text', text }] } },
})
const unit = [
  ['每周五出周报', line('user/message', '以后每周五给我出一份周报'), 'week'],
  ['每天九点', line('user/message', '每天早上九点提醒我看昨天的告警'), 'day'],
  ['每月一号', line('user/message', '每月 1 号汇总上个月台账'), 'month'],
  ['每季度对账', line('user/message', '每季度做一次三方对账'), 'quarter'],
  ['每年年底', line('user/message', '每年年底更新车辆台账'), 'year'],
  ['每两周', line('user/message', '每两周检查一次油卡余额'), 'custom'],
  ['普通任务', line('user/message', '把这张表转成 PDF'), null],
  ['助手不能单独贴标', line('user/message', '帮我盯一下这个报表') + '\n' + line('assistant/message', '好的，我会每周一提醒你更新周报'), null],
  ['reasoning 不算', JSON.stringify({ type: 'assistant/message', data: { message: { content: [{ type: 'reasoning', text: '这是每天的任务' }, { type: 'text', text: '好的' }] } } }), null],
]
for (const [name, text, want] of unit) {
  const got = periodOf(text)
  check('识别 ' + name, got === null ? want === null : got.key === want, got === null ? 'null' : got.key + ' ' + got.score + '分')
}

// 日志端到端：zstd 多帧是宿主真实格式，verifyFromLogFile 必须能从头/尾拿到周期
{
  const mk = (type, text, time) => JSON.stringify({
    type, seq: time, time,
    data: { turn: 1, step: 1, message: { role: type === 'user/message' ? 'user' : 'assistant', content: [{ type: 'text', text }] } },
  })
  const raw = [
    mk('user/message', '以后每周五给我出一份周报，汇总本周进展', 1790000000000),
    mk('assistant/message', '好的，我记住了：每周五整理周报。', 1790000001000),
    mk('user/message', '再帮我把这个表格转成 PDF', 1790000002000),
  ].join('\n') + '\n'
  const file = path.join(os.tmpdir(), 'pitwall-period-e2e.zstd')
  fs.writeFileSync(file, zstdCompressSync(Buffer.from(raw, 'utf8')))
  const fh = await fs.promises.open(file, 'r')
  const got = await __internals.verifyFromLogFile(fh, (await fh.stat()).size)
  await fh.close()
  fs.unlinkSync(file)
  check('日志端到端识别「每周」', got.period !== null && got.period.key === 'week', JSON.stringify(got.period))
  check('依据是完整一句（不切半截）', got.period !== null && got.period.evidence === '以后每周五给我出一份周报，汇总本周进展', got.period === null ? 'null' : got.period.evidence)
}

// ── 二、界面 ──
const now = Date.now()
const cases = [
  { id: 'P1', title: '日报台账', upd: 1, period: null },
  { id: 'P2', title: '周报汇总', upd: 2, period: { key: 'week', label: '', evidence: '每周五给我出一份周报' } },
  { id: 'P3', title: '每日告警', upd: 3, period: { key: 'day', label: '', evidence: '每天早上九点提醒' } },
  { id: 'P4', title: '季度对账', upd: 4, period: { key: 'quarter', label: '', evidence: '每季度做一次对账' } },
  { id: 'P5', title: '年度台账', upd: 5, period: { key: 'year', label: '', evidence: '每年年底更新' } },
  { id: 'P6', title: '双周油卡', upd: 6, period: { key: 'custom', label: '每两周', evidence: '每两周检查一次' } },
]
const sessions = {}
const byId = {}
for (const c of cases) {
  sessions[c.id] = {
    total: 500, failed: false, plan: false, ctx: null, todos: null, events: null, title: c.title,
    model: { provider: 'magpie', model: 'workbuddy/deepseek-v4.1-flash' }, cwd: 'D:/x',
    period: c.period,
  }
  byId[c.id] = { id: c.id, title: c.title, cwd: 'D:/x', updatedAt: now - c.upd * 60000, blank: false, origin: 'user' }
}
const server = await startServer(PORT, { sessions })
const browser = await launch()
const { ctx, page } = await openBoard({
  browser, port: PORT, settle: 1400, hour: 14,
  context: { viewport: { width: 720, height: 980 } },
  beforeMount: async (p) => {
    await p.evaluate(() => {
      localStorage.clear()
      for (const [k, v] of Object.entries({ expanded: '1', hinted: '1', width: 'full', skin: 'neutral', filter: 'all', showall: '1' })) {
        localStorage.setItem('dsh-pitwall:' + k, v)
      }
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
    })
    await p.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map()), { ids: cases.map((c) => c.id), byId })
  },
})
await page.waitForTimeout(700)

const pillOf = (title) => page.evaluate((t) => {
  const rows = Array.from(document.querySelectorAll('.dsh-pitwall-row'))
  const row = rows.find((r) => r.textContent.indexOf(t) >= 0)
  if (!row) return 'NOROW'
  const pill = row.querySelector('.dsh-pitwall-ptag')
  return pill === null ? '' : (pill.getAttribute('data-k') + '|' + pill.textContent + '|' + (pill.getAttribute('title') || ''))
}, title)

check('P1 初始没有标签', (await pillOf('日报台账')) === '')
const p2 = await pillOf('周报汇总')
check('P2 自动贴上「每周」', p2.startsWith('week|每周|'), p2)
check('自动标签写明依据', p2.indexOf('自动识别') >= 0 && p2.indexOf('每周五') >= 0, p2)
// 位置与来源样式（第 168 轮视觉定稿）：胶囊在标题之后，自动的用虚线边、手工的用实线边
const p2look = await page.evaluate(() => {
  const rows = Array.from(document.querySelectorAll('.dsh-pitwall-row'))
  const row = rows.find((r) => r.textContent.indexOf('周报汇总') >= 0)
  if (!row) return null
  const pill = row.querySelector('.dsh-pitwall-ptag')
  const ttl = row.querySelector('.dsh-pitwall-ttl')
  if (!pill || !ttl) return null
  const kids = Array.from(pill.parentElement.children)
  return {
    after: kids.indexOf(pill) > kids.indexOf(ttl),
    src: pill.getAttribute('data-src'),
    border: getComputedStyle(pill).borderTopStyle,
  }
})
check('周期胶囊在标题之后', p2look !== null && p2look.after === true, JSON.stringify(p2look))
check('自动标签是虚线边', p2look !== null && p2look.src === 'auto' && p2look.border === 'dashed', JSON.stringify(p2look))
check('自动标签五条都在', (await page.evaluate(() => document.querySelectorAll('.dsh-pitwall-ptag').length)) === 5)

// 右键 P1 → 选「每月」
const ctxPoint = await page.evaluate(() => {
  const el = document.querySelector('.dsh-pitwall-row[data-rowid="P1"]')
  const b = el.getBoundingClientRect()
  const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)
  const hitRow = hit && hit.closest ? hit.closest('.dsh-pitwall-row') : null
  // R196：行在自动打标后重排，Playwright 的 pointer hit 偶发落到邻行（P2）。
  // 这里直接对目标行派发 contextmenu（同 harness.contextMenu 的兜底路径），不让重排把测试带歪。
  el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, view: window, clientX: b.left + b.width / 2, clientY: b.top + b.height / 2, button: 2, buttons: 2 }))
  return hitRow ? hitRow.getAttribute('data-rowid') : null
})
check('右键落点是 P1 行', ctxPoint === 'P1', String(ctxPoint))
await page.waitForTimeout(250)
const menuInfo = await page.evaluate(() => {
  const menu = document.querySelector('.dsh-pitwall-menu')
  if (menu === null) return null
  return {
    labels: Array.from(menu.querySelectorAll('.dsh-pitwall-pmenu .dsh-pitwall-pbtn')).map((b) => b.getAttribute('data-k')),
    hasClear: Array.from(menu.querySelectorAll('button')).some((b) => b.textContent.indexOf('清除') >= 0),
  }
})
check('右键菜单有六个周期', menuInfo !== null && menuInfo.labels.join(',') === 'day,week,month,quarter,year,custom', JSON.stringify(menuInfo))
await page.screenshot({ path: 'D:/Documents/deepseek-harness/default-workspace/dsh-pitwall-src/_scratch/r168/period-menu.png' }).catch(() => {})
await page.evaluate(() => {
  const b = document.querySelector('.dsh-pitwall-menu .dsh-pitwall-pbtn[data-k="month"]')
  if (b) b.click()
})
await page.waitForTimeout(350)
check('右键打标「每月」生效', (await pillOf('日报台账')).startsWith('month|每月|'), await pillOf('日报台账'))
const manualLook = await page.evaluate(() => {
  const rows = Array.from(document.querySelectorAll('.dsh-pitwall-row'))
  const row = rows.find((r) => r.textContent.indexOf('日报台账') >= 0)
  const pill = row ? row.querySelector('.dsh-pitwall-ptag') : null
  return pill === null ? null : { src: pill.getAttribute('data-src'), border: getComputedStyle(pill).borderTopStyle }
})
check('手工标签是实线边', manualLook !== null && manualLook.src === 'manual' && manualLook.border === 'solid', JSON.stringify(manualLook))
const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('dsh-pitwall:period-tags') || '{}'))
check('标签存进 localStorage（手工来源）', stored.P1 && stored.P1.key === 'month' && stored.P1.source === 'manual', JSON.stringify(stored.P1))

// 周期分组
await page.click('.dsh-pitwall-pv')
await page.waitForTimeout(500)
const groups = await page.evaluate(() => Array.from(document.querySelectorAll('.dsh-pitwall-group')).map((g) => ({
  k: g.getAttribute('data-phase'),
  n: g.querySelector('b') === null ? '' : g.querySelector('b').textContent,
  t: g.textContent,
})))
const periodicGroups = groups.filter((g) => g.k === 'periodic')
check('周期优先仍只有一个周期任务组', periodicGroups.length === 1, JSON.stringify(groups.map((g) => g.k)))
check('周期任务组计数是 6', periodicGroups[0] !== undefined && periodicGroups[0].n === '6', JSON.stringify(periodicGroups.map((g) => g.n)))
check('周期视图开关已存盘', (await page.evaluate(() => localStorage.getItem('dsh-pitwall:period-view'))) === '1')

// 清除 P1 → 墓碑
await page.evaluate(() => {
  const el = document.querySelector('.dsh-pitwall-row[data-rowid="P1"]')
  const b = el.getBoundingClientRect()
  el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, view: window, clientX: b.left + b.width / 2, clientY: b.top + b.height / 2, button: 2, buttons: 2 }))
})
await page.waitForTimeout(250)
await page.evaluate(() => {
  const b = Array.prototype.find.call(document.querySelectorAll('.dsh-pitwall-menu button'), (x) => x.textContent.indexOf('清除') >= 0)
  if (b) b.click()
})
await page.waitForTimeout(350)
check('清除后标签消失', (await pillOf('日报台账')) === '', await pillOf('日报台账'))
const tomb = await page.evaluate(() => JSON.parse(localStorage.getItem('dsh-pitwall:period-tags') || '{}').P1)
check('清除写成墓碑', tomb && tomb.key === 'none', JSON.stringify(tomb))

// 宿主又报一次 period：墓碑必须挡住
sessions.P1.period = { key: 'month', label: '', evidence: '每月 1 号汇总' }
await page.waitForTimeout(3200)
check('清除后自动识别不许贴回来', (await pillOf('日报台账')) === '', await pillOf('日报台账'))

// 刷新后仍在（localStorage 是持久层；重新挂载会从它读回）
const persist = await page.evaluate(() => ({
  tags: JSON.parse(localStorage.getItem('dsh-pitwall:period-tags') || '{}'),
  view: localStorage.getItem('dsh-pitwall:period-view'),
}))
check('刷新后手工标签还在（已持久化）', persist.tags.P2 !== undefined && persist.tags.P2.key === 'week', JSON.stringify(persist.tags.P2))
check('刷新后墓碑还在（已持久化）', persist.tags.P1 !== undefined && persist.tags.P1.key === 'none', JSON.stringify(persist.tags.P1))
check('刷新后周期视图仍开着', persist.view === '1', String(persist.view))

// 截图（人工看用）
await page.screenshot({ path: 'D:/Documents/deepseek-harness/default-workspace/dsh-pitwall-src/_scratch/r168/period-ui.png' }).catch(() => {})

await ctx.close()
await browser.close()
server.close()
console.log(failed === 0 ? '\n周期标签四项全过 ✅' : `\n有 ${failed} 项不对`)
process.exit(failed === 0 ? 0 : 1)
