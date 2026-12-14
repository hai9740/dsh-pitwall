// R194：视觉/无障碍/交互复审回归——实色菜单、真紧凑、24px 控件、行焦点、标题右键、清空焦点、菜单分组。
// 判据读真实 DOM / computed style / 真实键盘事件，不读声明值。
import { startServer, launch, openBoard, contextMenu } from './harness.mjs'

const PORT = 9038
const now = Date.now()
const ROWS = Array.from({ length: 8 }, (_, i) => ({
  id: 's' + String(i + 1),
  title: '会话 ' + String(i + 1),
  cwd: 'D:/x/w' + String(i + 1),
  updatedAt: now - i * 60000,
  blank: false,
  origin: 'user',
}))
const sessions = {}
const byId = {}
const ids = []
ROWS.forEach((r) => {
  ids.push(r.id)
  sessions[r.id] = { total: 1000 + r.id.length, failed: false, turnOpen: false, lastStepKind: 'end', step: null, tools: null, verify: null, events: null, git: null, cwd: r.cwd, plan: false, goal: null, todos: null, model: null, ctx: null }
  byId[r.id] = r
})

let pass = 0
let fail = 0
const check = (name, ok, detail) => {
  if (ok) pass += 1
  else fail += 1
  console.log((ok ? '✓ ' : '✗ ') + name + (detail !== undefined ? ' — ' + detail : ''))
}
const parseRgb = (s) => {
  const m = String(s).match(/rgba?\(([^)]+)\)/)
  if (m === null) return null
  const p = m[1].split(',').map((x) => Number(x.trim()))
  return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }
}
const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }
const lum = (c) => 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b)
const ratio = (a, b) => { const x = lum(a); const y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }

