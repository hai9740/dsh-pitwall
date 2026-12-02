// 会话行上的提供商图标（第 143 轮）
//
// 先生的原话：「学习模型列表插件中获取的提供商图标，将对话的提供商图标
// 以合适的尺寸显示到对话上合适位置。」
//
// 数据从哪来（不新开请求）：`/state` 的 entry.model = { provider, model }，
// readStatePayload 早就存进 stateMap 了，Row 里 `row.state.model` 直接可用。
//
// 判据为什么必须先看 model 前缀：
//   活宿主 411 个会话里 303 个 provider 是网关 `magpie`，真来源写在 model 前缀里
//   （magpie || opencode-go/deepseek-v4.1-flash）。只看 provider 会让 303 行
//   全显示成同一个 Magpie 图标 —— 那等于没做。
//
// 这个夹具盯的五件事：
//   ① 图标真的解码出来了（naturalWidth > 0）—— data URL 少写 xmlns 时
//      <img> 仍是 12x12 的破图框，只看尺寸断言照样绿。
//   ② 位置在 -dot 与 -txt 之间，且**不在** -ttl / -sub 内部
//      （塞进去会污染 9 个测试读的 textContent）。
//   ③ 尺寸 12px，且代价可量化（行内没有免费空隙，每 1px 都从标题里扣）。
//   ④ 认不出的来源不编假 logo（两字母缩写），连 provider 都没有就什么都不画。
//   ⑤ 视觉能看到、读屏也听得到（aria-label 带来源名）。
import { startServer, launch, openBoard } from './harness.mjs'

const mk = (o) => Object.assign({
  total: 400, failed: false, turnOpen: false, lastStepKind: '', step: null, tools: null,
  verify: null, events: null, git: null, cwd: 'D:/x', plan: false, goal: null,
  todos: null, model: null, ctx: null,
}, o || {})

let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? ' — ' + detail : ''))
}

// 行根元素上没有 data-id（只有 data-cur / data-phase / data-fail …），
// 所以只能靠标题文字反查是哪一行。
async function shoot(port, rows) {
  const sessions = {}
  for (const r of rows) {
    sessions[r.id] = mk({ title: r.title, model: r.model === undefined ? null : r.model })
  }
  const server = await startServer(port, { sessions })
  const browser = await launch()
  const { ctx, page } = await openBoard({
    browser, port, settle: 2400, hour: 14,
    context: { viewport: { width: 820, height: 900 }, deviceScaleFactor: 1 },
    beforeMount: async (p) => {
      await p.evaluate((arg) => {
        localStorage.clear()
        for (const [k, v] of Object.entries({
          expanded: '1', hinted: '1', width: 'full', skin: 'none', filter: 'all', showall: '1',
        })) localStorage.setItem('dsh-pitwall:' + k, v)
        localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
        const now = Date.now()
        const byId = {}
        const ids = []
        for (const s of arg.rows) {
          ids.push(s.id)
          // ⚠ 标题必须走 __set（DSH useSessions 桩），model 必须走 startServer 的 payload
          //（→ stateMap）。两个都缺一个，行要么不画、要么没有图标。
          byId[s.id] = { id: s.id, title: s.title, cwd: 'D:/x', updatedAt: now - 60000, blank: false, origin: 'user' }
        }
        window.__set(ids, byId, new Map())
      }, { rows })
    },
  })
  await page.waitForTimeout(1200)
  const r = await page.evaluate(() => {
    const rows = Array.from(document.querySelectorAll('.dsh-pitwall-row'))
    return rows.map((el) => {
      const q = (c) => el.querySelector('[class*="' + c + '"]')
      const dot = q('-dot')
      const txt = q('-txt')
      const ttl = q('-ttl')
      const img = q('-pico')
      const mono = q('-pmono')
      const box = (n) => {
        if (n === null) return null
        const b = n.getBoundingClientRect()
        return { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height), r: Math.round(b.right) }
      }
      const icon = img !== null ? img : mono
      return {
        ttlText: ttl === null ? null : ttl.textContent,
        aria: el.getAttribute('aria-label'),
        ttlW: ttl === null ? null : ttl.clientWidth,
        hasImg: img !== null,
        hasMono: mono !== null,
        srcHead: img === null ? null : String(img.getAttribute('src')).slice(0, 24),
        naturalW: img === null ? null : img.naturalWidth,
        complete: img === null ? null : img.complete,
        title: icon === null ? null : icon.getAttribute('title'),
        // 图标是不是被塞进了标题/副标题里（会污染 textContent）
        inTtl: img !== null && ttl !== null && ttl.contains(img),
        inTxt: icon !== null && txt !== null && txt.contains(icon),
        box: box(icon),
        dotBox: box(dot),
        txtBox: box(txt),
      }
    })
  })
  await ctx.close()
  await browser.close()
  server.close()
  // 标题 → 行记录
  const by = {}
  for (const x of r) by[x.ttlText] = x
  return { rows: r, by }
}

