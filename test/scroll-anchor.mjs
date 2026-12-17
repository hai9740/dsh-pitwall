// 第 164 轮：滚动容器的第二个坑 —— 「正在读的那一行被新数据顶走」
//
// 起因（先复现后修）：第 161 轮把列表交给滚动条后，同一内容里轮询来了一条新会话、
// 它排在最前面，于是下面所有行整体下移一行；视口位置（scrollTop）却不动，
// 结果用户正在读的那一行跳走。实测：scrollTop 150 时看「会话 3」（在视口顶部，
// top = −27），来一条新的会话，顶部变成「会话 2」，整块位移 48px。
//
// 浏览器本来会做滚动锚定，但第 46 轮的位移动画要求 `overflow-anchor: none`
// （client.js 的 CSS 段里），所以锚点得自己记：scroll 时存「顶部第一条可见行的
// id + 相对偏移」，行集变了就按差值把 scrollTop 补回去。
//
// 两条相反的纪律一起守：
//   · 同内容、行集变了（轮询新增）→ 视野不许动
//   · 换内容（搜索 / 筛选 / 形态）→ 必须回顶部（第 163 轮的结论，别改回去）
//   · 本来就在顶部 → 不补（用户要看到新东西进来）
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 9065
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

const payload = { sessions: {} }
for (let i = 0; i < N; i += 1) {
  const o = {}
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
          id: a.ids[i], title: a.titles[i], cwd: 'D:/x',
          updatedAt: a.now - i * 60000, blank: false, origin: 'user',
        }
      }
      window.__set(a.ids, byId, new Map())
    }, { ids, titles, now: Date.now() })
  },
})

// 视口状态：scrollTop、可滚量、以及「顶部第一条可见行」的 id 与相对偏移
const st = () => page.evaluate(() => {
  const b = document.querySelector('.dsh-pitwall-body')
  if (!b) return { top: -1, max: -1, rows: -1, id: '', off: 0, first: '', texts: [] }
  const rows = Array.from(document.querySelectorAll('.dsh-pitwall-row'))
  const br = b.getBoundingClientRect()
  let hit = null
  for (const r of rows) {
    const rr = r.getBoundingClientRect()
    // off 用「布局位置 − scrollTop」：行的重排是 transform 过渡做的，rect 在动画途中会把位移算进去
    // （机器一忙实测差 6~27px）；布局口径不受动画影响，才是「视野有没有钉住」的真值。
    if (rr.bottom > br.top + 2) { hit = { id: r.getAttribute('data-rowid') || '', off: Math.round(r.offsetTop - b.scrollTop), text: (r.textContent || '').trim() }; break }
  }
  return {
    top: Math.round(b.scrollTop),
    max: Math.round(b.scrollHeight - b.clientHeight),
    rows: rows.length,
    id: hit ? hit.id : '',
    off: hit ? hit.off : 0,
    first: hit ? hit.text : '',
    texts: rows.slice(0, 3).map((r) => (r.textContent || '').trim()),
  }
})
// 某一行现在的相对偏移（不在列表里返回 null）。判「视野有没有动」必须按 id 量这一行，
// 不能用「第一条可见行」——新行插在它上面时会露出半截，那时「第一条可见行」就换人了。
const posOf = async (id) => page.evaluate((rid) => {
  const b = document.querySelector('.dsh-pitwall-body')
  const r = document.querySelector('.dsh-pitwall-row[data-rowid="' + rid + '"]')
  if (b === null || b === undefined || r === null || r === undefined) return null
  return Math.round(r.offsetTop - b.scrollTop)
}, id)
// 等滚动真的停下来：全量测试并行时机器很忙，固定 800ms 有时会量在
// 「React 已经提交、但滚动补偿还没写完」的中间态（第 170 轮全量里 A4/A6 偶发红，
// 单跑三次全绿）。判据不是「等够久」，而是「连续两次采样 top/rows/max 都不变」。
const settleScroll = async () => {
  let prev = ''
  for (let i = 0; i < 40; i += 1) {
    const s = await page.evaluate(() => {
      const b = document.querySelector('.dsh-pitwall-body')
      if (b === null || b === undefined) return 'none'
      return Math.round(b.scrollTop) + '/' + Math.round(b.scrollHeight) + '/' + document.querySelectorAll('.dsh-pitwall-row').length
    })
    if (s === prev) return
    prev = s
    await page.waitForTimeout(120)
  }
}
const setTop = async (v) => {  await page.evaluate((t) => {
    const b = document.querySelector('.dsh-pitwall-body')
    if (b) b.scrollTop = t
  }, v)
  await page.waitForTimeout(320)
  await settleScroll()
}
// 往列表里插新会话（模拟轮询发现「刚到的」）：新会话时间最新 → 排最前
const live = []
const push = async (extra) => {
  for (const x of extra) live.push(x)
  await page.evaluate((a) => {
    const byId = {}
    for (let i = 0; i < a.ids.length; i += 1) {
      byId[a.ids[i]] = {
        id: a.ids[i], title: a.titles[i], cwd: 'D:/x',
        updatedAt: a.now - i * 60000, blank: false, origin: 'user',
      }
    }
    const all = a.ids.slice()
    for (const x of a.live) {
      byId[x.id] = { id: x.id, title: x.title, cwd: 'D:/x', updatedAt: a.now + x.dt, blank: false, origin: 'user' }
      all.push(x.id)
    }
    window.__set(all, byId, new Map())
  }, { ids, titles, live, now: Date.now() })
  await page.waitForTimeout(800)
  await settleScroll()
}
const search = async (text) => {
  await page.evaluate((v) => {
    const input = document.querySelector('.dsh-pitwall-search input')
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    setter.call(input, v)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }, text)
  await page.waitForTimeout(520)
}
const clickFilter = async (prefix) => {
  const ok = await page.evaluate((p) => {
    const root = document.querySelector('.dsh-pitwall-filters')
    if (!root) return false
    const hit = Array.from(root.querySelectorAll('button')).find((e) => (e.textContent || '').trim().startsWith(p))
    if (!hit) return false
    hit.click()
    return true
  }, prefix)
  await page.waitForTimeout(520)
  return ok
}

