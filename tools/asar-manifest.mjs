// 可审计留档：真机上跑的是哪份代码（第 111 轮，产品对标十一审的第 3 件）
//
// 他的原话：
//   「最小可用形态 = 一个 manifest + 三个数 + 一个判定，别做成工程：
//    host.asar   path / size / mtime / sha256 / version
//    plugin      deployed 路径（junction）+ client.js/index.js 的 sha256 + BUILD/HOST_BUILD + git HEAD
//    running     GET /plugin/dsh-pitwall/state → build      ← 唯一的「内存里到底是什么」
//    verify      running.build === disk.HOST_BUILD ? exit 0 : exit 1」
//
// 为什么需要它：这个插件的部署件是**软链接**——
//   C:\Users\Administrator\.dsh\profiles\desktop\node_modules\dsh-pitwall
//     → D:\...\dsh-pitwall-src（junction）
// 所以盘上根本不存在「另一份代码」可归档，**唯一不确定的就是内存里那份**。
// 三样凑齐，「真机上跑的是哪份代码」就变成可计算的，不靠任何截图。
//
// 还有一条更强的、离线可算的：
//   git log -1 --before=<进程 CreationDate>  → 进程启动那一刻盘上是哪个 commit。
// 产品对标十一审就是用它把 .76 定位到 ff84488 的。
//
// 用法：
//   node tools/asar-manifest.mjs              # 打到 stdout
//   node tools/asar-manifest.mjs --write      # 同时写 tools/host-manifest.json
// 退出码：0 = running 与盘一致；1 = 不一致；2 = 探不到运行中的宿主
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
// ⚠ 端口发现是**共享实现**（第 141 轮）：tools/ds-port.mjs。
// 这里原来抄了一份「先试 50316（1200ms）再暴力扫 65535→50000（每口 120ms）」。
// 第 141 轮我修了 host-live-check.mjs 里同样的逻辑，**忘了这里还有一份** ——
// 于是同一份 ship 输出里两条相邻检查结论相反：
//   「⚠ 宿主与盘不一致（需重启）」 vs 「build null（探不到：fetch failed）」。
// 根因不是「端口不对」，是「同一件事有两份实现，我只改了一份」。
import { discoverPort } from './ds-port.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const ASAR = process.env.DSH_ASAR ||
  'C:\\Users\\Administrator\\AppData\\Local\\Programs\\DeepSeek Harness\\resources\\app.asar'
const FOUND = await discoverPort()
const PORT = FOUND.port === null ? '（没找到）' : FOUND.port
const WRITE = process.argv.indexOf('--write') >= 0

const sha256 = (p) => {
  try {
    return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex').toUpperCase()
  } catch (e) {
    return null
  }
}

// ── 1. host.asar ──────────────────────────────────────────
const host = { path: ASAR }
try {
  const st = fs.statSync(ASAR)
  host.size = st.size
  host.mtime = st.mtime.toISOString()
  host.sha256 = sha256(ASAR)
  // 版本从 asar 里读，不猜
  try {
    const pkg = execFileSync(process.execPath, [
      path.join(ROOT, 'tools/asar-read.mjs'), 'cat', ASAR, 'dsh/package.json',
    ], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 })
    host.version = JSON.parse(pkg).version || null
  } catch (e) {
    host.version = null
    host.versionError = String(e).slice(0, 100)
  }
} catch (e) {
  host.error = String(e).slice(0, 100)
}

// ── 2. plugin（软链接指向的源码）──────────────────────────
const linkPath = path.join(
  process.env.USERPROFILE || 'C:\\Users\\Administrator',
  '.dsh/profiles/desktop/node_modules/dsh-pitwall',
)
const plugin = { deployedPath: linkPath }
try {
  plugin.isSymlink = fs.lstatSync(linkPath).isSymbolicLink()
  plugin.target = plugin.isSymlink ? fs.readlinkSync(linkPath) : null
  // ⚠ 断言 junction 真指向 ROOT（第 117 轮，产品对标十二审）。
  // 原来只打印不判定：junction 指到别处时，记录下来的 sha256 是 ROOT 的，
  // 不是被加载那份的 —— 留档就骗人了。
  try {
    plugin.targetResolved = plugin.isSymlink ? fs.realpathSync(linkPath) : null
    plugin.pointsToRoot = plugin.targetResolved !== null
      && path.resolve(plugin.targetResolved) === path.resolve(ROOT)
  } catch (e) { plugin.pointsToRoot = false }
} catch (e) {
  plugin.target = null
}
for (const f of ['client.js', 'index.js']) {
  const p = path.join(ROOT, f)
  const src = (() => { try { return fs.readFileSync(p, 'utf8') } catch (e) { return '' } })()
  plugin[f] = {
    sha256: sha256(p),
    build: (/const BUILD = '([^']+)'/.exec(src) || [])[1] || null,
    hostBuild: (/HOST_BUILD = '([^']+)'/.exec(src) || [])[1] || null,
  }
}
try {
  plugin.gitHead = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim()
  // ⚠ 用 -uno（第 117 轮，产品对标十二审）：
// 原来用 git status --porcelain，_scratch 里几十个未跟踪文件会让「干净」长期为假。
plugin.gitDirty = execFileSync('git', ['status', '--porcelain', '-uno'], { cwd: ROOT, encoding: 'utf8' }).trim() !== ''
} catch (e) {
  plugin.gitHead = null
}

