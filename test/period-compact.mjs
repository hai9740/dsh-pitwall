// 周期标签在「紧凑行」上必须可见（第 169 轮）
//
// 背景：窄版紧凑行（旧版隔天行；R230 后为「B 层 1 小时内动态」紧凑行）曾被 CSS
// 直接加 `.ptag{display:none}` —— 先生给一个会话打上每月，屏幕上什么都没有。
// 手动打的标是用户的决定，任何布局档都不许隐藏。R230 后紧凑行样本取 1 小时内的 idle（B 层）。
//
// 这组只守一件事：旧会话行被压扁后，周期标签仍然画出来、落在卡片里、不把行撑高。
import { startServer, launch, openBoard, contextMenu } from './harness.mjs'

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
}
const byId = {
  OLD: { id: 'OLD', title: '车辆维修台账', cwd: 'D:/x', updatedAt: now - 20 * 60e3, blank: false, origin: 'user' },
  AUTO: { id: 'AUTO', title: '每周五周报', cwd: 'D:/x', updatedAt: now - 25 * 60e3, blank: false, origin: 'user' },
  NEW: { id: 'NEW', title: '今天的会话', cwd: 'D:/x', updatedAt: now - 5 * 60e3, blank: false, origin: 'user' },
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
    // NEW 给在跑状态：成为窄版 A 类重点完整行（compact !== '1'）；OLD/AUTO 为 B 类紧凑行
    await p.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map([['NEW', { running: true }]])), { ids: ['OLD', 'AUTO', 'NEW'], byId })
  },
})

await page.waitForTimeout(900)

const look = await page.evaluate(() => {
  const rows = Array.from(document.querySelectorAll('.dsh-pitwall-row'))
  const card = document.querySelector('.dsh-pitwall-card')
  const box = (el) => {
    const r = el.getBoundingClientRect()
    return { l: r.left, r: r.right, w: r.width, h: r.height }
  }
  return {
    card: card ? box(card) : null,
    // 第177轮产品评审：紧凑/窄条下「按周期」按钮不能是可点却无操作的空按钮
    pv: (() => {
      const b = document.querySelector('.dsh-pitwall-pv')
      return b ? { disabled: b.disabled === true, title: b.title || '' } : null
    })(),
    skinBtn: (() => {
      const b = document.querySelector('.dsh-pitwall-skin')
      return b ? { text: b.textContent || '', title: b.title || '' } : null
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
      }
    }),
  }
})

const rowOf = (t) => look.rows.find((r) => r.title.indexOf(t) >= 0)
const old = rowOf('车辆维修台账')
const auto = rowOf('每周五周报')
const today = rowOf('今天的会话')

check('旧会话行确实被压成紧凑行', old !== undefined && old.compact === '1' && old.row.h <= 24, old ? `compact=${old.compact} h=${Math.round(old.row.h)}` : 'NOROW')
check('手动标签在紧凑行上可见', old !== undefined && old.hasPill && old.display !== 'none' && old.pill.h >= 10, old ? `${old.display} h=${old.pill ? Math.round(old.pill.h) : 0}` : 'NOROW')
check('手动标签文字正确', old !== undefined && old.text === '每月' && old.src === 'manual', old ? old.text + '/' + old.src : 'NOROW')
check('自动标签在紧凑行上也可见', auto !== undefined && auto.hasPill && auto.display !== 'none' && auto.text === '每周', auto ? `${auto.display} ${auto.text}` : 'NOROW')
check('标签落在卡片内', old !== undefined && look.card !== null && old.pill.r <= look.card.r + 1 && old.pill.l >= look.card.l - 1, old && look.card ? `pill ${Math.round(old.pill.l)}..${Math.round(old.pill.r)} card ${Math.round(look.card.l)}..${Math.round(look.card.r)}` : 'NA')
check('标签不把紧凑行撑高', old !== undefined && old.row.h <= 26, old ? `h=${Math.round(old.row.h)}` : 'NOROW')
check('紧凑行没有横向溢出', old !== undefined && old.overflow <= 1, old ? `overflow=${old.overflow}` : 'NOROW')
check('今天的正常行不受影响', today !== undefined && today.compact === null && today.row.h >= 40, today ? `compact=${today.compact} h=${Math.round(today.row.h)}` : 'NOROW')

check('紧凑/窄条下「周期」按钮置灰并说明原因', look.pv !== null && look.pv.disabled === true && /全宽/.test(look.pv.title), look.pv ? 'disabled=' + look.pv.disabled + ' title=' + look.pv.title : 'NOBTN')
// R238：窄版换肤入口从底栏收进表头右键菜单，断言标准不降级（◐ 且 title 非空，并点击验换肤生效）
await contextMenu(page.locator('.dsh-pitwall-head').first(), { timeout: 4000 })
const menuSkin = await page.evaluate(() => {
  const b = document.querySelector('.dsh-pitwall-menu .dsh-pitwall-skin')
  return b ? { text: b.textContent || '', title: b.title || '' } : null
})
check('窄版表头右键菜单有换肤入口 ◐', menuSkin !== null && menuSkin.text === '◐' && menuSkin.title.length > 0, menuSkin ? menuSkin.text + ' / ' + menuSkin.title : 'NOBTN')
await page.locator('.dsh-pitwall-menu .dsh-pitwall-skin').click()
await page.waitForTimeout(250)
const skinAfter = await page.evaluate(() => ({ stored: localStorage.getItem('dsh-pitwall:skin'), node: (document.querySelector('.dsh-pitwall-node') || {}).getAttribute('data-skin') }))
check('窄版点 ◐ 换肤生效', skinAfter.stored === 'deepseek' && skinAfter.node === 'deepseek', JSON.stringify(skinAfter))
await ctx.close()
await browser.close()
server.close()
console.log(failed === 0 ? '\n紧凑行周期标签 10 条全过 ✅' : `\n有 ${failed} 项不对`)
process.exit(failed === 0 ? 0 : 1)
