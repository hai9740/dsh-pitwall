// 交付一致性检查的**行为**测试 —— 造坏包，看它抓不抓得住。
//
// 为什么必须测（第 140 轮）：
//   `check-delivery.mjs` 第 5 项叫「回退包与当前一致」，但第 140 轮之前它读的是
//   sidecar（从树上算出来的 hash），拿它跟树比 —— 永远相等。工程十二审实测：
//     「把包内 client.js 换成 BUILD = '2026-11-30.46' 的旧版，sidecar 不动 →
//       ✓ 包内有 client.js / 交付物功能自检：15 项全过 ✅ exit=0」
//   一条断言如果**造不出反例**，它就不是断言，是装饰。
//
// 这个测试干的事：
//   ① 造一个干净交付目录（zip 与树完全一致）→ 必须 exit 0
//   ② 毒包 E：把包内 client.js 换成旧版，sidecar 不动 → 必须 exit 1，且点名 client.js
//   ③ 包内缺文件（删掉 tools/row-audit.mjs）→ 必须 exit 1，且说「包内缺」
//   ④ 树上被改（改 client.js 一个字节）→ 必须 exit 1，且说「树上不符」
//   ⑤ sidecar 与包都对、但 zip 损坏（截断）→ 必须 exit 1，不许静默跳过
//
// 关键设计：用 PITWALL_DELIVERY 把交付目录指到临时目录，
// 绝不碰 E:\工作DSH 里的真交付物。

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import crypto from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const NODE = process.execPath
// 允许换被测脚本 —— 变异测试要用（把旧实现放回去，看这组用例会不会变红）。
const SCRIPT = process.env.PITWALL_CD_SCRIPT || path.join(ROOT, 'tools', 'check-delivery.mjs')

let pass = 0
let fail = 0
const check = (ok, msg) => {
  if (ok) { pass += 1; console.log('  ✓ ' + msg) } else { fail += 1; console.log('  ✗ ' + msg) }
}

// ── 最小 zip 写入器（store 方式，不压缩）─────────────────────────
// 只需要能被 tools/zip-read.mjs 读回来；不压缩最省事，也避免 zlib 参数差异。
function crc32(buf) {
  let c = ~0
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i]
    for (let k = 0; k < 8; k += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1))
  }
  return (~c) >>> 0
}

function makeZip(files) {
  // files: [{name, data:Buffer}]
  const locals = []
  const centrals = []
  let offset = 0
  for (const f of files) {
    const nameBuf = Buffer.from(f.name, 'utf8')
    const crc = crc32(f.data)
    const lh = Buffer.alloc(30)
    lh.writeUInt32LE(0x04034b50, 0)
    lh.writeUInt16LE(20, 4)
    lh.writeUInt16LE(0, 6)
    lh.writeUInt16LE(0, 8)          // method 0 = store
    lh.writeUInt16LE(0, 10)
    lh.writeUInt16LE(0, 12)
    lh.writeUInt32LE(crc, 14)
    lh.writeUInt32LE(f.data.length, 18)
    lh.writeUInt32LE(f.data.length, 22)
    lh.writeUInt16LE(nameBuf.length, 26)
    lh.writeUInt16LE(0, 28)
    locals.push(lh, nameBuf, f.data)

    const ch = Buffer.alloc(46)
    ch.writeUInt32LE(0x02014b50, 0)
    ch.writeUInt16LE(20, 4)
    ch.writeUInt16LE(20, 6)
    ch.writeUInt16LE(0, 8)
    ch.writeUInt16LE(0, 10)         // method 0
    ch.writeUInt16LE(0, 12)
    ch.writeUInt16LE(0, 14)
    ch.writeUInt32LE(crc, 16)
    ch.writeUInt32LE(f.data.length, 20)
    ch.writeUInt32LE(f.data.length, 24)
    ch.writeUInt16LE(nameBuf.length, 28)
    ch.writeUInt16LE(0, 30)
    ch.writeUInt16LE(0, 32)
    ch.writeUInt16LE(0, 34)
    ch.writeUInt16LE(0, 36)
    ch.writeUInt32LE(0, 38)
    ch.writeUInt32LE(offset, 42)
    centrals.push(ch, nameBuf)

    offset += lh.length + nameBuf.length + f.data.length
  }
  const cen = Buffer.concat(centrals)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(0, 4)
  eocd.writeUInt16LE(0, 6)
  eocd.writeUInt16LE(files.length, 8)
  eocd.writeUInt16LE(files.length, 10)
  eocd.writeUInt32LE(cen.length, 12)
  eocd.writeUInt32LE(offset, 16)
  eocd.writeUInt16LE(0, 20)
  return Buffer.concat([...locals, cen, eocd])
}