// 真实组合，全部取自活宿主 411 会话的实测分布
const T1 = '优化模型列表并修复 Qoder'   // 网关 + opencode-go 前缀（124 行，最常见）
const T2 = '整理 ETC 发票台账'          // provider 本身是品牌，没有前缀（29 行）
const T3 = '统计车辆公里数'             // provider 是缩写 od（18 行）
const T4 = '月度安全生产分析会'          // 网关 + trae 前缀（40 行）
const T5 = '护网日报统计台账'            // 网关 + bailian 前缀（50 行）
const T6 = 'MiniMax 试一下'             // 认不出来的品牌 → 两字母缩写（2 行）
const T7 = '空壳会话'                   // 连 model 都没有（10 行）→ 什么都不画
const ROWS = [
  { id: 'p1', title: T1, model: { provider: 'magpie', model: 'opencode-go/deepseek-v4.1-flash' } },
  { id: 'p2', title: T2, model: { provider: 'workbuddy', model: 'step-5-preview' } },
  { id: 'p3', title: T3, model: { provider: 'od', model: 'deepseek-v4.1-flash' } },
  { id: 'p4', title: T4, model: { provider: 'magpie', model: 'trae-cn/deepseek-v4.1-flash-max' } },
  { id: 'p5', title: T5, model: { provider: 'magpie', model: 'bailian-token-plan/deepseek-v4.1-flash-1017' } },
  { id: 'p6', title: T6, model: { provider: 'minimax-cn', model: 'MiniMax M3.1-Flash-Preview' } },
  { id: 'p7', title: T7, model: null },
]

const A = await shoot(8960, ROWS)
const by = A.by
console.log('=== ① 七种真实来源各画成什么 ===')
for (const r of A.rows) {
  console.log('  ' + String(r.ttlText).slice(0, 22) + '  img=' + (r.hasImg ? r.srcHead + '…(nat ' + r.naturalW + ')' : '—')
    + ' mono=' + (r.hasMono ? '有' : '—') + ' title=' + JSON.stringify(r.title))
}

const need = [T1, T2, T3, T4, T5]
check('**五个有品牌的来源都画出了图标**',
  need.every((t) => by[t] !== undefined && by[t].hasImg === true),
  need.map((t) => (by[t] === undefined ? 'noRow' : by[t].hasImg)).join(' '))

// 这条是本轮最该有的一条：data URL 里少写 xmlns / base64 写坏，
// <img> 依然是 12x12 的破图框，只断言「有 img、尺寸对」会全绿。
check('**图标真的解码出来了（naturalWidth > 0，不是破图框）**',
  need.every((t) => by[t] !== undefined && by[t].complete === true && by[t].naturalW > 0),
  need.map((t) => (by[t] === undefined ? 'noRow' : by[t].naturalW)).join(' '))

check('**网关后面认前缀**（p1 是 OpenCode 不是 Magpie）',
  by[T1] !== undefined && by[T1].hasImg === true && by[T1].title === 'OpenCode',
  by[T1] === undefined ? 'noRow' : String(by[T1].title))
check('**没有前缀时认 provider 本身**（workbuddy / od）',
  by[T2] !== undefined && by[T2].title === 'WorkBuddy'
  && by[T3] !== undefined && by[T3].title === 'Open Design',
  (by[T2] === undefined ? '?' : by[T2].title) + ' / ' + (by[T3] === undefined ? '?' : by[T3].title))
check('**网关后面是 trae / bailian 时也认得出**',
  by[T4] !== undefined && by[T4].title === 'Trae'
  && by[T5] !== undefined && by[T5].title === '百炼',
  (by[T4] === undefined ? '?' : by[T4].title) + ' / ' + (by[T5] === undefined ? '?' : by[T5].title))

console.log('')
console.log('=== ② 认不出来的不编假 logo ===')
check('**minimax-cn → 两字母缩写 MM，没有 img**',
  by[T6] !== undefined && by[T6].hasImg === false && by[T6].hasMono === true,
  by[T6] === undefined ? 'noRow' : 'img=' + by[T6].hasImg + ' mono=' + by[T6].hasMono)
