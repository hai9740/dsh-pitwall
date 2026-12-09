// 收起态窄条的「溢出」行为（第 166 轮）
//
// 为什么要有这一组：第 165 轮把方点换成来源图标后，一排仍然只画 10 颗
// （`picked.slice(0, 10)`），第 11 条起被**悄悄丢掉** —— 主数字可能写着「要你管 12」，
// 下面只有 10 颗点，看的人没有任何线索知道少了两条。这一轮把最后一格改成「＋N」芯片：
// 9 颗会话点 + 1 颗告示，N = 没画出来的条数，点它展开面板。
//
// 判据分三层：
//   ① 结构：12 条 → 10 个槽位、最后一颗是芯片、文字「＋3」、不是会话（没有 img/徽章）；
//   ② 边界：正好 10 条不画芯片（不能把最后一条真会话挤掉）；4 条更不该画；
//   ③ 行为：点芯片 / 键盘 Enter 都只做「展开」，不切会话、不丢焦点。
import { startServer, launch, openBoard } from './harness.mjs'

const mk = (o) => Object.assign({
  total: 400, failed: false, turnOpen: false, lastStepKind: '', step: null, tools: null,
  verify: null, events: null, git: null, cwd: 'D:/x', plan: false, goal: null,
  todos: null, model: null, ctx: null,
}, o || {})

let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : ''))
}

const IDLE4 = [
  { id: 'A1', title: '会话一', phase: 'idle' },
  { id: 'A2', title: '会话二', phase: 'idle' },
  { id: 'A3', title: '会话三', phase: 'idle' },
  { id: 'A4', title: '会话四', phase: 'idle' },
]
const TEN = Array.from({ length: 10 }, (_, i) => ({ id: 'T' + i, title: '满十第 ' + (i + 1) + ' 条', phase: 'wait' }))
// 8 等我 + 4 失败 = 12 条要你管：按阶段排序后，画出来的 9 颗里 8 橙 1 红，
// 没画出来的 3 条（1 等我 + 2 失败）由「＋3」交代。
const TWELVE = [
  ...Array.from({ length: 8 }, (_, i) => ({ id: 'W' + i, title: '等我第 ' + (i + 1) + ' 条', phase: 'wait' })),
  ...Array.from({ length: 4 }, (_, i) => ({ id: 'F' + i, title: '失败第 ' + (i + 1) + ' 条', phase: 'fail' })),
]

async function mount(port, cases) {
  const sessions = {}
  const byId = {}
  const ids = []
  const now = Date.now()
  cases.forEach((c, i) => {
    ids.push(c.id)
    sessions[c.id] = mk({ total: 1000, failed: c.phase === 'fail', model: { provider: 'magpie', model: 'workbuddy/deepseek-v4.1-flash' } })
    byId[c.id] = { id: c.id, title: c.title, cwd: 'D:/x', updatedAt: now - (i + 1) * 60_000, blank: false, origin: 'user' }
  })
  const server = await startServer(port, { sessions })
  const browser = await launch()
  const { ctx, page } = await openBoard({
    browser, port, settle: 2600, hour: 14,
    context: { viewport: { width: 760, height: 1000 }, deviceScaleFactor: 2 },
    beforeMount: async (p) => {
      await p.evaluate(() => {
        localStorage.clear()
        for (const [k, v] of Object.entries({
          expanded: '0', hinted: '1', width: 'rail', skin: 'biotech', filter: 'all', showall: '1',
        })) localStorage.setItem('dsh-pitwall:' + k, v)
        localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
      })
      await p.evaluate((arg) => {
        const st = new Map()
        for (const c of arg.cases) {
          if (c.phase === 'wait') {
            st.set(c.id, { pendingInteraction: { kind: 'approval', key: 'k' + c.id, toolName: 'Bash', displayReason: { zh: '测试' }, get answerable() { return true }, answer() { return Promise.resolve() } } })
          }
        }
        window.__set(arg.ids, arg.byId, st)
      }, { ids, byId, cases })
    },
  })
  await page.waitForTimeout(900)
  return { server, browser, ctx, page }
}

// 有等我/失败时面板会自动弹开（产品既有行为），先点收起才看得到窄条。
async function collapseIfOpen(page) {
  const canCollapse = await page.evaluate(() => {
    const btn = document.querySelector('.dsh-pitwall-x')
    if (btn === null) return false
    const r = btn.getBoundingClientRect()
    return btn.closest('[inert]') === null && r.width > 0 && r.height > 0
  })
  if (canCollapse) {
    await page.locator('.dsh-pitwall-x').click()
    await page.waitForTimeout(900)
  }
  await page.addStyleTag({ content: '*{transition:none!important;animation:none!important}' })
}

const readRail = (page) => page.evaluate(() => {
  const dots = Array.from(document.querySelectorAll('.dsh-pitwall-raildot'))
  const chip = document.querySelector('.dsh-pitwall-railmore')
  const stat = document.querySelector('.dsh-pitwall-railstat b')
  const card = document.querySelector('.dsh-pitwall-card')
  const d0 = dots.length > 0 ? dots[0].getBoundingClientRect() : null
  const cb = chip === null ? null : chip.getBoundingClientRect()
  const cs = chip === null ? null : getComputedStyle(chip)
  return {
    n: dots.length,
    kinds: dots.map((d) => d.getAttribute('data-dot')),
    chip: chip === null ? null : {
      text: (chip.textContent || '').trim(),
      title: chip.getAttribute('title'),
      aria: chip.getAttribute('aria-label'),
      w: cb.width, h: cb.height,
      cx: cb.left + cb.width / 2,
      border: cs.borderTopStyle,
      img: chip.querySelector('img') !== null,
      badge: chip.querySelector('[class*="-railbadge"]') !== null,
      last: dots[dots.length - 1] === chip,
    },
    need: stat === null ? null : stat.textContent,
    dotCx: d0 === null ? null : d0.left + d0.width / 2,
    cardW: card === null ? 0 : card.getBoundingClientRect().width,
  }
})

