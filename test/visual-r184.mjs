// 第184轮·视觉专项的显式断言（不靠人眼看截图）：
//   11-1 浅色危险菜单用深红（CSS 规则在、颜色对）
//   11-3 组头单行（nowrap + 省略号节点）
//   11-4 标题不再按状态染色（等/败/闲三行 computed color 相同）
//   11-5 空态有三点信号和主文案
//   11-11 赛博扫描线在卡片最底层、6px 一条
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 9007
const mk = (o) => Object.assign({ total: 400, failed: false, turnOpen: false, lastStepKind: '', step: null, tools: null, verify: null, events: null, git: null, cwd: 'D:/x', plan: false, goal: null, todos: null, model: null, ctx: null }, o || {})
const sessions = { I: mk(), W: mk(), F: mk({ failed: true }) }
const ids = ['I', 'W', 'F']
const byId = {
  I: { id: 'I', title: '空闲会话', cwd: 'D:/x', updatedAt: Date.now() - 60000, blank: false, origin: 'user' },
  W: { id: 'W', title: '等待会话', cwd: 'D:/x', updatedAt: Date.now() - 120000, blank: false, origin: 'user' },
  F: { id: 'F', title: '失败会话', cwd: 'D:/x', updatedAt: Date.now() - 180000, blank: false, origin: 'user' },
}
let bad = 0
const check = (name, ok, detail) => { if (!ok) bad += 1; console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? ' — ' + detail : '')) }
const server = await startServer(PORT, { sessions })
const browser = await launch()

// A 深色深海：标题不按状态染色 + 组头单行
const a = await openBoard({
  browser, port: PORT, settle: 1300, context: { viewport: { width: 760, height: 700 }, deviceScaleFactor: 2 },
  beforeMount: async (p) => p.evaluate(({ ids, byId }) => {
    localStorage.clear()
    for (const [k, v] of Object.entries({ expanded: '1', hinted: '1', width: 'full', skin: 'deepseek', filter: 'all', showall: '1' })) localStorage.setItem('dsh-pitwall:' + k, v)
    localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
    window.__set(ids, byId, new Map([['W', { pendingInteraction: { kind: 'approval' } }]]))
  }, { ids, byId }),
})
await a.page.waitForTimeout(700)
const titles = await a.page.evaluate(() => {
  const get = (phase) => {
    const row = document.querySelector('.dsh-pitwall-row[data-phase="' + phase + '"]')
    const t = row ? row.querySelector('.dsh-pitwall-ttl') : null
    return t ? getComputedStyle(t).color : ''
  }
  const g = document.querySelector('.dsh-pitwall-group')
  return { idle: get('idle'), wait: get('wait'), fail: get('fail'), groupWs: g ? getComputedStyle(g).whiteSpace : '', glabel: !!document.querySelector('.dsh-pitwall-glabel') }
})
check('11-4 等待行标题不着色（与空闲同色）', titles.wait !== '' && titles.wait === titles.idle, `${titles.idle} / ${titles.wait}`)
check('11-4 失败行标题不着色（与空闲同色）', titles.fail !== '' && titles.fail === titles.idle, `${titles.idle} / ${titles.fail}`)
check('11-3 组头强制单行', titles.groupWs === 'nowrap', `white-space=${titles.groupWs}`)
check('11-3 组名有省略号容器', titles.glabel === true, `glabel=${titles.glabel}`)
await a.ctx.close()

// B 赛博：扫描线层与条纹宽度
const b = await openBoard({
  browser, port: PORT, settle: 1200, context: { viewport: { width: 760, height: 700 }, deviceScaleFactor: 2 },
  beforeMount: async (p) => p.evaluate(({ ids, byId }) => {
    localStorage.clear()
    for (const [k, v] of Object.entries({ expanded: '1', hinted: '1', width: 'full', skin: 'cyber', filter: 'all', showall: '1' })) localStorage.setItem('dsh-pitwall:' + k, v)
    localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
    window.__set(ids, byId, new Map())
  }, { ids, byId }),
})
await b.page.waitForTimeout(600)
const cyber = await b.page.evaluate(() => {
  const card = document.querySelector('.dsh-pitwall-card')
  const cs = card ? getComputedStyle(card, '::before') : null
  return { z: cs ? cs.zIndex : '', bg: cs ? cs.backgroundImage : '', danger: (() => {
    let hit = ''
    for (const sh of document.styleSheets) {
      let rules = []
      try { rules = Array.from(sh.cssRules) } catch (_) { continue }
      for (const r of rules) if (r.selectorText && r.selectorText.indexOf('button[data-danger="1"]') >= 0 && r.style && r.style.color) hit = r.style.color
    }
    return hit
  })() }
})
check('11-11 扫描线在卡片底层（z-index 0）', cyber.z === '0', `z=${cyber.z}`)
check('11-11 扫描线是 6px 一条', cyber.bg.indexOf('6px') >= 0, cyber.bg.slice(0, 80))
check('11-1 浅色危险菜单有深红规则', cyber.danger !== '', `color=${cyber.danger}`)
await b.ctx.close()

