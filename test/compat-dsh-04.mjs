// DSH 0.4 兼容适配离线核验（纯读 package.json 与 client.js，不起服务器/浏览器、不监听端口）
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const here = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(here, '..')
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
const SRC = fs.readFileSync(path.join(ROOT, 'client.js'), 'utf8')
const range = String((pkg.engines && pkg.engines.dsh) || '')

let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : ''))
}

// ── semver 加载：优先 createRequire 尝试常见路径；找不到则用内置 caret 预发布语义校验（不联网安装）──
let externalSemver = null
const semverBases = [
  import.meta.url,
  path.join(ROOT, 'package.json'),
  path.join(path.dirname(process.execPath), 'package.json'),
  process.cwd() + path.sep + 'package.json',
]
for (const base of semverBases) {
  try {
    const req = createRequire(base)
    externalSemver = req('semver')
    if (externalSemver && typeof externalSemver.satisfies === 'function') break
    externalSemver = null
  } catch (_) { externalSemver = null }
}

function parseVer(v) {
  const m = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?/.exec(String(v).trim())
  if (!m) return null
  return { M: Number(m[1]), m: Number(m[2]), p: Number(m[3]), pre: m[4] ? m[4].split('.') : [] }
}
function cmpPre(a, b) {
  if (a.length === 0 && b.length === 0) return 0
  if (a.length === 0) return 1
  if (b.length === 0) return -1
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    if (a[i] === undefined) return -1
    if (b[i] === undefined) return 1
    if (a[i] === b[i]) continue
    const na = /^\d+$/.test(a[i]); const nb = /^\d+$/.test(b[i])
    if (na && nb) return Number(a[i]) < Number(b[i]) ? -1 : 1
    if (na !== nb) return na ? -1 : 1
    return a[i] < b[i] ? -1 : 1
  }
  return 0
}
function cmpVer(a, b) {
  if (a.M !== b.M) return a.M - b.M
  if (a.m !== b.m) return a.m - b.m
  if (a.p !== b.p) return a.p - b.p
  return cmpPre(a.pre, b.pre)
}
// 轻量实现 semver 对 ^x.y.z[-pre] 的判断：上界取首个非零段进位（<next-0），且预发布版本须与同集合内某个带预发布比较元组相同
function satisfiesCaretRange(verStr, rangeStr) {
  const v = parseVer(verStr)
  if (!v) return false
  return String(rangeStr).split('||').some((part) => {
    const base = parseVer(part.trim().replace(/^\^/, ''))
    if (!base) return false
    let upper
    if (base.M > 0) upper = { M: base.M + 1, m: 0, p: 0, pre: ['0'] }
    else if (base.m > 0) upper = { M: 0, m: base.m + 1, p: 0, pre: ['0'] }
    else upper = { M: 0, m: 0, p: base.p + 1, pre: ['0'] }
    if (cmpVer(v, base) < 0 || cmpVer(v, upper) >= 0) return false
    if (v.pre.length > 0) {
      const sameTuple = v.M === base.M && v.m === base.m && v.p === base.p && base.pre.length > 0
      if (!sameTuple) return false
    }
    return true
  })
}
const satisfies = (r, v) => externalSemver ? externalSemver.satisfies(v, r) : satisfiesCaretRange(v, r)
const modeNote = externalSemver ? '外部 semver 校验' : '未找到本地外部 semver 包，用内置 ^ 预发布语义校验（未联网安装）'

check('engines.dsh 包含 0.4.0-alpha.1', range.includes('0.4.0-alpha.1'), range)
check('engines.dsh 仍兼容包含 0.3.0-rc.4', range.includes('0.3.0-rc.4'), range)
check('范围判定满足 0.4.0-alpha.1', satisfies(range, '0.4.0-alpha.1') === true, modeNote)
check('范围判定满足 0.3.0-rc.4 与 0.3.0-rc.9', satisfies(range, '0.3.0-rc.4') === true && satisfies(range, '0.3.0-rc.9') === true, modeNote)
check('范围判定满足 0.4.0-alpha.2 与正式 0.4.0', satisfies(range, '0.4.0-alpha.2') === true && satisfies(range, '0.4.0') === true, modeNote)
check('范围判定拒绝越界 0.5.0', satisfies(range, '0.5.0') === false, modeNote)

// ── client.js 的 inject 字面量数组解析 ──
const mInject = /\binject\s*:\s*\[([^\]]*)\]/.exec(SRC)
check('client.js 可解析出 inject 字面量数组', mInject !== null)
const injectList = mInject ? (mInject[1].match(/'[^']*'|"[^"]*"/g) || []).map((s) => s.slice(1, -1)) : []
check('inject 数组包含冒号键 uiSession:sessionStatus', injectList.includes('uiSession:sessionStatus'), JSON.stringify(injectList))
check('inject 数组不包含旧键 uiSession.sessionStatus', !injectList.includes('uiSession.sessionStatus'))
check('client.js 零残留带引号的旧注入字面量', !SRC.includes("'uiSession.sessionStatus'"))
check('inject 数组保留 uiSession 根键', injectList.includes('uiSession'))

// ── 属性访问仍走点号，不能误改成冒号 ──
// 注：client.js 实际通过 props.services.get('uiSession') / svc.uiSession 取得实例后写 ui.sessionStatus 点访问；
// 全文件 uiSession:sessionStatus 只应出现在 inject 字面量里这一处。
const colonCount = SRC.split('uiSession:sessionStatus').length - 1
check('sessionStatus 属性访问仍为点号（ui.sessionStatus）', /\bui\.sessionStatus\b/.test(SRC))
check('uiSession:sessionStatus 仅出现于 inject 字面量一处，未被误写进访问代码', colonCount === 1, '出现次数=' + colonCount)

console.log(failed === 0 ? 'compat-dsh-04 全部通过 ✅' : `compat-dsh-04 有 ${failed} 项失败 ❌`)
process.exit(failed === 0 ? 0 : 1)
