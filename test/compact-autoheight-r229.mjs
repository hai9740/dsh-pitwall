// R229 — 窄版（compact）高度自动贴合内容，不再被满宽遗留的手动拖高 dragH 撑出大片空白
// （先生：「先给你安排第一个活，修复窄版这个下面全是空白的问题，应该自动收缩到只有对话。」）
//
// 守：① 窄版 + localStorage dsh-pitwall:dragh=800 仍按内容自动高（inline height 为空、底栏紧贴末行、
//        dragh 记录本身不清除，切回满宽继续生效）；
//     ② 窄版 dragh 为空时高度与带 800 一致；增删行、归档弹层开关、flash 出现/消失都跟随伸缩且顶边稳定不抖；
//     ③ 窄版内容超出可用视口高度时卡片封顶（不超视口、底边不出屏），.body overflow-y:auto 可滚到底；
//     ④ 窄版↔满宽切换后满宽仍吃 dragH，且 R210 键盘调高手柄（±16）与 Home 回自动行为正常。
import { startServer, launch, openBoard, contextMenu, expandMenuMore } from './harness.mjs'

const PORT = 9190
let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : ''))
}

const now = Date.now()
function mkData(nRun, nOld) {
  const ids = []
  const byId = {}
  const status = {}
  for (let i = 0; i < nRun + nOld; i += 1) {
    const id = 'S' + i
    const run = i < nRun
    ids.push(id)
    byId[id] = { id, title: (run ? '在跑会话 ' : '早期会话 ') + i, cwd: 'D:/proj/' + (i % 3), updatedAt: now - (run ? (i + 1) * 60e3 : (i - nRun + 3) * 86400e3), blank: false, origin: 'user' }
    status[id] = run ? { running: true } : {}
  }
  return { ids, byId, status }
}

const serverPayload = {
  sessions: {},
  totals: {},
  archived: Array.from({ length: 65 }, (_, i) => 'ARC' + String(i).padStart(3, '0')),
}
for (let i = 0; i < 40; i += 1) {
  serverPayload.sessions['S' + i] = { total: 1000 + i, failed: false, plan: false, ctx: null, todos: null, events: null, title: '会话 ' + i, model: { provider: 'x', model: 'y' }, cwd: 'D:/proj', phase: i < 12 ? 'run' : 'idle' }
}

const server = await startServer(PORT, serverPayload)
const browser = await launch()

const geom = () => {
  const card = document.querySelector('.dsh-pitwall-card')
  const cr = card.getBoundingClientRect()
  const body = card.querySelector('.dsh-pitwall-body')
  const foot = card.querySelector('.dsh-pitwall-foot')
  const flash = card.querySelector('.dsh-pitwall-flash')
  const pop = card.querySelector('.dsh-pitwall-archivepop')
  const flowKids = Array.from(card.children).filter((el) => {
    const p = getComputedStyle(el).position
    return p !== 'absolute' && p !== 'fixed'
  })
  const prev = foot ? flowKids.filter((el) => el !== foot && !el.classList.contains('dsh-pitwall-flash')).pop() : null
  const rows = body ? Array.from(body.querySelectorAll('.dsh-pitwall-row')) : []
  const lastRow = rows.length > 0 ? rows[rows.length - 1] : null
  const lastRowBottom = lastRow ? lastRow.getBoundingClientRect().bottom : (body ? body.getBoundingClientRect().bottom : 0)
  // R254：在跑指标并入底栏一行；紧贴末行的下层元素恒为底栏本身（不再有独立指标带）。
  const tail = foot
  const popup = card.querySelector('.dsh-pitwall-archivepop')
  return {
    mode: card.getAttribute('data-mode'),
    w: Math.round(cr.width),
    inlineH: card.style.height,
    h: +cr.height.toFixed(1),
    top: +cr.top.toFixed(1),
    bottom: +cr.bottom.toFixed(1),
    vh: window.innerHeight,
    hasHresizer: !!card.querySelector('.dsh-pitwall-hresizer'),
    bodyH: body ? +body.getBoundingClientRect().height.toFixed(1) : 0,
    bodySH: body ? body.scrollHeight : 0,
    bodyCH: body ? body.clientHeight : 0,
    overflowY: body ? getComputedStyle(body).overflowY : '',
    footH: foot ? +foot.getBoundingClientRect().height.toFixed(1) : 0,
    footBottomToCardBottom: foot ? +(cr.bottom - foot.getBoundingClientRect().bottom).toFixed(1) : null,
    gapFootLastRow: tail ? +(tail.getBoundingClientRect().top - lastRowBottom).toFixed(1) : null,
    popToFootGap: (tail && popup) ? +(tail.getBoundingClientRect().top - popup.getBoundingClientRect().bottom).toFixed(1) : null,
    flashH: flash ? +flash.getBoundingClientRect().height.toFixed(1) : 0,
    popH: pop ? +pop.getBoundingClientRect().height.toFixed(1) : 0,
    rowCount: rows.length,
    popRows: card.querySelectorAll('.dsh-pitwall-archivepop-row').length,
    dragh: localStorage.getItem('dsh-pitwall:dragh'),
  }
}

