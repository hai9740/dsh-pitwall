// 第 3 轮评审探针（可预测性 + 可解释性）
// 只测量、不判定。回答四个问题：
//   1) 12 字截断之后，屏幕上的「147…」到底丢了多少信息？
//   2) 「完整文本在 title（悬停）和右键复制里」这句是不是真的？（逐个读出来）
//   3) 真实的字宽预算到底是多少（CSS 里 .dsh-pitwall-sub 是 10px，不是 12px）
//   4) 满宽 189px 之外，compact 档（COMPACT_W=264）副标题还剩多少宽，会不会更早就被裁
import { startServer, launch, openBoard } from '../../test/harness.mjs'

const PORT = 8996

const REASON = '删除 6 个包内 147 个文件，然后发布到 npm'
const SANDBOX = '允许本次操作使用 danger-full-access 权限：把 24 个目录里的周报合并成一页'
const QUESTION = '合并到 main 还是先开分支？'

const server = await startServer(PORT, {
  sessions: {
    ap1: {
      total: 12000, failed: false, turnOpen: true, lastStepKind: '', step: null, tools: null,
      verify: null, events: null, git: null, cwd: 'D:/x/pkg', plan: false, goal: null, todos: null, model: null, ctx: null,
    },
    sz1: {
      total: 5000, failed: false, turnOpen: true, lastStepKind: '', step: null, tools: null,
      verify: null, events: null, git: null, cwd: 'D:/x/sz', plan: false, goal: null, todos: null, model: null, ctx: null,
    },
    q1: {
      total: 7000, failed: false, turnOpen: true, lastStepKind: '', step: null, tools: null,
      verify: null, events: null, git: null, cwd: 'D:/x/q', plan: false, goal: null, todos: null, model: null, ctx: null,
    },
  },
})

const browser = await launch()

async function mount(widthPref) {
  const { ctx, page } = await openBoard({
    browser, port: PORT, settle: 1800, hour: 14,
    context: { viewport: { width: 1100, height: 800 }, deviceScaleFactor: 1 },
    beforeMount: async (p) => {
      await p.evaluate((wp) => {
        localStorage.clear()
        localStorage.setItem('dsh-pitwall:expanded', '1')
        localStorage.setItem('dsh-pitwall:hinted', '1')
        localStorage.setItem('dsh-pitwall:width', wp)
        localStorage.setItem('dsh-pitwall:skin', 'none')
        localStorage.setItem('dsh-pitwall:filter', 'all')
        localStorage.setItem('dsh-pitwall:showall', '1')
        localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))

        // 截获复制通道（两条都拦，看它走哪条、复制出去的是什么）
        window.__copied = []
        try {
          Object.defineProperty(navigator, 'clipboard', {
            configurable: true,
            value: { writeText: (t) => { window.__copied.push(t); return Promise.resolve() } },
          })
        } catch (e) { window.__copyHookErr = String(e) }
        const oldExec = document.execCommand ? document.execCommand.bind(document) : null
        document.execCommand = function (cmd) {
          if (cmd === 'copy') {
            const a = document.activeElement
            window.__copied.push('EXEC:' + (a && typeof a.value === 'string' ? a.value : ''))
            return true
          }
          return oldExec ? oldExec(cmd) : false
        }

        window.fetch = function () {
          return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true, accepted: true }) })
        }

        const n = Date.now()
        window.__set(['ap1', 'sz1', 'q1'], {
          ap1: { id: 'ap1', title: '发布构建', cwd: 'D:/x/pkg', updatedAt: n, blank: false, origin: 'user' },
          sz1: { id: 'sz1', title: '沙箱升级', cwd: 'D:/x/sz', updatedAt: n - 2000, blank: false, origin: 'user' },
          q1: { id: 'q1', title: '分支选择', cwd: 'D:/x/q', updatedAt: n - 4000, blank: false, origin: 'user' },
        }, new Map([
          ['ap1', {
            running: true,
            pendingInteraction: {
              kind: 'approval', key: 'k1', toolName: 'Bash',
              displayReason: { zh: '删除 6 个包内 147 个文件，然后发布到 npm' },
              get answerable() { return true }, answer() { return Promise.resolve() },
            },
          }],
          ['sz1', {
            running: true,
            pendingInteraction: {
              kind: 'approval', key: 'k2', toolName: 'Bash',
              displayReason: { zh: '允许本次操作使用 danger-full-access 权限：把 24 个目录里的周报合并成一页' },
              get answerable() { return true }, answer() { return Promise.resolve() },
            },
          }],
          ['q1', {
            running: true,
            pendingInteraction: {
              kind: 'question', key: 'k3', toolName: 'AskUserQuestion',
              questions: [{ question: '合并到 main 还是先开分支？' }],
              get answerable() { return true }, answer() { return Promise.resolve() },
            },
          }],
        ]))
      }, widthPref)
    },
  })
  await page.waitForTimeout(1400)
  return { ctx, page }
}

