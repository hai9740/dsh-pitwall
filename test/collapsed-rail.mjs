// 收起态窄条的待办分级：1 条 → 慢脉冲 2.6s；5 条 → 快脉冲 1.3s（只读计算样式，不截图）
// 挂载走共用桩 test/harness.mjs（第 112 轮迁移的第一组）
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 8975

const server = await startServer(PORT)
const browser = await launch()
const { chromium } = await import('./harness.mjs')

if (chromium === undefined || chromium === null) {
  console.log('跳过：本机没有 playwright-core')
  process.exit(1)
}

let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? ' — ' + detail : ''))
}

async function probe(waitCount) {
  const { ctx, page } = await openBoard({
    browser,
    port: PORT,
    settle: 800,
    beforeMount: async (p) => {
      await p.evaluate((n) => {
        localStorage.clear()
        localStorage.setItem('dsh-pitwall:expanded', '1')
        localStorage.setItem('dsh-pitwall:skin', 'biotech')
        localStorage.setItem('dsh-pitwall:demo', 'off')
        localStorage.setItem('dsh-pitwall:fx', 'full')
        localStorage.setItem('dsh-pitwall:fx-manual', '1')
        localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 0 }))
        const now = Date.now()
        const ids = []
        const byId = {}
        const status = new Map()
        for (let i = 0; i < n; i += 1) {
          const id = 'w' + i
          ids.push(id)
          byId[id] = { id, title: '待办 ' + (i + 1), cwd: 'Documents/车辆管理工作', updatedAt: now - (i + 1) * 60000, blank: false, origin: 'user' }
          status.set(id, { pendingInteraction: { kind: 'approval' } })
        }
        window.__set(ids, byId, status)
      }, waitCount)
    },
  })
  // 收起（Esc 是产品自己的收起快捷键）
  await page.keyboard.press('Escape')
  await page.waitForTimeout(700)
  const info = await page.evaluate(() => {
    const stat = document.querySelector('.dsh-pitwall-railstat')
    if (!stat) return { none: true }
    const after = getComputedStyle(stat, '::after')
    return {
      lv: stat.getAttribute('data-wait-lv'),
      num: (stat.querySelector('b') || {}).textContent || null,
      duration: after.animationDuration,
      name: after.animationName,
      // 只比 duration 挡不住「脉冲被冻死」：测试审查员把
      // .railstat::after 加上 animation-play-state:paused 之后，4 条断言照样全绿 ——
      // duration 还在，动画却停了。那是用户能看见的「动效没了」。
      playState: after.animationPlayState,
      // ⚠ 必须验「伪元素真的生成了」：没有 content 时伪元素不生成盒子，
      // 但 getComputedStyle 照样把 animationName/duration/playState 报给你 ——
      // 于是 4 条断言全绿，而「收起态待办脉冲」这个功能从基线起一次都没显示过。
      // 测试审查员实测：content 为 none 时 width/height 都是 auto，补上才变实体。
      content: after.content,
    }
  })
  await ctx.close()
  return info
}

const one = await probe(1)
const five = await probe(5)
console.log('1 条 →', JSON.stringify(one))
console.log('5 条 →', JSON.stringify(five))

const running = (x) => x && x.playState === 'running'
const generated = (x) => x && x.content !== 'none' && x.content !== 'normal' && x.content !== ''
check('1 条待办 = lv1 慢脉冲', one.lv === '1' && one.duration === '2.6s' && running(one) && generated(one), JSON.stringify(one))
check('5 条待办 = lv2 快脉冲', five.lv === '2' && five.duration === '1.3s' && running(five) && generated(five), JSON.stringify(five))
check('两级脉冲快慢不同', one.duration !== five.duration)
check('窄条主数字跟着待办数', one.num === '1' && five.num === '5', one.num + ' / ' + five.num)

// C3：收起态卡片子树的动画必须全部挂起，展开态必须全部恢复。
// 为什么必须补这条：工程审查员实测「把 client.js 里那 6 条 [data-active="0"] .card
// 选择器整段删掉，22 组照样全绿」—— 只有性能数字变差，没人看得见。
// 这和第 30 轮修的 .railstat::after 缺 content 是同一类病：功能对测试不可见。
{
  const probeCard = async (expanded) => {
    const { ctx, page } = await openBoard({
      browser,
      port: PORT,
      settle: 1200,
      beforeMount: async (p) => {
        await p.evaluate((exp) => {
          localStorage.clear()
          localStorage.setItem('dsh-pitwall:expanded', exp)
          localStorage.setItem('dsh-pitwall:skin', 'biotech')
          localStorage.setItem('dsh-pitwall:fx', 'full')
          localStorage.setItem('dsh-pitwall:fx-manual', '1')
          localStorage.setItem('dsh-pitwall:demo', 'off')
          localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 0 }))
          const now = Date.now()
          window.__set(['r1'], { r1: { id: 'r1', title: '测试会话', cwd: 'Documents/车辆管理工作', updatedAt: now - 60000, blank: false, origin: 'user' } }, new Map())
        }, expanded)
      },
    })
    const r = await page.evaluate(() => {
      const card = document.querySelector('.dsh-pitwall-card')
      if (!card || !card.getAnimations) return { none: true }
      const anims = card.getAnimations({ subtree: true })
      const states = anims.map((a) => { try { return a.playState } catch (e) { return 'err' } })
      return { total: states.length, paused: states.filter((s) => s === 'paused').length, running: states.filter((s) => s === 'running').length }
    })
    await ctx.close()
    return r
  }
  const col = await probeCard('0')
  const exp = await probeCard('1')
  console.log('收起态卡片动画 →', JSON.stringify(col))
  console.log('展开态卡片动画 →', JSON.stringify(exp))
  check('收起态：卡片内动画全部挂起',
    !!col && col.total > 0 && col.running === 0,
    col ? ('共 ' + col.total + ' 个，running=' + col.running) : 'no card')
  check('展开态：卡片内动画全部恢复运行',
    !!exp && exp.total > 0 && exp.paused === 0,
    exp ? ('共 ' + exp.total + ' 个，paused=' + exp.paused) : 'no card')
}

await browser.close()
server.close()
console.log(failed === 0 ? '\n收起态待办分级全部生效 ✅' : `\n有 ${failed} 项不生效`)
process.exit(failed === 0 ? 0 : 1)
