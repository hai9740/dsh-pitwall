// R193：视觉/无障碍回归——浅色失败行、浅色完成行、紧凑档、标题与菜单命中区、搜索焦点、列表语义。
// 判据全部读真实 DOM 与截图像素，不读声明值。
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 9037
const now = Date.now()
const ROWS = [
  { id: 's1', title: '失败的会话', cwd: 'D:/x/a', updatedAt: now, blank: false, origin: 'user' },
  { id: 's2', title: '完成的会话', cwd: 'D:/x/b', updatedAt: now - 60000, blank: false, origin: 'user' },
  { id: 's3', title: '空闲的会话', cwd: 'D:/x/c', updatedAt: now - 120000, blank: false, origin: 'user' },
  { id: 's4', title: '前天的会话', cwd: 'D:/x/d', updatedAt: now - 3 * 86400000, blank: false, origin: 'user' },
]
const mk = (o) => Object.assign({ total: 1000, failed: false, turnOpen: false, lastStepKind: '', step: null, tools: null, verify: null, events: null, git: null, cwd: 'D:/x', plan: false, goal: null, todos: null, model: null, ctx: null }, o || {})
const sessions = {}, byId = {}, ids = []
ROWS.forEach((r) => { ids.push(r.id); sessions[r.id] = mk({ model: { provider: 'magpie', model: 'deepseek/deepseek-v4.1' } }); byId[r.id] = r })

let failed = 0, total = 0
const check = (name, ok, detail) => { total += 1; if (!ok) failed += 1; console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : '')) }
const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }
const lum = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2])
const cr = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
const parse = (s) => { const m = String(s).match(/rgba?\(([^)]+)\)/); return m ? m[1].split(',').slice(0, 3).map(Number) : null }
async function pixel(page, x, y) {
  const buf = await page.screenshot({ clip: { x: Math.round(x), y: Math.round(y), width: 1, height: 1 } })
  return await page.evaluate(async (b64) => {
    const r = await fetch('data:image/png;base64,' + b64); const bmp = await createImageBitmap(await r.blob())
    const c = document.createElement('canvas'); c.width = 1; c.height = 1
    const g = c.getContext('2d'); g.drawImage(bmp, 0, 0)
    const d = g.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2]]
  }, buf.toString('base64'))
}

