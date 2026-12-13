// 八套皮肤的可读性与窄条适配（第176轮建，第177轮扩到八套）
// 判据不是「看起来还行」，而是：
//   ① 每套皮肤的真实空闲行标题（DOM computed color）与其身后真实像素底色 ≥ 4.5:1；
//   ② 选中行（品牌色底）标题同样 ≥ 4.5:1；
//   ③ 窄条宽度精确 44px，且不出现 210px 鲸鱼被裁成一团（::before 里不许有 data:image）。
// 第177轮把「读变量 + 硬编码底色」改成「读真实文本 + 截图像素」，因为前者
// 皮肤声明了变量却用别的颜色画字也会过。
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 8996
const SKINS = ['deepseek', 'biotech', 'jade', 'cyber', 'safety', 'patina', 'night', 'indigo']
const mk = (o) => Object.assign({ total: 400, failed: false, turnOpen: false, lastStepKind: '', step: null, tools: null, verify: null, events: null, git: null, cwd: 'D:/x', plan: false, goal: null, todos: null, model: null, ctx: null }, o || {})
const CASES = [
  { id: 'S0', title: '正在写的会话', model: 'deepseek/deepseek-v4.1' },
  { id: 'S1', title: '空闲的会话', model: 'workbuddy/deepseek-v4.1-flash' },
  { id: 'S2', title: '百炼的会话', model: 'bailian-token-plan/deepseek-v4.1-flash' },
  // 非今天的空闲行会走紧凑行（20px、标题 opacity 更低），必须单独量。
  { id: 'S3', title: '前天的会话', model: 'workbuddy/deepseek-v4.1-flash', age: 3 * 86400000 },
]
const sessions = {}, byId = {}, ids = []
const now = Date.now()
CASES.forEach((c, i) => {
  ids.push(c.id)
  sessions[c.id] = mk({ total: 1000, model: { provider: 'magpie', model: c.model } })
  byId[c.id] = { id: c.id, title: c.title, cwd: 'D:/x', updatedAt: now - (c.age || (i + 1) * 60000), blank: false, origin: 'user' }
})

let failed = 0
let totalChecks = 0
const check = (name, ok, detail) => { totalChecks += 1; if (!ok) failed += 1; console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : '')) }
const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }
const lumRGB = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
const crRGB = (a, b) => { const x = lumRGB(a[0], a[1], a[2]), y = lumRGB(b[0], b[1], b[2]); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
const parseColor = (s) => { const m = String(s).match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(',').map(Number); return [p[0], p[1], p[2]] }
// opacity 是独立合成的：只算 color 会把 .84 的紧凑行算成满亮度。
const composite = (fg, bg, op) => fg.map((v, i) => Math.round(v * (op === undefined ? 1 : op) + bg[i] * (1 - (op === undefined ? 1 : op))))

async function pixelAt(page, x, y) {
  const buf = await page.screenshot({ clip: { x: Math.round(x), y: Math.round(y), width: 1, height: 1 } })
  const b64 = buf.toString('base64')
  return await page.evaluate(async (data) => {
    const res = await fetch('data:image/png;base64,' + data)
    const blob = await res.blob()
    const bmp = await createImageBitmap(blob)
    const c = document.createElement('canvas'); c.width = 1; c.height = 1
    const g = c.getContext('2d'); g.drawImage(bmp, 0, 0)
    const d = g.getImageData(0, 0, 1, 1).data
    return [d[0], d[1], d[2]]
  }, b64)
}

async function measureText(page, selector, sample) {
  const box = await page.evaluate((sel) => {
    const el = document.querySelector(sel)
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { color: getComputedStyle(el).color, opacity: Number(getComputedStyle(el).opacity), rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom } }
  }, selector)
  if (!box) return null
  const pt = sample(box.rect)
  const bg = await pixelAt(page, pt.x, pt.y)
  const fg = parseColor(box.color)
  return { color: box.color, opacity: box.opacity, bg, ratio: fg ? crRGB(composite(fg, bg, box.opacity), bg) : 0 }
}

