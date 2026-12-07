// 交付物功能自检（第 98 轮，工程十审 #4 的最后一项）
//
// 为什么写它：check-delivery 的第 4 项判据是
//     rep = 交付目录/功能自检报告.json
//     scr = 交付目录/功能自检脚本.mjs
//     ok  = rep.mtimeMs >= scr.mtimeMs
// 而这两个文件**从来没存在过** —— 于是那项检查一直是「两个都没有 → 静默跳过」。
// 工程十审的原话：「5 项里只跑了 1 项……这个闸门当前是空转的。」
//
// 这个脚本的作用是**真的去开一遍交付物**，而不是只看文件在不在。
// 下面这张表是「注释承诺」与「代码实际」的对照 —— 第 140 轮补，因为
// 工程十二审点过一句「注释承诺的比对只实现了一半」，而当时我确实只写了 6 条、
// 代码里长到 17 条，注释一直停在 6 条，读注释的人会以为剩下 11 条不存在。
// 现在改成逐条列全，并且**每条后面标实现行号**，注释再也不会跑到代码前面去。
//
//   ✔ zip 能不能被打开、里面有没有 client.js / index.js（回退包必须可解包）  L56/L63/L64
//   ✔ zip 里不许有 .git / _scratch（第 95 轮排除规则，防回潮）              L122/L123
//   ✔ zip 里 client.js 与树上同一个 BUILD（防「解包拿到旧版」）             L108
//   ✔ zip 里 index.js 与树上同一个 HOST_BUILD（第 140 轮补进这张表）        L111
//   ✔ zip 体积 < 5 MB（排除规则真生效的旁证：生效是 1 MB 量级，没生效 40 MB）L126
//   ✔ **包 == 树：逐文件算哈希比内容**（第 124 轮，工程十二审说的「真正的洞」）L270
//   ✔ package.json 在包里（少了它回退包根本装不上）                          L277
//   ✔ sidecar 的 sha256 与当前源码逐行对得上                                L310
//   ✔ 交付 HTML 有 <html> 且不是空壳（>50 KB）                              L320/L321
//   ✔ README 有文件总表 + 组数，且组数 ≥ 28（不许退回小组）                  L329/L330/L332
//
// 用法（在交付目录里跑，或指定目录）：
//   node 功能自检脚本.mjs [交付目录]
// 输出：同目录下的 功能自检报告.json（exit 0 = 全过）
// ⚠ 没有 PITWALL_ROOT 时，「包 == 树」那条会 exit 2 并说「这不是不一致，是没测」（L145-152）——
//   这是有意的：没有树就没法比，静默跳过等于假绿。
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
import { execFileSync } from 'node:child_process'

const dir = process.argv[2] || process.cwd()
const results = []
const add = (name, ok, detail) => {
  results.push({ name, ok, detail: detail === undefined ? '' : String(detail) })
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail !== undefined && detail !== '' ? ' — ' + detail : ''))
}

// ── 1. 找交付物 ─────────────────────────────────────────────
const files = fs.existsSync(dir) ? fs.readdirSync(dir) : []
const zipName = files.find((f) => f.indexOf('源码备份') >= 0 && /\.zip$/.test(f))
const sidecarName = zipName !== undefined ? zipName.replace(/\.zip$/, '.sha256') : undefined
const htmlName = files.find((f) => /\.html$/.test(f))

add('交付目录存在', fs.existsSync(dir), dir)
add('找到回退包 zip', zipName !== undefined, zipName === undefined ? '没有 *源码备份*.zip' : zipName)
add('找到 html 交付物', htmlName !== undefined, htmlName === undefined ? '没有 *.html' : htmlName)

// ── 2. zip 能不能被真的打开 ──────────────────────────────────
let zipEntries = []
if (zipName !== undefined) {
  try {
    // 用 PowerShell 的 Compress-Archive 配套的 .NET ZipFile 列条目，不依赖第三方库
    const out = execFileSync('powershell', [
      '-NoProfile', '-Command',
      'Add-Type -AssemblyName System.IO.Compression.FileSystem; ' +
      '$z = [System.IO.Compression.ZipFile]::OpenRead("' + path.join(dir, zipName).replace(/\\/g, '\\\\') + '"); ' +
      '$z.Entries | ForEach-Object { $_.FullName }; $z.Dispose()',
    ], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 })
    zipEntries = out.split(/\r?\n/).filter((x) => x !== '')
    add('回退包能被打开并列出条目', zipEntries.length > 0, zipEntries.length + ' 条')
  } catch (e) {
    add('回退包能被打开并列出条目', false, String(e).slice(0, 120))
  }
}

