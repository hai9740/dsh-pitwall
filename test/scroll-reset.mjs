// 第 163 轮：body 变成滚动容器之后的新坑 —— 「换了内容还停在半截」
//
// 起因（先复现后修）：第 161 轮把列表交给滚动条后，多了一种「看不到」——
// 滚到半截再敲关键词，新结果常常少于一屏，浏览器把 scrollTop 夹到新的
// scrollHeight，人就停在列表尾巴上。
// 实测（40 条会话滚到底再搜「会话 3」，剩 11 行）：scrollTop 131 = max，
// 第一行 top = -104px，视口里只剩最后几行 → 用户说「搜不到」。
//
// 本测试守两条相反的方向：
//   · 换内容（搜索 / 筛选 / 范围）→ 必须回顶部
//   · 没换内容（轮询、切统计周期这类重渲染）→ 绝不许把人弹回顶部
//     （只写前半句最容易实现成「每次重渲染都归零」，那样滚一下就跳回去，更糟）
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 9044
const N = 40
const ids = []
const titles = []
for (let i = 0; i < N; i += 1) {
  ids.push('s' + i)
  titles.push('会话 ' + (i + 1))
}

let bad = 0
const check = (name, ok, detail) => {
  if (!ok) bad += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? ' — ' + detail : ''))
}

const mk = (o) => Object.assign({
  total: 400, failed: false, turnOpen: false, lastStepKind: '', step: null, tools: null,
  verify: null, events: null, git: null, cwd: 'D:/x', plan: true, goal: null,
  todos: null, model: null, ctx: null,
}, o || {})

// s0..s2 失败（给筛选测试用）；s3..s8 在别的工作区（给范围切换用）
const payload = { sessions: {} }
for (let i = 0; i < N; i += 1) {
  const o = { cwd: i >= 3 && i <= 8 ? 'D:/y' : 'D:/x' }
  if (i < 3) o.failed = true
  payload.sessions['s' + i] = mk(o)
}

const server = await startServer(PORT, payload)
const browser = await launch()
const { page } = await openBoard({
  browser, port: PORT, settle: 1800,
  context: { viewport: { width: 760, height: 640 }, deviceScaleFactor: 1 },
  beforeMount: async (p) => {
    await p.evaluate((a) => {
      localStorage.clear()
      for (const [k, v] of Object.entries({
        expanded: '1', hinted: '1', width: 'full', skin: 'biotech', filter: 'all', showall: '1',
      })) localStorage.setItem('dsh-pitwall:' + k, v)
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
      const byId = {}
      for (let i = 0; i < a.ids.length; i += 1) {
        byId[a.ids[i]] = {
          id: a.ids[i], title: a.titles[i], cwd: i >= 3 && i <= 8 ? 'D:/y' : 'D:/x',
          updatedAt: a.now - i * 60000, blank: false, origin: 'user',
        }
      }
      window.__set(a.ids, byId, new Map())
    }, { ids, titles, now: Date.now() })
  },
})