// ── A 滚到中间（看的是 idle 那几行），来一条新会话插在它上面：视野必须钉住 ──
// 为什么滚到 180 而不是 150：s0..s2 是「失败」档，排序时永远在最前；新会话是 idle 档，
// 插在 idle 档的最前面 —— 只有把视野落在 idle 档里，新行才是「插在眼前这条上面」。
// （第 164 轮实测过的坑：视野停在失败行上时，新行落在它下面，根本不构成顶走。）
await setTop(180)
const A = await st()
check('A1 40 条会话时能滚到半截（scrollTop>0 且没到底）',
  A.top > 40 && A.top < A.max, `top=${A.top} max=${A.max} rows=${A.rows}`)
check('A2 视野顶部那一条是 idle 行（不是最前面那三条失败）', A.id !== '' && A.id !== 's0' && A.id !== 's1' && A.id !== 's2',
  `id=${A.id} first=${A.first.slice(0, 8)}`)
await push([{ id: 'fresh1', title: '刚到的会话甲', dt: 9000 }])
const A2 = await st()
// R209：满宽改滚动列表全量渲染后，新会话进来是「+1 行」，不再把最后一条挤出 14 行上限
check('A3 新会话插到最前 → 行数 +1、可滚量跟着变大（全量渲染，不再挤掉最后一条）',
  A2.rows === A.rows + 1 && A2.max > A.max, `rows ${A.rows}→${A2.rows} max ${A.max}→${A2.max}`)
check('A4 视野钉住了：原来那条还在列表里、相对偏移没变（±2px 内）',
  (await posOf(A.id)) !== null && Math.abs((await posOf(A.id)) - A.off) <= 2,
  `${A.id} ${A.off} → ${await posOf(A.id)}`)
check('A5 新会话确实插在锚点上面（这条测的是真场景，不是空转）',
  (await posOf('fresh1')) !== null && (await posOf('fresh1')) < (await posOf(A.id)),
  `fresh1@${await posOf('fresh1')} vs ${A.id}@${await posOf(A.id)}`)
