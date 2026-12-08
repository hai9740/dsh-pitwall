// 两个「核对」工具不许各说各的（第 160 轮）
//
// 背景：交付 README 让人重启后跑 `after-restart-check.mjs`，发版脚本跑的是
// `host-live-check.mjs`。第 159 轮把判定统一进 `tools/live-verdict.mjs` 之后，
// 两份实现只剩**一个**判据来源，但「统一」这件事本身还没有断言守着 ——
// 谁下次在 after-restart-check 里加一句自己的 if/else，就又漂了。
//
// 所以这里不用夹具喂纯函数，而是**起假宿主、把两个工具都真跑一遍**，
// 比它们对同一台宿主给出的判定码是否一致。
//
// 另外钉死一个具体的历史矛盾：宿主代码完全一致、但 `sessions` 空 / 没有 `features`，
// 旧版 after-restart-check 会报「❌ 有 2 项没到位」exit 1 —— 也就是把
// 「宿主数据面没准备好」说成「源码没上屏」。现在它必须是 exit 3，
// 且**代码层判定仍然是 verified**。
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
import { execFileSync, spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const LIVE = path.join(ROOT, 'tools/host-live-check.mjs')
const AFTER = path.join(ROOT, 'tools/after-restart-check.mjs')

let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? ' — ' + detail : ''))
}

const diskHost = (/HOST_BUILD = '([^']+)'/.exec(fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8')) || [])[1] || null
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, f))).digest('hex').toUpperCase()
const diskIdxHash = sha('index.js')
const diskCliHash = sha('client.js')
const FAKE = 'E0843FE4' + '0'.repeat(56)

async function startHost(port, body) {
  const p = path.join(os.tmpdir(), 'fake-2t-' + port + '-' + Date.now() + '.mjs')
  fs.writeFileSync(p, [
    "import http from 'node:http'",
    'const body = ' + JSON.stringify(body),
    'const s = http.createServer((q, r) => { r.writeHead(200, { "content-type": "application/json" }); r.end(JSON.stringify(body)) })',
    's.listen(' + port + ", '127.0.0.1', () => console.log('ready'))",
    'setTimeout(() => process.exit(0), 60000)',
  ].join('\n'), 'utf8')
  const proc = spawn(process.execPath, [p], { stdio: ['ignore', 'pipe', 'ignore'] })
  await new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error('假宿主没起来')), 8000)
    proc.stdout.on('data', (d) => { if (String(d).indexOf('ready') >= 0) { clearTimeout(t); res() } })
    proc.on('error', rej)
  })
  return () => { try { proc.kill() } catch (e) {} try { fs.unlinkSync(p) } catch (e) {} }
}

function run(tool, port) {
  let code = 0
  let out = ''
  try {
    out = execFileSync(process.execPath, [tool, '--json'], {
      encoding: 'utf8',
      env: Object.assign({}, process.env, { PITWALL_PORT: String(port) }),
      timeout: 40000,
    })
  } catch (e) {
    code = e.status === undefined || e.status === null ? 1 : e.status
    out = String(e.stdout || '') + String(e.stderr || '')
  }
  // 输出里前面的诊断行可能不是 JSON，取最后一个 '{' 开头的块
  let json = null
  const at = out.indexOf('\n{')
  const raw = at >= 0 ? out.slice(at + 1) : (out.trim().startsWith('{') ? out.trim() : '')
  try { json = raw === '' ? null : JSON.parse(raw) } catch (e) { json = null }
  return { code, json, out }
}

const base = {
  at: Date.now(),
  build: diskHost,
  codeHash: diskIdxHash,
  clientHash: diskCliHash,
  features: { cancel: true },
  sessions: { a: { total: 1 } },
  totals: {},
}

/* ── 四种宿主状态：两个工具必须给出同一个判定码 ─────────────────── */
const cases = [
  { port: 9050, name: '代码三样全对', body: base, expect: 'verified', expectCodes: [0, 0] },
  // ⚠ 这条夹具一开始只改了 build、哈希照抄盘上的 —— 那是一个**现实中不可能的状态**
  // （真旧版宿主的 codeHash 必然也不同），两个工具都按「哈希优先于版本串」判成 verified，
  // 测试于是白白红了一次。旧版宿主 = 版本串旧 + 哈希也旧。
  { port: 9051, name: '版本串不同（宿主更早）', body: Object.assign({}, base, { build: '2026-01-01.00', codeHash: FAKE, clientHash: FAKE }), expect: 'needs-restart', expectCodes: [1, 1] },
  { port: 9052, name: '版本串一样、代码不一样（改了没 bump）', body: Object.assign({}, base, { codeHash: FAKE }), expect: 'changed-without-bump', expectCodes: [1, 1] },
  { port: 9053, name: '代码全对，但数据面空（sessions 空 + 无 features）', body: Object.assign({}, base, { sessions: {}, features: undefined }), expect: 'verified', expectCodes: [0, 3] },
  // 第 160 轮补：两个信号打架。哈希一致说明是同一份代码，版本串却对不上 ——
  // 现实中造不出来（bump 同时改两样），所以它一出现就是有人手动动过。
  // 原来这一支直接归进 verified，等于「两个信号打架时挑好听的说」。
  { port: 9056, name: '哈希一致但版本串不同（自相矛盾）', body: Object.assign({}, base, { build: '2026-01-01.00' }), expect: 'inconsistent', expectCodes: [1, 1] },
]

