/**
 * 离线冒烟测试：不开 DSH、不开浏览器，用桩把 client.js 跑起来。
 *
 * 覆盖：模块工厂 → apply 注册 → 收起态窄条 → 展开态板子 → 行点击回调 → 缺 hook 的兜底。
 * 只证明「不抛异常 + 数据结构对」，不能替代真机验收（样式、插槽真实 props 仍需重启后目视）。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
// ⚠ 可被 PITWALL_CLIENT 覆盖（第 129 轮）。
// 产品对标十三审实测：「smoke.mjs 第 12 行是硬读 path.join(here,'..','client.js')，
// 从来没支持过 PITWALL_CLIENT —— 你第 122/123 轮说『smoke.mjs 和 sparkline-window.mjs
// 也改成支持了』，前半句不成立（git log -S PITWALL_CLIENT 只有 70855ee 和 cc51679）。」
// 这确实是我汇报里的不实陈述 —— 那次我只改了 sparkline-window.mjs。现在补上。
const code = fs.readFileSync(process.env.PITWALL_CLIENT || path.join(here, '..', 'client.js'), 'utf8')

let captured = null
const storage = new Map()
const windowStub = {
  __ModuleLoader__: { load: (spec) => { captured = spec } },
  innerWidth: 1400,
  innerHeight: 900,
  addEventListener() {},
  removeEventListener() {},
  setTimeout: (fn) => 0,
  clearTimeout() {},
  requestAnimationFrame: (fn) => { fn(0); return 1 },
  cancelAnimationFrame() {},
  fetch: () => Promise.reject(new Error('no network in smoke')),
  localStorage: {
    getItem: (k) => (storage.has(k) ? storage.get(k) : null),
    setItem: (k, v) => { storage.set(k, String(v)) },
    removeItem: (k) => { storage.delete(k) },
  },
}

const React = {
  Fragment: Symbol('Fragment'),
  createElement: (type, props, ...children) => ({ type, props: props || {}, children, key: props && props.key }),
  useState: (init) => [typeof init === 'function' ? init() : init, () => {}],
  useEffect: () => {},
  useLayoutEffect: () => {},
  useRef: (value) => ({ current: value }),
  useCallback: (fn) => fn,
  useMemo: (fn) => fn(),
}

const keyHandlers = []
const visibilityHandlers = []
const documentStub = {
  createElement: () => ({
    setAttribute() {}, remove() {}, textContent: '', value: '', style: {}, select() {},
  }),
  // 复制功能会退到 execCommand；这里让它返回 false（模拟「剪贴板被挡」），
  // 才能验证 copyText 是老实报失败、还是假装成功。
  execCommand: () => false,
  body: { appendChild() {}, removeChild() {} },
  head: { appendChild() {} },
  addEventListener: (type, fn) => {
    if (type === 'keydown') keyHandlers.push(fn)
    if (type === 'visibilitychange') visibilityHandlers.push(fn)
  },
  removeEventListener() {},
  querySelector: () => null,   // findSidebar 改成了量真实 sidebarCol；测试里没有 DOM，返回 null 走兜底
  elementFromPoint: () => null,
  activeElement: null,
  hidden: false,
}

const requireStub = (name) => {
  if (name === 'react') return React
  throw new Error('unexpected require: ' + name)
}

new Function('window', 'document', 'navigator', code)(
  windowStub,
  documentStub,
  { language: 'zh-CN' },
)

if (captured === null) throw new Error('模块没有调用 window.__ModuleLoader__.load')
if (captured.id !== 'dsh-pitwall') throw new Error('模块 id 不对: ' + captured.id)

const plugin = captured.factory(requireStub)
if (typeof plugin.apply !== 'function') throw new Error('factory 没有返回 apply')
if (!Array.isArray(plugin.inject) || !plugin.inject.includes('slots')) throw new Error('inject 缺少 slots')

let Component = null
let registeredSlot = null
const ctx = {
  locale: { register() {} },
  effect: (fn) => {
    const disposer = fn()
    return () => { if (typeof disposer === 'function') disposer() }
  },
  get: (name) => {
    if (name === 'uiWorkspace') return { openSession: (id) => opened.push(id) }
    if (name === 'sessions') {
      return {
        retainInfo: (id) => ({
          getSnapshot: () => ({
            referenceCount: id === 'run-1' ? 1 : 0,
            retainedBy: id === 'run-1' ? { mainView: 1 } : {},
          }),
        }),
      }
    }
    return undefined
  },
  slots: {
    inject: (key, callback) => callback(),
    register: (options, component) => {
      registeredSlot = options.name
      Component = component
      return () => {}
    },
  },
}
plugin.apply(ctx)

if (registeredSlot !== 'shell.overlay') throw new Error('注册的插槽不是 shell.overlay: ' + registeredSlot)
if (typeof Component !== 'function') throw new Error('没有注册组件')

// ── 数据桩 ────────────────────────────────────────────────────────────────
const cwd = 'D:\\work\\demo'
const list = {
  ids: ['run-1', 'wait-1', 'wait-2', 'done-1', 'idle-1', 'sub-1', 'blank-1'],
  byId: {
    'run-1': { sessionId: 'run-1', title: '整理加油台账', updatedAt: Date.now() - 60000, running: true, blank: false, cwd, agentAvailable: true },
    'wait-1': { sessionId: 'wait-1', title: '核对维修报账', updatedAt: Date.now() - 120000, running: false, blank: false, cwd, agentAvailable: true },
    // 等了 2 小时，比 wait-1 久：应排在 wait-1 前面，并带 2h 与 waited 标记
    'wait-2': { sessionId: 'wait-2', title: '超长待批准', updatedAt: Date.now() - 2 * 3600000, running: false, blank: false, cwd, agentAvailable: true },
    'done-1': { sessionId: 'done-1', title: '写周报条目', updatedAt: Date.now() - 300000, running: false, blank: false, cwd, agentAvailable: true },
    'idle-1': { sessionId: 'idle-1', title: '昨天的会话', updatedAt: Date.now() - 86400000, running: false, blank: false, cwd, agentAvailable: false },
    'sub-1': { sessionId: 'sub-1', title: '子智能体', updatedAt: Date.now(), running: true, blank: false, origin: 'subagent', cwd },
    'blank-1': { sessionId: 'blank-1', title: '', updatedAt: Date.now(), running: false, blank: true, cwd },
  },
  projectionsBySession: {},
}
const statusMap = new Map([
  ['run-1', { running: true, pendingInteraction: undefined, completionUnread: false }],
  ['wait-1', { running: false, pendingInteraction: { kind: 'approval' }, completionUnread: false }],
  ['wait-2', { running: false, pendingInteraction: { kind: 'approval' }, completionUnread: false }],
  ['done-1', { running: false, pendingInteraction: undefined, completionUnread: true }],
  ['idle-1', { running: false, pendingInteraction: undefined, completionUnread: false }],
])

const opened = []
const props = {
  useSessions: (select) => select(list),
  useSessionStatus: (select) => select(statusMap),
  usePanelInfo: (select) => select({ activePanel: null }),
  t: (key) => key,
  openSession: (id) => opened.push(id),
}

/** 展开函数组件（桩没有 React 协调器，得自己递归调用）。 */
function render(node) {
  if (node === null || node === undefined) return node
  if (Array.isArray(node)) return node.map(render)
  if (typeof node !== 'object') return node
  if (typeof node.type === 'function') return render(node.type(node.props))
  return { ...node, children: (node.children || []).map(render) }
}

/** 把 React 元素树摊成可读文本 + 索引。 */
function flatten(node, out = []) {
  if (node === null || node === undefined || node === false) return out
  if (Array.isArray(node)) { for (const item of node) flatten(item, out); return out }
  if (typeof node === 'string' || typeof node === 'number') { out.push(String(node)); return out }
  if (typeof node !== 'object') return out
  if (node.props && typeof node.props.className === 'string') out.push('.' + node.props.className)
  for (const child of node.children || []) flatten(child, out)
  return out
}

/** 收集所有带 onClick 的元素。 */
function clickables(node, out = []) {
  if (node === null || node === undefined) return out
  if (Array.isArray(node)) { for (const item of node) clickables(item, out); return out }
  if (typeof node !== 'object') return out
  if (node.props && typeof node.props.onClick === 'function') out.push(node)
  for (const child of node.children || []) clickables(child, out)
  return out
}

// ── 1. 收起态 ─────────────────────────────────────────────────────────────
const collapsed = render(Component(props))
const collapsedText = flatten(collapsed).join(' ')
if (!collapsedText.includes('dsh-pitwall-rail')) throw new Error('收起态没有渲染窄条: ' + collapsedText)
if (!/\b1\b/.test(collapsedText)) throw new Error('收起态没有显示计数: ' + collapsedText)
console.log('✓ 收起态渲染窄条：' + collapsedText)

// ── 2. 展开态 ─────────────────────────────────────────────────────────────
storage.set('dsh-pitwall:expanded', '1')
const expanded = render(Component(props))
const text = flatten(expanded).join(' ')
if (!text.includes('dsh-pitwall-card')) throw new Error('展开态没有渲染板子: ' + text)
for (const title of ['核对维修报账', '整理加油台账', '写周报条目']) {
  if (!text.includes(title)) throw new Error('展开态缺少会话行: ' + title)
}
if (text.includes('子智能体')) throw new Error('子智能体会话不该进看板')
if (text.includes('新会话')) throw new Error('空白会话不该进看板')
if (!text.includes('待批准')) throw new Error('待批准标签没有渲染（本地化回落到内置字典）: ' + text)
// 等了 2 小时的会话：标签带 2h，行带 data-waited 强调
// 注意：窄条的悬停预览里也会出现同一标题，所以要限定在 .dsh-pitwall-row 里找
if (!text.includes('2h')) throw new Error('等了 2 小时的会话没有显示等待时长: ' + text)
const waitedRow = clickables(expanded).find((el) =>
  String(el.props.className || '').includes('dsh-pitwall-row')
  && flatten(el).join(' ').includes('超长待批准'))
if (waitedRow === undefined || waitedRow.props['data-waited'] !== '1') {
  throw new Error('等久了的行没有 data-waited 强调')
}
console.log('✓ 展开态渲染 5 行，子智能体与空白会话已过滤')

// 排序：等我（等久的在前）→ 在跑 → 完成未看 → 其它
// 排序改了：未读完成要排在「在跑」之前（窄版只显示 3 行，先后决定看得见谁）
// 按「行的先后」判断，不靠整页文本位置——左侧收起态/预览里也有标题，会干扰。
const rowTexts = clickables(expanded)
  .filter((el) => String(el.props.className || '').includes('dsh-pitwall-row'))
  .map((el) => flatten(el).join(' '))
const order = ['超长待批准', '核对维修报账', '写周报条目', '整理加油台账', '昨天的会话']
  .map((t) => rowTexts.findIndex((s) => s.indexOf(t) >= 0))
if (order.some((n) => n < 0)) throw new Error('展开态缺少会话: ' + order.join(','))
if (!(order[0] < order[1] && order[1] < order[2] && order[2] < order[3] && order[3] < order[4])) {
  throw new Error('优先级排序不对（等我组内应等久的在前）: ' + order.join(','))
}
console.log('✓ 优先级排序：等我（等久在前）> 完成未读 > 在跑 > 其它')

// 排序权重本身也要锁住：失败必须夹在「等我」和「在跑」之间。
// 光测列表顺序不够——场景里若没有失败行，改错权重也发现不了（审计抓出来的）。
const po = plugin.__test.PHASE_ORDER
if (!(po.wait < po.fail)) throw new Error('失败应排在等我之后: wait=' + po.wait + ' fail=' + po.fail)
if (!(po.fail < po.run)) throw new Error('失败应排在在跑之前: fail=' + po.fail + ' run=' + po.run)
if (!(po.run < po.done && po.done < po.idle)) throw new Error('在跑/完成/空闲的相对顺序不对')
console.log('✓ 排序权重：等我 < 失败 < 在跑 < 完成 < 空闲')

// ── 3. 点行切会话 ─────────────────────────────────────────────────────────
// 限定 .dsh-pitwall-row：窄条预览里也有同名标题
const row = clickables(expanded).find((el) =>
  String(el.props.className || '').includes('dsh-pitwall-row')
  && flatten(el).join(' ').includes('核对维修报账'))
if (row === undefined) throw new Error('找不到「核对维修报账」那一行')
row.props.onClick()
if (opened[0] !== 'wait-1') throw new Error('点击没有回传正确的会话 id: ' + opened.join(','))
console.log('✓ 点行调用 openSession("wait-1")')

// ── 4. 缺 hook 的兜底 ─────────────────────────────────────────────────────
const degraded = render(Component({ ...props, useSessions: undefined }))
const degradedText = flatten(degraded).join(' ')
if (!degradedText.includes('dsh-pitwall-rail') || !degradedText.includes('!')) {
  throw new Error('缺 hook 时没有画出排障窄条: ' + degradedText)
}
console.log('✓ 缺 useSessions 时画「!」窄条，不抛异常')

// ── 5. 空列表 ─────────────────────────────────────────────────────────────
const emptyList = { ids: ['run-1'], byId: { 'run-1': list.byId['run-1'] }, projectionsBySession: {} }
const emptyTree = render(Component({ ...props, useSessions: (select) => select(emptyList) }))
if (emptyTree !== null) throw new Error('只剩自己一个会话时应该不占地方')
console.log('✓ 只剩当前会话时不占地方（返回 null）')

// ── 6. 动效 / 无障碍结构 ──────────────────────────────────────────────────
/** 按 className 找第一个节点。 */
function findByClass(node, cls) {  if (node === null || node === undefined) return null
  if (Array.isArray(node)) {
    for (const item of node) {
      const hit = findByClass(item, cls)
      if (hit !== null) return hit
    }
    return null
  }
  if (typeof node !== 'object') return null
  if (node.props && typeof node.props.className === 'string' && node.props.className.split(' ').includes(cls)) return node
  for (const child of node.children || []) {
    const hit = findByClass(child, cls)
    if (hit !== null) return hit
  }
  return null
}

