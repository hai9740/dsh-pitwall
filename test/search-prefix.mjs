// 验 @pin / @done 前缀：置顶只出置顶行、完成只出完成行、前缀+关键字同时生效
import { startServer, launch, openBoard, chromium } from './harness.mjs'

const PORT = 8979
if (chromium === undefined || chromium === null) {
  console.log('跳过：本机没有 playwright-core')
  process.exit(0)
}

const server = await startServer(PORT)
const browser = await launch()

const { ctx, page } = await openBoard({
  browser,
  port: PORT,
  settle: 1000,
  beforeMount: async (p) => {
    await p.evaluate(() => {
      localStorage.clear()
      localStorage.setItem('dsh-pitwall:expanded', '1')
      localStorage.setItem('dsh-pitwall:skin', 'biotech')
      localStorage.setItem('dsh-pitwall:demo', 'off')
      localStorage.setItem('dsh-pitwall:fx', 'full')
      localStorage.setItem('dsh-pitwall:fx-manual', '1')
      localStorage.setItem('dsh-pitwall:filter', 'all')
      localStorage.setItem('dsh-pitwall:pinned', JSON.stringify(['p1']))
      const now = Date.now()
      window.__set(['p1', 'd1', 'x1'], {
        p1: { id: 'p1', title: '置顶的活', cwd: 'Documents/车辆管理工作', updatedAt: now - 60000, blank: false, origin: 'user' },
        d1: { id: 'd1', title: '完成的活', cwd: 'Documents/车辆管理工作', updatedAt: now - 120000, blank: false, origin: 'user' },
        x1: { id: 'x1', title: '别的活', cwd: 'Documents/安全监督', updatedAt: now - 180000, blank: false, origin: 'user' },
      }, new Map([['d1', { completionUnread: true }]]))
    })
  },
})

let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? ' — ' + detail : ''))
}

const search = async (q) => {
  await page.evaluate((v) => {
    const i = document.querySelector('input')
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    setter.call(i, v)
    i.dispatchEvent(new Event('input', { bubbles: true }))
  }, q)
  await page.waitForTimeout(450)
  return page.evaluate(() => Array.prototype.map.call(document.querySelectorAll('.dsh-pitwall-row'), (r) => r.textContent.slice(0, 12)))
}

const all = await search('')
const pin = await search('@pin')
const done = await search('@done')
const upper = await search('@PIN')
const doneKw = await search('@done 完成')
const doneNo = await search('@done 别的')
const pinKw = await search('@pin 置顶')
const pinNo = await search('@pin 别的')

console.log('全部 →', JSON.stringify(all))
console.log('@pin →', JSON.stringify(pin))
console.log('@done →', JSON.stringify(done))

check('无前缀：三行都在', all.length === 3, all.length + ' 行')
check('@pin 只出置顶行', pin.length === 1 && pin[0].indexOf('置顶') >= 0, JSON.stringify(pin))
check('@done 只出完成行', done.length === 1 && done[0].indexOf('完成') >= 0, JSON.stringify(done))
check('@pin + 关键字：命中也留', pinKw.length === 1, JSON.stringify(pinKw))
check('@pin + 不匹配关键字：空', pinNo.length === 0, JSON.stringify(pinNo))
check('大写 @PIN 同样生效', upper.length === 1 && upper[0].indexOf('置顶') >= 0, JSON.stringify(upper))
check('@done + 关键字：命中也留', doneKw.length === 1, JSON.stringify(doneKw))
check('@done + 不匹配关键字：空', doneNo.length === 0, JSON.stringify(doneNo))

await ctx.close()
await browser.close()
server.close()
console.log(failed === 0 ? '\n搜索前缀全部生效 ✅' : `\n有 ${failed} 项不生效`)
process.exit(failed === 0 ? 0 : 1)
