// R258 — 同一会话里的其它标签页（上下文 / 编队 / 统计 …）也要隐藏看板
//
// 先生原话（2026-12-26，截图停在「编队」）： 「切换到除了对话的其他标签页也要隐藏插件窗口」
//
// R256 的 guard 看 layout.activePanelId（null = 会话视图，非 null = 插件页/设置页），
// 但会话内的「对话 / 上下文 / 编队 / 统计」是 DSH 的 conversation.view 标签页（dsh-context 等注册的），
// 切过去时 activePanelId 仍是 null —— 因此 R256 拦不住。
// shell.overlay 是 root 作用域拿不到会话内 hook，所以读 DSH 自己渲染的视图标签条：
//   [data-conversation-tabs] 里 role="tab" 的 aria-selected；对话是 chat 视图（order 0）= 第一个可见标签。
//   第一个标签不是选中态 → 返回 null（整块不渲染）；没有标签条 → 按对话页处理（宁可不隐藏也不错杀）。
//
// 本组：夹具在 body 里放一条真实的 `[data-conversation-tabs]` 标签条（对话/上下文/编队/统计），
//   验证：对话选中 → 看板在；切到 编队 / 上下文 → 一个节点都不留；切回对话 → 回来；
//   标签条消失（空白新会话）→ 显示；R256 的 activePanelId guard 仍生效。
// 反假对照（手工）：PITWALL_CLIENT=上一版（无 R258）时第 2/3/4/5 条必须红。
// @browser-group
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = Number(process.env.R258_PORT || 9499)
const now = Date.now()
const M = 60000
const ids = ['S-RUN', 'S-IDLE']
const byId = {
  'S-RUN': { id: 'S-RUN', title: 'R258 在跑', cwd: 'D:/r258', updatedAt: now - 1 * M, blank: false, origin: 'user' },
  'S-IDLE': { id: 'S-IDLE', title: 'R258 空闲', cwd: 'D:/r258', updatedAt: now - 20 * M, blank: false, origin: 'user' },
}
const sessions = {
  'S-RUN': { total: 12345, failed: false, ctx: null, todos: null, events: null, phase: 'run', turnOpen: true, step: { turn: 1, step: 1, startedAt: now - 2 * M, firstTokenAt: 0 } },
  'S-IDLE': { total: 0, failed: false, ctx: null, todos: null, events: null, phase: 'idle' },
}
const status = [['S-RUN', { running: true }]]

let passed = 0
let failed = 0
const check = (name, ok, detail) => {
  if (ok) { passed += 1; console.log('✓ ' + name + (detail ? '  — ' + detail : '')) }
  else { failed += 1; console.log('✗ ' + name + (detail ? '  — ' + detail : '')) }
}