async function measureRow(page, selector) {
  const box = await page.evaluate((sel) => {
    const row = document.querySelector(sel)
    if (!row) return null
    const ttl = row.querySelector('.dsh-pitwall-ttl')
    const tok = row.querySelector('.dsh-pitwall-tok')
    if (!ttl) return null
    const rd = row.getBoundingClientRect()
    const td = ttl.getBoundingClientRect()
    return {
      row: { left: rd.left, top: rd.top, right: rd.right, bottom: rd.bottom, width: rd.width, height: rd.height },
      ttl: { left: td.left, top: td.top, right: td.right, bottom: td.bottom },
      color: getComputedStyle(ttl).color,
      opacity: Number(getComputedStyle(ttl).opacity),
      token: tok ? getComputedStyle(tok).color : '',
    }
  }, selector)
  if (!box) return null
  // 取行内最右侧一条空带（标题/徽章都在左侧），这里看到的才是真实合成后的底色
  const bg = await pixelAt(page, box.row.right - 3, box.row.top + box.row.height / 2)
  return { box, bg }
}

const browser = await launch()
const server = await startServer(PORT, { sessions })

for (const skin of SKINS) {
  const { ctx, page } = await openBoard({
    browser, port: PORT, settle: 1200, context: { viewport: { width: 760, height: 900 }, deviceScaleFactor: 2 },
    beforeMount: async (p) => p.evaluate(({ ids, byId, skin }) => {
      localStorage.clear()
      for (const [k, v] of Object.entries({ expanded: '1', hinted: '1', width: 'full', skin, filter: 'all', showall: '1' })) localStorage.setItem('dsh-pitwall:' + k, v)
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
      localStorage.setItem('dsh-pitwall:period-tags', JSON.stringify({ S1: { key: 'month', label: '', source: 'manual', at: Date.now(), evidence: '' } }))
      window.__current = 'S0'; window.__set(ids, byId, new Map())
    }, { ids, byId, skin }),
  })
  await page.waitForTimeout(800)
  const attr = await page.evaluate(() => {
    const el = document.querySelector('[data-skin]')
    return el ? el.getAttribute('data-skin') : ''
  })
  check(skin + ' 皮肤真的切到了', attr === skin, `data-skin=${attr}`)
  const idle = await measureRow(page, '.dsh-pitwall-row:not([data-cur])')
  const cur = await measureRow(page, '.dsh-pitwall-row[data-cur="1"]')
  const name = skin
  if (idle) {
    const fg = parseColor(idle.box.color)
    const eff = fg ? composite(fg, idle.bg, idle.box.opacity) : null
    const ratio = eff ? crRGB(eff, idle.bg) : 0
    check(name + ' 空闲行标题对真实底色 ≥ 4.5:1', ratio >= 4.5, `${idle.box.color} opacity=${idle.box.opacity} on rgb(${idle.bg.join(',')}) = ${ratio.toFixed(2)}:1`)
    const tf = parseColor(idle.box.token)
    if (tf) {
      const tr = crRGB(composite(tf, idle.bg, idle.box.opacity), idle.bg)
      check(name + ' 空闲行 token ≥ 4.5:1', tr >= 4.5, `${idle.box.token} = ${tr.toFixed(2)}:1`)
    }
  } else {
    check(name + ' 找到空闲行', false, 'no idle row')
  }
  if (cur) {
    const fg = parseColor(cur.box.color)
    const eff = fg ? composite(fg, cur.bg, cur.box.opacity) : null
    const ratio = eff ? crRGB(eff, cur.bg) : 0
    check(name + ' 选中行标题对真实底色 ≥ 4.5:1', ratio >= 4.5, `${cur.box.color} on rgb(${cur.bg.join(',')}) = ${ratio.toFixed(2)}:1`)
  } else {
    check(name + ' 找到选中行', false, 'no current row')
  }
  // 紧凑行：非今天的空闲会话，20px 行 + 低透明度标题，单独量一次。
  const compact = await measureRow(page, '.dsh-pitwall-row[data-compact="1"]')
  if (compact) {
    const fg = parseColor(compact.box.color)
    const eff = fg ? composite(fg, compact.bg, compact.box.opacity) : null
    const ratio = eff ? crRGB(eff, compact.bg) : 0
    check(name + ' 紧凑行标题对真实底色 ≥ 4.5:1', ratio >= 4.5, `${compact.box.color} opacity=${compact.box.opacity} = ${ratio.toFixed(2)}:1`)
  }
  // 周期标签：文字是 --bio-ink，底色是同色 20% 淡染，量真实像素而不是读变量。
  const pill = await page.evaluate(() => {
    const el = Array.from(document.querySelectorAll('.dsh-pitwall-row')).map((r) => r.querySelector('.dsh-pitwall-ptag')).find(Boolean)
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { color: getComputedStyle(el).color, x: r.right - 2, y: r.top + r.height / 2 }
  })
  if (pill) {
    const bg = await pixelAt(page, pill.x, pill.y)
    const fg = parseColor(pill.color)
    const ratio = fg ? crRGB(fg, bg) : 0
    check(name + ' 周期标签对真实底色 ≥ 4.5:1', ratio >= 4.5, `${pill.color} on rgb(${bg.join(',')}) = ${ratio.toFixed(2)}:1`)
  } else {
    check(name + ' 找到周期标签', false, 'no ptag')
  }
  // 菜单组标题 / 分段选中态 / 底栏：R191 按真实像素底色量，不再只看变量声明。
  await page.evaluate(() => {
    const h = document.querySelector('.dsh-pitwall-h')
    const r = h.getBoundingClientRect()
    h.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 20, clientY: r.bottom - 4 }))
  })
  await page.waitForTimeout(220)
  const label = await measureText(page, '.dsh-pitwall-menu-label', (r) => ({ x: r.right - 5, y: (r.top + r.bottom) / 2 }))
  const seg = await measureText(page, '.dsh-pitwall-seg button[data-on="1"]', (r) => ({ x: r.right - 3, y: (r.top + r.bottom) / 2 }))
  const foot = await measureText(page, '.dsh-pitwall-foot', (r) => ({ x: r.right - 6, y: (r.top + r.bottom) / 2 }))
  for (const [key, m, min] of [['菜单组标题', label, 4.5], ['分段选中态', seg, 4.5], ['底栏文字', foot, 4.5]]) {
    if (!m) check(name + ' 找到' + key, false, 'selector missing')
    else check(name + ' ' + key + '对真实底色 ≥ ' + min + ':1', m.ratio >= min, `${m.color} opacity=${m.opacity} on rgb(${m.bg.join(',')}) = ${m.ratio.toFixed(2)}:1`)
  }
  await ctx.close()
}

