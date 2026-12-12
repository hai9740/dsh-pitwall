// 三个「能动」能力的断言：要批什么 / 批准拒绝 / 停止。
//
// 为什么单独一组：
// 2026-11-30 的第 3~5 轮做了这三件事（waitDetail、行内批准拒绝、行内停止），
// 但一直到第 18 轮都没有任何断言覆盖它们 —— 和前 16 轮一样的毛病：
// 功能做了，断言没跟上。
//
// 数据必须走 startServer 的 payload（→ stateMap），不是 __set（→ sessions/status）。
// 这是第 14 轮花了四轮才查明的事。
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 8999

let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? ' — ' + detail : ''))
}

const server = await startServer(PORT, {
  sessions: {
    ap1: {
      total: 12000, failed: false, turnOpen: true, lastStepKind: '', step: null, tools: null,
      verify: null, events: null, git: null, cwd: 'D:/x/pkg', plan: false, goal: null, todos: null, model: null, ctx: null,
    },
    rn1: {
      total: 9000, failed: false, turnOpen: true, lastStepKind: '', step: null, tools: null,
      verify: null, events: null, git: null, cwd: 'D:/x/run', plan: false, goal: null, todos: null, model: null, ctx: null,
    },
    sz1: {
      total: 5000, failed: false, turnOpen: true, lastStepKind: '', step: null, tools: null,
      verify: null, events: null, git: null, cwd: 'D:/x/sz', plan: false, goal: null, todos: null, model: null, ctx: null,
    },
  },
})

const browser = await launch()