const isOpen = (page) => page.evaluate(() => {
  const card = document.querySelector('.dsh-pitwall-card')
  const btn = document.querySelector('.dsh-pitwall-x')
  return {
    cardW: card === null ? 0 : card.getBoundingClientRect().width,
    xVisible: btn !== null && btn.closest('[inert]') === null && btn.getBoundingClientRect().width > 0,
  }
})

// ── ① 12 条：9 颗会话点 + 1 颗「＋3」 ─────────────────────────────────────
const RAIL_BASE_PORT = 9171
const b = await mount(RAIL_BASE_PORT, TWELVE)
await collapseIfOpen(b.page)
const rb = await readRail(b.page)
console.log('  12 条 → ' + JSON.stringify({ n: rb.n, kinds: rb.kinds.join(','), chip: rb.chip && rb.chip.text, need: rb.need }))
check('**12 条要你管时，主数字说 12**', rb.need === '12', 'need=' + rb.need)
check('**槽位总数仍是 10（9 会话 + 1 告示）**', rb.n === 10, 'n=' + rb.n)
check('**最后一颗是「＋3」芯片**', rb.chip !== null && rb.chip.last === true && rb.chip.text === '+3', JSON.stringify(rb.chip))
check('**前 9 颗仍是真会话（8 等我 + 1 失败，失败没被全挤掉）**',
  rb.kinds.slice(0, 9).filter((k) => k === 'wait').length === 8 &&
  rb.kinds.slice(0, 9).filter((k) => k === 'fail').length === 1,
  rb.kinds.join(','))
check('**芯片不是会话：没有来源图标、没有阶段徽章**',
  rb.chip !== null && rb.chip.img === false && rb.chip.badge === false, JSON.stringify(rb.chip && { img: rb.chip.img, badge: rb.chip.badge }))
check('**芯片与方点同尺寸 16x16、横向居中对齐**',
  rb.chip !== null && Math.round(rb.chip.w) === 16 && Math.round(rb.chip.h) === 16 && Math.abs(rb.chip.cx - rb.dotCx) <= 0.6,
  JSON.stringify(rb.chip && { w: rb.chip.w, h: rb.chip.h, cx: rb.chip.cx, dotCx: rb.dotCx }))
check('**芯片用虚框，和实名方点一眼分开**', rb.chip !== null && rb.chip.border === 'dashed', rb.chip && rb.chip.border)
check('**芯片的读屏名说了「还有 3 条」，又没冒充会话**',
  rb.chip !== null && /3/.test(rb.chip.aria || '') && /点开/.test(rb.chip.aria || '') && !/·/.test(rb.chip.aria || ''),
  rb.chip && rb.chip.aria)

// ── ② 点芯片 = 展开面板 ───────────────────────────────────────────────────
await b.page.locator('.dsh-pitwall-railmore').click()
await b.page.waitForTimeout(600)
const open1 = await isOpen(b.page)
check('**点「＋3」只展开面板**', open1.cardW > 250 && open1.xVisible, JSON.stringify(open1))

// ── ③ 键盘 Enter 也展开（不能被 node 级 onKeyDown 吃掉） ─────────────────
await collapseIfOpen(b.page)
const kb = await readRail(b.page)
if (kb.chip !== null) {
  await b.page.locator('.dsh-pitwall-railmore').focus()
  await b.page.keyboard.press('Enter')
  await b.page.waitForTimeout(600)
}
const open2 = await isOpen(b.page)
check('**键盘 Enter 落在芯片上也是展开，不是切会话**', kb.chip !== null && open2.cardW > 250 && open2.xVisible, JSON.stringify(open2))
await b.ctx.close(); await b.browser.close(); b.server.close()

// ── ④ 边界：正好 10 条不画芯片（最后一条真会话不许被挤掉） ──────────────
const c = await mount(RAIL_BASE_PORT + 1, TEN)
await collapseIfOpen(c.page)
const rc = await readRail(c.page)
check('**正好 10 条：10 颗全是会话，没有芯片**', rc.n === 10 && rc.chip === null && rc.kinds.every((k) => k === 'wait'), JSON.stringify({ n: rc.n, chip: rc.chip }))
await c.ctx.close(); await c.browser.close(); c.server.close()

// ── ⑤ 边界：4 条空闲会话不画芯片 ─────────────────────────────────────────
const d = await mount(RAIL_BASE_PORT + 2, IDLE4)
await collapseIfOpen(d.page)
const rd = await readRail(d.page)
check('**4 条：4 颗点，没有芯片**', rd.n === 4 && rd.chip === null, JSON.stringify({ n: rd.n, chip: rd.chip }))
await d.ctx.close(); await d.browser.close(); d.server.close()

console.log('')
console.log(failed === 0
  ? '窄条溢出：结构、边界、点击与键盘四处一致 ✓'
  : '有 ' + failed + ' 项失败 ✗')
process.exit(failed === 0 ? 0 : 1)
