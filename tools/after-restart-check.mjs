// 重启后一键验证：源码里的这些修正，真的上屏了吗（第 136 轮）
//
// 为什么写它：从第 108 轮到现在，源码从 .50 走到 .71，宿主一直停在 .64。
// 也就是说那 27 轮的修正在先生屏幕上一条都没生效。
// 重启之后必须**立刻**能回答「现在跑的是哪一版、改了的东西在不在」。
//
// 用法：node tools/after-restart-check.mjs [--json]
//   exit 0 = 全部到位
//   exit 1 = 有东西没上屏（会逐条说哪个）
//   exit 2 = 探不到宿主
//   exit 3 = **代码已上屏，但宿主数据面异常**（features / sessions）——
//            第 160 轮加：这一档以前混在 1 里，于是「代码没问题」被说成「代码没上屏」。
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

// ⚠ 端口发现是**共享实现**（第 141 轮）：tools/ds-port.mjs。
// 这里是第三份抄件。原来三份各写一遍「先试 50316、再暴力扫 65535→50000、每口 120ms」，
// 第 141 轮我只改了 host-live-check.mjs 那份，另外两份（asar-manifest、本文件）原样留着 ——
// 于是同一份 ship 输出里两条相邻检查结论相反：
//   「⚠ 宿主与盘不一致（需重启）」 vs 「build null（探不到：fetch failed）」。
// 根因不是「端口不对」，是「同一件事有三份实现，我只改了一份」。
// ⚠ 第 160 轮：判定与 host-live-check.mjs 共用 tools/live-verdict.mjs。
// 在这之前，两个工具对**同一台宿主**可以给出相反的结论：
//   host-live-check（发版用）：「✅ 内存里跑的就是这份源码」exit 0
//   本文件（交付 README 让人重启后跑的就是这个）：「❌ 有 2 项没到位」exit 1
// 矛盾点在于**分层**：`features.cancel` 在不在、`sessions` 空不空，是宿主**数据面**的事，
// 与「源码有没有上屏」无关。原来两层的计数混在一个 bad 里，于是数据面一有风吹草动，
// 结论就变成「代码没上屏」—— 而 README 让人跑的是这个工具。
// 现在：代码层用 verdict 判（和发版那套一模一样），数据面单独报，各占一个退出码。
import { discoverPort } from './ds-port.mjs'
import { verdictOf } from './live-verdict.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const FOUND = await discoverPort()
const PORT = FOUND.port
const URL_STATE = PORT === null ? null : 'http://127.0.0.1:' + PORT + '/plugin/dsh-pitwall/state'
const AS_JSON = process.argv.indexOf('--json') >= 0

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
  // ⚠ 25 秒 → 75 秒（第 141 轮）：实测 /state **冷启动 59142ms**、热态 19ms。
  // 这个工具的全部意义就是「重启之后立刻验证」，而重启恰恰就是冷启动 ——
  // 用 25 秒超时，它每次都在最该工作的那一刻超时。
  if (URL_STATE === null) throw new Error(FOUND.how)
  const res = await fetch(URL_STATE, { signal: AbortSignal.timeout(75000) })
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
  if (AS_JSON) console.log(JSON.stringify({ verdict: verdictOf({ live: null, how: FOUND.how, port: PORT, error: err }), dataPlane: null, code: 2 }, null, 2))
  process.exit(2)
}

// 代码层：三样（版本串 / index.js 哈希 / client.js 哈希）。
// 判据与 host-live-check.mjs 完全一致 —— 同一个 verdictOf，不是抄一遍。
const buildSame = live.build === diskHost
const hashSame = typeof live.codeHash === 'string' && live.codeHash === diskIdxHash
const cliHashReported = typeof live.clientHash === 'string'
const clientHashSame = cliHashReported && live.clientHash === diskCliHash
const exact = typeof live.codeHash === 'string'
const same = exact ? (hashSame && (cliHashReported ? clientHashSame : true)) : buildSame
const probe = {
  at: new Date().toISOString(),
  port: PORT,
  how: FOUND.how,
  live: live.build,
  disk: diskHost,
  liveHash: exact ? live.codeHash : null,
  diskHash: diskIdxHash,
  hashSame,
  buildSame,
  same,
  exact,
  error: err,
  clientHashSame,
}
const verdict = verdictOf(probe)

