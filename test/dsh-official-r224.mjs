// R224 — 深海皮肤改版：DeepSeek 官网 CSS + dsh-go 雾蓝玻璃（Mist Glass）+ 当前暗色 DSH 官方令牌
//
// 先生：现在的亮面质感不符合 DeepSeek 设计元素 → 参考 DeepSeek 官网 CSS 与 dsh-go 设计。
// 定的方向（与当天 magpie 同一口径）：
//   · 颜色用当前 DSH 暗色真值 --dsw-alias-*：bg-base #151517 / bg-layer-1 #232324 / card-fill #212123 /
//     label #F9FAFB / #CFD3D6 / #ADB2B8 / border-l2 rgba(255,255,255,.12) / link #7AAAFF
//   · dsh-go 雾蓝玻璃：70% 中性面 + 25% 文字细线 + ≤5% 强调；卡片 14px 圆角；
//     半透明层渐变 + 发丝描边 + 顶边 1px link 蓝水线 + 很轻外影（无彩色发光）
//   · 去掉旧「深海」的亮面：蓝黑渐变、声呐环、品牌蓝渐变选中行、12px 圆角（鲸鱼标按先生 R225 保留）
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 9176
let failed = 0
const check = (name, ok, detail) => { if (!ok) failed += 1; console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : '')) }
const here = path.dirname(fileURLToPath(import.meta.url))
const SRC = fs.readFileSync(path.join(here, '..', 'client.js'), 'utf8')
const dsLines = SRC.split('\n').filter((l) => l.includes('data-skin="deepseek"')).join('\n')

// ── 源码：旧亮面全清、新令牌入场 ─────────────────────────────
check('R224 旧深海亮面色已清（#03060F）', SRC.includes('--bio-void:#03060F') === false)
check('R224 旧深海蓝 #4D6BFE 不再当主强调', dsLines.includes('#4D6BFE') === false, (dsLines.match(/#4D6BFE/g) || []).length + ' 处')
check('R224 旧声呐环已清、鲸鱼标保留', dsLines.includes('repeating-radial-gradient') === false && dsLines.includes('data:image/svg+xml;base64') === true)
check('R224 DSH 官方令牌入场（bg-layer-1/bg-base/link）', dsLines.includes('--dsw-alias-bg-layer-1,#232324') && dsLines.includes('--dsw-alias-bg-base,#151517') && dsLines.includes('--dsw-alias-link,#7AAAFF'))
check('R224 dsh-go 卡片 14px 圆角', dsLines.includes('--bio-r-lg:14px'))
check('R224 顶边水线 + 轻外影（无彩色发光）', dsLines.includes('linear-gradient(90deg,transparent,var(--dsw-alias-link,#7AAAFF) 50%,transparent) top/100% 1px no-repeat') && dsLines.includes('0 12px 32px rgba(0,0,0,.34)'))

const now = Date.now()
const ids = ['s1', 's2', 's3']
const byId = {}
const sessions = {}
ids.forEach((id, i) => { byId[id] = { id, title: 'R224 官方主题 ' + i, cwd: 'D:/x', updatedAt: now - (i + 5) * 60000, origin: 'user' }; sessions[id] = { total: 1000, ctx: null, todos: null, events: null, phase: 'idle' } })
const server = await startServer(PORT, { sessions })
const browser = await launch()
const { ctx, page } = await openBoard({
  browser, port: PORT, settle: 500, hour: 14, context: { viewport: { width: 760, height: 700 } },
  beforeMount: async (p) => {
    await p.evaluate(() => { localStorage.clear()
      for (const [k, v] of Object.entries({ expanded: '1', hinted: '1', width: 'full', filter: 'all', showall: '1', skin: 'deepseek', fx: 'full' })) localStorage.setItem('dsh-pitwall:' + k, v)
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 })); window.__current = 's3' })
    await p.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map([['s1', { running: true }], ['s2', { completionUnread: true }]])), { ids, byId })
  },
})
// 弱机并发下 CSS color transition 可能超过固定 sleep：先短 settle，再轮询到计算样式到位
const waitThemeColor = (ink, mint) => page.waitForFunction(([wantInk, wantMint]) => {
  const card = document.querySelector('.dsh-pitwall-card')
  const t = document.querySelector('.dsh-pitwall-ttl')
  if (!card || !t) return false
  const gotInk = getComputedStyle(t).color.replace(/\s/g, '')
  const gotMint = getComputedStyle(card).getPropertyValue('--bio-mint').replace(/\s/g, '').toUpperCase()
  return gotInk === wantInk && gotMint === wantMint
}, [ink, mint], { timeout: 10000 })
await page.waitForTimeout(200)
await waitThemeColor('rgb(249,250,251)', '#7AAAFF')

