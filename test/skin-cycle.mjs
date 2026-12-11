// 主题皮肤直选（第172轮）：右键菜单里 4×2 八格，点哪套就是哪套，不用循环。
// 旧版是三态循环（薄荷→深绿→赛博→原版），加到第 4 套以后没法直接回退，
// 先生要「多设计几个」时顺手把入口改成色卡直选。
import { startServer, launch, openBoard, chromium, contextMenu } from './harness.mjs'

const PORT = 8983
if (chromium === undefined || chromium === null) { console.log('无 playwright'); process.exit(1) }

const server = await startServer(PORT)
const browser = await launch()
const { ctx, page } = await openBoard({
  browser,
  port: PORT,
  settle: 1100,
  beforeMount: async (p) => {
    await p.evaluate(() => {
      localStorage.clear()
      localStorage.setItem('dsh-pitwall:expanded', '1')
      localStorage.setItem('dsh-pitwall:skin', 'biotech')
      localStorage.setItem('dsh-pitwall:demo', 'off')
      localStorage.setItem('dsh-pitwall:fx', 'off')
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
      const now = Date.now()
      window.__set(['a1', 'a2'], {
        a1: { id: 'a1', title: '会话一', cwd: 'Documents/车辆管理工作', updatedAt: now - 60000, blank: false, origin: 'user' },
        a2: { id: 'a2', title: '会话二', cwd: 'Documents/车辆管理工作', updatedAt: now - 120000, blank: false, origin: 'user' },
      }, new Map())
    })
  },
})

let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? ' — ' + detail : ''))
}

const skinOf = () => page.evaluate(() => {
  const el = document.querySelector('[data-skin]')
  return el ? el.getAttribute('data-skin') : null
})

async function openSkinMenu() {
  await contextMenu(page.locator('.dsh-pitwall-head').first(), { timeout: 4000 })
  await page.waitForTimeout(260)
  return page.evaluate(() => {
    const grid = document.querySelector('.dsh-pitwall-skingrid')
    if (!grid) return null
    return {
      labels: Array.prototype.map.call(grid.querySelectorAll('.dsh-pitwall-skinbtn'), (b) => b.textContent.trim()),
      checked: Array.prototype.map.call(grid.querySelectorAll('.dsh-pitwall-skinbtn'), (b) => b.getAttribute('aria-checked')),
      dots: Array.prototype.map.call(grid.querySelectorAll('.dsh-pitwall-skindot'), (d) => getComputedStyle(d).backgroundColor),
    }
  })
}

async function pick(label) {
  const clicked = await page.evaluate((want) => {
    const grid = document.querySelector('.dsh-pitwall-skingrid')
    if (!grid) return false
    const b = Array.prototype.find.call(grid.querySelectorAll('.dsh-pitwall-skinbtn'), (x) => x.textContent.trim() === want)
    if (!b) return false
    b.click()
    return true
  }, label)
  await page.waitForTimeout(220)
  return clicked
}

const first = await openSkinMenu()
check('菜单里有 4×2 八格皮肤', !!first && first.labels.length === 8, first ? String(first.labels.length) : 'no grid')
check('八格名字齐全', !!first && first.labels.join('/') === '原版/薄荷/深绿/赛博/安全/铜绿/夜巡/靛蓝', first ? first.labels.join('/') : 'no grid')
check('每格都有主题色点', !!first && first.dots.length === 8 && first.dots.every((v) => v && v !== 'rgba(0, 0, 0, 0)'), first ? first.dots.join('|') : 'no dots')
check('当前项是薄荷（aria-checked）', !!first && first.checked[1] === 'true' && first.checked.filter((v) => v === 'true').length === 1, first ? first.checked.join(',') : 'no grid')

const order = [
  ['原版', 'none'],
  ['深绿', 'jade'],
  ['赛博', 'cyber'],
  ['安全', 'safety'],
  ['铜绿', 'patina'],
  ['夜巡', 'night'],
  ['靛蓝', 'indigo'],
  ['薄荷', 'biotech'],
]
for (const [label, key] of order) {
  await openSkinMenu()
  const ok = await pick(label)
  const skin = await skinOf()
  const saved = await page.evaluate(() => localStorage.getItem('dsh-pitwall:skin'))
  check('点「' + label + '」→ data-skin=' + key, ok && (key === 'none' ? skin === null : skin === key), 'skin=' + skin + ' saved=' + saved)
  check('点「' + label + '」→ 落盘=' + key, saved === key, String(saved))
}

// 新皮肤各有一套自己的卡面（不是所有皮肤共用一条绿渐变）
const facts = {}
for (const s of ['safety', 'patina', 'night', 'indigo']) {
  await openSkinMenu()
  await pick(s === 'safety' ? '安全' : s === 'patina' ? '铜绿' : s === 'night' ? '夜巡' : '靛蓝')
  facts[s] = await page.evaluate(() => {
    const card = document.querySelector('.dsh-pitwall-card')
    const cs = getComputedStyle(card)
    const before = getComputedStyle(card, '::before')
    return {
      skin: card.getAttribute('data-skin'),
      bg: cs.backgroundImage || 'none',
      radius: parseFloat(cs.borderTopLeftRadius || '0'),
      before: before.backgroundImage || 'none',
      accent: getComputedStyle(card).getPropertyValue('--bio-mint').trim(),
    }
  })
}
check('安全绿：石墨橄榄底 + 荧光顶边', facts.safety && facts.safety.bg.indexOf('38, 46, 37') >= 0 && facts.safety.bg.indexOf('14, 18, 15') >= 0, facts.safety ? facts.safety.bg.slice(0, 70) : 'no')
check('安全绿：10px 方角', facts.safety && facts.safety.radius === 10, facts.safety ? String(facts.safety.radius) : 'no')
check('铜绿：深褐铜锈底', facts.patina && facts.patina.bg.indexOf('48, 41, 33') >= 0 && facts.patina.bg.indexOf('15, 13, 11') >= 0, facts.patina ? facts.patina.bg.slice(0, 70) : 'no')
check('铜绿：12px 角 + 暖边光', facts.patina && facts.patina.radius === 12 && facts.patina.before.indexOf('184, 115, 51') >= 0, facts.patina ? facts.patina.before.slice(0, 70) : 'no')
check('夜巡：午夜蓝底', facts.night && facts.night.bg.indexOf('21, 29, 46') >= 0 && facts.night.bg.indexOf('7, 10, 17') >= 0, facts.night ? facts.night.bg.slice(0, 70) : 'no')
check('夜巡：车灯暖金强调色', facts.night && facts.night.accent === '#E6B86B', facts.night ? facts.night.accent : 'no')
check('靛蓝：藏青底 + 天青蓝', facts.indigo && facts.indigo.bg.indexOf('25, 34, 55') >= 0 && facts.indigo.accent === '#8FB4F0', facts.indigo ? facts.indigo.bg.slice(0, 40) + ' / ' + facts.indigo.accent : 'no')
check('四套新皮肤都有各自的静态光', ['safety', 'patina', 'night', 'indigo'].every((s) => facts[s] && facts[s].before !== 'none'), Object.keys(facts).map((s) => s + ':' + (facts[s].before !== 'none')).join(' '))

await ctx.close()
await browser.close()
server.close()
console.log(failed === 0 ? '\n主题皮肤直选全部正确 ✅' : `\n有 ${failed} 项不正确`)
process.exit(failed === 0 ? 0 : 1)