const bodyState = () => page.evaluate(() => {
  const b = document.querySelector('.dsh-pitwall-body')
  if (!b) return { top: -1, max: -1, rows: -1, firstVisible: false, titles: [], otherCwd: 0 }
  const rows = Array.from(document.querySelectorAll('.dsh-pitwall-row'))
  const br = b.getBoundingClientRect()
  const fr = rows[0] ? rows[0].getBoundingClientRect() : null
  const texts = rows.map((r) => (r.textContent || '').trim())
  return {
    top: Math.round(b.scrollTop),
    max: Math.round(b.scrollHeight - b.clientHeight),
    rows: rows.length,
    firstVisible: fr ? fr.top >= br.top - 1 : false,
    titles: texts.slice(0, 3),
    otherCwd: texts.filter((x) => x.includes('D:/y')).length,
  }
})
const scrollToBottom = async () => {
  // 弱机上「到底」不是一次赋值就完事：字体/皮肤晚到会把 scrollHeight 再撑高 27px
  // （第 165 轮滚动锚点踩过同一个坑），于是 top 读到 275、max 已经是 302。
  // 循环到「连续两次 max 不变、且 top === max」才算真到底。
  let prevMax = -1
  for (let i = 0; i < 8; i += 1) {
    const s = await page.evaluate(() => {
      const b = document.querySelector('.dsh-pitwall-body')
      if (!b) return { top: -1, max: -1 }
      b.scrollTop = b.scrollHeight
      return { top: Math.round(b.scrollTop), max: Math.round(b.scrollHeight - b.clientHeight) }
    })
    if (s.top === s.max && s.max === prevMax) return
    prevMax = s.max
    await page.waitForTimeout(160)
  }
}
const search = async (text) => {
  await page.evaluate((v) => {
    const input = document.querySelector('.dsh-pitwall-search input')
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    setter.call(input, v)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }, text)
  await page.waitForTimeout(480)
}
// 页面上有两个「全部」：一个是范围（本工作区/全部），一个是筛选档 —— 必须按容器取，
// 否则按文字找会点到范围按钮上（第 163 轮踩过：点「全部」筛选其实点到了范围）。
const clickIn = async (scopeSel, prefix) => {
  const ok = await page.evaluate((a) => {
    const root = a.scopeSel === '' ? document : document.querySelector(a.scopeSel)
    if (!root) return false
    const els = Array.from(root.querySelectorAll('button'))
    const hit = els.find((e) => (e.textContent || '').trim().startsWith(a.prefix))
    if (!hit) return false
    hit.click()
    return true
  }, { scopeSel, prefix })
  await page.waitForTimeout(480)
  return ok
}
const clickFilter = (p) => clickIn('.dsh-pitwall-filters', p)
const clickScope = (p) => clickIn('.dsh-pitwall-seg', p)

// ── A 前置：确实能滚 ──
await scrollToBottom()
const A = await bodyState()
check('A1 40 条会话时 body 真能滚（scrollTop 到底后 > 0）', A.top > 100 && A.top === A.max, `top=${A.top} max=${A.max} rows=${A.rows}`)

// ── B 搜索后回顶部 ──
await search('会话 3')
const B = await bodyState()
check('B1 滚到底再搜索 → scrollTop 归零', B.top === 0, `top=${B.top}`)
check('B2 搜索后第一行就在视口里（不是停在尾巴上）', B.firstVisible === true && B.rows > 0 && B.rows < 20, `rows=${B.rows} firstVisible=${B.firstVisible}`)

// ── C 清空搜索后回顶部 ──
await scrollToBottom()
await search('')
const C = await bodyState()
check('C1 清空搜索 → 回到顶部', C.top === 0 && C.rows === A.rows, `top=${C.top} rows=${C.rows}`)

// ── D 换筛选（失败）后回顶部 ──
await scrollToBottom()
const dClicked = await clickFilter('失败')
const D = await bodyState()
check('D1 滚到底再点「失败」→ 回顶部', dClicked === true && D.top === 0, `clicked=${dClicked} top=${D.top}`)
check('D2 筛选真的换了内容（只剩失败那 3 条）', D.rows === 3, `rows=${D.rows} first=${JSON.stringify(D.titles)}`)
await clickFilter('全部')

// ── E 换范围（本工作区）后回顶部 ──
const e0 = await bodyState()
await scrollToBottom()
const eClicked = await clickScope('本工作区')
const E = await bodyState()
check('E1 滚到底再切「本工作区」→ 回顶部', eClicked === true && E.top === 0, `clicked=${eClicked} top=${E.top}`)
check('E2 范围真的换了内容（D:/y 那 6 条被滤掉）', e0.otherCwd > 0 && E.otherCwd === 0, `before=${e0.otherCwd} after=${E.otherCwd}`)
await clickScope('全部')

