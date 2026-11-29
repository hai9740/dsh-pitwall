// 第四轮可观测性评审：只量，不判。
// 目标：① 子行是否真成行、能被点到、会被裁；② 8 个子以上有没有「还有 N 个」；
//       ③ 等中的子会不会被父行 chip 数成 done；④ ARIA 树上 list 里混了什么；
//       ⑤ 切到「在跑」筛选后，父 idle 的子在跑还看不看得见。
import { startServer, launch, openBoard } from '../test/harness.mjs'
import { writeFileSync } from 'node:fs'

const PORT = 8996
const now = Date.now()
const t0 = now - 3600000

const byId = {
  p1: { id: 'p1', title: '父会话', cwd: 'D:/Documents/车辆管理工作', updatedAt: now, blank: false, origin: 'user' },
}
for (let i = 1; i <= 10; i += 1) {
  const id = 'k' + String(i).padStart(2, '0')
  byId[id] = {
    id,
    title: '子任务' + i + '：把月度报表里 24 目录的截图逐张抠出来再回填台账',
    cwd: 'D:/Documents/车辆管理工作',
    updatedAt: now,
    blank: false,
    origin: 'subagent',
    parentId: 'p1',
  }
}

const sessions = {
  p1: {
    total: 12000, failed: false, turnOpen: false, lastStepKind: '', step: null, tools: null,
    verify: null, events: null, git: null, cwd: 'D:/Documents/车辆管理工作', plan: false,
    goal: null, todos: null, model: null, ctx: null,
  },
  k01: {
    total: 3000, failed: false, turnOpen: true, lastStepKind: '', step: null, tools: null,
    verify: null, git: null, cwd: 'D:/Documents/车辆管理工作', plan: false, goal: null, todos: null, model: null, ctx: null,
    events: [{ t: t0, kind: 'error', text: '工具报错 ENOENT：找不到 C:/Users/Administrator/AppData/Local/ms-playwright' }],
  },
}

const server = await startServer(PORT, { sessions })
const browser = await launch()
const out = {}