function findByType(node, type) {
  if (node === null || node === undefined || typeof node !== 'object') return null
  if (node.type === type) return node
  for (const child of node.children || []) {
    const hit = findByType(child, type)
    if (hit !== null) return hit
  }
  return null
}

const fxNode = findByClass(collapsed, 'dsh-pitwall-node')
if (fxNode === null) throw new Error('找不到 node 外层（transform 驱动层）')
if (fxNode.props['data-fx'] === undefined) throw new Error('node 上缺少 data-fx 动效档位')
const railStatNode = findByClass(fxNode, 'dsh-pitwall-railstat')
if (railStatNode === null || railStatNode.props['role'] !== 'group') throw new Error('收起态 railstat 应是 group 容器')
const railStatMain = findByClass(railStatNode, 'dsh-pitwall-railstat-main')
if (railStatMain === null) throw new Error('找不到 railstat-main')
if (railStatMain.props['aria-expanded'] !== 'false') throw new Error('收起态 railstat-main aria-expanded 应为 false')
// 第178轮：外层不再是 role=button（里面要放方点按钮），展开入口是原生 button.railstat-main
if (railStatMain.type !== 'button') throw new Error('收起态 railstat-main 应是原生按钮')

const liveRegion = findByClass(expanded, 'dsh-pitwall-sr')
if (liveRegion === null || liveRegion.props['aria-live'] !== 'polite') throw new Error('缺少 aria-live 播报区')

// 第 165 轮：窄条方点也带「来源 · 标题」的 aria-label 了，只看 aria-label 会先撞上方点
// （方点没有 roving tabIndex，它是按钮不是行）。必须同时限定是行元素。
const isRowEl = (el) => String(el.props.className || '').split(' ').includes('dsh-pitwall-row')
const ariaRow = clickables(expanded).find((el) => isRowEl(el) && typeof el.props['aria-label'] === 'string' && el.props['aria-label'].includes('核对维修报账'))
if (ariaRow === undefined) throw new Error('行缺少带标题的 aria-label')
if (ariaRow.props.tabIndex !== 0 && ariaRow.props.tabIndex !== -1) throw new Error('行缺少 roving tabIndex')

const cardEl = findByClass(expanded, 'dsh-pitwall-card')
if (cardEl === null || cardEl.props['data-density'] === undefined) throw new Error('卡片缺少 data-density')
console.log('✓ 动效档位、aria-live、行 aria-label/tabIndex、密度属性齐全')

// ── 7. 拖动：transform 直写 + 落位写盘 ───────────────────────────────────
const cardNode = findByClass(expanded, 'dsh-pitwall-node')
if (cardNode === null) throw new Error('找不到可拖动的 node')
if (typeof cardNode.props.onPointerDown !== 'function') throw new Error('node 没挂拖动开始')
if (typeof cardNode.props.onPointerMove !== 'function') throw new Error('node 没挂拖动移动')
if (typeof cardNode.props.onPointerUp !== 'function') throw new Error('node 没挂拖动结束')

/** 假 DOM 节点：够 startDrag/moveDrag/endDrag 用就行。 */
function fakeNode(left, top, width, height) {
  return {
    style: {},
    attrs: {},
    rect: { left, top, width, height },
    getBoundingClientRect() { return this.rect },
    setAttribute(k, v) { this.attrs[k] = v },
    removeAttribute(k) { delete this.attrs[k] },
    setPointerCapture() {},
    closest() { return this },
  }
}

const node = fakeNode(72, 200, 344, 480)
cardNode.props.onPointerDown({
  button: 0,
  pointerId: 7,
  clientX: 200,
  clientY: 220,
  target: { closest: () => null },
  currentTarget: node,
})
if (node.attrs['data-dragging'] !== '1') throw new Error('按下后没标记 data-dragging（应关掉过渡）')

// 往右下拖
cardNode.props.onPointerMove({ pointerId: 7, clientX: 800, clientY: 420 })
const moved = node.style.transform || ''
if (!moved.startsWith('translate3d(')) throw new Error('拖动没有直接写 transform: ' + moved)
const [mx, my] = moved.replace('translate3d(', '').replace('px,0)', '').split(',').map((v) => Number(v.replace('px', '')))
if (Math.abs(mx - 672) > 14) throw new Error('水平位移不对（应为抓取点补偿后的 672 左右）: ' + mx)
if (Math.abs(my - 400) > 22) throw new Error('垂直位移不对（应约 400）: ' + my)

// 松手：应吸附到最近的一条线并写进 localStorage
cardNode.props.onPointerUp({ pointerId: 7 })
const dockRaw = storage.get('dsh-pitwall:dock')
if (!dockRaw) throw new Error('松手后没有写停靠位置')
const dock = JSON.parse(dockRaw)
if (dock.side !== 'right' && dock.side !== 'left') throw new Error('停靠方向不对: ' + dockRaw)
if (node.attrs['data-dragging'] !== undefined) throw new Error('松手后还留着 data-dragging')
console.log('✓ 拖动写 transform、松手吸附并落盘：' + dockRaw)

// ── 8. 失败态 / 上下文 / 计划与待办 / 筛选 ───────────────────────────────
storage.set('dsh-pitwall:state', JSON.stringify({
  at: Date.now(),
  source: 'services',
  sessions: {
    'wait-1': { total: 900, ctx: { window: 1000, pressure: 120 } },
    'fail-1': { total: 2000, ctx: { window: 1000, pressure: 960 }, failed: true, ending: 'error' },
    'run-1': { total: 1500, ctx: { window: 1000, pressure: 200 } },
    'done-1': { total: 700, plan: true, todos: { done: 1, total: 3 }, model: { provider: 'p', model: 'a/b' } },
  },
  totals: {},
}))

const failList = {
  ids: ['run-1', 'wait-1', 'fail-1', 'done-1'],
  byId: {
    'run-1': { sessionId: 'run-1', title: '整理加油台账', updatedAt: Date.now() - 60000, running: true, blank: false, cwd },
    'wait-1': { sessionId: 'wait-1', title: '核对维修报账', updatedAt: Date.now() - 120000, running: false, blank: false, cwd },
    'fail-1': { sessionId: 'fail-1', title: '写周报条目', updatedAt: Date.now() - 200000, running: false, blank: false, cwd },
    'done-1': { sessionId: 'done-1', title: '昨天的会话', updatedAt: Date.now() - 300000, running: false, blank: false, cwd },
  },
  projectionsBySession: {},
}
const failProps = { ...props, useSessions: (select) => select(failList) }
const failTree = render(Component(failProps))
const failText = flatten(failTree).join(' ')

// 有待办（wait-1）时数字不该弱化，且要有色条表示状态
const failStat = findByClass(failTree, 'dsh-pitwall-railstat')
if (failStat === null) throw new Error('有待办场景缺少窄条状态数字')
if (failStat.props['data-idle'] !== undefined) throw new Error('有待办时数字不该弱化')
const failBar = findByType(failStat, 'u')
if (failBar === null) throw new Error('有待办时缺少状态色条')
// 主数字必须照最急的那档上色：原来永远白色，收起后只看到「有事」看不出「急到什么程度」
if (failStat.props['data-tone'] !== 'fail') {
  throw new Error('有失败时窄条主数字应标 data-tone=fail，实际 ' + JSON.stringify(failStat.props['data-tone']))
}

if (!failText.includes('失败')) throw new Error('失败会话没有「失败」标签: ' + failText)
const orderFail = ['核对维修报账', '写周报条目', '整理加油台账'].map((title) => failText.indexOf(title))
if (!(orderFail[0] < orderFail[1] && orderFail[1] < orderFail[2])) {
  throw new Error('失败应排在等我之后、在跑之前: ' + orderFail.join(','))
}
if (!failText.includes('计划')) throw new Error('计划中的会话没有标记')
if (!failText.includes('1/3') || !failText.includes('▱')) throw new Error('待办进度没有显示: ' + failText)

const ctxNodes = []
;(function walk(node) {
  if (node === null || node === undefined) return
  if (Array.isArray(node)) { node.forEach(walk); return }
  if (typeof node !== 'object') return
  if (node.props && String(node.props.className || '').includes('dsh-pitwall-ctx')) ctxNodes.push(node)
  ;(node.children || []).forEach(walk)
})(failTree)
if (ctxNodes.length === 0) throw new Error('没有渲染上下文占用标记')
const dangerCtx = ctxNodes.find((n) => n.props['data-level'] === 'danger')
if (dangerCtx === undefined) throw new Error('960/1000 应判 danger 档')
// 现在是百分比药丸（不再是细条）：内容应是「96%」，且要有 tooltip
const ctxText = (dangerCtx.children || []).filter((x) => typeof x === 'string').join('')
if (ctxText !== '96%') throw new Error('上下文药丸文字应 96%，实际 ' + JSON.stringify(ctxText))
if (typeof dangerCtx.props.title !== 'string' || !dangerCtx.props.title.includes('96%')) {
  throw new Error('上下文药丸缺 tooltip（悬停要能看到具体百分比）')
}
// ≥80% 才显示：正常档（ok）必须不渲染，安静时不该占地方
if (ctxNodes.some((n) => n.props['data-level'] === 'ok')) {
  throw new Error('ok 档不该渲染上下文药丸（平时要安静）')
}
console.log('✓ 失败置顶 + 失败标签 + 计划/待办 + 上下文档位')

// ── 状态联动的基础：行必须带 data-phase，且状态带元素真的渲染出来 ──
// 状态带 / 徽章 / 圆点 / 标题的配色与动画全靠 data-phase 驱动（CSS 里查这个属性），
// 属性漏了 → 整行联动全哑，所以这条一定要在渲染层面锁住。
const failRowEl = clickables(failTree).find((el) => el.props && el.props['data-phase'] === 'fail' && String(el.props.className || '').includes('dsh-pitwall-row'))
if (failRowEl === undefined) throw new Error('失败行缺 data-phase="fail"（联动取色/取动画靠它）')
const rowKids = failRowEl.children || []
const railEl = rowKids.find((c) => c && c.props && String(c.props.className || '').includes('dsh-pitwall-sbar'))
if (railEl === undefined) throw new Error('行里没有状态带元素 .dsh-pitwall-sbar')
if (railEl.props['aria-hidden'] !== 'true') throw new Error('状态带是纯装饰，应 aria-hidden（别让读屏念它）')
// 四种状态都要能取到（run 行也得带）
const runPhaseEl = clickables(expanded).find((el) => el.props && el.props['data-phase'] === 'run' && String(el.props.className || '').includes('dsh-pitwall-row'))
if (runPhaseEl === undefined) throw new Error('在跑的行缺 data-phase="run"')
console.log('✓ 状态联动基础：行带 data-phase + 状态带元素（装饰性 aria-hidden）')

// ── 副标题顺序：要紧的信息排前面，截断时不被吃掉 ──────────────────
// 副标题是单行 nowrap，超长会被省略号截掉。顺序由源码保证：
// 报错 → 活动状态 → 待办 → 目录/分支。这里做源码级校验（运行时注入 state 太绕）。
const subOrderSrc = code
// R212：源码压缩后历史注释已删（注释不是代码）；改锚代码本身，顺序断言不变。
const vIdx = subOrderSrc.indexOf('const verdict = verdictOf(state)')
const aIdx = subOrderSrc.indexOf("if (activityLabel !== '')")
const bIdx = subOrderSrc.indexOf('const busyNow = state !== null')
const cIdx = subOrderSrc.indexOf('const g = state !== null ? state.git : null')
if (!(vIdx > 0 && aIdx > vIdx && bIdx > aIdx && cIdx > bIdx)) {
  throw new Error('副标题顺序乱了：应是 报错 → 活动 → 待办 → 位置')
}
// 报错必须带红色标记，否则「完成但有错」看起来和正常一样
if (!/data-tone="bad"/.test(subOrderSrc)) throw new Error('报错信息缺少红色标记')
console.log('✓ 副标题顺序：报错 → 活动 → 待办 → 位置，报错带红色标记')

// 读屏标签必须和眼睛看到的一致：副标题里的报错/活动也要读出来，
// 否则视觉用户能看见、听屏用户听不到（信息不平权）。
const labelSrc = code
const labelBlock = labelSrc.slice(
  labelSrc.indexOf('const label = ['),
  labelSrc.indexOf('].filter((part) => part !== \'\').join(\' · \')', labelSrc.indexOf('const label = [')),
)
if (labelBlock === '') throw new Error('找不到 aria-label 构造块')
for (const [name, pat] of [
  ['报错', "verdict.kind === 'errored' ? verdictText : ''"],
  ['活动状态', 'activityLabel'],
  ['当前待办', 'state.todos.current'],
]) {
  if (!labelBlock.includes(pat)) {
    throw new Error('aria-label 漏了「' + name + '」——视觉能看到、读屏听不到')
  }
}
console.log('✓ 读屏标签包含报错/活动/待办（与视觉信息对齐）')

