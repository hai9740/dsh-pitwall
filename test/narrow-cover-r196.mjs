// R196（先生 2026-12-14 反馈「对话看板盖着 历史提问」）：
// 窄窗里看板不能再把正文/历史提问整屏盖住（425px 时 344px 的卡盖掉 81% 窗口）。
// ① 看板计算给正文留 ≥200px 阅读区，留不出就回窄条；
// ② 点看板外面自动收起，点卡片里面/菜单不误收。
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 9039
let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? ' — ' + detail : ''))
}

const now = Date.now()
const sessions = {
  r1: {
    total: 500, failed: false, plan: false, ctx: null, todos: null, events: null,
    title: '窄窗封面回归', model: { provider: 'magpie', model: 'workbuddy/deepseek-v4.1-flash' },
    cwd: 'Documents/车辆管理工作', phase: 'idle',
  },
}
const byId = {
  r1: { id: 'r1', title: '窄窗封面回归', cwd: 'Documents/车辆管理工作', updatedAt: now - 60000, blank: false, origin: 'user' },
}

const server = await startServer(PORT, { sessions })
const browser = await launch()

async function mount(width) {
  const { ctx, page } = await openBoard({
    browser, port: PORT, settle: 1100,
    context: { viewport: { width, height: 640 } },
    beforeMount: async (p) => {
      await p.evaluate(() => {
        document.body.insertAdjacentHTML('afterbegin', '<div class="sidebarCol" style="position:fixed;left:0;top:0;width:60px;height:100vh"></div>')
        localStorage.clear()
        for (const [k, v] of Object.entries({ expanded: '1', hinted: '1', width: 'auto', skin: 'deepseek', filter: 'all', showall: '1' })) {
          localStorage.setItem('dsh-pitwall:' + k, v)
        }
        localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
      })
      await p.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map()), { ids: Object.keys(byId), byId })
    },
  })
  return { ctx, page }
}

const stateOf = (page) => page.evaluate(() => {
  const node = [...document.querySelectorAll('.dsh-pitwall-node')].find((n) => n.getAttribute('data-active') === '1') || null
  const card = node ? node.querySelector('.dsh-pitwall-card') : null
  const r = card ? card.getBoundingClientRect() : null
  return {
    hasNode: node !== null,
    hasCard: card !== null,
    hasRail: node ? node.querySelector('.dsh-pitwall-rail') !== null : false,
    top: r ? Math.round(r.top) : 0,
    left: r ? Math.round(r.left) : 0,
    right: r ? Math.round(r.right) : 0,
    width: r ? Math.round(r.width) : 0,
    vw: window.innerWidth,
  }
})

// 425px（先生截图现场）：读区只剩 425-60-16=349，给正文留 200 后 149 < 卡最小宽 → 必须退回窄条。
{
  const { ctx, page } = await mount(425)
  const s = await stateOf(page)
  check('425px：留不出 200px 阅读区 → 退回窄条（不画卡）', s.hasNode && s.hasRail && !s.hasCard, JSON.stringify(s))
  await ctx.close()
}

// 760px：常规全宽必须仍能展开，并且卡右边至少留 200px 正文。
{
  const { ctx, page } = await mount(760)
  const s = await stateOf(page)
  check('760px：仍可展开全宽卡', s.hasCard && s.width >= 300, JSON.stringify(s))
  check('760px：卡片右侧至少留 200px 阅读区', s.vw - s.right >= 200, JSON.stringify(s))

  // 点卡片里 → 不收起
  await page.mouse.click(s.left + 20, s.top + 20).catch(() => {})
  await page.waitForTimeout(250)
  const inside = await stateOf(page)
  check('点卡片内部不收起', inside.hasCard)

  // 点卡片外 → 自动收起（这是「历史提问被盖住」的直接逃生口）
  await page.mouse.click(700, 300)
  await page.waitForTimeout(500)
  const afterState = await stateOf(page)
  const after = await page.evaluate(() => localStorage.getItem('dsh-pitwall:expanded'))
  check('点看板外面 → 自动收起并落盘', !afterState.hasCard && afterState.hasRail && (after === '0' || after === null), JSON.stringify({ afterState, after }))

  // 收起后点窄条主数字能再展开（回归交互）
  await page.locator('.dsh-pitwall-railstat-main').first().click({ timeout: 3000 }).catch(() => {})
  await page.waitForTimeout(500)
  check('收起后点窄条能再展开', (await stateOf(page)).hasCard)

  // 菜单挂在卡片外的兄弟节点上：在菜单上 pointerdown 不能把面板收起（否则点菜单项先把菜单害没）
  await page.locator('.dsh-pitwall-h').first().click({ timeout: 3000 }).catch(() => {})
  await page.waitForTimeout(500)
  const menuOk = await page.evaluate(() => {
    const m = document.querySelector('.dsh-pitwall-menu')
    if (m === null) return { hasMenu: false, stillCard: true }
    m.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }))
    return { hasMenu: true, stillCard: document.querySelector('.dsh-pitwall-node[data-active="1"] .dsh-pitwall-card') !== null }
  })
  check('点菜单（卡片外兄弟）不触发面板收起', menuOk.hasMenu && menuOk.stillCard, JSON.stringify(menuOk))
  await page.keyboard.press('Escape')
  await ctx.close()
}

// 600px：可用宽度 532、留 200 后 332 < 344 → 中间态，宽度应被压到不侵占 200 阅读区。
{
  const { ctx, page } = await mount(600)
  const s = await stateOf(page)
  check('600px：退中间态且右侧仍留 ≥200px', s.hasCard && s.vw - s.right >= 200, JSON.stringify(s))
  await ctx.close()
}

await browser.close()
server.close()
console.log(failed === 0 ? '\n窄窗阅读区回归：全部通过 ✅' : `\n有 ${failed} 项不合格`)
process.exit(failed === 0 ? 0 : 1)
