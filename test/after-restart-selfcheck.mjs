// 「源码改好了」不等于「屏幕上变了」（第 136 轮）
//
// 背景：从第 108 轮到现在，源码从 .50 走到 .71，宿主一直停在 .64。
// 也就是说那 27 轮的修正在先生屏幕上**一条都没生效**。
//
// 这个测试守的不是「宿主是最新的」（那要靠人重启），
// 而是**「检测这件事本身是可靠的」** —— 它用假宿主把四种状态都造一遍：
//   ① 全对            → exit 0
//   ② 版本串不同       → exit 1
//   ③ 版本串同、index 不同 → exit 1
//   ④ 版本串同、index 同、client 不同 → exit 1
//   ⑤ 宿主不报 clientHash（老版本）→ 不判红，但文案说「没验」
//
// 为什么这条重要：`after-restart-check.mjs` 是「重启后唯一能回答『上屏了没』的工具」。
// 如果它自己会假绿，那重启之后我们还是不知道。
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
import { execFileSync, spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const TOOL = path.join(ROOT, 'tools/after-restart-check.mjs')

let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? ' — ' + detail : ''))
}

const diskHost = (/HOST_BUILD = '([^']+)'/.exec(fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8')) || [])[1]
const diskIdxHash = crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, 'index.js'))).digest('hex').toUpperCase()
const diskCliHash = crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, 'client.js'))).digest('hex').toUpperCase()
const FAKE = 'E0843FE4' + '0'.repeat(56)

// 假宿主必须跑在独立进程里（工具是 execFileSync 同步调起的，同进程的 server 没法响应）
async function runAgainst(port, body) {
  const srv = path.join(os.tmpdir(), 'fake-arc-' + port + '-' + Date.now() + '.mjs')
  fs.writeFileSync(srv, [
    "import http from 'node:http'",
    'const body = ' + JSON.stringify(body),
    'const s = http.createServer((q, r) => { r.writeHead(200, { "content-type": "application/json" }); r.end(JSON.stringify(body)) })',
    's.listen(' + port + ", '127.0.0.1', () => console.log('ready'))",
    'setTimeout(() => process.exit(0), 60000)',
  ].join('\n'), 'utf8')
  const p = spawn(process.execPath, [srv], { stdio: ['ignore', 'pipe', 'ignore'] })
  await new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error('假宿主没起来')), 8000)
    p.stdout.on('data', (d) => { if (String(d).indexOf('ready') >= 0) { clearTimeout(t); res() } })
    p.on('error', rej)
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
  try { fs.unlinkSync(srv) } catch (e) {}
  return { code, out }
}

const base = { at: Date.now(), build: diskHost, codeHash: diskIdxHash, clientHash: diskCliHash, features: { cancel: true }, sessions: { a: {} }, totals: {} }

// ① 全对
const A = await runAgainst(8900, base)
console.log('=== ① 版本串 + index + client 三样全对 ===')
check('**exit 0**', A.code === 0, 'exit=' + A.code)
check('文案说「全部到位」', A.out.indexOf('全部到位') >= 0, '')

// ② 版本串不同
const B = await runAgainst(8901, Object.assign({}, base, { build: '2026-01-01.00' }))
console.log('')
console.log('=== ② 版本串不同 ===')
check('**exit 1**', B.code === 1, 'exit=' + B.code)
check('点出「HOST_BUILD 和盘上一致」这条没过', B.out.indexOf('宿主的 HOST_BUILD 和盘上一致') >= 0, '')

// ③ 版本串同、index 不同（「改了代码没 bump」在宿主那一半）
const C = await runAgainst(8902, Object.assign({}, base, { codeHash: FAKE }))
console.log('')
console.log('=== ③ 版本串同、index.js 不同 ===')
check('**exit 1**（只比版本串会漏）', C.code === 1, 'exit=' + C.code)
check('点出「index.js 源码哈希一致」这条没过', C.out.indexOf('index.js 源码哈希一致') >= 0, '')

// ④ 版本串同、index 同、client 不同
const D = await runAgainst(8903, Object.assign({}, base, { clientHash: FAKE }))
console.log('')
console.log('=== ④ 版本串同、index 同、client.js 不同 ===')
check('**exit 1**（客户端那一半）', D.code === 1, 'exit=' + D.code)
check('点出「client.js 源码哈希一致」这条没过', D.out.indexOf('client.js 源码哈希一致') >= 0, '')

// ⑤ 老宿主不报 clientHash → 不判红，但说「没验」
const E = await runAgainst(8904, (() => { const o = Object.assign({}, base); delete o.clientHash; return o })())
console.log('')
console.log('=== ⑤ 老宿主不报 clientHash ===')
check('不判红（老宿主不该被当成错误）', E.code === 0, 'exit=' + E.code)
check('明说「宿主不报 clientHash」', E.out.indexOf('宿主不报 clientHash') >= 0, '')

console.log('')
console.log(failed === 0
  ? '重启后验收工具：五种状态都判对 ✅'
  : '有 ' + failed + ' 项失败 ❌')
process.exit(failed === 0 ? 0 : 1)