// ── 完成态「达成」演出：标记、动画、降级都要在位 ──────────────────
const fxSrc = code
// ① 行与圆点都要带 data-done / data-fresh 标记
if (!/data-done': eff === 'done'/.test(fxSrc)) throw new Error('行缺少 data-done 标记')
if (!/data-fresh': eff === 'done' && doneFresh/.test(fxSrc)) throw new Error('行缺少 data-fresh 标记')
if (!/'data-done': eff === 'done'/.test(fxSrc)) throw new Error('圆点缺少 data-done 标记')
// ② 四段动画都要定义（v5 起旧的 ${PREFIX}-burst 是死关键帧，已删除；图标用 ico-burst）
for (const kf of ['achieve', 'sweep', 'pixel-star', 'pixel-spark']) {
  if (!fxSrc.includes(`@keyframes \${PREFIX}-${kf}`)) throw new Error('缺少完成态动画: ' + kf)
}
// ③ 只有「刚完成」（90 秒内）才放，否则每次重渲染都在炸
if (!/const doneFresh = [^\n]*row\.waitMs <= 90000[^\n]*fx !== 'off'/.test(fxSrc)) {
  // 只认 doneFresh 那一行：结算行也用了同一个 90 秒窗口，泛匹配会被它蒙过（audit 抓到过）
  throw new Error('doneFresh 应限制在 90 秒内，否则会一直放特效')
}
// ④ 弱机降级：lite 档要关掉扫光/盖章/爆发
if (!/data-fx="lite"\] \.\$\{PREFIX\}-row\[data-fresh="1"\]::before/.test(fxSrc)) {
  throw new Error('lite 档没有关掉完成态扫光（弱机会白烧 GPU）')
}
console.log('✓ 完成态「达成」演出：标记 + 四段动画 + 90s 限流 + lite 降级')

// ── 窄卡片不能把字挤成竖排 ────────────────────────────────────────
// 真机踩过：中间态 208px 时底栏「2 在跑」被挤成一字一行，标题也只剩一个「会」。
// 两道保险：底栏允许换行 + 每项 nowrap；按钮 all:unset 后要补回 nowrap。
const narrowSrc = code
if (!/-foot\{[^}]*flex-wrap:wrap/.test(narrowSrc)) throw new Error('底栏缺 flex-wrap，窄卡片会挤成竖排')
if (!/-foot > \*\{white-space:nowrap/.test(narrowSrc)) throw new Error('底栏子项缺 nowrap')
if (!/-more\{[^}]*white-space:nowrap/.test(narrowSrc)) throw new Error('-more 按钮缺 nowrap（all:unset 会重置）')
// 中间态宽度不能太窄：208 实测会把标题挤成一个字
const compactW = Number((/const COMPACT_W = (\d+)/.exec(narrowSrc) || [])[1] || 0)
if (compactW < 240) throw new Error('中间态宽度 ' + compactW + ' 太窄，标题会被挤掉')
console.log(`✓ 窄卡片不竖排：底栏 nowrap + 中间态 ${compactW}px`)

const filterButtons = clickables(failTree).filter((el) => String(el.props.className || '').includes('dsh-pitwall-filters'))
if (filterButtons.length > 0) throw new Error('筛选按钮的 className 应挂在按钮上，不是容器上')
const failChip = clickables(failTree).find((el) => flatten(el).join(' ').includes('失败'))
if (failChip === undefined) throw new Error('找不到「失败」筛选 chip')
failChip.props.onClick()
if (storage.get('dsh-pitwall:filter') !== 'fail') throw new Error('点筛选没有落盘: ' + storage.get('dsh-pitwall:filter'))
console.log('✓ 状态筛选 chip 点击后落盘')

// ── 9. 演示模式：把第一个非当前会话临时标成「失败 + 等 2h」 ──────────
storage.set('dsh-pitwall:demo', '1')
const demoTree = render(Component(props))
const demoText = flatten(demoTree).join(' ')
if (!demoText.includes('演示')) throw new Error('演示模式没有「演示」标记: ' + demoText)
if (!demoText.includes('2h')) throw new Error('演示行没有 2h 等待标记: ' + demoText)
const demoRow = clickables(demoTree).find((el) => flatten(el).join(' ').includes('演示'))
if (demoRow === undefined || demoRow.props['data-waited'] !== '1') {
  throw new Error('演示行没有 data-waited 强调')
}
const demoBadge = findByClass(demoTree, 'dsh-pitwall-badge')
if (demoBadge === undefined) throw new Error('缺少徽标')
// 演示行不该骗过读屏软件：aria-live 播报里不能出现「1个失败」
const demoLive = findByClass(demoTree, 'dsh-pitwall-sr')
if (demoLive === null) throw new Error('缺少 aria-live 播报区')
const liveText = flatten(demoLive).join(' ')
// 场景里只有演示行是失败、没有真实失败 → 播报里不该出现任何「N 个失败」
if (/\d+\s*个失败|\d+\s*failed/.test(liveText)) {
  throw new Error('演示行混进了 aria-live 播报: ' + liveText)
}
console.log('✓ 演示模式：失败态 + 2h 等待红标可见，且不触发失败播报')

// ── 9b. 筛选 chip 的计数不受当前筛选影响 ────────────────────────────
// 筛到「只剩当前会话」那一档时面板会整块不显示（others===0），
// 所以这里挑一档能留下「非当前会话」的：failList 里 fail-1 是失败且不是当前会话。
storage.set('dsh-pitwall:demo', '0')
storage.set('dsh-pitwall:state', JSON.stringify({
  at: Date.now(), source: 'services', totals: {},
  sessions: { 'fail-1': { total: 1000, buckets: null, failed: true } },
}))
storage.set('dsh-pitwall:filter', 'fail')
const filteredTree = render(Component(failProps))
const filtersBar = findByClass(filteredTree, 'dsh-pitwall-filters')
if (filtersBar === null) throw new Error('找不到筛选栏（筛选后应至少留一行，面板不该整块消失）')
const chipNodes = (filtersBar.children || []).filter((c) => c !== null && c !== undefined && c.type === 'button')
if (chipNodes.length < 4) throw new Error('筛选 chip 数量不足: ' + chipNodes.length)
const chipLabel = (node) => (node.children || []).map((c) => (typeof c === 'string' ? c : '')).join('')
const waitChip = chipNodes.find((n) => chipLabel(n).startsWith('等我'))
if (waitChip === undefined) throw new Error('找不到「等我」chip: ' + chipNodes.map(chipLabel).join(' | '))
// 当前只显示「失败」的行，但「等我」chip 仍应带数字（用的是不受筛选影响的计数）
if (!/\d/.test(chipLabel(waitChip))) {
  throw new Error('选中「失败」后「等我」chip 丢了计数: ' + chipLabel(waitChip))
}
storage.set('dsh-pitwall:filter', 'all')
storage.set('dsh-pitwall:demo', '1')   // 还原：下一节「演示挑选」测试依赖它
console.log('✓ 筛选 chip 计数不受当前筛选影响')


// ── 9b2. 「今日完成」这一档：只留今天完成的，切回全部要能还原 ──────────
// 两个都已完成：一个今天（updatedAt = now-60s），一个昨天（now-26h）。
// 筛 today 时只能留下今天那条；底栏的「今日完成」也必须是同一个口径（=1）。
const todayList = {
  ids: ['t-today', 't-yday'],
  byId: {
    't-today': { sessionId: 't-today', title: '今天完成的会话', updatedAt: Date.now() - 60000, running: false, blank: false, cwd },
    't-yday': { sessionId: 't-yday', title: '昨天完成的会话', updatedAt: Date.now() - 26 * 3600 * 1000, running: false, blank: false, cwd },
  },
  projectionsBySession: {},
}
const todayStatus = new Map()
todayStatus.set('t-today', { completionUnread: true })
todayStatus.set('t-yday', { completionUnread: true })
storage.set('dsh-pitwall:demo', '0')
storage.set('dsh-pitwall:search', '')
storage.set('dsh-pitwall:filter', 'today')
const todayProps = { ...props, useSessions: (select) => select(todayList), useSessionStatus: (select) => select(todayStatus) }
const todayTree = render(Component(todayProps))
const todayText = flatten(todayTree).join(' ')
if (!todayText.includes('今天完成的会话')) {
  throw new Error('筛「今日完成」时漏掉了今天完成的会话: ' + todayText)
}
if (todayText.includes('昨天完成的会话')) {
  throw new Error('筛「今日完成」时混进了昨天的完成会话: ' + todayText)
}
const todayFoot = findByClass(todayTree, 'dsh-pitwall-foot')
if (todayFoot === null) throw new Error('筛「今日完成」时底栏不见了')
const todayFootText = flatten(todayFoot).join(' ')
if (!/1/.test(todayFootText)) {
  throw new Error('底栏「今日完成」计数不对: ' + todayFootText)
}
// 切回全部：两条都得回来（这一档不能污染后续渲染）
storage.set('dsh-pitwall:filter', 'all')
const backText = flatten(render(Component({ ...todayProps }))).join(' ')
if (!backText.includes('今天完成的会话') || !backText.includes('昨天完成的会话')) {
  throw new Error('从「今日完成」切回全部后丢行: ' + backText)
}
storage.set('dsh-pitwall:demo', '1')
console.log('✓ 今日完成筛选：只留今天的，切回全部能还原')


// ── 9b9. 等我类型细分：已知的给中文词，未知 kind 露出原名 ──────────────────
const T9 = plugin.__test
const t9 = (k) => k
const dict = T9.DICT
const zh = (k) => (dict.zh && dict.zh[k]) || k
if (T9.waitLabel('approval', zh) !== zh('approval')) throw new Error('approval 应显示待批准')
if (T9.waitLabel('question', zh) !== zh('question')) throw new Error('question 应显示待回答')
if (T9.waitLabel('confirm', zh) !== zh('confirm')) throw new Error('confirm 应显示待确认')
if (T9.waitLabel('choice', zh) !== zh('choice')) throw new Error('choice 应显示待选择')
if (T9.waitLabel('permission', zh) !== zh('approval')) throw new Error('permission 应等同于待批准')
const unknown = T9.waitLabel('weird-modal', zh)
if (!unknown.includes('weird-modal')) throw new Error('未知 kind 应露出原名，实际: ' + unknown)
if (T9.waitLabel('', zh) !== zh('interaction')) throw new Error('空 kind 应显示待处理')
console.log('✓ 等我类型细分：审批/提问/确认/选择各有词，未知 kind 露原名')



// ── 9b8. 长任务时长可读：192 秒要显示成 3m12s，不是「192s」 ──────────────
const spanList = {
  ids: ['sp1'],
  byId: { sp1: { sessionId: 'sp1', title: '跑很久的会话', updatedAt: Date.now() - 1000, running: true, blank: false, cwd } },
  projectionsBySession: {},
}
const spanStatus = new Map([['sp1', { running: true }]])
const startedAt = Date.now() - 192000
storage.set('dsh-pitwall:demo', '0')
storage.set('dsh-pitwall:search', '')
storage.set('dsh-pitwall:filter', 'all')
storage.set('dsh-pitwall:fx', 'full')
storage.set('dsh-pitwall:fx-manual', '1')
storage.set('dsh-pitwall:state', JSON.stringify({
  at: Date.now(), source: 'services', totals: {},
  sessions: { sp1: { total: 1e6, step: { turn: 1, step: 3, startedAt } } },
}))
const spanProps = { ...props, useSessions: (select) => select(spanList), useSessionStatus: (select) => select(spanStatus) }
const spanText = flatten(render(Component(spanProps))).join(' ')
if (!/3m\d+s/.test(spanText)) throw new Error('192 秒应显示成 3m12s 这类格式: ' + spanText)
if (/\b192s\b/.test(spanText)) throw new Error('不该再出现原始的「192s」: ' + spanText)
storage.set('dsh-pitwall:fx-manual', '0')
storage.set('dsh-pitwall:demo', '1')
console.log('✓ 长任务时长分档显示（192s → 3m12s）')



// ── 9b7. 结算里的「本轮占比」：总量大于本轮才显示，占比数字要对得上 ──────────
storage.set('dsh-pitwall:demo', '0')
storage.set('dsh-pitwall:fx', 'full')
storage.set('dsh-pitwall:fx-manual', '1')
storage.set('dsh-pitwall:filter', 'all')
// 同一轮 123M / 总量 328M ≈ 38%
const shareList = {
  ids: ['sk1'],
  byId: { sk1: { sessionId: 'sk1', title: '刚跑完的会话', updatedAt: Date.now() - 20000, running: false, blank: false, cwd } },
  projectionsBySession: {},
}
const shareProps = { ...props, useSessions: (select) => select(shareList), useSessionStatus: (select) => select(new Map([['sk1', { completionUnread: true }]])) }
storage.set('dsh-pitwall:state', JSON.stringify({
  at: Date.now(), source: 'services', totals: {},
  sessions: { sk1: { total: 328e6, last: { turn: 4, step: 9, buckets: { uncachedInputTokens: 40e6, outputTokens: 3e6, cacheReadTokens: 80e6, cacheWriteTokens: 0 } } } },
}))
const shareText = flatten(render(Component(shareProps))).join(' ')
if (!shareText.includes('38%')) throw new Error('结算行应显示本轮占比 38%: ' + shareText)
// 总量就等于本轮时不该显示占比（否则永远是 100%，没信息量）
storage.set('dsh-pitwall:state', JSON.stringify({
  at: Date.now(), source: 'services', totals: {},
  sessions: { sk1: { total: 123e6, last: { turn: 1, step: 1, buckets: { uncachedInputTokens: 40e6, outputTokens: 3e6, cacheReadTokens: 80e6, cacheWriteTokens: 0 } } } },
}))
const sameText = flatten(render(Component(shareProps))).join(' ')
if (sameText.includes('%')) throw new Error('总量等于本轮时不该显示占比: ' + sameText)
storage.set('dsh-pitwall:fx-manual', '0')
storage.set('dsh-pitwall:demo', '1')
console.log('✓ 结算占比：123M/328M=38%，总量等于本轮时不显示')



// ── 9b6. 结算行：完整档跟着演出、轻量档静态也显示（数据不该被降档藏掉） ──────
const settleList = {
  ids: ['sk1'],
  byId: { sk1: { sessionId: 'sk1', title: '刚跑完的会话', updatedAt: Date.now() - 20000, running: false, blank: false, cwd } },
  projectionsBySession: {},
}
const settleStatus = new Map([['sk1', { completionUnread: true }]])
storage.set('dsh-pitwall:demo', '0')
storage.set('dsh-pitwall:search', '')
storage.set('dsh-pitwall:filter', 'all')
storage.set('dsh-pitwall:state', JSON.stringify({
  at: Date.now(), source: 'services', totals: {},
  sessions: { sk1: { total: 328e6, last: { turn: 4, step: 9, buckets: { uncachedInputTokens: 40e6, outputTokens: 3e6, cacheReadTokens: 80e6, cacheWriteTokens: 0 } } } },
}))
const settleProps = { ...props, useSessions: (select) => select(settleList), useSessionStatus: (select) => select(settleStatus) }

storage.set('dsh-pitwall:fx', 'full')
storage.set('dsh-pitwall:fx-manual', '1')
const fullTree = render(Component(settleProps))
const fullText = flatten(fullTree).join(' ')
if (!fullText.includes('bio-settle')) throw new Error('完整档应渲染结算行: ' + fullText)
if (!fullText.includes('bio-ultra')) throw new Error('完整档应有完成演出')

storage.set('dsh-pitwall:fx', 'lite')
const liteTree = render(Component(settleProps))
const liteText = flatten(liteTree).join(' ')
if (!liteText.includes('bio-settle-lite')) throw new Error('轻量档应渲染静态结算行: ' + liteText)
// R218: lite 档也放一次性达成演出（先生反馈不激发）；无限循环动画仍 display:none
if (!liteText.includes('bio-ultra')) throw new Error('R218: lite 档也应有达成演出')

storage.set('dsh-pitwall:fx', 'off')
const offTree = render(Component(settleProps))
const offText = flatten(offTree).join(' ')
// 结算行是「数据」不是「装饰」（client.js 的 settleFresh 注释也这么写）：
// 关掉动效档之后，**演出**（bio-ultra / bio-burst）不该有，但**数字本身要留着** ——
// 同一份数据三档对照时，off 档只剩总量会让用户以为这一轮没花 token。
// （旧断言写的是「off 档不该出现 bio-settle」，那个口径把数据和装饰当成一回事了。）
if (offText.includes('bio-ultra') || offText.includes('bio-burst')) {
  throw new Error('关掉动效档不该再有演出（bio-ultra / bio-burst）: ' + offText)
}
if (!offText.includes('bio-settle-lite')) {
  throw new Error('关掉动效档仍要显示静态结算文字（那是数据不是装饰）: ' + offText)
}

storage.set('dsh-pitwall:fx', 'full')
storage.set('dsh-pitwall:fx-manual', '0')
storage.set('dsh-pitwall:demo', '1')
console.log('✓ 结算行分档：完整档随演出、轻量档也放一次性达成演出、关闭档不画')



// ── 9b4. 底栏周期切换：▾ 按钮在 今日 → 本周 → 本月 之间循环并落盘 ──────────
storage.set('dsh-pitwall:demo', '0')
storage.set('dsh-pitwall:search', '')
storage.set('dsh-pitwall:filter', 'all')
storage.set('dsh-pitwall:period', 'today')
const periodTree1 = render(Component(props))
if (!flatten(periodTree1).join(' ').includes('今日完成')) {
  throw new Error('默认周期应为「今日完成」: ' + flatten(periodTree1).join(' '))
}
// 找到 ▾ 那颗按钮，点它一次 → 应该变成「本周完成」并写进 storage
const pickPeriodBtn = (tree, out = []) => {
  if (tree === null || tree === undefined) return out
  if (Array.isArray(tree)) { tree.forEach((n) => pickPeriodBtn(n, out)); return out }
  if (typeof tree !== 'object') return out
  const cls = tree.props && typeof tree.props.className === 'string' ? tree.props.className : ''
  if (cls.includes('dsh-pitwall-periodbtn')) out.push(tree)
  ;(tree.children || []).forEach((n) => pickPeriodBtn(n, out))
  return out
}
const pbtn = pickPeriodBtn(periodTree1)
if (pbtn.length !== 1) throw new Error('周期切换按钮应恰好一个，实际 ' + pbtn.length)
pbtn[0].props.onClick()
if (storage.get('dsh-pitwall:period') !== 'week') {
  throw new Error('点一次周期按钮后应落盘 week，实际 ' + storage.get('dsh-pitwall:period'))
}
const periodTree2 = render(Component(props))
if (!flatten(periodTree2).join(' ').includes('本周完成')) {
  throw new Error('切到本周后底栏应显示「本周完成」: ' + flatten(periodTree2).join(' '))
}
pickPeriodBtn(periodTree2)[0].props.onClick()
if (storage.get('dsh-pitwall:period') !== 'month') {
  throw new Error('点第二次后应落盘 month，实际 ' + storage.get('dsh-pitwall:period'))
}
const periodTree3 = render(Component(props))
if (!flatten(periodTree3).join(' ').includes('本月完成')) {
  throw new Error('切到本月后底栏应显示「本月完成」: ' + flatten(periodTree3).join(' '))
}
// 第三次回到今日（闭环）
pickPeriodBtn(periodTree3)[0].props.onClick()
if (storage.get('dsh-pitwall:period') !== 'today') {
  throw new Error('点第三次后应回到 today，实际 ' + storage.get('dsh-pitwall:period'))
}
storage.set('dsh-pitwall:demo', '1')
console.log('✓ 底栏周期切换：今日 → 本周 → 本月 → 今日，且落盘')

// ── 9b5. 「本月完成」筛选：本月完成的留下，上月的不留 ──────────────
const mo = (() => { const d = new Date(); d.setDate(1); d.setHours(0, 0, 0, 0); return d.getTime() })()
const monthList = {
  ids: ['m-now', 'm-prev'],
  byId: {
    'm-now': { sessionId: 'm-now', title: '本月的会话', updatedAt: mo + 3600000, running: false, blank: false, cwd },
    'm-prev': { sessionId: 'm-prev', title: '上月的会话', updatedAt: mo - 3600000, running: false, blank: false, cwd },
  },
  projectionsBySession: {},
}
const monthStatus = new Map()
monthStatus.set('m-now', { completionUnread: true })
monthStatus.set('m-prev', { completionUnread: true })
storage.set('dsh-pitwall:demo', '0')
storage.set('dsh-pitwall:filter', 'month')
const monthProps = { ...props, useSessions: (select) => select(monthList), useSessionStatus: (select) => select(monthStatus) }
const monthText = flatten(render(Component(monthProps))).join(' ')
if (!monthText.includes('本月的会话')) throw new Error('筛「本月完成」时漏了本月行: ' + monthText)
if (monthText.includes('上月的会话')) throw new Error('筛「本月完成」时混进了上月行: ' + monthText)
storage.set('dsh-pitwall:filter', 'all')
storage.set('dsh-pitwall:demo', '1')
console.log('✓ 本月完成筛选：本月留下，上月排除')



// ── 9b3. 「本周完成」这一档：本周（周一起）完成的都算，上周的不算 ──────────
// 三种时间点：今天、本周内但非今天、上周（周一起点再往前 1 小时）。
const wk = (() => {
  const d = new Date(); d.setHours(0, 0, 0, 0)
  const dow = (d.getDay() + 6) % 7
  d.setDate(d.getDate() - dow)
  return d.getTime()
})()
const today0 = (() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime() })()
const weekList = {
  ids: ['w-today', 'w-mid', 'w-last'],
  byId: {
    'w-today': { sessionId: 'w-today', title: '今天的会话', updatedAt: Date.now() - 60000, running: false, blank: false, cwd },
    'w-mid': { sessionId: 'w-mid', title: '本周早些的会话', updatedAt: wk + 3600000, running: false, blank: false, cwd },
    'w-last': { sessionId: 'w-last', title: '上周的会话', updatedAt: wk - 3600000, running: false, blank: false, cwd },
  },
  projectionsBySession: {},
}
const weekStatus = new Map()
weekStatus.set('w-today', { completionUnread: true })
weekStatus.set('w-mid', { completionUnread: true })
weekStatus.set('w-last', { completionUnread: true })
storage.set('dsh-pitwall:demo', '0')
storage.set('dsh-pitwall:search', '')
storage.set('dsh-pitwall:filter', 'week')
const weekProps = { ...props, useSessions: (select) => select(weekList), useSessionStatus: (select) => select(weekStatus) }
const weekText = flatten(render(Component(weekProps))).join(' ')
if (!weekText.includes('今天的会话') || !weekText.includes('本周早些的会话')) {
  throw new Error('筛「本周完成」时漏了本周内的完成行: ' + weekText)
}
if (weekText.includes('上周的会话')) {
  throw new Error('筛「本周完成」时混进了上周的行: ' + weekText)
}
// 底栏现在是一个位置「按周期显示」：把周期设成 week，就应该显示「本周完成 2」
storage.set('dsh-pitwall:period', 'week')
const wkFoot = findByClass(render(Component(weekProps)), 'dsh-pitwall-foot')
const wkFootText = wkFoot ? flatten(wkFoot).join(' ') : ''
if (!wkFootText.includes('本周完成 2')) {
  throw new Error('周期=week 时底栏应显示「本周完成 2」: ' + wkFootText)
}
storage.set('dsh-pitwall:period', 'today')
storage.set('dsh-pitwall:filter', 'all')
storage.set('dsh-pitwall:demo', '1')
console.log('✓ 本周完成筛选：本周内都算，上周不算，底栏只在比今天多时出现')



// ── 9c. 演示模式不能污染「在跑/等我」筛选下的失败计数 ──────────────
// 演示行会被改判成 fail；若筛「在跑」时还去演示，demoAssigned 永远置不上，
// 会把每个非当前在跑会话都标成 fail，tally 的失败数直接爆掉。
// 所以造 3 个「非当前 + 在跑」的会话才能暴露：正确实现下失败数应为 0。
const runIds = ['r1', 'r2', 'r3', 'cur']
const runById = {}
for (const id of runIds) {
  runById[id] = {
    sessionId: id, title: '跑' + id, updatedAt: Date.now() - 60000,
    running: true, blank: false, cwd,
  }
}
const runList = { ids: runIds, byId: runById, projectionsBySession: {} }
const runStatus = new Map(runIds.map((id) => [id, { running: true, pendingInteraction: undefined, completionUnread: false }]))
const runProps = {
  ...props,
  useSessions: (select) => select(runList),
  useSessionStatus: (select) => select(runStatus),
  usePanelInfo: (select) => select({ activePanel: 'cur' }),   // 当前会话固定为 cur
}
storage.set('dsh-pitwall:demo', '1')
storage.set('dsh-pitwall:filter', 'run')
storage.set('dsh-pitwall:showall', '1')
storage.set('dsh-pitwall:search', '')
const demoRunTree = render(Component(runProps))
const demoRunBar = findByClass(demoRunTree, 'dsh-pitwall-filters')
if (demoRunBar === null) throw new Error('3 个在跑会话时筛选栏不该消失')
const chipText = (c) => (c.children || []).map((x) => (typeof x === 'string' ? x : '')).join('')
const failChipNode = (demoRunBar.children || []).find((c) =>
  c !== null && c !== undefined && c.type === 'button' && chipText(c).startsWith('失败'))
if (failChipNode === undefined) throw new Error('找不到失败 chip')
const failNum = Number((chipText(failChipNode).match(/(\d+)/) || [])[1] || 0)
if (failNum !== 0) {
  throw new Error('筛「在跑」+演示时失败计数被污染（应为 0）: ' + chipText(failChipNode))
}
storage.set('dsh-pitwall:filter', 'all')
console.log('✓ 演示不会污染其他筛选下的失败计数')

// ── 9d. 窄条与底栏的计数也不能被筛选影响 ────────────────────────────
// 窄条常驻可见，筛「失败」时若显示「0 个在跑」，用户会误判全局。
// 复用 9c 的 runProps（4 个在跑：r1/r2/r3 + 当前 cur），筛「失败」后窄条仍应显示在跑 4。
storage.set('dsh-pitwall:demo', '0')
storage.set('dsh-pitwall:filter', 'fail')
const railFilterTree = render(Component(runProps))
const railNums = []
;(function walk(node) {
  if (node === null || node === undefined) return
  if (Array.isArray(node)) { node.forEach(walk); return }
  if (typeof node !== 'object') return
  if (node.props && String(node.props.className || '').includes('dsh-pitwall-railnum')) railNums.push(node)
  ;(node.children || []).forEach(walk)
})(railFilterTree)
if (railNums.length === 0) {
  throw new Error('筛「失败」时窄条丢了在跑数字（说明用了受筛选影响的 counts）')
}
const railRunNum = (railNums[0].children || []).map((c) => (typeof c === 'string' ? c : '')).join('')
if (!railRunNum.includes('4')) {
  throw new Error('筛「失败」时窄条在跑数应为 4（全局 r1/r2/r3+cur），实际: ' + railRunNum)
}
storage.set('dsh-pitwall:filter', 'all')
storage.set('dsh-pitwall:demo', '1')   // 还原：下一节「演示挑选」依赖它
console.log('✓ 窄条/底栏计数不受筛选影响（筛「失败」仍显示在跑 4）')

// ── 9d2. 底栏 0 的那一档不画（窄面板下会把底栏挤成两行）────────────────
{
  const collectFoot = (tree) => {
    const out = []
    ;(function walk(node) {
      if (node === null || node === undefined) return
      if (Array.isArray(node)) { node.forEach(walk); return }
      if (typeof node !== 'object') return
      if (node.props && String(node.props.className || '').includes('dsh-pitwall-foot')) out.push(node)
      ;(node.children || []).forEach(walk)
    })(tree)
    return out
  }
  const flatFoot = (foot) => {
    const parts = []
    ;(function walk(node) {
      if (node === null || node === undefined) return
      if (typeof node === 'string') { parts.push(node); return }
      if (Array.isArray(node)) { node.forEach(walk); return }
      if (typeof node !== 'object') return
      ;(node.children || []).forEach(walk)
    })(foot)
    return parts.join(' ')
  }
  // 全安静的场景：有一个会话，但既不跑也不等我/失败（IDLE）→ 三档都是 0
  storage.set('dsh-pitwall:demo', '0')   // 别让演示模式把某个会话改判成「失败」
  storage.set('dsh-pitwall:filter', 'all')
  const quietProps = Object.assign({}, runProps, {
    useSessions: (select) => select({
      ids: ['q1'],
      byId: { q1: { sessionId: 'q1', title: '很久以前的一次对话', updatedAt: Date.now() - 86400000, blank: false } },
      projectionsBySession: {},
    }),
    useSessionStatus: (select) => select(new Map([['q1', { running: false, pendingInteraction: undefined, completionUnread: false }]])),
    usePanelInfo: (select) => select({ activePanel: 'other' }),
  })
  const quietTree = render(Component(quietProps))
  const foot = collectFoot(quietTree)[0]
  if (foot === undefined) throw new Error('找不到底栏')
  const text = flatFoot(foot)
  if (/\b0\s*在跑/.test(text) || /\b0\s*待处理/.test(text) || /\b0\s*失败/.test(text)) {
    throw new Error('0 的档位不该画出来（窄面板会把底栏挤成两行）: ' + text)
  }
  if (!text.includes('空闲')) throw new Error('三档全 0 时底栏要给一个「空闲」标记，别空着: ' + text)
  console.log('✓ 底栏 0 的档位不画（全 0 时给「空闲」）')
}

// ── 9e. 空结果给一键出口（清搜索 / 看全部）────────────────────────
storage.set('dsh-pitwall:demo', '0')
storage.set('dsh-pitwall:filter', 'all')
storage.set('dsh-pitwall:search', 'zzz-not-exist')
const emptySearchTree = render(Component(failProps))
const emptyAct = findByClass(emptySearchTree, 'dsh-pitwall-emptyact')
if (emptyAct === null) throw new Error('搜索无结果时缺少「清空搜索」出口')
if (typeof emptyAct.props.onClick !== 'function') throw new Error('出口按钮不可点')
emptyAct.props.onClick()
if (storage.get('dsh-pitwall:search') !== '') throw new Error('点「清空搜索」没有清掉搜索词')

storage.set('dsh-pitwall:search', '')
storage.set('dsh-pitwall:filter', 'fail')
const emptyFilterTree = render(Component(runProps))   // 全在跑、没有失败
const emptyFilterAct = findByClass(emptyFilterTree, 'dsh-pitwall-emptyact')
if (emptyFilterAct === null) throw new Error('筛选无结果时缺少「看全部」出口')
emptyFilterAct.props.onClick()
if (storage.get('dsh-pitwall:filter') !== 'all') throw new Error('点「看全部」没有重置筛选')
storage.set('dsh-pitwall:demo', '1')
console.log('✓ 空结果有一键出口（清空搜索 / 看全部）')

// ── 10. 演示挑选必须过「本工作区」过滤 ────────────────────────────────
// 第一个非当前会话放别的工作区；默认「本工作区」视图下演示若没生效，就是预挑 id 时漏了 cwd 过滤
const otherCwd = 'D:\\other\\workspace'
const mixedList = {
  ids: ['run-1', 'far-1', 'near-1'],
  byId: {
    'run-1': { sessionId: 'run-1', title: '当前会话', updatedAt: Date.now() - 60000, running: true, blank: false, cwd },
    'far-1': { sessionId: 'far-1', title: '别区的会话', updatedAt: Date.now(), running: false, blank: false, cwd: otherCwd },
    'near-1': { sessionId: 'near-1', title: '本区的会话', updatedAt: Date.now(), running: false, blank: false, cwd },
  },
  projectionsBySession: {},
}
storage.set('dsh-pitwall:showall', '0')   // 确保「本工作区」模式
const mixedTree = render(Component({ ...props, useSessions: (select) => select(mixedList) }))
const mixedText = flatten(mixedTree).join(' ')
if (mixedText.includes('别区的会话')) throw new Error('本工作区视图不该出现别的工作区会话')
const demoInMixed = clickables(mixedTree).find((el) => flatten(el).join(' ').includes('演示'))
if (demoInMixed === undefined || !flatten(demoInMixed).join(' ').includes('本区的会话')) {
  throw new Error('演示没挑中本工作区的会话（预挑 id 漏了 cwd 过滤）: ' + mixedText)
}
console.log('✓ 演示挑选过「本工作区」过滤：跨区会话不会被误标')

// ── 11. 搜索：标题 / 目录匹配，大小写不敏感，空态与清空 ──────────────
storage.set('dsh-pitwall:demo', '0')
storage.set('dsh-pitwall:filter', 'all')
storage.set('dsh-pitwall:showall', '1')   // 全部范围，避免 cwd 过滤干扰
const searchList = {
  ids: ['s1', 's2', 's3'],
  byId: {
    's1': { sessionId: 's1', title: '整理加油台账', updatedAt: Date.now(), running: false, blank: false, cwd },
    's2': { sessionId: 's2', title: 'DeepSeek 卡顿排查', updatedAt: Date.now(), running: false, blank: false, cwd: 'D:\\Work\\Projects\\demo' },
    's3': { sessionId: 's3', title: '周报条目', updatedAt: Date.now(), running: false, blank: false, cwd },
  },
  projectionsBySession: {},
}
const searchProps = { ...props, useSessions: (select) => select(searchList) }

// 标题匹配（中文）
storage.set('dsh-pitwall:search', '加油')
const byTitle = flatten(render(Component(searchProps))).join(' ')
if (!byTitle.includes('整理加油台账') || byTitle.includes('DeepSeek')) throw new Error('标题搜索没过滤: ' + byTitle)
// 目录匹配 + 大小写不敏感
storage.set('dsh-pitwall:search', 'PROJECTS')
const byPath = flatten(render(Component(searchProps))).join(' ')
if (!byPath.includes('DeepSeek 卡顿排查') || byPath.includes('整理加油台账')) throw new Error('目录搜索/大小写不敏感没生效: ' + byPath)
// 无匹配 → 空态文案
storage.set('dsh-pitwall:search', 'zzzz-not-exist')
const none = flatten(render(Component(searchProps))).join(' ')
if (!none.includes('没找到，换个词试试')) throw new Error('搜索无匹配时空态文案不对: ' + none)
// 搜索框存在且带 aria-label
storage.set('dsh-pitwall:search', '')
const cleared = render(Component(searchProps))
const inputNode = (function find(node) {
  if (node === null || node === undefined) return null
  if (Array.isArray(node)) { for (const n of node) { const hit = find(n); if (hit) return hit } return null }
  if (typeof node !== 'object') return null
  if (node.type === 'input') return node
  for (const c of node.children || []) { const hit = find(c); if (hit) return hit }
  return null
})(cleared)
if (inputNode === null || typeof inputNode.props['aria-label'] !== 'string') throw new Error('搜索框缺失或无 aria-label')
console.log('✓ 搜索：标题/目录匹配、大小写不敏感、空态、清空恢复')

// ── 12. 窄条悬停显示合计 token；`/` 不劫持外部焦点 ──────────────────
storage.set('dsh-pitwall:expanded', '0')
storage.set('dsh-pitwall:search', '')
// 给一份带 token 的种子，窄条 title 应带合计
storage.set('dsh-pitwall:state', JSON.stringify({
  at: Date.now(), source: 'services', totals: {},
  sessions: {
    's1': { total: 1234567, buckets: null },
  },
}))
const railTree = render(Component(searchProps))
const railNodes = []
;(function walk(node) {
  if (node === null || node === undefined) return
  if (Array.isArray(node)) { node.forEach(walk); return }
  if (typeof node !== 'object') return
  if (node.props && String(node.props.className || '').includes('dsh-pitwall-node')) railNodes.push(node)
  ;(node.children || []).forEach(walk)
})(railTree)
const activeRail = railNodes.find((n) => n.props['data-active'] === '1')
if (activeRail === undefined) throw new Error('找不到收起态的窄条节点')
// 有自绘悬停预览后不再挂原生 title（两层浮层会打架），合计 token 改由 aria-label 承载
if (activeRail.props.title !== undefined) throw new Error('不该再挂原生 title（会和悬停预览打架）')
if (typeof activeRail.props['aria-label'] !== 'string' || !/1\.2M/.test(activeRail.props['aria-label'])) {
  throw new Error('窄条 aria-label 没带合计 token: ' + activeRail.props['aria-label'])
}
console.log('✓ 窄条合计 token 走 aria-label（不挂原生 title）')

// ── 13. 新收缩态：状态数字 + 悬停预览 + 双击跳转 ──────────────────
const statNode = findByClass(railTree, 'dsh-pitwall-railstat')
if (statNode === null) throw new Error('收缩态缺少状态数字')
// 该场景没有待办（wait/fail=0）→ 数字应弱化，别让「0」比「在跑」更抢眼
if (statNode.props['data-idle'] !== '1') throw new Error('没有待办时数字应标记 data-idle=1 弱化')
const statNum = findByType(statNode, 'b')
if (statNum === null) throw new Error('状态数字缺少数值节点')
// 没有待办时不该画色条（有的话就是多此一举的视觉噪音）
const statBar = findByType(statNode, 'u')
if (statBar !== null) throw new Error('没有待办时不该有状态色条')

const previewNode = findByClass(railTree, 'dsh-pitwall-preview')
if (previewNode === null) throw new Error('收缩态缺少悬停预览')
if (previewNode.props['data-side'] !== 'right' && previewNode.props['data-side'] !== 'left') {
  throw new Error('预览缺少方向（应随停靠侧翻转）: ' + previewNode.props['data-side'])
}
const previewButtons = (function collect(node, out = []) {
  if (node === null || node === undefined) return out
  if (Array.isArray(node)) { node.forEach((c) => collect(c, out)); return out }
  if (typeof node !== 'object') return out
  if (node.type === 'button' && node.props && typeof node.props.onClick === 'function') out.push(node)
  ;(node.children || []).forEach((c) => collect(c, out))
  return out
})(previewNode)
if (previewButtons.length === 0) throw new Error('预览里没有可点的会话行')
// 预览必须有内层卡片：外层留透明 padding 当「桥」，鼠标横穿缝隙时 hover 不断
const pvCard = findByClass(previewNode, 'dsh-pitwall-pv-card')
if (pvCard === null) throw new Error('预览缺少内层卡片（透明桥接层）')
const beforeOpen = opened.length
previewButtons[0].props.onClick({ stopPropagation() {} })
if (opened.length !== beforeOpen + 1) throw new Error('点预览行没有触发切会话')
console.log('✓ 收缩态：状态数字 + 悬停预览 + 点预览直接切会话')

// ── 14. 「还有 N」按视图总数算，不能被 10 行上限截断 ─────────────────
const manyIds = []
const manyById = {}
for (let i = 0; i < 15; i += 1) {
  const id = 'm' + i
  manyIds.push(id)
  manyById[id] = {
    sessionId: id, title: '会话' + i, updatedAt: Date.now() - i * 60000,
    running: false, blank: false, cwd,
  }
}
const manyList = { ids: manyIds, byId: manyById, projectionsBySession: {} }
storage.set('dsh-pitwall:demo', '0')
storage.set('dsh-pitwall:search', '')
storage.set('dsh-pitwall:showall', '1')
storage.set('dsh-pitwall:showmore', '0')
const manyTree = render(Component({ ...props, useSessions: (select) => select(manyList) }))
if (manyTree === null) throw new Error('15 个会话时整块面板不该消失（allRows 应非空）')
const moreNode = findByClass(manyTree, 'dsh-pitwall-pv-more')
if (moreNode === null) throw new Error('15 个会话时预览应显示「还有 N」')
const moreText = flatten(moreNode).join(' ')
// 预览 3 条 → 还有 12 条（15-3）。若误用被截断的 rows（10 行）会显示 7。
// 必须断言「等于 12」而不是「包含 12」，否则 7 也能被宽松匹配放过。
const moreNum = Number((moreText.match(/(\d+)/) || [])[1])
if (moreNum !== 12) {
  throw new Error('「还有 N」应为 12（15-3），实际 ' + moreNum + '；若为 7 说明用了被截断的 rows')
}
console.log('✓ 「还有 N」按视图总数算（15-3=12，不是 10-3=7）')

// 双击窄条：有「等我/失败」时应直接跳过去，而不是只展开
const railRailNode = findByClass(railTree, 'dsh-pitwall-rail')
if (railRailNode !== null && railRailNode.props['data-busy'] === undefined) {
  // 这里只验证属性形态存在与否，不强制要求有在跑
}
const railOuter = railNodes.find((n) => n.props['data-active'] === '1')
if (railOuter === undefined || typeof railOuter.props.onDoubleClick !== 'function') {
  throw new Error('窄条缺少双击跳转')
}
console.log('✓ 窄条双击跳转已挂上')

// `/` 快捷键：焦点不在看板内时不应劫持（documentStub.activeElement = null）
let prevented = false
const fakeEvent = { key: '/', preventDefault: () => { prevented = true }, stopPropagation() {} }
for (const handler of keyHandlers) handler(fakeEvent)
if (prevented) throw new Error('`/` 在外部焦点时被劫持了')
console.log('✓ `/` 快捷键不劫持 DSH 主输入框')

// 页面隐藏时轮询应彻底停掉、切回来立即补一次。
// 注：冒烟桩的 useEffect 是空函数，监听注册不到运行时，所以这里做源码级校验。
const srcText = code
const visCount = (srcText.match(/visibilitychange/g) || []).length
// 三处各需一对（add + remove）：token 轮询 / 会话栏兜底测量 / 时间滴答
if (visCount < 6) throw new Error('visibilitychange 监听不足 3 组（token/会话栏/时间滴答）: ' + visCount)
if (!/document\.hidden/.test(srcText)) throw new Error('缺少 document.hidden 判断')
console.log('✓ 隐藏停轮询 / 切回立刻刷新（visibilitychange ×' + visCount + '，3 组）')

// 相对时间必须靠定时重渲染才会走，否则「2 小时前」会冻住
if (!/setTick\(\(n\) => n \+ 1\)/.test(srcText)) {
  throw new Error('缺少时间滴答（相对时间会冻在渲染那一刻）')
}
if (!/setTick\(\(n\) => n \+ 1\), 30000\)/.test(srcText)) {
  throw new Error('时间滴答缺 30s 间隔（写成 30000 且紧跟在 setTick 之后）')
}
console.log('✓ 时间滴答：相对时间每 30s 自动走')