const server = await startServer(PORT, { sessions })
const browser = await launch()
async function openSkin(skin) {
  const { ctx, page } = await openBoard({ browser, port: PORT, settle: 1200, context: { viewport: { width: 760, height: 760 }, deviceScaleFactor: 2 },
    beforeMount: async (p) => p.evaluate(({ ids, byId, skin }) => {
      localStorage.clear()
      for (const [k, v] of Object.entries({ expanded: '1', hinted: '1', width: 'full', skin, filter: 'all', showall: '1', density: 'compact' })) localStorage.setItem('dsh-pitwall:' + k, v)
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
      window.__set(ids, byId, new Map())
    }, { ids, byId, skin }) })
  await page.waitForTimeout(600)
  // 颜色断言只量最终值：慢组并发时 250ms 内还在 color 过渡里，会读到上一帧的深色。
  await page.addStyleTag({ content: '*{transition-duration:0s!important;animation:none!important}' })
  await page.evaluate(() => {
    document.body.removeAttribute('data-ds-dark-theme')
    document.documentElement.style.colorScheme = 'light'
    const rows = [...document.querySelectorAll('.dsh-pitwall-row')]
    rows[0].setAttribute('data-phase', 'fail')
    rows[1].setAttribute('data-phase', 'done')
  })
  await page.waitForTimeout(250)
  const rows = await page.evaluate(() => [...document.querySelectorAll('.dsh-pitwall-row')].map((r) => {
    const t = r.querySelector('.dsh-pitwall-ttl'); const rr = r.getBoundingClientRect()
    return { phase: r.getAttribute('data-phase'), h: rr.height, pad: getComputedStyle(r).padding, title: getComputedStyle(t).color, right: rr.right, cy: rr.top + rr.height / 2 }
  }))
  const failRow = rows.find((r) => r.phase === 'fail'), doneRow = rows.find((r) => r.phase === 'done')
  const fb = await pixel(page, failRow.right - 3, failRow.cy), db = await pixel(page, doneRow.right - 3, doneRow.cy)
  return { ctx, page, rows, failRow, doneRow, fb, db }
}
try {
  const cyber = await openSkin('cyber')
  check('浅色 cyber 失败行是浅底不是深底', lum(cyber.fb) > 0.75, `rgb(${cyber.fb.join(',')}) lum=${lum(cyber.fb).toFixed(2)}`)
  check('浅色 cyber 失败行标题 ≥ 4.5:1', cr(parse(cyber.failRow.title), cyber.fb) >= 4.5, `${cyber.failRow.title} on rgb(${cyber.fb.join(',')}) = ${cr(parse(cyber.failRow.title), cyber.fb).toFixed(2)}:1`)
  check('皮肤紧凑档 padding 是 3px 8px（R194 真压缩）', cyber.rows.every((r) => r.pad === '3px 8px'), cyber.rows.map((r) => r.pad).join(' / '))
  const misc = await cyber.page.evaluate(() => {
    const h = document.querySelector('.dsh-pitwall-h'); const hr = h.getBoundingClientRect()
    const si = document.querySelector('.dsh-pitwall-search input'); si.focus(); const cs = getComputedStyle(si)
    const body = document.querySelector('.dsh-pitwall-body'); const row = document.querySelector('.dsh-pitwall-row')
    return { header: { w: hr.width, h: hr.height, aria: h.getAttribute('aria-label') || '' }, search: { outline: cs.outlineWidth, style: cs.outlineStyle }, bodyRole: body.getAttribute('role'), rowRole: row.getAttribute('role') }
  })
  await cyber.page.locator('.dsh-pitwall-h').click(); await cyber.page.waitForTimeout(250)
  const menuH = await cyber.page.evaluate(() => { const b = document.querySelector('.dsh-pitwall-menu > button'); return b ? b.getBoundingClientRect().height : 0 })
  check('标题按钮命中高度 ≥ 24', misc.header.h >= 24, `${misc.header.w.toFixed(1)}×${misc.header.h.toFixed(1)}`)
  check('标题按钮的无障碍名字以可见标题开头', misc.header.aria.startsWith('会话看板'), misc.header.aria)
  check('搜索框 focus-visible 有 2px 实线轮廓', misc.search.outline === '2px' && misc.search.style === 'solid', `${misc.search.outline} ${misc.search.style}`)
  check('列表容器 role=group（R194 修正）', misc.bodyRole === 'group', String(misc.bodyRole))
  check('行 role=listitem', misc.rowRole === 'listitem', String(misc.rowRole))
  check('菜单项命中高度 ≥ 24', menuH >= 24, `${menuH.toFixed(1)}px`)
  await cyber.ctx.close()

  const jade = await openSkin('jade')
  check('浅色 jade 完成行是浅底不是深底', lum(jade.db) > 0.70, `rgb(${jade.db.join(',')}) lum=${lum(jade.db).toFixed(2)}`)
  check('浅色 jade 完成行标题 ≥ 4.5:1', cr(parse(jade.doneRow.title), jade.db) >= 4.5, `${jade.doneRow.title} on rgb(${jade.db.join(',')}) = ${cr(parse(jade.doneRow.title), jade.db).toFixed(2)}:1`)
  await jade.ctx.close()
} catch (e) {
  failed += 1; total += 1; console.error('ERR', e && e.stack || e)
} finally {
  await browser.close().catch(() => {})
  await new Promise((r) => server.close(r))
}
console.log(failed ? `\n${failed}/${total} 条失败` : `\n${total} 条全部通过 ✅`)
process.exit(failed ? 1 : 0)
