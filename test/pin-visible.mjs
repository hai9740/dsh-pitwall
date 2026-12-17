// 置顶显示（第 162 轮，先生报「部分历史置顶的会话丢失置顶」）
//
// 真 bug：置顶行原来从 `rows`（已被 limit 截成前 14 行）里筛，会话按时间倒序排，
// 历史置顶的老会话本来就落在 14 行之外 → 置顶存着（localStorage 里在）但一行不画。
// 这里守五件事：
//   ① 老会话置顶必须出现在 ★置顶 组（不管它排在第几页）
//   ② 置顶行不能重复出现（不能既在置顶组、又在「更早」里）
//   ③ R209 起满宽列表全量渲染（无「另有 N · 展开」），置顶 3 条 + 其余 37 条 = 40 行都在
//   ④ 置顶 id 已经不在列表里（归档/删掉）时不许崩、不许画空组
//   ⑤ 满 8 条再置顶会顶掉最早的一条 —— 这件事必须说出来，不许悄悄丢
import { startServer, launch, openBoard, contextMenu } from './harness.mjs'

// 端口 9041（port-map.mjs 静态守着不许撞）
const PORT = 9041

let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✅' : '❌') + (ok ? ' ✓ ' : ' ✗ ') + name + (detail ? '  — ' + detail : ''))
}

const N = 40
const ids = []
const titles = []
for (let i = 0; i < N; i += 1) { ids.push('s' + i); titles.push('会话 ' + (i + 1)) }

const boot = async (opts) => {
  const browser = await launch()
  const server = await startServer(PORT, { sessions: [] })
  const out = await openBoard({
    browser,
    port: PORT,
    beforeMount: async (p) => p.evaluate((a) => {
      localStorage.clear()
      const kv = { expanded: '1', hinted: '1', width: a.width, skin: 'biotech', filter: 'all', showall: '1' }
      for (const [k, v] of Object.entries(kv)) localStorage.setItem('dsh-pitwall:' + k, v)
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
      localStorage.setItem('dsh-pitwall:pinned', JSON.stringify(a.pinned))
      const now = Date.now()
      const byId = {}
      for (let i = 0; i < a.ids.length; i += 1) {
        byId[a.ids[i]] = { id: a.ids[i], title: a.titles[i], cwd: 'D:/x', updatedAt: now - i * 60000, blank: false, origin: 'user' }
      }
      window.__current = ''
      window.__set(a.ids, byId, new Map())
    }, { ids, titles, pinned: opts.pinned, width: opts.width || 'full' }),
    settle: opts.settle || 1200,
  })
  return { browser, server, page: out.page }
}

const snapshot = (page) => page.evaluate(() => {
  const groups = Array.prototype.map.call(document.querySelectorAll('.dsh-pitwall-group'), (g) => g.textContent.trim())
  const rowTexts = Array.prototype.map.call(document.querySelectorAll('.dsh-pitwall-row'), (r) => {
    const t = r.querySelector('.dsh-pitwall-title') || r.querySelector('[class*="title"]')
    return (t ? t.textContent : r.textContent).trim()
  })
  // 每行属于哪个组：往上找最近的 group 标题
  const grouped = []
  let current = ''
  const list = document.querySelectorAll('.dsh-pitwall-body > *')
  for (const el of Array.prototype.slice.call(list)) {
    if (el.className && String(el.className).indexOf('-group') >= 0) { current = el.textContent.trim(); continue }
    if (el.className && String(el.className).indexOf('-row') >= 0) {
      const t = el.querySelector('.dsh-pitwall-title') || el.querySelector('[class*="title"]')
      grouped.push({ group: current, title: (t ? t.textContent : el.textContent).trim() })
    }
  }
  const foot = document.querySelector('.dsh-pitwall-foot')
  return { groups, rowTexts, grouped, foot: foot ? foot.textContent : '', mode: (document.querySelector('.dsh-pitwall-card') || {}).getAttribute ? document.querySelector('.dsh-pitwall-card').getAttribute('data-mode') : null }
})

// ── A. 老会话置顶必须被画出来（本 bug 的正身）──────────────────
{
  const { browser, server, page } = await boot({ pinned: ['s35', 's36', 's37'] })
  const s = await snapshot(page)
  const pinGroup = s.groups.find((g) => g.indexOf('置顶') >= 0) || ''
  check('A1 有 ★置顶 组', pinGroup !== '', JSON.stringify(s.groups))
  check('A2 置顶组里有 3 条', /3\s*$/.test(pinGroup), pinGroup)
  const inPin = s.grouped.filter((r) => r.group.indexOf('置顶') >= 0).map((r) => r.title)
  const has = (n) => inPin.some((x) => x.indexOf('会话 ' + n) === 0)
  check('A3 三条老会话都在置顶组里', inPin.length === 3 && has(36) && has(37) && has(38), JSON.stringify(inPin))
  check('A4 置顶组排在最前面', s.grouped.length > 0 && s.grouped[0].group.indexOf('置顶') >= 0, s.grouped[0] ? s.grouped[0].group : 'none')
  // 不重复：置顶那三条不能在「更早」里再出现一次
  const restTitles = s.grouped.filter((r) => r.group.indexOf('置顶') < 0).map((r) => r.title)
  check('A5 置顶行没有在「更早」里重复出现', restTitles.indexOf('会话 36') < 0 && restTitles.indexOf('会话 37') < 0 && restTitles.indexOf('会话 38') < 0, JSON.stringify(restTitles.slice(0, 5)))
  // R209：改成滚动列表后全量渲染：3 条置顶 + 37 条非置顶 = 40 行
  check('A6 全量渲染：3 条置顶 + 37 条非置顶 = 40 行', s.rowTexts.length === 40, String(s.rowTexts.length))
  check('A7 底栏不再有「另有 N · 展开」按钮', !/另有/.test(s.foot), s.foot.replace(/\s+/g, ' '))
  await browser.close(); server.close()
}