// 窄条态：鲸鱼/声呐环不能上 44px 窄条
{
  const { ctx, page } = await openBoard({
    browser, port: PORT, settle: 1600, context: { viewport: { width: 320, height: 720 }, deviceScaleFactor: 4 },
    beforeMount: async (p) => p.evaluate(({ ids, byId }) => {
      localStorage.clear()
      for (const [k, v] of Object.entries({ expanded: '0', hinted: '1', width: 'rail', skin: 'deepseek', filter: 'all', showall: '1' })) localStorage.setItem('dsh-pitwall:' + k, v)
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
      window.__current = 'S0'; window.__set(ids, byId, new Map())
    }, { ids, byId }),
  })
  await page.waitForTimeout(800)
  const r = await page.evaluate(() => {
    const rail = document.querySelector('.dsh-pitwall-rail')
    const s = getComputedStyle(rail, '::before')
    return { bg: s.backgroundImage, w: rail.getBoundingClientRect().width }
  })
  check('窄条宽度精确 44px', Math.abs(r.w - 44) <= 0.5, `${r.w}px`)
  check('窄条不再裁 210px 鲸鱼', r.bg.indexOf('data:image') < 0, r.bg.slice(0, 80))
  check('窄条仍有蓝色渐变底', r.bg.indexOf('gradient') >= 0, r.bg.slice(0, 80))
  await ctx.close()
}

if (totalChecks < 75) {
  failed += 1
  console.log(`✗ 检查项数量不许缩水（至少 75 条，本次 ${totalChecks} 条）`)
}
await browser.close(); server.close()
console.log(failed ? `\n${failed} 条失败` : '\n八套皮肤可读性与窄条适配全部通过 ✅')
process.exit(failed ? 1 : 0)