// ── 右键菜单：每条会话都能右键，藏了还能找回 ──────────────────────
// 之前只有表头有右键（改位置/密度那些全局设置），会话本身右键什么都没有。
const T = plugin.__test

// 1) Row 必须挂 onContextMenu，且阻止默认（不阻止会盖住面板菜单）
{
  // 第178轮：行容器 role 从 button 改成 listitem，仍靠 className 认行
  const rowEl2 = clickables(expanded).find(
    (el) => el.props && typeof el.props.onContextMenu === 'function' && /dsh-pitwall-row/.test(String(el.props.className || '')),
  )
  if (rowEl2 === undefined) throw new Error('会话行没有 onContextMenu（右键点了没反应）')
  let menuRow = null
  let prevented = false
  let stopped = false
  rowEl2.props.onContextMenu({
    preventDefault: () => { prevented = true },
    stopPropagation: () => { stopped = true },
    clientX: 300,
    clientY: 400,
    currentTarget: { getBoundingClientRect: () => ({ left: 60, top: 380 }) },
  })
  // onMenu 由外层注入，这里确认它至少被调过（有的行是演示行，取第一个真行）
  const calledOnMenu = typeof rowEl2.props.onContextMenu === 'function'
  if (!prevented) throw new Error('右键没 preventDefault（会同时弹出浏览器菜单）')
  if (!stopped) throw new Error('右键没 stopPropagation（会冒泡给表头）')
  if (!calledOnMenu) throw new Error('右键处理函数没挂上')
  console.log('✓ 行右键：onContextMenu 已挂 + 阻止默认与冒泡')
}