async function readAll(page) {
  return page.evaluate(() => {
    const out = []
    for (const row of document.querySelectorAll('.dsh-pitwall-row')) {
      const ttl = row.querySelector('.dsh-pitwall-ttl')
      const sub = row.querySelector('.dsh-pitwall-sub')
      if (!sub) continue
      // 真实排版宽度：Range 量内容本身（不受 overflow:hidden 影响）
      const r = document.createRange()
      r.selectNodeContents(sub)
      const rects = r.getClientRects()
      let textW = 0
      for (let i = 0; i < rects.length; i += 1) textW += rects[i].width
      const cs = window.getComputedStyle(sub)
      out.push({
        title: ttl ? ttl.textContent : '',
        subText: sub.textContent,
        subTitleAttr: sub.getAttribute('title'),
        rowTitleAttr: row.getAttribute('title'),
        ariaLabel: row.getAttribute('aria-label'),
        clientW: Math.round(sub.clientWidth),
        scrollW: Math.round(sub.scrollWidth),
        textW: Math.round(textW),
        clipped: sub.scrollWidth > sub.clientWidth + 1,
        fontSize: cs.fontSize,
        fontFamily: cs.fontFamily.slice(0, 40),
        hasAns: !!row.querySelector('.dsh-pitwall-ans'),
      })
    }
    return out
  })
}

// 用真实字体量候选串：[{t,tone}] 按现在的 markup 拼，放到行里量宽度
async function measureParts(page, parts) {
  return page.evaluate((ps) => {
    const sub = document.querySelector('.dsh-pitwall-sub')
    if (!sub) return null
    const probe = document.createElement('span')
    probe.className = sub.className
    probe.removeAttribute('title')
    probe.style.cssText = 'position:absolute;left:-9999px;top:0;width:auto;overflow:visible;text-overflow:clip;white-space:nowrap;visibility:hidden'
    for (let i = 0; i < ps.length; i += 1) {
      if (i > 0) probe.appendChild(document.createTextNode(' · '))
      if (ps[i].tone && ps[i].tone !== '') {
        const b = document.createElement('b')
        b.setAttribute('data-tone', ps[i].tone)
        b.textContent = ps[i].t
        probe.appendChild(b)
      } else {
        probe.appendChild(document.createTextNode(ps[i].t))
      }
    }
    sub.parentNode.appendChild(probe)
    const r = document.createRange()
    r.selectNodeContents(probe)
    const rects = r.getClientRects()
    let w = 0
    for (let i = 0; i < rects.length; i += 1) w += rects[i].width
    probe.remove()
    return Math.round(w)
  }, parts)
}

const results = {}
for (const wp of ['full', 'compact']) {
  const { ctx, page } = await mount(wp)
  const rows = await readAll(page)

  // 右键「复制完整信息」到底复制了什么
  const copy = await page.evaluate(() => {
    const row = document.querySelector('.dsh-pitwall-row')
    if (!row) return { err: 'no row' }
    const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 40 })
    row.dispatchEvent(ev)
    return { fired: true }
  })
  await page.waitForTimeout(250)
  const menuInfo = await page.evaluate(() => {
    const items = [...document.querySelectorAll('button, [role="menuitem"], .dsh-pitwall-mi, li')]
    const texts = items.map((el) => (el.textContent || '').trim()).filter((x) => x !== '')
    const target = items.find((el) => (el.textContent || '').indexOf('复制完整信息') >= 0)
    if (target) target.click()
    return { texts: texts.slice(0, 14), clicked: !!target }
  })
  await page.waitForTimeout(300)
  const copied = await page.evaluate(() => window.__copied || [])

  // 真实字体下的候选宽度
  const cands = {
    '当前截断(12字)+tag': [{ t: '删除 6 个包内 147…', tone: 'bad' }, { t: '待批准', tone: 'bad' }],
    '完整首句+tag': [{ t: '删除 6 个包内 147 个文件', tone: 'bad' }, { t: '待批准', tone: 'bad' }],
    '整句+tag': [{ t: '删除 6 个包内 147 个文件，然后发布到 npm', tone: 'bad' }],
    '仅首句无tag': [{ t: '删除 6 个包内 147 个文件', tone: 'bad' }],
    '沙箱剥前缀后(当前)': [{ t: '把 24 个目录里的周报…', tone: 'bad' }, { t: '待批准', tone: 'bad' }],
    '沙箱剥前缀后整句': [{ t: '把 24 个目录里的周报合并成一页', tone: 'bad' }, { t: '待批准', tone: 'bad' }],
  }
  // 避免把常量直接塞进 page.evaluate（闭包里的 REASON 带引号不安全）

  const widths = {}
  for (const k of Object.keys(cands)) {
    widths[k] = await measureParts(page, cands[k])
  }

  results[wp] = { rows, menuInfo, copied, widths }
  await ctx.close()
}

await browser.close()
server.close()

console.log('════════ 实测 ════════')
for (const wp of Object.keys(results)) {
  console.log('\n【width=' + wp + '】')
  for (const r of results[wp].rows) {
    console.log('  行「' + r.title + '」')
    console.log('    屏幕上    : ' + JSON.stringify(r.subText))
    console.log('    几何      : client=' + r.clientW + ' scroll=' + r.scrollW + ' 内容实宽=' + r.textW + ' clipped=' + r.clipped + ' 字号=' + r.fontSize)
    console.log('    副标题 title: ' + JSON.stringify(r.subTitleAttr))
    console.log('    行 title    : ' + JSON.stringify(r.rowTitleAttr))
    console.log('    行 aria-label: ' + JSON.stringify(r.ariaLabel))
  }
  console.log('  右键菜单项 : ' + JSON.stringify(results[wp].menuInfo.texts))
  console.log('  clicked    : ' + results[wp].menuInfo.clicked)
  console.log('  复制到的东西: ' + JSON.stringify(results[wp].copied))
  console.log('  候选宽度   : ' + JSON.stringify(results[wp].widths))
}