let idx = 0
for (const c of cases) {
  idx += 1
  const stop = await startHost(c.port, c.body)
  const a = run(LIVE, c.port)
  const b = run(AFTER, c.port)
  stop()
  console.log('')
  console.log('=== ' + idx + '. ' + c.name + ' ===')
  const ca = a.json && a.json.verdict ? a.json.verdict.code : '(无)'
  const cb = b.json && b.json.verdict ? b.json.verdict.code : '(无)'
  check('两个工具对同一台宿主给出**同一个判定码**（' + ca + ' vs ' + cb + '）',
    ca === cb && ca === c.expect, ca + ' / ' + cb)
  check('判定码是 ' + c.expect, ca === c.expect, ca)
  check('退出码符合约定（host-live-check 0/1，after-restart 0/1/3）',
    a.code === c.expectCodes[0] && b.code === c.expectCodes[1],
    'exit=' + a.code + ' / ' + b.code + '（应为 ' + c.expectCodes.join(' / ') + '）')
}

/* ── 数据面那一档要单列，不许再冒充「源码没上屏」 ──────────────── */
{
  const stop = await startHost(9054, Object.assign({}, base, { sessions: {}, features: undefined }))
  const b = run(AFTER, 9054)
  stop()
  console.log('')
  console.log('=== 5. 数据面异常时的结论措辞 ===')
  const plane = b.json && b.json.dataPlane ? b.json.dataPlane : null
  check('数据面问题被单列出来（不在代码层判定里）', plane !== null && plane.ok === false && plane.issues.length === 2,
    plane === null ? '没输出 dataPlane' : plane.issues.length + ' 条')
  check('代码层判定仍然是 verified（不许被数据面连坐）',
    b.json && b.json.verdict && b.json.verdict.code === 'verified', b.json && b.json.verdict ? b.json.verdict.code : '(无)')
  check('文案说的是「源码已上屏」而不是「没到位」',
    /源码已上屏/.test(b.out) && !/项没到位/.test(b.out), (b.out.match(/⚠[^\n]*/) || [''])[0])
}

/* ── 自相矛盾那一档的措辞：要给「有人手动改过」的线索 ────────────── */
{
  const stop = await startHost(9056, Object.assign({}, base, { build: '2026-01-01.00' }))
  const b = run(AFTER, 9056)
  stop()
  console.log('')
  console.log('=== 5b. 自相矛盾时的措辞 ===')
  const v = b.json && b.json.verdict ? b.json.verdict : null
  check('判定码是 inconsistent，且不拦发版（发版那一刻本来就会这样）',
    v !== null && v.code === 'inconsistent' && v.blocksShip === false && b.code === 1,
    v === null ? '没输出 verdict' : v.code + ' / blocksShip=' + v.blocksShip + ' / exit=' + b.code)
  check('detail 里同时给出两边版本串与「哈希相同」这个反常点',
    v !== null && /2026-01-01\.00/.test(v.detail) && /哈希/.test(v.detail) && /造不出/.test(v.detail),
    v === null ? '' : v.detail.slice(0, 60))
}

/* ── 探不到宿主：两边都不许说成「不一致」 ───────────────────────── */
{
  // 9055 上不启任何服务 —— 连不上
  const a = run(LIVE, 9055)
  const b = run(AFTER, 9055)
  console.log('')
  console.log('=== 6. 探不到宿主 ===')
  const ca = a.json && a.json.verdict ? a.json.verdict.code : '(无)'
  const cb = b.json && b.json.verdict ? b.json.verdict.code : '(无)'
  check('两边都判 unreachable（不是「不一致」）', ca === 'unreachable' && cb === 'unreachable', ca + ' / ' + cb)
  check('两边退出码都是 2（没测，不是不一致）', a.code === 2 && b.code === 2, 'exit=' + a.code + ' / ' + b.code)
}

console.log('')
if (failed > 0) {
  console.log('有 ' + failed + ' 项失败 ❌')
  process.exit(1)
}
console.log('两个核对工具对同一台宿主的结论一致 ✅')
process.exit(0)
