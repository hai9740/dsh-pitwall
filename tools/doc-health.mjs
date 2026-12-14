// 文档健康自查：章节编号是否连续、断言计数是否可复现、目录是否最新
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

// ⚠ fileURLToPath，不是 pathname（第 86 轮，工程八审）：
// pathname 不做 URL 解码 —— 中文变成 %E5%B7%A5…、~ 变成 %7E，fs 必然 ENOENT。
// 交付包正好解到 E:\工作DSH\数智化\（中文路径），一撞就崩。
const SRC = fileURLToPath(new URL('../', import.meta.url))
const DOC = SRC + 'docs/SKIN-BIOTECH.md'
const TEST = SRC + 'test/'

// ⚠ 先重生测试清单和目录，再自查（第 121 轮）。
// 为什么：doc-health 是 test-all 的 FAST 第一组，而「谁写谁负责」那两行在 test-all 的**最后**。
// 于是「新增一个测试组」这个动作必然先让 doc-health 红一次：
//   清单还是 N 行，而 counts 已经是 N+1 组 → 「测试清单 32 行 / 33 组」。
// 第 119 / 120 轮我连续踩了两次，每次都要手动跑 gen-test-table + build-toc 再发版。
// 治本不是「调 test-all 的顺序」（那依赖谁先跑），而是「doc-health 自己先保证被查对象是最新的」。
try {
  const { execFileSync } = await import('node:child_process')
  execFileSync(process.execPath, [SRC + 'tools/gen-test-table.mjs'], { stdio: 'ignore' })
  execFileSync(process.execPath, [SRC + 'tools/build-toc.mjs'], { stdio: 'ignore' })
  // 第 157 轮：端口唯一性交给 test/port-map.mjs（唯一实现），这里只要拿到这个函数，
  // 所以放进同一个 try —— 上面两条重生失败也不至于让端口检查变成「未定义」。
  const portOut = execFileSync(process.execPath, [TEST + 'port-map.mjs'], { encoding: 'utf8' })
  globalThis.__portMap = { ok: true, out: portOut }
} catch (e) {
  // 重生失败不在这里崩：下面那几条断言会把「清单过期」如实报出来。
  console.log('（重生测试清单/目录失败，将按现状检查：' + String(e).slice(0, 80) + '）')
  globalThis.__portMap = { ok: false, out: String((e && e.stdout) || '') + String((e && e.stderr) || ''), err: e }
}

const CN = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 零: 0 }

// 中文数字 → 整数，覆盖 一 ~ 九百九十九，以及「一百〇一」这种带 〇 的写法
function cn2num(s) {
  if (!s) return null
  if (s.indexOf('百') >= 0) {
    const [b, a] = s.split('百')
    const h = CN[b] || 1
    if (!a) return h * 100
    if (a.indexOf('十') >= 0) {
      const [t, o] = a.split('十')
      return h * 100 + (CN[t] || 1) * 10 + (o ? CN[o] || 0 : 0)
    }
    // 一百〇一 / 一百二 这类
    const chars = a.split('').filter((c) => c !== '〇' && c !== '零')
    if (chars.length === 0) return h * 100
    // 逐位：剩下一位直接是个位，两位则十位+个位
    if (a.indexOf('〇') >= 0 || a.indexOf('零') >= 0) {
      let v = 0
      for (const c of a) v = v * 10 + (c === '〇' || c === '零' ? 0 : CN[c] || 0)
      return h * 100 + v
    }
    return h * 100 + chars.reduce((acc, c) => acc * 10 + (CN[c] || 0), 0)
  }
  if (s.indexOf('十') >= 0) {
    const [t, o] = s.split('十')
    return (CN[t] || 1) * 10 + (o ? CN[o] || 0 : 0)
  }
  return CN[s] !== undefined ? CN[s] : null
}

let failed = 0
const say = (ok, msg) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + msg)
}

const src = fs.readFileSync(DOC, 'utf8')
const lines = src.split(/\r?\n/)

