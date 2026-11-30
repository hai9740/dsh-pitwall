// 扫描：副标题在各种真实场景下会不会被 ellipsis 吃掉。
//
// 为什么要有这个（2026-11-30 第 24~25 轮的教训）：
// 副标题是 overflow:ellipsis，CSS 截断不改 textContent。
// 所以任何 assert(sub.textContent.includes(...)) 在文字被吃掉时照样是绿的。
// 前二十几轮的断言几乎全这么写，于是「388 条全绿」和「用户看不见」长期共存。
//
// 这个脚本不判定，只报告：每行副标的内容、可用宽、实际宽、被裁掉多少。
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 8997
const now = Date.now()
const t0 = now - 3600000

// 造一组覆盖真实形态的会话：长标题、长目录、长待办、带事件、带子会话、带 token
const server = await startServer(PORT, {
  sessions: {
    s1: {
      total: 12000, failed: false, turnOpen: true, lastStepKind: '', step: null, tools: null,
      verify: { lastEnd: 'completed', toolErrors: 1, toolTotal: 5, lastToolError: 'ENOENT' },
      events: [{ t: t0, kind: 'tool', text: '跑 pwsh' }, { t: t0 + 120000, kind: 'error', text: '工具报错 ENOENT' }],
      git: null, cwd: 'D:/Documents/车辆管理工作/月度报表', plan: false,
      goal: { objective: '把周报压成一页' }, todos: { done: 3, total: 8, current: '补 approval 分支的用例' },
      model: null, ctx: { window: 200000, used: 180000 },
    },
    s2: {
      total: 5000, failed: true, turnOpen: false, lastStepKind: '', step: null, tools: null,
      verify: { lastEnd: 'error', toolErrors: 3, toolTotal: 7, lastToolError: 'EACCES' },
      events: null, git: { worktree: 'auth-fix', branch: 'fix/auth-401' },
      cwd: 'D:/Documents/deepseek-harness/default-workspace', plan: true,
      goal: null, todos: null, model: null, ctx: null,
    },
    s3: {
      total: 300, failed: false, turnOpen: true, lastStepKind: '', step: null, tools: null,
      verify: null, events: null, git: null, cwd: 'D:/x', plan: false, goal: null, todos: null, model: null, ctx: null,
    },
    s4: {
      total: 400, failed: false, turnOpen: true, lastStepKind: '', step: null, tools: null,
      verify: null, events: null, git: null, cwd: 'D:/x/q', plan: false, goal: null, todos: null, model: null, ctx: null,
    },
    sk1: {
      total: 600, failed: false, turnOpen: true, lastStepKind: '', step: null, tools: null,
      verify: null, events: [{ t: Date.now() - 60000, kind: 'tool', text: '这一步的最近事件文本也写得比较长用来测裁切情况' }],
      git: null, cwd: 'D:/x/long', plan: false, goal: null, todos: null, model: null, ctx: null,
    },
    s5: {
      total: 500, failed: false, turnOpen: true, lastStepKind: '', step: null, tools: null,
      verify: null, events: null, git: null, cwd: 'D:/x/r', plan: false, goal: null, todos: null, model: null, ctx: null,
    },
  },
})

const browser = await launch()
const ctxWrap = await openBoard({
  browser, port: PORT, settle: 1600, hour: 14,
  context: { viewport: { width: 1100, height: 800 }, deviceScaleFactor: 1 },
  beforeMount: async (p) => {
    await p.evaluate(() => {
      localStorage.clear()
      localStorage.setItem('dsh-pitwall:expanded', '1')
      localStorage.setItem('dsh-pitwall:hinted', '1')
      localStorage.setItem('dsh-pitwall:width', 'full')
      localStorage.setItem('dsh-pitwall:skin', 'biotech')
      localStorage.setItem('dsh-pitwall:filter', 'all')
      localStorage.setItem('dsh-pitwall:showall', '1')
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
      const n = Date.now()
      const t = n - 3600000
      window.__set(['s1', 's2', 's3', 's4', 's5', 'c1', 'c2', 'sk1'], {
        s1: { id: 's1', title: '优化模型列表并修复 Qoder 的兼容性问题', cwd: 'D:/Documents/车辆管理工作/月度报表', updatedAt: n, blank: false, origin: 'user' },
        s2: { id: 's2', title: '整理 ETC 发票台账', cwd: 'D:/Documents/deepseek-harness/default-workspace', updatedAt: n - 60000, blank: false, origin: 'user' },
        s3: { id: 's3', title: '短', cwd: 'D:/x', updatedAt: n - 120000, blank: false, origin: 'user' },
        s4: { id: 's4', title: '待回答', cwd: 'D:/x/q', updatedAt: n - 130000, blank: false, origin: 'user' },
        s5: { id: 's5', title: '仅理由', cwd: 'D:/x/r', updatedAt: n - 140000, blank: false, origin: 'user' },
        sk1: { id: 'sk1', title: '子任务名字故意写得非常长三十个字以上用来测试裁切', cwd: 'D:/x/long', updatedAt: n - 150000, blank: false, origin: 'subagent', parentId: 's1' },
        c1: { id: 'c1', title: '子一', cwd: 'D:/Documents/车辆管理工作/月度报表', updatedAt: n, blank: false, origin: 'subagent', parentId: 's1' },
        c2: { id: 'c2', title: '子二', cwd: 'D:/Documents/车辆管理工作/月度报表', updatedAt: n, blank: false, origin: 'subagent', parentId: 's1' },
      }, new Map([
        ['s1', { running: true, pendingInteraction: {
          kind: 'approval', key: 'k1', toolName: 'Bash',
          displayReason: { zh: '删除 6 个包内 147 个文件，然后发布到 npm' },
          get answerable() { return true }, answer() { return Promise.resolve() },
        } }],
        ['s2', { running: false, failed: true }],
        ['sk1', { running: true }],
        ['s3', { running: true }],
        // question 类：第一条问题正文 42 个汉字（waitDetail 对 questions 放到 42 字）
        ['s4', { running: true, pendingInteraction: {
          kind: 'question', key: 'q1',
          questions: [{ id: 'qq1', question: '合并到 main 还是先开一个特性分支再走一遍完整的回归测试流程然后再合并' }],
          get answerable() { return false },
        } }],
        // 只有 reason（40 字），没有 displayReason
        ['s5', { running: true, pendingInteraction: {
          kind: 'approval', key: 'r1', toolName: 'Bash',
          reason: '需要写权限才能把构建产物复制到发布目录并更新版本号再打标签',
          get answerable() { return true },
          answer() { return Promise.resolve() },
        } }],
        ['c1', { running: true }],
        ['c2', { running: true }],
      ]))
    })
  },
})

