// TOC 标记半损必须报错，不许静默追加（第 125 轮）
//
// 工程十二审的实测：
//   「残留一个，不是幂等问题，是『坏一次就永远坏』：标记半损（只剩 BEGIN 或只剩 END）时
//    不进删除分支，会永久留下 2 个 BEGIN / 2 个「## 目录」/ +881 字节，
//    之后每次跑都稳定在这个错尺寸上。
//    我实测 doc-health 对它报 ✓ 目录 17 条 = 正文 17 节 · 文档健康检查通过 ✅ exit 0
//    —— 因为它只数第一个 BEGIN..END 之间、且把「## 目录」排除掉，所以看不出来。
//    修一行就够：BEGIN/END 不配对就报错 exit 1。」
//
// 「坏一次就永远坏」比「每次坏一点」更坏：
// 前者的尺寸**稳定**，所以任何「连跑两次结果一致」的幂等检查都会放它过。
// 这个测试守的就是那三种状态：
//   ① 只剩 BEGIN  ② 只剩 END  ③ END 在 BEGIN 之前
//
// ⚠ 它在临时副本上跑，不碰真文档。
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const SRC = fileURLToPath(new URL('../', import.meta.url))
const DOC = SRC + 'docs/SKIN-BIOTECH.md'

let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? ' — ' + detail : ''))
}

// 在临时目录里造一个「半损文档 + build-toc」的最小环境
function runOnBrokenDoc(mutate) {
  const tmp = path.join(os.tmpdir(), 'toc-halfbroken-' + Date.now() + '-' + Math.floor(Math.random() * 1000))
  fs.mkdirSync(path.join(tmp, 'docs'), { recursive: true })
  fs.mkdirSync(path.join(tmp, 'tools'), { recursive: true })
  const doc = fs.readFileSync(DOC, 'utf8')
  fs.writeFileSync(path.join(tmp, 'docs/SKIN-BIOTECH.md'), mutate(doc), 'utf8')
  fs.copyFileSync(path.join(SRC, 'tools/build-toc.mjs'), path.join(tmp, 'tools/build-toc.mjs'))
  let code = 0
  let out = ''
  try {
    out = execFileSync(process.execPath, [path.join(tmp, 'tools/build-toc.mjs')], { encoding: 'utf8', stdio: 'pipe' })
  } catch (e) {
    code = e.status === undefined || e.status === null ? 1 : e.status
    out = String(e.stdout || '') + String(e.stderr || '')
  }
  const sizeAfter = fs.statSync(path.join(tmp, 'docs/SKIN-BIOTECH.md')).size
  fs.rmSync(tmp, { recursive: true, force: true })
  return { code, out, sizeAfter }
}

const orig = fs.readFileSync(DOC, 'utf8')
const origSize = Buffer.byteLength(orig, 'utf8')

// ① 只剩 BEGIN
const A = runOnBrokenDoc((s) => s.replace('<!-- TOC:END -->', ''))
console.log('=== ① 只剩 BEGIN ===')
console.log('  exit=' + A.code + '  size=' + A.sizeAfter)
check('**只剩 BEGIN 时拒绝继续（exit 1）**', A.code === 1, 'exit=' + A.code)
check('文件没被改写（拒绝时不许动它）', A.sizeAfter < origSize, '修前 ' + origSize + ' → 修后 ' + A.sizeAfter)

// ② 只剩 END
const B = runOnBrokenDoc((s) => s.replace('<!-- TOC:BEGIN -->', ''))
console.log('')
console.log('=== ② 只剩 END ===')
console.log('  exit=' + B.code + '  size=' + B.sizeAfter)
check('**只剩 END 时拒绝继续（exit 1）**', B.code === 1, 'exit=' + B.code)

// ③ END 在 BEGIN 之前
const C = runOnBrokenDoc((s) => {
  const a = s.indexOf('<!-- TOC:BEGIN -->')
  const b = s.indexOf('<!-- TOC:END -->')
  if (a < 0 || b < 0) return s
  // 交换两个标记
  return s.slice(0, a) + '<!-- TOC:END -->' + s.slice(a + '<!-- TOC:BEGIN -->'.length, b) +
    '<!-- TOC:BEGIN -->' + s.slice(b + '<!-- TOC:END -->'.length)
})
console.log('')
console.log('=== ③ END 在 BEGIN 之前 ===')
console.log('  exit=' + C.code + '  size=' + C.sizeAfter)
check('**END 在 BEGIN 之前也拒绝（exit 1）**', C.code === 1, 'exit=' + C.code)

// ④ 成对重复（2 BEGIN + 2 END）也必须拒绝（第 134 轮，工程十三审实测）
// 他的原话：「成对重复（2 个 BEGIN + 2 个 END，配对着，不是半损）全放行。
//   build-toc exit=0 → BEGIN=2 END=2「## 目录」=2 size=179801
//   doc-health exit=0 文档健康检查通过 ✅
//   build-toc 再跑 exit=0 → 还是 179801（尺寸稳定）
//   判据只查了配对，没查**只许有一对**。」
// 「坏得稳定」比「坏得波动」更难发现 —— 幂等检查看不出来。
const D0 = runOnBrokenDoc((s) => {
  const endTag = '<!-- TOC:END -->'
  const i = s.indexOf(endTag)
  if (i < 0) return s
  return s.slice(0, i + endTag.length) + '\n\n<!-- TOC:BEGIN -->\n## 目录\n\n- 重复\n\n<!-- TOC:END -->' + s.slice(i + endTag.length)
})
console.log('')
console.log('=== ④ 成对重复（2 BEGIN + 2 END）===')
console.log('  exit=' + D0.code + '  size=' + D0.sizeAfter)
check('**成对重复也拒绝（exit 1）**（尺寸稳定，幂等检查看不出来）', D0.code === 1, 'exit=' + D0.code)

// ⑤ 正常态仍幂等（这条防「治半损把正常态搞坏」）
const D1 = runOnBrokenDoc((s) => s)
const D2 = runOnBrokenDoc((s) => s)
console.log('')
console.log('=== ⑤ 正常态仍幂等 ===')
check('**正常文档两次跑出同样大小**（治半损没搞坏幂等）',
  D1.code === 0 && D2.code === 0 && D1.sizeAfter === D2.sizeAfter,
  D1.code + '/' + D2.code + '  size ' + D1.sizeAfter + ' vs ' + D2.sizeAfter)

console.log('')
console.log(failed === 0
  ? 'TOC 标记半损：三种坏法都拒绝，正常态仍幂等 ✅'
  : '有 ' + failed + ' 项失败 ❌')
process.exit(failed === 0 ? 0 : 1)