if (zipEntries.length > 0) {
  add('包内有 client.js', zipEntries.indexOf('client.js') >= 0)
  add('包内有 index.js', zipEntries.indexOf('index.js') >= 0)
  // ⚠ 真读包里的字节比 BUILD（第 117 轮，工程十二审的毒包 E）。
  // 他的实测：「把包内 client.js 换成 BUILD = '2026-11-30.46' 的旧版，sidecar 不动 →
  //   ✓ 包内有 client.js / 交付物功能自检：15 项全过 ✅ exit=0
  //   回退包是坏掉时**唯一**能用的东西，而它可以整份是旧版、15 项全绿。」
  // 根因：sidecar 是「从树生成、跟树比」，全仓没有一行代码读过 zip 里的字节。
  // 这一条补上那个洞：把包里的 client.js / index.js 读出来，取 BUILD，跟树上的比。
  const rootForBuild = process.env.PITWALL_ROOT || path.dirname(new URL('.', import.meta.url).pathname.replace(/^\//, ''))
  const readInZip = (entryName) => {
    try {
      const tmp = path.join(os.tmpdir(), 'pitwall-selfcheck-' + Date.now() + '-' + entryName.replace(/[\\/]/g, '_'))
      execFileSync('powershell', [
        '-NoProfile', '-Command',
        'Add-Type -AssemblyName System.IO.Compression.FileSystem; ' +
        '$z = [System.IO.Compression.ZipFile]::OpenRead("' + path.join(dir, zipName).replace(/\\/g, '\\\\') + '"); ' +
        '$e = $z.Entries | Where-Object { $_.FullName -eq "' + entryName + '" } | Select-Object -First 1; ' +
        'if ($e) { $r = New-Object System.IO.StreamReader($e.Open()); ' +
        '$r.ReadToEnd() | Out-File -Encoding utf8 "' + tmp.replace(/\\/g, '\\\\') + '"; $r.Close() }; $z.Dispose()',
      ], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
      const txt = fs.readFileSync(tmp, 'utf8')
      fs.unlinkSync(tmp)
      return txt
    } catch (e) {
      return null
    }
  }
  const buildOf = (txt) => {
    if (txt === null) return null
    const m1 = /const BUILD = '([^']+)'/.exec(txt)
    if (m1 !== null) return m1[1]
    const m2 = /HOST_BUILD = '([^']+)'/.exec(txt)
    return m2 === null ? null : m2[1]
  }
  const diskBuild = (f) => {
    try {
      return buildOf(fs.readFileSync(path.join(rootForBuild, f), 'utf8'))
    } catch (e) {
      return null
    }
  }
  const zipClient = buildOf(readInZip('client.js'))
  const zipIndex = buildOf(readInZip('index.js'))
  const diskClient = diskBuild('client.js')
  const diskIndex = diskBuild('index.js')
  add('**包里的 client.js 与树上是同一个 BUILD**（毒包 E 就靠这条抓）',
    zipClient !== null && diskClient !== null && zipClient === diskClient,
    '包=' + zipClient + ' 树=' + diskClient)
  add('**包里的 index.js 与树上是同一个 HOST_BUILD**',
    zipIndex !== null && diskIndex !== null && zipIndex === diskIndex,
    '包=' + zipIndex + ' 树=' + diskIndex)
  // 第 95 轮修的排除规则，这里守一道：不许回潮
  // ⚠ 先归一化分隔符再判（第 101 轮，工程十一审的毒包实测）。
  // Compress-Archive 写出的条目是**反斜杠**（docs\DESIGN-SPEC.md），
  // 而原判据写的是 '.git/' / '_scratch/' —— 永不匹配，两项恒真。
  // 他的毒包：塞进 .git\HEAD 与 _scratch\pre51\client.js，两项都报「0 条」、照样全过。
  const norm = zipEntries.map((x) => x.split('\\').join('/'))
  const gitN = norm.filter((x) => x === '.git' || x.indexOf('.git/') === 0).length
  const scratchN = norm.filter((x) => x === '_scratch' || x.indexOf('_scratch/') === 0).length
  add('包内没有 .git（第 95 轮排除规则）', gitN === 0, gitN + ' 条')
  add('包内没有 _scratch（第 95 轮排除规则）', scratchN === 0, scratchN + ' 条')
  // 包体积：排除生效的话应该在 1 MB 量级，而不是 40 MB
  const zipSize = fs.statSync(path.join(dir, zipName)).size
  add('包体积在合理范围（<5 MB）', zipSize < 5 * 1024 * 1024, (zipSize / 1024 / 1024).toFixed(2) + ' MB')

  // ⚠ 「包 == 树」全量比对（第 124 轮，工程十二审说的「真正的洞」）。
  // 他的原话：
  //   「真正的洞：打包在 finalize 之前。若 test-all 那次重生失败、finalize 又修好了树，
  //    包已经打出去了，且没人会再看它 —— 因为 sidecar 只覆盖 16 个代码文件，不覆盖 docs/。」
  //   「建议：打包后加一次『包 == 树』全量比对：复用已有的列条目代码，
  //    逐条读 zip 字节算 sha256 跟树比，不一致就 exit 1 或自动重打。
  //    这样**不依赖顺序也能自愈**，比挪顺序更稳。」
  // 他实测过覆盖面：sidecar 16/90 = 17.8%，docs/ 7 个、test/ 41 个、tools/ 25 个全不在里面。
  // 这一条把覆盖面提到 100%，而且**不依赖任何顺序** —— 它直接比产物和源。
  // ⚠ 没设 PITWALL_ROOT 时**不能**回落到交付目录自己（第 129 轮，工程十三审实测）：
