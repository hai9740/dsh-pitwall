// 周期导出：本周只含本周完成的会话，本月同理。挂载走共用桩 test/harness.mjs。
import fs from 'node:fs'
import { startServer, launch, openBoard, chromium } from './harness.mjs'

const PORT = 8978
const OUT = (process.env.TEMP || '/tmp') + '/pitwall-export-periods'

if (chromium === undefined || chromium === null) {
  console.log('跳过：本机没有 playwright-core')
  process.exit(1)
}
fs.mkdirSync(OUT, { recursive: true })

const server = await startServer(PORT)
const browser = await launch()

let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? ' — ' + detail : ''))
}

const { ctx, page } = await openBoard({
  browser,
  port: PORT,
  settle: 1000,
  context: { acceptDownloads: true },
  beforeMount: async (p) => {
    await p.evaluate(() => {
      localStorage.clear()
      localStorage.setItem('dsh-pitwall:expanded', '1')
      localStorage.setItem('dsh-pitwall:skin', 'biotech')
      localStorage.setItem('dsh-pitwall:demo', 'off')
      localStorage.setItem('dsh-pitwall:fx', 'full')
      localStorage.setItem('dsh-pitwall:fx-manual', '1')
      localStorage.setItem('dsh-pitwall:filter', 'all')
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 0 }))
      const now = Date.now()
      const day = 86400000
      // ⚠ 跨周期坑：周一 0 点后一小时内，'1 小时前'落在上周，本周导出会空。
      // 取「今天 0 点 + 2 秒」与「now - 1 分钟」里较晚的那个，保证一定在本周/本月内。
      const d0 = new Date(now)
      const todayStart = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate(), 0, 0, 2).getTime()
      const t1 = Math.max(now - 60000, todayStart)
      window.__set(['d1', 'd2'], {
        d1: { id: 'd1', title: '本周完成的活', cwd: 'Documents/车辆管理工作', updatedAt: t1, blank: false, origin: 'user' },
        d2: { id: 'd2', title: '上月完成的活', cwd: 'Documents/车辆管理工作', updatedAt: now - 40 * day, blank: false, origin: 'user' },
      }, new Map([['d1', { completionUnread: true }], ['d2', { completionUnread: true }]]))
    })
  },
})

async function exportBy(label) {
  await page.locator('.dsh-pitwall-head').first().click({ button: 'right' })
  await page.waitForTimeout(250)
  const dlPromise = page.waitForEvent('download', { timeout: 5000 }).catch(() => null)
  await page.evaluate((kw) => {
    const b = Array.prototype.find.call(document.querySelectorAll('.dsh-pitwall-menu button'), (x) => x.textContent.indexOf(kw) >= 0)
    if (b) b.click()
  }, label)
  const dl = await dlPromise
  if (!dl) return null
  const p = OUT + '/' + label + '.csv'
  await dl.saveAs(p)
  const text = fs.readFileSync(p, 'utf8')
  return { text, lines: text.split(/\r?\n/).filter((x) => x !== '') }
}

const week = await exportBy('导出本周完成')
check('本周导出成功', !!week && week.lines.length === 2, week ? week.lines.length + ' 行' : 'no download')
check('本周导出含本周完成的会话', !!week && week.text.indexOf('本周完成的活') >= 0)
check('本周导出不含 40 天前的会话', !!week && week.text.indexOf('上月完成的活') < 0)

const month = await exportBy('导出本月完成')
check('本月导出成功', !!month && month.lines.length === 2, month ? month.lines.length + ' 行' : 'no download')
check('本月导出不含 40 天前的会话', !!month && month.text.indexOf('上月完成的活') < 0)

await ctx.close()
await browser.close()
server.close()
console.log(failed === 0 ? '\n周期导出口径正确 ✅' : `\n有 ${failed} 项不正确`)
process.exit(failed === 0 ? 0 : 1)