// R225 — 先生「鲸鱼标可以保留」：把 R224 随旧亮面删掉的深海鲸鱼水印，用新主题的 link 蓝放回。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 9177
let failed = 0
const check = (name, ok, detail) => { if (!ok) failed += 1; console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : '')) }
const here = path.dirname(fileURLToPath(import.meta.url))
const SRC = fs.readFileSync(path.join(here, '..', 'client.js'), 'utf8')
const ds = SRC.split('\n').filter((l) => l.includes('data-skin="deepseek"') && l.includes('dsh-pitwall-card::before')).join('\n')
check('R225 深海 ::before 有鲸鱼 data SVG（不是旧声呐环）', ds.includes('data:image/svg+xml;base64') && !ds.includes('repeating-radial-gradient'))
check('R225 鲸鱼 fill 改新 link 蓝 #7AAAFF、加浓度 .18', SRC.includes("PHN2ZyBmaWxsPScjN0FBQUZGJyBmaWxsLW9wYWNpdHk9Jy4xOCcg"))

const now = Date.now()
const ids = ['w1', 'w2']; const byId = {}; const sessions = {}
ids.forEach((id, i) => { byId[id] = { id, title: 'R225 鲸鱼标 ' + i, cwd: 'D:/x', updatedAt: now - 60000, origin: 'user' }; sessions[id] = { total: 800, ctx: null, todos: null, events: null, phase: 'idle' } })
const server = await startServer(PORT, { sessions }); const browser = await launch()
const { ctx, page } = await openBoard({ browser, port: PORT, settle: 500, hour: 14, context: { viewport: { width: 760, height: 700 } }, beforeMount: async (p) => {
  await p.evaluate(() => { localStorage.clear(); for (const [k, v] of Object.entries({ expanded: '1', hinted: '1', width: 'full', filter: 'all', showall: '1', skin: 'deepseek', fx: 'full' })) localStorage.setItem('dsh-pitwall:' + k, v); localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 })) })
  await p.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map()), { ids, byId })
} })
await page.waitForTimeout(500)
const whale = await page.evaluate(() => {
  const bg = getComputedStyle(document.querySelector('.dsh-pitwall-card'), '::before').backgroundImage
  const m = bg.match(/base64,([^"\)]+)/)
  const txt = m ? atob(m[1]) : ''
  return { hasData: bg.includes('data:image/svg+xml;base64'), hasLine: bg.includes('linear-gradient'), hasNew: txt.includes("#7AAAFF"), hasOld: txt.includes('#8FA3FF'), op: txt.includes("fill-opacity='.18'"), bg: bg.slice(0, 90) }
})
check('R225 深色卡面 ::before 同时有鲸鱼 + 顶边水线', whale.hasData && whale.hasLine, whale.bg)
check('R225 鲸鱼 SVG 改 new link 蓝、非旧 #8FA3FF', whale.hasNew && !whale.hasOld && whale.op, JSON.stringify({ new: whale.hasNew, old: whale.hasOld, op: whale.op }))
await page.evaluate(() => document.body.removeAttribute('data-ds-dark-theme')); await page.waitForTimeout(400)
const wl = await page.evaluate(() => getComputedStyle(document.querySelector('.dsh-pitwall-card'), '::before').backgroundImage)
check('R225 浅色也保留鲸鱼标', wl.includes('data:image/svg+xml;base64'))
await ctx.close(); await browser.close(); await server.close()
if (failed > 0) { console.log('FAILED ' + failed); process.exit(1) }
console.log('ALL PASS')