// 他的实测：「自检脚本按它自己注释里的用法跑（在交付目录里跑），会红 4 项：
//   ✗ 包里的 client.js 与树上是同一个 BUILD — 包=2026-12-01.64 树=null
//   ✗ 包 == 树 — 97 个内容不符 / ✗ sidecar — 16 条找不到
//   真相是它没找到 ROOT，不是『97 个内容不符』。
//   这正是你在 README 里亲手写过的那句话——『这不是一致，是没测』——
//   自检脚本自己犯了反过来的错：把『没测』报成『不符』。」
// 修：没设 ROOT 就直接 exit 2 并说清楚，别拿交付目录冒充源码树。
const _rootEnv = process.env.PITWALL_ROOT
if (!_rootEnv) {
  console.error('✗ 没有 PITWALL_ROOT —— 无法和源码树比对。')
  console.error('  这不是「不一致」，是「没测」。')
  console.error('  请在源码树里跑：PITWALL_ROOT=<源码目录> node 功能自检脚本.mjs <交付目录>')
  console.error('  （ship.ps1 会自动设它，手动跑才需要）')
  process.exit(2)
}
const rootForAll = _rootEnv
  const zipHashes = (function () {
    try {
      const out = execFileSync('powershell', [
        '-NoProfile', '-Command',
        'Add-Type -AssemblyName System.IO.Compression.FileSystem; ' +
        '$z = [System.IO.Compression.ZipFile]::OpenRead("' + path.join(dir, zipName).replace(/\\/g, '\\\\') + '"); ' +
        'foreach ($e in $z.Entries) { ' +
        'if ($e.Length -eq 0 -and $e.Name -eq "") { continue }; ' +
        '$s = $e.Open(); $sha = [System.Security.Cryptography.SHA256]::Create(); ' +
        '$h = $sha.ComputeHash($s); $s.Close(); ' +
        '$e.FullName + "`t" + [System.BitConverter]::ToString($h).Replace("-","").ToUpper() }; $z.Dispose()',
      ], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
      const map = new Map()
      for (const line of out.split(/\r?\n/)) {
        if (line === '') continue
        const tab = line.indexOf('\t')
        if (tab < 0) continue
        map.set(line.slice(0, tab).split('\\').join('/'), line.slice(tab + 1).trim())
      }
      return map
    } catch (e) {
      return null
    }
  })()
  if (zipHashes === null) {
    add('包内每个文件都能读出哈希（「包 == 树」比对的前提）', false, '读取失败')
  } else {
    // 逐条比：包里的每个文件，树上有同路径、同内容
    let mismatch = 0
    const bads = []
    for (const [rel, hash] of zipHashes) {
      const diskPath = path.join(rootForAll, rel)
      let diskHash = null
      try {
        diskHash = crypto.createHash('sha256').update(fs.readFileSync(diskPath)).digest('hex').toUpperCase()
      } catch (e) {
        diskHash = null
      }
      if (diskHash !== hash) {
        mismatch += 1
        if (bads.length < 5) bads.push(rel)
      }
    }
    // 反方向：树上被跟踪的文件，包里也得有（漏打也是错）
    // ⚠ 白名单不能再写死（第 129 轮，工程十三审实测）。
    // 他的实测：「反方向白名单漏了 6 个文件。我拿一份与树逐字节一致的包做基线（18 项全过），
    //   然后只删包里的顶层文件：
    //     ① 删 package.json              → 18 项全过 ← 漏报
    //     ② 再删 icon.svg + cordis.patch.yml → 18 项全过 ← 漏报
    //     ③ 再删整个 locale/             → 18 项全过 ← 漏报
    //     ④ 再删 .gitignore              → 18 项全过 ← 漏报
    //   覆盖面实测：正向 97/97，反向 91/97 = 93.8%，不是 100%。
    //   package.json 少了的回退包**根本装不上**（main / exports / dsh.bundle.patch 全在里面），
    //   而自检给 18 项全过。」
    // 修：白名单改成「package.json + 它的 files 字段 + 全树遍历」。
    // package.json 单独断言，因为它不在自己的 files 里，但少了它包装不上。
    const shouldPack = []
    // 一次性产物：每次跑都会变，不该算「树上文件没进包」
    const SKIP_FILES = new Set([
      'test/.suite.lock',
      'test/last-run.json',
      'tools/host-manifest.json',
      'tools/host-live-result.json',
      '.gitignore',   // 第 95 轮起就不进包（_scratch 也不进），这是有意的
    ])
    // 第 157 轮：test-all 红过的组会把完整输出留在 test/.fail-<组名>.log（*.log 已进 .gitignore）。
    // 那是排查用的现场，不是源码；但它是**跑出来的**，跑一次红再发版就会变成
    // 「1 个树上文件没进包」——一条和交付无关的红，最容易被当成假红忽略。按前缀整类排除。
    const SKIP_PREFIX = ['test/.fail-']
    let pkgFiles = []
    try {
      const pkg = JSON.parse(fs.readFileSync(path.join(rootForAll, 'package.json'), 'utf8'))
      pkgFiles = Array.isArray(pkg.files) ? pkg.files : []
    } catch (e) {
      pkgFiles = []
    }
    const walk = (rel) => {
      let entries = []
      try { entries = fs.readdirSync(path.join(rootForAll, rel), { withFileTypes: true }) } catch (e) { return }
      for (const ent of entries) {
        const r = rel === '' ? ent.name : rel + '/' + ent.name
        if (ent.isDirectory()) {
          if (ent.name === '_scratch' || ent.name === '.git' || ent.name === 'node_modules') continue
          walk(r)
        } else {
          if (SKIP_FILES.has(r)) continue
          if (SKIP_PREFIX.some((p) => r.indexOf(p) === 0)) continue
          shouldPack.push(r)
        }
      }
    }
    // ① package.json 必须进包（它不在自己的 files 里）
    shouldPack.push('package.json')
    // ② files 字段里每一项
    for (const f of pkgFiles) {
      if (f.indexOf('*') >= 0) {
        // 通配（locale/*.json）→ 展开成实际文件
        const dir = f.slice(0, f.lastIndexOf('/'))
        const ext = f.slice(f.lastIndexOf('.') + 1)
        let names = []
        try { names = fs.readdirSync(path.join(rootForAll, dir)) } catch (e) { names = [] }
        for (const nm of names) if (nm.endsWith('.' + ext)) shouldPack.push(dir + '/' + nm)
        continue
      }
      try {
        const st = fs.statSync(path.join(rootForAll, f))
        if (st.isDirectory()) walk(f)
        else shouldPack.push(f)
      } catch (e) {}
    }
    // ③ 全树遍历兜底（files 字段可能漏项，比如 docs 下的新文件）
    for (const top of fs.readdirSync(rootForAll)) {
      if (top === '_scratch' || top === '.git' || top === 'node_modules') continue
      try {
        const st = fs.statSync(path.join(rootForAll, top))
        if (st.isDirectory()) walk(top)
        else if (!SKIP_FILES.has(top)) shouldPack.push(top)
      } catch (e) {}
    }
    const uniqShouldPack = Array.from(new Set(shouldPack))
    const missingInZip = uniqShouldPack.filter((r) => !zipHashes.has(r))
    add('**包 == 树：每个文件内容都对得上**（工程十二审的「真正的洞」）',
      mismatch === 0 && missingInZip.length === 0,
      mismatch + ' 个内容不符' + (bads.length ? '（' + bads.join(', ') + '）' : '') +
      ' / ' + missingInZip.length + ' 个树上文件没进包' +
      (missingInZip.length ? '（' + missingInZip.slice(0, 5).join(', ') + '）' : '') +
      ' / 共比 ' + zipHashes.size + ' 条，反向查 ' + uniqShouldPack.length + ' 条')
    // 单独钉一条：package.json 少了包装不上
    add('**package.json 在包里**（少了它回退包根本装不上：main / exports / dsh.bundle.patch 全在里面）',
      zipHashes.has('package.json'), zipHashes.has('package.json') ? '在' : '**不在**')
  }
}