const read = () => page.evaluate(() => {
  const c = document.querySelector('.dsh-pitwall-card'); const cs = getComputedStyle(c); const bs = getComputedStyle(c, '::before')
  const t = document.querySelector('.dsh-pitwall-ttl'); const cur = document.querySelector('.dsh-pitwall-row[data-cur="1"]'); const cu = cur ? getComputedStyle(cur) : null
  return { bg: cs.backgroundImage, shadow: cs.boxShadow, radius: cs.borderTopLeftRadius, ink: t ? getComputedStyle(t).color : '', mint: cs.getPropertyValue('--bio-mint').trim(), before: bs.backgroundImage, beforeOpacity: bs.opacity, curBg: cu ? cu.backgroundColor : '', curShadow: cu ? cu.boxShadow : '' }
})
const d = await read()
check('R224 深色卡面 = DSH 层渐变（bg-layer-1→card-fill→bg-base）', d.bg.includes('rgb(35, 35, 36)') && d.bg.includes('rgb(21, 21, 23)'), d.bg.slice(0, 120))
check('R224 深色文字=label-primary #F9FAFB', d.ink.replace(/\s/g, '') === 'rgb(249,250,251)', d.ink)
check('R224 深色强调=--dsw-alias-link #7AAAFF', d.mint.toUpperCase() === '#7AAAFF', d.mint)
check('R224 深色圆角 14px', d.radius === '14px', d.radius)
check('R224 深色顶边水线是 link 蓝（鲸鱼标并在）', d.before.includes('122, 170, 255') && d.before.includes('data:image') && Number(d.beforeOpacity) <= 0.6, d.before.slice(0, 90) + ' / ' + d.beforeOpacity)
check('R224 深色外影很轻（不是旧 26px70px 大阴影）', !d.shadow.includes('26px 70px') && d.shadow.includes('12px 32px'), d.shadow.slice(0, 120))
check('R224 深色选中行 = link 蓝淡染 + 2px 左轨（无渐变发光）', d.curBg.includes('122, 170, 255') && d.curShadow.includes('2px 0px 0px') && d.curShadow.includes('122, 170, 255') && !d.curShadow.includes('22px'), d.curBg + ' | ' + d.curShadow.slice(0, 80))

await page.evaluate(() => document.body.removeAttribute('data-ds-dark-theme'))
await page.waitForTimeout(200)
await waitThemeColor('rgb(30,35,46)', '#3B5EAE')
const l = await read()
check('R224 浅色卡面 = 晨雾蓝纸面 #EBF1FE→#F6F7FC', l.bg.includes('rgb(235, 241, 254)') && l.bg.includes('rgb(246, 247, 252)'), l.bg.slice(0, 100))
check('R224 浅色文字=#1E232E、强调=#3B5EAE（更深）', l.ink.replace(/\s/g, '') === 'rgb(30,35,46)' && l.mint.toUpperCase() === '#3B5EAE', l.ink + ' / ' + l.mint)
check('R224 浅色圆角 14px', l.radius === '14px', l.radius)
check('R224 浅色外影已轻量（不是旧 20px55px 亮面大影）', !l.shadow.includes('20px 55px') && l.shadow.includes('12px 24px'), l.shadow.slice(0, 120))

await ctx.close(); await browser.close(); await server.close()
if (failed > 0) { console.log('FAILED ' + failed); process.exit(1) }
console.log('ALL PASS')
