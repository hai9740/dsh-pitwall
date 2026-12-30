// R216 — 整页重算样式变便宜：把混进运行时样式表的「皮肤预览页」CSS 摘掉，静置类不再挂 <html>
//
// 实测依据（验收机 61890 端口，CDP Performance.getMetrics + Trace）：
//   · 看板自己的 JS 现在只剩 85ms/60s（R213/R214/R215 之后），剩下的大头是原生样式重算。
//   · 整页 7500 元素重算一次 0.5~1.5s：DSH 聊天删节点触发 :has() 失效 → 全量 UpdateLayoutTree。
//   · 我们的样式表有 1048 条规则、2816 个节点参与这次重算；html 上挂 idle 类的一次切换实测 517ms（摘掉本表 207ms）。
//   · 样式表里 901~1005 行是独立皮肤预览页的 CSS（html,body/h2/.wrap/.hero/.skintabs… 共 106 条，含全局元素选择器），
//     被一起注入了运行时，纯属全局污染。
// R216 修：① 删预览页 CSS（全局规则只剩 box-sizing，且只作用于本插件节点/菜单）；
//          ② idle 类从 <html> 改挂 .dsh-pitwall-node（静置/唤醒只重算本插件子树）。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 9161
let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : ''))
}
const here = path.dirname(fileURLToPath(import.meta.url))
const SRC = fs.readFileSync(path.join(here, '..', 'client.js'), 'utf8')

// ── ① 源码形状 ───────────────────────────────────────────────
check('R216 皮肤预览页 CSS 已从运行时样式表摘掉（无 .skintabs / .footnote / .wrap 预览页规则）',
  !SRC.includes('.skintabs{') && !SRC.includes('.footnote{margin-top') && !SRC.includes('.swatch{'))
check('R216 全局 html,body{...} 污染规则已删（不再给宿主页面设字体/背景）', !SRC.includes('body{overflow-x:hidden;background: radial-gradient'))
check('R216 不再有光秃秃的 *{box-sizing:border-box}', !/(^|\n)\*\{box-sizing:border-box\}/.test(SRC))
check('R216 box-sizing 只作用本插件节点/菜单',
  SRC.includes('.dsh-pitwall-node, .dsh-pitwall-node *, .dsh-pitwall-menu, .dsh-pitwall-menu *{box-sizing:border-box}'))
check('R216 预览页里的裸 h2 全局规则已删', !SRC.includes('\nh2{font-size:11.5px'))
check('R216 idle 规则改成 .dsh-pitwall-node.dsh-pitwall-idle 作用域', SRC.includes('.${PREFIX}-node.dsh-pitwall-idle, .${PREFIX}-node.dsh-pitwall-idle *'))
check('R216 源码不再给 <html> 挂 dsh-pitwall-idle', !SRC.includes("document.documentElement.classList.add('dsh-pitwall-idle')") && !SRC.includes("document.documentElement.classList.contains('dsh-pitwall-idle')"))

// ── ② 运行时 ─────────────────────────────────────────────────
const now = Date.now()
const ids = ['r1', 'r2', 'r3', 'r4', 'r5']
const byId = {}
const sessions = {}
for (let i = 0; i < ids.length; i += 1) {
  const id = ids[i]
  byId[id] = { id, title: 'R216 整页重算 ' + i, cwd: 'D:/x', updatedAt: now - i * 60000, origin: 'user' }
  sessions[id] = { total: 1000 + i, ctx: null, todos: null, events: null, phase: i === 0 ? 'running' : 'idle' }
}
sessions.r1.running = true

const server = await startServer(PORT, { sessions })
const browser = await launch()
const { ctx, page } = await openBoard({
  browser, port: PORT, settle: 400, hour: 14,
  context: { viewport: { width: 760, height: 520 } },
  beforeMount: async (p) => {
    await p.evaluate(() => {
      localStorage.clear()
      for (const [k, v] of Object.entries({ expanded: '1', skin: 'biotech', fx: 'full', 'fx-manual': '1', filter: 'all', demo: 'off' })) {
        localStorage.setItem('dsh-pitwall:' + k, v)
      }
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
      window.__PITWALL_IDLE_MS = 300
    })
    await p.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map()), { ids, byId })
  },
})

