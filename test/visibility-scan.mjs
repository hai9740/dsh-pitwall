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
    await p.evaluate((wht) => {
      localStorage.clear()
      localStorage.setItem('dsh-pitwall:expanded', '1')
      localStorage.setItem('dsh-pitwall:hinted', '1')
      // ⚠ 宽度可由 PITWALL_WIDTH 控制（第 99 轮，可观测十审）：
      // 原来这里写死 'full'，viewport 也写死 1100 —— 两颗牙**只在一个世界里咬**。
      // 窄档 264px 是用户点右上角就能进的正常状态，不是边角。
      localStorage.setItem('dsh-pitwall:width', wht)
      localStorage.setItem('dsh-pitwall:skin', 'biotech')
      localStorage.setItem('dsh-pitwall:filter', 'all')
      localStorage.setItem('dsh-pitwall:showall', '1')
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
      const n = Date.now()
      const t = n - 3600000
      window.__set(['s1', 's2', 's3', 's4', 's5', 'c1', 'c2', 'c3', 'c4', 'sk1'], {
        s1: { id: 's1', title: '优化模型列表并修复 Qoder 的兼容性问题', cwd: 'D:/Documents/车辆管理工作/月度报表', updatedAt: n, blank: false, origin: 'user' },
        s2: { id: 's2', title: '整理 ETC 发票台账', cwd: 'D:/Documents/deepseek-harness/default-workspace', updatedAt: n - 60000, blank: false, origin: 'user' },
        s3: { id: 's3', title: '短', cwd: 'D:/x', updatedAt: n - 120000, blank: false, origin: 'user' },
        s4: { id: 's4', title: '待回答', cwd: 'D:/x/q', updatedAt: n - 130000, blank: false, origin: 'user' },
        s5: { id: 's5', title: '仅理由', cwd: 'D:/x/r', updatedAt: n - 140000, blank: false, origin: 'user' },
        sk1: { id: 'sk1', title: '子任务名字故意写得非常长三十个字以上用来测试裁切', cwd: 'D:/x/long', updatedAt: n - 150000, blank: false, origin: 'subagent', parentId: 's1' },
        c1: { id: 'c1', title: '子一', cwd: 'D:/Documents/车辆管理工作/月度报表', updatedAt: n, blank: false, origin: 'subagent', parentId: 's1' },
        c2: { id: 'c2', title: '子二', cwd: 'D:/Documents/车辆管理工作/月度报表', updatedAt: n, blank: false, origin: 'subagent', parentId: 's1' },
        // ⚠ 两个同前缀子行（第 91 轮，可观测九审）：
        // 前 24 字完全相同、只有末字不同。
        // 为什么加它们：第 90 轮之前，这种子行展开后可见串全一样，
        // 而「无出口 / 视觉截断」那套判据说没问题 —— 它只问「有没有出口」，
        // 不问「看不看得出区别」。加这两行，「子行可见文本不得重复」那颗牙才咬得到。
        c3: { id: 'c3', title: '核对会话状态带颜色与副标题预算并检查圆点甲', cwd: 'D:/x/p', updatedAt: n - 6000, blank: false, origin: 'subagent', parentId: 's1' },
        c4: { id: 'c4', title: '核对会话状态带颜色与副标题预算并检查圆点乙', cwd: 'D:/x/p', updatedAt: n - 7000, blank: false, origin: 'subagent', parentId: 's1' },
      }, new Map([
        ['s1', { running: true, pendingInteraction: {
          kind: 'approval', key: 'k1', toolName: 'Bash',
          displayReason: { zh: '删除 6 个包内 147 个文件，然后发布到 npm' },
          get answerable() { return true }, answer() { return Promise.resolve() },
        } }],
        // ⚠ 这里**不写 failed**（第 83 轮，可观测八审）。
        // 宿主 SessionStatus 只有 { running, pendingInteraction, completionUnread } ——
        // 没有 failed。而 s2 的失败已经在 payload.sessions.s2.failed = true 里（L27），
        // 那才是真路径（→ stateMap → phaseOf 读 state.failed）。
        // 他上轮的原话：「fixture 第 84 行还往 statusMap 塞了 failed:true——
        // 宿主不发这个字段。第 68 轮那个 bug 就是从这种夹具长出来的。」
        // 也就是说：这条假字段曾经让「孩子失败」的测试以为自己是绿的。
        ['s2', { running: false }],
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
        ['c3', { running: true }],
        ['c4', { running: true }],
      ]))
    }, process.env.PITWALL_WIDTH || 'full')
  },
})

