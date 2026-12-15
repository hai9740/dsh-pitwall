// R188：三个真实交互缺陷的回归测试。
//   ① 行内「允许/拒绝」两颗 18px 按钮：视觉尺寸不变，但 24×24 命中区不许互相覆盖。
//      旧 CSS 两边各向外扩 3px、间距 3px —— 中间 3px 同时属于两颗按钮，点允许右缘会误触拒绝。
//   ② 右键置顶后，被置顶的行必须真的滚进视口；原来只改状态，列表还停在底部。
//   ③ 搜索/筛选强制展开周期组时，组头不许再可点（否则点了静默改持久折叠偏好）。
//
// 夹具同时给 36 条普通会话、1 条待批准、1 条周期标签会话；数据都走 API 契约的
// startServer(payload) + window.__set(statusMap)，不靠猜。
import { startServer, launch, openBoard, contextMenu } from './harness.mjs'

const PORT = 9061

let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? ' — ' + detail : ''))
}

const now = Date.now()
const sessions = {}
for (let i = 1; i <= 36; i += 1) {
  const id = 's' + i
  sessions[id] = {
    total: 100 + i, failed: false, turnOpen: false, lastStepKind: 'end',
    step: null, tools: null, verify: null, events: null, git: null,
    cwd: 'D:/x/work', plan: false, goal: null, todos: null, model: null, ctx: null,
    title: '会话 ' + String(i).padStart(2, '0'),
  }
}
sessions.ap1 = {
  total: 1200, failed: false, turnOpen: true, lastStepKind: '', step: null, tools: null,
  verify: null, events: null, git: null, cwd: 'D:/x/pkg', plan: false, goal: null,
  todos: null, model: null, ctx: null, title: '发布构建',
}
sessions.per1 = {
  total: 800, failed: false, turnOpen: false, lastStepKind: 'end', step: null, tools: null,
  verify: null, events: null, git: null, cwd: 'D:/x/report', plan: false, goal: null,
  todos: null, model: null, ctx: null, title: '月度报表',
}

const server = await startServer(PORT, { sessions })
const browser = await launch()

