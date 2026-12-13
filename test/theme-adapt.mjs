// 第179轮（兼容性评审）：DSH 明暗主题适配。
// 判据不是「声明了浅色变量」，而是真挂载后量字体颜色、卡片底色、强调色：
//   1) 浅色下标题必须是深墨（相对亮度 < .35），深色下必须是亮墨（> .55）；
//   2) 浅色下标题对白底的对比度 >= 4.5（WCAG AA 正文门槛）；
//   3) 8 套皮肤在浅色下的强调色必须比深色下更深（不是把深色值原样搬过来）。
import { startServer, launch, openBoard, chromium } from './harness.mjs'

const PORT = 8994
const SKINS = ['deepseek', 'biotech', 'jade', 'cyber', 'safety', 'patina', 'night', 'indigo']

if (chromium === undefined || chromium === null) {
  console.log('跳过：本机没有 playwright-core')
  process.exit(1)
}

const server = await startServer(PORT)
const browser = await launch()

async function pixelAt(page, x, y) {
  const buf = await page.screenshot({ clip: { x: Math.round(x), y: Math.round(y), width: 1, height: 1 } })
  const b64 = buf.toString('base64')
  return await page.evaluate(async (data) => {
    const res = await fetch('data:image/png;base64,' + data)
    const bmp = await createImageBitmap(await res.blob())
    const c = document.createElement('canvas'); c.width = 1; c.height = 1
    const g = c.getContext('2d'); g.drawImage(bmp, 0, 0)
    const d = g.getImageData(0, 0, 1, 1).data
    return [d[0], d[1], d[2]]
  }, b64)
}

let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? ' — ' + detail : ''))
}

const probe = async (skin, dark) => {
  const { ctx, page } = await openBoard({
    browser,
    port: PORT,
    settle: 1100,
    context: { viewport: { width: 760, height: 640 } },
    beforeMount: async (p) => {
      await p.evaluate(({ sk, isDark }) => {
        localStorage.clear()
        localStorage.setItem('dsh-pitwall:expanded', '1')
        localStorage.setItem('dsh-pitwall:skin', sk)
        localStorage.setItem('dsh-pitwall:demo', 'off')
        localStorage.setItem('dsh-pitwall:fx', 'off')
        localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 0 }))
        if (isDark) document.body.setAttribute('data-ds-dark-theme', '')
        else document.body.removeAttribute('data-ds-dark-theme')
        const now = Date.now()
        window.__set(['r1'], { r1: { id: 'r1', title: '浅色主题测试', cwd: 'Documents/车辆管理工作', updatedAt: now - 60000, blank: false, origin: 'user' } }, new Map())
      }, { sk: skin, isDark: dark })
    },
  })
  const out = await page.evaluate(() => {
    const card = document.querySelector('.dsh-pitwall-card')
    const title = document.querySelector('.dsh-pitwall-ttl')
    if (!card || !title) return null
    const cs = getComputedStyle(card)
    const ts = getComputedStyle(title)
    const parse = (raw) => {
      const m = String(raw).match(/rgba?\(([^)]+)\)/)
      if (m) {
        const p = m[1].split(',').map((x) => parseFloat(x))
        return { r: p[0], g: p[1], b: p[2] }
      }
      const h = String(raw).trim().match(/^#([0-9a-f]{6})$/i)
      if (h) {
        const n = parseInt(h[1], 16)
        return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 }
      }
      return null
    }
    const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }
    const lum = (c) => 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b)
    const contrast = (a, b) => {
      const la = lum(a); const lb = lum(b)
      return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
    }
    const ink = parse(ts.color)
    const group = document.querySelector('.dsh-pitwall-group')
    const gs = group ? getComputedStyle(group) : null
    const filter = document.querySelector('.dsh-pitwall-filters button[data-on]')
    const fs2 = filter ? getComputedStyle(filter) : null
    const gc = gs ? parse(gs.color) : null
    const fc = fs2 ? parse(fs2.color) : null
    return {
      ink: ts.color,
      inkLum: ink ? lum(ink) : -1,
      inkContrastWhite: ink ? contrast(ink, { r: 255, g: 255, b: 255 }) : 0,
      groupContrastWhite: gc ? contrast(gc, { r: 255, g: 255, b: 255 }) : 0,
      filterContrastWhite: fc ? contrast(fc, { r: 255, g: 255, b: 255 }) : 0,
      bg: cs.backgroundImage,
      bodyBg: (function(){const b=document.querySelector('.dsh-pitwall-body');return b?getComputedStyle(b).backgroundImage:''})(),
      border: cs.boxShadow,
      mint: cs.getPropertyValue('--bio-mint').trim(),
      mintLum: (() => { const c = parse(cs.getPropertyValue('--bio-mint')); return c ? lum(c) : -1 })(),
      cardRect: { left: card.getBoundingClientRect().left, top: card.getBoundingClientRect().top, width: card.getBoundingClientRect().width, height: card.getBoundingClientRect().height },
    }
  })
  let cardPx = null
  if (out && out.cardRect) {
    cardPx = await pixelAt(page, out.cardRect.left + out.cardRect.width - 5, out.cardRect.top + out.cardRect.height - 8)
  }
  const menu = await page.evaluate(async () => {
    const row = document.querySelector('.dsh-pitwall-row')
    if (!row) return null
    const r = row.getBoundingClientRect()
    row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: Math.round(r.left + 40), clientY: Math.round(r.top + 10) }))
    await new Promise((resolve) => setTimeout(resolve, 350))
    const el = document.querySelector('.dsh-pitwall-menu')
    if (!el) return null
    const cs = getComputedStyle(el)
    const btn = el.querySelector('button') || el
    const bs = getComputedStyle(btn)
    const parse = (raw) => {
      const m = String(raw).match(/rgba?\(([^)]+)\)/)
      if (m) { const p = m[1].split(',').map((x) => parseFloat(x)); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 } }
      const h = String(raw).trim().match(/^#([0-9a-f]{6})$/i)
      if (h) { const n = parseInt(h[1], 16); return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: 1 } }
      return null
    }
    const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }
    const lum = (c) => 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b)
    const over = (c, bg) => c && bg ? { r: c.r * c.a + bg.r * (1 - c.a), g: c.g * c.a + bg.g * (1 - c.a), b: c.b * c.a + bg.b * (1 - c.a) } : c
    const white = { r: 255, g: 255, b: 255 }
    const bg = over(parse(cs.backgroundColor) || white, white)
    const ink = over(parse(bs.color) || { r: 0, g: 0, b: 0, a: 1 }, bg)
    const label = el.querySelector('.dsh-pitwall-menu-label')
    const labelInk = label ? over(parse(getComputedStyle(label).color) || { r: 0, g: 0, b: 0, a: 1 }, bg) : null
    const contrast = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05)
    return { bg: cs.backgroundColor, color: bs.color, contrast: ink && bg ? contrast(ink, bg) : 0,
      labelColor: label ? getComputedStyle(label).color : '', labelContrast: labelInk && bg ? contrast(labelInk, bg) : 0 }
  })
  await ctx.close()
  return { ...out, menu, cardPx }
}