const mockArchiveRoute = (p) => p.route('**/plugin**', async (route) => {
  const url = route.request().url()
  if (/archive/i.test(url)) {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, ids: ['ARC001', 'ARC002'], items: Array.from({ length: 12 }, (_, i) => ({ id: 'ARC' + String(i).padStart(3, '0'), title: '已归档历史会话 ' + i })) }),
    })
  } else {
    await route.continue()
  }
})

async function openCompact(opts) {
  const data = opts.data
  const { ctx, page } = await openBoard({
    browser, port: PORT, settle: 1200, hour: 14,
    context: { viewport: { width: opts.vw || 1000, height: opts.vh || 900 }, deviceScaleFactor: 1 },
    beforeMount: async (p) => {
      if (opts.mockArchive) await mockArchiveRoute(p)
      await p.evaluate((arg) => {
        localStorage.clear()
        for (const [k, v] of Object.entries(arg.ls)) localStorage.setItem('dsh-pitwall:' + k, v)
        window.__current = 'S0'
      }, { ls: opts.ls })
      await p.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map(Object.entries(arg.status))), data)
    },
  })
  await page.waitForTimeout(800)
  return { ctx, page }
}

const baseLs = { expanded: '1', hinted: '1', width: 'compact', skin: 'deepseek', fx: 'lite', filter: 'all', showall: '1' }
const d2 = mkData(2, 6)

// ── ① 窄版 + 遗留 dragh=800（模拟先生满宽拖过高度后切到窄版）────────────────────
const a = await openCompact({ ls: Object.assign({}, baseLs, { dragh: '800' }), data: d2 })
const g0 = await a.page.evaluate(geom)
check('窄版 + 预置 dragh=800：卡片按内容自动高（inline height 为空，高 < 360，不被撑到 800）',
  g0.mode === 'compact' && g0.w === 264 && g0.inlineH === '' && g0.h < 360,
  JSON.stringify({ mode: g0.mode, w: g0.w, inlineH: g0.inlineH, h: g0.h }))
check('窄版遗留 dragh 记录不被抹掉（localStorage 仍保留 800，供切回满宽使用）',
  g0.dragh === '800', 'dragh=' + String(g0.dragh))
check('窄版底栏紧贴最后可见行，无大片空白（foot.top − 末行.bottom ≤ 16px，卡片底边贴底栏 ≤6px）',
  g0.gapFootLastRow !== null && g0.gapFootLastRow >= -1 && g0.gapFootLastRow <= 16 && g0.footBottomToCardBottom >= 0 && g0.footBottomToCardBottom <= 6,
  `gapFootLastRow=${g0.gapFootLastRow} cardBottomPad=${g0.footBottomToCardBottom} cardH=${g0.h} footH=${g0.footH}`)

// ── ② 干净 localStorage（dragh 为空）同场景 → 高度与带 800 一致 ────────────────────
const clean = await openCompact({ ls: baseLs, data: d2 })
const gc = await clean.page.evaluate(geom)
check('窄版 + dragh 为空：自动高度与带 dragh=800 完全一致（差 ≤ 2px），末行到底栏间距 ≤ 16px',
  Math.abs(gc.h - g0.h) <= 2 && gc.gapFootLastRow <= 16 && gc.inlineH === '',
  `cleanH=${gc.h} dragH800卡片H=${g0.h} gap=${gc.gapFootLastRow}`)
await clean.ctx.close()

