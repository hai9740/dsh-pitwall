// 评审探针 4：两件事
//  A) 待批准行的「复制完整信息」到底复制到什么（验证「完整文本在右键复制里」这句）
//  B) 搜索态下，命中标记与「待批准」谁把谁挤掉（第 27 轮按 tone 排序，idhit 的 tone 非空）
import { startServer, launch, openBoard } from '../../test/harness.mjs'

const PORT = 8993

const server = await startServer(PORT, {
  sessions: {
    ap1: {
      total: 12000, failed: false, turnOpen: true, lastStepKind: '', step: null, tools: null,
      verify: null, events: null, git: null, cwd: 'D:/Documents/车辆管理工作/月度报表', plan: false, goal: null, todos: null, model: null, ctx: null,
    },
    rn1: {
      total: 9000, failed: false, turnOpen: true, lastStepKind: '', step: null, tools: null,
      verify: null, events: null, git: null, cwd: 'D:/x/run', plan: false, goal: null, todos: null, model: null, ctx: null,
    },
  },
})
const browser = await launch()
const { ctx, page } = await openBoard({
  browser, port: PORT, settle: 1700, hour: 14,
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
      window.__copied = []
      try {
        Object.defineProperty(navigator, 'clipboard', {
          configurable: true,
          value: { writeText: (t) => { window.__copied.push(t); return Promise.resolve() } },
        })
      } catch (e) {}
      document.execCommand = function (cmd) {
        if (cmd === 'copy') {
          const a = document.activeElement
          window.__copied.push('EXEC:' + (a && typeof a.value === 'string' ? a.value : ''))
          return true
        }
        return false
      }
      window.fetch = () => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true }) })
      const n = Date.now()
      window.__set(['ap1', 'rn1'], {
        ap1: { id: 'ap1', title: '发布构建', cwd: 'D:/Documents/车辆管理工作/月度报表', updatedAt: n, blank: false, origin: 'user' },
        rn1: { id: 'rn1', title: '在跑的', cwd: 'D:/x/run', updatedAt: n - 2000, blank: false, origin: 'user' },
      }, new Map([
        ['ap1', { running: true, pendingInteraction: {
          kind: 'approval', key: 'k1', toolName: 'Bash',
          displayReason: { zh: '删除 6 个包内 147 个文件，然后发布到 npm' },
          get answerable() { return true }, answer() { return Promise.resolve() },
        } }],
        ['rn1', { running: true }],
      ]))
    })
  },
})
await page.waitForTimeout(1400)

const subOf = () => page.evaluate(() => Array.prototype.map.call(document.querySelectorAll('.dsh-pitwall-row'), (r) => ({
  t: (r.querySelector('.dsh-pitwall-ttl') || {}).textContent || '',
  sub: (r.querySelector('.dsh-pitwall-sub') || {}).textContent || '',
  subTitle: (() => { const s = r.querySelector('.dsh-pitwall-sub'); return s ? s.getAttribute('title') : null })(),
  aria: r.getAttribute('aria-label'),
})))

console.log('【A-1】搜索前的两行')
console.log(JSON.stringify(await subOf(), null, 1))

// 对「发布构建」这一行右键 → 点「复制完整信息」
const copyOut = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.dsh-pitwall-row')]
  const row = rows.find((r) => ((r.querySelector('.dsh-pitwall-ttl') || {}).textContent || '') === '发布构建')
  if (!row) return { err: 'row not found' }
  row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 40 }))
  return { ok: true }
})
await page.waitForTimeout(250)
const menuDump = await page.evaluate(() => {
  const all = [...document.querySelectorAll('body *')]
  const leaf = all.filter((el) => el.tagName !== 'SCRIPT' && el.tagName !== 'STYLE' && el.offsetParent !== null
    && el.children.length === 0 && (el.textContent || '').indexOf('复制完整信息') >= 0)[0]
  if (!leaf) return { found: false }
  const chain = []
  let cur = leaf
  for (let i = 0; i < 4 && cur; i += 1) {
    chain.push({ tag: cur.tagName, cls: cur.className && cur.className.toString ? cur.className.toString().slice(0, 70) : '' })
    cur = cur.parentElement
  }
  return { found: true, chain }
})
console.log('\n【A-2】菜单项结构: ' + JSON.stringify(menuDump))
const clicked = await page.evaluate(() => {
  const all = [...document.querySelectorAll('body *')]
  const leaf = all.filter((el) => el.tagName !== 'SCRIPT' && el.tagName !== 'STYLE' && el.offsetParent !== null
    && el.children.length === 0 && (el.textContent || '').indexOf('复制完整信息') >= 0)[0]
  if (!leaf) return { clicked: false }
  leaf.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  return { clicked: true }
})
await page.waitForTimeout(400)
const copied = await page.evaluate(() => window.__copied || [])
console.log('\n【A-2】右键复制：clicked=' + JSON.stringify(clicked))
console.log('复制出去的内容:')
for (const c of copied) console.log('  ---\n' + c + '\n  ---')

// 搜索：只命中目录（车辆）
await page.evaluate(() => {
  const i = document.querySelector('input')
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setter.call(i, '车辆')
  i.dispatchEvent(new Event('input', { bubbles: true }))
})
await page.waitForTimeout(600)
console.log('\n【B】搜索「车辆」（只命中 ap1 的目录）后的副标题')
const after = await subOf()
console.log(JSON.stringify(after, null, 1))
const ap = after.find((x) => x.t === '发布构建')
console.log('  → 还看得见「待批准」吗: ' + (ap && ap.sub.indexOf('待批准') >= 0))
console.log('  → 还看得见「要批什么」吗: ' + (ap && (ap.sub.indexOf('删除') >= 0 || ap.sub.indexOf('147') >= 0)))

await page.screenshot({ path: 'D:/Documents/deepseek-harness/default-workspace/dsh-pitwall-src/_scratch/pitwall-review-r3/search-wait.png' })
await ctx.close()
await browser.close()
server.close()
