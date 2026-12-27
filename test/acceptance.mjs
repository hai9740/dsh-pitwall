// 使用验收九步：展开 → 搜索 → 切档 → 置顶 → 隐藏撤销 → 快捷键。挂载走共用桩 test/harness.mjs。
import { startServer, launch, openBoard, chromium, contextMenu } from './harness.mjs'

const PORT = 8970

if (chromium === undefined || chromium === null) {
  console.log('跳过：本机没有 playwright-core')
  process.exit(1)
}

const server = await startServer(PORT)
const browser = await launch()

const { ctx, page } = await openBoard({
  browser,
  port: PORT,
  settle: 1000,
  beforeMount: async (p) => {
    await p.addStyleTag({ content: '.dsh-pitwall-body{max-height:260px}' })
    await p.evaluate(() => {
      localStorage.clear()
      localStorage.setItem('dsh-pitwall:expanded', '1')
      localStorage.setItem('dsh-pitwall:skin', 'biotech')
      localStorage.setItem('dsh-pitwall:demo', 'off')
      localStorage.setItem('dsh-pitwall:fx', 'full')
      localStorage.setItem('dsh-pitwall:fx-manual', '1')
      localStorage.setItem('dsh-pitwall:filter', 'all')
      localStorage.setItem('dsh-pitwall:showmore', '1')
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 0 }))
      const now = Date.now()
      const ids = []
      const byId = {}
      const status = new Map()
      for (let i = 0; i < 8; i += 1) {
        const id = 'a' + i
        ids.push(id)
        byId[id] = { id, title: '会话 ' + (i + 1) + (i === 2 ? ' 车辆台账' : ''), cwd: 'Documents/车辆管理工作', updatedAt: now - (i + 1) * 60000, blank: false, origin: 'user' }
        if (i < 2) status.set(id, { pendingInteraction: { kind: 'approval' } })
        else if (i < 5) status.set(id, { running: true })
      }
      window.__set(ids, byId, status)
    })
  },
})

const out = []

// 01 展开
const s1 = await page.evaluate(() => ({
  rows: document.querySelectorAll('.dsh-pitwall-row').length,
  groups: document.querySelectorAll('.dsh-pitwall-group').length,
  chips: Array.prototype.map.call(document.querySelectorAll('.dsh-pitwall-filters button'), (b) => b.textContent.trim()),
  placeholder: (document.querySelector('.dsh-pitwall-search input') || {}).placeholder || '',
}))
out.push(['01 展开', s1.rows > 0 && s1.groups >= 2 && s1.chips.length === 4 && s1.placeholder.indexOf('@pin') >= 0, s1.rows + ' 行 / ' + s1.groups + ' 组 / 提示 ' + (s1.placeholder.indexOf('@pin') >= 0 ? '含 @pin' : '缺 @pin')])

// 02 搜索（默认「全部」档）
await page.evaluate(() => {
  const i = document.querySelector('input')
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setter.call(i, '台账')
  i.dispatchEvent(new Event('input', { bubbles: true }))
})
await page.waitForTimeout(500)
const s2 = await page.evaluate(() => ({
  rows: document.querySelectorAll('.dsh-pitwall-row').length,
  marks: document.querySelectorAll('.dsh-pitwall-hit').length,
}))
out.push(['02 搜索「台账」', s2.rows === 1 && s2.marks >= 1, s2.rows + ' 条 / 高亮 ' + s2.marks])

// 03 清空 → 切「等我」
await page.evaluate(() => {
  const i = document.querySelector('input')
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setter.call(i, '')
  i.dispatchEvent(new Event('input', { bubbles: true }))
})
await page.waitForTimeout(400)
await page.evaluate(() => {
  const b = Array.prototype.find.call(document.querySelectorAll('.dsh-pitwall-filters button'), (x) => x.textContent.indexOf('等我') >= 0)
  if (b) b.click()
})
await page.waitForTimeout(500)
const s3 = await page.evaluate(() => ({
  rows: document.querySelectorAll('.dsh-pitwall-row').length,
  on: Array.prototype.filter.call(document.querySelectorAll('.dsh-pitwall-filters button'), (b) => b.getAttribute('data-on') === '1').map((b) => b.textContent.trim()),
}))
out.push(['03 切「等我」', s3.rows === 2, s3.rows + ' 条，选中 ' + JSON.stringify(s3.on)])

// 04 回「全部」→ 右键置顶
await page.evaluate(() => {
  const b = Array.prototype.find.call(document.querySelectorAll('.dsh-pitwall-filters button'), (x) => x.textContent.indexOf('全部') >= 0)
  if (b) b.click()
})
await page.waitForTimeout(400)
await contextMenu(page.locator('.dsh-pitwall-row').first())
await page.waitForTimeout(250)
await page.evaluate(() => {
  const b = Array.prototype.find.call(document.querySelectorAll('.dsh-pitwall-menu button'), (x) => x.textContent.indexOf('置顶') >= 0)
  if (b) b.click()
})
await page.waitForTimeout(500)
const s4 = await page.evaluate(() => ({
  group: (document.querySelector('.dsh-pitwall-group') || {}).textContent || '',
  pinned: localStorage.getItem('dsh-pitwall:pinned'),
}))
out.push(['04 右键置顶', s4.group.indexOf('置顶') >= 0 && s4.pinned !== null, '首组「' + s4.group.trim() + '」落盘 ' + s4.pinned])