check('A6 scrollTop 被补了正好一行的量（说明是按差值补的，不是瞎跳）',
  A2.top - A.top >= 30 && A2.top - A.top <= 60, `${A.top} → ${A2.top}（Δ${A2.top - A.top}）`)
check('A7 新会话真的进了列表（不是靠没刷新糊过去）',
  A2.texts.some((x) => x.indexOf('刚到的会话甲') === 0) || A2.id === 'fresh1' ||
  (await page.evaluate(() => Array.from(document.querySelectorAll('.dsh-pitwall-row')).some((r) => (r.textContent || '').indexOf('刚到的会话甲') === 0))),
  JSON.stringify(A2.texts.map((x) => x.slice(0, 8))))

// ── B 本来就在顶部：不补，新东西自己进视口 ──
await setTop(0)
const B0 = await st()
await push([{ id: 'fresh2', title: '刚到的会话乙', dt: 8000 }])
const B = await st()
check('B1 在顶部时来新会话 → scrollTop 仍是 0（不许把人往下推）',
  B0.top === 0 && B.top === 0, `${B0.top} → ${B.top}`)
const bVisible = await page.evaluate(() => {
  const b = document.querySelector('.dsh-pitwall-body')
  const br = b.getBoundingClientRect()
  return Array.from(document.querySelectorAll('.dsh-pitwall-row')).some((r) => {
    const rr = r.getBoundingClientRect()
    return (r.textContent || '').indexOf('刚到的会话乙') === 0 && rr.bottom > br.top && rr.top < br.bottom
  })
})
check('B2 新会话真的落在视口里（不用滚动就看得见）', bVisible === true, `visible=${bVisible}`)

// ── C 第 163 轮的纪律不许退化：换内容必须回顶部 ──
await setTop(150)
const C0 = await st()
await search('会话 3')
const C = await st()
check('C1 滚到半截再搜索 → 回顶部', C0.top > 40 && C.top === 0, `${C0.top} → ${C.top}`)
await setTop(0)
await search('')
await setTop(150)
const dClicked = await clickFilter('失败')
const D = await st()
check('D1 滚到半截再换筛选 → 回顶部', dClicked === true && D.top === 0, `clicked=${dClicked} top=${D.top}`)
check('D2 筛选真换内容（只剩 3 条失败）', D.rows === 3, `rows=${D.rows}`)
await clickFilter('全部')

// ── E 窄档（compact 不滚）不受影响：不报错、不出现负偏移 ──
await page.evaluate(() => {
  localStorage.setItem('dsh-pitwall:width', 'compact')
  window.dispatchEvent(new Event('resize'))
})
await page.waitForTimeout(700)
const E = await st()
check('E1 切到窄档不崩、行还在、scrollTop 不为负', E.rows > 0 && E.top >= 0, `rows=${E.rows} top=${E.top} max=${E.max}`)
await page.evaluate(() => {
  localStorage.setItem('dsh-pitwall:width', 'full')
  window.dispatchEvent(new Event('resize'))
})
await page.waitForTimeout(700)

// ── F 视野那一行被挤出列表时不许崩（锚点找不到就安静放弃） ──
await setTop(200)
const F0 = await st()
for (let i = 0; i < 3; i += 1) {
  await push([{ id: 'extra' + i, title: '陆续到达' + i, dt: 7000 - i }])
}
const F = await st()
// R209：全量渲染后 max 变大（不再是 14 行的小列表），判据改成「仍在原位附近、没被甩回顶部」
check('F1 连续来三条新会话后仍然可用（行在、scrollTop 合法、没被甩回顶部）',
  F.rows > 0 && F.top >= 0 && F.top <= F.max && F.top >= F0.top - 2,
  `${F0.top} → ${F.top}（max ${F.max}）rows=${F.rows}`)

console.log(bad === 0 ? '\n全部通过' : '\n有 ' + bad + ' 条没过')
await browser.close()
server.close()
process.exit(bad === 0 ? 0 : 1)