try {
  const errs = []
  const { ctx, page } = await openBoard({
    browser, port: PORT, settle: 1800, hour: 14,
    context: { viewport: { width: 1100, height: 800 }, deviceScaleFactor: 1 },
    beforeMount: async (p) => {
      p.on('pageerror', (e) => errs.push(e.name + ': ' + e.message))
      await p.evaluate(() => {
        localStorage.clear()
        localStorage.setItem('dsh-pitwall:expanded', '1')
        localStorage.setItem('dsh-pitwall:hinted', '1')
        localStorage.setItem('dsh-pitwall:width', 'full')
        localStorage.setItem('dsh-pitwall:skin', 'biotech')
        localStorage.setItem('dsh-pitwall:filter', 'all')
        localStorage.setItem('dsh-pitwall:showall', '1')
        localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))

        // 截获 POST（停止按钮会发 /cancel）
        const posts = []
        window.__posts = posts
        window.fetch = function (url, opts) {
          if (opts && opts.method === 'POST') {
            posts.push({ url: String(url), body: opts.body })
            return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true, accepted: true }) })
          }
          return Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve(null) })
        }

        // 记录 answer() 被怎么调的
        const answers = []
        window.__answers = answers

        const n = Date.now()
        window.__set(['ap1', 'rn1', 'sz1'], {
          ap1: { id: 'ap1', title: '发布构建', cwd: 'D:/x/pkg', updatedAt: n, blank: false, origin: 'user' },
          rn1: { id: 'rn1', title: '在跑的', cwd: 'D:/x/run', updatedAt: n - 2000, blank: false, origin: 'user' },
          sz1: { id: 'sz1', title: '沙箱升级', cwd: 'D:/x/sz', updatedAt: n - 4000, blank: false, origin: 'user' },
        }, new Map([
          ['ap1', {
            running: true,
            pendingInteraction: {
              kind: 'approval', key: 'k1', toolName: 'Bash',
              displayReason: { zh: '删除 6 个包内 147 个文件，然后发布到 npm' },
              get answerable() { return true },
              answer(o) { answers.push(o); return Promise.resolve() },
            },
          }],
          ['rn1', { running: true }],
          ['sz1', {
            running: true,
            pendingInteraction: {
              kind: 'approval', key: 'k2', toolName: 'Bash',
              // 宿主沙箱升级那条的真实形状（dsh-sandbox 里拼的）
              displayReason: { zh: '允许本次操作使用 danger-full-access 权限：把 24 个目录里的周报合并成一页' },
              get answerable() { return true },
              answer(o) { answers.push(o); return Promise.resolve() },
            },
          }],
        ]))
      })
    },
  })

  await page.waitForTimeout(1500)

  // ── ① 要批什么（waitDetail）────────────────────────────────
  const rows = await page.evaluate(() => [...document.querySelectorAll('.dsh-pitwall-row')].map((r) => ({
    title: (r.querySelector('.dsh-pitwall-ttl') || {}).textContent || '',
    sub: (r.querySelector('.dsh-pitwall-sub') || {}).textContent || '',
    hasAns: !!r.querySelector('.dsh-pitwall-ans'),
    hasStop: !!r.querySelector('.dsh-pitwall-stop'),
  })))
  console.log('实测行: ' + JSON.stringify(rows))

  const ap = rows.find((x) => x.title === '发布构建')
  const rn = rows.find((x) => x.title === '在跑的')

  check('① 待批准行显示 displayReason（要批什么）',
    // 不假设「完整文本」：第 25 轮按实测像素把 detail 截到 12 字，
    // '147 个文件' 会变成 '147…'。这里断言的是「有具体数字/名词」，
    // 而不是「纯状态词」——那才是「要批什么」的最低标准。
    !!ap && ap.sub.indexOf('147') >= 0 && ap.sub.indexOf('删除') >= 0,
    ap ? ap.sub : '没有那一行')

  check('① 状态词退到第二位（动作在前）',
    // 原版是 ap.sub.indexOf('147 个文件') < ap.sub.indexOf('待批准')，
    // 但 indexOf 找不到时返回 -1，-1 < 16 恒真 —— 这条断言永远绿，
    // 「待批准被挤掉」和「动作词丢了」它都抓不到（可预测评审第 4 轮点出的）。
    // 现在两边都必须存在，再比位置。
    (function () {
      if (!ap) return false
      const iAction = ap.sub.indexOf('删除')
      const iState = ap.sub.indexOf('待批准')
      if (iAction < 0 || iState < 0) return false
      return iAction < iState
    })(),
    ap ? ap.sub : '没有那一行')

  // ── ①d 完整原文必须可达（第 40 轮）────────────────────────
  // 可预测评审的原话：waitDetail 是先切片再 push，subFull 是把 subParts 拼起来，
  // 所以 title 救回了预算丢掉的段，但救不回被源头切掉的那半句 ——
  // 「删除 6 个包内 147 个文件，然后发布到 npm」的「个文件，然后发布到 npm」
  // 在整个 UI 里都不存在。这条锁住「悬停能看到全句」。
  {
    const ti = await page.evaluate(() => {
      const rows = [...document.querySelectorAll('.dsh-pitwall-row')]
      const t = rows.find((r) => {
        const x = r.querySelector('.dsh-pitwall-ttl')
        return x !== null && x.textContent === '发布构建'
      })
      const sub = t ? t.querySelector('.dsh-pitwall-sub') : null
      return { visible: sub ? sub.textContent : null, title: sub ? sub.getAttribute('title') : null }
    })
    console.log('①d 可见: ' + ti.visible)
    console.log('①d title: ' + (ti.title === null ? 'null' : ti.title.split('\n')[0]))
    // ⚠ 证据串不能写死成「没有」：布尔为真时它也会被印出来，
    // 于是日志里出现「✓ … — title 里没有「个文件」」这种绿行配红话。
    // 可预测评审第 50 轮点名两轮了。改成跟着布尔走。
    const hasFull = typeof ti.title === 'string' && ti.title.indexOf('个文件') >= 0
    check('①d 悬停 title 里有完整原句（含「个文件，然后发布到 npm」）',
      hasFull,
      ti.title === null ? 'title 是 null' : (hasFull ? '命中' : '未命中'))
  }

  // ── ② 批准/拒绝按钮 ────────────────────────────────────────
  check('② 待批准行有批准/拒绝按钮', !!ap && ap.hasAns, ap ? String(ap.hasAns) : '没有那一行')
  check('② 在跑行没有批准按钮（不给假按钮）', !!rn && !rn.hasAns, rn ? String(rn.hasAns) : '没有那一行')

  if (ap && ap.hasAns) {
    // 点「拒绝」
    const clicked = await page.evaluate(() => {
      const b = document.querySelector('.dsh-pitwall-ansn')
      if (!b) return false
      b.click()
      return true
    })
    await page.waitForTimeout(300)
    const got = await page.evaluate(() => window.__answers || [])
    check('② 点「拒绝」→ answer("rejected")',
      clicked === true && got.length === 1 && got[0] === 'rejected',
      JSON.stringify(got))
  }

  // ── ③ 停止按钮 ─────────────────────────────────────────────
  check('③ 在跑行有停止按钮', !!rn && rn.hasStop, rn ? String(rn.hasStop) : '没有那一行')
  check('③ 待批准行没有停止按钮', !!ap && !ap.hasStop, ap ? String(ap.hasStop) : '没有那一行')

  if (rn && rn.hasStop) {
    // R182：停止不可撤销，第一次点击只上膛，不许发请求。
    const firstClicked = await page.evaluate(() => {
      const b = document.querySelector('.dsh-pitwall-stopb')
      if (!b) return false
      b.click()
      return true
    })
    await page.waitForTimeout(250)
    const firstClick = await page.evaluate(() => {
      const b = document.querySelector('.dsh-pitwall-stopb')
      return b ? { armed: b.getAttribute('data-armed'), label: b.getAttribute('aria-label') } : null
    })
    const posts0 = await page.evaluate(() => window.__posts || [])
    check('③ 第一次点停止只上膛，不发请求',
      firstClicked === true && firstClick !== null && firstClick.armed === '1' && posts0.length === 0,
      JSON.stringify(firstClick) + ' posts=' + JSON.stringify(posts0))
    const clicked = await page.evaluate(() => {
      const b = document.querySelector('.dsh-pitwall-stopb')
      if (!b) return false
      b.click()
      return true
    })
    await page.waitForTimeout(400)
    const posts = await page.evaluate(() => window.__posts || [])
    check('③ 第二次点停止 → POST 到 /plugin/dsh-pitwall/cancel',
      clicked === true && posts.length === 1 && posts[0].url.indexOf('/cancel') >= 0,
      JSON.stringify(posts))
    check('③ 请求体带 sessionId',
      posts.length === 1 && typeof posts[0].body === 'string' && posts[0].body.indexOf('rn1') >= 0,
      posts.length ? posts[0].body : '没有请求')
    const after = await page.evaluate(() => {
      const b = document.querySelector('.dsh-pitwall-stopb')
      return b ? { disabled: b.disabled, label: b.textContent.trim() } : null
    })
    check('③ 点后进入「停止中」且禁用（不谎报已停）',
      after !== null && after.disabled === true,
      JSON.stringify(after))
  }

  // ── ①b 沙箱前缀剥离 + 截断 ────────────────────────────────
  // 可预测评审实测：真实卡宽 183px，而沙箱的固定前缀
  // 「允许本次操作使用 danger-full-access 权限：」有 24 字，
  // 吃光之后「要批的那件事一个字都看不见」。
  // 修法是剥前缀 + 截 28 字，这条锁住它。
  {
    const sz = rows.find((x) => x.title === '沙箱升级')
    console.log('沙箱行: ' + JSON.stringify(sz))
    check('①b 沙箱固定前缀被剥掉（不再以「允许本次操作使用」开头）',
      !!sz && sz.sub.indexOf('允许本次操作使用') < 0,
      sz ? sz.sub : '没有那一行')
    check('①b 剥完剩下的理由能看见',
      !!sz && sz.sub.indexOf('周报') >= 0,
      sz ? sz.sub : '没有那一行')
  }

  // ── ①c 可见性：副标题有没有被 ellipsis 吃掉 ────────────────
  // 第 24 轮的教训：CSS 截断不改 textContent，所以断言 DOM 文本永远抓不到「屏幕上看不见」。
  // 判据只有一条：scrollWidth > clientWidth。
  // 预算策略（长文案先丢 cwd）就是为了让这条保持绿。
  {
    const boxes = await page.evaluate(() => {
      const out = []
      for (const row of document.querySelectorAll('.dsh-pitwall-row')) {
        const ttl = row.querySelector('.dsh-pitwall-ttl')
        const sub = row.querySelector('.dsh-pitwall-sub')
        if (!sub) continue
        out.push({
          title: ttl ? ttl.textContent : '',
          text: sub.textContent,
          clientW: Math.round(sub.clientWidth),
          scrollW: Math.round(sub.scrollWidth),
          clipped: sub.scrollWidth > sub.clientWidth + 1,
        })
      }
      return out
    })
    console.log('可见性实测: ' + JSON.stringify(boxes))
    const apBox = boxes.find((x) => x.title === '发布构建')
    const szBox = boxes.find((x) => x.title === '沙箱升级')
    check('①c 发布构建行副标题没被裁（长文案时 cwd 已让位）',
      !!apBox && apBox.clipped === false,
      apBox ? ('client=' + apBox.clientW + ' scroll=' + apBox.scrollW) : '没有那一行')
    check('①c 沙箱行副标题没被裁',
      !!szBox && szBox.clipped === false,
      szBox ? ('client=' + szBox.clientW + ' scroll=' + szBox.scrollW) : '没有那一行')
    check('①c 长文案行里 cwd 确实让位了（x/pkg 不在副标题）',
      !!apBox && apBox.text.indexOf('x/pkg') < 0,
      apBox ? apBox.text : '没有那一行')
  }

  // ── ⑤ Predictability：说清「做了会怎样」────────────────────
  // DOPE 的 Predictability 要求「执行前说清会发生什么」。
  // 协议里 ApprovalDecision 只有 allowed-once / rejected 两种，语义本来明确，
  // 只是原来没讲给用户听。这条锁住 title 里确实写了后果。
  {
    const titles = await page.evaluate(() => {
      const y = document.querySelector('.dsh-pitwall-ansy')
      const n = document.querySelector('.dsh-pitwall-ansn')
      const st = document.querySelector('.dsh-pitwall-stopb')
      return {
        allow: y ? y.getAttribute('title') : null,
        reject: n ? n.getAttribute('title') : null,
        stop: st ? st.getAttribute('title') : null,
      }
    })
    console.log('按钮 title: ' + JSON.stringify(titles))
    check('⑤ 允许按钮 title 讲清后果（会话继续跑）',
      typeof titles.allow === 'string' && titles.allow.indexOf('会话继续') >= 0,
      String(titles.allow))
    check('⑤ 拒绝按钮 title 讲清后果（会失败但不中止整轮）',
      typeof titles.reject === 'string' && titles.reject.indexOf('不会中止') >= 0,
      String(titles.reject))
  }

  check('④ 全程无 pageerror', errs.length === 0, errs.length ? JSON.stringify(errs) : '干净')

  // ── ⑥ answered 必须按审批身份复位（第 31 轮回归）──────────────
  // 可指挥性评审实测挖出的硬伤：answered 只增不减，而 Row 的 key 是 row.id
  //（同一会话不重挂载），所以第一份审批答掉后，这个会话之后所有审批的 ✓/✗
  // 永久置灰 ——「per-request 批准」退化成「每个会话只能从看板批第一次」。
  // 这条锁住「换了新审批（key 变了）按钮要重新可点」。
  {
    // 先点一次批准（此时按钮应被 answered 锁住）
    await page.evaluate(() => {
      const b = document.querySelector('.dsh-pitwall-ansy')
      if (b) b.click()
    })
    await page.waitForTimeout(220)
    const locked = await page.evaluate(() => {
      const b = document.querySelector('.dsh-pitwall-ansy')
      return b ? b.disabled === true : null
    })
    check('⑥ 点过之后按钮立即锁住（disabled）', locked === true, String(locked))

    // 再塞一份「新审批」（key 变了、answerable=true）—— 模拟同一会话的下一次审批
    await page.evaluate(() => {
      const answers2 = window.__answers
      const n = Date.now()
      window.__set(['ap1', 'rn1', 'sz1'], {
        ap1: { id: 'ap1', title: '发布构建', cwd: 'D:/x/pkg', updatedAt: n, blank: false, origin: 'user' },
        rn1: { id: 'rn1', title: '在跑的', cwd: 'D:/x/run', updatedAt: n - 2000, blank: false, origin: 'user' },
        sz1: { id: 'sz1', title: '沙箱升级', cwd: 'D:/x/sz', updatedAt: n - 4000, blank: false, origin: 'user' },
      }, new Map([
        ['ap1', { running: true, pendingInteraction: {
          kind: 'approval', key: 'k1-NEW', toolName: 'Bash',
          get answerable() { return true },
          answer(o) { answers2.push(o); return Promise.resolve() },
        } }],
        ['rn1', { running: true }],
        ['sz1', { running: true, pendingInteraction: {
          kind: 'approval', key: 'k2', toolName: 'Bash',
          displayReason: { zh: '允许本次操作使用 danger-full-access 权限：把 24 个目录里的周报合并成一页' },
          get answerable() { return true },
          answer(o) { answers2.push(o); return Promise.resolve() },
        } }],
      ]))
    })
    await page.waitForTimeout(700)

    const after = await page.evaluate(() => {
      // 必须按行精确定位：这个夹具里有 3 行，ap1 和 sz1 都有审批按钮，
      // querySelector('.dsh-pitwall-ansy') 抓到的是排在前面的那个（可能是 sz1，
      // 它的 key 没变、按钮本来就该还是灰的）。
      const rows = [...document.querySelectorAll('.dsh-pitwall-row')]
      const target = rows.find((r) => {
        const t = r.querySelector('.dsh-pitwall-ttl')
        return t !== null && t.textContent === '发布构建'
      })
      const btn = target ? target.querySelector('.dsh-pitwall-ansy') : null
      return {
        found: target !== undefined,
        disabled: btn ? btn.disabled === true : null,
      }
    })
    // 实测结论（第 31 轮）：换新 key 后 disabled 会回到 false（useEffect 复位生效）。
    //
    // ⚠ 第 66 轮补上 answer() 的调用次数断言。
    // 第 32 轮我在这里写的是「不断言 —— 那是异步的，容易和自己在同一 tick 赛跑」，
    // 可指挥六审实测后说：「它不赛跑，点完 waitForTimeout 再数数组就行，
    // 我这份探针已经证明它稳（同步 push，零赛跑，3 行）。」
    // 而它正是 437 条里**唯一一条只能靠读代码、不能靠跑机器**的断言 ——
    // 「按钮看着能点、点了被 ref 吞掉」这条路，原来没有任何测试守着。
    check('⑥ 换新审批（key 变了）后按钮重新可点（disabled 回到 false）',
      after.found === true && after.disabled === false,
      'found=' + after.found + ' disabled=' + after.disabled)

    // 真的点下去，看 answer() 落地几次、落的是什么
    {
      const before2 = await page.evaluate(() => (window.__answers || []).length)
      await page.evaluate(() => {
        const rows = [...document.querySelectorAll('.dsh-pitwall-row')]
        const target = rows.find((r) => {
          const t = r.querySelector('.dsh-pitwall-ttl')
          return t !== null && t.textContent === '发布构建'
        })
        const btn = target ? target.querySelector('.dsh-pitwall-ansy') : null
        if (btn !== null) btn.click()
      })
      await page.waitForTimeout(400)
      const list = await page.evaluate(() => window.__answers || [])
      check('⑥ 换新 key 后点下去，answer() 恰好被调 1 次',
        list.length === before2 + 1, before2 + ' → ' + list.length)
      check('⑥ 落地的决定是 allowed-once（不是 rejected）',
        list.length > 0 && list[list.length - 1] === 'allowed-once',
        list.length > 0 ? String(list[list.length - 1]) : '没有调用')
    }
  }