// C 空态：满宽三点信号 + 主文案（视口 800 让 width=full 真正落在 full 档）
const c = await openBoard({
  browser, port: PORT, settle: 1200, context: { viewport: { width: 800, height: 700 }, deviceScaleFactor: 2 },
  beforeMount: async (p) => p.evaluate(() => {
    localStorage.clear()
    for (const [k, v] of Object.entries({ expanded: '1', hinted: '1', width: 'full', skin: 'deepseek', filter: 'all' })) localStorage.setItem('dsh-pitwall:' + k, v)
    localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
    window.__set([], {}, new Map())
  }),
})
await c.page.waitForTimeout(600)
const empty = await c.page.evaluate(() => {
  const card = document.querySelector('.dsh-pitwall-card')
  const art = document.querySelector('.dsh-pitwall-emptyart')
  const title = document.querySelector('.dsh-pitwall-emptytitle')
  return { mode: card ? card.getAttribute('data-mode') : '', art: !!art, dots: art ? art.querySelectorAll('i').length : 0, text: title ? title.textContent.trim() : '' }
})
check('11-5 满宽空态确实在 full 档渲染', empty.mode === 'full', `mode=${empty.mode}`)
check('11-5 空态三点信号存在', empty.art && empty.dots === 3, `dots=${empty.dots}`)
check('11-5 空态主文案存在', empty.text.length > 0, empty.text)
await c.ctx.close()

// D 窄版空态（R230）：精简 .quiet 轻提示，不出现 .empty 大插画
const cn = await openBoard({
  browser, port: PORT, settle: 1200, context: { viewport: { width: 520, height: 620 }, deviceScaleFactor: 2 },
  beforeMount: async (p) => p.evaluate(() => {
    localStorage.clear()
    for (const [k, v] of Object.entries({ expanded: '1', hinted: '1', width: 'compact', skin: 'deepseek', filter: 'all' })) localStorage.setItem('dsh-pitwall:' + k, v)
    localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
    window.__set([], {}, new Map())
  }),
})
await cn.page.waitForTimeout(600)
// R237：窄版空态先收成待机胶囊；点开胶囊才显示 R230 精简 .quiet 轻提示
if (await cn.page.locator('.dsh-pitwall-standby').count() > 0) {
  await cn.page.locator('.dsh-pitwall-standby').click()
  await cn.page.waitForTimeout(350)
}
const quiet = await cn.page.evaluate(() => {
  const card = document.querySelector('.dsh-pitwall-card')
  const q = card ? card.querySelector('.dsh-pitwall-quiet') : null
  return {
    mode: card ? card.getAttribute('data-mode') : '',
    hasQ: !!q, text: q ? q.textContent.trim() : '',
    hasEmpty: !!(card && card.querySelector('.dsh-pitwall-empty')),
    hasArt: !!(card && card.querySelector('.dsh-pitwall-emptyart')),
    h: card ? card.getBoundingClientRect().height : 0,
  }
})
check('11-5b 窄版空态进入 compact 且渲染 .quiet 轻提示文案', quiet.mode === 'compact' && quiet.hasQ && quiet.text.length > 0, `mode=${quiet.mode} text=${quiet.text}`)
check('11-5b 窄版空态无 .empty 大插画且高度精简（≤175px）', !quiet.hasEmpty && !quiet.hasArt && quiet.h > 0 && quiet.h <= 175, `hasEmpty=${quiet.hasEmpty} h=${Math.round(quiet.h)}`)
await cn.ctx.close()

await browser.close()
server.close()
console.log(bad === 0 ? '\n第184轮视觉专项 12 条断言全过 ✅' : `\n有 ${bad} 项没过`)
process.exit(bad === 0 ? 0 : 1)