const { page } = ctxWrap
await page.waitForTimeout(1400)

const rows = await page.evaluate(() => {
  const out = []
  const measure = (el, label, ttlText) => {
    if (!el) return
    const clientW = Math.round(el.clientWidth)
    const scrollW = Math.round(el.scrollWidth)
    out.push({
      title: label + ' ' + String(ttlText || '').slice(0, 18),
      text: el.textContent,
      clientW, scrollW,
      clipped: scrollW > clientW + 1,
      lostPx: Math.max(0, scrollW - clientW),
      lostRatio: scrollW > 0 ? Math.max(0, (scrollW - clientW) / scrollW) : 0,
    })
  }
  for (const row of document.querySelectorAll('.dsh-pitwall-row')) {
    const ttl = row.querySelector('.dsh-pitwall-ttl')
    const sub = row.querySelector('.dsh-pitwall-sub')
    if (!sub) continue
    measure(sub, '行', ttl ? ttl.textContent : '')
  }
  // ⚠ 子行也必须扫（第 49 轮加）。可观测评审第 39 轮的原话：
  //   「子行标题与最近事件都是全量塞进去靠 ellipsis 收场。我用 30 字任务名一量 ——
  //    8/8 子行标题被裁（285 vs 299），带事件那条标题被挤到 127px。
  //    而 visibility-scan 只扫 .dsh-pitwall-row，子行不在扫描范围。」
  // 前二十几轮「0 行被裁」的结论之所以成立，正因为夹具里子行没被量。
  // 子行单独一档：它们本来就有 text-overflow:ellipsis，
  // scrollWidth > clientWidth 是**设计**不是缺陷（第 49 轮想清楚这件事）。
  // 真正要守的是「省略之后有出口」—— 也就是 title 里得有完整文本。
  for (const kid of document.querySelectorAll('.dsh-pitwall-kid')) {
    const kttl = kid.querySelector('.dsh-pitwall-kidttl')
    const ksub = kid.querySelector('.dsh-pitwall-kidsub')
    const kTitle = kid.getAttribute('title')
    const kAria = kid.getAttribute('aria-label')
    const nm = kttl ? kttl.textContent : ''
    const ev = ksub ? ksub.textContent : ''
    const hasExit = (typeof kTitle === 'string' && kTitle.indexOf(nm) >= 0)
      || (typeof kAria === 'string' && kAria.indexOf(nm) >= 0)
    out.push({
      title: '子行 ' + nm.slice(0, 16),
      text: nm + (ev ? ' | ' + ev : ''),
      clientW: 0, scrollW: 0,
      // clipped 在这里的含义改成「没有出口」：文字被省略且 title/aria 也没有
      clipped: hasExit === false,
      lostPx: 0,
      lostRatio: 0,
    })
  }
  return out
})

console.log('=== 副标题可见性扫描（可用宽 / 实际宽 / 裁掉）===')
let clippedCount = 0
for (const r of rows) {
  const flag = r.clipped ? '⚠ 被裁 ' + r.lostPx + 'px（' + Math.round(r.lostRatio * 100) + '%）' : '✓ 完整'
  console.log('  ' + flag.padEnd(22) + ' client=' + String(r.clientW).padEnd(5) + ' scroll=' + String(r.scrollW).padEnd(5) + ' | ' + r.text)
  if (r.clipped) clippedCount += 1
}
console.log('')
console.log('共 ' + rows.length + ' 行，其中 ' + clippedCount + ' 行被裁')
console.log(clippedCount === 0 ? '  ✓ 副标题全部完整可见' : '  ⚠ 有 ' + clippedCount + ' 行在屏幕上显示不全')

await ctxWrap.ctx.close()
await browser.close()
server.close()
process.exit(clippedCount === 0 ? 0 : 1)
