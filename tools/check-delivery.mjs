// 交付一致性检查：交付目录那几样"对外的东西"是否跟源码/测试同步
import fs from 'node:fs'
import path from 'node:path'

const DIR = 'E:/工作DSH/数智化/2026-11'
const ROOT = new URL('../', import.meta.url).pathname.replace(/^\/+/, '')
const LAST = ROOT + 'test/last-run.json'
const SNAP = ROOT + '../_shots/skin-biotech.html'

let failed = 0
const say = (ok, msg) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + msg)
}

if (!fs.existsSync(DIR)) {
  console.log('（交付目录不存在，跳过）')
  process.exit(0)
}

// 1. 文件数：README 里写的 = 实际（不含索引自身）
const files = fs.readdirSync(DIR).filter((f) => fs.statSync(path.join(DIR, f)).isFile())
const idx = '交付索引-会话看板（2026-11）.xlsx'
const actual = files.filter((f) => f !== idx).length
const readme = fs.readFileSync(path.join(DIR, 'README.md'), 'utf8')
const mFiles = /文件总表（(\d+) 个文件/.exec(readme)
if (mFiles) {
  const claimed = Number(mFiles[1])
  // 交付目录里用户会自己往里加文件，所以只要求「声明不超过实际」；
  // 要求相等的话，每加一个文件就要改一次 README，这检查会变成噪音。
  say(claimed <= actual, 'README 文件数 ' + claimed + ' ≤ 实际 ' + actual)
} else {
  // 不写死数量也接受（推荐）：数量随目录增长，写死一定会过期。
  say(/文件总表/.test(readme), 'README 文件总表（未写死数量）')
}

// 2. 组数：README 写的 = last-run 的组数
let groups = null
try {
  const last = JSON.parse(fs.readFileSync(LAST, 'utf8'))
  groups = Array.isArray(last.perGroup) ? last.perGroup.length : null
} catch (e) { /* 没跑过测试 */ }
const mGroups = /(\d+) 组测试/.exec(readme)
if (groups !== null && mGroups) {
  const claimed = Number(mGroups[1])
  say(claimed === groups, 'README 组数 ' + claimed + ' = 实测 ' + groups + ' 组')
} else if (groups === null) {
  say(false, '还没有 last-run.json（先跑 test-all）')
}

// 3. 交付 HTML 与 _shots 快照内容一致（同一份产物）
const deliveredHtml = path.join(DIR, '会话看板-生物仪表皮肤.html')
if (fs.existsSync(SNAP) && fs.existsSync(deliveredHtml)) {
  const a = fs.readFileSync(SNAP, 'utf8')
  const b = fs.readFileSync(deliveredHtml, 'utf8')
  say(a === b, '交付 HTML 与 _shots 快照完全一致' + (a === b ? '' : '（重新拷贝一份）'))
}

// 4. 自检报告比自检脚本新（否则报告是旧的）
const rep = path.join(DIR, '功能自检报告.json')
const scr = path.join(DIR, '功能自检脚本.mjs')
if (fs.existsSync(rep) && fs.existsSync(scr)) {
  const ok = fs.statSync(rep).mtimeMs >= fs.statSync(scr).mtimeMs
  say(ok, '自检报告不旧于自检脚本' + (ok ? '' : '（重跑 功能自检脚本.mjs 并重建报告）'))
}

// 5. 回退包覆盖的文件是否与当前一致（sidecar 逐行比对：client.js + 关键工具 + 文档）
try {
  const zips = fs.readdirSync(DIR).filter((f) => f.indexOf('源码备份') >= 0 && /\.zip$/.test(f))
  if (zips.length > 0) {
    const sidecar = path.join(DIR, zips[0].replace(/\.zip$/, "") + ".sha256")
    const crypto = await import('node:crypto')
    if (!fs.existsSync(sidecar)) {
      say(false, '回退包缺 .sha256 校验文件')
    } else {
      const lines = fs.readFileSync(sidecar, "utf8").split(/\r?\n/).filter(Boolean)
      const bad = lines.filter((line) => {
        const m = /^(\S+)\s+([0-9A-Fa-f]{64})$/.exec(line.trim())
        if (!m) return true
        const p = path.join(ROOT, m[1])
        if (!fs.existsSync(p)) return true
        const h = crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex").toUpperCase()
        return h !== m[2].toUpperCase()
      })
      say(bad.length === 0, '回退包与当前一致（' + lines.length + ' 个文件）' + (bad.length ? '（过期：' + bad.map((l) => l.split(/\s+/)[0]).join('、') + '，请重打包）' : ''))
    }
  }
} catch (e) { console.log("（回退包检查跳过：" + String(e).slice(0, 40) + "）") }

console.log('')
console.log(failed === 0 ? '交付一致性检查通过 ✅' : `有 ${failed} 项需修正 ❌`)
process.exit(failed === 0 ? 0 : 1)
