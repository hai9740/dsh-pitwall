// R246 — 7 枚供应商图标改用官方原始素材（纯离线源码/字节校验，不占端口）
// 先生原话：「商汤小浣熊和蚂蚁数科 的图标是错误的你用的emoji？你没听清楚我要求吗？必须用官方的。」
// 官方来源：
//   raccoon = magpie packages/page-model-pricing/page/channel-logos.js CHANNEL_LOGOS.raccoon.src
//             (source https://xiaohuanxiong.com/, plate dark, 96x96 PNG)
//   dtmaas  = 蚂蚁数科官网 https://maas.antdigital.com/favicon.svg 实际指向的 mdn.alipayobjects.com SVG
//   glm/hy4 = magpie packages/free-tokens/page/brand/zhipu-color.svg / hunyuan-color.svg
//   kimi/claude/gpt = magpie packages/chat/chat/icons/models/{kimi,claude,openai}.svg
//                     官方路径原样，仅将 currentColor 固定为可读色（否则 img 里默认黑色）
// R279 追加：qwenwork = 千问办公官方图标（qwenwork.cn favicon 现成件
//   dsh-model-sigil-src/icons-raster/qwenwork.png，180x180 PNG，13,406 B，原样内联）
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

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

check('1 PROVIDER_IMG 为 17 枚（R246 的 16 + R279 qwenwork）、7 枚官方 key 齐全、data URI 两两不同', map.size === 17 && Object.keys(OFFICIAL).every((k) => map.has(k)) && new Set([...map.values()]).size === map.size, 'count=' + map.size)
check('2 原有 9 枚老图标仍在（未被这次替换误删）', ['opencode', 'deepseek', 'opendesign', 'bailian', 'trae', 'qwen', 'magpie', 'workbuddy', 'qoder'].every((k) => map.has(k)))

// R279 千问办公（qwenwork）：首选官方 PNG 原样内联，180x180、13,406 B
const QWENWORK_SHA256 = '0287e8361985920e2cb0ac7d941c0f11e622b33bbbfe12a3d44aa56f08cf06de'
{
  const d = decode('qwenwork')
  check('3 qwenwork 图标在 PROVIDER_IMG 中且是 PNG data URI', map.has('qwenwork') && d.mime === 'data:image/png;base64', d.mime)
  const pngOk = d.buf.length >= 24
  check('4 qwenwork 是 180×180、13,406 B 的官方 PNG，字节与源文件一致（SHA-256）',
    pngOk && d.buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
      && d.buf.readUInt32BE(16) === 180 && d.buf.readUInt32BE(20) === 180
      && d.buf.length === 13406 && sha256(d.buf) === QWENWORK_SHA256,
    pngOk ? d.buf.length + ' B, ' + d.buf.readUInt32BE(16) + 'x' + d.buf.readUInt32BE(20) + ', ' + sha256(d.buf) : 'missing / ' + d.buf.length + ' B')
  check('5 qwenwork 与旧 qwen（通义千问）是两枚不同图标，qwen 老标未被替换',
    map.has('qwen') && map.has('qwenwork') && map.get('qwen') !== map.get('qwenwork') && decode('qwen').mime === 'data:image/svg+xml;base64')
}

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

// R279：从源码里抽出映射表与 providerOf / ProviderIcon，在内存里跑（不占端口、不碰网络）
// 只执行这些纯函数定义，不执行 client.js 其余部分。
const grab = (start) => {
  const i = SRC.indexOf(start)
  if (i < 0) return ''
  let depth = 0
  let j = i
  for (; j < SRC.length; j += 1) {
    if (SRC[j] === '{') depth += 1
    else if (SRC[j] === '}') {
      depth -= 1
      if (depth === 0) { j += 1; break }
    }
  }
  return SRC.slice(i, j)
}
const PARTS = [
  grab('const PROVIDER_IMG = {'),
  grab('const PROVIDER_BY_PREFIX = {'),
  grab('const PROVIDER_BY_ID = {'),
  grab('const PROVIDER_MONO = {'),
  grab('const PROVIDER_NAME = {'),
  grab('function providerOf(state) {'),
  grab('function ProviderIcon(props) {'),
]
check('6 providerOf / ProviderIcon 及 5 张映射表都能从 client.js 抽出（源码结构未变）', PARTS.every((p) => p.length > 0) && PARTS.filter((p) => p.length > 0).length === 7, 'parts=' + PARTS.map((p) => p.length).join(','))
const sandbox = { h: (type, props) => ({ type, props }), PREFIX: 'dsh-pitwall' }
vm.createContext(sandbox)
const api = vm.runInContext('(function(){' + PARTS.join('\n') + '\nreturn { providerOf, ProviderIcon, PROVIDER_BY_PREFIX, PROVIDER_BY_ID, PROVIDER_NAME } })()', sandbox)
const qwImg = map.get('qwenwork')
const qwResolve = (provider, model) => api.providerOf({ model: { provider, model } })
const isQw = (p) => !!p && p.key === 'qwenwork' && p.name === '千问办公' && p.img === qwImg && p.mono === ''