try {
  const errs = []
  const { ctx, page } = await openBoard({
    browser,
    port: PORT,
    settle: 1800,
    hour: 14,
    context: { viewport: { width: 1100, height: 800 }, deviceScaleFactor: 1 },
    beforeMount: async (p) => {
      p.on('pageerror', (e) => errs.push(e.name + ': ' + e.message))
      await p.evaluate(({ now }) => {
        localStorage.clear()
        localStorage.setItem('dsh-pitwall:expanded', '1')
        localStorage.setItem('dsh-pitwall:hinted', '1')
        localStorage.setItem('dsh-pitwall:width', 'full')
        localStorage.setItem('dsh-pitwall:skin', 'biotech')
        localStorage.setItem('dsh-pitwall:filter', 'all')
        localStorage.setItem('dsh-pitwall:showall', '1')
        localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
        localStorage.setItem('dsh-pitwall:period-tags', JSON.stringify({
          per1: { key: 'month', label: '', source: 'manual', at: now, evidence: '' },
        }))

        const ids = []
        const byId = {}
        for (let i = 1; i <= 36; i += 1) {
          const id = 's' + i
          ids.push(id)
          byId[id] = { id, title: '会话 ' + String(i).padStart(2, '0'), cwd: 'D:/x/work', updatedAt: now - (i + 2) * 1000, blank: false, origin: 'user' }
        }
        ids.push('ap1', 'per1')
        byId.ap1 = { id: 'ap1', title: '发布构建', cwd: 'D:/x/pkg', updatedAt: now, blank: false, origin: 'user' }
        byId.per1 = { id: 'per1', title: '月度报表', cwd: 'D:/x/report', updatedAt: now - 1000, blank: false, origin: 'user' }

        const answers = []
        window.__answers = answers
        const status = new Map([
          ['ap1', {
            running: true,
            pendingInteraction: {
              kind: 'approval', key: 'k1', toolName: 'Bash',
              displayReason: { zh: '删除 6 个包内 147 个文件，然后发布到 npm' },
              get answerable() { return true },
              answer(o) { answers.push(o); return Promise.resolve() },
            },
          }],
        ])
        window.__set(ids, byId, status)
      }, { now })
    },
  })

  await page.waitForTimeout(1200)
  // 全量并行时 CPU 忙，入场动画可能还没收尾：此时量到的是动画中间态
  // （24×24 的命中区被整体缩成 23.37）。等动画真正结束后再量，别把机器慢当成产品 bug。
  await page.waitForFunction(
    () => document.getAnimations().every((a) => {
      if (a.playState === 'finished' || a.playState === 'idle') return true
      const t = a.effect && a.effect.getComputedTiming ? a.effect.getComputedTiming() : null
      return !!t && t.endTime === Infinity
    }),
    null, { timeout: 10000 }
  ).catch(() => {})

  // ① 命中区几何：直接量两颗按钮的 ::before 盒子，断言不相交、且都 ≥24×24。
  const hit = await page.evaluate(() => {
    const y = document.querySelector('.dsh-pitwall-ansy')
    const n = document.querySelector('.dsh-pitwall-ansn')
    if (y === null || n === null) return null
    const rect = (el, sel) => {
      const r = el.getBoundingClientRect()
      const cs = getComputedStyle(el, '::before')
      const left = parseFloat(cs.left)
      const right = parseFloat(cs.right)
      const top = parseFloat(cs.top)
      const bottom = parseFloat(cs.bottom)
      // ::before 是绝对定位；left/right 同时有值时宽度由两边推出，width 只作兜底。
      const width = Number.isFinite(left) && Number.isFinite(right)
        ? r.width - left - right
        : parseFloat(cs.width)
      const height = Number.isFinite(top) && Number.isFinite(bottom)
        ? r.height - top - bottom
        : parseFloat(cs.height)
      return { left: r.left + (Number.isFinite(left) ? left : 0), right: r.right - (Number.isFinite(right) ? right : 0), width, height }
    }
    const hy = rect(y, '::before')
    const hn = rect(n, '::before')
    const overlap = Math.max(0, Math.min(hy.right, hn.right) - Math.max(hy.left, hn.left))
    return {
      visualGap: Math.round((n.getBoundingClientRect().left - y.getBoundingClientRect().right) * 10) / 10,
      allow: hy,
      reject: hn,
      overlap: Math.round(overlap * 10) / 10,
    }
  })
  console.log('命中区: ' + JSON.stringify(hit))
  check('①a 允许/拒绝都有 ≥24×24 的命中区',
    !!hit && hit.allow.width >= 23.5 && hit.allow.height >= 23.5 && hit.reject.width >= 23.5 && hit.reject.height >= 23.5,
    hit ? `${hit.allow.width}×${hit.allow.height} / ${hit.reject.width}×${hit.reject.height}` : '没有按钮')
  check('①b 两枚命中区不相交（视觉 3px 空隙里不误触）',
    !!hit && hit.overlap === 0,
    hit ? `overlap=${hit.overlap}px, visualGap=${hit.visualGap}px` : '没有按钮')

  // ② 置顶后滚进视口：先把列表滚到底，右键最后一行置顶。
  const body = page.locator('.dsh-pitwall-body')
  await body.evaluate((el) => { el.scrollTop = el.scrollHeight })
  await page.waitForTimeout(120)
  const beforePin = await body.evaluate((el) => ({ top: Math.round(el.scrollTop), max: el.scrollHeight - el.clientHeight }))

  const rowInfo = await page.evaluate(() => [...document.querySelectorAll('.dsh-pitwall-row')].slice(-3).map((r) => ({
    id: r.getAttribute('data-rowid'),
    text: (r.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 30),
  })))
  console.log('尾部行: ' + JSON.stringify(rowInfo))
  const last = page.locator('.dsh-pitwall-row').last()
  const pinTargetId = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('.dsh-pitwall-row')]
    for (let i = rows.length - 1; i >= 0; i -= 1) {
      if (rows[i].querySelector('.dsh-pitwall-ptag') === null) return rows[i].getAttribute('data-rowid')
    }
    return null
  })
  await contextMenu(pinTargetId === null ? last : page.locator('.dsh-pitwall-row[data-rowid="' + pinTargetId + '"]'))
  await page.waitForTimeout(200)
  const menuButtons = page.locator('.dsh-pitwall-menu button')
  console.log('菜单: ' + JSON.stringify(await menuButtons.allTextContents()))
  const pinButton = menuButtons.filter({ hasText: '置顶' }).first()
  await pinButton.click()
  await page.waitForTimeout(500)

  const lastId = pinTargetId
  const pin = await page.evaluate(({ lastId }) => {
    const b = document.querySelector('.dsh-pitwall-body')
    const rows = [...document.querySelectorAll('.dsh-pitwall-row')]
    const row = rows.find((r) => r.getAttribute('data-rowid') === lastId)
    if (b === null || row === undefined) return null
    const br = b.getBoundingClientRect()
    const rr = row.getBoundingClientRect()
    return {
      scrollTop: Math.round(b.scrollTop),
      deltaTop: Math.round(rr.top - br.top),
      visible: rr.top >= br.top - 1 && rr.bottom <= br.bottom + 1,
      rowIndex: rows.indexOf(row),
    }
  }, { lastId })
  console.log('置顶滚动: before=' + JSON.stringify(beforePin) + ' after=' + JSON.stringify(pin))
  check('②a 列表原本确实在底部（夹具有效）',
    beforePin.max > 0 && beforePin.top >= beforePin.max - 2,
    JSON.stringify(beforePin))
  check('②b 置顶会话滚进视口且成为第一行',
    !!pin && pin.visible === true && pin.rowIndex === 0,
    JSON.stringify(pin))

  // ③ 搜索时周期组头不再可折叠：先搜「月度」，组头应失去 button 语义。
  const search = page.locator('.dsh-pitwall-search input')
  await search.fill('月度')
  await page.waitForTimeout(450)
  const searchRows = await page.evaluate(() => ({
    q: document.querySelector('.dsh-pitwall-search input') ? document.querySelector('.dsh-pitwall-search input').value : '',
    rows: [...document.querySelectorAll('.dsh-pitwall-row')].map((r) => (r.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60)),
    ptags: [...document.querySelectorAll('.dsh-pitwall-ptag')].map((p) => p.getAttribute('data-k') + '|' + p.textContent),
    tags: JSON.parse(localStorage.getItem('dsh-pitwall:period-tags') || '{}'),
  }))
  console.log('搜索期行: ' + JSON.stringify(searchRows))
  const groups = await page.evaluate(() => [...document.querySelectorAll('.dsh-pitwall-group')].map((g) => ({
    period: g.getAttribute('data-period'),
    phase: g.getAttribute('data-phase'),
    fold: g.getAttribute('data-fold'),
    role: g.getAttribute('role'),
    tabIndex: g.getAttribute('tabindex'),
    ariaExpanded: g.getAttribute('aria-expanded'),
    text: (g.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40),
  })))
  console.log('搜索期组头: ' + JSON.stringify(groups))
  const group = groups.find((g) => g.phase === 'periodic') || null
  check('③ 搜索强制展开时组头不是可操作按钮',
    !!group && group.fold === null && group.role === 'presentation' && group.tabIndex === null && group.ariaExpanded === null,
    JSON.stringify(group))

  check('④ 全程无 pageerror', errs.length === 0, errs.length ? JSON.stringify(errs) : '干净')
  await ctx.close()
} finally {
  await browser.close()
  server.close()
}

console.log(failed === 0 ? '\nR188 交互回归全部通过 ✅' : `\n有 ${failed} 项不通过`)
process.exit(failed === 0 ? 0 : 1)