try {
  const { ctx, page } = await openBoard({
    browser, port: PORT, settle: 1800, hour: 14,
    context: { viewport: { width: 760, height: 900 }, deviceScaleFactor: 1 },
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
      })
    },
  })

  // 数据在挂载后注入；函数不能跨进程序列化，pendingInteraction 必须在页面内造
  await page.evaluate((byIdJson) => {
    const ids = Object.keys(byIdJson)
    const m = new Map()
    m.set('p1', { running: false })
    for (let i = 1; i <= 10; i += 1) {
      const id = 'k' + String(i).padStart(2, '0')
      if (i === 1 || i === 2) m.set(id, { running: true })
      else if (i === 3) m.set(id, { running: false, failed: true })
      else if (i === 4) m.set(id, {
        running: false,
        pendingInteraction: {
          kind: 'approval', key: 'q4', toolName: 'Bash',
          displayReason: { zh: '删除 147 个文件后发布' },
          get answerable() { return true },
          answer() { return Promise.resolve() },
        },
      })
      else m.set(id, { running: false })
    }
    window.__set(ids, byIdJson, m)
  }, byId)
  await page.waitForTimeout(1500)

  out.dom = await page.evaluate(() => {
    const q = (s) => document.querySelector(s)
    const qa = (s) => [...document.querySelectorAll(s)]
    const box = (el) => {
      if (!el) return null
      const r = el.getBoundingClientRect()
      return {
        w: Math.round(r.width), h: Math.round(r.height),
        clientW: Math.round(el.clientWidth), scrollW: Math.round(el.scrollWidth),
        clipped: el.scrollWidth > el.clientWidth + 1,
        text: el.textContent,
      }
    }
    const body = q('.dsh-pitwall-body')
    const rows = qa('.dsh-pitwall-row')
    const kids = qa('.dsh-pitwall-kid')
    const parent = rows[0]
    const card = q('[class*="dsh-pitwall-card"], .dsh-pitwall-panel, .dsh-pitwall-root')
    return {
      bodyRole: body ? body.getAttribute('role') : null,
      rowCount: rows.length,
      kidCount: kids.length,
      cardH: card ? Math.round(card.getBoundingClientRect().height) : null,
      parentAria: parent ? parent.getAttribute('aria-label') : null,
      parentTabIndex: parent ? parent.tabIndex : null,
      parentSub: parent && parent.querySelector('.dsh-pitwall-sub') ? parent.querySelector('.dsh-pitwall-sub').textContent : null,
      go: (() => {
        const b = q('.dsh-pitwall-go')
        if (!b) return null
        const r = b.getBoundingClientRect()
        return { w: Math.round(r.width), h: Math.round(r.height), title: b.getAttribute('title'), text: b.textContent, tag: b.tagName }
      })(),
      kidRoles: kids.map((k) => k.getAttribute('role')),
      kidPhases: kids.map((k) => k.getAttribute('data-phase')),
      kidTabIndex: kids.map((k) => k.tabIndex),
      kidHeights: kids.map((k) => Math.round(k.getBoundingClientRect().height)),
      kidDots: kids.map((k) => {
        const d = k.querySelector('.dsh-pitwall-kiddot')
        return d ? getComputedStyle(d).backgroundColor : null
      }),
      kidTitleClipped: kids.map((k) => {
        const t = k.querySelector('.dsh-pitwall-kidttl')
        return t ? [Math.round(t.clientWidth), Math.round(t.scrollWidth)] : null
      }),
      kidTitles: kids.map((k) => {
        const t = k.querySelector('.dsh-pitwall-kidttl')
        return t ? t.textContent : null
      }),
      bodyText: body ? body.textContent : null,
    }
  })

  // 可访问性树：list 里到底挂了什么
  const cdp = await ctx.newCDPSession(page)
  await cdp.send('Accessibility.enable')
  const { nodes } = await cdp.send('Accessibility.getFullAXTree')
  const byNodeId = new Map(nodes.map((n) => [n.nodeId, n]))
  const roleOf = (n) => (n.role && n.role.value) || ''
  const nameOf = (n) => (n.name && n.name.value) || ''
  const listNode = nodes.find((n) => roleOf(n) === 'list')
  const listChildren = listNode ? (listNode.childIds || []).map((id) => byNodeId.get(id)).filter(Boolean) : []
  out.ax = {
    listChildRoles: listChildren.map((c) => roleOf(c)),
    listitemNames: nodes.filter((n) => roleOf(n) === 'listitem').map((n) => nameOf(n).slice(0, 24)),
    buttonNames: nodes.filter((n) => roleOf(n) === 'button').map((n) => nameOf(n).slice(0, 40)),
  }

  await page.screenshot({ path: '_scratch/rev4-board.png', fullPage: false })

  // 切到「在跑」筛选：父行 idle 会被筛掉，子行只跟在父行后面
  out.chipLabels = await page.evaluate(() => [...document.querySelectorAll('button')].map((e) => e.textContent.trim()).filter((x) => x !== ''))
  out.filterClick = await page.evaluate(() => {
    const btns = [...document.querySelectorAll('button')]
    const b = btns.find((el) => el.textContent.trim() === '在跑')
    if (!b) return { clicked: false }
    b.click()
    return { clicked: true }
  })
  await page.waitForTimeout(900)
  out.afterFilter = await page.evaluate(() => ({
    rows: document.querySelectorAll('.dsh-pitwall-row').length,
    kids: document.querySelectorAll('.dsh-pitwall-kid').length,
    body: (document.querySelector('.dsh-pitwall-body') || {}).textContent,
    chips: [...document.querySelectorAll('button')].map((e) => e.textContent.trim()).filter((x) => x !== ''),
  }))
  await page.screenshot({ path: '_scratch/rev4-filtered.png', fullPage: false })

  await ctx.close()
} finally {
  await browser.close()
  server.close()
}

writeFileSync('_scratch/rev4-measure.json', JSON.stringify(out, null, 2), 'utf8')
console.log('done')
process.exit(0)
