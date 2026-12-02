// 重启后一键验证：源码里的这些修正，真的上屏了吗（第 136 轮）
//
// 为什么写它：从第 108 轮到现在，源码从 .50 走到 .71，宿主一直停在 .64。
// 也就是说那 27 轮的修正在先生屏幕上一条都没生效。
// 重启之后必须**立刻**能回答「现在跑的是哪一版、改了的东西在不在」。
//
// 用法：node tools/after-restart-check.mjs
//   exit 0 = 全部到位
//   exit 1 = 有东西没上屏（会逐条说哪个）
//   exit 2 = 探不到宿主
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
// ⚠ 端口不能写死（第 136 轮）：DSH 重启后端口会变（实测 50316 → 64501）。
// 写死的结果是：重启之后所有探测工具都报「探不到宿主」——
// 看起来像「DSH 没跑」，实际是「我找错了地方」。
//
// DSH 不写端口文件，所以只能扫。做法：
//   ① 环境变量优先
//   ② 扫本地监听端口里，哪个能回插件的 /state（这是唯一可靠的指纹）
// 扫描范围：50000-65535 里常见的 DSH 端口段。实测 50316 / 64501 都在这区间。
async function discoverPort() {
  if (process.env.PITWALL_PORT) return process.env.PITWALL_PORT
  // 先试默认的，快
  const quick = ['50316']
  for (const p of quick) {
    try {
      const r = await fetch('http://127.0.0.1:' + p + '/plugin/dsh-pitwall/state', { signal: AbortSignal.timeout(1200) })
      if (r.ok) return p
    } catch (e) {}
  }
  // 再扫：从高位往低位，命中即返回
  for (let p = 65535; p >= 50000; p -= 1) {
    try {
      const r = await fetch('http://127.0.0.1:' + p + '/plugin/dsh-pitwall/state', { signal: AbortSignal.timeout(120) })
      if (r.ok) return String(p)
    } catch (e) {}
  }
  return '50316'
}
const PORT = await discoverPort()
const URL_STATE = 'http://127.0.0.1:' + PORT + '/plugin/dsh-pitwall/state'

const pad = (s) => String(s === null || s === undefined ? '—' : s)
let bad = 0
const check = (name, ok, detail) => {
  if (!ok) bad += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? ' — ' + detail : ''))
}

// 盘上的两个 BUILD
const idxSrc = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8')
const cliSrc = fs.readFileSync(path.join(ROOT, 'client.js'), 'utf8')
const diskHost = (/HOST_BUILD = '([^']+)'/.exec(idxSrc) || [])[1] || null
const diskClient = (/const BUILD = '([^']+)'/.exec(cliSrc) || [])[1] || null
const diskIdxHash = crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, 'index.js'))).digest('hex').toUpperCase()
const diskCliHash = crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, 'client.js'))).digest('hex').toUpperCase()

// 活宿主
let live = null
let err = ''
try {
  const res = await fetch(URL_STATE, { signal: AbortSignal.timeout(25000) })
  if (!res.ok) err = 'HTTP ' + res.status
  else live = await res.json()
} catch (e) {
  err = String(e && e.message ? e.message : e).slice(0, 120)
}

console.log('重启后验证（源码 vs 活宿主）')
console.log('')
console.log('  盘上 index.js   HOST_BUILD=' + pad(diskHost) + '  sha=' + pad(String(diskIdxHash).slice(0, 16)) + '…')
console.log('  盘上 client.js  BUILD=' + pad(diskClient) + '  sha=' + pad(String(diskCliHash).slice(0, 16)) + '…')
if (live === null) {
  console.log('  活宿主          探不到（' + (err || '未知') + '）')
} else {
  console.log('  活宿主          build=' + pad(live.build) + '  codeHash=' + pad(live.codeHash ? String(live.codeHash).slice(0, 16) + '…' : null))
  console.log('                  clientHash=' + pad(live.clientHash ? String(live.clientHash).slice(0, 16) + '…' : null))
}
console.log('')

if (live === null) {
  console.log('⚠ 探不到宿主 —— 这不等于不一致，是没法判断。')
  console.log('  检查：DSH 起来了吗？端口是 ' + PORT + ' 吗？')
  process.exit(2)
}

// ① 版本串
check('宿主的 HOST_BUILD 和盘上一致', live.build === diskHost, pad(live.build) + ' vs ' + pad(diskHost))

// ② index.js 哈希（第 126 轮加的）
const idxHashOk = typeof live.codeHash === 'string' && live.codeHash === diskIdxHash
check('**index.js 源码哈希一致**（改了代码没 bump 也能抓）', idxHashOk,
  live.codeHash ? String(live.codeHash).slice(0, 16) + '… vs ' + String(diskIdxHash).slice(0, 16) + '…' : '宿主不报 codeHash')

// ③ client.js 哈希（第 134 轮加进宿主、第 135 轮工具才用）
// ⚠ 老宿主不报 clientHash 时**不判红**（第 136 轮）。
// 它不是错误，是「这个宿主版本还没这项能力」—— 判红会把「没能力」和「不一致」混成一件事。
// 但要明说「没验」，不能让读者以为验过了。
const cliHashReported = typeof live.clientHash === 'string'
const cliHashOk = cliHashReported && live.clientHash === diskCliHash
if (cliHashReported) {
  check('**client.js 源码哈希一致**（客户端那一半）', cliHashOk,
    String(live.clientHash).slice(0, 16) + '… vs ' + String(diskCliHash).slice(0, 16) + '…')
} else {
  console.log('· client.js 源码哈希：宿主不报 clientHash —— **客户端那一半没验**（不是不一致，是没这项能力）')
}

// ④ 能力位
check('宿主报了 features.cancel', live.features !== undefined && live.features !== null && live.features.cancel !== undefined,
  JSON.stringify(live.features))

// ⑤ /state 里有 sessions
const nSess = live.sessions !== null && live.sessions !== undefined ? Object.keys(live.sessions).length : 0
check('/state 里有会话数据', nSess > 0, nSess + ' 个')

console.log('')
if (bad === 0) {
  console.log('✅ 全部到位 —— 源码里这些修正已经上屏。')
  console.log('   接下来在真机上看一眼这几处（都是这几轮修的）：')
  console.log('   · 面板底色不透底（背后正文不该透上来）')
  console.log('   · 有子会话的行，右边「N ⌄」的三角形要清楚（≥5px 墨迹）')
  console.log('   · 孩子在挂的行，副标题要有「1 败」')
  console.log('   · 孩子在等的行，副标题要有「等了 Xm」')
  console.log('   · 孩子都干完的行，副标题要有「N 成」；状态不明的要有「N ?」')
  process.exit(0)
} else {
  console.log('❌ 有 ' + bad + ' 项没到位 —— 逐条看上面。')
  process.exit(1)
}
