// 双击表头复位：用真实 dblclick() 验（不是派发事件），落盘应从 left/320 变成 right/center/0
import { startServer, launch, openBoard, chromium } from './harness.mjs'

// ⚠ 崩溃兜底（第 65 轮）。
// 可预测六审的原话：「dock-reset.mjs 没有 try/finally，任何一次瞬时抖动
// 都会变成『0 断言 + 崩溃』，这条把偶发放大成了假红。」
// 这里加两个全局钩子：崩溃时**打印一行「✗ 崩溃」**再 exit 1，
// 而不是让 node 抛一段堆栈、测试跑数变成 0 条。
// 为什么不用 try/finally 包整段：那要把 6 个 const 改成 let、整体缩进 60 行，
// 改坏了反而更糟。钩子能达到同一个目的（让偶发显示成「失败」而不是「0 断言」）。
process.on('uncaughtException', (e) => {
  // 打 stack 不打 message（第 70 轮，工程七审）：
  // 「偶发红查不出原因」最需要的恰恰是行号栈；只打 message 会把一次能定位的崩溃
  // 变成一句不能定位的话。
  console.error('✗ dock-reset 崩溃（不是断言失败）：\n' + (e !== null && e !== undefined && e.stack ? e.stack : String(e)))
  process.exit(1)
})
process.on('unhandledRejection', (e) => {
  console.error('✗ dock-reset 未捕获的 Promise 拒绝：\n' + (e !== null && e !== undefined && e.stack ? e.stack : String(e)))
  process.exit(1)
})

const PORT = 8984
if (chromium === undefined || chromium === null) { console.log('无 playwright'); process.exit(1) }

const server = await startServer(PORT)
const browser = await launch()
const { ctx, page } = await openBoard({
  browser,
  port: PORT,
  settle: 1200,
  beforeMount: async (p) => {
    await p.evaluate(() => {
      localStorage.clear()
      localStorage.setItem('dsh-pitwall:expanded', '1')
      localStorage.setItem('dsh-pitwall:skin', 'biotech')
      localStorage.setItem('dsh-pitwall:demo', 'off')
      localStorage.setItem('dsh-pitwall:fx', 'full')
      localStorage.setItem('dsh-pitwall:fx-manual', '1')
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 320 }))
      const now = Date.now()
      window.__set(['m1', 'm2'], {
        m1: { id: 'm1', title: '会话一', cwd: 'Documents/车辆管理工作', updatedAt: now - 60000, blank: false, origin: 'user' },
        m2: { id: 'm2', title: '会话二', cwd: 'Documents/车辆管理工作', updatedAt: now - 120000, blank: false, origin: 'user' },
      }, new Map())
    })
  },
})

let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? ' — ' + detail : ''))
}

const readDock = () => page.evaluate(() => {
  const raw = localStorage.getItem('dsh-pitwall:dock')
  let parsed = null
  try { parsed = raw ? JSON.parse(raw) : null } catch (e) { parsed = null }
  const card = document.querySelector('.dsh-pitwall-card')
  const rect = card ? card.getBoundingClientRect() : null
  return { raw, parsed, top: rect ? Math.round(rect.top) : null }
})

const before = await readDock()
await page.locator('.dsh-pitwall-head').first().dblclick()
await page.waitForTimeout(700)
const after = await readDock()

console.log('复位前 →', JSON.stringify(before.parsed), 'top', before.top)
console.log('复位后 →', JSON.stringify(after.parsed), 'top', after.top)

check('复位前是 left / top 320', !!before.parsed && before.parsed.side === 'left' && before.parsed.top === 320, JSON.stringify(before.parsed))
check('真实双击后变成 right / center / 0', !!after.parsed && after.parsed.side === 'right' && after.parsed.center === true && after.parsed.top === 0, JSON.stringify(after.parsed))
check('卡片位置上移', before.top !== null && after.top !== null && after.top < before.top, before.top + ' → ' + after.top)

// 拖到视口外不能把面板拖丢：位置应被夹在可视区内。
// 以前只测了「双击复位」，没测「拖出去会怎样」——万一 clamp 被改坏，用户拖一下面板就找不回来了。
{
  const grip = await page.$(".dsh-pitwall-grip")
  const box = await grip.boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(1500, 1200, { steps: 10 })
  await page.mouse.up()
  await page.waitForTimeout(350)
  const out = await page.evaluate(() => {
    const n = document.querySelector(".dsh-pitwall-node")
    const r = n.getBoundingClientRect()
    return {
      right: Math.round(r.right), bottom: Math.round(r.bottom),
      vw: window.innerWidth, vh: window.innerHeight,
    }
  })
  check('拖到视口外后仍被夹在可视区', out.right <= out.vw + 2 && out.bottom <= out.vh + 2,
    'right=' + out.right + '/' + out.vw + ' bottom=' + out.bottom + '/' + out.vh)
}

await ctx.close()
await browser.close()
server.close()
console.log(failed === 0 ? '\n真实双击复位生效 ✅' : `\n有 ${failed} 项不符合预期`)
process.exit(failed === 0 ? 0 : 1)
