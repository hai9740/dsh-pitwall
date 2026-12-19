// R222 — 「一键已完成」：把整个已达成组一次标为已读（清空该组，停掉循环达成动画）
//
// 先生：累积了很多条一直播放的已达成循环动画时，不想一条条点 → 一键已完成把整个已达成分组清空。
// 设计：只在「已达成」组头后放一个按钮（1 个 DOM 节点，不挂每行、不加监听/定时器/订阅）；
// 点击走与「点这一行」完全相同的 ack 语义（doneAck[id]=updatedAt + 从 unread 本地表删），
// 一次性 setState 批处理 → 整个 done 组变回 idle；4 秒内可撤销（复用既有 armUndo 的 4s 计时器）。
// 不碰 group 的折叠（stopPropagation），键盘可 Tab 到（原生 button + aria-label）。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 9174
let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : ''))
}
const here = path.dirname(fileURLToPath(import.meta.url))
const SRC = fs.readFileSync(path.join(here, '..', 'client.js'), 'utf8')

// ── ① 源码形状 ───────────────────────────────────────────────
check('R222 有 .dsh-pitwall-gack 的样式', SRC.includes('.${PREFIX}-gack{'))
check('R222 只在已达成组后插入 gack（group === done）', SRC.includes("it.kind === 'group' && it.phase === 'done' && it.count > 0") && SRC.includes("kind: 'gack'"))
check('R222 gack 是原生 button + aria-label + title', SRC.includes("className: PREFIX + '-gack'") && SRC.includes("'aria-label': t('ackAllDoneAria')"))
check('R222 有 ackDoneGroup（批量 ack，不走每行单独 ackSession）', SRC.includes('const ackDoneGroup = React.useCallback('))
check('R222 有「一键已完成」字典（zh/en）', SRC.includes("ackAllDone: '一键已完成'") && SRC.includes("ackAllDone: 'Clear achieved'"))

// ── ② 运行时 ─────────────────────────────────────────────────
const now = Date.now()
const ids = ['d1', 'd2', 'd3', 'i1', 'r1']
const byId = {}
const sessions = {}
for (let i = 0; i < ids.length; i += 1) {
  const id = ids[i]
  byId[id] = { id, title: 'R222 一键已完成 ' + i, cwd: 'D:/x', updatedAt: now - (i + 5) * 60000, origin: 'user' }
  sessions[id] = { total: 1000, ctx: null, todos: null, events: null, phase: 'idle' }
}
const server = await startServer(PORT, { sessions })
const browser = await launch()
const { ctx, page } = await openBoard({
  browser, port: PORT, settle: 500, hour: 14,
  context: { viewport: { width: 760, height: 700 } },
  beforeMount: async (p) => {
    await p.evaluate(() => {
      localStorage.clear()
      for (const [k, v] of Object.entries({ expanded: '1', skin: 'biotech', fx: 'full', 'fx-manual': '1', filter: 'all', showall: '1', hinted: '1', width: 'full' })) localStorage.setItem('dsh-pitwall:' + k, v)
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
    })
    await p.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map([['d1', { completionUnread: true }], ['d2', { completionUnread: true }], ['d3', { completionUnread: true }], ['r1', { running: true }]])), { ids, byId })
  },
})
await page.waitForTimeout(500)

const snap = () => page.evaluate(() => {
  const groups = [...document.querySelectorAll('.dsh-pitwall-group')].map((g) => ({ phase: g.getAttribute('data-phase'), count: g.getAttribute('data-count'), text: g.textContent.trim() }))
  const gack = document.querySelector('.dsh-pitwall-gack')
  return {
    groups,
    gack: gack === null ? null : { text: gack.textContent.trim(), aria: gack.getAttribute('aria-label'), title: gack.getAttribute('title'), prevPhase: gack.previousElementSibling ? gack.previousElementSibling.getAttribute('data-phase') : null },
    gackCount: document.querySelectorAll('.dsh-pitwall-gack').length,
    doneRows: document.querySelectorAll('.dsh-pitwall-row[data-phase="done"]').length,
    loopFx: document.querySelectorAll('.bio-burst-loop').length,
    unread: localStorage.getItem('dsh-pitwall:unread'),
    ack: localStorage.getItem('dsh-pitwall:done-ack'),
    fold: localStorage.getItem('dsh-pitwall:groupfold'),
    undo: document.querySelector('.dsh-pitwall-undo') ? document.querySelector('.dsh-pitwall-undo').textContent.trim() : null,
    nested: document.querySelectorAll('button button, [role="button"] [role="button"]').length,
  }
})

const s0 = await snap()
const doneGroup = s0.groups.find((g) => g.phase === 'done')
check('R222 夹具：已达成组 3 条', !!doneGroup && doneGroup.count === '3', JSON.stringify(s0.groups))
check('R222 已达成组头后正好 1 个「一键已完成」按钮', s0.gackCount === 1 && s0.gack !== null && s0.gack.text === '一键已完成' && s0.gack.prevPhase === 'done', JSON.stringify(s0.gack))
check('R222 按钮有 aria-label 与说明 title', s0.gack.aria.indexOf('一键已完成') >= 0 && s0.gack.title.length > 0, JSON.stringify({ a: s0.gack.aria, t: s0.gack.title }))
check('R222 没给别的组/每行加按钮（只 1 个 gack，嵌套按钮 0）', s0.gackCount === 1 && s0.nested === 0, JSON.stringify({ g: s0.gackCount, n: s0.nested }))
check('R222 三条已达成都有循环动画（bio-burst-loop 3）', s0.loopFx === 3, 'loopFx=' + s0.loopFx)

// 点「一键已完成」→ 整个组清空
await page.evaluate(() => document.querySelector('.dsh-pitwall-gack').click())
await page.waitForTimeout(300)
const s1 = await snap()
check('R222 点一下：已达成组整个没了（无 done group）', s1.groups.every((g) => g.phase !== 'done'), JSON.stringify(s1.groups))
check('R222 点一下：3 条 done 都不再是 done（回到 idle）', s1.doneRows === 0, 'doneRows=' + s1.doneRows)
check('R222 点一下：循环动画全部停（bio-burst-loop 0）', s1.loopFx === 0, 'loopFx=' + s1.loopFx)
check('R222 点一下：done-ack 记下 3 条、unread 清掉', (s1.ack || '').includes('d1') && (s1.ack || '').includes('d2') && (s1.ack || '').includes('d3') && (s1.unread || '') === '', JSON.stringify({ ack: (s1.ack || '').slice(0, 80), unread: s1.unread }))
check('R222 点一下没触发折叠（groupfold 不动）', s1.fold === s0.fold, JSON.stringify({ a: s0.fold, b: s1.fold }))
check('R222 4 秒内可撤销：出现「已清空已达成」撤销条', s1.undo !== null && s1.undo.indexOf('已清空已达成') >= 0, String(s1.undo))

// 撤销：恢复原样
await page.evaluate(() => document.querySelector('.dsh-pitwall-undo').click())
await page.waitForTimeout(300)
const s2 = await snap()
check('R222 撤销后：已达成组回来 3 条，循环动画回来', !!s2.groups.find((g) => g.phase === 'done' && g.count === '3') && s2.doneRows === 3 && s2.loopFx === 3, JSON.stringify({ groups: s2.groups, done: s2.doneRows, loop: s2.loopFx }))
check('R222 撤销后：按钮也回来', s2.gackCount === 1, 'gack=' + s2.gackCount)

await ctx.close()
await browser.close()
await server.close()
if (failed > 0) { console.log('FAILED ' + failed); process.exit(1) }
console.log('ALL PASS')