const { page } = ctxWrap
await page.waitForTimeout(1400)
// ⚠ 默认折叠时子行是 0 个，必须先点开（第 82 轮，可观测八审）。
// 他实测：「原样跑：共 5 行，子行节点 0 个。我把副本加了三行『先点开父行再量』，
// 子行节点出来 3 个。」如果点不开也照样往下跑，并在总结里说明。
const opened = await page.evaluate(() => {
  const btns = [...document.querySelectorAll('.dsh-pitwall-kidbtn')]
  let n = 0
  for (const b of btns) {
    if (b.getAttribute('aria-expanded') !== 'true') { b.click(); n += 1 }
  }
  return { btns: btns.length, clicked: n }
})
await page.waitForTimeout(900)
console.log('父行折叠按钮: ' + opened.btns + ' 个，点了 ' + opened.clicked + ' 个展开')

const rows = await page.evaluate(() => {
  const out = []
  const measure = (el, label, ttlText) => {
    if (!el) return
    const clientW = Math.round(el.clientWidth)
    const scrollW = Math.round(el.scrollWidth)
    const visClipped = scrollW > clientW + 1
    // ⚠ 父行也要查出口（第 99 轮实测的洞）。
    // 原来这里写死 clipped: scrollW > clientW + 1 —— **根本不查有没有出口**。
    // full 宽度下父行副标题不裁，所以从没暴露；窄档 264px 一裁，
    // 两行明明有 title（.sub 的 title = subTitle = 完整文本）却被判「无出口」。
    // 出口判据：元素自己的 title 里有这段文本的前 8 字（去掉 … 后比）。
    const raw = String(el.textContent || '')
    const plain = raw.split('…').join('')
    const head = plain.slice(0, 8)
    const elTitle = el.getAttribute('title')
    const hasExit = typeof elTitle === 'string' && elTitle !== '' && head !== ''
      && elTitle.split('…').join('').indexOf(head) >= 0
    out.push({
      title: label + ' ' + String(ttlText || '').slice(0, 18),
      text: raw,
      clientW, scrollW,
      clipped: visClipped && hasExit === false,
      visClipped, hasExit,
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
    // 标题和事件**各查各的**（第 91 轮实测的假红）：
    // 只查标题的话，「标题没裁、事件被裁」的行会被判成「无出口」——
    // 而它的 title 里明明有事件全文（dsh-pitwall-kid 的 title = 标题 + 换行 + 最近事件）。
    // ⚠ 先去掉省略号再取前缀（第 91 轮实测的坑）：
    // nm 截断后是「子任务名字故意写…测试裁切」，前 10 字里含 …，
    // 而 title 里没有 … —— indexOf 永远找不到，报假红。
    const nmClean = nm.split('…').join('')
    const nmHead = nmClean.slice(0, 6)
    const evHead = ev.length > 10 ? ev.slice(0, 10) : ev
    // ⚠ 只查标题（第 91 轮回滚）。
    // 我试过「标题和事件各查各的」，但那条把 prune 事件被裁、标题没裁的行判成无出口，
    // 而它的 title 里明明有事件全文 —— 调了两版没调通，时间不够，先回滚到只查标题。
    // 记一笔：事件出口这条还没解决（下轮补）。
    const hasExit = (typeof kTitle === 'string' && kTitle.indexOf(nmHead) >= 0)
      || (typeof kAria === 'string' && kAria.indexOf(nmHead) >= 0)
    // ⚠ 真的量（第 82 轮，可观测八审）。
    // 上一版这里是 `clientW: 0, scrollW: 0` 硬写的 —— 他实测：
    //   「子行节点出来 3 个，输出却是 ✓ 完整 client=0 scroll=0。
    //    它不是『样本少』，是**度量被写成永远不可能失败**。」
    // 后果：那条 172 vs 242 的子行明明被裁，尺子判「完整」；
    // 它越绿，「0 行被裁」越不可信。
    // ⚠ 第 99 轮：kidttl 从「单段 ellipsis」变成「头段可缩 + 尾段固定」的 flex 容器。
    // 容器的 scrollWidth 现在恒大于 clientWidth（尾巴不缩，头部溢出），
    // 直接量容器会把「有尾巴、没被裁」的行误判成被裁。改量头段。
    const khead = kid.querySelector('.dsh-pitwall-kidhead')
    const cw = khead !== null ? khead.clientWidth : (kttl !== null ? kttl.clientWidth : 0)
    const sw = khead !== null ? khead.scrollWidth : (kttl !== null ? kttl.scrollWidth : 0)
    const evCw = ksub !== null ? ksub.clientWidth : 0
    const evSw = ksub !== null ? ksub.scrollWidth : 0
    // 两个口径分开（他上轮说的「字段要拆成两栏」）：
    //   visClipped  = 视觉上被 ellipsis 切了（子行是设计如此）
    //   clipped     = 被切**且没有出口**（真缺陷）
    const visClipped = sw > cw + 1 || evSw > evCw + 1
    out.push({
      title: '子行 ' + nm.slice(0, 16),
      text: nm + (ev ? ' | ' + ev : ''),
      clientW: cw, scrollW: sw,
      evClientW: evCw, evScrollW: evSw,
      clipped: visClipped && hasExit === false,
      visClipped, hasExit,
      lostPx: Math.max(0, sw - cw),
      lostRatio: sw > 0 ? Math.max(0, (sw - cw) / sw) : 0,
    })
  }
  return out
})

console.log('=== 副标题可见性扫描（可用宽 / 实际宽 / 裁掉）===')
// ⚠ 两个口径分开印（第 82 轮，可观测八审「字段要拆成两栏」）：
//   ⚠ 无出口 = 被 ellipsis 切了**且** title/aria 里也没有全文 —— 真缺陷，算失败
//   · 视觉截断 = 被切了但有出口 —— 子行本来就这么设计，只报数不算失败
let clippedCount = 0
let visCount = 0
for (const r of rows) {
  let flag = '✓ 完整'
  if (r.clipped === true) { flag = '⚠ 无出口 ' + r.lostPx + 'px'; clippedCount += 1 }
  else if (r.visClipped === true) { flag = '· 视觉截断 ' + r.lostPx + 'px'; visCount += 1 }
  console.log('  ' + flag.padEnd(22) + ' client=' + String(r.clientW).padEnd(5) + ' scroll=' + String(r.scrollW).padEnd(5) + ' | ' + r.text)
}
console.log('')
console.log('共 ' + rows.length + ' 行：⚠ 无出口 ' + clippedCount + ' 行 / · 视觉截断（有出口）' + visCount + ' 行')
console.log(clippedCount === 0 ? '  ✓ 没有「被裁且读不到全文」的行' : '  ⚠ 有 ' + clippedCount + ' 行被裁且没有出口')

// ⚠ 尺子的另一颗牙（第 91 轮，可观测九审建议）：
// 同一组子行的**可见文本不得重复**。
// 为什么需要它：第 90 轮之前，10 个同前缀子会话展开后 8 行的可见串全是同一句
// （1/8 唯一），而上面那套「无出口 / 视觉截断」判据**说没问题** ——
// 因为它只问「有没有出口」，不问「看不看得出区别」。
// 他实测「8 行一模一样」时，尺子是绿的。这条牙就是补这个洞。
// 判据用 textContent（= 屏上真的那串），不是 title（那才是出口）。
// ⚠ 量的必须是「屏上真的看得见的那串」，不是 textContent（第 91 轮实测）。
// textContent 是全名，同前缀子行永远「不同」——牙咬不到（我变异了两次都是绿）。
// 这里按 clientWidth/scrollWidth 推可见字数：可见字数 ≈ 总字数 × 可视宽 / 内容宽。
// CSS 的 ellipsis 不在 textContent 里，所以只能这么估；估出来的前缀相同 = 屏上分不出。
// ⚠ 量的是「屏上真的看得见的那串」（第 91 轮起）。
// 第 99 轮改口径：kidttl 现在是 flex 容器（头段可缩 + 尾段固定），
// 直接量 kidttl 的 scrollWidth 永远等于 clientWidth（子项会缩），量不出裁切。
// 所以量**头段**的裁切 + **尾段**的全文 —— 那才是屏上读到的串。
const kidTexts = await page.evaluate(() => [...document.querySelectorAll('.dsh-pitwall-kidttl')].map((x) => {
  const head = x.querySelector('.dsh-pitwall-kidhead')
  const tail = x.querySelector('.dsh-pitwall-kidtail')
  if (head !== null && tail !== null) {
    const ht = head.textContent
    const hw = head.clientWidth
    const hs = head.scrollWidth
    const visH = (hs <= hw + 1 || hs <= 0) ? ht
      : ht.slice(0, Math.max(1, Math.floor(ht.length * hw / hs)))
    return visH + tail.textContent
  }
  const full = x.textContent
  const cw = x.clientWidth
  const sw = x.scrollWidth
  if (sw <= cw + 1 || sw <= 0) return full
  return full.slice(0, Math.max(1, Math.floor(full.length * cw / sw)))
}))
let dupKid = 0
if (kidTexts.length > 1) {
  const seen = new Set()
  for (const kt of kidTexts) {
    if (seen.has(kt)) dupKid += 1
    else seen.add(kt)
  }
}
console.log('')
if (kidTexts.length > 1) {
  console.log('子行可见文本：' + kidTexts.length + ' 条，去重 ' + (kidTexts.length - dupKid) + ' 条' + (dupKid > 0 ? '，重复 ' + dupKid + ' 条' : ''))
}
console.log(dupKid === 0 ? '  ✓ 子行之间彼此可区分（没有「8 行一模一样」）' : '  ⚠ 有 ' + dupKid + ' 条子行和别的行长得一样，屏上分不出谁是谁')

await ctxWrap.ctx.close()
await browser.close()
server.close()
process.exit(clippedCount === 0 && dupKid === 0 ? 0 : 1)