// ── B. R209：没有「展开」按钮了——滚到底，置顶不重复、行数不变 ──────
{
  const { browser, server, page } = await boot({ pinned: ['s35', 's36', 's37'] })
  await page.evaluate(() => {
    const box = document.querySelector('.dsh-pitwall-body')
    if (box) box.scrollTop = box.scrollHeight
  })
  await page.waitForTimeout(400)
  const s = await snapshot(page)
  const inPin = s.grouped.filter((r) => r.group.indexOf('置顶') >= 0).map((r) => r.title)
  check('B1 滚到底后置顶仍是 3 条', inPin.length === 3, JSON.stringify(inPin))
  check('B2 滚到底后总行数仍是 40', s.rowTexts.length === 40, String(s.rowTexts.length))
  check('B3 底栏没有「另有 / 展开」按钮', !/另有/.test(s.foot) && !s.foot.includes('展开'), s.foot.replace(/\s+/g, ' '))
  await browser.close(); server.close()
}

// ── C. 置顶 id 已不在列表里：不许崩、不许画空组 ─────────────────
{
  const { browser, server, page } = await boot({ pinned: ['ghost-a', 'ghost-b'] })
  const s = await snapshot(page)
  check('C1 失效置顶不画空组', s.groups.every((g) => g.indexOf('置顶') < 0), JSON.stringify(s.groups))
  check('C2 失效置顶不崩、40 行照常全量渲染', s.rowTexts.length === 40, String(s.rowTexts.length))
  await browser.close(); server.close()
}

// ── D. 窄档（compact）不能被置顶撑着长高 ───────────────────────
{
  const plain = await boot({ pinned: [], width: 'compact' })
  const plainSnap = await snapshot(plain.page)
  const plainCount = plainSnap.rowTexts.length
  await plain.browser.close(); plain.server.close()
  const { browser, server, page } = await boot({ pinned: ['s35', 's36', 's37'], width: 'compact' })
  const s = await snapshot(page)
  check('D1 窄档不出现置顶组', s.groups.every((g) => g.indexOf('置顶') < 0), JSON.stringify(s.groups))
  check('D2 窄档行数和「没有置顶」时一样（置顶不撑高）', s.rowTexts.length === plainCount, s.rowTexts.length + ' vs ' + plainCount)
  await browser.close(); server.close()
}

// ── E. 满 8 条再置顶：必须说出来（不许悄悄丢）───────────────────
{
  const pinned8 = ['s0', 's1', 's2', 's3', 's4', 's5', 's6', 's7']
  const { browser, server, page } = await boot({ pinned: pinned8 })
  await contextMenu(page.locator('.dsh-pitwall-row').last())
  await page.waitForTimeout(250)
  await page.evaluate(() => {
    const b = Array.prototype.find.call(document.querySelectorAll('.dsh-pitwall-menu button'), (x) => x.textContent.indexOf('置顶这条') >= 0)
    if (b) b.click()
  })
  await page.waitForTimeout(350)
  const r = await page.evaluate(() => ({
    undo: (document.querySelector('.dsh-pitwall-undo') || {}).textContent || '',
    ls: JSON.parse(localStorage.getItem('dsh-pitwall:pinned') || '[]'),
  }))
  const added = r.ls.filter((x) => pinned8.indexOf(x) < 0)
  const dropped = pinned8.filter((x) => r.ls.indexOf(x) < 0)
  check('E1 满 8 条时底栏说清「满 8 条」', r.undo.indexOf('满 8 条') >= 0, r.undo)
  check('E2 仍然只存 8 条（顶掉最早的一条）', r.ls.length === 8, JSON.stringify(r.ls))
  // 置顶是「新的插到最前」，所以满额时被顶掉的是数组最后那个（最早置顶的）
  const oldest = pinned8[pinned8.length - 1]
  check('E3 恰好多一条新的、只少最早置顶的那条', added.length === 1 && dropped.length === 1 && dropped[0] === oldest, 'added ' + JSON.stringify(added) + ' / dropped ' + JSON.stringify(dropped))
  await browser.close(); server.close()
}

// ── F. 没满时不吓唬人 ─────────────────────────────────────────
{
  const { browser, server, page } = await boot({ pinned: ['s1', 's2'] })
  await contextMenu(page.locator('.dsh-pitwall-row').last())
  await page.waitForTimeout(250)
  await page.evaluate(() => {
    const b = Array.prototype.find.call(document.querySelectorAll('.dsh-pitwall-menu button'), (x) => x.textContent.indexOf('置顶这条') >= 0)
    if (b) b.click()
  })
  await page.waitForTimeout(350)
  const undo = await page.evaluate(() => (document.querySelector('.dsh-pitwall-undo') || {}).textContent || '')
  check('F1 没满时说「已置顶」、不提满额', undo.indexOf('已置顶') >= 0 && undo.indexOf('满 8 条') < 0, undo)
  await browser.close(); server.close()
}

console.log(failed === 0 ? '全部通过' : ('有 ' + failed + ' 条没过'))
process.exit(failed === 0 ? 0 : 1)