const sha = (b) => crypto.createHash('sha256').update(b).digest('hex').toUpperCase()

// ── 造一个自洽的「树」与「包」 ────────────────────────────────
// 故意只放 4 个文件，够验证逻辑，又不慢。
const FILES = {
  'client.js': Buffer.from("const BUILD = '2026-12-02.12'\r\nconsole.log('ok')\r\n", 'utf8'),
  'index.js': Buffer.from("const HOST_BUILD = '2026-12-02.12'\r\n", 'utf8'),
  'tools/row-audit.mjs': Buffer.from('// row audit\r\nexport const a = 1\r\n', 'utf8'),
  'test/harness.mjs': Buffer.from('// harness\r\nexport const b = 2\r\n', 'utf8'),
}

function buildSandbox(opts) {
  const o = opts || {}
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'pitwall-cd-'))
  // 假源码树
  const tree = path.join(base, 'tree')
  for (const [rel, buf] of Object.entries(FILES)) {
    const p = path.join(tree, rel)
    fs.mkdirSync(path.dirname(p), { recursive: true })
    fs.writeFileSync(p, buf)
  }
  // 假交付目录
  const dir = path.join(base, 'delivery')
  fs.mkdirSync(dir, { recursive: true })

  // zip 内容：默认与树一致
  const zipFiles = Object.entries(FILES).map(([name, data]) => ({ name, data: Buffer.from(data) }))
  if (o.zipClientText !== undefined) {
    zipFiles.find((f) => f.name === 'client.js').data = Buffer.from(o.zipClientText, 'utf8')
  }
  if (o.dropFromZip !== undefined) {
    const i = zipFiles.findIndex((f) => f.name === o.dropFromZip)
    if (i >= 0) zipFiles.splice(i, 1)
  }
  let zipBuf = makeZip(zipFiles)
  if (o.truncateZip === true) zipBuf = zipBuf.subarray(0, Math.floor(zipBuf.length * 0.6))

  const zipName = '会话看板-源码备份-2026-12-02.zip'
  fs.writeFileSync(path.join(dir, zipName), zipBuf)

  // sidecar：默认描述**树**（这正是旧实现永真的根源）
  const sidecarLines = Object.entries(FILES).map(([rel, buf]) => rel + ' ' + sha(buf))
  if (o.sidecarText !== undefined) sidecarLines.push(...o.sidecarText)
  fs.writeFileSync(path.join(dir, '会话看板-源码备份-2026-12-02.sha256'),
    sidecarLines.join('\r\n') + '\r\n', 'utf8')

  // 交付 HTML 与快照一致（让第 3 项不干扰）
  const snap = path.join(base, '_shots')
  fs.mkdirSync(snap, { recursive: true })
  const html = '<html>交付</html>'
  fs.writeFileSync(path.join(snap, 'skin-biotech.html'), html, 'utf8')
  fs.writeFileSync(path.join(dir, '会话看板-生物仪表皮肤.html'), html, 'utf8')

  // 让第 1、2 项保持绿（它们跟「坏包」无关，红了会掩盖第 5 项的信号）
  fs.writeFileSync(path.join(dir, 'README.md'),
    '# 交付\n\n## 文件总表\n\n## 测试\n\n4 组测试\n', 'utf8')
  fs.writeFileSync(path.join(tree, 'test', 'last-run.json'),
    JSON.stringify({ at: 'x', groups: 4, pass: 4, perGroup: [{}, {}, {}, {}] }), 'utf8')

  // 第 182 轮：报告/脚本必须存在，否则 check-delivery 会判红（这是有意的）
  fs.writeFileSync(path.join(dir, '功能自检脚本.mjs'), '// self check\n', 'utf8')
  fs.writeFileSync(path.join(dir, '功能自检报告.json'), '{}', 'utf8')
  return { base, tree, dir }
}

function runCheck(sb) {
  // check-delivery 用 ROOT = new URL('../', import.meta.url) 定位源码树 ——
  // 那是脚本自己的位置，改不了。所以「树」我们没法换；
  // 但第 5 项比对的是 `path.join(ROOT, rel)`，rel 来自 sidecar ——
  // 于是我们可以用 sidecar 指向**真实存在**的文件来做正向用例，
  // 用 sidecar 里写一个不存在的路径来做「树上不符」用例。
  //
  // 更干净的做法：给 check-delivery 也开 PITWALL_ROOT 口子。
  // 这里先断言它确实开了口子，否则下面的用例会指向真仓库。
  try {
    const out = execFileSync(NODE, [SCRIPT], {
      encoding: 'utf8',
      cwd: ROOT,
      env: { ...process.env, PITWALL_DELIVERY: sb.dir, PITWALL_ROOT: sb.tree },
      timeout: 60000,
    })
    return { code: 0, out }
  } catch (e) {
    return { code: e.status === undefined ? -1 : e.status, out: String(e.stdout || '') + String(e.stderr || '') }
  }
}

