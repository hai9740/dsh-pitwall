// 端口地图：任何两组测试都不许占同一个端口。
//
// 为什么要有这一组：同一个坑摔了三次。
//   ①某几组并行时 8966 撞车（第 1 版 test-all 的 LIMIT 写成 3）
//   ②archive-trash 用 8963，和 provider-icon 的 8963 撞 —— 并行时 provider-icon 崩
//   ③run-loader 的 PORT+12 = 8993 和 run-speed 的 8993 撞 —— 表现为
//     「22✓ 然后一行 Node.js v24.21.0」，单跑全绿、全量偶发红，卡了两轮才拿到现场
//
// 三次都是同一个形状：**单跑好的、并行才炸、炸出来是一句无关的版本号**。
// 靠人记端口不如让机器数 —— 这一组把每个测试文件实际监听过的端口全数出来两两比。
//
// 只认「真会去 listen 的位置」，四类：
//   · startServer(8981, …) / shoot(9100, …) / server.listen(8911, …)
//   · port: 8993（openBoard / 配置对象）
//   · const PORT = 8993 这类名字里带 PORT/BASE 的常量，加上它的 `+ k` 偏移
//   · process.env.XXX_PORT || 8831（带默认值的可覆盖端口）
// **不认**：`127.0.0.1:56081` 这种只出现在 Host 头里的假地址（host-archive / host-cancel
// 就是这么用 56081 / 51821 的，它们不监听）；也不认 `const VW = 1728` 这种恰好四位数的窗口宽。
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(here, '..')
let failed = 0
function check(name, ok, detail) {
  console.log((ok ? '✅ ✓ ' : '❌ ✗ ') + name + (detail === undefined ? '' : '  — ' + detail))
  if (!ok) failed += 1
}

// 手工截图/调试脚本：不进 test-all、不与谁并行，只要端口不和人撞就行。
// 写在这里是**声明**：哪天它进了套件，「孤儿」那条会红。
const MANUAL = {
  'bench-shot': '手工截性能对照图，发版时不跑',
  'shoot-press': '手工截按压反馈图，发版时不跑',
  'dock-toggle': '手工截停靠切换图，发版时不跑',
  'bench-review': '手工跑性能取数，端口可用环境变量覆盖',
}

const SELF = 'port-map'
const files = readdirSync(here).filter((f) => f.endsWith('.mjs') && f !== SELF + '.mjs').sort()
const NUM = '(\\d{4,5})'
const POSITIONS = [
  new RegExp('startServer\\(\\s*' + NUM, 'g'),
  new RegExp('shoot\\(\\s*' + NUM, 'g'),
  new RegExp('listen\\(\\s*' + NUM, 'g'),
  new RegExp('\\bport\\s*:\\s*' + NUM, 'g'),
  new RegExp('_[A-Z]*PORT\\s*\\|\\|\\s*' + NUM, 'g'),
  new RegExp('PORT\\s*\\|\\|\\s*' + NUM, 'g'),
]
const SYMBOL = /^([A-Z][A-Z0-9_]*(?:PORT|BASE)[A-Z0-9_]*|(?:PORT|BASE)[A-Z0-9_]*)$/

const map = []
for (const f of files) {
  const name = f.replace(/\.mjs$/, '')
  const src = readFileSync(path.join(here, f), 'utf8')
  const ports = new Set()
  for (const re of POSITIONS) for (const m of src.matchAll(re)) ports.add(Number(m[1]))
  for (const dm of src.matchAll(/const\s+([A-Z][A-Z0-9_]*)\s*=\s*(\d{4,5})\b/g)) {
    const [, sym, baseStr] = dm
    if (!SYMBOL.test(sym)) continue
    const base = Number(baseStr)
    ports.add(base)
    for (const om of src.matchAll(new RegExp('\\b' + sym + '\\s*\\+\\s*(\\d+)', 'g'))) {
      ports.add(base + Number(om[1]))
    }
  }
  const usesServer = /from\s+'\.\/harness\.mjs'/.test(src) && /\b(startServer|openBoard)\b/.test(src)
  const list = Array.from(ports).sort((a, b) => a - b)
  map.push({ name, list, usesServer })
}

