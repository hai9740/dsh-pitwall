// 「改动前 vs 改动后」并排对照图（第 113 轮提出，第 140 轮重做）
//
// ── 这张图以前为什么是假的（三个 bug 叠在一起） ──────────────────────
// 产品对标十二审的原话：「并排对照图：画出来的是『我以为是 .30 的界面』。」
// 我量出来「新旧只差 0.213% 像素」，当时以为是自己不会看，其实是工具坏了：
//
//   bug 1｜`process.env.PITWALL_CLIENT = oldPath` 写在 L112，
//          而 `await import('./test/harness.mjs')` 在 L37 ——
//          harness 在**模块加载那一刻**就把 `export const CLIENT` 定型了。
//          于是两次 shoot 用的都是当前树上的 client.js，旧版根本没被渲染过。
//          修法：一次进程只渲染一版，两版各起一个子进程，env 在进程启动前给。
//
//   bug 2｜选择器 `.dsh-pitwall-board, .dsh-pitwall-panel, .dsh-pitwall-root`
//          这三个 class 在 client.js 里**一个都不存在**（全文件 186 处
//          `dsh-pitwall-` 命中，根元素是 `PREFIX + '-card'`，见 client.js:7851）。
//          于是 `page.$()` 恒为 null，每次都在打「没找到（回落到整页）」，
//          截的是整张 1100x900 页面 —— 面板只占其中一角。
//          修法：改成 `.dsh-pitwall-card`；**找不到就 exit 3，不许回落整页**。
//          回落等于又造一张假图，而这正是这张图当初被否的原因。
//
//   bug 3｜`REV = process.argv[2] || 'HEAD~18'` 是移动靶 ——
//          同一句命令今天拍 .56、下周拍 .61，图无法复现。
//          修法：rev 必填，不给就打印用法 + 最近提交后 exit 2。
//
// 另外补了一件评审员没要求、但这张图缺了就没意义的事：
//   **自己量像素差并打在图上**。差 < 1% 就在图上盖一行红字「本图无对照价值」。
//   因为「我说它不一样」不算证据，「工具每次跑都自己量出来不一样」才算。
//   像素差用 Playwright 的 canvas 算，不引第三方解码器。
//
// 用法：
//   node tools/shoot-side-by-side.mjs <旧rev> [输出目录]
// 例：
//   node tools/shoot-side-by-side.mjs cf68063 E:/工作DSH/_scratch/pitwall-iter
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const SELF = fileURLToPath(import.meta.url)
const OUT = process.argv[3] || 'E:/工作DSH/_scratch/pitwall-iter'
const PORT = 8971

// ═══════════════════════════════════════════════════════════════════
// 子进程模式：只渲染一版，截完就退。
// 父进程通过 PITWALL_CLIENT 指定用哪份 client.js（harness 在 import 时读它）。
// ═══════════════════════════════════════════════════════════════════
if (process.env.PITWALL_SB_ONE === '1') {
  const OUT_ONE = process.env.PITWALL_SB_OUT
  const LABEL = process.env.PITWALL_SB_LABEL || '?'
  const { startServer, launch, openBoard } = await import(
    'file://' + path.join(ROOT, 'test/harness.mjs').replace(/\\/g, '/')
  )

  // 夹具：同前缀子行（测子行去重）+ 孩子挂了的父行 + 两个有 token 烧的会话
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

  // 面板背后画「聊天正文」。
  // 为什么必须画（第 140 轮）：产品对标十二审说面板 opacity 58~66%、
  // 没有 backdrop-filter，底下的聊天字会透上来（实测 11.5% 的面板像素被改）。
  // 但 harness 的背景是纯 #0b0f0d —— 半透明叠在纯黑上跟不透明**看起来一样**，
  // 于是这张对照图拍出来永远「几乎没差」，看图的人只能信我的嘴。
  // 铺上高对比正文之后，「透底」这件事才在图上成立。
  if (process.env.PITWALL_SB_BLEED === '1') {
    await page.evaluate(() => {
      const line = (w) => '<div style="height:22px;margin:0 0 6px;display:flex;gap:8px">' +
        '<span style="flex:none;width:26px;height:14px;border-radius:3px;background:#3d5a4a;opacity:.7"></span>' +
        '<span style="flex:1;height:14px;border-radius:3px;background:#d8e8de;opacity:' + w + '"></span></div>'
      let html = ''
      // 12 行、每行宽窄不一，模拟真实对话的密度
      const widths = [0.82, 0.61, 0.93, 0.44, 0.75, 0.88, 0.52, 0.96, 0.67, 0.79, 0.41, 0.9,
                      0.72, 0.58, 0.85, 0.48, 0.91, 0.63, 0.77, 0.86, 0.55, 0.94, 0.7, 0.45]
      for (const w of widths) html += line(w)
      const bg = document.createElement('div')
      bg.id = '__sb_bleed'
      bg.style.cssText = 'position:fixed;inset:0;z-index:0;padding:26px 20px;background:#0e1512;overflow:hidden'
      bg.innerHTML = html
      document.body.insertBefore(bg, document.body.firstChild)
      // 让插件浮层浮在上面（它本来是 fixed，只要 z-index 不比 0 低就行）
      const ov = document.getElementById('overlay')
      if (ov !== null) ov.style.zIndex = '5'
    })
    await page.waitForTimeout(300)
  }

  // 根元素：client.js:7851 `PREFIX + '-card'`。找不到就死，不许回落整页。
  const el = await page.$('.dsh-pitwall-card')
  if (el === null) {
    process.stderr.write('[shoot-side-by-side] 找不到 .dsh-pitwall-card，拒绝回落整页截图。\n')
    process.stderr.write('  回落会造出一张「看起来是面板、其实是整页」的假图 —— 第 113 轮就是这么假的。\n')
    await ctx.close(); await browser.close(); server.close()
    process.exit(3)
  }
  const box = await el.boundingBox()
  await el.screenshot({ path: OUT_ONE })
  await ctx.close()
  await browser.close()
  server.close()
  process.stdout.write('  ' + LABEL + ' → ' + OUT_ONE + '（面板 ' + Math.round(box.width) + 'x' + Math.round(box.height) + '）\n')
  process.exit(0)
}

