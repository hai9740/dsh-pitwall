// host-live-check 必须能抓「版本串一样、代码不一样」（第 126 轮）
//
// 产品对标十二审的实测：
//   「版本串相同、代码不同 → 照样 ✅ exit 0。
//    盘上 index.js：HOST_BUILD='.47' + 一行内存里没有的代码
//      sha 盘上 E0843FE4…  内存里跑的 FA9DD36B…
//    host-live-check : ✅ 内存里跑的就是盘上这份代码   exit=0」
//   根因：「比的是**自报版本串**，而版本串只在 bump-build 时变。
//    『改了代码没 bump』是开发中最常见的状态，那时它就是假绿。」
//
// 修：宿主在 /state 里多报一个 codeHash（模块加载时算一次，之后不变），
// 工具拿它和盘上 index.js 的 sha256 比。
//
// ⚠ 假宿主必须跑在**独立进程**里：host-live-check 是被 execFileSync 同步调起的，
//   同进程的 http server 没法响应（实测会 timeout 到 25 秒）。
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
import { execFileSync, spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const TOOL = path.join(ROOT, 'tools/host-live-check.mjs')

let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? ' — ' + detail : ''))
}

const diskBuild = (/HOST_BUILD = '([^']+)'/.exec(fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8')) || [])[1]
const diskHash = crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, 'index.js'))).digest('hex').toUpperCase()
// ⚠ client.js 的 sha256（第 135 轮）：客户端那一半也要验
const diskClientHash = crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, 'client.js'))).digest('hex').toUpperCase()

// 他实测里那个前缀，拿来当「内存里那份」的哈希
const FAKE_HASH = 'E0843FE4' + '0'.repeat(56)

async function runAgainst(port, body) {
  const srvPath = path.join(os.tmpdir(), 'fake-host-' + port + '-' + Date.now() + '.mjs')
  fs.writeFileSync(srvPath, [
    "import http from 'node:http'",
    'const body = ' + JSON.stringify(body),
    'const s = http.createServer((req, res) => {',
    "  res.writeHead(200, { 'content-type': 'application/json' })",
    '  res.end(JSON.stringify(body))',
    '})',
    "s.listen(" + port + ", '127.0.0.1', () => console.log('ready'))",
    'setTimeout(() => process.exit(0), 60000)',
  ].join('\n'), 'utf8')
  // 异步起（不阻塞事件循环），等它打印 ready
  const p = spawn(process.execPath, [srvPath], { stdio: ['ignore', 'pipe', 'ignore'] })
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('假宿主没起来')), 8000)
    p.stdout.on('data', (d) => {
      if (String(d).indexOf('ready') >= 0) { clearTimeout(timer); resolve() }
    })
    p.on('error', reject)
  })
  let code = 0
  let out = ''
  try {
    out = execFileSync(process.execPath, [TOOL], {
      encoding: 'utf8',
      env: Object.assign({}, process.env, { PITWALL_PORT: String(port) }),
      timeout: 40000,
    })
  } catch (e) {
    code = e.status === undefined || e.status === null ? 1 : e.status
    out = String(e.stdout || '') + String(e.stderr || '')
  }
  try { p.kill() } catch (e) {}
  try { fs.unlinkSync(srvPath) } catch (e) {}
  return { code, out }
}

const tail = (s, n) => s.split(/\r?\n/).filter((l) => l.trim() !== '').slice(-n).join('\n  ')

// ① 版本串一样、codeHash 不同 → 必须红（这就是修之前那个假绿）
const A = await runAgainst(8963, {
  at: Date.now(), build: diskBuild, codeHash: FAKE_HASH, sessions: {}, totals: {},
})
console.log('=== ① 版本串一样、codeHash 不同（「改了代码没 bump」）===')
console.log('  ' + tail(A.out, 3))
check('**必须 exit 1**（修之前这种情况报 ✅ exit 0）', A.code === 1, 'exit=' + A.code)
check('文案要点明「版本串一样但源码不同」',
  A.out.indexOf('版本串一样但源码不同') >= 0, '')

// ② build 和 codeHash 都对上 → 必须绿
const B = await runAgainst(8962, {
  at: Date.now(), build: diskBuild, codeHash: diskHash, clientHash: diskClientHash, sessions: {}, totals: {},
})
console.log('')
console.log('=== ② build 和 codeHash 都对上 ===')
console.log('  ' + tail(B.out, 2))
check('**必须 exit 0**（治假绿不许把正常态搞红）', B.code === 0, 'exit=' + B.code)

// ③ 老宿主不报 codeHash → 退回版本串比对，但要说清楚只证明了版本串
const C = await runAgainst(8961, {
  at: Date.now(), build: diskBuild, sessions: {}, totals: {},
})
console.log('')
console.log('=== ③ 老宿主不报 codeHash ===')
console.log('  ' + tail(C.out, 2))
check('老宿主不报 codeHash 时明说「只证明了版本串」',
  C.out.indexOf('只证明了版本串') >= 0, '')

// ④ 只 client.js 不同（index.js 和 BUILD 都对）→ 必须红（第 135 轮）
// 工程十三审的实测：「只覆盖 index.js，不覆盖 client.js。
//   我把 client.js 加一行注释、不动 BUILD、不动 index.js：
//   改之前 exit=0；改之后 exit=0。『改了代码没 bump』这个最常见的状态，
//   **在客户端那一半仍然是假绿**。」
const E = await runAgainst(8960, {
  at: Date.now(), build: diskBuild, codeHash: diskHash,
  clientHash: 'E0843FE4' + '0'.repeat(56), sessions: {}, totals: {},
})
console.log('')
console.log('=== ④ 只 client.js 不同（index.js 和 BUILD 都对）===')
console.log('  ' + tail(E.out, 3))
check('**必须 exit 1**（修之前 exit 0）', E.code === 1, 'exit=' + E.code)
check('文案要点明「客户端代码不同」', E.out.indexOf('客户端代码不同') >= 0, '')

console.log('')
console.log(failed === 0
  ? 'host-live-check：版本串一样但代码不同，抓得住 ✅'
  : '有 ' + failed + ' 项失败 ❌')
process.exit(failed === 0 ? 0 : 1)
