// 三方交叉核对：pitwall 人工真值表 TRUTH  vs  sigil（图标权威源）的 resolveSource。
//   node tools/crosscheck-sigil.mjs
//
// 为什么要有它（第 146 轮）：
//   第 145 轮的 live-source-audit 用人工标注的 TRUTH 当「正确答案」。评审员会问：
//   「TRUTH 是你自己标的，凭什么信它？如果标注依据和 client.js 是同一套逻辑，
//   那只是换了个地方自我印证。」——真独立需要第三个来源。
//   sigil（模型列表插件）是图标的真正权威源，它的 resolveSource 走完全不同的代码路径
//   （PREFIXES→SOURCES→网关前缀→FALLBACK→MODEL_VENDOR）。三方一致才叫站得住。
//
// 本工具【只报数，不判对错】：列出每条组合 TRUTH 和 sigil 各认成什么。
// 不一致不等于 TRUTH 错 —— sigil 有自己的盲点（见 docs/R145 第 146 轮归因），
// 判断哪条是谁的问题由人来做，这是设计判断不是断言。
//
// 只读：不改任何文件。sigil 路径可用环境变量 SIGIL_CLIENT 覆盖。
import http from 'node:http'
import fs from 'node:fs'
import { discoverPort } from './ds-port.mjs'

const CANDIDATES = [
  process.env.SIGIL_CLIENT,
  'C:/Users/Administrator/.dsh/profiles/desktop/node_modules/dsh-model-sigil/lib/client.js',
  'D:/Documents/deepseek-harness/default-workspace/dsh-model-sigil-src/client.template.js',
].filter(Boolean)
const sigilPath = CANDIDATES.find((p) => { try { fs.accessSync(p); return true } catch { return false } })
if (!sigilPath) {
  console.log('✗ 找不到 sigil 源码（试过 ' + CANDIDATES.length + ' 个路径）—— 本次无第三方交叉，不是「没问题」')
  process.exit(2)
}
const src = fs.readFileSync(sigilPath, 'utf8')

// 从 sigil 源码提取「来源识别」整段：const PREFIXES 到 resolveSource 结束（纯 JS 声明，可直接 eval）
const start = src.indexOf('const PREFIXES =')
if (start < 0) throw new Error('找不到 PREFIXES（sigil 结构变了？）')
const rs = src.indexOf('function resolveSource', start)
const open = src.indexOf('{', rs)
let depth = 0, end = -1
for (let j = open; j < src.length; j++) {
  if (src[j] === '{') depth++
  else if (src[j] === '}') { depth--; if (depth === 0) { end = j + 1; break } }
}
if (end < 0) throw new Error('resolveSource 不配平')
const { resolveSource } = new Function(src.slice(start, end) + '\nreturn { resolveSource };')()

// 从 live-source-audit.mjs 提取真实 TRUTH（零复刻）
const PIT = new URL('./live-source-audit.mjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
const pitSrc = fs.readFileSync(PIT, 'utf8')
const ts = pitSrc.indexOf('const TRUTH = {')
const to = pitSrc.indexOf('{', ts)
let d = 0, te = -1
for (let j = to; j < pitSrc.length; j++) {
  if (pitSrc[j] === '{') d++
  else if (pitSrc[j] === '}') { d--; if (d === 0) { te = j + 1; break } }
}
const TRUTH = new Function(pitSrc.slice(ts, te) + '\nreturn TRUTH;')()

// sigil 的 vendor/label → pitwall key（只映射真机会出现的品牌）
const VENDOR = { opendesign: 'opendesign', bailian: 'bailian', workbuddy: 'workbuddy', trae: 'trae', opencode: 'opencode', qoder: 'qoder', deepseek: 'deepseek', magpie: 'magpie', qwen: 'qwen', commandcode: 'commandcode', minimax: 'minimax-cn' }
const LABEL = { 'Open Design': 'opendesign', '百炼': 'bailian', 'WorkBuddy': 'workbuddy', 'Trae CN': 'trae', 'OpenCode Go': 'opencode', 'Qoder CN': 'qoder', 'DeepSeek': 'deepseek', 'Magpie': 'magpie', 'Magpie 路由': 'magpie', 'CommandCode': 'commandcode', 'MiniMax': 'minimax-cn' }
function sigilKey(pid, mid) {
  const r = resolveSource(pid, pid, mid)
  if (!r) return 'null'
  if (r.vendor && VENDOR[r.vendor]) return VENDOR[r.vendor]
  if (r.label && LABEL[r.label]) return LABEL[r.label]
  return '?' + (r.vendor || r.label || 'null') // 网关兜底把前缀当新 provider 时会出现
}

// 拉真机组合
const { port, how } = await discoverPort()
if (port === null) { console.log('✗ 找不到 DSH /state（' + how + '）—— 本次未交叉，不是「没问题」'); process.exit(2) }
const body = await new Promise((resolve, reject) => {
  const req = http.get(`http://127.0.0.1:${port}/plugin/dsh-pitwall/state`, { timeout: 90000 }, res => {
    let b = ''; res.setEncoding('utf8'); res.on('data', c => { b += c }); res.on('end', () => resolve(b))
  })
  req.on('timeout', () => req.destroy(new Error('timeout'))); req.on('error', reject)
})
const state = JSON.parse(body)
const combos = new Map()
for (const e of Object.values(state.sessions)) {
  if (!e.model || typeof e.model !== 'object') continue
  const key = String(e.model.provider || '') + '|' + String(e.model.model || '')
  combos.set(key, (combos.get(key) || 0) + 1)
}

console.log('真机 build=' + state.build + '  端口=' + port + '（' + how + '）  组合=' + combos.size)
console.log('sigil 源码=' + sigilPath)
console.log('三方交叉：pitwall TRUTH  vs  sigil resolveSource（独立代码路径）。只报数，不判对错。')
console.log('')
console.log('条数  provider | model                                             TRUTH        sigil')
let agree = 0, disagree = 0, unknown = 0
for (const [key, n] of [...combos].sort((a, b) => b[1] - a[1])) {
  if (!(key in TRUTH)) { console.log('⚠ TRUTH 无此组合 ' + key); unknown++; continue }
  const [pid, mid] = key.split('|')
  const t = TRUTH[key], s = sigilKey(pid, mid)
  const ok = t === s
  if (ok) agree++; else disagree++
  console.log(`${String(n).padStart(3)}  ${key.padEnd(58)} ${t.padEnd(13)} ${s} ${ok ? '' : '  ← 不一致'}`)
}
console.log('')
console.log(`一致 ${agree} / 不一致 ${disagree} / TRUTH未覆盖 ${unknown}`)
console.log('注：不一致须人工归因，sigil 有自己的盲点，不等于 TRUTH 错。见 docs/R145-LIVE-SOURCE-AUDIT.md。')
process.exit(0)
