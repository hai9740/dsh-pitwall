// 深海主题的可读性与窄条适配（第176轮）
// 判据不是「看起来还行」，而是：
//   ① 三级墨色在深海卡面最亮/最暗两端都过 WCAG 4.5:1（正文小字门槛）；
//   ② 窄条 44px 上不再出现 210px 鲸鱼被裁成一团的情况（::before 里不许有 data:image）。
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 8996
const mk = (o) => Object.assign({ total: 400, failed: false, turnOpen: false, lastStepKind: '', step: null, tools: null, verify: null, events: null, git: null, cwd: 'D:/x', plan: false, goal: null, todos: null, model: null, ctx: null }, o || {})
const CASES = [
  { id: 'S0', title: '正在写的会话', model: 'deepseek/deepseek-v4.1' },
  { id: 'S1', title: '空闲的会话', model: 'workbuddy/deepseek-v4.1-flash' },
  { id: 'S2', title: '百炼的会话', model: 'bailian-token-plan/deepseek-v4.1-flash' },
  { id: 'S3', title: 'Qoder 的会话', model: 'qoder-cn/qwen3-coder' },
]
const sessions = {}, byId = {}, ids = []
const now = Date.now()
CASES.forEach((c, i) => {
  ids.push(c.id)
  sessions[c.id] = mk({ total: 1000, model: { provider: 'magpie', model: c.model } })
  byId[c.id] = { id: c.id, title: c.title, cwd: 'D:/x', updatedAt: now - (i + 1) * 60000, blank: false, origin: 'user' }
})

let failed = 0
const check = (name, ok, detail) => { if (!ok) failed += 1; console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : '')) }
const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }
const lum = (hex) => { const n = parseInt(hex.slice(1), 16); return 0.2126 * lin(n >> 16 & 255) + 0.7152 * lin(n >> 8 & 255) + 0.0722 * lin(n & 255) }
const cr = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
const rgb = (hex) => { const n = parseInt(hex.slice(1), 16); return `rgb(${n >> 16 & 255}, ${n >> 8 & 255}, ${n & 255})` }

const browser = await launch()
const server = await startServer(PORT, { sessions })

// ① 展开态：量变量 + 真实空闲行颜色
{
  const { ctx, page } = await openBoard({
    browser, port: PORT, settle: 1600, context: { viewport: { width: 760, height: 900 }, deviceScaleFactor: 2 },
    beforeMount: async (p) => p.evaluate(({ ids, byId }) => {
      localStorage.clear()
      for (const [k, v] of Object.entries({ expanded: '1', hinted: '1', width: 'full', skin: 'deepseek', filter: 'all', showall: '1' })) localStorage.setItem('dsh-pitwall:' + k, v)
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
      window.__current = 'S0'; window.__set(ids, byId, new Map())
    }, { ids, byId }),
  })
  await page.waitForTimeout(900)
  const v = await page.evaluate(() => {
    const el = document.querySelector('[data-skin="deepseek"]')
    const s = getComputedStyle(el)
    const row = document.querySelector('.dsh-pitwall-row:not([data-cur])')
    return {
      ink: s.getPropertyValue('--bio-ink').trim(), ink2: s.getPropertyValue('--bio-ink-2').trim(), ink3: s.getPropertyValue('--bio-ink-3').trim(),
      idle: row ? getComputedStyle(row.querySelector('.dsh-pitwall-ttl')).color : '',
    }
  })
  const c1 = cr(v.ink, '#03060F').toFixed(2), c2 = cr(v.ink2, '#03060F').toFixed(2), c3 = cr(v.ink3, '#03060F').toFixed(2), c4 = cr(v.ink3, '#0F172C').toFixed(2)
  check('深海一级墨色 ≥ 7:1', cr(v.ink, '#03060F') >= 7, `${v.ink} ${c1}:1`)
  check('深海二级墨色 ≥ 7:1', cr(v.ink2, '#03060F') >= 7, `${v.ink2} ${c2}:1`)
  check('深海三级墨色 ≥ 4.5:1（最暗端）', cr(v.ink3, '#03060F') >= 4.5, `${v.ink3} ${c3}:1`)
  check('深海三级墨色 ≥ 4.5:1（最亮端）', cr(v.ink3, '#0F172C') >= 4.5, `${v.ink3} ${c4}:1`)
  check('空闲行真的用了三级墨色', v.idle === rgb(v.ink3), `${v.idle} vs ${rgb(v.ink3)}`)
  check('旧色 #5C6A88 没有回潮', v.ink3.toLowerCase() !== '#5c6a88', v.ink3)
  await ctx.close()
}

// ② 窄条态：鲸鱼/声呐环不能上 44px 窄条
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
  check('窄条 44px 宽度未变', r.w <= 50, `${r.w}px`)
  check('窄条不再裁 210px 鲸鱼', r.bg.indexOf('data:image') < 0, r.bg.slice(0, 80))
  check('窄条仍有蓝色渐变底', r.bg.indexOf('gradient') >= 0, r.bg.slice(0, 80))
  await ctx.close()
}

await browser.close(); server.close()
console.log(failed ? `\n${failed} 条失败` : '\n深海可读性与窄条适配全部通过 ✅')
process.exit(failed ? 1 : 0)