// ═══════════════════════════════════════════════════════════════════
// 父进程：取旧版 → 起两个子进程各拍一版 → 拼图 + 自量像素差
// ═══════════════════════════════════════════════════════════════════
const REV = process.argv[2]
if (!REV) {
  process.stderr.write('用法：node tools/shoot-side-by-side.mjs <旧rev> [输出目录]\n\n')
  process.stderr.write('rev 必须显式给：`HEAD~18` 那种移动靶会让这张图无法复现，\n')
  process.stderr.write('同一句命令今天拍 .56、下周拍 .61，评审员没法核。\n\n')
  process.stderr.write('最近提交：\n')
  try {
    process.stderr.write(execFileSync('git', ['log', '--oneline', '-8'], { cwd: ROOT, encoding: 'utf8' }))
  } catch (e) {
    process.stderr.write('  （取不到 git log）\n')
  }
  process.exit(2)
}

if (!fs.existsSync(OUT)) fs.mkdirSync(OUT, { recursive: true })

const oldPath = path.join(os.tmpdir(), 'pitwall-old-' + REV.replace(/[^a-zA-Z0-9]/g, '_') + '.js')
const oldSrc = execFileSync('git', ['show', REV + ':client.js'], {
  cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
})
fs.writeFileSync(oldPath, oldSrc, 'utf8')
const oldBuild = (/const BUILD = '([^']+)'/.exec(oldSrc) || [])[1] || '?'
const nowSrc = fs.readFileSync(path.join(ROOT, 'client.js'), 'utf8')
const nowBuild = (/const BUILD = '([^']+)'/.exec(nowSrc) || [])[1] || '?'
const nowPath = path.join(ROOT, 'client.js')

console.log('对照：' + REV + '（' + oldBuild + '）  vs  工作区（' + nowBuild + '）')
if (oldBuild === nowBuild) {
  console.log('  ⚠ 两版 BUILD 相同 —— 这张图证明不了任何改动，自己看要不要换 rev。')
}

const sideOld = path.join(OUT, 'side-old.png')
const sideNew = path.join(OUT, 'side-new.png')

function shootOne(clientPath, outPng, label) {
  execFileSync(process.execPath, [SELF], {
    cwd: ROOT,
    stdio: 'inherit',
    env: Object.assign({}, process.env, {
      PITWALL_SB_ONE: '1',
      PITWALL_SB_OUT: outPng,
      PITWALL_SB_LABEL: label,
      PITWALL_CLIENT: clientPath,
    }),
  })
}

shootOne(oldPath, sideOld, '旧版 ' + oldBuild)
shootOne(nowPath, sideNew, '新版 ' + nowBuild)