// ── ⑤b 能力位 features.cancel（第 45 轮补第 43 轮的断言）────────
// 第 43 轮加了能力位但没写断言，可观测第 39 轮的原话还记着：
//   「27 组 415 条是真的……但 415 里给你的新能力一条都没有。」
// 这里补上：宿主说不能停时，停止按钮根本不出现。
// 判据：把 /state 的 features.cancel 设成 false，看屏上还有没有 .dsh-pitwall-stopb。
{
  const m = await startServer(PORT + 1, {
    features: { cancel: false },
    sessions: {
      nc1: { total: 1000, failed: false, turnOpen: true, lastStepKind: '', step: null, tools: null,
             verify: null, events: null, git: null, cwd: 'D:/x/nc', plan: false, goal: null, todos: null, model: null, ctx: null },
    },
  })
  try {
    const w = await openBoard({
      browser, port: PORT + 1, settle: 1500, hour: 14,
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
          window.__set(['nc1'], { nc1: { id: 'nc1', title: '在跑但不能停', cwd: 'D:/x/nc', updatedAt: n, blank: false, origin: 'user' } },
            new Map([['nc1', { running: true }]]))
        })
      },
    })
    await w.page.waitForTimeout(1200)
    const r = await w.page.evaluate(() => ({
      stop: document.querySelectorAll('.dsh-pitwall-stopb').length,
      go: document.querySelectorAll('.dsh-pitwall-go').length,
      // 第178轮：行容器从 role=button 改为 listitem（button 里不许套 button），
      // 整行仍可聚焦；这里只数行数，不再依赖 role。
      rows: document.querySelectorAll('.dsh-pitwall-row').length,
    }))
    console.log('features.cancel=false 时: ' + JSON.stringify(r))
    check('⑤b features.cancel=false → 停止按钮不出现（不给假 affordance）',
      r.stop === 0, '找到 ' + r.stop + ' 个停止按钮')
    check('⑤b 不再有单独的「进入」按钮（第 171 轮：整行就是入口，不重复画）',
      r.go === 0 && r.rows >= 1, '进入按钮 ' + r.go + ' 个 / 可点整行 ' + r.rows + ' 条')
    await w.ctx.close()
  } finally {
    m.close()
  }
}

