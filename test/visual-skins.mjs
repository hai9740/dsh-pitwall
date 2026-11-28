// 三套皮肤的「独有标识」必须各自生效：
//   深绿   完成行 = 翡翠底 + 细金边
//   赛博   失败行 = 坏块扫描线
//   生物仪表 两者都不带
// 用「手工打 data-phase」验规则，绕开状态机。挂载走共用桩 test/harness.mjs。
import { startServer, launch, openBoard, chromium } from './harness.mjs'

const PORT = 8966

if (chromium === undefined || chromium === null) {
  console.log('跳过：本机没有 playwright-core')
  process.exit(1)
}

const server = await startServer(PORT)
const browser = await launch()

let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? ' — ' + detail : ''))
}

async function probe(skin) {
  const { ctx, page } = await openBoard({
    browser,
    port: PORT,
    settle: 900,
    beforeMount: async (p) => {
      await p.evaluate((sk) => {
        localStorage.clear()
        localStorage.setItem('dsh-pitwall:expanded', '1')
        localStorage.setItem('dsh-pitwall:skin', sk)
        localStorage.setItem('dsh-pitwall:demo', 'off')
        localStorage.setItem('dsh-pitwall:fx', 'full')
        localStorage.setItem('dsh-pitwall:fx-manual', '1')
        localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 0 }))
        const now = Date.now()
        window.__set(['r1'], { r1: { id: 'r1', title: '测试会话', cwd: 'Documents/车辆管理工作', updatedAt: now - 60000, blank: false, origin: 'user' } }, new Map())
      }, skin)
    },
  })
  const result = {}
  // 卡片壳也要量：jade 的 [data-skin="jade"] .card 裸写是 (0,2,0)，
  // 基础块 (0,3,0) 还写在它后面 —— 实测 jade 和 biotech 的卡片阴影逐字相同，
  // 第三套皮的「壳」根本没换过。只量行不量壳，就盖不到这个身份。
  result.card = await page.evaluate(() => {
    const card = document.querySelector('.dsh-pitwall-card')
    if (!card) return null
    const cs = getComputedStyle(card)
    return { shadow: cs.boxShadow || 'none', radius: cs.borderRadius || '' }
  })
  for (const phase of ['done', 'fail']) {
    result[phase] = await page.evaluate((ph) => {
      const row = document.querySelector('.dsh-pitwall-row')
      if (!row) return null
      row.setAttribute('data-phase', ph)
      const cs = getComputedStyle(row)
      return { bg: cs.backgroundImage || 'none', shadow: cs.boxShadow || 'none' }
    }, phase)
  }
  await ctx.close()
  return result
}

const skins = {}
for (const s of ['biotech', 'jade', 'cyber']) skins[s] = await probe(s)

const jadeDone = skins.jade && skins.jade.done
const cyberFail = skins.cyber && skins.cyber.fail
const bioDone = skins.biotech && skins.biotech.done
const bioFail = skins.biotech && skins.biotech.fail

check('深绿：完成行带细金边', !!jadeDone && jadeDone.shadow.indexOf('rgba(255, 211, 122') >= 0, jadeDone ? jadeDone.shadow.slice(0, 40) : 'no row')
check('深绿：完成行背景是翡翠底（不是基础块那条 90deg）',
  !!jadeDone && jadeDone.bg.indexOf('26, 70, 50') >= 0 && jadeDone.bg.indexOf('90deg') < 0,
  jadeDone ? jadeDone.bg.slice(0, 70) : 'no row')
// jade 的卡片壳：裸写 [data-skin="jade"] .card 是 (0,2,0)，而基础块 (0,3,0)
// 还写在它后面 —— 第 332 轮实测 jade 和 biotech 的卡片阴影逐字相同，
// 第三套皮的「壳」从上线起就没换过。已用 :not() + !important 修好。
const jadeCard = skins.jade && skins.jade.card
const bioCard = skins.biotech && skins.biotech.card
check('深绿：卡片壳阴影是自己的（不是 biotech 那条白色内描边）',
  !!jadeCard && jadeCard.shadow.indexOf('127, 227, 180') >= 0 && jadeCard.shadow.indexOf('255, 255, 255') < 0,
  jadeCard ? jadeCard.shadow.slice(0, 60) : 'no card')
check('生物仪表的卡片壳仍是白色内描边（对照组）',
  !!bioCard && bioCard.shadow.indexOf('255, 255, 255') >= 0,
  bioCard ? bioCard.shadow.slice(0, 50) : 'no card')
check('赛博：失败行带扫描线', !!cyberFail && cyberFail.bg.indexOf('repeating-linear-gradient') >= 0, cyberFail ? cyberFail.bg.slice(0, 34) : 'no row')
check('生物仪表：不带扫描线（赛博专属）', !!bioFail && bioFail.bg.indexOf('repeating-linear-gradient') < 0)
check('生物仪表：不带深绿金边', !!bioDone && bioDone.shadow.indexOf('rgba(255, 211, 122, 0.42') < 0, bioDone ? bioDone.shadow.slice(0, 30) : 'no row')

await browser.close()
server.close()
console.log(failed === 0 ? '\n三套皮肤独有标识全部生效 ✅' : `\n有 ${failed} 项不生效`)
process.exit(failed === 0 ? 0 : 1)
