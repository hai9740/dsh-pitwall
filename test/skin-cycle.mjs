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
      window.__current = 'a1'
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
  // R276：菜单新增「图标风格」分区后变高；上一次菜单还开着时，它会盖住表头中心，
  // 导致 contextMenu 的「中心被菜单盖住」兜底直接失败。菜单打开时 Escape 由插件自己
  // 消费（client.js：menu !== null 分支 preventDefault + stopPropagation），只关菜单、
  // 不动面板；不能用 document.body 派发 pointerdown —— 宿主会当成点外面把面板收成 rail。
  if (await page.locator('.dsh-pitwall-menu').count()) {
    await page.keyboard.press('Escape')
    await page.waitForTimeout(200)
  }
  await contextMenu(page.locator('.dsh-pitwall-head').first(), { timeout: 4000 })
  await page.waitForTimeout(260)
  return page.evaluate(() => {
    const grid = document.querySelector('.dsh-pitwall-skingrid')
    if (!grid) return null
    return {
      labels: Array.prototype.map.call(grid.querySelectorAll('.dsh-pitwall-skinbtn'), (b) => b.textContent.trim()),
      checked: Array.prototype.map.call(grid.querySelectorAll('.dsh-pitwall-skinbtn'), (b) => b.getAttribute('aria-checked')),
      dots: Array.prototype.map.call(grid.querySelectorAll('.dsh-pitwall-skindot'), (d) => getComputedStyle(d).backgroundColor),
      prevs: Array.prototype.map.call(grid.querySelectorAll('.dsh-pitwall-skinprev'), (d) => getComputedStyle(d).backgroundImage),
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
check('八格名字齐全（第174轮起原版换成深海）', !!first && first.labels.join('/') === '深海/薄荷/深绿/赛博/安全/铜绿/夜巡/靛蓝', first ? first.labels.join('/') : 'no grid')
check('每格都有主题色点', !!first && first.dots.length === 8 && first.dots.every((v) => v && v !== 'rgba(0, 0, 0, 0)'), first ? first.dots.join('|') : 'no dots')
check('每格都有真皮肤预览块', !!first && first.prevs.length === 8 && first.prevs.every((v) => v && v !== 'none'), first ? String(first.prevs.length) : 'no preview')
check('八格预览底色各不相同', !!first && new Set(first.prevs).size === 8, first ? String(new Set(first.prevs).size) : 'no preview')
check('当前项是薄荷（aria-checked）', !!first && first.checked[1] === 'true' && first.checked.filter((v) => v === 'true').length === 1, first ? first.checked.join(',') : 'no grid')

const order = [
  ['深海', 'deepseek'],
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
  check('点「' + label + '」→ data-skin=' + key, ok && skin === key, 'skin=' + skin + ' saved=' + saved)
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

// 第224轮：深海改成 DSH 官方暗色令牌 + dsh-go Mist Glass（bg #151517 / layer #232324 / link #7AAAFF / 14px 圆角 / link 蓝顶线）。不再是旧 #4D6BFE 亮面。
await openSkinMenu()
await pick('深海')
const ds = await page.evaluate(() => {
  const card = document.querySelector('.dsh-pitwall-card')
  const node = document.querySelector('[data-skin]')
  const cs = getComputedStyle(card)
  const before = getComputedStyle(card, '::before')
  const cur = document.querySelector('.dsh-pitwall-row[data-cur="1"]')
  const curcs = cur ? getComputedStyle(cur) : null
  return {
    skin: node ? node.getAttribute('data-skin') : null,
    bg: cs.backgroundImage || 'none',
    accent: cs.getPropertyValue('--bio-mint').trim(),
    before: before.backgroundImage || 'none',
    radius: parseFloat(cs.borderTopLeftRadius || '0'),
    curShadow: curcs ? curcs.boxShadow : 'none',
    curBg: curcs ? curcs.backgroundImage : 'none',
    curBgColor: curcs ? curcs.backgroundColor : '',
  }
})
check('深海：data-skin=deepseek', ds.skin === 'deepseek', String(ds.skin))
check('深海：DSH 官方暗色层渐变（bg-layer-1 → card-fill → bg-base）', ds.bg.indexOf('35, 35, 36') >= 0 && ds.bg.indexOf('21, 21, 23') >= 0, ds.bg.slice(0, 100))
check('深海：强调色走 DSH link 蓝 #7AAAFF', ds.accent.toUpperCase() === '#7AAAFF', ds.accent)
check('深海：顶边是 link 蓝 1px 水线（无旧声呐环）', ds.before.indexOf('linear-gradient') >= 0 && ds.before.indexOf('122, 170, 255') >= 0 && ds.before.indexOf('repeating-radial-gradient') < 0, ds.before.slice(0, 90))
check('深海：鲸鱼标保留（R225 回）', ds.before.indexOf('data:image') >= 0 && ds.before.indexOf('url(') >= 0, ds.before.slice(0, 70))
check('深海：选中行有 2px link 蓝左轨', ds.curShadow.indexOf('inset') >= 0 && ds.curShadow.indexOf('2px 0px 0px') >= 0 && ds.curShadow.indexOf('122, 170, 255') >= 0, ds.curShadow.slice(0, 100))
check('深海：选中行底色是 link 蓝淡染（不再渐变发亮）', ds.curBg === 'none' && ds.curBgColor.indexOf('122, 170, 255') >= 0, ds.curBg + ' / ' + ds.curBgColor)
check('深海：14px 圆角', ds.radius === 14, String(ds.radius))

await ctx.close()

// 第174轮：老用户存的是 'none'（旧「原版」灰底）。菜单已经把原版换成深海，
// 老值必须在打开时就升级成深海，不能继续停在先生嫌丑的灰底上。
const legacy = await openBoard({
  browser,
  port: PORT,
  settle: 1100,
  beforeMount: async (p) => {
    await p.evaluate(() => {
      localStorage.clear()
      localStorage.setItem('dsh-pitwall:expanded', '1')
      localStorage.setItem('dsh-pitwall:skin', 'none')
      localStorage.setItem('dsh-pitwall:demo', 'off')
      localStorage.setItem('dsh-pitwall:fx', 'off')
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
      const now = Date.now()
      window.__set(['a1'], {
        a1: { id: 'a1', title: '会话一', cwd: 'Documents/车辆管理工作', updatedAt: now - 60000, blank: false, origin: 'user' },
      }, new Map())
    })
  },
})
const legacySkin = await legacy.page.evaluate(() => {
  const el = document.querySelector('[data-skin]')
  return el ? el.getAttribute('data-skin') : null
})
check('旧版存 none 会自动升级成深海（不再停在灰底）', legacySkin === 'deepseek', String(legacySkin))
await legacy.ctx.close()

await browser.close()
server.close()
console.log(failed === 0 ? '\n主题皮肤直选全部正确 ✅' : `\n有 ${failed} 项不正确`)
process.exit(failed === 0 ? 0 : 1)