// ── F 没换内容：轮询刷新（同一批会话、只有数字在变）不许弹回顶部 ──
// 这里直接用 __set 再推一遍数据来模拟某一次轮询落地：行数、顺序都不变，
// 只是 updatedAt/数字变了 —— 这是真机上每 5~20 秒发生一次的常态重渲染。
await scrollToBottom()
const F0 = await bodyState()
await page.evaluate((a) => {
  const byId = {}
  for (let i = 0; i < a.ids.length; i += 1) {
    byId[a.ids[i]] = {
      id: a.ids[i], title: a.titles[i], cwd: i >= 3 && i <= 8 ? 'D:/y' : 'D:/x',
      updatedAt: a.now - i * 60000 - 5000, blank: false, origin: 'user',
    }
  }
  window.__set(a.ids, byId, new Map())
}, { ids, titles, now: Date.now() })
await page.waitForTimeout(700)
const F1 = await bodyState()
// 断的是「没被甩回顶部」，不是「像素级一模一样」：
// 浏览器开着滚动锚定（client.js 里也记着这件事），上面某行高度变一点，
// scrollTop 会被补偿性调整 —— 实测 327 → 302。被回顶部是 0，一眼能分开。
check('F1 轮询重渲染（内容不变）不会把人甩回顶部',
  F0.top > 0 && F1.rows === F0.rows && F1.top > F0.max * 0.5,
  `${F0.top} → ${F1.top}（max ${F0.max}）rows ${F0.rows} → ${F1.rows}`)

// ── G 点「展开」加载更多：增量追加，不许把人甩回顶部 ──
const moreText = await page.evaluate(() => {
  const el = document.querySelector('.dsh-pitwall-more')
  return el ? (el.textContent || '').trim() : ''
})
if (moreText !== '') {
  const before = await bodyState()
  await page.evaluate(() => {
    const el = document.querySelector('.dsh-pitwall-more')
    if (el) el.click()
  })
  await page.waitForTimeout(650)
  const after = await bodyState()
  check('G1 点「展开」追加更多 → 行数变多', after.rows > before.rows, `${before.rows} → ${after.rows}`)
  check('G2 点「展开」不把人弹回顶部（加载更多是接着往下看）', after.top >= before.top - 2, `${before.top} → ${after.top}`)
} else {
  check('G1 展开入口存在（夹具应有多于 14 条）', false, '没找到 .dsh-pitwall-more')
  check('G2 略', false, 'skipped')
}

// ── H 键盘到头尾（Home/End）也要把选中行带进视口 ──
// 同一个滚动容器上的第二个坑：onListKeyDown 只是 el.focus()，行在视口外时
// 靠浏览器默认行为「不保证」滚进来。这条把「按 End 之后最后一行能看见」钉住。
await page.evaluate(() => {
  const b = document.querySelector('.dsh-pitwall-body')
  if (b) b.scrollTop = 0
  const rows = document.querySelectorAll('.dsh-pitwall-row')
  if (rows[0]) rows[0].focus()
})
await page.waitForTimeout(200)
await page.keyboard.press('End')
await page.waitForTimeout(600)
const H = await page.evaluate(() => {
  const b = document.querySelector('.dsh-pitwall-body')
  const rows = Array.from(document.querySelectorAll('.dsh-pitwall-row'))
  const last = rows[rows.length - 1]
  if (!b || !last) return { ok: false, why: 'no body/row' }
  const br = b.getBoundingClientRect()
  const lr = last.getBoundingClientRect()
  const focused = document.activeElement === last
  return { ok: lr.top >= br.top - 1 && lr.bottom <= br.bottom + 1, focused, top: Math.round(b.scrollTop), rowTop: Math.round(lr.top - br.top) }
})
check('H1 按 End 跳到末行后，末行确实滚进了视口', H.ok === true, `focused=${H.focused} scrollTop=${H.top} lastRowTop=${H.rowTop}`)

console.log(bad === 0 ? 'ALL OK' : 'FAILED ' + bad)
await browser.close()
server.close()
process.exit(bad === 0 ? 0 : 1)