// --json 的出口（第 160 轮）：JSON **最后**打，前面的人类可读行照旧。
// 原来这行写在中途，于是 JSON 后面还跟着「❌ 源码没上屏」和「⚠ 源码已上屏」，
// 消费方按「从第一个 { 到结尾」去解析必然失败 —— 我自己的测试第一次就是这么挂的。
const finish = (code) => {
  if (AS_JSON) console.log(JSON.stringify(Object.assign({}, out, { code }), null, 2))
  process.exit(code)
}

// ① 版本串
check('宿主的 HOST_BUILD 和盘上一致', buildSame, pad(live.build) + ' vs ' + pad(diskHost))

// ② index.js 哈希（第 126 轮加的）
check('**index.js 源码哈希一致**（改了代码没 bump 也能抓）', hashSame,
  exact ? String(live.codeHash).slice(0, 16) + '… vs ' + String(diskIdxHash).slice(0, 16) + '…' : '宿主不报 codeHash')

// ③ client.js 哈希（第 134 轮加进宿主、第 135 轮工具才用）
// ⚠ 老宿主不报 clientHash 时**不判红**（第 136 轮）。
// 它不是错误，是「这个宿主版本还没这项能力」—— 判红会把「没能力」和「不一致」混成一件事。
// 但要明说「没验」，不能让读者以为验过了。
if (cliHashReported) {
  check('**client.js 源码哈希一致**（客户端那一半）', clientHashSame,
    String(live.clientHash).slice(0, 16) + '… vs ' + String(diskCliHash).slice(0, 16) + '…')
} else {
  console.log('· client.js 源码哈希：宿主不报 clientHash —— **客户端那一半没验**（不是不一致，是没这项能力）')
}

// 代码层的结论：由 verdict 说，和发版那一刻用的是同一句话。
console.log('')
console.log('  判定：' + verdict.code + ' —— ' + verdict.title)
if (verdict.detail !== '') console.log('    ' + verdict.detail)

// ── 数据面（第 160 轮单独报）：与「源码上没上屏」无关，不许混进结论 ──
console.log('')
console.log('  数据面（与源码是否上屏无关，单列）：')
const dataIssues = []
if (!(live.features !== undefined && live.features !== null && live.features.cancel !== undefined)) {
  dataIssues.push('features.cancel 不在（' + JSON.stringify(live.features) + '）')
}
const nSess = live.sessions !== null && live.sessions !== undefined ? Object.keys(live.sessions).length : 0
if (!(nSess > 0)) dataIssues.push('/state 里没有会话数据（0 个）')
if (dataIssues.length === 0) console.log('    ✓ features.cancel 在；sessions ' + nSess + ' 个')
else for (const i of dataIssues) console.log('    · ' + i)

console.log('')
const out = {
  verdict,
  dataPlane: { ok: dataIssues.length === 0, issues: dataIssues, sessions: nSess },
}
if (verdict.code !== 'verified') {
  console.log('❌ 源码没上屏：' + verdict.title + (verdict.action !== '' ? '（' + verdict.action + '）' : ''))
  finish(1)
}
if (dataIssues.length > 0) {
  // 退出码 3 = 代码已上屏、数据面有异常。分两个码是为了让上游能区分「没重启」和「重启了但宿主数据不对」。
  console.log('⚠ 源码已上屏（判定 verified），但宿主数据面有 ' + dataIssues.length + ' 处异常 —— 这不影响「代码是不是这份」的结论。')
  finish(3)
}
{
  console.log('✅ 全部到位 —— 源码里这些修正已经上屏。')
  console.log('   接下来在真机上看一眼这几处（都是这几轮修的）：')
  console.log('   · 面板底色不透底（背后正文不该透上来）')
  console.log('   · 有子会话的行，右边「N ▾」的三角形要清楚（**这一条现在有断言了**：test/chevron-ink.mjs 量屏幕像素，要求纵向墨迹 ≥6px；以前这里写着「≥5px 墨迹」但没有任何一条断言在管它）')
  console.log('   · 孩子在挂的行，副标题要有「1 败」')
  console.log('   · 孩子在等的行，副标题要有「等了 Xm」')
  console.log('   · 孩子都干完的行，副标题要有「N 成」；状态不明的要有「N ?」')
  finish(0)
}
