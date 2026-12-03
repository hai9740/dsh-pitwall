// 真机来源审计：拿真机 /state 的全部 (provider, model) 组合，逐条核对 client.js 认出来的品牌对不对。
//   node tools/live-source-audit.mjs
//
// 为什么要它（第 144 轮教训）：
//   会话行画哪个品牌图标，靠 providerOf() 认来源。测试夹具只手搓了 11 种来源，
//   真机却有 29 种组合 —— commandcode 那 7 条从没被夹具覆盖，判据把模型家族
//   deepseek 当成来源，画成了鲸鱼。测试 647 条全绿，真机照错。
//   光把夹具补到 29 条还不够：下次真机又冒出新组合，夹具还是跟不上。
//
// 跟第 144 轮 _scratch/audit-providers.mjs 的关键差别（补掉自我印证盲点）：
//   那份脚本的「期望值」用 client.js 自己的表和判据顺序算 —— 两边用同一张表，
//   若表里某条映射本身就错，actual 和 expected 一起错，审计照样全绿。
//   这里改成【人工逐条标注的真值表 TRUTH】，完全独立于 client.js 的代码：
//     · 真机组合在 TRUTH 里 → 用人工真值比对实际，不一致就是认错来源（exit 1）
//     · 真机冒出 TRUTH 没有的新组合 → 报「未标注」，提示人工补，不拿算法猜
//   这样「代码判据」和「什么是对的」来自两个独立的地方，才有互相校验的意义。
//
// 只读工具：不改 client.js、不改线上、不写文件。依赖活宿主，端口用 ds-port.mjs 发现。
import http from 'node:http'
import fs from 'node:fs'
import { discoverPort } from './ds-port.mjs'

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
const src = fs.readFileSync(ROOT + 'client.js', 'utf8')

// ── 人工真值表：真机出现过的每个组合，人工确认「这家到底是哪一家」────────
// 键 = provider|model，值 = 应显示的品牌 key（与 PROVIDER_NAME 的键一致）。
// 标注依据：provider 是网关（magpie）时看 model 里的真来源；否则看 provider 自身。
// 每条都对着真机数据核过（2026-12-04，528 会话 / 29 组合）。
const TRUTH = {
  'magpie|opencode-go/deepseek-v4.1-flash': 'opencode',
  'magpie|workbuddy/hy4flash-free': 'workbuddy',
  'magpie|trae-cn/deepseek-v4.1-flash-max': 'trae',
  'magpie|workbuddy/deepseek-v4.1-flash': 'workbuddy',
  'magpie|opendesign/deepseek-v4.1-flash': 'opendesign',
  'magpie|bailian-token-plan/deepseek-v4.1-flash-1017': 'bailian',
  'opencode-go|deepseek-v4.1-flash': 'opencode',
  'od|deepseek-v4.1-flash': 'opendesign',
  'workbuddy|step-5-preview': 'workbuddy',
  'workbuddy|deepseek-v4.1-flash': 'workbuddy',
  'qwen-token-plan-cn|qwen3.8-flash': 'qwen',
  'magpie|opendesigner/deepseek-v4.1-flash': 'opendesign',
  'deepseek-official|deepseek-flash': 'deepseek',
  'magpie|opendesigner/deepseek-v4.1-flash-eco': 'opendesign',
  'magpie|workbuddy/hy4flash': 'workbuddy',
  // 以下两条是第 144 轮修的：commandcode 是渠道，deepseek 只是它调用的模型家族
  'magpie|commandcode/deepseek/deepseek-v4.1-flash': 'commandcode',
  'commandcode|deepseek/deepseek-v4.1-flash': 'commandcode',
  'magpie|opendesign/deepseek-v4.1-flash-eco': 'opendesign',
  'magpie|auto/deepseek-v4.1-flash': 'magpie', // auto = 网关自动选，画网关自己
  'deepseek-account|deepseek-flash': 'deepseek',
  'qoder|DeepSeek-Flash': 'qoder',
  'workbuddy|hy3': 'workbuddy',
  'qoder|dfmodel': 'qoder',
  'minimax-cn|MiniMax M3.1-Flash-Preview': 'minimax-cn',
  'opencode-go|glm-5.3-flash': 'opencode',
  'magpie|bailian-token-plan/qwen4-max': 'bailian', // 真来源是 bailian 渠道，不是模型家族 qwen
  'magpie|qoder/dfmodel': 'qoder',
  'opencode-go|space-bunny-free': 'opencode',
  'opencode-go|qwen3.8-flash': 'opencode',
}

