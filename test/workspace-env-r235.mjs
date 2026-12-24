// R235 — 本工作区筛选对齐 DSH 0.4 多目录工作区环境（独占端口 9288）。
// 真实 WorkspaceSnapshot（app.asar / dsh-api-workspace-controller/src/client/model.ts）：
//   { items: WorkspaceView[], archivedSessionIds, pinnedSessionIds, state, phase, error }
// WorkspaceView = { workspaceId, defaultEnvironmentId, path, title, sessionIds, createdAt, updatedAt }
// 环境目录在独立的 EnvironmentView.resources（{kind:'dir', path}[]），不内嵌于快照。
// 本组通过注入 shell.overlay 标准 props 的 useWorkspaces 覆盖真实 0.4 口径与兼容回退。
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = Number(process.env.R235_PORT || 9288)
const CLIENT_PATH = process.env.PITWALL_CLIENT || fileURLToPath(new URL('../client.js', import.meta.url))
const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url))
let passed = 0
let failed = 0
const check = (name, ok, detail) => {
  if (ok) passed += 1
  else failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : ''))
}

const SRC = fs.readFileSync(CLIENT_PATH, 'utf8')
check('源码①：Board 订阅 shell.overlay 标准 props 的 useWorkspaces（带相等函数）',
  SRC.includes('const useWorkspaces = props.useWorkspaces')
  && SRC.includes("typeof useWorkspaces === 'function'")
  && SRC.includes('useWorkspaces((snapshot) => snapshot, sameWorkspaces)'))
check('源码②：buildRows 的 !showAll 条件改走 inWorkspaceScope（原 summary.cwd !== cwd 已退役）',
  SRC.includes('!inWorkspaceScope(summary, id, workspaceScope, cwd)')
  && !SRC.includes('&& summary.cwd !== cwd)'))
check('源码③：目录规范化做大小写/斜杠归一且子目录判定带分隔符边界',
  SRC.includes('replace(/\\\\/g, \'/\').toLowerCase()') && SRC.includes("d + (d.endsWith('/') ? '' : '/')"))

const now = Date.now()
const ids = ['CUR', 'SAME', 'WB', 'SUB', 'CASE', 'PREFIX', 'OTHER']
const byId = {
  CUR: { id: 'CUR', title: '当前 a', cwd: 'D:/work/a', updatedAt: now - 60000, blank: false, origin: 'user' },
  SAME: { id: 'SAME', title: '同目录 a', cwd: 'D:/work/a', updatedAt: now - 65000, blank: false, origin: 'user' },
  WB: { id: 'WB', title: '同工作区 b', cwd: 'D:/work/b', updatedAt: now - 70000, blank: false, origin: 'user' },
  SUB: { id: 'SUB', title: 'a 的子目录', cwd: 'D:/work/a/sub/deep', updatedAt: now - 80000, blank: false, origin: 'user' },
  CASE: { id: 'CASE', title: '大小写斜杠差异', cwd: 'd:\\work\\B\\', updatedAt: now - 90000, blank: false, origin: 'user' },
  PREFIX: { id: 'PREFIX', title: '前缀陷阱 work2', cwd: 'D:/work2/c', updatedAt: now - 100000, blank: false, origin: 'user' },
  OTHER: { id: 'OTHER', title: '别的工作区', cwd: 'D:/other/d', updatedAt: now - 110000, blank: false, origin: 'user' },
}

