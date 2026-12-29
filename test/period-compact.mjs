// 周期标签在「窄版 CompactRow 不渲染 ptag，但信息不丢；满宽紧凑行上必须可见」（第 169 轮 / R239 适配）
//
// 背景：窄版紧凑行（旧版隔天行；R230 后为「B 层 1 小时内动态」紧凑行）曾被 CSS
// 直接加 `.ptag{display:none}` —— 先生给一个会话打上每月，屏幕上什么都没有。
// R239 先生新规格：窄版 A/B 两层一律不显示 `.ptag`，周期标签信息改走 aria-label / hover title；
// 满宽 Row 的周期标签渲染与几何一字不动，本组改在满宽上守「手动/自动标签可见、文案正确、落在卡片内、不撑高、不溢出」。
import { startServer, launch, openBoard, contextMenu, expandMenuMore } from './harness.mjs'

const PORT = 8987
let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : ''))
}

const now = Date.now()
const sessions = {
  OLD: {
    total: 1200, failed: false, plan: false, ctx: null, todos: null, events: null,
    title: '车辆维修台账', model: { provider: 'magpie', model: 'workbuddy/deepseek-v4.1-flash' }, cwd: 'D:/x', period: null,
  },
  AUTO: {
    total: 900, failed: false, plan: false, ctx: null, todos: null, events: null,
    title: '每周五周报', model: { provider: 'magpie', model: 'workbuddy/deepseek-v4.1-flash' }, cwd: 'D:/x',
    period: { key: 'week', label: '', evidence: '每周五给我出一份周报' },
  },
  NEW: {
    total: 500, failed: false, plan: false, ctx: null, todos: null, events: null,
    title: '今天的会话', model: { provider: 'magpie', model: 'workbuddy/deepseek-v4.1-flash' }, cwd: 'D:/x', period: null,
  },
  PLAIN: {
    total: 1200, failed: false, plan: false, ctx: null, todos: null, events: null,
    title: '无标签对照行', model: { provider: 'magpie', model: 'workbuddy/deepseek-v4.1-flash' }, cwd: 'D:/x', period: null,
  },
}
const byId = {
  OLD: { id: 'OLD', title: '车辆维修台账', cwd: 'D:/x', updatedAt: now - 20 * 60e3, blank: false, origin: 'user' },
  AUTO: { id: 'AUTO', title: '每周五周报', cwd: 'D:/x', updatedAt: now - 25 * 60e3, blank: false, origin: 'user' },
  NEW: { id: 'NEW', title: '今天的会话', cwd: 'D:/x', updatedAt: now - 5 * 60e3, blank: false, origin: 'user' },
  PLAIN: { id: 'PLAIN', title: '无标签对照行', cwd: 'D:/x', updatedAt: now - 20 * 60e3, blank: false, origin: 'user' },
}

const server = await startServer(PORT, { sessions })
const browser = await launch()
const { ctx, page } = await openBoard({
  browser, port: PORT, settle: 1400, hour: 14,
  context: { viewport: { width: 720, height: 980 } },
  beforeMount: async (p) => {
    await p.evaluate(() => {
      localStorage.clear()
      for (const [k, v] of Object.entries({ expanded: '1', hinted: '1', width: 'full', dragw: '300', skin: 'neutral', filter: 'all', showall: '1' })) {
        localStorage.setItem('dsh-pitwall:' + k, v)
      }
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
      // 先生手动给旧会话打的「每月」
      localStorage.setItem('dsh-pitwall:period-tags', JSON.stringify({
        OLD: { key: 'month', label: '', source: 'manual', at: Date.now(), evidence: '' },
      }))
    })
    // NEW 给在跑状态：成为窄版 A 类重点完整行；OLD/AUTO 为 B 类紧凑行；PLAIN 为无标签对照行
    await p.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map([['NEW', { running: true }]])), { ids: ['OLD', 'AUTO', 'NEW'], byId })
  },
})

await page.waitForTimeout(900)

const snap = () => {
  const rows = Array.from(document.querySelectorAll('.dsh-pitwall-row'))
  const card = document.querySelector('.dsh-pitwall-card')
  const box = (el) => {
    const r = el.getBoundingClientRect()
    return { l: r.left, r: r.right, w: r.width, h: r.height }
  }
  return {
    card: card ? box(card) : null,
    mode: card ? card.getAttribute('data-mode') : null,
    // 第177轮产品评审：紧凑/窄条下「按周期」按钮不能是可点却无操作的空按钮（R239 收进菜单并置灰）
    pv: (() => {
      const b = document.querySelector('.dsh-pitwall-pv')
      return b ? { disabled: b.disabled === true, title: b.title || '' } : null
    })(),
    rows: rows.map((row) => {
      const ttl = row.querySelector('.dsh-pitwall-ttl')
      const pill = row.querySelector('.dsh-pitwall-ptag')
      const cs = pill ? getComputedStyle(pill) : null
      return {
        title: ttl ? ttl.textContent : '',
        compact: row.getAttribute('data-compact'),
        row: box(row),
        hasPill: !!pill,
        text: pill ? pill.textContent : '',
        src: pill ? pill.getAttribute('data-src') : '',
        display: cs ? cs.display : 'no-pill',
        pill: pill ? box(pill) : null,
        overflow: row.scrollWidth - row.clientWidth,
        aria: row.getAttribute('aria-label') || '',
        titleAttr: row.getAttribute('title') || '',
      }
    }),
  }
}
const look = await page.evaluate(snap)
const rowOf = (s, t) => s.rows.find((r) => r.title.indexOf(t) >= 0)
const old = rowOf(look, '车辆维修台账')
const auto = rowOf(look, '每周五周报')
const today = rowOf(look, '今天的会话')