const server = await startServer(PORT, { sessions, totals: {} })
const browser = await launch()
let ctx = null
try {
  const opened = await openBoard({
    browser, port: PORT, settle: 1400,
    context: { viewport: { width: 760, height: 640 }, deviceScaleFactor: 1 },
    beforeMount: async (p) => p.evaluate(({ ids, byId }) => {
      localStorage.clear()
      for (const [k, v] of Object.entries({ expanded: '1', hinted: '1', width: 'full', skin: 'jade', filter: 'all', showall: '1', density: 'cozy' })) {
        localStorage.setItem('dsh-pitwall:' + k, v)
      }
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
      window.__set(ids, byId, new Map())
    }, { ids, byId }),
  })
  ctx = opened.ctx
  const page = opened.page
  await page.waitForTimeout(500)

  const body = await page.evaluate(() => {
    const b = document.querySelector('.dsh-pitwall-body')
    return { role: b.getAttribute('role'), directButtons: [...b.children].filter((x) => x.tagName === 'BUTTON').length }
  })
  check('列表容器 role=group（不再是非法 list）', body.role === 'group', String(body.role))
  check('列表直接子项没有裸 button', body.directButtons === 0, String(body.directButtons))

  // 标题光标与键盘首次 ↓
  const headCursor = await page.evaluate(() => getComputedStyle(document.querySelector('.dsh-pitwall-h')).cursor)
  check('标题是 pointer 不是 grab', headCursor === 'pointer', headCursor)
  await page.evaluate(() => document.querySelector('.dsh-pitwall-row').focus())
  await page.waitForTimeout(50)
  const first = await page.evaluate(() => { const a = document.activeElement; return a === null ? '' : (a.getAttribute('data-rowid') || '') })
  await page.keyboard.press('ArrowDown')
  const second = await page.evaluate(() => { const a = document.activeElement; return a === null ? '' : (a.getAttribute('data-rowid') || '') })
  check('行获得焦点后第一次 ↓ 真的移动', first !== '' && second !== '' && second !== first, `${first} → ${second}`)

  // 标题右键 → Esc 焦点回标题
  await contextMenu(page.locator('.dsh-pitwall-h'))
  await page.waitForTimeout(150)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(150)
  const afterEsc = await page.evaluate(() => document.activeElement === null ? '' : String(document.activeElement.className || ''))
  check('标题右键菜单 Esc 后焦点回标题', afterEsc.indexOf('dsh-pitwall-h') >= 0, afterEsc)
  // 菜单实色 + chip 高度 + 改名分组（用键盘 Enter 打开，避免点击被遮罩判定为 inert）
  await page.evaluate(() => document.querySelector('.dsh-pitwall-h').focus())
  await page.keyboard.press('Enter')
  await page.waitForTimeout(250)
  const menuInfo = await page.evaluate(() => {
    const menu = document.querySelector('.dsh-pitwall-menu')
    const skins = ['biotech', 'jade', 'cyber', 'deepseek', 'safety', 'patina', 'night', 'indigo']
    const opacities = {}
    for (const skin of skins) {
      menu.setAttribute('data-skin', skin)
      const c = getComputedStyle(menu).backgroundColor
      opacities[skin] = c
    }
    menu.setAttribute('data-skin', 'jade')
    return { opacities }
  })
  const opaque = Object.entries(menuInfo.opacities).filter(([, v]) => { const c = parseRgb(v); return c === null || c.a < 0.999 })
  check('八套皮肤菜单背景都是不透明实色', opaque.length === 0, JSON.stringify(menuInfo.opacities))
  await page.keyboard.press('Escape')
  await page.waitForTimeout(150)

  // 行右键菜单：周期 chip 与“重命名”分组
  await contextMenu(page.locator('.dsh-pitwall-row').first())
  await page.waitForTimeout(250)
  const rowMenu = await page.evaluate(() => {
    const menu = document.querySelector('.dsh-pitwall-menu')
    const chip = menu === null ? null : menu.querySelector('.dsh-pitwall-pbtn')
    const labels = menu === null ? [] : [...menu.querySelectorAll('.dsh-pitwall-menu-label')].map((x) => x.textContent.trim())
    const buttons = menu === null ? [] : [...menu.querySelectorAll('button')].map((x) => x.textContent.trim())
    const rename = menu === null ? null : buttons.indexOf('重命名这条') >= 0 ? [...menu.querySelectorAll('button')].find((x) => x.textContent.trim() === '重命名这条') : null
    const copyLabel = menu === null ? null : [...menu.querySelectorAll('.dsh-pitwall-menu-label')].find((x) => x.textContent.trim() === '复制') || null
    const before = rename !== null && copyLabel !== null && (rename.compareDocumentPosition(copyLabel) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
    return { chipH: chip === null ? 0 : chip.getBoundingClientRect().height, labels, buttons, before }
  })
  check('菜单周期 chip 命中高度 ≥ 24', rowMenu.chipH >= 24, rowMenu.chipH.toFixed(1) + 'px')
  check('“重命名”在“复制”分组之前', rowMenu.before === true, `before=${rowMenu.before} buttons=${rowMenu.buttons.join('/')}`)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(100)

  // 紧凑档 vs 宽松档：行高至少差 8px，且紧凑行 + gap ≤ 36
  const density = await page.evaluate(() => {
    const card = document.querySelector('.dsh-pitwall-card')
    const row = card.querySelector('.dsh-pitwall-row')
    card.setAttribute('data-density', 'cozy')
    const cozy = row.getBoundingClientRect().height
    card.setAttribute('data-density', 'compact')
    const rr = row.getBoundingClientRect()
    const style = getComputedStyle(row)
    return { cozy, compact: rr.height, marginBottom: parseFloat(style.marginBottom || '0'), font: getComputedStyle(row.querySelector('.dsh-pitwall-ttl')).fontSize }
  })
  check('紧凑档行高比宽松档至少小 8px', density.cozy - density.compact >= 8, `${density.cozy.toFixed(1)} → ${density.compact.toFixed(1)}`)
  check('紧凑档行高 + 间距 ≤ 36px', density.compact + density.marginBottom <= 36, `${density.compact.toFixed(1)}+${density.marginBottom}`)

  // 归档/回收站按钮 24px
  const btnH = await page.evaluate(() => {
    const a = document.createElement('button')
    a.className = 'dsh-pitwall-archivepop-btn'
    a.textContent = '还原'
    document.body.appendChild(a)
    const b = document.createElement('button')
    b.className = 'dsh-pitwall-archivepop-all'
    b.textContent = '全部还原'
    document.body.appendChild(b)
    const r = { one: a.getBoundingClientRect().height, all: b.getBoundingClientRect().height }
    a.remove(); b.remove()
    return r
  })
  check('归档逐条按钮 ≥ 24px', btnH.one >= 24, btnH.one.toFixed(1) + 'px')
  check('归档批量按钮 ≥ 24px', btnH.all >= 24, btnH.all.toFixed(1) + 'px')

  // 浅色选中筛选：jade/cyber 都 ≥ 4.5:1
  const chips = await page.evaluate(() => {
    const chip = document.querySelector('.dsh-pitwall-filters button')
    const node = chip === null ? null : chip.closest('.dsh-pitwall-node')
    document.body.removeAttribute('data-ds-dark-theme')
    document.documentElement.style.colorScheme = 'light'
    const out = {}
    for (const skin of ['jade', 'cyber']) {
      node.setAttribute('data-skin', skin)
      chip.setAttribute('data-on', '1')
      const cs = getComputedStyle(chip)
      out[skin] = { color: cs.color, bg: cs.backgroundColor }
    }
    return { chips: out, htmlStyle: document.documentElement.getAttribute('style') || '', bodyAttrs: document.body.getAttributeNames().join(',') }
  })
  console.log('  · theme', JSON.stringify({ htmlStyle: chips.htmlStyle, bodyAttrs: chips.bodyAttrs }))
  for (const [skin, v] of Object.entries(chips.chips)) {
    const c = parseRgb(v.color)
    const b = parseRgb(v.bg)
    const rr = c === null || b === null ? 0 : ratio(c, b)
    check('浅色 ' + skin + ' 选中筛选 ≥ 4.5:1', rr >= 4.5, (c === null || b === null ? 'parse-fail' : rr.toFixed(2) + ':1 ' + v.color + ' on ' + v.bg))
  }

  // 清空搜索后焦点回输入框
  const input = page.locator('.dsh-pitwall-search input')
  await input.fill('zzz')
  await page.waitForTimeout(120)
  const clear = page.locator('.dsh-pitwall-emptyact')
  if (await clear.count() > 0) {
    await clear.first().click()
    await page.waitForTimeout(100)
    const activeCls = await page.evaluate(() => document.activeElement === null ? '' : String(document.activeElement.tagName))
    check('清空搜索后焦点回输入框（不是 BODY）', activeCls === 'INPUT', activeCls)
  } else {
    check('清空搜索后焦点回输入框（按钮存在）', false, 'clear-button-missing')
  }
} catch (e) {
  fail += 1
  console.error('ERR', e && e.stack || e)
} finally {
  if (ctx !== null) await ctx.close().catch(() => {})
  await browser.close().catch(() => {})
  await new Promise((r) => server.close(r))
}
console.log(fail ? `\n${fail}/${pass + fail} 条失败` : `\n${pass} 条全部通过 ✅`)
process.exit(fail ? 1 : 0)