// 05 隐藏 → 撤销
  // 行数现在按高度封顶：隐藏一行后下一行会补位，总行数不变。
  // 所以不能再用「行数变多」判撤销，得盯住「被隐藏的那一行标题」。
  const hideTarget = await page.evaluate(() => {
    const rows = document.querySelectorAll('.dsh-pitwall-row')
    const last = rows[rows.length - 1]
    return last ? (last.querySelector('.dsh-pitwall-ttl') || {}).textContent || '' : ''
  })
await contextMenu(page.locator('.dsh-pitwall-row').last())
await page.waitForTimeout(250)
await page.evaluate(() => {
  const b = Array.prototype.find.call(document.querySelectorAll('.dsh-pitwall-menu button'), (x) => x.textContent.trim() === '隐藏这条')
  if (b) b.click()
})
await page.waitForTimeout(400)
  const s5a = await page.evaluate(() => ({ rows: document.querySelectorAll('.dsh-pitwall-row').length, undo: (document.querySelector('.dsh-pitwall-undo') || {}).textContent || null, titles: Array.prototype.map.call(document.querySelectorAll('.dsh-pitwall-ttl'), (x) => x.textContent) }))
await page.evaluate(() => { const b = document.querySelector('.dsh-pitwall-undo'); if (b) b.click() })
await page.waitForTimeout(400)
  const s5b = await page.evaluate(() => ({
    rows: document.querySelectorAll('.dsh-pitwall-row').length,
    undo: (document.querySelector('.dsh-pitwall-undo') || {}).textContent || null,
    titles: Array.prototype.map.call(document.querySelectorAll('.dsh-pitwall-ttl'), (x) => x.textContent),
  }))
  out.push(['05 隐藏→撤销', !!s5a.undo && !!hideTarget && s5a.titles.indexOf(hideTarget) < 0 && s5b.titles.indexOf(hideTarget) >= 0 && s5b.undo === null, '隐藏「' + hideTarget + '」→ 撤销后回来，行数 ' + s5a.rows + '→' + s5b.rows])

// 07 动画总量：装饰动画必须有限额，否则 10 条会话能挂出几十个动画（弱机会掉帧）。
// 这条是「限额真的生效」的渲染层证据——之前出现过限额写了但没生效。
// R272：R268 提醒脉冲（≤3 行）+ R271 等待鲸鱼加入后，本案（full/biotech、2 等 3 跑）实测 40 个；
// 总量上限从 30 放到 50（无限动画单项仍由 meta.mjs 守 ≤3）。
const s7 = await page.evaluate(() => {
  // 必须取**可见的**那个 node：querySelector 命中的是 rail（data-active="0"、
  // 里面没有 card、只有 7 个动画），真正该量的 card 在可见那个 node 里（25 个）。
  // 取错元素时「动画总量 ≤50」这条限额从来没在 card 上验过。
  const node = document.querySelector('.dsh-pitwall-node[data-active="1"]') ||
    document.querySelector('.dsh-pitwall-node')
  if (!node || !node.getAnimations) return { total: -1 }
  const all = node.getAnimations({ subtree: true })
  return {
    total: all.length,
    loop: document.querySelectorAll('.bio-burst-loop').length,
    hot: document.querySelectorAll('.bio-unread[data-hot="1"]').length,
    unread: document.querySelectorAll('.bio-unread').length,
    beam: document.querySelectorAll('.bio-rowbeam').length,
  }
})
out.push(['07 动画总量', s7.total > 0 && s7.total <= 50, '共 ' + s7.total + ' 个（循环 ' + s7.loop + ' / 呼吸 ' + s7.hot + '/' + s7.unread + ' / 走光 ' + s7.beam + '）'])

// 06 快捷键
await page.keyboard.press('Shift+Slash')
await page.waitForTimeout(400)
const s6 = await page.evaluate(() => document.querySelectorAll('.dsh-pitwall-keys-row').length)
await page.keyboard.press('Escape')
out.push(['06 按 ?', s6 === 8, s6 + ' 条'])

// 07 布局体检：单点功能全绿不等于整体没坏。
// 底栏就是被一轮一轮加段位顶到第三行的（78px），而当时没有任何断言会红。
const layout = await page.evaluate(() => {
  const head = document.querySelector('.dsh-pitwall-head')
  const foot = document.querySelector('.dsh-pitwall-foot')
  const card = document.querySelector('.dsh-pitwall-card')
  const over = (el) => (el ? el.scrollWidth > el.clientWidth + 2 : false)
  return {
    headOver: over(head),
    footOver: over(foot),
    footH: foot ? Math.round(foot.getBoundingClientRect().height) : 0,
    cardH: card ? Math.round(card.getBoundingClientRect().height) : 0,
  }
})
out.push(['08 布局不溢出', layout.headOver === false && layout.footOver === false,
  '表头' + (layout.headOver ? '溢出' : 'ok') + ' / 底栏' + (layout.footOver ? '溢出' : 'ok')])
out.push(['09 底栏不超两行', layout.footH > 0 && layout.footH <= 70,
  '底栏 ' + layout.footH + 'px（两行上限 70）'])

for (const [name, ok, detail] of out) {
  console.log((ok ? '✓' : '✗') + ' ' + name.padEnd(14) + ' — ' + detail)
}
const failed = out.filter((x) => x[1] === false).length

await ctx.close()
await browser.close()
server.close()
console.log(failed === 0 ? '\n使用验收九步全部通过 ✅' : `\n有 ${failed} 步未通过`)
process.exit(failed === 0 ? 0 : 1)
