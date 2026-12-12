// 交付一致性检查：交付目录那几样"对外的东西"是否跟源码/测试同步
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// ⚠ 交付目录按**当前月份**算，不能写死（第 85 轮）。
// 原来这里是 'E:/工作DSH/数智化/2026-11' —— 写死了 11 月。
// 后果：12 月发版时它去检查 11 月的旧目录，那里的 zip 是 11 月的旧包，
// 于是报「回退包与当前一致（16 个文件）（过期：client.js、index.js、tools/ship.ps1，请重打包）」
// —— 打包顺序根本没问题是顺序问题，是它看错了目录。
// 这个坑每月都会踩一次，直到有人写成动态的。
const _d = new Date()
const YM = _d.getFullYear() + '-' + String(_d.getMonth() + 1).padStart(2, '0')
// ⚠ 允许用环境变量顶掉目录（第 140 轮）：不加这个口子，这条检查就没法被测试。
// 「不能被测试的断言，等于没写」—— 第 5 项永真了十几轮，正是因为没人能给它造一个坏包。
const DIR = process.env.PITWALL_DELIVERY || ('E:/工作DSH/数智化/' + YM)
// ⚠ ROOT 用 fileURLToPath 而不是 pathname（第 85 轮，工程八审点的那 5 处之一）：
// pathname 不做 URL 解码，路径里的 `~` 会变成 %7E、中文会变成 %E5%B7%A5…，fs 必然 ENOENT。
// 第 140 轮：允许 PITWALL_ROOT 顶掉 —— 否则第 5 项没法造反例（测试只能指向真仓库）。
// ⚠ 必须补尾部分隔符：下面 LAST / SNAP 都是 `ROOT + 'test/…'` 这种字符串拼接，
// 少了分隔符会拼成 `…\treetest/last-run.json` —— 测试里就撞过一次（假红）。
const ROOT = (process.env.PITWALL_ROOT || fileURLToPath(new URL('../', import.meta.url)))
  .replace(/[\\/]+$/, '') + path.sep
const LAST = ROOT + 'test/last-run.json'
const SNAP = ROOT + '../_shots/skin-biotech.html'

let failed = 0
const say = (ok, msg) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + msg)
}

if (!fs.existsSync(DIR)) {
  console.log('✗ 交付目录不存在：' + DIR)
  console.log('')
  console.log('有 1 项需修正 ❌')
  process.exit(3)
}