// ── 3. sidecar 与当前源码逐行对得上 ─────────────────────────
if (sidecarName !== undefined && fs.existsSync(path.join(dir, sidecarName))) {
  const root = process.env.PITWALL_ROOT || path.dirname(new URL('.', import.meta.url).pathname.replace(/^\//, ''))
  const rows = fs.readFileSync(path.join(dir, sidecarName), 'utf8').split(/\r?\n/).filter(Boolean)
  let bad = 0
  let missing = 0
  let unparsable = 0
  for (const row of rows) {
    // ⚠ 顺序是「路径 哈希」，不是「哈希 路径」（第 101 轮，工程十一审）。
    // 原正则 ^([0-9a-f]{64})\s+(.+)$ 要哈希在前，而 sidecar 实际是 client.js 378034C3…
    // → 每行 m === null → continue → 恒真。
    const m = /^(\S+)\s+([0-9a-f]{64})$/i.exec(row.trim())
    // ⚠ 认不出的行**不能 continue**（第 115 轮，工程十二审实测）。
    // 原来 m === null 就 continue，于是：
    //   · sidecar 改成 0 字节 → rows=[] → bad=0 && missing=0 → 天然通过
    //   · sidecar 5 行全是垃圾（this is garbage / 12345 / client.js）→ 全 continue → 通过
    // 这是「静默跳过」那一类，只是从 .git/ 搬到了 sidecar 行。
    if (m === null) { unparsable += 1; continue }
    const p = path.join(root, m[1])
    if (!fs.existsSync(p)) { missing += 1; continue }
    const h = crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex')
    // ⚠ 哈希大小写不统一（第 101 轮）：crypto 算出来是小写，
    // 而 sidecar 里是大写（client.js 393BBA60…）。直接 !== 会 16 条全「不符」。
    if (h.toLowerCase() !== m[2].toLowerCase()) bad += 1
  }
  // 三个条件都要满足（第 115 轮）：
  //   ① 一条都不符 ② 一条都不缺 ③ **至少要 16 行且没有认不出的行**
  // 第三条是工程十二审实测出来的：0 字节 sidecar 和全垃圾 sidecar 在前两条下天然通过。
  add('sidecar 逐行与当前源码一致',
    bad === 0 && missing === 0 && rows.length >= 16 && unparsable === 0,
    bad + ' 条不符 / ' + missing + ' 条找不到 / ' + unparsable + ' 条认不出（共 ' + rows.length + ' 行，至少 16 行）')
} else {
  add('sidecar 与当前源码逐行一致', false, '没有 sidecar')
}

// ── 4. 交付 HTML 不是空壳 ───────────────────────────────────
if (htmlName !== undefined) {
  const html = fs.readFileSync(path.join(dir, htmlName), 'utf8')
  add('交付 HTML 有完整结构', /<html[\s>]/i.test(html) && /<\/html>/i.test(html), html.length + ' 字符')
  add('交付 HTML 不是空壳（>50 KB）', html.length > 50 * 1024, Math.round(html.length / 1024) + ' KB')
} else {
  add('交付 HTML 有完整结构', false, '没有 html')
}

// ── 5. README 有那两句（check-delivery 前两项靠它） ─────────
if (files.indexOf('README.md') >= 0) {
  const readme = fs.readFileSync(path.join(dir, 'README.md'), 'utf8')
  add('README 有文件总表', /文件总表/.test(readme))
  add('README 有组数', /\d+ 组测试/.test(readme))
  const m = /(\d+) 组测试/.exec(readme)
  add('README 组数 ≥ 28（不许退回小组）', m !== null && Number(m[1]) >= 28, m === null ? '没写' : m[1] + ' 组')
} else {
  add('README 有文件总表', false, '没有 README.md')
  add('README 有组数', false, '没有 README.md')
  add('README 组数 ≥ 28', false, '没有 README.md')
}

// ── 落盘 ────────────────────────────────────────────────────
const failed = results.filter((r) => r.ok !== true)
const report = {
  at: new Date().toISOString(),
  dir,
  total: results.length,
  pass: results.length - failed.length,
  fail: failed.length,
  results,
}
const outPath = path.join(dir, '功能自检报告.json')
fs.writeFileSync(outPath, JSON.stringify(report, null, 2), 'utf8')
console.log('')
console.log('自检报告已写：' + outPath)
console.log(failed.length === 0
  ? '交付物功能自检：' + results.length + ' 项全过 ✅'
  : '交付物功能自检：' + failed.length + ' 项失败 ❌')
process.exit(failed.length === 0 ? 0 : 1)
