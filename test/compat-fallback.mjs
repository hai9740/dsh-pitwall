// 第179轮（兼容性评审）：color-mix 回退 + 极窄窗口不画残卡。
// 前四条读源码（回退声明必须存在且在 color-mix 消费之前，不是「写了注释」）；
// 后几条真挂载量 DOM：180/240px 必须退回窄条。R196 起还要给正文留 200px 阅读区，
// 280/300px 也留不出来，统一回窄条（425px 的「盖住历史提问」就是这条要治的）。
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { startServer, launch, openBoard, chromium } from './harness.mjs'

const PORT = 8968
const CLIENT = process.env.PITWALL_CLIENT || fileURLToPath(new URL('../client.js', import.meta.url))
const src = fs.readFileSync(CLIENT, 'utf8')

if (chromium === undefined || chromium === null) {
  console.log('跳过：本机没有 playwright-core')
  process.exit(1)
}

let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? ' — ' + detail : ''))
}

const firstUse = src.indexOf('var(--pw-tint)')
check('回退：--pw-tint 声明在 color-mix 消费之前', src.indexOf('--pw-tint:rgba(20,118,255,.14)') >= 0 && src.indexOf('--pw-tint:rgba(20,118,255,.14)') < firstUse)
check('回退：--pw-tint-soft 存在', src.indexOf('--pw-tint-soft:rgba(20,118,255,.07)') >= 0)
check('回退：--pw-tint-line 存在', src.indexOf('--pw-tint-line:rgba(20,118,255,.28)') >= 0)
check('回退：--pw-scroll-thumb 有实体色', src.indexOf('--pw-scroll-thumb:rgba(138,143,152,.42)') >= 0 && src.indexOf('--pw-scroll-thumb:rgba(138,143,152,.42)') < src.indexOf('var(--pw-scroll-thumb'))
check('保留 color-mix 新路径', src.indexOf('color-mix(') >= 0)

const server = await startServer(PORT)
const browser = await launch()

const probe = async (width) => {
  const { ctx, page } = await openBoard({
    browser,
    port: PORT,
    settle: 1100,
    context: { viewport: { width, height: 640 } },
    beforeMount: async (p) => {
      await p.evaluate(() => {
        localStorage.clear()
        localStorage.setItem('dsh-pitwall:expanded', '1')
        localStorage.setItem('dsh-pitwall:skin', 'deepseek')
        localStorage.setItem('dsh-pitwall:demo', 'off')
        localStorage.setItem('dsh-pitwall:fx', 'off')
        localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 0 }))
        const now = Date.now()
        window.__set(['r1'], { r1: { id: 'r1', title: '窄窗测试', cwd: 'Documents/车辆管理工作', updatedAt: now - 60000, blank: false, origin: 'user' } }, new Map())
      })
    },
  })
  const out = await page.evaluate(() => {
    const nodes = [...document.querySelectorAll('.dsh-pitwall-node')]
    const active = nodes.filter((n) => n.getAttribute('data-active') === '1')
    const info = (n) => {
      const card = n.querySelector('.dsh-pitwall-card')
      const rail = n.querySelector('.dsh-pitwall-rail')
      return {
        hasCard: !!card,
        hasRail: !!rail,
        cardW: card ? Math.round(card.getBoundingClientRect().width) : 0,
      }
    }
    return { active: active.map(info), views: window.innerWidth }
  })
  await ctx.close()
  return out
}

const n180 = await probe(180)
check('180px：展开也退回窄条（不画残卡）', n180.active.length === 1 && n180.active[0].hasRail && !n180.active[0].hasCard, JSON.stringify(n180.active))
const n240 = await probe(240)
check('240px：仍退回窄条（放不下 200px 卡）', n240.active.length === 1 && n240.active[0].hasRail && !n240.active[0].hasCard, JSON.stringify(n240.active))
const n280 = await probe(280)
check('280px：留不出 200px 阅读区 → 退回窄条', n280.active.length === 1 && n280.active[0].hasRail && !n280.active[0].hasCard, JSON.stringify(n280.active))
check('280px：不画会盖满窗口的卡', n280.active.length === 1 && !n280.active[0].hasCard, `${n280.active[0] ? n280.active[0].cardW : 0} / ${n280.views}`)
const n300 = await probe(300)
check('300px：留不出 200px 阅读区 → 退回窄条', n300.active.length === 1 && n300.active[0].hasRail && !n300.active[0].hasCard, JSON.stringify(n300.active))

await browser.close()
server.close()
console.log(failed === 0 ? '\n颜色回退与极窄窗口全部通过 ✅' : `\n有 ${failed} 项不合格`)
process.exit(failed === 0 ? 0 : 1)