// ── 从 client.js 括号平衡提取真实的 providerOf + 表（零复刻偏差）────────
function balanced(marker) {
  const i = src.indexOf(marker)
  if (i < 0) throw new Error('提取失败: ' + marker)
  const open = src.indexOf('{', i)
  let depth = 0
  for (let j = open; j < src.length; j++) {
    const c = src[j]
    if (c === '{') depth++
    else if (c === '}') { depth--; if (depth === 0) return src.slice(i, j + 1) }
  }
  throw new Error('括号不配平: ' + marker)
}

const blocks = [
  balanced('const PROVIDER_IMG ='),
  balanced('const PROVIDER_BY_PREFIX ='),
  balanced('const PROVIDER_BY_ID ='),
  balanced('const PROVIDER_MONO ='),
  balanced('const PROVIDER_NAME ='),
  balanced('function providerOf(state)'),
]
const api = new Function(blocks.join('\n') + '\nreturn { providerOf };')()
const { providerOf } = api

// 实际：调真实 providerOf，取它认出来的品牌 key（img 和 mono 统一到 p.key）
function actualBrand(pid, mid) {
  const p = providerOf({ model: { provider: pid, model: mid } })
  return p ? p.key : null
}

// ── 发现端口 + 拉真机 /state ──────────────────────────────────
const { port, how } = await discoverPort()
if (port === null) {
  console.log('✗ 找不到 DSH 的 /state（' + how + '）—— 本次无法审计，不是「没问题」')
  process.exit(2)
}
const url = `http://127.0.0.1:${port}/plugin/dsh-pitwall/state`
const body = await new Promise((resolve, reject) => {
  const req = http.get(url, { timeout: 90000 }, res => {
    let b = ''
    res.setEncoding('utf8'); res.on('data', c => { b += c }); res.on('end', () => resolve(b))
  })
  req.on('timeout', () => req.destroy(new Error('timeout'))); req.on('error', reject)
})
const state = JSON.parse(body)

// ── 组合全集 ──────────────────────────────────────────────────
const combos = new Map()
for (const e of Object.values(state.sessions)) {
  if (!e.model || typeof e.model !== 'object') continue
  const key = String(e.model.provider || '') + '|' + String(e.model.model || '')
  combos.set(key, (combos.get(key) || 0) + 1)
}

console.log('真机 build=' + state.build + '  会话=' + Object.keys(state.sessions).length +
  '  组合=' + combos.size + '  端口=' + port + '（' + how + '）')
console.log('真值表 ' + Object.keys(TRUTH).length + ' 条（人工标注，独立于 client.js 判据）')
console.log('')

let wrong = 0      // 真值表有、实际认错
let unlabeled = 0  // 真机有、真值表没有的新组合
for (const [key, n] of [...combos].sort((a, b) => b[1] - a[1])) {
  const [pid, mid] = key.split('|')
  const act = actualBrand(pid, mid)
  if (!(key in TRUTH)) {
    unlabeled++
    console.log(`⚠ 未标注 ${String(n).padStart(3)} 条  ${key}  → 实际认作 ${act}`)
    console.log(`           请人工核对此组合该显示哪家，加进 TRUTH 后再跑`)
    continue
  }
  const exp = TRUTH[key]
  if (act !== exp) {
    wrong++
    console.log(`✗ 认错 ${String(n).padStart(3)} 条  ${key}`)
    console.log(`           实际 ${act}   应为 ${exp}`)
  }
}
// 真值表里标注过、但真机已不存在的组合（陈旧条目，提醒清理，不算失败）
const stale = Object.keys(TRUTH).filter((k) => !combos.has(k))

console.log('')
console.log(`认错 ${wrong} 组 / 未标注 ${unlabeled} 组 / 真值表陈旧 ${stale.length} 条`)
if (stale.length) console.log('陈旧（真机已无此组合，可核对后从 TRUTH 删除）：' + stale.join(', '))
if (wrong > 0) {
  console.log('✗ 有来源认错 —— client.js 的 providerOf 判据或映射表需要修')
  process.exit(1)
}
if (unlabeled > 0) {
  console.log('⚠ 无认错，但真机冒出新组合未标注 —— 补进 TRUTH 才算审计覆盖完整')
  process.exit(0)
}
console.log('✅ 真机 ' + combos.size + ' 种组合全部匹配人工真值，来源识别无错')
process.exit(0)