// 真实 0.4 快照（items + sessionIds 账目；与 app.asar 类型一致）
const SNAP_REAL = {
  items: [
    { workspaceId: 'w1', defaultEnvironmentId: 'e1', path: 'D:/work/a', title: 'Work', sessionIds: ['CUR', 'SAME', 'WB', 'SUB', 'CASE'], createdAt: '2026-12-20T00:00:00.000Z', updatedAt: '2026-12-20T00:00:00.000Z' },
    { workspaceId: 'w2', defaultEnvironmentId: 'e2', path: 'D:/work2/c', title: 'Work2', sessionIds: ['PREFIX'], createdAt: '2026-12-20T00:00:00.000Z', updatedAt: '2026-12-20T00:00:00.000Z' },
  ],
  archivedSessionIds: [], pinnedSessionIds: [], state: 'idle', phase: 'ready', error: null,
}
// 没有 sessionIds 时靠默认环境 resources 的两目录 + 目录归属回退
const SNAP_NO_IDS = {
  items: [
    { workspaceId: 'w1', defaultEnvironmentId: 'e1', path: 'D:/work/a', title: 'Work', createdAt: '', updatedAt: '' },
  ],
  archivedSessionIds: [], pinnedSessionIds: [], state: 'idle', phase: 'ready', error: null,
}
const ENVS = [
  { environmentId: 'e1', resources: [{ kind: 'dir', path: 'D:/work/a' }, { kind: 'dir', path: 'D:/work/b' }], createdAt: '', updatedAt: '' },
]
const EXPECT_IN = ['CASE', 'CUR', 'SAME', 'SUB', 'WB'].sort()
const EXPECT_FALLBACK = ['CUR', 'SAME']
const ALL_IN = ids.slice().sort()

const server = await startServer(PORT, { sessions: {}, totals: {}, archived: [] })
const browser = await launch()
const watch = { errors: [] }

// 在页面里安装与 boot-flip.js 同构的 useWorkspaces selectorHook，并在 createRoot.render
// 时把 shell.overlay 标准 prop 注入 Panel —— 不动共用夹具 boot-flip.js。
async function installHookAndMount(p, arg) {
  await p.addScriptTag({ path: FIXTURES + 'react.development.js' })
  await p.addScriptTag({ path: FIXTURES + 'react-dom.development.js' })
  await p.addScriptTag({ content: 'window.__ModuleLoader__ = { load: function (s) { window.__spec = s } }' })
  await p.addScriptTag({ path: FIXTURES + 'boot-flip.js' })
  await p.evaluate(({ ids: argIds, byId: argById, withWorkspaces, width, snapVal, envs }) => {
    localStorage.clear()
    for (const [k, v] of Object.entries({ expanded: '1', hinted: '1', width: width || 'full', filter: 'all', showall: '0', skin: 'deepseek', fx: 'lite' })) {
      localStorage.setItem('dsh-pitwall:' + k, v)
    }
    localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
    window.__current = 'CUR'
    window.__set(argIds, argById, new Map([['CUR', { running: true }]]))
    let snap = snapVal
    const subs = new Set()
    window.__setWorkspaces = (next) => { snap = next; Array.from(subs).forEach((f) => { try { f() } catch (e) {} }) }
    window.__useWorkspaces = function (sel, eq) {
      const cache = React.useRef(null)
      if (cache.current === null) cache.current = { has: false, input: undefined, out: undefined }
      const getSnapshot = () => {
        const c = cache.current
        if (c.has && c.input === snap) return c.out
        const next = sel(snap)
        if (c.has && typeof eq === 'function' && eq(c.out, next)) { c.input = snap; return c.out }
        c.has = true; c.input = snap; c.out = next
        return next
      }
      return React.useSyncExternalStore((fn) => { subs.add(fn); return () => subs.delete(fn) }, getSnapshot)
    }
    const origCreateRoot = ReactDOM.createRoot
    ReactDOM.createRoot = function (el) {
      const root = origCreateRoot(el)
      const origRender = root.render.bind(root)
      root.render = function (element) {
        if (element && element.props && typeof element.props.useSessions === 'function') {
          const extra = withWorkspaces ? { useWorkspaces: window.__useWorkspaces } : {}
          if (envs !== undefined && envs !== null) extra.workspaceEnvironments = envs
          element = Object.assign({}, element, { props: Object.assign({}, element.props, extra) })
        }
        return origRender(element)
      }
      return root
    }
  }, Object.assign({ ids, byId }, arg))
  await p.addScriptTag({ path: CLIENT_PATH })
  await p.evaluate(() => window.__mount())
  await p.waitForTimeout(arg.settle || 500)
}
async function remount(p, arg) {
  await p.reload()
  await installHookAndMount(p, arg)
}

const { ctx, page } = await openBoard({
  browser, port: PORT, settle: 300, hour: 14,
  context: { viewport: { width: 900, height: 900 }, locale: 'zh-CN' },
  beforeMount: async (p) => {
    p.on('pageerror', (err) => watch.errors.push('pageerror:' + String(err && err.message ? err.message : err)))
    p.on('console', (m) => { if (m.type() === 'error') watch.errors.push('console:' + m.text()) })
  },
})