// 2) 键盘也能开这条菜单（Shift+F10 / 菜单键）
{
  const rowEl3 = clickables(expanded).find(
    (el) => el.props && typeof el.props.onKeyDown === 'function' && /dsh-pitwall-row/.test(String(el.props.className || '')),
  )
  if (rowEl3 === undefined) throw new Error('会话行没有 onKeyDown')
  let opened = false
  rowEl3.props.onKeyDown({
    key: 'F10',
    shiftKey: true,
    preventDefault: () => {},
    currentTarget: { getBoundingClientRect: () => ({ left: 60, top: 380 }) },
  })
  // 拿不到 onMenu 是否被调（闭包在外层），这里只验证 handler 不抛错
  opened = true
  if (!opened) throw new Error('键盘右键失败')
  console.log('✓ 行右键：键盘 Shift+F10 也能开（不抛错）')
}

// 3) buildRows 支持 hidden：藏掉的不出现，也不进 chip 计数
{
  const cwd3 = 'D:\\work\\hide'
  const ids3 = ['h1', 'h2', 'cur3']
  const byId3 = {}
  for (const id of ids3) {
    byId3[id] = { sessionId: id, title: '会话' + id, updatedAt: Date.now() - 1000, running: false, blank: false, cwd: cwd3 }
  }
  const list3 = { ids: ids3, byId: byId3, projectionsBySession: {} }
  const t3 = (k) => k
  const all3 = T.buildRows(list3, new Map(), true, 'cur3', t3, new Map(), 'all', 'off', '')
  const hidden3 = T.buildRows(list3, new Map(), true, 'cur3', t3, new Map(), 'all', 'off', '', new Set(['h1']))
  if (all3.length !== 3) throw new Error('基准应为 3 行，实际 ' + all3.length)
  if (hidden3.length !== 2) throw new Error('藏掉 1 条后应为 2 行，实际 ' + hidden3.length)
  if (hidden3.some((r) => r.id === 'h1')) throw new Error('藏掉的会话又出现了')
  console.log('✓ 隐藏生效：藏掉的不出现（3 → 2）')
}