// ── 拼图 + 自量像素差 ────────────────────────────────────────
const { launch } = await import('file://' + path.join(ROOT, 'test/harness.mjs').replace(/\\/g, '/'))
const browser = await launch()
const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 }, deviceScaleFactor: 1 })
const page = await ctx.newPage()
const a64 = fs.readFileSync(sideOld).toString('base64')
const b64 = fs.readFileSync(sideNew).toString('base64')

// 在浏览器里用 canvas 解码 + 逐像素比，省一个 png 解码依赖。
// 尺寸不同时按「取大者、缺处算差异」处理，并把尺寸差单独报出来。
const diff = await page.evaluate(async (arg) => {
  function load(src) {
    return new Promise((res, rej) => {
      const im = new Image()
      im.onload = () => res(im)
      im.onerror = () => rej(new Error('decode failed'))
      im.src = src
    })
  }
  const [ia, ib] = await Promise.all([
    load('data:image/png;base64,' + arg.a),
    load('data:image/png;base64,' + arg.b),
  ])
  const W = Math.max(ia.width, ib.width)
  const H = Math.max(ia.height, ib.height)
  const cv = document.createElement('canvas')
  cv.width = W; cv.height = H
  const g = cv.getContext('2d', { willReadFrequently: true })
  g.drawImage(ia, 0, 0)
  const da = g.getImageData(0, 0, W, H).data
  g.clearRect(0, 0, W, H)
  g.drawImage(ib, 0, 0)
  const db = g.getImageData(0, 0, W, H).data
  let changed = 0
  const total = W * H
  for (let i = 0; i < da.length; i += 4) {
    // 每通道差 > 8 才算「看得见的差」，压掉抗锯齿噪声
    if (Math.abs(da[i] - db[i]) > 8 || Math.abs(da[i + 1] - db[i + 1]) > 8 || Math.abs(da[i + 2] - db[i + 2]) > 8) changed += 1
  }
  return {
    aW: ia.width, aH: ia.height, bW: ib.width, bH: ib.height,
    total, changed, pct: Math.round((changed / total) * 100000) / 1000,
  }
}, { a: a64, b: b64 })

const sameSize = diff.aW === diff.bW && diff.aH === diff.bH
const weak = diff.pct < 1
console.log('')
console.log('  旧版尺寸 ' + diff.aW + 'x' + diff.aH + ' / 新版尺寸 ' + diff.bW + 'x' + diff.bH +
  (sameSize ? '（同尺寸）' : '（⚠ 尺寸不同，差异里混了尺寸差）'))
console.log('  采样变化像素 ' + diff.changed + ' / ' + diff.total + ' = ' + diff.pct + '%')
if (weak) {
  console.log('  ⚠ 差异 < 1%，这张图无对照价值 —— 图上会盖红字。')
}

const banner = weak
  ? '<div style="margin:8px 0 0;padding:6px 10px;background:#5a1414;color:#ffb4b4;font:12px/1.6 system-ui;border-left:3px solid #ff5c5c">' +
    '⚠ 本图无对照价值：两版像素差仅 ' + diff.pct + '%（&lt; 1%），说明这两版在屏上看起来一样。' +
    '不要拿它证明改动生效。</div>'
  : ''

await page.setContent(`<!doctype html><html><body style="margin:0;background:#0b0f0d;font:13px system-ui;color:#e6e6e6">
  <div style="padding:10px 8px 6px;color:#9aa0a6">
    同一夹具 · 同一视口 · 同一份 client.js 之外的变量全部固定 · 两版各起一个进程渲染
    <span style="color:#7FD9B4"> · 像素差 ${diff.pct}%</span>
  </div>
  <div style="display:flex;gap:0;align-items:flex-start">
    <div style="padding:0 8px"><div style="padding:0 0 6px;color:#9aa0a6">改动前（${oldBuild} · ${diff.aW}x${diff.aH}）</div>
      <img src="data:image/png;base64,${a64}" style="display:block"></div>
    <div style="width:2px;background:#7FD9B4;align-self:stretch"></div>
    <div style="padding:0 8px"><div style="padding:0 0 6px;color:#7FD9B4">改动后（${nowBuild} · ${diff.bW}x${diff.bH}）</div>
      <img src="data:image/png;base64,${b64}" style="display:block"></div>
  </div>
  ${banner}
  </body></html>`)
await page.waitForTimeout(400)
const out = path.join(OUT, 'side-by-side.png')
await page.screenshot({ path: out, fullPage: true })
await ctx.close()
await browser.close()

console.log('')
console.log('并排对照图：' + out)
// 差异太小的图不该被当成证据：仍然写出来（留档），但退出码非 0，让 ship / CI 看得见。
process.exit(weak ? 4 : 0)