const snap = () => page.evaluate(() => {
  const card = document.querySelector('.dsh-pitwall-card')
  const seg = document.querySelectorAll('.dsh-pitwall-seg button')
  return {
    node: document.querySelector('.dsh-pitwall-node') !== null,
    mode: card ? card.getAttribute('data-mode') : null,
    rows: Array.prototype.map.call(document.querySelectorAll('[data-rowid]'), (e) => e.getAttribute('data-rowid')).sort(),
    workspacePressed: seg[0] ? seg[0].getAttribute('aria-pressed') : null,
  }
})
const setScope = (i) => page.evaluate((idx) => { const b = document.querySelectorAll('.dsh-pitwall-seg button')[idx]; if (b) b.click() }, i)
const noHookErr = () => watch.errors.filter((s) => /Rendered fewer hooks than expected/i.test(s)).length === 0 && watch.errors.length === 0

try {
  await remount(page, { withWorkspaces: true, snapVal: SNAP_REAL })
  // ── 场景 A：真实 0.4 快照（sessionIds 账目）+ 满宽 ──
  console.log('\n=== 场景 A：真实 0.4 WorkspaceSnapshot（本工作区 ↔ 全部）===')
  let s = await snap()
  check('A1 本工作区含同工作区另一目录 WB、子目录 SUB、大小写斜杠 CASE，共 5 行齐',
    s.workspacePressed === 'true' && JSON.stringify(s.rows) === JSON.stringify(EXPECT_IN), JSON.stringify(s))
  check('A2 前缀陷阱 D:/work2/c（PREFIX）不显示', s.rows.indexOf('PREFIX') < 0, JSON.stringify(s.rows))
  check('A3 无关目录 D:/other/d（OTHER）不显示', s.rows.indexOf('OTHER') < 0, JSON.stringify(s.rows))
  await setScope(1)
  await page.waitForTimeout(350)
  s = await snap()
  check('A4 切回「全部」后 7 个会话全部显示且满宽 data-mode=full',
    s.workspacePressed === 'false' && s.mode === 'full' && JSON.stringify(s.rows) === JSON.stringify(ALL_IN), JSON.stringify(s))
  await setScope(0)
  await page.waitForTimeout(350)
  s = await snap()
  check('A5 再切「本工作区」仍稳定显示 5 行', JSON.stringify(s.rows) === JSON.stringify(EXPECT_IN), JSON.stringify(s))

  // ── 场景 B：无 sessionIds，靠默认环境 resources 的多目录集合 ──
  console.log('\n=== 场景 B：默认环境 resources 两目录（目录回退）===')
  await remount(page, { withWorkspaces: true, snapVal: SNAP_NO_IDS, envs: ENVS })
  s = await snap()
  check('B1 环境两目录 D:/work/a 与 D:/work/b 下 5 行齐（含子目录与大小写差异）',
    JSON.stringify(s.rows) === JSON.stringify(EXPECT_IN), JSON.stringify(s))
  check('B2 目录分隔符边界生效：D:/work2/c 与 D:/other/d 不误收',
    s.rows.indexOf('PREFIX') < 0 && s.rows.indexOf('OTHER') < 0, JSON.stringify(s.rows))

  // ── 场景 C：老桩不传 useWorkspaces → 回退 summary.cwd === current.cwd ──
  console.log('\n=== 场景 C：不传 useWorkspaces 的兼容回退 ===')
  await remount(page, { withWorkspaces: false })
  s = await snap()
  check('C1 老桩本工作区严格按 cwd 相等，只剩 CUR/SAME（SUB/CASE/WB 均不显示）',
    JSON.stringify(s.rows) === JSON.stringify(EXPECT_FALLBACK), JSON.stringify(s))
  await setScope(1)
  await page.waitForTimeout(300)
  s = await snap()
  check('C2 老桩切「全部」仍显示全部 7 行', JSON.stringify(s.rows) === JSON.stringify(ALL_IN), JSON.stringify(s))

  // ── 场景 D：空快照 / 异常结构 → 回退不崩 ──
  console.log('\n=== 场景 D：空快照与异常结构回退 ===')
  await remount(page, { withWorkspaces: true, snapVal: SNAP_REAL })
  for (const bad of [{}, { items: [] }, { items: 'broken' }, null, 42]) {
    await page.evaluate((v) => window.__setWorkspaces(v), bad)
    await page.waitForTimeout(220)
    s = await snap()
    const label = bad === null ? 'null' : typeof bad === 'number' ? '42' : JSON.stringify(bad)
    check('D 快照=' + label + ' 时回退旧口径只显示 CUR/SAME、不白屏',
      s.node && JSON.stringify(s.rows) === JSON.stringify(EXPECT_FALLBACK), JSON.stringify(s))
  }
  await page.evaluate((v) => window.__setWorkspaces(v), SNAP_REAL)
  await page.waitForTimeout(300)
  s = await snap()
  check('D6 异常后恢复正常快照立刻回到 5 行', JSON.stringify(s.rows) === JSON.stringify(EXPECT_IN), JSON.stringify(s))

  // ── 场景 E：窄版（compact）只影响范围筛选，不改 A/B 层 ──
  console.log('\n=== 场景 E：窄版 A/B 层与范围筛选 ===')
  await remount(page, { withWorkspaces: true, snapVal: SNAP_REAL, width: 'compact' })
  s = await snap()
  check('E1 窄版本工作区仍显示 5 行且 data-mode=compact（A/B 层不变）',
    s.mode === 'compact' && JSON.stringify(s.rows) === JSON.stringify(EXPECT_IN), JSON.stringify(s))
  await setScope(1)
  await page.waitForTimeout(350)
  s = await snap()
  check('E2 窄版切「全部」后 7 行齐', s.mode === 'compact' && JSON.stringify(s.rows) === JSON.stringify(ALL_IN), JSON.stringify(s))

  // ── 纯函数与 hooks 稳定性 ──
  console.log('\n=== 纯函数边界与全程 hooks 稳定性 ===')
  const unit = await page.evaluate((realSnap) => {
    const T = window.__spec.factory((id) => id === 'react' ? React : undefined).__test
    return {
      norm: typeof T.normWorkspacePath === 'function' ? T.normWorkspacePath('d:\\work\\B\\') : null,
      prefix: typeof T.pathInsideWorkspace === 'function' ? T.pathInsideWorkspace('D:/work2/c', 'D:/work') : null,
      sub: typeof T.pathInsideWorkspace === 'function' ? T.pathInsideWorkspace('D:/work/a/sub/deep', 'D:/work/a') : null,
      same: typeof T.sameWorkspaces === 'function'
        ? T.sameWorkspaces({ items: [], state: 'idle', phase: 'ready', error: null, archivedSessionIds: [], pinnedSessionIds: [] },
          { items: [], state: 'idle', phase: 'ready', error: null, archivedSessionIds: [], pinnedSessionIds: [] }) : null,
      diff: typeof T.sameWorkspaces === 'function'
        ? T.sameWorkspaces(realSnap, { ...realSnap, items: [realSnap.items[0]] }) : null,
    }
  }, SNAP_REAL)
  check('纯函数①：d:\\work\\B\\ 归一成 d:/work/b', unit.norm === 'd:/work/b', JSON.stringify(unit))
  check('纯函数②：D:/work2/c 不属于 D:/work（前缀边界）', unit.prefix === false, JSON.stringify(unit))
  check('纯函数③：D:/work/a/sub/deep 属于 D:/work/a（子目录）', unit.sub === true, JSON.stringify(unit))
  check('纯函数④：sameWorkspaces 内容相同返回 true、items 变短返回 false', unit.same === true && unit.diff === false, JSON.stringify(unit))
  check('全程 0 hooks 报错、0 pageerror（反复切快照不触发条件 hooks）', noHookErr(), JSON.stringify(watch.errors.slice(0, 4)))
} catch (err) {
  check('浏览器场景不抛未捕获异常', false, String(err && err.stack ? err.stack : err))
} finally {
  await ctx.close()
  await browser.close()
  server.close()
}

console.log('\n合计 ' + passed + ' 过 / ' + failed + ' 失败（共 ' + (passed + failed) + ' 条）')
process.exit(failed === 0 ? 0 : 1)