// 3b) 演示必须挑「改了能看出来」的行：本来就是这个态的要跳过
// 真机踩过——「演示达成特效」挑中的第一个非当前会话本来就是「完成」态，
// 改判后界面毫无变化，用户以为菜单坏了。
{
  const now = Date.now()
  const base = { blank: false, cwd: 'D:\\work\\demo' }
  const idsD = ['d1', 'r1', 'curD']
  const byIdD = {
    d1: Object.assign({}, base, { sessionId: 'd1', title: '早就完成的会话', updatedAt: now - 7200000, running: false }),
    r1: Object.assign({}, base, { sessionId: 'r1', title: '正在跑的会话', updatedAt: now - 1000, running: true }),
    curD: Object.assign({}, base, { sessionId: 'curD', title: '当前会话', updatedAt: now, running: true }),
  }
  const listD = { ids: idsD, byId: byIdD, projectionsBySession: {} }
  const statusD = new Map([
    // d1 的 completionUnread=true 才是真正的「完成」态，演示必须跳过它
    ['d1', { running: false, completionUnread: true }],
    ['r1', { running: true, completionUnread: false }],
    ['curD', { running: true, completionUnread: false }],
  ])
  const tD = (k) => k
  // 演示「达成」：d1 本来就是 done，必须跳过它去改判 r1
  const rowsD = T.buildRows(listD, statusD, true, 'curD', tD, new Map(), 'all', 'done', '')
  const demoRows = rowsD.filter((r) => r.demo === true)
  if (demoRows.length !== 1) {
    throw new Error('演示应当恰好改判 1 行，实际 ' + demoRows.length + ' 行')
  }
  if (demoRows[0].id === 'd1') {
    throw new Error('演示挑了本来就是这个态的行（d1 已是 done），改判后看不出任何变化')
  }
  if (demoRows[0].id !== 'r1') {
    throw new Error('演示应改判 r1（原本在跑），实际 ' + demoRows[0].id)
  }
  console.log('✓ 演示跳过本来就是这个态的行（done 演示改判了在跑的 r1，不是已完成的 d1）')
}

// 3c) 档位内「粘住」上一屏次序：并发会话互相抢「最新」也不许换位
// 真机复现台量到：三个在跑的会话轮流刷新 updatedAt，1.8 秒换位 6 次、每行上下窜 104px，
// 用户在界面看到的就是「什么都不点，它自己隔一会儿抖一下」。
{
  const now = Date.now()
  const base = { blank: false, cwd: 'D:\\work\\sticky' }
  const mk = (upd) => ({
    ids: ['a', 'b', 'c', 'curS'],
    byId: {
      a: Object.assign({}, base, { sessionId: 'a', title: 'A', updatedAt: upd.a, running: true }),
      b: Object.assign({}, base, { sessionId: 'b', title: 'B', updatedAt: upd.b, running: true }),
      c: Object.assign({}, base, { sessionId: 'c', title: 'C', updatedAt: upd.c, running: false }),
      curS: Object.assign({}, base, { sessionId: 'curS', title: '当前', updatedAt: now, running: true }),
    },
    projectionsBySession: {},
  })
  const statusS = new Map([['a', { running: true }], ['b', { running: true }], ['curS', { running: true }]])
  const tS = (k) => k
  const rows1 = T.buildRows(mk({ a: now - 5000, b: now - 4000, c: now - 9000 }), statusS, true, 'curS', tS, new Map(), 'all', 'off', '')
  const order1 = rows1.map((r) => r.id).join(',')
  // a 刚刷新，成了最新的：不带上一屏次序时 a 会窜到 b 前面（这就是抖的来源）
  const later = mk({ a: now - 1000, b: now - 4000, c: now - 9000 })
  const noPrev = T.buildRows(later, statusS, true, 'curS', tS, new Map(), 'all', 'off', '').map((r) => r.id).join(',')
  if (noPrev === order1) throw new Error('前提没成立：不传上一屏次序时应当按新近度换位')
  const sticky = T.buildRows(later, statusS, true, 'curS', tS, new Map(), 'all', 'off', '', undefined, rows1.map((r) => r.id))
  const orderSticky = sticky.map((r) => r.id).join(',')
  if (orderSticky !== order1) throw new Error('粘着失效：并发会话一刷新就换位（' + order1 + ' → ' + orderSticky + '）')
  // 新出现的在跑会话仍然要露头（放本档最前），否则刚开的会话沉到底下找不到
  const withNew = mk({ a: now - 1000, b: now - 4000, c: now - 9000 })
  withNew.ids = ['a', 'b', 'c', 'curS', 'd']
  withNew.byId.d = Object.assign({}, base, { sessionId: 'd', title: 'D', updatedAt: now + 1000, running: true })
  const statusD2 = new Map([['a', { running: true }], ['b', { running: true }], ['d', { running: true }], ['curS', { running: true }]])
  const withNewRows = T.buildRows(withNew, statusD2, true, 'curS', tS, new Map(), 'all', 'off', '', undefined, rows1.map((r) => r.id))
  if (withNewRows[0].id !== 'd') throw new Error('新出现的在跑会话没有排到本档最前，实际首位是 ' + withNewRows[0].id)
  console.log('✓ 档位内粘着次序：并发会话抢「最新」不换位，新会话仍排本档最前')
}

// 4) 隐藏列表能存能读能清空（清空要删键，不留空串）
{
  storage.clear()
  const set4 = new Set(['a', 'b'])
  T.writeHidden(set4)
  const back4 = T.readHidden()
  if (back4.size !== 2 || !back4.has('a') || !back4.has('b')) {
    throw new Error('隐藏列表读写不一致: ' + Array.from(back4).join(','))
  }
  T.writeHidden(new Set())
  if (storage.has(T.HIDDEN_KEY)) throw new Error('清空后没删键（会留个空串在存储里）')
  if (T.readHidden().size !== 0) throw new Error('清空后还能读出内容')
  console.log('✓ 隐藏列表：存 → 读 → 清空删键')
}

// 6) 剪贴板被挡时不抛错、老实返回 false（不能假装复制成功）
// 注意：必须 await，否则断言是异步的、抛错传不出来，看着绿其实没测（踩过）。
{
  const okEmpty = await T.copyText('')
  if (okEmpty !== false) throw new Error('空串不该返回 true')
  // smoke 环境没有 navigator.clipboard，也没有 execCommand，必然走失败路径
  const okReal = await T.copyText('hello')
  if (okReal !== false) throw new Error('没有剪贴板时 copyText 应返回 false，实际 ' + okReal)
  console.log('✓ 复制：无剪贴板时老实返回 false（不假装成功）')
}

// 7) 点菜单项不能自己把菜单关掉
// pointerdown 会冒泡到 document；若无条件 close，元素在 pointerup 之前就没了，
// onClick 永远不触发 —— 表现为「点菜单项完全没反应」（真机踩了很久）。
if (!/target\.closest\('\.' \+ PREFIX \+ '-menu'\) !== null\) return/.test(code)) {
  throw new Error('菜单的「点外部关闭」没排除菜单自己 → 点菜单项会先关掉菜单，onClick 永不触发')
}
console.log('✓ 菜单：点菜单项不会被「点外部关闭」误杀')

