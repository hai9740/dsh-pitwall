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
    !!ap && ap.sub.indexOf('147 个文件') < ap.sub.indexOf('待批准'),
    ap ? ap.sub : '没有那一行')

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
    const clicked = await page.evaluate(() => {
      const b = document.querySelector('.dsh-pitwall-stopb')
      if (!b) return false
      b.click()
      return true
    })
    await page.waitForTimeout(400)
    const posts = await page.evaluate(() => window.__posts || [])
    check('③ 点停止 → POST 到 /plugin/dsh-pitwall/cancel',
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

  await ctx.close()
} finally {
  await browser.close()
  server.close()
}

console.log(failed === 0 ? '\n三个动作能力全部正确 ✅' : `\n有 ${failed} 项不对`)
process.exit(failed === 0 ? 0 : 1)