check('**连 model 都没有 → 什么都不画**（不是画个问号）',
  by[T7] !== undefined && by[T7].hasImg === false && by[T7].hasMono === false,
  by[T7] === undefined ? 'noRow' : 'img=' + by[T7].hasImg + ' mono=' + by[T7].hasMono)

console.log('')
console.log('=== ③ 位置与尺寸 ===')
check('**12px**（图标尺寸，不是随手 1em）',
  by[T1] !== undefined && by[T1].box !== null && by[T1].box.w === 12 && by[T1].box.h === 12,
  by[T1] === undefined || by[T1].box === null ? 'noRow' : by[T1].box.w + 'x' + by[T1].box.h)
check('**在圆点右边、标题左边**（不是浮在别处）',
  by[T1] !== undefined && by[T1].box !== null && by[T1].dotBox !== null && by[T1].txtBox !== null
  && by[T1].box.x >= by[T1].dotBox.r && by[T1].box.r <= by[T1].txtBox.x + 1,
  by[T1] === undefined || by[T1].box === null ? 'noRow'
    : 'dot.r=' + by[T1].dotBox.r + ' icon=[' + by[T1].box.x + ',' + by[T1].box.r + '] txt.x=' + by[T1].txtBox.x)
check('**不在标题里、不在副标题里**（塞进去会污染 9 个测试读的 textContent）',
  A.rows.every((r) => r.inTtl === false && r.inTxt === false),
  A.rows.filter((r) => r.inTtl || r.inTxt).map((r) => r.ttlText).join(',') || '全部干净')
check('**标题文字没被污染**（ttl.textContent 就是原标题）',
  by[T1] !== undefined && by[T1].ttlText === T1,
  by[T1] === undefined ? 'noRow' : JSON.stringify(by[T1].ttlText))

console.log('')
console.log('=== ④ 视觉能看到、读屏也听得到 ===')
check('**aria-label 带来源名**（视觉看到图标、读屏听不到＝同一行两张脸）',
  by[T1] !== undefined && typeof by[T1].aria === 'string' && by[T1].aria.indexOf('OpenCode') >= 0,
  by[T1] === undefined ? 'noRow' : String(by[T1].aria))
check('**悬停 title 就是来源名**',
  by[T1] !== undefined && by[T1].title === 'OpenCode',
  by[T1] === undefined ? 'noRow' : String(by[T1].title))

// ⑤ 代价：同一批长标题，一次给 model（有图标）、一次不给（无图标），比 ttl 宽度。
//    为什么要量：行内 padding-left 16px 全被 5px 圆点 + 8px gap 吃掉，
//    没有任何免费空隙 —— 加图标必然从标题里扣，不量就不知道扣了多少。
const LONG = [
  'Researching Open Design quota APIs and plugin',
  'Side: 2026年10月曲靖供电局驾驶员资质审查及安全学习情况排',
  'QuotaHUD 主进程 main.js 结构分析报告',
  'https://api-docs.deepseek.com/zh-cn/guid',
  '分析文件 C:\\Users\\Administrator\\proj',
  '更新 Gitee 仓库 workbuddy-Briedge',
]
const WITH = LONG.map((t, i) => ({ id: 'w' + i, title: t, model: { provider: 'magpie', model: 'opencode-go/deepseek-v4.1-flash' } }))
const WITHOUT = LONG.map((t, i) => ({ id: 'w' + i, title: t, model: null }))
const B = await shoot(8961, WITH)
const C = await shoot(8962, WITHOUT)
console.log('')
console.log('=== ⑤ 代价：同一批标题，有图标 vs 无图标 ===')
const sum = (o) => o.rows.reduce((a, r) => a + (r.ttlW === null ? 0 : r.ttlW), 0)
const bw = sum(B)
const cw = sum(C)
console.log('  有图标 ttl 宽合计 ' + bw + ' / 无图标 ' + cw + ' / 差 ' + (cw - bw) + 'px（' + B.rows.length + ' 行）')
check('**每行代价 ≤ 12px**（12px 图标 + 两侧 gap，靠负边距收回）',
  B.rows.length === C.rows.length && B.rows.length > 0 && (cw - bw) >= 0 && (cw - bw) / B.rows.length <= 12,
  '每行 ' + ((cw - bw) / Math.max(1, B.rows.length)).toFixed(1) + 'px')

console.log('')
console.log(failed === 0
  ? '提供商图标：来源、尺寸、位置、读屏、代价五处一致 ✅'
  : '有 ' + failed + ' 项失败 ❌')
process.exit(failed === 0 ? 0 : 1)