// ── ③ 增删行 → 高度跟随、顶边稳定、稳定后不抖 ───────────────────────────────────
const d5 = mkData(5, 6)
await a.page.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map(Object.entries(arg.status))), d5)
await a.page.waitForTimeout(700)
const gAdd = await a.page.evaluate(geom)
await a.page.waitForTimeout(400)
const gAdd2 = await a.page.evaluate(geom)
check('窄版增行后高度撑开且底栏仍贴末行（高度增加 >20px，末行到底栏间距 ≤16px）',
  gAdd.h > g0.h + 20 && gAdd.gapFootLastRow <= 16 && gAdd.inlineH === '',
  `${g0.h} → ${gAdd.h}，gap=${gAdd.gapFootLastRow}`)
check('窄版增行后顶边稳定不乱跳（顶边位移 ≤8px），且静置后高度/顶边零抖动',
  Math.abs(gAdd.top - g0.top) <= 8 && Math.abs(gAdd2.h - gAdd.h) < 0.5 && Math.abs(gAdd2.top - gAdd.top) < 0.5,
  `top ${g0.top} → ${gAdd.top} → ${gAdd2.top}，h ${gAdd.h} → ${gAdd2.h}`)

await a.page.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map(Object.entries(arg.status))), d2)
await a.page.waitForTimeout(700)
const gBack = await a.page.evaluate(geom)
check('窄版删回原行数后高度收回初始值（差 ≤4px），顶边回到原位（差 ≤4px）',
  Math.abs(gBack.h - g0.h) <= 4 && Math.abs(gBack.top - g0.top) <= 4,
  `h ${g0.h} → ${gAdd.h} → ${gBack.h}，top ${g0.top} → ${gBack.top}`)

// ── ④ 归档弹层开关、flash 出现/消失 → 高度跟随伸缩 ─────────────────────────────
await mockArchiveRoute(a.page)
await contextMenu(a.page.locator('.dsh-pitwall-foot').first(), { timeout: 4000 })
await expandMenuMore(a.page)
await a.page.click('.dsh-pitwall-archived')
await a.page.waitForTimeout(800)
const gPop = await a.page.evaluate(geom)
check('窄版打开归档弹层后卡片随之撑高（+20px 以上），弹层底边与底栏间距正常（≤16px）',
  gPop.popRows === 12 && gPop.h > gBack.h + 20 && gPop.popToFootGap !== null && gPop.popToFootGap <= 16 && gPop.bottom <= gPop.vh,
  `popRows=${gPop.popRows} popH=${gPop.popH} h=${gPop.h} popToFoot=${gPop.popToFootGap}`)
await contextMenu(a.page.locator('.dsh-pitwall-foot').first(), { timeout: 4000 })
await expandMenuMore(a.page)
await a.page.click('.dsh-pitwall-archived')
await a.page.waitForTimeout(700)
const gPopOff = await a.page.evaluate(geom)
check('窄版关闭归档弹层后卡片缩回原高（差 ≤4px），顶边回原位',
  Math.abs(gPopOff.h - gBack.h) <= 4 && Math.abs(gPopOff.top - gBack.top) <= 4 && gPopOff.popH === 0,
  `h=${gPopOff.h} top=${gPopOff.top}`)

await contextMenu(a.page.locator('.dsh-pitwall-foot').first(), { timeout: 4000 })
await a.page.click('.dsh-pitwall-menu [data-r239-refresh="1"]')
await a.page.waitForTimeout(350)
const gFlash = await a.page.evaluate(geom)
await a.page.waitForTimeout(1800)
const gFlashOff = await a.page.evaluate(geom)
check('窄版 flash 出现时卡片撑高（含 flash 高度）、消失后收回原高且顶边不动',
  gFlash.flashH > 10 && gFlash.h >= gFlashOff.h + gFlash.flashH - 6 && gFlashOff.flashH === 0
    && Math.abs(gFlashOff.h - gBack.h) <= 4 && Math.abs(gFlashOff.top - gBack.top) <= 4,
  `flashH=${gFlash.flashH} h: ${gBack.h} → ${gFlash.h} → ${gFlashOff.h}，top=${gFlashOff.top}`)

// ── ⑤ 窄版 ↔ 满宽切换：满宽继续吃 dragH=800，R210 键盘调高度/Home 回自动正常 ─────────
await contextMenu(a.page.locator('.dsh-pitwall-foot').first(), { timeout: 4000 })
await a.page.click('.dsh-pitwall-menu [data-r239-width="1"]')
await a.page.waitForTimeout(700)
const gFull = await a.page.evaluate(geom)
check('窄版切回满宽：恢复满宽 344 且应用保留的 dragH=800、渲染高度把手',
  gFull.mode === 'full' && gFull.w === 344 && Math.abs(gFull.h - 800) <= 4 && gFull.hasHresizer,
  JSON.stringify({ mode: gFull.mode, w: gFull.w, h: gFull.h, inlineH: gFull.inlineH }))