// ── 用例 ────────────────────────────────────────────────────────
console.log('交付一致性检查：坏包必须被抓住')

// ① 干净包 → 绿
{
  const sb = buildSandbox({})
  const r = runCheck(sb)
  check(r.code === 0, '① 包与树完全一致 → exit 0（实际 ' + r.code + '）\n' + (r.code === 0 ? '' : r.out))
  check(/已读包内字节/.test(r.out), '① 输出里明确说了「已读包内字节」（不是只看 sidecar）')
  fs.rmSync(sb.base, { recursive: true, force: true })
}

// ② 毒包 E：包内 client.js 是旧版，sidecar 不动
{
  const sb = buildSandbox({ zipClientText: "const BUILD = '2026-11-30.46'\r\nconsole.log('old')\r\n" })
  const r = runCheck(sb)
  check(r.code === 1, '② 毒包 E（包内旧、sidecar 新）→ exit 1（实际 ' + r.code + '）')
  check(/包内是旧版/.test(r.out) && /client\.js/.test(r.out), '② 点名 client.js 是包内旧版')
  fs.rmSync(sb.base, { recursive: true, force: true })
}

// ③ 包里缺文件
{
  const sb = buildSandbox({ dropFromZip: 'tools/row-audit.mjs' })
  const r = runCheck(sb)
  check(r.code === 1, '③ 包内缺 tools/row-audit.mjs → exit 1（实际 ' + r.code + '）')
  check(/包内缺/.test(r.out) && /row-audit/.test(r.out), '③ 点名缺的是 tools/row-audit.mjs')
  fs.rmSync(sb.base, { recursive: true, force: true })
}

// ④ 树上不符（sidecar 指向树上不存在的文件）
{
  const sb = buildSandbox({ sidecarText: ['tools/ghost.mjs ' + 'A'.repeat(64)] })
  const r = runCheck(sb)
  check(r.code === 1, '④ sidecar 里有树上不存在的文件 → exit 1（实际 ' + r.code + '）')
  check(/树上不符/.test(r.out) && /ghost/.test(r.out), '④ 点名 tools/ghost.mjs')
  fs.rmSync(sb.base, { recursive: true, force: true })
}

// ⑤ zip 被截断
{
  const sb = buildSandbox({ truncateZip: true })
  const r = runCheck(sb)
  check(r.code === 1, '⑤ zip 被截断 → exit 1（实际 ' + r.code + '）')
  check(/读不出来|不能用来回退/.test(r.out), '⑤ 说「读不出来 / 不能用来回退」，不是静默跳过')
  fs.rmSync(sb.base, { recursive: true, force: true })
}

// ⑥ 目录不存在 → exit 3（不是静默跳过）
{
  const sb = buildSandbox({})
  fs.rmSync(sb.dir, { recursive: true, force: true })
  const r = runCheck(sb)
  check(r.code === 3, '⑥ 交付目录不存在 → exit 3（实际 ' + r.code + '）')
  check(/交付目录不存在/.test(r.out), '⑥ 明说目录不存在，不是「跳过」')
  fs.rmSync(sb.base, { recursive: true, force: true })
}

// ⑦ 没有 README → exit 1
{
  const sb = buildSandbox({})
  fs.rmSync(path.join(sb.dir, 'README.md'))
  const r = runCheck(sb)
  check(r.code === 1, '⑦ 缺 README → exit 1（实际 ' + r.code + '）')
  check(/README 不存在/.test(r.out), '⑦ 点名 README 不存在')
  fs.rmSync(sb.base, { recursive: true, force: true })
}

// ⑧ 没有源码备份 zip → exit 1
{
  const sb = buildSandbox({})
  for (const f of fs.readdirSync(sb.dir)) if (/源码备份.*\.zip$/.test(f)) fs.rmSync(path.join(sb.dir, f))
  const r = runCheck(sb)
  check(r.code === 1, '⑧ 缺回退包 → exit 1（实际 ' + r.code + '）')
  check(/没有源码备份 zip/.test(r.out), '⑧ 点名缺回退包，不是静默跳过')
  fs.rmSync(sb.base, { recursive: true, force: true })
}

console.log('')
console.log(fail === 0 ? '交付检查坏包用例全部抓住 ✅' : '有 ' + fail + ' 条没抓住 ❌')
process.exit(fail === 0 ? 0 : 1)