check('旧会话行确实被压成紧凑行', old !== undefined && old.compact === '1' && old.row.h <= 24, old ? `compact=${old.compact} h=${Math.round(old.row.h)}` : 'NOROW')
check('R239 窄版 A/B 两层均不渲染 .ptag', [old, auto, today].every((r) => r !== undefined && !r.hasPill),
  JSON.stringify([old, auto, today].map((r) => r && { title: r.title, hasPill: r.hasPill })))
check('R239 窄版周期标签信息仍在 aria-label / hover title 中（视觉精简 ≠ 信息丢失）',
  old !== undefined && old.aria.includes('每月') && old.titleAttr.includes('每月')
  && auto !== undefined && auto.aria.includes('每周') && auto.titleAttr.includes('每周'),
  JSON.stringify({ oldAria: old && old.aria, oldTitle: old && old.titleAttr, autoAria: auto && auto.aria }))

// R238：窄版换肤入口从底栏收进表头右键菜单，断言标准不降级（◐ 且 title 非空，并点击验换肤生效）
await contextMenu(page.locator('.dsh-pitwall-foot').first(), { timeout: 4000 })
await expandMenuMore(page)
const pvMenu = await page.evaluate(() => {
  const b = document.querySelector('.dsh-pitwall-menu [data-r239-pv="1"]')
  return b ? { disabled: b.disabled === true, title: b.title || '' } : null
})
check('R239 窄版表头无「周期」按钮，周期视图入口收进表头右键菜单并置灰说明「展开成全宽后才能按周期分组」',
  look.pv === null && pvMenu !== null && pvMenu.disabled === true && /全宽/.test(pvMenu.title),
  JSON.stringify({ pv: look.pv, pvMenu }))
const menuSkin = await page.evaluate(() => {
  const b = document.querySelector('.dsh-pitwall-menu .dsh-pitwall-skin:not(.dsh-pitwall-iconstyle)')
  return b ? { text: b.textContent || '', title: b.title || '' } : null
})
check('窄版表头右键菜单有换肤入口 ◐', menuSkin !== null && menuSkin.text === '◐' && menuSkin.title.length > 0, menuSkin ? menuSkin.text + ' / ' + menuSkin.title : 'NOBTN')
  await page.locator('.dsh-pitwall-menu .dsh-pitwall-skin:not(.dsh-pitwall-iconstyle)').click()
await page.waitForTimeout(250)
const skinAfter = await page.evaluate(() => ({ stored: localStorage.getItem('dsh-pitwall:skin'), node: (document.querySelector('.dsh-pitwall-node') || {}).getAttribute('data-skin') }))
check('窄版点 ◐ 换肤生效', skinAfter.stored === 'deepseek' && skinAfter.node === 'deepseek', JSON.stringify(skinAfter))

// R239：切到满宽（仍保持 300 dragw 的紧凑视觉），在同一条手动/自动标签上守住原 4 条几何与文案断言
await contextMenu(page.locator('.dsh-pitwall-foot').first(), { timeout: 4000 })
await page.click('.dsh-pitwall-menu [data-r239-width="1"]')
await page.evaluate(() => {
  window.__set(['OLD', 'AUTO', 'NEW', 'PLAIN'], window.__stubState.sessions.byId, new Map([['NEW', { running: true }]]))
})
await page.waitForTimeout(700)
const full = await page.evaluate(snap)
const fOld = rowOf(full, '车辆维修台账')
const fAuto = rowOf(full, '每周五周报')
const fToday = rowOf(full, '今天的会话')
const fPlain = rowOf(full, '无标签对照行')
check('满宽紧凑行手动标签可见', full.mode === 'full' && fOld !== undefined && fOld.hasPill && fOld.display !== 'none' && fOld.pill.h >= 10, fOld ? `${fOld.display} h=${fOld.pill ? Math.round(fOld.pill.h) : 0}` : 'NOROW')
check('满宽紧凑行手动标签文字正确', fOld !== undefined && fOld.text === '每月' && fOld.src === 'manual', fOld ? fOld.text + '/' + fOld.src : 'NOROW')
check('满宽紧凑行自动标签也可见', fAuto !== undefined && fAuto.hasPill && fAuto.display !== 'none' && fAuto.text === '每周', fAuto ? `${fAuto.display} ${fAuto.text}` : 'NOROW')
check('满宽标签落在卡片内', fOld !== undefined && full.card !== null && fOld.pill.r <= full.card.r + 1 && fOld.pill.l >= full.card.l - 1, fOld && full.card ? `pill ${Math.round(fOld.pill.l)}..${Math.round(fOld.pill.r)} card ${Math.round(full.card.l)}..${Math.round(full.card.r)}` : 'NA')
check('满宽标签不把行撑高（与无标签对照行高度差 ≤2px）', fOld !== undefined && fPlain !== undefined && Math.abs(fOld.row.h - fPlain.row.h) <= 2, fOld && fPlain ? `tagged=${Math.round(fOld.row.h)} plain=${Math.round(fPlain.row.h)}` : 'NA')
check('满宽紧凑行没有横向溢出', fOld !== undefined && fOld.overflow <= 1, fOld ? `overflow=${fOld.overflow}` : 'NOROW')
check('满宽今天的正常行不受影响', fToday !== undefined && fToday.compact === null && fToday.row.h >= 40, fToday ? `compact=${fToday.compact} h=${Math.round(fToday.row.h)}` : 'NOROW')

await ctx.close()
await browser.close()
server.close()
console.log(failed === 0 ? '\n周期标签与窄版表头 14 条全过 ✅' : `\n有 ${failed} 项不对`)
process.exit(failed === 0 ? 0 : 1)