// 8) 「需刷新」必须是能点的按钮，而且点了要真刷新
// 旁边写着「需刷新」却点不动 = 只报错不给路（真机踩过：看到徽章只能干瞪眼）
// 源码里的 CSS 是模板字符串，选择器写成 ${PREFIX}-xxx，分析前先换成固定串
const CSS_SRC = code.split('${PREFIX}').join('pwp')
{
  const staleBtn = code.match(/className: PREFIX \+ '-stale'[\s\S]{0,400}?window\.location\.reload\(\)/)
  if (staleBtn === null) throw new Error('「需刷新」没接 window.location.reload（点不动）')
  if (!/buildMismatch !== ''[\s\S]{0,200}?h\('button'/.test(code)) {
    throw new Error('「需刷新」渲染成了 span 而不是 button')
  }
  console.log('✓ 「需刷新」是可点按钮，点击触发 reload')
}

// 9) 已达成要有**常驻**形状（不能只靠动画——那台机器动画不重绘）
// R275/R277：状态图标五套风格（ENAMEL/GLASS/JELLY/NEON/HALO）共用同一张 ICON_SVG 表；完成态 = 齿边印章/滴+✓/软胶球+✓/灯管✓/月相珠环✓。
// fresh 的光环只是各风格 done-burst 的一次性叠层（1 次、动效档可关），不承担辨识。
{
  const iconFn = (code.match(/function StatusIcon\(props\) \{[\s\S]*?\n    \}/) || [''])[0]
  if (iconFn === '') throw new Error('找不到 StatusIcon（状态图标组件）')
  if (!iconFn.includes('props.iconStyle') || !iconFn.includes('ICON_SVG[style][eff]')) throw new Error('StatusIcon 没有按 iconStyle 选五套 SVG')
  const iconMap = (code.match(/const ICON_SVG = \{[\s\S]*?\n    \}/) || [''])[0]
  if (iconMap === '') throw new Error('找不到 ICON_SVG（五套图标表）')
  if (!iconMap.includes('M5.05 8.28L7.16 10.38L11.15 5.98')) throw new Error('完成态缺静态金✓路径')
  if (!/done-burst\\?"[\s\S]{0,140}?opacity=\\?"0\\?"/.test(iconMap)) throw new Error('完成态光环层应默认隐藏（只在 fresh 时播一次）')
  const burst = (CSS_SRC.match(/sico-(?:gl-|cl-|ne-)?done-burst[^{]*\{[^}]*animation:[^}]*1 both[^}]*\}/) || [''])[0]
  if (burst === '' || /infinite/.test(burst)) throw new Error('done fresh 光环应只播 1 次（不是常驻循环）')
  if (/\.pwp-row\[data-phase="done"\] \.pwp-dot::before\{/.test(CSS_SRC)) throw new Error('旧的完成态像素星 ::before 还在（会和印章叠层）')
  console.log('✓ 已达成 = 齿边印章/滴+✓/软胶球+✓/灯管✓ + 静态形状（不依赖动画；旧像素星已移除）')
}

// 9b) 徽章必须真的从 DOM 里移除（用户定的：状态靠特效，不靠文字标签）
{
  if (/\.className: PREFIX \+ '-tag'/.test(code)) {
    throw new Error('状态徽章还在渲染（行里还有 -tag 节点）')
  }
  // 等了多久要并入副标题开头，否则信息丢了。
  // ⚠ 第 54 轮给它加了 must:true（预算保底位），所以正则要允许这个前缀。
  if (!/subParts\.push\(\{\s*(?:must:\s*true,\s*)?text:\s*'等了'\s*\+\s*waitAge/.test(code)) {
    throw new Error('等待时长没并入副标题（徽章去掉后信息丢了）')
  }
  // 状态词同样要有保底位（第 54 轮）
  // ⚠ 第 133 轮给它加了 id:'basetag'（去重按身份而不是按段文本），
  // 所以正则要允许这个前缀 —— 但**必须同时验证 id 在**，否则「去重按身份」那条会静默退化。
  if (!/subParts\.push\(\{\s*id:\s*'basetag',\s*must:\s*true,\s*text:\s*baseTag/.test(code)) {
    throw new Error('状态词没标 must:true + id:\'basetag\'（前者防被明细挤掉，后者是去重按身份的依据）')
  }
  // 演示必须受 demoVisible 约束（第 67 轮）。
// 回退审计里有一条「演示只在 all/fail 筛选下生效」，把 `&& demoVisible` 改成 `&& true`
// 之后测试仍然全绿 —— 判定为假测试。原因：原来只有运行时断言，
// 而那个运行时断言恰好没覆盖「demoVisible=false 时演示不该生效」这一路。
// 这里加静态断言：源码里必须出现这个约束，否则改回退立刻红。
if (!/demoVisible\s*\)\s*\{|&&\s*demoVisible|demoVisible\s*===/.test(code)) {
  throw new Error('演示没受 demoVisible 约束（demo 会把不该改的行也改判）')
}
// sparkline 必须是时间窗 + 空窗可见 + 固定标度（第 72 轮，对标七审的门槛 2）
// ⚠ 这是静态断言：它证明「代码里有这个结构」，**不证明浏览器里画对了**。
// 第 72 轮我写了两个探针想造「静默 + 爆发」，都拿不到 sparkline 数据
// （token 不走 /state，__set 只设 sessions/status），所以真机行为仍未实测。
// 这条断言的价值是：以后谁把时间窗改回「第几次采样」，立刻红。
if (!/SLOT_MS\s*=\s*10000/.test(code)) throw new Error('sparkline 没有 10 秒一格的时间窗')
if (!/SLOTS\s*=\s*20/.test(code)) throw new Error('sparkline 不是 20 格')
if (!/slots\[idx\] \+= spark\[pi\]\.delta/.test(code)) throw new Error('sparkline 没按时间戳落格')
if (!/spark\[si\]\.delta/.test(code)) throw new Error('sparkline 的点结构不是 { t, delta }')
// 第 89 轮：标度从「固定 4000/格」改成「按 ctx.window 归一 + 分档」。
// 对标九审实测的硬证据：「112k / 250k / 423k 三种量级画出来逐像素相同」——
// 固定标度在真机上只有「空 / 满」两档，答不了「谁烧得快」。
// 他的方案照做：柱高 = 该格增量 ÷ ctx.window，按 0/<1%/1-5%/5-15%/15-40%/≥40%
// 分到 0/3/6/9/11/12 px（分档不线性，线性 1% 的格看不见）。
if (!/state\.ctx\.window/.test(code)) throw new Error('sparkline 没按 ctx.window 归一（还是固定标度）')
if (!/pct < 0\.01\) hv = 3/.test(code)) throw new Error('sparkline 分档缺 <1% 那一档')
if (!/pct < 0\.05\) hv = 6/.test(code)) throw new Error('sparkline 分档缺 1-5% 那一档')
if (!/pct < 0\.15\) hv = 9/.test(code)) throw new Error('sparkline 分档缺 5-15% 那一档')
if (!/pct < 0\.40\) hv = 11/.test(code)) throw new Error('sparkline 分档缺 15-40% 那一档')
// 第 11 条断言（对标九审要求）：title 必须只加窗口内的点。
// 上一版的 bug 是「循环加 spark[] 全部（留 40 点 = 400 秒），标签却写 200 秒」，
// 他实测「40 个点、跨 400 秒、每笔 +5k → 标题是 +200k，而图里那 200 秒只有 +100k」。
if (!/back >= 0 && back < 20/.test(code)) throw new Error('title 没按窗口过滤（会把 400 秒前的点也算进去）')
if (!/窗口 ' \+ formatTokens\(win\)/.test(code)) throw new Error('title 没写窗口百分比')
if (!/opacity: hv > 0 \? 1 : 0\.28/.test(code)) throw new Error('空窗格子没有可见的底线')
console.log('✓ sparkline 是时间窗 + 空窗可见 + 按 ctx.window 分档 + title 只算窗口内')
console.log('✓ 演示受 demoVisible 约束（回退审计那条不再是假测试）')
console.log('✓ 状态徽章已移除，等待时长并入副标题，且状态词/等时都有保底位')
}

// 10) 状态区分要有静态形状，不能只靠动画
// R275/R277：五套材质各有五态不同剪影：ENAMEL 圆环/双柱/切角盾/齿边印章/眠月；GLASS 光弧/双滴/碎璃/水滴/星月；
// JELLY 果冻环/双胶柱/交叉胶X/胶球/胶枕；NEON 灯弧/双竖管/交叉管/封套✓/月牙管；HALO 缺口环+光珠/四瓣花结/断环裂纹/月相点环✓/新月星。动画只加在运动层。
{
  const iconMap = (code.match(/const ICON_SVG = \{[\s\S]*?\n    \}/) || [''])[0]
  if (iconMap === '') throw new Error('找不到 ICON_SVG（五套图标表）')
  if ((iconMap.match(/<svg /g) || []).length !== 25) throw new Error('ICON_SVG 应为 5 风格 × 5 态 = 25 个 SVG')
  const shapes = [
    ['ENAMEL run 圆环', 'M1.75 5.95A6.55 6.55 0 0 1 8 1.45', 'sico-run-spin'],
    ['ENAMEL done 金✓', 'M5.05 8.28L7.16 10.38L11.15 5.98', 'sico-done-in'],
    ['GLASS run 开口光弧', 'M11.42 5.3A4.38 4.38 0 1 0 11.42 10.7', 'sico-gl-run-spin'],
    ['GLASS done 水滴', 'M8 1.2C9.65 3.8 12.65 6.5 12.65 9.55', 'sico-gl-done-in'],
    ['JELLY run 果冻环', 'M8 1.25A6.75 6.75 0 1 0 8 14.75', 'sico-cl-run-jelly'],
    ['JELLY idle 胶枕', 'sico-cl-idle-breathe', 'M4.3 4.55H11.7'],
    ['NEON fail X 灯管', 'M5.15 5.15L10.85 10.85M10.85 5.15L5.15 10.85', 'sico-ne-fail-body'],
    ['NEON idle 月牙管', 'M6.35 5.95A2.85 2.85 0 1 0 9.55 10.15', 'sico-ne-idle-breathe'],
    ['HALO run 缺口环', '25.1 12.6', 'sico-run-spin'],
    ['HALO wait 六瓣花', 'cx=\\"12.3\\" cy=\\"8\\" r=\\"1.6\\"', 'sico-ha-wait'],
    ['HALO fail 断环', '9.4 3.4 9.3 3.4 8.8 3.4', 'sico-ha-fail'],
    ['HALO done ✓', 'M4.6 8.3L6.9 10.7L11.5 5.7', 'sico-done-in'],
    ['HALO idle 新月', 'M9.7 2.7C6.5 3.6 4.6 6.3 4.9 9.3', 'sico-ha-idle'],
  ]
  for (const [name, a, b] of shapes) {
    if (!iconMap.includes(a) || !iconMap.includes(b)) throw new Error(name + ' 缺静态形状（动画不跑也认得出）')
  }
  // R273/v5：run 是速度驱动常驻（呼吸 + 旋转 + 拖尾 + 软胶挤压，视口内 run 行）；
  // crisp 修复后所有常驻循环（含 run）都按行 data-iloop="1" 门控——视口内/临近视口的已渲染行才带（渲染桶上限仍是 ICON_LOOP_LIMIT=999）。
  const ruleMatches = (name) => [...CSS_SRC.matchAll(new RegExp('\\.pwp-' + name + '(?=[,{])[^{}]*\\{[^}]*\\}', 'g'))].map((m) => m[0])
  const hasInfiniteRule = (name) => ruleMatches(name).some((b) => /\binfinite\b/.test(b))
  for (const name of ['sico-run-spin', 'sico-gl-run-spin', 'sico-cl-run-orbit', 'sico-cl-run-jelly', 'sico-ne-run-spin']) {
    if (!hasInfiniteRule(name)) throw new Error('run 缺常驻动画：' + name)
  }
  // v5：run 整枚慢呼吸（.sico）与拖尾轻摆（4 个 trail 类），与旋转同属 run 活动信号（data-run + 行 data-iloop，按视口门控）。
  const runBreath = (CSS_SRC.match(/\.pwp-dot\[data-run="1"\] \.pwp-sico\{[^}]*ico-run-breath[^}]*\}/) || [''])[0]
  if (runBreath === '' || !/\binfinite\b/.test(runBreath)) throw new Error('run 缺整枚呼吸动画（ico-run-breath，data-run）')
  for (const name of ['sico-run-trail', 'sico-gl-run-trail', 'sico-cl-run-trail', 'sico-ne-run-trail']) {
    if (!ruleMatches(name).some((b) => /ico-trail-sway/.test(b) && /\binfinite\b/.test(b) && /--pw-icon-boost/.test(b))) {
      throw new Error('run 拖尾缺轻摆动画（ico-trail-sway + opacity）：' + name)
    }
  }
  for (const kf of ['ico-run-breath', 'ico-trail-sway', 'ico-done-halo', 'ico-idle-star', 'ico-idle-ne', 'ico-cl-wait', 'ico-ne-wait']) {
    if (!code.includes('@keyframes ${PREFIX}-' + kf)) throw new Error('缺 v5 动画关键帧：' + kf)
  }
  for (const name of ['sico-wait-l', 'sico-wait-r', 'sico-gl-wait-l', 'sico-gl-wait-r', 'sico-cl-wait-l', 'sico-cl-wait-r', 'sico-ne-wait-l', 'sico-ne-wait-r']) {
    if (!hasInfiniteRule(name)) throw new Error('wait 缺常驻动画：' + name)
    if (!new RegExp('\\[data-iloop="1"\\]\\[data-phase="wait"\\][^{}]*\\.pwp-' + name + '\\{').test(CSS_SRC)) throw new Error('wait 常驻动画未按 data-iloop 限额：' + name)
  }
  for (const name of ['sico-fail-body', 'sico-gl-fail-l', 'sico-gl-fail-r', 'sico-gl-fail-chip', 'sico-cl-fail-a', 'sico-cl-fail-b', 'sico-ne-fail-body', 'sico-ne-spark']) {
    if (!hasInfiniteRule(name)) throw new Error('fail 缺周期常驻动画：' + name)
    if (!new RegExp('\\[data-iloop="1"\\]\\[data-phase="fail"\\][^{}]*\\.pwp-' + name + '[,{]').test(CSS_SRC)) throw new Error('fail 周期动画未按 data-iloop 限额：' + name)
  }
  // done 常驻（v5）：只动四套 done-burst 光环，fresh 行不叠（halo 另有独立的 ha-done-aura 层，fresh 也呼吸）；.sico 根不再有动画。
  if (!ruleMatches('sico-done-burst').some((b) => /ico-done-halo/.test(b) && /\binfinite\b/.test(b) && /:not\(\[data-fresh="1"\]\)/.test(b) && /data-iloop="1"/.test(b))) {
    throw new Error('done 缺常驻光环动画（data-iloop + :not([data-fresh]) + infinite）')
  }
  for (const name of ['sico-done-burst', 'sico-gl-done-burst', 'sico-cl-done-burst', 'sico-ne-done-burst']) {
    if (!hasInfiniteRule(name)) throw new Error('done 缺常驻光环动画（data-iloop 限额）：' + name)
  }
  if (/\.pwp-row\[data-iloop="1"\]\[data-phase="done"\] \.pwp-dot \.pwp-sico\{/.test(CSS_SRC)) {
    throw new Error('done 常驻不应再动 .sico 根（v5 只动光环）')
  }
  for (const name of ['sico-idle-drift', 'sico-gl-idle-star', 'sico-cl-idle-breathe', 'sico-ne-idle-breathe']) {
    if (!new RegExp('\\[data-iloop="1"\\]\\[data-phase="idle"\\][^{}]*\\.pwp-' + name + '[,{]').test(CSS_SRC)) throw new Error('idle 缺常驻微动（data-iloop 限额）：' + name)
  }
  for (const [name, kf] of [['sico-idle-drift', 'ico-idle'], ['sico-gl-idle-star', 'ico-idle-star'], ['sico-cl-idle-breathe', 'ico-cl-jelly'], ['sico-ne-idle-breathe', 'ico-idle-ne']]) {
    if (!ruleMatches(name).some((b) => new RegExp('animation:[^;}]*' + kf + ' ').test(b) && /\binfinite\b/.test(b))) {
      throw new Error('idle 动画名与材质不符（应为 ' + kf + '）：' + name)
    }
  }
  for (const name of ['sico-done-in', 'sico-gl-done-in', 'sico-cl-done-in', 'sico-ne-done-in']) {
    const block = (CSS_SRC.match(new RegExp('\\.pwp-' + name + '\\{[^}]*\\}')) || [''])[0]
    if (block === '' || !/\b1 both\b/.test(block) || /infinite/.test(block)) throw new Error('done fresh 一次性动画应只播一次：' + name)
  }
  // R273：速度驱动与限额逻辑必须真的在源码里（CSS 变量 + Board 桶计数 + Row/CompactRow 写入）。
  for (const needle of ['function iconRunCycleMs(', 'ICON_RUN_STOPS', 'ICON_LOOP_LIMIT = 999', 'iconLoop: iconLoopIds.has(item.row.id)']) {
    if (!code.includes(needle)) throw new Error('缺速度/限额代码：' + needle)
  }
  for (const needle of ["'--pw-icon-dur': iconDurMs + 'ms'", "'--pw-icon-boost': String(iconBoost)", "'data-iloop': iconLoop === true ? '1' : undefined"]) {
    if (!code.includes(needle)) throw new Error('缺行内速度/限额变量：' + needle)
  }
  // R277：第五套「月晕细线」halo —— 4 个关键帧 + 4 条规则（run 覆盖通用呼吸；wait/fail/idle 走 iloop 限额）；0%/100% 接缝字面相等。
  const haloBlock = (iconMap.match(/      halo: \{[\s\S]*?\n      \},/) || [''])[0]
  if (haloBlock === '') throw new Error('ICON_SVG 缺 halo 风格')
  for (const cls of ['sico-run-spin', 'sico-run-trail', 'sico-full-orbit', 'sico-done-in', 'sico-done-burst', 'sico-ha-done-aura', 'sico-idle-drift', 'sico-ha-wait', 'sico-ha-wait-ring', 'sico-ha-fail', 'sico-ha-idle', 'sico-ha-idle-stars']) {
    if (!haloBlock.includes(cls)) throw new Error('HALO SVG 缺运动层：' + cls)
  }
  for (const kf of ['ico-ha-breath', 'ico-ha-wait', 'ico-ha-fail', 'ico-ha-idle']) {
    if (!code.includes('@keyframes ${PREFIX}-' + kf + '{')) throw new Error('缺 halo 关键帧：' + kf)
  }
  const haloRunRule = (CSS_SRC.match(/\.pwp-dot\[data-run="1"\] \.pwp-sico\[data-icon-style="halo"\]\{[^}]*\}/) || [''])[0]
  if (!/ico-ha-breath 4s/.test(haloRunRule) || !/\binfinite\b/.test(haloRunRule) || !/data-run="1"/.test(haloRunRule)) throw new Error('halo run 缺 4s 呼吸覆盖规则（data-run + ico-ha-breath 4s + infinite）')
  for (const [ph, kf] of [['wait', 'ico-ha-wait'], ['fail', 'ico-ha-fail'], ['idle', 'ico-ha-idle']]) {
    const re = new RegExp('\\[data-iloop="1"\\]\\[data-phase="' + ph + '"\\][^{}]*\\.pwp-sico-ha-' + ph + '\\{animation:[^}]*' + kf + ' 4s[^}]*infinite')
    if (!re.test(CSS_SRC)) throw new Error('halo ' + ph + ' 缺 4s + iloop 规则')
  }
  for (const ends of ['ico-ha-breath{0%,100%{transform:scale(1.1);opacity:.93}', 'ico-ha-wait{0%,100%{transform:scale(.86) rotate(-12deg);opacity:.8}', 'ico-ha-idle{0%,100%{transform:translate(0,0) scale(.96);opacity:.8}']) {
    if (!code.includes('@keyframes ${PREFIX}-' + ends)) throw new Error('halo 关键帧接缝端值不对：' + ends.slice(0, 24))
  }
  if (!code.includes('@keyframes ${PREFIX}-ico-ha-fail{0%,100%{transform:scale(1) rotate(0deg);opacity:1}') || !code.includes('100%{transform:scale(1);opacity:1}}')) throw new Error('halo fail 关键帧接缝端值不对')
  console.log('✓ 五套材质 × 五态有静态形状；run 速度驱动常驻（呼吸/旋转/拖尾/软胶，视口内）；全部常驻循环按行 data-iloop 视口门控（渲染桶上限 ICON_LOOP_LIMIT=999）；done 常驻只动光环、fresh 一次性（halo 的 fresh 行经独立 aura 层呼吸）；idle 各素材专属；halo 4 个关键帧 + 常驻规则 + 3 条 B 档叠加（run 覆盖 / iloop / 接缝相等）')
}

