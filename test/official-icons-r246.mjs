// R246 — 7 枚供应商图标改用官方原始素材（纯离线源码/字节校验，不占端口）
// 先生原话：「商汤小浣熊和蚂蚁数科 的图标是错误的你用的emoji？你没听清楚我要求吗？必须用官方的。」
// 官方来源：
//   raccoon = magpie packages/page-model-pricing/page/channel-logos.js CHANNEL_LOGOS.raccoon.src
//             (source https://xiaohuanxiong.com/, plate dark, 96x96 PNG)
//   dtmaas  = 蚂蚁数科官网 https://maas.antdigital.com/favicon.svg 实际指向的 mdn.alipayobjects.com SVG
//   glm/hy4 = magpie packages/free-tokens/page/brand/zhipu-color.svg / hunyuan-color.svg
//   kimi/claude/gpt = magpie packages/chat/chat/icons/models/{kimi,claude,openai}.svg
//                     官方路径原样，仅将 currentColor 固定为可读色（否则 img 里默认黑色）
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const SRC = fs.readFileSync(path.join(here, '..', 'client.js'), 'utf8')
let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : ''))
}
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex')

// 从 PROVIDER_IMG 单行对象里拆出所有 data URI（不执行源码）
const line = SRC.split(/\r?\n/).find((l) => l.startsWith('const PROVIDER_IMG = {'))
const inner = line ? line.slice(line.indexOf('{') + 1, line.lastIndexOf('}')) : ''
const map = new Map()
for (const m of inner.matchAll(/([a-zA-Z0-9_]+):\s*'([^']+)'/g)) map.set(m[1], m[2])
const decode = (key) => {
  const uri = map.get(key) || ''
  const i = uri.indexOf(',')
  return { uri, mime: uri.slice(0, i), buf: Buffer.from(uri.slice(i + 1), 'base64') }
}

const OFFICIAL = {
  raccoon: { sourceHash: '05c3f9a63ba6864d11e259e0b7bea456ea7a4a306f47ca7032e4c890ce0840be', mime: 'data:image/png;base64', title: null },
  dtmaas: { sourceHash: '9b3efb867cdf5df7d215000660155f568fc099153857a0ee91bdae4f0c310bfc', mime: 'data:image/svg+xml;base64', title: '<title>AntGroup</title>', color: null },
  glm: { sourceHash: '8174e65ff71647d5c705c920c953a82bd723d9e3e42887bdd4ffc9dfe51207a0', mime: 'data:image/svg+xml;base64', title: '<title>Zhipu</title>', color: null },
  hy4: { sourceHash: '510e7bb438506b5aadfaf8b9551d1606efd5b4171161a64a64204c72a453658a', mime: 'data:image/svg+xml;base64', title: '<title>Hunyuan</title>', color: null },
  kimi: { sourceHash: 'ed08131b46acf70e6e2144eceb775e74098b58ea65fa21eaee04be7b05cfe63b', mime: 'data:image/svg+xml;base64', title: '<title>Kimi</title>', color: '#8A8F98' },
  claude: { sourceHash: '365a70a7eb3956d9b9a96086058ebe04e1dbd8e291a756ad964e8a283fbd6d38', mime: 'data:image/svg+xml;base64', title: '<title>Claude</title>', color: '#D97757' },
  gpt: { sourceHash: 'a595df6b423920c67a7f8f73c063e4bfb72d415948097b6cac063a2366bb5186', mime: 'data:image/svg+xml;base64', title: '<title>OpenAI</title>', color: '#10A37F' },
}

check('1 PROVIDER_IMG 仍为 16 枚、7 枚官方 key 齐全、data URI 两两不同', map.size === 16 && Object.keys(OFFICIAL).every((k) => map.has(k)) && new Set([...map.values()]).size === map.size, 'count=' + map.size)
check('2 原有 9 枚老图标仍在（未被这次替换误删）', ['opencode', 'deepseek', 'opendesign', 'bailian', 'trae', 'qwen', 'magpie', 'workbuddy', 'qoder'].every((k) => map.has(k)))

for (const [key, exp] of Object.entries(OFFICIAL)) {
  const d = decode(key)
  check(`${key} 使用官方 MIME（${exp.mime.includes('png') ? 'PNG' : 'SVG'}）`, d.mime === exp.mime, d.mime)
  if (exp.mime.includes('png')) {
    const got = sha256(d.buf)
    check(`${key} 字节与 magpie 官方 PNG 完全一致（SHA-256）`, got === exp.sourceHash, got)
    check(`${key} 是真实 96×96 PNG（PNG magic + IHDR 宽高）`, d.buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) && d.buf.readUInt32BE(16) === 96 && d.buf.readUInt32BE(20) === 96, d.buf.readUInt32BE(16) + 'x' + d.buf.readUInt32BE(20))
    check(`${key} 不再是 R245 自绘 SVG（无 #E58B45 / 无 <svg）`, !d.buf.toString('utf8').includes('#E58B45') && !d.buf.toString('utf8').includes('<svg'), 'bytes=' + d.buf.length)
  } else {
    const text = d.buf.toString('utf8')
    check(`${key} 含官方 <title> 与 viewBox`, !!exp.title && text.includes(exp.title) && /viewBox="0 0 24 24"/.test(text), exp.title)
    if (exp.color) {
      check(`${key} 官方路径原样：固定色替换回 currentColor 后与 magpie 源文件哈希一致`, sha256(Buffer.from(text.replaceAll(exp.color, 'currentColor'), 'utf8')) === exp.sourceHash, 'color=' + exp.color)
      check(`${key} 不再含 currentColor（img 内不会默认黑）且无 R245 自绘特征`, !text.includes('currentColor') && !text.includes('#E07A5F') && !text.includes('#10B981') && !text.includes('#A78BFA'))
    } else {
      check(`${key} 字节与官方源文件完全一致（SHA-256）`, sha256(d.buf) === exp.sourceHash, sha256(d.buf))
    }
  }
}

const dt = decode('dtmaas').buf.toString('utf8')
const glm = decode('glm').buf.toString('utf8')
const hy = decode('hy4').buf.toString('utf8')
check('官方品牌色在：蚂蚁数科 #1677FF、智谱 #3859FF、混元 #0055E9', dt.includes('#1677FF') && glm.includes('#3859FF') && hy.includes('#0055E9'))
check('R245 自绘蚂蚁（#38BDF8 / 自绘圆）已清除', !dt.includes('#38BDF8') && !dt.includes('M10.4 5.2 8.6 2.6'))
check('R245 自绘 GLM（#2F54EB 圆角方块）已清除', !glm.includes('#2F54EB') && !glm.includes('M16.4 8.2'))
check('R245 自绘 Hy4（#1677FF 自绘圆）已清除', !hy.includes('M7.4 9.2c2.2-1.8'))
check('R245 自绘 Kimi/Claude/GPT 的旧色（#A78BFA/#E07A5F/#10B981）已清除', !decode('kimi').buf.toString('utf8').includes('#A78BFA') && !decode('claude').buf.toString('utf8').includes('#E07A5F') && !decode('gpt').buf.toString('utf8').includes('#10B981'))

console.log('')
console.log(failed === 0 ? 'R246 官方图标校验全部通过 ✅' : '有 ' + failed + ' 项不对')
process.exit(failed === 0 ? 0 : 1)