check('7 映射表补齐：PROVIDER_BY_PREFIX/PROVIDER_BY_ID 的 qwenwork → qwenwork，PROVIDER_NAME 为 千问办公',
  api.PROVIDER_BY_PREFIX.qwenwork === 'qwenwork' && api.PROVIDER_BY_ID.qwenwork === 'qwenwork' && api.PROVIDER_NAME.qwenwork === '千问办公')
const qwModels = ['qwenwork/deepseek-flash', 'qwenwork/kimi-k3.2-flash', 'qwenwork/flash']
check('8 provider=magpie 时 qwenwork/* 按 model 前缀命中千问办公（不被 Magpie 图标抢走）',
  qwModels.every((m) => isQw(qwResolve('magpie', m))), qwModels.map((m) => { const p = qwResolve('magpie', m); return m + ' → ' + (p ? p.key : 'null') }).join(' | '))
check('9 provider 直接为 qwenwork 且 model 无斜杠时按 ID 命中千问办公',
  isQw(qwResolve('qwenwork', 'deepseek-flash')) && isQw(qwResolve('qwenwork', 'qwen3-max')) && isQw(qwResolve('qwenwork', '')),
  ['deepseek-flash', 'qwen3-max', ''].map((m) => { const p = qwResolve('qwenwork', m); return (p ? p.key : 'null') }).join(' | '))
check('10 大小写不敏感：QWENWORK/deepseek-flash 与 provider=QwenWork 都命中千问办公',
  isQw(qwResolve('magpie', 'QWENWORK/deepseek-flash')) && isQw(qwResolve('QwenWork', 'deepseek-flash')))
const qwenOld = qwResolve('magpie', 'qwen/qwen3-max')
check('11 qwen/* 仍走旧 qwen 图标（未被 qwenwork 抢走）',
  !!qwenOld && qwenOld.key === 'qwen' && qwenOld.name === 'Qwen' && qwenOld.img === map.get('qwen') && qwenOld.img !== qwImg,
  qwenOld ? qwenOld.key + '/' + qwenOld.name : 'null')
const qwenTp = qwResolve('qwen-token-plan-cn', 'qwen-token-plan-cn/qwen3-max')
const qwenTpId = qwResolve('qwen-token-plan-cn', 'qwen3-max')
check('12 qwen-token-plan-cn（前缀与纯 provider ID 两种）仍走旧 qwen 图标',
  !!qwenTp && qwenTp.key === 'qwen' && qwenTp.img === map.get('qwen') && qwenTp.img !== qwImg
    && !!qwenTpId && qwenTpId.key === 'qwen' && qwenTpId.img === map.get('qwen') && qwenTpId.img !== qwImg,
  JSON.stringify([qwenTp && qwenTp.key, qwenTpId && qwenTpId.key]))
check('13 不加宽泛前缀：qwenwork-cn/x、qwenworkx/x 在 provider=magpie 时仍走 magpie，不被误命中',
  qwResolve('magpie', 'qwenwork-cn/deepseek-flash').key === 'magpie' && qwResolve('magpie', 'qwenworkx/deepseek-flash').key === 'magpie',
  JSON.stringify([qwResolve('magpie', 'qwenwork-cn/deepseek-flash').key, qwResolve('magpie', 'qwenworkx/deepseek-flash').key]))

const el = api.ProviderIcon({ provider: qwResolve('magpie', 'qwenwork/deepseek-flash') })
check('14 ProviderIcon 对 qwenwork 渲染出 img（不是灰底 ?）：src 以 data:image/png;base64 开头、title=千问办公',
  !!el && el.type === 'img' && el.props.src === qwImg && String(el.props.src).startsWith('data:image/png;base64,')
    && el.props.title === '千问办公' && el.props.alt === '' && el.props.draggable === false
    && el.props['data-inv'] === undefined && el.props['data-bright'] === undefined,
  el ? el.type + ' title=' + el.props.title + ' src=' + String(el.props.src).slice(0, 22) : 'null')
const elRail = api.ProviderIcon({ provider: qwResolve('qwenwork', 'deepseek-flash'), rail: true })
check('15 窄轨 ProviderIcon 沿用同一张图：className 带 -pico-rail（16px 由既有 CSS 决定）',
  !!elRail && elRail.type === 'img' && elRail.props.className === 'dsh-pitwall-pico dsh-pitwall-pico-rail' && elRail.props.src === qwImg && elRail.props.title === '千问办公',
  elRail ? elRail.props.className : 'null')
const elQwen = api.ProviderIcon({ provider: qwenOld })
check('16 旧 qwen 的 ProviderIcon 仍渲染旧标（img 且 src 不是 qwenwork）',
  !!elQwen && elQwen.type === 'img' && elQwen.props.src === map.get('qwen') && elQwen.props.title === 'Qwen' && elQwen.props.src !== qwImg)

console.log('')
console.log(failed === 0 ? 'R246 官方图标校验全部通过 ✅' : '有 ' + failed + ' 项不对')
process.exit(failed === 0 ? 0 : 1)