const withPort = map.filter((e) => e.list.length > 0)
console.log('=== 端口地图 ===')
for (const e of withPort.slice().sort((a, b) => a.list[0] - b.list[0])) {
  const l = e.list
  const head = l.length === 1 ? String(l[0]) : l[0] + '…' + l[l.length - 1] + '（' + l.length + ' 个）'
  console.log('  ' + e.name.padEnd(22) + head + (l.length > 1 && l[l.length - 1] - l[0] < 40 ? '   [' + l.join(',') + ']' : ''))
}

// 1) 两两不重叠：按**实际用到的端口**求交集，不按区间（区间会把稀疏用例误判成一整段）
const bad = []
for (let i = 0; i < withPort.length; i += 1) {
  for (let j = i + 1; j < withPort.length; j += 1) {
    const a = withPort[i]
    const b = withPort[j]
    const common = a.list.filter((p) => b.list.indexOf(p) >= 0)
    if (common.length > 0) bad.push(a.name + ' × ' + b.name + ' 都占 ' + common.join(','))
  }
}
check('**没有两组占同一个端口**', bad.length === 0,
  bad.length === 0 ? withPort.length + ' 组、共 ' + withPort.reduce((n, e) => n + e.list.length, 0) + ' 个端口，两两不交' : bad.join(' / '))

// 2) 起服务器的组必须数得出端口（数不出＝写法逃出了识别范围，也会逃出下一道碰撞检查）
const blind = map.filter((e) => e.usesServer && e.list.length === 0).map((e) => e.name)
check('**每个起服务器的组都能数出它监听哪个端口**', blind.length === 0,
  blind.length === 0 ? map.filter((e) => e.usesServer).length + ' 组全部可数' : '数不出：' + blind.join('、'))

// 3) 别蹭系统动态端口（Windows 默认从 49152 起），也别往低号段挤
const DYNAMIC = 49152
const wild = []
for (const e of withPort) for (const p of e.list) if (p >= DYNAMIC || p < 8800) wild.push(e.name + '=' + p)
check('端口都在 8800–49151 的专用段里（别蹭系统动态端口）', wild.length === 0,
  wild.length === 0
    ? '最低 ' + Math.min(...withPort.map((e) => e.list[0])) + '，最高 ' + Math.max(...withPort.map((e) => e.list[e.list.length - 1]))
    : wild.join(' / '))

// 4) 占端口的文件要么在 test-all 里跑，要么明确是手工脚本
const all = readFileSync(path.join(ROOT, 'tools', 'test-all.mjs'), 'utf8')
const arr = (key) => {
  const m = all.match(new RegExp('const ' + key + ' = \\[([\\s\\S]*?)\\]'))
  if (m === null) return []
  return Array.from(m[1].matchAll(/'([^']+)'/g)).map((x) => x[1])
}
const listed = arr('FAST').concat(arr('SLOW'))
const orphan = withPort.map((e) => e.name).filter((n) => listed.indexOf(n) < 0 && MANUAL[n] === undefined)
check('占了端口的文件都在 test-all 里跑，或明确是手工脚本', orphan.length === 0,
  orphan.length === 0 ? '无孤儿' : '孤儿：' + orphan.join('、'))

// 5) MANUAL 里不许留已经不存在的脚本，理由也得写够
const stale = Object.keys(MANUAL).filter((n) => files.indexOf(n + '.mjs') < 0)
check('MANUAL 名单里没有早已删掉的脚本', stale.length === 0,
  stale.length === 0 ? Object.keys(MANUAL).length + ' 条都有对应文件' : stale.join('、'))
const thin = Object.keys(MANUAL).filter((n) => String(MANUAL[n]).trim().length < 6)
check('MANUAL 的理由都写清楚了', thin.length === 0, thin.length === 0 ? '全部 ≥ 6 字' : thin.join('、'))

console.log('')
console.log(failed === 0 ? '端口地图：没有两组抢同一个口，也没有漏网的测试 ✅' : '有 ' + failed + ' 项失败 ❌')
process.exit(failed === 0 ? 0 : 1)