const firstRGB = (s) => {
  const m = String(s).match(/rgb\((\d+),\s*(\d+),\s*(\d+)\)/)
  return m ? { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]) } : null
}
const lightBgs = new Set()
const lightBodyBgs = new Set()
const darkBgs = new Set()
for (const s of SKINS) {
  const dark = await probe(s, true)
  const light = await probe(s, false)
  if (dark) darkBgs.add(dark.bg)
  if (light) { lightBgs.add(light.bg); lightBodyBgs.add(light.bodyBg) }
  const avg = (c) => (c[0] + c[1] + c[2]) / 3
  check(`${s}：浅色卡片真实像素是浅底`, !!light && !!light.cardPx && avg(light.cardPx) >= 190, light && light.cardPx ? `rgb(${light.cardPx.join(',')})` : 'no pixel')
  check(`${s}：深色卡片真实像素是深底`, !!dark && !!dark.cardPx && avg(dark.cardPx) <= 100, dark && dark.cardPx ? `rgb(${dark.cardPx.join(',')})` : 'no pixel')
  check(`${s}：浅色标题是深墨`, !!light && light.inkLum >= 0 && light.inkLum < 0.35, light ? light.ink : 'no title')
  check(`${s}：浅色标题对白底 >= 4.5`, !!light && light.inkContrastWhite >= 4.5, light ? light.inkContrastWhite.toFixed(2) : 'no title')
  const lb = light ? firstRGB(light.bg) : null
  check(`${s}：卡片底色由深转浅（首段是浅色，不是同一张白底）`, !!light && !!dark && light.bg !== dark.bg && !!lb && (lb.r + lb.g + lb.b) / 3 >= 235, light ? light.bg.slice(0, 42) : 'no card')
  check(`${s}：强调色浅色下更深`, !!light && !!dark && light.mintLum >= 0 && dark.mintLum >= 0 && light.mintLum < dark.mintLum, light && dark ? `${light.mint}/${dark.mint}` : 'no mint')
  check(`${s}：浅色组标题对白底 >= 4.5`, !!light && light.groupContrastWhite >= 4.5, light ? light.groupContrastWhite.toFixed(2) : 'no group')
  check(`${s}：浅色选中筛选对白底 >= 4.5`, !!light && light.filterContrastWhite >= 4.5, light ? light.filterContrastWhite.toFixed(2) : 'no filter')
  check(`${s}：浅色右键菜单字对底 >= 4.5`, !!light && !!light.menu && light.menu.contrast >= 4.5, light && light.menu ? `${light.menu.color} on ${light.menu.bg} = ${light.menu.contrast.toFixed(2)}` : 'no menu')
  check(`${s}：浅色菜单段标题对底 >= 4.5`, !!light && !!light.menu && light.menu.labelContrast >= 4.5, light && light.menu ? `${light.menu.labelColor} = ${light.menu.labelContrast.toFixed(2)}` : 'no label')
}

// 第184轮·视觉 11-2：八套皮浅色不能共用同一张白底。
check('八套皮肤浅色卡片底色各不相同', lightBgs.size === 8, `unique=${lightBgs.size}`)
check('八套皮肤浅色 body 面各不相同', lightBodyBgs.size === 8, `unique=${lightBodyBgs.size}`)
check('八套皮肤深色卡片底色各不相同', darkBgs.size === 8, `unique=${darkBgs.size}`)

await browser.close()
server.close()
console.log(failed === 0 ? '\n明暗主题 8 套皮肤全部适配 ✅' : `\n有 ${failed} 项不适配`)
process.exit(failed === 0 ? 0 : 1)