// ── ⑤c 停止失败的即时提示（第 45 轮补第 44 轮的断言）──────────
// 第 44 轮加了 stopError 但没写断言。判据：让 POST 回 ok:false，
// 看屏上有没有 .dsh-pitwall-stoperr。
{
  const m = await startServer(PORT + 2, { sessions: {} })
  try {
    const w = await openBoard({
      browser, port: PORT + 2, settle: 1500, hour: 14,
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
          // 截获 POST：这次让它失败
          window.fetch = function (url, opts) {
            if (opts && opts.method === 'POST') {
              return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: false, error: 'sessionController-unavailable' }) })
            }
            return Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve(null) })
          }
          const n = Date.now()
          window.__set(['sc1'], { sc1: { id: 'sc1', title: '停止会失败', cwd: 'D:/x/sc', updatedAt: n, blank: false, origin: 'user' } },
            new Map([['sc1', { running: true }]]))
        })
      },
    })
    await w.page.waitForTimeout(1100)
    const before = await w.page.evaluate(() => document.querySelectorAll('.dsh-pitwall-stoperr').length)
    // R182：两段式确认，连点两次才会真的发 /cancel。
    await w.page.evaluate(() => {
      const b = document.querySelector('.dsh-pitwall-stopb')
      if (b) b.click()
    })
    await w.page.waitForTimeout(120)
    await w.page.evaluate(() => {
      const b = document.querySelector('.dsh-pitwall-stopb')
      if (b) b.click()
    })
    await w.page.waitForTimeout(500)
    const after = await w.page.evaluate(() => ({
      err: document.querySelectorAll('.dsh-pitwall-stoperr').length,
      busy: document.querySelector('.dsh-pitwall-stopb') ? document.querySelector('.dsh-pitwall-stopb').getAttribute('data-busy') : null,
    }))
    console.log('停止失败前/后: ' + before + ' / ' + JSON.stringify(after))
    check('⑤c 停止失败后出现 ⚠ 标记（不再无声）', after.err === 1, String(after.err))
    check('⑤c 失败后按钮不再挂在「停止中」', after.busy !== '1', String(after.busy))
    await w.ctx.close()
  } finally {
    m.close()
  }
}

  // ── 状态词有保底位（第 54 轮，可预测评审第 50 轮排的那条）──
  // 他的实测：
  //   「改历史提交 | sub=删除远程仓库的历史提交记…          ← 待批准 整段没了」
  // 根因：排序只按 tone!=='' 分两档（同档内看 push 先后），预算耗尽时直接 break，
  // 所以先 push 的明细会把后 push 的状态词和等待时长整段挤掉。
  // 他给的算法：「先扣 12 给『状态词 6 + 等了 6』，明细只吃剩下的，
  // 且超预算时截断而不是 break。」
  //
  // 判据：造一个「纯 CJK 长理由 + 事件 + token」的最坏情况，
  // 状态词和等待时长都必须在，且不能把副标题撑到被裁。
  {
    const m = await startServer(PORT + 3, {
      sessions: {
        mw1: { total: 800, failed: false, turnOpen: true, lastStepKind: '', step: null, tools: null,
          verify: null, events: [{ t: Date.now() - 60000, kind: 'tool', text: '工具报错 ENOENT' }],
          git: null, cwd: 'D:/x/mw', plan: false, goal: null, todos: null, model: null, ctx: null },
      },
    })
    try {
      const w = await openBoard({
        browser, port: PORT + 3, settle: 1500, hour: 14,
        context: { viewport: { width: 1100, height: 700 }, deviceScaleFactor: 1 },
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
            const pi = { kind: 'approval', key: 'k1', toolName: 'Bash',
              displayReason: { zh: '删除远程仓库的历史提交记录并强制推送覆盖所有分支' },
              get answerable() { return true }, answer() { return Promise.resolve() } }
            window.__set(['mw1'], {
              mw1: { id: 'mw1', title: '改历史提交', cwd: 'D:/x/mw', updatedAt: n - 2 * 3600 * 1000, blank: false, origin: 'user' },
            }, new Map([['mw1', { running: true, pendingInteraction: pi }]]))
          })
        },
      })
      await w.page.waitForTimeout(1100)
      const r = await w.page.evaluate(() => {
        const rows = [...document.querySelectorAll('.dsh-pitwall-row')]
        const t = rows.find((x) => {
          const e = x.querySelector('.dsh-pitwall-ttl')
          return e !== null && e.textContent === '改历史提交'
        })
        const sub = t ? t.querySelector('.dsh-pitwall-sub') : null
        return sub === null ? null : {
          sub: sub.textContent,
          cw: Math.round(sub.clientWidth),
          sw: Math.round(sub.scrollWidth),
        }
      })
      console.log('保底位用例: ' + JSON.stringify(r))
      check('状态词有保底位（长理由也挤不掉「待批准」）',
        r !== null && /待批准/.test(r.sub), r === null ? '没有那一行' : r.sub)
      check('等待时长有保底位（「等了2h」不被挤掉）',
        r !== null && /等了/.test(r.sub), r === null ? '没有那一行' : r.sub)
      check('徽标保底之后副标题仍不被裁',
        r !== null && r.sw <= r.cw + 1, r === null ? 'n/a' : 'client=' + r.cw + ' scroll=' + r.sw)
      await w.ctx.close()
    } finally {
      m.close()
    }
  }

  // ── G 例：兜底状态词也不能挤掉等时（第 55 轮）──────────────
  // 可预测评审第 50 轮挖的：waitLabel 的兜底分支会给新 kind 拼出
  // 「待处理 mcp-approval」这种 19 权重的长词，于是
  //   mustW = 19 + 3 + 6 + 3 = 31 > SUB_BUDGET(30)
  //   → detailBudget = max(6,-1) = 6，明细先吃 6
  //   → 轮到「等了2h」时 room 是负的，整段消失（不是截断，是丢）
  // 修法：状态词截到 8 权重，让 must 预算有确定上界 20 < 30。
  {
    const m = await startServer(PORT + 4, {
      sessions: {
        gg1: { total: 800, failed: false, turnOpen: true, lastStepKind: '', step: null, tools: null,
          verify: null, events: null, git: null, cwd: 'D:/x/gg', plan: false, goal: null, todos: null, model: null, ctx: null },
      },
    })
    try {
      const w = await openBoard({
        browser, port: PORT + 4, settle: 1500, hour: 14,
        context: { viewport: { width: 1100, height: 700 }, deviceScaleFactor: 1 },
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
            const pi = { kind: 'mcp-approval', key: 'kg', toolName: 'Bash',
              displayReason: { zh: '删除远程仓库的历史提交记录并强制推送覆盖所有分支' },
              get answerable() { return true }, answer() { return Promise.resolve() } }
            window.__set(['gg1'], {
              gg1: { id: 'gg1', title: 'G 例', cwd: 'D:/x/gg', updatedAt: n - 2 * 3600 * 1000, blank: false, origin: 'user' },
            }, new Map([['gg1', { running: true, pendingInteraction: pi }]]))
          })
        },
      })
      await w.page.waitForTimeout(1100)
      const r = await w.page.evaluate(() => {
        const rows = [...document.querySelectorAll('.dsh-pitwall-row')]
        const t = rows.find((x) => {
          const el = x.querySelector('.dsh-pitwall-ttl')
          return el !== null && el.textContent === 'G 例'
        })
        const sub = t ? t.querySelector('.dsh-pitwall-sub') : null
        return sub === null ? null : { sub: sub.textContent, cw: Math.round(sub.clientWidth), sw: Math.round(sub.scrollWidth) }
      })
      console.log('G 例: ' + JSON.stringify(r))
      check('G 例：兜底长状态词也不挤掉「等了2h」',
        r !== null && /等了/.test(r.sub), r === null ? '没有那一行' : r.sub)
      check('G 例：状态词仍可见（截断但没消失）',
        r !== null && !/^\s*·/.test(r.sub), r === null ? 'n/a' : r.sub)
      await w.ctx.close()
    } finally {
      m.close()
    }
  }

  await ctx.close()
} finally {
  await browser.close()
  server.close()
}

console.log(failed === 0 ? '\n三个动作能力全部正确 ✅' : `\n有 ${failed} 项不对`)
process.exit(failed === 0 ? 0 : 1)