// 1. 文件数：README 里写的 = 实际（不含索引自身）
const files = fs.readdirSync(DIR).filter((f) => fs.statSync(path.join(DIR, f)).isFile())
// ⚠ 索引文件名里的月份也是写死的（第 95 轮，工程十审 #1）：
// 原来只排除「2026-11」的索引，12 月一旦放进「2026-12」索引，它会被当普通文件多数一个。
// 改成按前缀排除 —— 月份怎么变都认得。
const idxPrefix = '交付索引-会话看板（'
const actual = files.filter((f) => f.indexOf(idxPrefix) !== 0).length
// ⚠ README 不存在时跳过，不能崩（第 85 轮）。
// 新月份的交付目录刚建出来时只有 zip + sha256，没有 README ——
// 原来这里直接 readFileSync，ENOENT 一抛就 exit 1，整个 ship 卡死。
let readme = ''
const readmePath = path.join(DIR, 'README.md')
if (!fs.existsSync(readmePath)) {
  say(false, 'README 不存在（交付目录必须有 README.md）')
} else {
  readme = fs.readFileSync(readmePath, 'utf8')
const mFiles = /文件总表（(\d+) 个文件|本目录共 (\d+) 个文件/.exec(readme)
if (mFiles) {
  const claimed = Number(mFiles[1] || mFiles[2])
  // 交付目录里用户会自己往里加文件，所以只要求「声明不超过实际」；
  // 要求相等的话，每加一个文件就要改一次 README，这检查会变成噪音。
  say(claimed <= actual, 'README 文件数 ' + claimed + ' ≤ 实际 ' + actual)
} else {
  // 不写死数量也接受（推荐）：数量随目录增长，写死一定会过期。
  say(/文件总表/.test(readme), 'README 文件总表（未写死数量）')
}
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
if (!fs.existsSync(SNAP)) {
  say(false, '_shots 快照不存在：' + SNAP)
} else if (!fs.existsSync(deliveredHtml)) {
  say(false, '交付 HTML 不存在：' + deliveredHtml)
} else {
  const a = fs.readFileSync(SNAP, 'utf8')
  const b = fs.readFileSync(deliveredHtml, 'utf8')
  say(a === b, '交付 HTML 与 _shots 快照完全一致' + (a === b ? '' : '（重新拷贝一份）'))
}

// 4. 自检报告比自检脚本新（否则报告是旧的）
const rep = path.join(DIR, '功能自检报告.json')
const scr = path.join(DIR, '功能自检脚本.mjs')
if (!fs.existsSync(rep)) {
  say(false, '功能自检报告不存在')
} else if (!fs.existsSync(scr)) {
  say(false, '功能自检脚本不存在')
} else {
  const ok = fs.statSync(rep).mtimeMs >= fs.statSync(scr).mtimeMs
  say(ok, '自检报告不旧于自检脚本' + (ok ? '' : '（重跑 功能自检脚本.mjs 并重建报告）'))
}

// 5. 回退包覆盖的文件是否与当前一致 —— **必须读 zip 里的真实字节**。
//
// ⚠ 这一条在第 140 轮之前是**永真断言**（工程十二审实测）。
// 旧实现读 sidecar（`会话看板-源码备份-XXXX.sha256`），拿 sidecar 里的 hash
// 去跟**树上的文件**比；而 sidecar 正是打包时从树上算出来的 —— 必然一致。
// 全仓没有一行代码打开过 zip。他的实测：
//   「把包内 client.js 换成 BUILD = '2026-11-30.46' 的旧版，sidecar 不动 →
//     ✓ 包内有 client.js / 交付物功能自检：15 项全过 ✅ exit=0
//     回退包是坏掉时**唯一**能用的东西，而它可以整份是旧版、15 项全绿。」
// 现在改成三向比对：**zip 里的字节** ↔ sidecar ↔ 树上的文件。
// 任何一向断开都报红 —— 毒包（包里旧、sidecar 新）终于会被抓。
try {
  const zips = fs.readdirSync(DIR).filter((f) => f.indexOf('源码备份') >= 0 && /\.zip$/.test(f))
  if (zips.length === 0) {
    say(false, '交付目录里没有源码备份 zip（回退包必须存在）')
  } else {
    const zipPath = path.join(DIR, zips[0])
    const sidecar = path.join(DIR, zips[0].replace(/\.zip$/, '') + '.sha256')
    const crypto = await import('node:crypto')
    const { readAll } = await import('./zip-read.mjs')
    if (!fs.existsSync(sidecar)) {
      say(false, '回退包缺 .sha256 校验文件')
    } else {
      const lines = fs.readFileSync(sidecar, 'utf8').split(/\r?\n/).filter(Boolean)
      // 一次全解，避免 16 次读盘
      let inZip = null
      let zipErr = ''
      try { inZip = readAll(zipPath) } catch (e) { zipErr = String(e).slice(0, 80) }
      if (inZip === null) {
        say(false, '回退包读不出来（' + zipErr + '）—— 这个包不能用来回退')
      } else {
        const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex').toUpperCase()
        const staleZip = []   // 包里是旧的（毒包 E）
        const missing = []    // sidecar 声称有，包里没有
        const staleTree = []  // 树上跟 sidecar 不一致
        for (const line of lines) {
          const m = /^(\S+)\s+([0-9A-Fa-f]{64})$/.exec(line.trim())
          if (!m) { staleTree.push(line.trim()); continue }
          const rel = m[1]
          const want = m[2].toUpperCase()
          // ① zip 里的字节 vs sidecar
          const buf = inZip.get(rel.replace(/\\/g, '/'))
          if (buf === undefined) missing.push(rel)
          else if (sha(buf) !== want) staleZip.push(rel)
          // ② 树上的文件 vs sidecar
          const p = path.join(ROOT, rel)
          if (!fs.existsSync(p)) staleTree.push(rel)
          else if (sha(fs.readFileSync(p)) !== want) staleTree.push(rel)
        }
        const bad = staleZip.concat(missing, staleTree)
        say(bad.length === 0,
          '回退包与当前一致（' + lines.length + ' 个文件，已读包内字节）' +
          (bad.length === 0 ? '' : '（' +
            (staleZip.length ? '包内是旧版：' + staleZip.join('、') : '') +
            (missing.length ? (staleZip.length ? '；' : '') + '包内缺：' + missing.join('、') : '') +
            (staleTree.length ? ((staleZip.length || missing.length) ? '；' : '') + '树上不符：' + staleTree.join('、') : '') +
            '，请重打包）'))
      }
    }
  }
} catch (e) { say(false, '回退包检查出错：' + String(e).slice(0, 80)) }

console.log('')
console.log(failed === 0 ? '交付一致性检查通过 ✅' : `有 ${failed} 项需修正 ❌`)
process.exit(failed === 0 ? 0 : 1)