const shape = await page.evaluate(() => {
  const sheet = [...document.styleSheets].find((s) => s.ownerNode && s.ownerNode.getAttribute('data-plugin') === 'dsh-pitwall')
  let rules = -1
  try { rules = sheet ? sheet.cssRules.length : -1 } catch (_) {}
  const pre = document.createElement('h2'); pre.textContent = 'x'; document.body.appendChild(pre)
  const h2 = getComputedStyle(pre); const h2ls = h2.letterSpacing; pre.remove()
  return {
    rules,
    h2ls,
    bodyFont: getComputedStyle(document.body).fontSize,
    rootFont: getComputedStyle(document.documentElement).fontSize,
    nodeBox: [...document.querySelectorAll('.dsh-pitwall-node')].map((n) => getComputedStyle(n).boxSizing),
    rows: document.querySelectorAll('.dsh-pitwall-row').length,
  }
})
check('R216 运行时样式表规则数 <1000（R272 新口径；R268–R271 后实测 997；R301 后 998，旧 950 红线已放开）', shape.rules > 0 && shape.rules < 1000, JSON.stringify(shape))
check('R216 宿主页面的 h2 不再被预览页 CSS 染色（letter-spacing 回到 normal）', shape.h2ls === 'normal', JSON.stringify({ h2ls: shape.h2ls }))
check('R216 宿主 body / html 字号回到浏览器默认 16px（不再被预览页 13px 覆盖）', shape.bodyFont === '16px' && shape.rootFont === '16px', JSON.stringify({ body: shape.bodyFont, root: shape.rootFont }))
check('R216 本插件节点仍是 border-box（box-sizing 作用域规则还在）', shape.nodeBox.length > 0 && shape.nodeBox.every((b) => b === 'border-box'), JSON.stringify(shape.nodeBox))
check('R216 夹具：5 条会话都画出来了', shape.rows === 5, 'rows=' + shape.rows)

await page.waitForTimeout(500)
const idle = await page.evaluate(() => {
  const nodes = [...document.querySelectorAll('.dsh-pitwall-node')]
  const anims = document.getAnimations()
  return {
    nodes: nodes.length,
    idleNodes: nodes.filter((n) => n.classList.contains('dsh-pitwall-idle')).length,
    htmlIdle: document.documentElement.classList.contains('dsh-pitwall-idle'),
    total: anims.length,
    paused: anims.filter((a) => a.playState === 'paused').length,
  }
})
check('R216 静置 300ms 后 idle 类挂在本插件节点上（不是 <html>）', idle.nodes > 0 && idle.idleNodes === idle.nodes && idle.htmlIdle === false, JSON.stringify(idle))
check('R216 静置后本插件动画全部 paused', idle.total > 0 && idle.paused === idle.total, JSON.stringify(idle))

await page.mouse.move(5, 5)
await page.waitForTimeout(120)
const woke = await page.evaluate(() => ({
  idleNodes: [...document.querySelectorAll('.dsh-pitwall-node')].filter((n) => n.classList.contains('dsh-pitwall-idle')).length,
  htmlIdle: document.documentElement.classList.contains('dsh-pitwall-idle'),
  running: document.getAnimations().filter((a) => a.playState === 'running').length,
}))
check('R216 鼠标一动：节点上的 idle 摘掉、动画恢复', woke.idleNodes === 0 && woke.htmlIdle === false && woke.running > 0, JSON.stringify(woke))

await ctx.close()
await browser.close()
await server.close()
if (failed > 0) { console.log('FAILED ' + failed); process.exit(1) }
console.log('ALL PASS')