// ── 3. running（唯一的「内存里到底是什么」）───────────────
const running = {}
try {
  // ⚠ 没找到端口时**不要发请求**（第 141 轮）：原来 PORT 退回写死的 '50316'，
  // 于是 fetch 打到一个没人监听的端口上，报「fetch failed」——
  // 那句话读起来像「宿主没起」，实际是「我根本没找到它在哪」。
  // 两种不同的坏事说成同一句话，是最难查的那种。
  if (FOUND.port === null) throw new Error(FOUND.how)
  const res = await fetch('http://127.0.0.1:' + PORT + '/plugin/dsh-pitwall/state', {
    // ⚠ 25 秒 → 75 秒（第 141 轮）：实测 /state **冷启动 59142ms**、热态 19ms。
    // 25 秒连一次冷启动都等不完，于是宿主刚重启时这条必然是「探不到」。
    signal: AbortSignal.timeout(75000),
  })
  if (!res.ok) running.error = 'HTTP ' + res.status
  else {
    const j = await res.json()
    running.build = j.build || null
    running.at = j.at || null
  }
} catch (e) {
  running.error = String(e && e.message ? e.message : e).slice(0, 120)
}

// ── 4. verify ─────────────────────────────────────────────
const diskHost = plugin['index.js'].hostBuild
const verify = {
  diskHostBuild: diskHost,
  runningBuild: running.build || null,
  // ⚠ junction 必须真指向 ROOT（第 134 轮，工程十三审实测）。
  // 他的实测：「造一个指向别处的 junction，它照样 exit 0，控制台一个字都不提。
  //   junction → C:\...\Temp\other（不是 ROOT）
  //   输出：symlink true → ...\other / ✅ 内存里跑的（2026-12-01.50）就是盘上这份
  //   exit = 0
  //   pointsToRoot 只写进了 JSON，**控制台不打印，也不参与 exit code**。
  //   所以它是『记录』不是『断言』—— 留档里 sha256 是 ROOT 的、被加载的却是另一份，
  //   正是你第 117 轮想防的那件事。」
  // 现在：pointsToRoot === false 直接让 same = false（exit 1），并在控制台说明。
  pointsToRoot: plugin.pointsToRoot === true,
  same: running.build !== undefined && running.build !== null && diskHost !== null
    && running.build === diskHost
    && plugin.pointsToRoot === true,
}
// 这个插件不是软链接部署（比如直接拷进 node_modules）时，pointsToRoot 是 undefined，
// 不该因此判红 —— 只有「是软链接但指错了」才红。
if (plugin.isSymlink !== true) verify.pointsToRoot = true
verify.same = running.build !== undefined && running.build !== null && diskHost !== null
  && running.build === diskHost && verify.pointsToRoot === true

const manifest = { at: new Date().toISOString(), host, plugin, running, verify }

const pad = (s) => String(s === null || s === undefined ? 'null' : s)
console.log('可审计留档（真机上跑的是哪份代码）')
console.log('')
console.log('host.asar')
console.log('  path     ' + pad(host.path))
console.log('  size     ' + pad(host.size))
console.log('  mtime    ' + pad(host.mtime))
console.log('  version  ' + pad(host.version))
console.log('  sha256   ' + pad(host.sha256))
console.log('')
console.log('plugin（部署件是软链接指向源码目录）')
console.log('  deployed ' + pad(plugin.deployedPath))
console.log('  symlink  ' + pad(plugin.isSymlink) + (plugin.target ? '  →  ' + plugin.target : ''))
// ⚠ git 读不到时不能打印「干净」（第 117 轮，产品对标十二审实测）：
// 把 git 从 PATH 拿掉，原来输出 `git null（干净）` —— 读不到说成干净，是显示层假绿。
console.log('  git      ' + (plugin.gitHead === null
  ? '读不到（git 不在 PATH，或这不是 git 仓库）'
  : pad(plugin.gitHead) + (plugin.gitDirty ? '（有未提交改动）' : '（干净）')))
console.log('  client   BUILD=' + pad(plugin['client.js'].build) + '  sha=' + pad(String(plugin['client.js'].sha256).slice(0, 16)) + '…')
console.log('  index    HOST_BUILD=' + pad(plugin['index.js'].hostBuild) + '  sha=' + pad(String(plugin['index.js'].sha256).slice(0, 16)) + '…')
// ⚠ junction 指向要在控制台说出来（第 134 轮，工程十三审）——
// 原来它只写进 JSON，指错了照样打 ✅ exit 0。
if (plugin.isSymlink === true) {
  console.log('  junction ' + (verify.pointsToRoot === true
    ? '指向 ROOT ✅'
    : '**指向别处** ❌  实际 → ' + pad(plugin.targetResolved) + '，留档里的 sha256 是 ROOT 的，不是被加载那份'))
} else {
  console.log('  junction 不是软链接部署（直接拷贝），跳过这条断言')
}
console.log('')
console.log('running（GET /plugin/dsh-pitwall/state，这条路由不需要鉴权）')
console.log('  build    ' + pad(running.build) + (running.error ? '  （探不到：' + running.error + '）' : ''))
console.log('')
console.log('verify')
if (verify.same) console.log('  ✅ 内存里跑的（' + verify.runningBuild + '）就是盘上这份（' + verify.diskHostBuild + '）')
else if (verify.pointsToRoot === false) console.log('  ❌ **junction 指向的不是 ROOT** —— 留档里的 sha256 不能代表被加载的那份代码')
else if (verify.runningBuild === null) console.log('  · 探不到运行中的宿主，没法判断（' + FOUND.how + '）')
else console.log('  ❌ 内存里跑的 ' + verify.runningBuild + ' ≠ 盘上 ' + verify.diskHostBuild + ' —— 需要重启 DSH')

if (WRITE) {
  const out = path.join(ROOT, 'tools', 'host-manifest.json')
  fs.writeFileSync(out, JSON.stringify(manifest, null, 2), 'utf8')
  console.log('')
  console.log('已写 ' + out)
}

process.exit(verify.same ? 0 : (verify.runningBuild === null ? 2 : 1))
