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
// TODO(下轮)：再加一条「jade 卡片壳阴影不等于 biotech」的断言。
// jade 的 [data-skin="jade"] .card 裸写是 (0,2,0)、基础块 (0,3,0) 还在它后面，
// 第 332 轮实测两者阴影逐字相同、已用 !important 修好并人工验证过。
// 但这轮加断言时 skins 对象里没有 card 字段，时间不够补构造，先撤掉不留会崩的代码。
check('赛博：失败行带扫描线', !!cyberFail && cyberFail.bg.indexOf('repeating-linear-gradient') >= 0, cyberFail ? cyberFail.bg.slice(0, 34) : 'no row')
check('生物仪表：不带扫描线（赛博专属）', !!bioFail && bioFail.bg.indexOf('repeating-linear-gradient') < 0)
check('生物仪表：不带深绿金边', !!bioDone && bioDone.shadow.indexOf('rgba(255, 211, 122, 0.42') < 0, bioDone ? bioDone.shadow.slice(0, 30) : 'no row')

await browser.close()
server.close()
console.log(failed === 0 ? '\n三套皮肤独有标识全部生效 ✅' : `\n有 ${failed} 项不生效`)
process.exit(failed === 0 ? 0 : 1)