const server = await startServer(PORT, { sessions, totals: {}, archived: [] })
const browser = await launch()
const pageErrors = []
const consoleErrors = []
const ctxs = []
try {
  // 在页面里放一条和 DSH 同构的视图标签条；window.__selectTab(i) 模拟 DSH 切换视图后的 aria-selected 更新。
  const installStrip = async (p, withStrip) => {
    await p.evaluate((arg) => {
      localStorage.clear()
      const ls = { expanded: '1', hinted: '1', width: 'compact', skin: 'neutral', fx: 'full', filter: 'all', showall: '1', demo: 'off' }
      for (const [k, v] of Object.entries(ls)) localStorage.setItem('dsh-pitwall:' + k, v)
      window.__current = 'S-RUN'
      window.__set(arg.ids, arg.byId, new Map(arg.status))
      window.__tabs = null
      if (arg.withStrip) {
        const strip = document.createElement('div')
        strip.setAttribute('data-conversation-tabs', '')
        strip.setAttribute('role', 'tablist')
        for (const [i, label] of ['对话', '上下文', '编队', '统计'].entries()) {
          const b = document.createElement('button')
          b.setAttribute('type', 'button')
          b.setAttribute('role', 'tab')
          b.setAttribute('aria-selected', i === 0 ? 'true' : 'false')
          b.textContent = label
          strip.appendChild(b)
        }
        document.body.appendChild(strip)
        window.__tabs = strip
        window.__selectTab = (idx) => {
          const tabs = strip.querySelectorAll('[role="tab"]')
          tabs.forEach((t, i) => t.setAttribute('aria-selected', i === idx ? 'true' : 'false'))
        }
      }
    }, { ids, byId, status, withStrip })
  }

  const mount = async (withStrip, panelId) => {
    const opened = await openBoard({
      browser, port: PORT, settle: 1300, hour: 14,
      context: { viewport: { width: 1200, height: 760 }, deviceScaleFactor: 1 },
      beforeMount: async (p) => {
        await installStrip(p, withStrip)
        if (panelId !== undefined) await p.evaluate((id) => { window.__panelId = id }, panelId)
      },
    })
    opened.page.on('pageerror', (err) => pageErrors.push(String(err && err.message ? err.message : err)))
    opened.page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 200)) })
    ctxs.push(opened.ctx)
    return opened.page
  }

  const snap = (page) => page.evaluate(() => ({
    node: document.querySelectorAll('.dsh-pitwall-node').length,
    card: document.querySelectorAll('.dsh-pitwall-card').length,
    child: document.getElementById('overlay') ? document.getElementById('overlay').children.length : -1,
    selected: (() => { const strip = document.querySelector('[data-conversation-tabs]'); if (strip === null) return null
      const t = [...strip.querySelectorAll('[role="tab"]')].find((x) => x.getAttribute('aria-selected') === 'true'); return t ? t.textContent : null })(),
  }))

  const page = await mount(true)

  // 标签切换经 MutationObserver → rAF 合并后异步卸载/重挂；轮询等目标 DOM 态，超时不抛出、由原 check 报红。
  const waitState = (p, arg, timeout = 10000) => p.waitForFunction((a) => {
    const strip = document.querySelector('[data-conversation-tabs]')
    const sel = (() => { if (strip === null) return null
      const t = Array.from(strip.querySelectorAll('[role="tab"]')).find((x) => x.getAttribute('aria-selected') === 'true')
      return t ? t.textContent : null })()
    const n = document.querySelectorAll('.dsh-pitwall-node').length
    const c = document.querySelectorAll('.dsh-pitwall-card').length
    const child = document.getElementById('overlay') ? document.getElementById('overlay').children.length : -1
    if (sel !== a.selected) return false
    return a.mode === 'visible' ? (n >= 1 && c >= 1 && child >= 1) : (n === 0 && c === 0 && child === 0)
  }, arg, { timeout, polling: 50 }).catch(() => {})

  // ── 1) 对话（第一个标签）选中：看板照常显示 ──────────────────────────────────
  await waitState(page, { selected: '对话', mode: 'visible' })
  let s = await snap(page)
  check('1 对话标签选中时看板照常显示（有节点/卡片，overlay 有内容）',
    s.selected === '对话' && s.node >= 1 && s.card >= 1 && s.child >= 1, JSON.stringify(s))

  // ── 2) 切到「编队」：整块不渲染 ───────────────────────────────────────────────
  await page.evaluate(() => window.__selectTab(2))
  await waitState(page, { selected: '编队', mode: 'hidden' })
  s = await snap(page)
  check('2 切到「编队」标签：看板完全不渲染（无 node / 无卡片 / overlay 容器为空）',
    s.selected === '编队' && s.node === 0 && s.card === 0 && s.child === 0, JSON.stringify(s))

  // ── 3) 切到「上下文」：同样不渲染（不是只对编队特判）──────────────────────────
  await page.evaluate(() => window.__selectTab(1))
  await waitState(page, { selected: '上下文', mode: 'hidden' })
  s = await snap(page)
  check('3 切到「上下文」标签：同样完全不渲染（不是只对「编队」特判）',
    s.selected === '上下文' && s.node === 0 && s.child === 0, JSON.stringify(s))

  // ── 4) 切到「统计」：同样不渲染 ───────────────────────────────────────────────
  await page.evaluate(() => window.__selectTab(3))
  await waitState(page, { selected: '统计', mode: 'hidden' })
  s = await snap(page)
  check('4 切到「统计」标签：同样完全不渲染', s.selected === '统计' && s.node === 0 && s.child === 0, JSON.stringify(s))

  // ── 5) 切回「对话」：看板回来（状态没丢）──────────────────────────────────────
  await page.evaluate(() => window.__selectTab(0))
  await waitState(page, { selected: '对话', mode: 'visible' })
  await page.waitForFunction(() => localStorage.getItem('dsh-pitwall:expanded') === '1', null, { timeout: 5000 }).catch(() => {})
  s = await snap(page)
  check('5 切回「对话」标签：看板自动回来（节点/卡片/overlay 内容都在，局部存储未清）',
    s.selected === '对话' && s.node >= 1 && s.card >= 1 && s.child >= 1
      && await page.evaluate(() => localStorage.getItem('dsh-pitwall:expanded') === '1'), JSON.stringify(s))

  // ── 6) 标签条消失（空白新会话 / 只有对话一个视图）：按对话页显示 ───────────────
  await page.evaluate(() => { if (window.__tabs) window.__tabs.remove(); window.__tabs = null })
  await waitState(page, { selected: null, mode: 'visible' })
  s = await snap(page)
  check('6 没有视图标签条时（空白新会话/仅对话视图）按对话页处理：看板照常显示（不误伤）',
    s.selected === null && s.node >= 1 && s.child >= 1, JSON.stringify(s))

  // ── 7) R256 不回退：activePanelId 非 null（插件页）仍隐藏，即使对话标签是选中态 ──
  const p2 = await mount(true, 'plugins')
  await waitState(p2, { selected: '对话', mode: 'hidden' })
  const s2 = await snap(p2)
  check('7 R256 不回退：activePanelId="plugins" 时即使对话标签选中也不渲染',
    s2.selected === '对话' && s2.node === 0 && s2.child === 0, JSON.stringify(s2))

  // ── 8) 全程 0 报错 ───────────────────────────────────────────────────────────
  check('8 全程 0 pageerror、0 console.error', pageErrors.length === 0 && consoleErrors.length === 0,
    JSON.stringify({ pageErrors: pageErrors.slice(0, 2), consoleErrors: consoleErrors.slice(0, 2) }))

  console.log('\nR258 视图标签页隐藏合计 ' + passed + ' / ' + (passed + failed) + ' 条通过，失败 ' + failed + ' 条')
} catch (err) {
  check('专项执行不抛未捕获异常', false, String(err && err.stack ? err.stack : err))
} finally {
  for (const c of ctxs) { try { await c.close() } catch (_) {} }
  await browser.close()
  server.close()
}
process.exit(failed === 0 ? 0 : 1)