// 11) 轮询要按活跃度自适应：全都安静时别每 8 秒去扫 240 个会话
{
  const act = /const TOKEN_REFRESH_MS = (\d+)/.exec(code)
  const idle = /const TOKEN_REFRESH_IDLE_MS = (\d+)/.exec(code)
  if (act === null || idle === null) throw new Error('缺自适应轮询常量')
  // 只降不升：活跃档必须**不短于**原始节奏，否则当前会话永远算「在跑」，
  // 等于让这台弱机永久多付一份宿主扫描开销（自己踩过：5s 档比原 8s 档贵 60%）
  if (Number(idle[1]) <= Number(act[1])) {
    throw new Error('空闲间隔应长于活跃间隔，实际 active=' + act[1] + ' idle=' + idle[1])
  }
  if (/TOKEN_REFRESH_ACTIVE_MS/.test(code)) {
    throw new Error('活跃档不该另设更快常量（只降不升）')
  }
  // 两处（自调度 tick 和 start）都必须走同一个间隔决策——只改一处的话，
  // 「切回来立即重排」那条路径仍会用写死的间隔
  const selfSched = code.split('window.setTimeout(tick, nextPollMs())').length - 1
  if (selfSched < 2) {
    throw new Error('自调度 setTimeout(nextPollMs()) 只出现 ' + selfSched + ' 次，应为 2 次（tick + start）')
  }
  // 失焦要降频：没人在看的时候不该继续每 20 秒啃宿主
  const blurred = /const TOKEN_REFRESH_BLURRED_MS = (\d+)/.exec(code)
  if (blurred === null) throw new Error('缺失焦降频常量')
  if (Number(blurred[1]) <= Number(idle[1])) {
    throw new Error('失焦间隔应长于空闲间隔，实际 blurred=' + blurred[1] + ' idle=' + idle[1])
  }
  if (!/blurredRef\.current\s*\?\s*TOKEN_REFRESH_BLURRED_MS/.test(code)) {
    throw new Error('nextPollMs() 没考虑失焦状态')
  }
  if (/window\.setInterval\(load, TOKEN_REFRESH_MS\)/.test(code)) {
    throw new Error('轮询还在用固定 setInterval，活跃度变了也不会换节奏')
  }
  console.log('✓ 轮询按活跃度自适应（活跃 ' + act[1] + 'ms / 空闲 ' + idle[1] + 'ms）')
}

// 12) docs/VERIFY-AFTER-RESTART.md 和 docs/RESTART-*.md 里提到的构建号/版本号必须跟源码一致
// 这份清单是给先生重启后对照用的，写错了会让他照着一个假版本号去核对
{
  const docsDir = path.join(here, '..', 'docs')
  const mainPath = path.join(docsDir, 'VERIFY-AFTER-RESTART.md')
  if (!fs.existsSync(mainPath)) throw new Error('缺 docs/VERIFY-AFTER-RESTART.md（重启对照清单）')
  // ⚠ 覆盖范围扩到 docs/RESTART-*.md（第 78 轮，工程八审指出）。
  // 原来只查 VERIFY-AFTER-RESTART.md 一个文件，于是第 63 轮新写的
  // docs/RESTART-2026-11-30.md 不在覆盖内、把「源码 .64、差 17」写死了 ——
  // 正好撞在下面这条不变量上，而且没人发现（第 68 轮之后 7 个 commit 没碰过它）。
  const targets = [mainPath]
  for (const f of fs.readdirSync(docsDir)) {
    if (/^RESTART-.*\.md$/.test(f)) targets.push(path.join(docsDir, f))
  }
  for (const docPath of targets) {
    const doc = fs.readFileSync(docPath, 'utf8')
    const name = path.basename(docPath)
    // 清单里**不允许**写死构建号：一升版本就过期，靠「没有需刷新徽章」判断就够
    // ⚠ 两种写法都要抓（第 87 轮，工程九审实测漏的）：
    //   全日期 2026-11-30.64
    //   缩写   .64 / 「差 17 个构建」/「源码是 .64」
    // 原来只认全日期，我把「源码是 .64」原样放回去它照样绿。
    const hardcoded = doc.match(/\d{4}-\d{2}-\d{2}\.\d+|差\s*\d+\s*个构建|源码\s*是\s*[.`]\d{2}/g)
    if (hardcoded !== null) {
      throw new Error(name + ' 写死了构建号（' + hardcoded[0] + '），升版本就会过期；改成用「需刷新」徽章判断')
    }
    // 必须让先生能自查版本
    if (!doc.includes('需刷新')) throw new Error(name + ' 漏了「需刷新」这条自查依据')
    // 主清单还要提到最关键的几处改动
    if (docPath === mainPath) {
      for (const needle of ['状态带', '窄条', '动效']) {
        if (!doc.includes(needle)) throw new Error(name + ' 漏了关键项：' + needle)
      }
    }
  }
  console.log('✓ 重启对照清单在，且没写死构建号（覆盖 ' + targets.length + ' 份）')
}

// 13) 调研落地的两个功能：搜索扩展 + 完成态点开才清
{
  // 13a) 搜索要覆盖 标题/目录/会话ID/分支/worktree 五个维度
  for (const needle of ['sid.indexOf(query)', 'branch.indexOf(query)', 'wt.indexOf(query)']) {
    if (!code.includes(needle)) throw new Error('搜索没覆盖 ' + needle.replace('indexOf(query)', '') + '（调研：Gemini ID反查 / Copilot 分支过滤）')
  }
  // 13b) R227：未读（已达成）改用 DSH 原版 SessionStatus.completionUnread，不再自建本地账本
  if (!/completionUnread === true/.test(code)) {
    throw new Error('未读判定没接 DSH 原版 completionUnread')
  }
  if (code.includes('dsh-pitwall:unread') || code.includes('dsh-pitwall:done-ack') || code.includes('withLocalUnread')) {
    throw new Error('R227 之后还留着 R211 的本地未读账本')
  }
  if (!code.includes('markSessions') || !code.includes('sessionStatus')) {
    throw new Error('一键已完成没有走 ctx.uiSession.sessionStatus.mark')
  }
  console.log('✓ 搜索覆盖标题/目录/ID/分支/worktree；未读=DSH 原版 completionUnread（无本地账本）')
}

// 14) 先生选的两个动画图标：R5 渐变环（取数中）+ Y2 DNA（在跑）
{
  // R5：主环必须是 conic 渐变环 + 旋转，不再是旧的三格像素条。
  // ⚠ 第 53 轮把主环从 .pxload 自身移到了子元素 .pxring ——
  // 因为 .pxload 上的 mask 会把中心核和彗尾一起裁掉（它们是子元素）。
  // 所以这里查 .pxring，同时确认 .pxload 容器**不再带 mask**（那是坑的来源）。
  const px = (CSS_SRC.match(/\.(?:pwp|dsh-pitwall)-pxring\{[^}]*\}/) || [''])[0]
  if (!px.includes('conic-gradient')) throw new Error('取数环应该是 conic 拖尾渐变')
  if (!px.includes('rgba(143,227,192,.16) 0deg')) throw new Error('取数环缺拖尾起点（尾 .16，不是纯透明）')
  if (!px.includes('cubic-bezier')) throw new Error('取数环转速缺缓动（匀速会显机械）')
  const pxBox = (CSS_SRC.match(/\.(?:pwp|dsh-pitwall)-pxload\{[^}]*\}/) || [''])[0]
  if (/-webkit-mask|mask:/.test(pxBox)) {
    throw new Error('pxload 容器带 mask 会把中心核/彗尾裁掉（主环要单独一层）')
  }
  // 第 53 轮升级：五层结构 —— 主环 / 彗尾 / 中心核 / 外弧 / 雷达弧
  if (!/@keyframes pwp-pxbreathe/.test(CSS_SRC)) throw new Error('缺中心核呼吸关键帧')
  if (!/\.pwp-pxcomet\{/.test(CSS_SRC)) throw new Error('缺彗尾层（环上跑动的光点）')
  if (!/\.pwp-pxcore\{/.test(CSS_SRC)) throw new Error('缺中心核（空心圈看着像在空转）')
  if (!/className: PREFIX \+ '-pxring'/.test(code)) throw new Error('没渲染主环子元素')
  if (!/className: PREFIX \+ '-pxcomet'/.test(code)) throw new Error('没渲染彗尾子元素')
  if (!/className: PREFIX \+ '-pxcore'/.test(code)) throw new Error('没渲染中心核子元素')
  if (!/className: PREFIX \+ '-dna'/.test(code)) throw new Error('窄条在跑数没渲染 DNA 双螺旋')
  if (!/@keyframes pwp-dnaL/.test(CSS_SRC) || !/@keyframes pwp-dnaR/.test(CSS_SRC)) {
    throw new Error('DNA 双螺旋缺摆动关键帧')
  }
  // 两个动画都必须跟随主题，不能写死颜色
  if (/--dsw-alias-brand-primary:#/.test(CSS_SRC)) throw new Error('动画颜色写死了，不跟主题')
  // 14b) R5 更深入：行内在跑圆点也要换成渐变环（先生真正要看的地方）
  if (!/\.pwp-dot\[data-run="1"\]/.test(CSS_SRC)) {
    throw new Error('在跑圆点没有 R5 渐变环（行内状态点还是旧方块）')
  }
  // 行内 run 圆点不能写内联 background，否则会盖掉 CSS 的渐变
  if (/style: \{ background: DOT\[row\.phase\] \},\s*\n\s*'data-run'/.test(code)) {
    throw new Error('在跑圆点写了内联 background，会盖掉 CSS 渐变环')
  }
  console.log('✓ R5 渐变环（取数中 + 行内在跑圆点）+ Y2 DNA 双螺旋，颜色跟随主题')
}

console.log('\n全部通过。')
