// 「改动前 vs 改动后」并排对照（第 113 轮，产品对标十一审的第 4 件）
//
// 他的原话：
//   「并排对照图：画出来的是『我以为是 .30 的界面』。真机宿主是 .12，
//    这张图现在拍了也是错的。」
//   「并排对照图我不撤，但降到第二位：等宿主追平、图里画的是真跑的那版，
//    它才有证据价值。」
//
// 现在宿主 = 源码（.47），所以对照图终于是「真跑的那版 vs 改动前」。
//
// 做法：同一个夹具各渲染一次，靠 PITWALL_CLIENT 指到不同版本的 client.js，
// **不动工作区**。旧版从 git 里 `git show <rev>:client.js` 取。
//
// 用法：
//   node tools/shoot-side-by-side.mjs <旧rev> [输出目录]
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const REV = process.argv[2] || 'HEAD~18'
const OUT = process.argv[3] || 'E:/工作DSH/_scratch/pitwall-iter'
const PORT = 8971

// ── 1. 取旧版 client.js ───────────────────────────────────
const oldPath = path.join(os.tmpdir(), 'pitwall-old-' + REV.replace(/[^a-zA-Z0-9]/g, '_') + '.js')
execFileSync('git', ['show', REV + ':client.js'], { cwd: ROOT, encoding: 'buffer', maxBuffer: 32 * 1024 * 1024 })
const oldSrc = execFileSync('git', ['show', REV + ':client.js'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 })
fs.writeFileSync(oldPath, oldSrc, 'utf8')
const oldBuild = (/const BUILD = '([^']+)'/.exec(oldSrc) || [])[1] || '?'
const nowSrc = fs.readFileSync(path.join(ROOT, 'client.js'), 'utf8')
const nowBuild = (/const BUILD = '([^']+)'/.exec(nowSrc) || [])[1] || '?'
console.log('对照：' + REV + '（' + oldBuild + '）  vs  HEAD（' + nowBuild + '）')

const { startServer, launch, openBoard } = await import('file://' + path.join(ROOT, 'test/harness.mjs').replace(/\\/g, '/'))

// ── 2. 夹具：同前缀子行 + 孩子挂了的父行 + 有 token 烧的会话 ──
const mk = (o) => Object.assign({
  total: 400, failed: false, turnOpen: false, lastStepKind: '', step: null, tools: null,
  verify: null, events: null, git: null, cwd: 'D:/Documents/车辆管理工作/月度报表',
  plan: false, goal: null, todos: null, model: null, ctx: null,
}, o || {})
const PREFIX = '核对会话状态带颜色与副标题预算并检查圆点'
const payload = {
  sessions: {
    p1: mk({ total: 2800000, ctx: { window: 1000000, pressure: 720000, surface: 5000 } }),
    p2: mk({ total: 3100000, ctx: { window: 1000000, pressure: 900000, surface: 5000 } }),
  },
}
const tails = ['甲乙丙丁戊己庚辛壬癸']
const ids = ['p1', 'p2']
for (let i = 0; i < 10; i += 1) {
  ids.push('k' + i)
  payload.sessions['k' + i] = mk({ total: 400, ctx: { window: 1000000, pressure: 1000, surface: 100 } })
}

async function shoot(clientPath, file) {
  const server = await startServer(PORT, payload)
  const browser = await launch()
  const { ctx, page } = await openBoard({
    browser, port: PORT, settle: 1800, hour: 14,
    context: { viewport: { width: 1100, height: 900 }, deviceScaleFactor: 2 },
    beforeMount: async (p) => {
      await p.evaluate((arg) => {
        localStorage.clear()
        localStorage.setItem('dsh-pitwall:expanded', '1')
        localStorage.setItem('dsh-pitwall:hinted', '1')
        localStorage.setItem('dsh-pitwall:width', 'compact')
        localStorage.setItem('dsh-pitwall:skin', 'biotech')
        localStorage.setItem('dsh-pitwall:filter', 'all')
        localStorage.setItem('dsh-pitwall:showall', '1')
        localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
        const now = Date.now()
        const byId = {
          p1: { id: 'p1', title: '父一（孩子挂了）', cwd: 'D:/x', updatedAt: now, blank: false, origin: 'user' },
          p2: { id: 'p2', title: '父二（在跑）', cwd: 'D:/x', updatedAt: now - 1000, blank: false, origin: 'user' },
        }
        for (let i = 0; i < 10; i += 1) {
          byId['k' + i] = {
            id: 'k' + i, parentId: 'p1', title: arg.prefix + arg.tails[i],
            cwd: 'D:/x', updatedAt: now - 2000 - i * 100, blank: false, origin: 'subagent',
          }
        }
        const st = new Map()
        st.set('p1', { running: false })
        st.set('p2', { running: true })
        for (let i = 0; i < 10; i += 1) st.set('k' + i, i === 0 ? {} : { running: true })
        window.__set(arg.ids, byId, st)
      }, { ids: ids, prefix: PREFIX, tails: tails[0] })
    },
  })
  await page.waitForTimeout(1200)
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('.dsh-pitwall-kidbtn')]
    for (const x of b) if (x.getAttribute('aria-expanded') !== 'true') x.click()
  })
  await page.waitForTimeout(1000)
  // 只截面板本身
  const el = await page.$('.dsh-pitwall-board, .dsh-pitwall-panel, .dsh-pitwall-root')
  console.log('  面板元素: ' + (el === null ? '没找到（回落到整页）' : '找到'))
  if (el !== null) await el.screenshot({ path: file })
  else await page.screenshot({ path: file })
  await ctx.close()
  await browser.close()
  server.close()
  console.log('  已截 ' + file)
}

if (!fs.existsSync(OUT)) fs.mkdirSync(OUT, { recursive: true })
process.env.PITWALL_CLIENT = oldPath
await shoot(oldPath, path.join(OUT, 'side-old.png'))
delete process.env.PITWALL_CLIENT
await shoot(path.join(ROOT, 'client.js'), path.join(OUT, 'side-new.png'))

// ── 3. 拼成并排（左旧右新，中间一条白线 + 上下标签） ──
const stitched = await (async () => {
  // 不引第三方：用 Playwright 的浏览器来拼，省一个依赖
  const browser = await launch()
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 } })
  const page = await ctx.newPage()
  const a = fs.readFileSync(path.join(OUT, 'side-old.png')).toString('base64')
  const b = fs.readFileSync(path.join(OUT, 'side-new.png')).toString('base64')
  await page.setContent(`<!doctype html><html><body style="margin:0;background:#0b0f0d;font:13px system-ui;color:#e6e6e6">
    <div style="display:flex;gap:0;align-items:flex-start">
      <div style="padding:10px 8px 0"><div style="padding:0 0 6px;color:#9aa0a6">改动前（${oldBuild}）</div>
        <img src="data:image/png;base64,${a}" style="display:block"></div>
      <div style="width:2px;background:#7FD9B4;align-self:stretch"></div>
      <div style="padding:10px 8px 0"><div style="padding:0 0 6px;color:#7FD9B4">改动后（${nowBuild}）</div>
        <img src="data:image/png;base64,${b}" style="display:block"></div>
    </div></body></html>`)
  await page.waitForTimeout(400)
  const out = path.join(OUT, 'side-by-side.png')
  await page.screenshot({ path: out, fullPage: true })
  await ctx.close()
  await browser.close()
  return { out }
})()
console.log('')
console.log('并排对照图：' + stitched.out)