await a.page.evaluate(() => document.querySelector('.dsh-pitwall-hresizer').focus())
await a.page.keyboard.press('ArrowDown')
await a.page.waitForTimeout(400)
const gKey = await a.page.evaluate(geom)
check('切回满宽后 R210 键盘 ↓ 调高度正常（+16px、写盘 dragh、顶边不动）',
  Math.abs(gKey.h - (gFull.h + 16)) <= 2 && gKey.dragh === String(Math.round(gKey.h)) && Math.abs(gKey.top - gFull.top) <= 2,
  `h ${gFull.h} → ${gKey.h}，dragh=${gKey.dragh}，top ${gFull.top} → ${gKey.top}`)

await a.page.keyboard.press('Home')
await a.page.waitForTimeout(300)
const gHome = await a.page.evaluate(geom)
check('切回满宽后 R210 Home 回自动正常（dragh 清空、inline height 清空）',
  gHome.dragh === null && gHome.inlineH === '',
  `dragh=${String(gHome.dragh)} inlineH="${gHome.inlineH}"`)

await a.page.click('.dsh-pitwall-w')
await a.page.waitForTimeout(700)
const gFullBackCompact = await a.page.evaluate(geom)
check('满宽再切回窄版：恢复 264 宽与窄版内容自动高（<360，不被旧 800 高度残留撑开）',
  gFullBackCompact.mode === 'compact' && gFullBackCompact.w === 264 && gFullBackCompact.inlineH === '' && gFullBackCompact.h < 360,
  `mode=${gFullBackCompact.mode} w=${gFullBackCompact.w} h=${gFullBackCompact.h}`)
await a.ctx.close()

// ── ⑥ 窄版超高内容：卡片封顶、底边不出屏、.body 内部可滚到底 ───────────────────────
const dMany = mkData(12, 8)
const c = await openCompact({
  vw: 800, vh: 420, mockArchive: true,
  ls: Object.assign({}, baseLs, { dragh: '800' }),
  data: dMany,
})
await contextMenu(c.page.locator('.dsh-pitwall-foot').first(), { timeout: 4000 })
await expandMenuMore(c.page)
await c.page.click('.dsh-pitwall-archived')
await c.page.waitForTimeout(900)
const gOver = await c.page.evaluate(geom)
check('窄版超高内容封顶：卡片高度 ≤ vh−20（+1 容差）、底边不出屏、顶边 ≥0，不受 dragh=800 撑破视口',
  gOver.mode === 'compact' && gOver.h <= gOver.vh - 20 + 1 && gOver.bottom <= gOver.vh && gOver.top >= 0 && gOver.inlineH === '',
  `h=${gOver.h} top=${gOver.top} bottom=${gOver.bottom} vh=${gOver.vh}`)

const sc = await c.page.evaluate(() => {
  const b = document.querySelector('.dsh-pitwall-body')
  b.scrollTop = b.scrollHeight
  return new Promise((res) => setTimeout(() => {
    const rows = Array.from(b.querySelectorAll('.dsh-pitwall-row'))
    const last = rows[rows.length - 1].getBoundingClientRect()
    const br = b.getBoundingClientRect()
    res({ st: b.scrollTop, max: b.scrollHeight - b.clientHeight, lastVisible: last.bottom <= br.bottom + 1 && last.top >= br.top - 1 })
  }, 300))
})
check('窄版超高时 .body overflow-y:auto 溢出且能滚到底（scrollTop 到顶差 ≤2，最后一条完整可见）',
  gOver.bodySH > gOver.bodyCH && gOver.overflowY === 'auto' && sc.max > 0 && Math.abs(sc.st - sc.max) <= 2 && sc.lastVisible,
  `scrollH=${gOver.bodySH} clientH=${gOver.bodyCH} overflowY=${gOver.overflowY} st=${sc.st} max=${sc.max} lastVisible=${sc.lastVisible}`)

await c.ctx.close()
await browser.close()
server.close()
console.log(failed === 0 ? '\nR229 窄版自动高度 全部通过 ✅' : '\n有 ' + failed + ' 条没过')
process.exit(failed === 0 ? 0 : 1)