// 1. 章节编号连续
const nums = []
for (const line of lines) {
  const m = /^##\s+([一二三四五六七八九十百〇零]+)、/.exec(line)  // 补「零」：cn2num 早就认它，只是正则字符集漏了
  if (m) nums.push({ raw: m[1], n: cn2num(m[1]) })
}
const bad = nums.filter((x) => x.n === null)
say(bad.length === 0, '章节编号都能解析（' + nums.length + ' 节）' + (bad.length ? '，解析失败：' + bad.map((x) => x.raw).join(',') : ''))
// 不匹配正则的标题会被「静默跳过」——201~209 那 9 节就是这么消失的（文档里写过但没被数到）。
const unparsed = lines.filter((l) => /^##\s+[一二三四五六七八九十百〇零0-9]+、/.test(l)).filter((l) => !/^##\s+[一二三四五六七八九十百〇零]+、/.test(l))
say(unparsed.length === 0, '没有静默跳过的章节标题' + (unparsed.length ? '：' + unparsed.slice(0, 3).map((x) => x.trim().slice(0, 24)).join(' / ') : ''))

const seen = new Set()
const dups = []
for (const x of nums) {
  if (seen.has(x.n)) dups.push(x.raw)
  seen.add(x.n)
}
say(dups.length === 0, '没有重号' + (dups.length ? '：' + dups.join(',') : ''))

const max = Math.max(...nums.map((x) => x.n))
const gaps = []
for (let i = 1; i <= max; i += 1) if (!seen.has(i)) gaps.push(i)
say(gaps.length === 0, '编号 1…' + max + ' 连续' + (gaps.length ? '，缺：' + gaps.join(',') : ''))

// 2. 目录条目数 = 正文章节数
const tocBegin = lines.findIndex((l) => l.trim() === '<!-- TOC:BEGIN -->')
const tocEnd = lines.findIndex((l) => l.trim() === '<!-- TOC:END -->')
let tocCount = 0
if (tocBegin >= 0 && tocEnd > tocBegin) {
  for (let i = tocBegin; i < tocEnd; i += 1) if (/^- /.test(lines[i])) tocCount += 1
}
const headingCount = lines.map((l) => /^##\s+(.+)$/.exec(l)).filter(Boolean).map((m) => m[1].trim()).filter((t) => t !== '目录').length
say(tocCount === headingCount, '目录 ' + tocCount + ' 条 = 正文 ' + headingCount + ' 节' + (tocCount === headingCount ? '' : '（请重跑 build-toc.mjs）'))

// 3. 断言计数可复现（只报告，不判定——不同文件断言方式不同）
// ⚠ 组名单只能从 tools/test-all.mjs 的 FAST + SLOW 解析，不能数 test/ 目录。
// 数目录会把任何临时探针（并行审查时随手丢进来的 probe-*.mjs / bench-*.mjs）算成一组，
// 于是「22 行 / 24 组」这种假红反复出现，而 test-all 根本没跑那些文件。
const taSrc = fs.readFileSync(SRC + 'tools/test-all.mjs', 'utf8')
const listOf = (name) => {
  const m = taSrc.match(new RegExp('const ' + name + ' = \\[([^\\]]*)\\]'))
  if (!m) return []
  return (m[1].match(/'([^']+)'/g) || []).map((s) => s.replace(/'/g, '').trim()).filter(Boolean)
}
const declared = listOf('FAST').concat(listOf('SLOW'))
const counts = declared.map((name) => {
  const f = name + '.mjs'
  let c = ''
  try { c = fs.readFileSync(TEST + f, 'utf8') } catch (e) { c = '' }
  return {
    file: name,
    check: (c.match(/\bcheck\(/g) || []).length,
    actCase: (c.match(/\bactCase\(/g) || []).length,
    pseudo: (c.match(/\bpseudoCase\(/g) || []).length,
    // 第 99 轮：加一个显式标记 @browser-group。
    // 原来只认 playwright-core / from './harness.mjs'，
    // 而 visibility-compact.mjs 是包装脚本（spawn 另一个浏览器测试），两个都不含 ——
    // 于是它进了慢组却被算成「非浏览器」，doc-health 报「实测浏览器组 19 个」。
    //
    // ⚠ 第 141 轮：标记必须**独占一行注释**才算数。
    // 原来写的是 c.indexOf('@browser-group') >= 0（纯字面量包含），
    // 于是 test/port-discovery.mjs 在注释里解释「本组不需要这个标记」时顺口写了一遍，
    // 就被算成浏览器组 → 报「慢组 33 个…实测浏览器组 34 个」。
    // 一个只起标记作用的词，在散文里被提到不该生效 —— 这是判断口径太宽，不是文件写错。
    pw: c.indexOf('playwright-core') >= 0 || c.indexOf("from './harness.mjs'") >= 0 || /^\s*\/\/\s*@browser-group(?:\s|$)/m.test(c),
  }
})
// 手写的数字一定会过时（这次就发现正文写着 293 条，实际已经 294）。
// 正文只讲结论，具体数交给文末自动生成的测试清单。
try {
  const src = fs.readFileSync(DOC, 'utf8')
  const all = src.split(/\r?\n/)
  const autoAt = all.findIndex((l) => l.indexOf('测试清单（自动生成）') >= 0)
  const offenders = []
  all.forEach((l, k) => {
  // ⚠ 自动区只到「下一个 ## 标题」为止。
  // 一开始写成「从 autoAt 到文件末尾都跳过」，而这张表在文档第 15 行，
  // 结果整篇都不检查——检查形同虚设（投毒试出来的）。
  // 自动生成区有现成的边界标记（gen-test-table 用 TESTTABLE:BEGIN/END 替换），
  // 别猜「下一个 ## 标题」——第一版就是这么猜错的，结果整篇都没检查。
  const markStart = all.findIndex((l) => l.indexOf('TESTTABLE:BEGIN') >= 0)
  const markEnd = all.findIndex((l) => l.indexOf('TESTTABLE:END') >= 0)
  const inAuto = (k) => markStart >= 0 && markEnd > markStart && k >= markStart && k <= markEnd
  if (inAuto(k)) return
    // 反引号里的算「引用」不算「声明」：正文举例说「原来写着 `293 条断言`」是合理的，
    // 那不是当前事实的陈述。去掉反引号内容再判。
    const bare = l.replace(/`[^`]*`/g, "")
    if (/\d+\s*条断言/.test(bare) || /\d+\s*组\s*\/\s*\d+\s*条/.test(bare)) offenders.push(k + 1)
  })
  say(offenders.length === 0, '正文没有手写的断言数' + (offenders.length ? '（第 ' + offenders.join('、') + ' 行；以文末自动生成区为准）' : ''))
} catch (e) { say(false, '手写数字检查失败：' + e.message) }

console.log('')
console.log('断言计数（可复现口径：check / actCase / pseudoCase / 需浏览器）')
for (const c of counts) {
  console.log('  ' + c.file.padEnd(16) + ' check=' + String(c.check).padEnd(3) + ' actCase=' + String(c.actCase).padEnd(3) + ' pseudoCase=' + String(c.pseudo).padEnd(3) + ' 浏览器=' + (c.pw ? '是' : '否'))
}
const browserGroups = counts.filter((c) => c.pw).length

// 自动生成的测试清单：不许有「管什么 = —」的行（新增组没补说明就会露出来）
const ttB = lines.findIndex((l) => l.indexOf('TESTTABLE:BEGIN') >= 0)
const ttE = lines.findIndex((l) => l.indexOf('TESTTABLE:END') >= 0)
if (ttB >= 0 && ttE > ttB) {
  const rows = lines.slice(ttB, ttE).filter((l) => l.indexOf('| `') === 0)
  const noPurpose = rows.filter((l) => l.trimEnd().endsWith('| — |'))
  // ⚠ 判据从「行数 === 组数」改成「行数 ≤ 组数」（第 121 轮，治本）。
  // 原来的等式是个鸡生蛋：
  //   清单表由 gen-test-table 从 test/last-run.json 生成，
  //   而 doc-health 是 test-all 的 FAST 第一组 —— 那时 last-run.json 还是**上一轮**的。
  //   于是「新增一个测试组」这个动作必然先让 doc-health 红一次（119/120/121 连踩三次）。
  // 我要守的其实是两件事，都不是那个等式：
  //   ① 表里每一行都得有「管什么」（noPurpose === 0）
  //   ② 表里不能有**幽灵行**（行数比声明的组多 = 删了测试但表没重生）
  // 「行数比组数少」是正常中间态：新组刚加、test-all 还没跑完，表自然少一行。
  say(noPurpose.length === 0 && rows.length <= counts.length,
    '测试清单 ' + rows.length + ' 行 / ' + counts.length + ' 组，缺说明 ' + noPurpose.length + ' 行' +
    (noPurpose.length ? '（新增组请在 gen-test-table 的 PURPOSE 里补一行）' : '') +
    (rows.length > counts.length ? '（表里有幽灵行：删了测试但表没重生）' : '') +
    (rows.length < counts.length ? '（有 ' + (counts.length - rows.length) + ' 组刚加、表还没重生 —— 正常中间态）' : ''))
} else {
  say(true, '测试清单尚未生成（跳过）')
}
console.log('')
// 期望值不再写死：从 test-all 的 SLOW 数组推出来（加了新组就不用改这里）
  let slowNames = []
  try {
    const ta = fs.readFileSync(SRC + 'tools/test-all.mjs', 'utf8')
    const m = /const SLOW = \[([^\]]+)\]/.exec(ta)
    if (m) slowNames = m[1].split(',').map((x) => x.trim().replace(/['"]/g, '')).filter(Boolean)
  } catch (e) { /* 读不到就跳过 */ }
  if (slowNames.length > 0) {
    const mismatched = slowNames.filter((n) => {
      const hit = counts.find((c) => c.file === n)
      return hit && !hit.pw
    })
    // 第194轮：skin-texture 从慢组挪到快组顺序跑（慢组并发时资源争抢会误判纹理）。
    // 快组可以有浏览器组，但必须显式登记——否则「忘了标 @browser-group」的组会被漏掉。
    const fastBrowser = counts.filter((c) => c.pw && slowNames.indexOf(c.file) < 0).map((c) => c.file)
    const allowedFast = ['skin-texture-r189']
    const unexpectedFast = fastBrowser.filter((n) => allowedFast.indexOf(n) < 0)
    say(mismatched.length === 0 && unexpectedFast.length === 0,
      '慢组 ' + slowNames.length + ' 个都用浏览器；快组顺序跑的浏览器组 ' + (fastBrowser.join(', ') || '无') +
      (mismatched.length ? '（不该进慢组：' + mismatched.join(',') + '）' : '') +
      (unexpectedFast.length ? '（快组浏览器组未登记：' + unexpectedFast.join(',') + '）' : ''))
  }

// 4. 文档里写的「N 条断言」要与上次 test-all 实测一致（没有记录就跳过）
// ⚠ 正则方向：文档的写法是「337 条断言」，不是「断言 337 条」。
//   原正则写成 /断言\s*(\d+)\s*条/ 实测 0 命中 —— 那条 else if 于是永远不进，
//   连 say() 都不调，是静默死代码（测试审查员量出来的）。
try {
  const last = JSON.parse(fs.readFileSync(TEST + 'last-run.json', 'utf8'))
  // 只有上一轮全绿时才比：某组失败会让总数少一条 ✓，比出来是假差
  const allGreen = Array.isArray(last.perGroup) && last.perGroup.every(function (g) { return g.ok === true })
  // 用剥过反引号的正文比：反引号里的算「引用」不算「声明」
  //（正文举例说「原来写着 `293 条断言`」是合理的，不能算过期）。
  const bare2 = src.replace(/`[^`]*`/g, '`REF`')
  const claimedList = bare2.match(/\d+\s*条断言/g)
  if (!allGreen) {
    say(true, '断言数核对跳过（上一轮有失败组，总数不可比）')
  } else if (!claimedList || claimedList.length === 0) {
    // 没写数字也算通过：文末自动生成区才是权威，正文本来就不该手写
    say(true, '正文没有手写断言数（以文末自动生成区为准）')
  } else {
    const claimed = Number(claimedList[claimedList.length - 1].replace(/[^0-9]/g, ''))
    say(claimed === last.pass, '文档断言数 ' + claimed + ' = 实测 ' + last.pass + ' 条' + (claimed === last.pass ? '' : '（文档过期，请改数字）'))
  }
} catch (e) { say(true, '断言数核对跳过（还没有 last-run.json）') }

// 5. 交付快照要含近期特征（比 mtime 可靠：跑测试会重写 client.js，mtime 会乱跳）
try {
  const snap = SRC + '../_shots/skin-biotech.html'
  if (fs.existsSync(snap)) {
    const html = fs.readFileSync(snap, 'utf8')
    const marks = ['dsh-pitwall-keys-panel', 'data-skin="cyber"', 'dsh-pitwall-railstat', 'bio-settle']
    const missing = marks.filter((m) => html.indexOf(m) < 0)
    say(missing.length === 0, '交付快照含近期特征' + (missing.length ? '（缺：' + missing.join('、') + '，请跑 node tools/skin-biotech.mjs）' : ''))
  }
} catch (e) { /* 快照不存在就跳过 */ }

// 6. 测试端口不许撞车（第 141 轮；第 152 轮修漏检）
// ⚠ 为什么这条必须有：慢组是**并发 2** 跑的（test-all.mjs 的 LIMIT = 2），
//   而第 140/141 轮我加了三组，端口随手写 —— 一查发现三对撞车：
//     chevron-ink 8985 ↔ key-nav 8985
//     panel-opacity 8983 ↔ skin-cycle 8983
//     collapsed-fail 8979 ↔ search-prefix 8979
//   撞车的表现极具误导性：两组同时在跑时其中一组 EADDRINUSE，
//   输出是「0 断言 + Node 未捕获异常」，而**单跑一定全绿** ——
//   test-all.mjs 自己在 L99-100 记着这个坑（「这里曾写成 3，导致端口冲突」），
//   但从来没有任何一条断言在查端口唯一性。加一组就要靠人记得别撞，等于没管。
//
// ⚠ 第 152 轮：这条检查原来看的是 `const PORT = (\d+)` **一种写法**。
//   provider-icon 用的是 `await shoot(8960, ...)` 内联端口（一个文件里六个），
//   于是它和 focus-offset/dock-toggle/archive-trash 各撞一对，检查却报「✅ 不撞车」。
//   真机表现：全套跑 provider-icon 必红（30s 后 Node 崩），单跑三次全绿 —— 假红。
//   那时改成扫**所有**有端口语义的调用点，一个文件多个端口也各算一个。
//
// ⚠ 第 157 轮：这一段**又漏了一次**，而且是漏在最要命的地方 ——
//   run-loader 用 `const PORT = 8981` + `PORT + 12`，实际监听 8993，
//   和 run-speed 的 8993 撞车。`PORT + N` 这种「常量加偏移」不在上面那条正则的眼里，
//   于是检查报「53 个端口各有唯一归属」，实测却偶发 EADDRINUSE。
//   教训不是「再加一条正则」，而是：**同一条规矩写两遍一定漂**。
//   现在这里不再自己解析端口，直接跑 test/port-map.mjs（唯一实现，五类写法都认），
//   拿它的退出码说话。工具之间要么调用，要么别重复。
try {
  const pm = globalThis.__portMap
  if (pm === undefined) throw new Error('端口检查没跑')
  if (!pm.ok) throw pm.err === undefined ? new Error('port-map 报红') : pm.err
  const m = pm.out.match(/共 (\d+) 个端口/)
  say(true, '测试端口不撞车（交给 test/port-map.mjs：' + (m ? m[1] : '?') +
    ' 个端口各有唯一归属，含「常量 + 偏移」写法）')
} catch (e) {
  const pm = globalThis.__portMap
  const out = pm === undefined ? '' : String(pm.out || '')
  const why = out.split(/\r?\n/).filter((l) => l.indexOf('✗') >= 0).join(' / ').slice(0, 300)
  say(false, '测试端口撞车或漏网（test/port-map.mjs 报红）' +
    (why === '' ? '：' + (e && e.message ? e.message : '未知') : '：' + why))
}

// 7. .ps1 必须是 UTF-8 **带 BOM**（第 141 轮）
// ⚠ 这条是踩出来的：我用编辑工具改了 ship.ps1 里的三处中文，BOM 被顺手吃掉。
//   .mjs 没影响（node 一律按 UTF-8 读），但 Windows PowerShell 5.1 不是：
//   **没有 BOM 就按 GBK 解中文**，于是 "✓ $name" 变成 "鉁?$name"，
//   整个脚本 ParserError：`The string is missing the terminator: "`。
//   表现极坏 —— ship 一跑就崩，报的却是「第 192 行字符串没结束」，
//   跟真正的原因（第一行的 BOM 没了）隔了 160 行，根本联想不到一起。
//   而 .ps1 是**发版脚本**：它坏了，发版这条路就断了。
try {
  const ps1 = fs.readdirSync(SRC + 'tools').filter((f) => f.endsWith('.ps1'))
  const noBom = []
  for (const f of ps1) {
    const b = fs.readFileSync(SRC + 'tools/' + f)
    const has = b.length >= 3 && b[0] === 0xEF && b[1] === 0xBB && b[2] === 0xBF
    if (!has) noBom.push(f)
  }
  say(noBom.length === 0, '.ps1 都是 UTF-8 带 BOM（' + ps1.length + ' 个）' +
    (noBom.length
      ? '（没有 BOM：' + noBom.join('、') + ' —— Windows PowerShell 5.1 会按 GBK 读中文，整个脚本语法错）'
      : ''))
} catch (e) { say(false, 'BOM 检查失败：' + e.message) }

// 8. 生效方式与行数口径（第 191 轮）：三份文档各写一遍，最容易各漂各的
try {
  const files = [DOC, SRC + 'docs/DETAIL.md', SRC + 'tools/gen-delivery-readme.mjs']
  const bad = []
  for (const f of files) {
    const txt = fs.readFileSync(f, 'utf8')
    if (/不用重启|刷新页面就生效|关窗重开即可/.test(txt)) bad.push(path.basename(f) + '：生效方式')
    if (/默认最多\s*10\s*行/.test(txt)) bad.push(path.basename(f) + '：默认行数')
  }
  say(bad.length === 0, '文档生效方式/默认行数口径一致' + (bad.length ? '（' + bad.join('；') + '）' : ''))
} catch (e) { say(false, '文档口径检查失败：' + e.message) }

console.log('')
console.log(failed === 0 ? '文档健康检查通过 ✅' : `有 ${failed} 项需修正 ❌`)
process.exit(failed === 0 ? 0 : 1)