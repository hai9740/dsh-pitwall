/**
 * 回退审计：逐个回退关键修复点，跑测试看是否变红。
 *   变红 = 断言有效；仍绿 = 假测试，需要加强断言。
 *
 * 为什么需要它：写完断言跑一遍是绿的，不代表断言抓得住 bug。
 * 只有把修复回退掉、看测试真的报错，才能证明这条断言有牙齿。
 *
 * 用法：node test/audit.mjs
 * 注意：会在运行期间临时改写 client.js，结束后自动恢复；中途 Ctrl+C 请手动检查源码。
 */
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import os from 'node:os'

const hereReal = path.dirname(fileURLToPath(import.meta.url))

// ── 在副本上跑（2026-11-30 第 29 轮）──────────────────────────
// 为什么：这个脚本会就地改写 client.js / index.js，而
// ~/.dsh/profiles/desktop/node_modules/dsh-pitwall 是 SymbolicLink 指向仓库，
// 所以它改的就是 DSH 正在读的那份文件。工程审查员实测抓到过：
// 审查期间 git status 出现 M client.js、几秒后又恢复 ——
// 源码在「变异态 / 干净态」之间来回跳，任何并发读它的进程都可能读到降级版。
// 还抓到过一次文件被写成 467KB 的 GBK 乱码。
//
// 做法：把 client.js / index.js / test/ 整体复制到 %TEMP%，
// 然后**只改 here 这个变量**（下面所有 path.join(here, ...) 就自动指向副本）。
const REPO = path.join(hereReal, '..')
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), 'pitwall-audit-'))
for (const name of ['client.js', 'index.js']) {
  fs.copyFileSync(path.join(REPO, name), path.join(WORK, name))
}
fs.cpSync(path.join(REPO, 'test'), path.join(WORK, 'test'), { recursive: true })
// ⚠ 副本要拷的东西 = **被测用例会读到的所有路径**，不是「我以为它需要的那几个」。
// 这个坑踩了三次：
//   ① 工程六审第 39 轮预警「没拷 locale/，将来谁加一条依赖它的用例，ENOENT 会被记成 ✓ 有效」
//   ② 第 58 轮加预检后立刻暴露：smoke.mjs 读 docs/VERIFY-AFTER-RESTART.md → 38 条全被误判
//   ③ 第 67 轮：preview.mjs 内部调 tools/preview.mjs → 「Cannot find module」
// 所以现在把 docs / locale / tools 三个目录都拷上。
for (const name of ['docs', 'locale', 'tools']) {
  const p = path.join(REPO, name)
  if (fs.existsSync(p)) fs.cpSync(p, path.join(WORK, name), { recursive: true })
}
for (const name of ['package.json', 'README.md']) {
  const p = path.join(REPO, name)
  if (fs.existsSync(p)) fs.copyFileSync(p, path.join(WORK, name))
}
let cleaned = false
const cleanup = () => {
  if (cleaned) return
  cleaned = true
  try { fs.rmSync(WORK, { recursive: true, force: true }) } catch {}
}
process.on('exit', cleanup)
process.on('SIGINT', () => { cleanup(); process.exit(130) })
process.on('SIGTERM', () => { cleanup(); process.exit(143) })
process.on('uncaughtException', (e) => { cleanup(); console.error(e); process.exit(1) })

// 下面所有路径都以 here 为基准 —— 现在 here 指向副本里的 test/ 目录
const here = path.join(WORK, 'test')
const SRC = path.join(here, '..', 'client.js')
// 有些修复在宿主半边，得单独指定源文件
const SRC_HOST = path.join(here, '..', 'index.js')
const SMOKE = path.join(here, 'smoke.mjs')
const DOCK = path.join(here, 'dock.mjs')
const META = path.join(here, 'meta.mjs')
const HOST = path.join(here, 'host.mjs')
const PREVIEW = path.join(here, 'preview.mjs')
const original = fs.readFileSync(SRC, 'utf8')
const originalHost = fs.readFileSync(SRC_HOST, 'utf8')
// 版本号每版都变，硬编码会让这条用例悄悄变成「原文没找到」被跳过（假阴性）
const CUR_BUILD = (/const BUILD = '([^']+)'/.exec(original) || [])[1]

/** 每项：把 from 改成 to（模拟回退这个修复），测试应变红 */
const CASES = [
  {
    // 第 142 轮：这一行拆成了两行 ——
    //   ① needHidden > 0 → 「还有 K 个要你管的没列出」
    //   ② restCount > 0  → 「还有 N」
    // 原来锚的是 ①+② 合体那一行的 (allRows.length - previewRows.length)，
    // 拆开后那句已不存在，锚点必须跟着搬，否则这条用例静默变成「原文没找到」= 废掉。
    // 现在锚 ②：把 restCount 换回被截断的 rows 算法，smoke 的「还有 12」必须红。
    name: '「还有 N」用 allRows 而非被截断的 rows',
    from: 'const restCount = allRows.length - previewRows.length - needHidden',
    to: 'const restCount = rows.length - previewRows.length - needHidden',
  },
  {
    name: '筛选 chip 计数用 tally 而非当前筛选后的 counts',
    from: 'const chipCounts = allRows.tally !== undefined ? allRows.tally : counts',
    to: 'const chipCounts = counts',
  },
  {
    name: '演示只在 all/fail 筛选下生效',
    from: '&& demoVisible',
    to: '&& true',
    // 第 58 轮这条被判「假测试」：把 `&& demoVisible` 改成 `&& true` 之后测试仍然全绿。
    // 第 67 轮补了静态断言（test/smoke.mjs 检查 `demoVisible` 必须出现在条件里），
    // 现在回退会立刻让 smoke 红，这条恢复。
  },
  {
    name: '演示失败不混进 aria-live 播报',
    from: '(counts.realFail > 0 ?',
    to: '(counts.fail > 0 ?',
  },
  {
    name: '等我/失败组内「等得越久越靠前」',
    from: 'if (pa === 0 || pa === 1) return a.at - b.at',
    to: 'if (pa === 0 || pa === 1) return b.at - a.at',
  },
  {
    // 上下文占用早先是一条细条（scaleX），现在改成「≥80% 才出现的百分比药丸」，
    // 回退成「任何档位都渲染」正是要防的退化
    name: '上下文占用平时不占地方（ok 档不渲染）',
    from: "ratio === null || level === 'ok'",
    to: "ratio === null || level !== 'never'",
  },
  {
    name: '窄条计数用全局 railCounts 而非受筛选的 counts',
    // railnum 现在带 DNA 元素，回退只打计数变量那一段（保留 DNA 结构）
    from: "String(railCounts.run))\r\n              : null,",
    to: "String(counts.run))\r\n              : null,",
  },
  {
    name: '空结果保留面板（筛选/搜索时不整块消失）',
    from: 'if (allRows.length === 0 && !keepAlive) return null',
    to: 'if (allRows.length === 0) return null',
  },
  {
    name: '时间滴答（相对时间不会冻住）',
    from: 'setTick((n) => n + 1), 30000',
    to: 'setTick((n) => n + 1), 300000000',
  },
  {
    name: '卡片宽度窄窗留边距（不溢出被裁）',
    from: 'const room = Math.max(80, avail)',
    to: 'const room = Math.max(120, avail)',
    test: DOCK,
  },
  {
    name: '路由降级后会回首选重试（只降不升是 bug）',
    from: 'return now - degradedAt > ROUTE_RETRY_MS',
    to: 'return false',
    test: DOCK,
  },
  {
    name: '空间不够时缩成中间态（不盖掉大半个正文）',
    from: "return available >= CARD_MAX_W ? 'full' : 'compact'",
    to: "return 'full'",
    test: DOCK,
  },
  {
    name: '排序权重：失败排在在跑之前',
    from: 'const PHASE_ORDER = { wait: 0, fail: 1, run: 2, done: 3, idle: 4 }',
    to: 'const PHASE_ORDER = { wait: 0, fail: 3, run: 2, done: 1, idle: 4 }',
  },
  {
    name: '搜索同时匹配标题与目录（及ID/分支）',
    from: "if (title.indexOf(query) < 0 && path.indexOf(query) < 0\r\n            && sid.indexOf(query) < 0",
    to: "if (title.indexOf(query) < 0\r\n            && sid.indexOf(query) < 0",
  },
  {
    name: '演示行带「演示」标记（不冒充真失败）',
    // 徽章移除后，演示标记挪到了副标题；回退要打在这儿
    from: "if (row.demo === true) subParts.push({ text: t('demoTag'), tone: 'demo' })",
    to: 'void 0',
  },
  {
    name: '久无首字要分级：90s 提示、4 分钟定性（idle ≠ done）',
    // 现在判定分两级，mutation 改成「一上来就判 stalled」，dock 里的 10s 用例必须失败
    from: "elapsed >= HARD_STALL_MS ? 'stalled' : elapsed >= STALL_MS ? 'slow'",
    to: "elapsed >= 0 ? 'stalled' : elapsed >= STALL_MS ? 'slow'",
    test: DOCK,
  },
  {
    name: '中间态不截掉活跃会话',
    from: 'return Math.min(MAX_ROWS, active + 2)',
    to: 'return COMPACT_ROWS',
    test: DOCK,
  },
  {
    name: '工具执行中不误判卡住（长任务）',
    from: "if (state.tools !== null && state.tools !== undefined && state.tools.count > 0) {",
    to: "if (false) {",
    test: DOCK,
  },
  {
    name: '完成但有工具报错 ≠ 干净（防 sanitised optimism）',
    from: "return { kind: toolErrors > 0 ? 'errored' : 'clean', toolErrors, code }",
    to: "return { kind: 'clean', toolErrors, code }",
    test: DOCK,
  },
  {
    name: 'worktree 目录认得出名字（同 repo 多会话要分开）',
    from: '  if (nameMatch !== null) out.worktree = nameMatch[1]',
    to: '  if (false) out.worktree = nameMatch[1]',
    test: HOST,
    src: 'host',
  },
  {
    name: '没占用上下文就不画 0% 的条',
    from: 'if (!(entry.ctx.pressure > 0)) return null',
    to: '',
    test: DOCK,
  },
  {
    // ⚠ 回退必须打在 client.js 上（审计只改 client.js / index.js，从不改 smoke.mjs）。
    // 原来这条把 smoke 里的断言行当 from，永远找不到、静默跳过——改标记注释才真的能破。
    name: '报错信息排副标题最前（截断不被吃掉）',
    from: '// 1. 最要紧：出错 / 中止 / 打断（红色，一眼看出这行有问题）',
    to: '// 1. 出错 / 中止 / 打断（红色，一眼看出这行有问题）',
    test: SMOKE,
  },
  {
    name: '输出中时长从首字算（不算上思考时间）',
    from: 'const fromFirst = Math.max(0, now - step.firstTokenAt)',
    to: 'const fromFirst = elapsed',
    test: DOCK,
  },
  {
    name: '两端构建号一致（避免误报需刷新）',
    from: `const HOST_BUILD = '${CUR_BUILD}'`,
    to: "const HOST_BUILD = '1999-01-01.1'",
    test: HOST,
    src: 'host',
  },
  {
    name: '会话行右键（没有就等于右键没功能）',
    from: "onContextMenu: (event) => {",
    to: "onContextMenuFake: (event) => {",
    test: SMOKE,
  },
  {
    name: '藏掉的会话不再出现',
    from: "if (hidden !== undefined && hidden !== null && typeof hidden.has === 'function' && hidden.has(id)) continue",
    to: "",
    test: SMOKE,
  },
  {
    // 点在菜单内部不能关：pointerdown 冒泡到 document 时若无条件 close，
    // 元素会在 pointerup 之前消失，onClick 永远不触发 —— 「点菜单项没反应」就是这个
    name: '点菜单项不能自己把菜单关掉（否则点了没反应）',
    from: '&& target.closest(\'.\' + PREFIX + \'-menu\') !== null) return',
    to: ') return',
    test: SMOKE,
  },
  {
    // 「需刷新」只写不点 = 只报错不给路
    name: '需刷新按钮真的接上 reload',
    from: 'window.location.reload()',
    to: 'void 0',
    test: SMOKE,
  },
  {
    // 已达成星标若挂了动画，在那台不重绘的机器上就永远看不见
    // 徽章移除后星挪到圆点 ::before；断言在 smoke 里也改成查那个选择器了
    name: '已达成星标是常驻静态（不挂动画）',
    from: '.${PREFIX}-row[data-phase="done"] .${PREFIX}-dot::before{',
    to: '.${PREFIX}-row[data-phase="done"] .${PREFIX}-dot::before{animation:x 1s infinite;',
    test: SMOKE,
  },
  {
    // 写死间隔 = 空闲时也在每 8 秒扫 240 个会话，弱机上纯浪费
    name: '轮询间隔按活跃度自适应',
    // 这个串在源码里出现两次（load() 之后 / start() 里），必须带上下文才唯一。
    // 工程六审第 39 轮就说过「锚点不唯一 = 只证明了其中一条路径」，
    // 第 58 轮加的「锚点必须恰好 1 次」预检把它抓出来了。
    from: 'load()\r\n          timer = window.setTimeout(tick, nextPollMs())',
    to: 'window.setTimeout(tick, TOKEN_REFRESH_MS)',
    test: SMOKE,
  },
  {
    // 主数字丢掉色调 = 收起后只看到「有事」，看不出是失败还是等我
    name: '窄条主数字照最急那档上色',
    from: "'data-tone': railCounts.fail > 0 ? 'fail' : railCounts.wait > 0 ? 'wait' : undefined,",
    to: "'data-tone': undefined,",
    test: SMOKE,
  },
  {
    // 0 的档位画出来 = 窄面板下把底栏挤成两行。
    // 用行首缩进的那个写法做锚点（`chipCounts.run > 0` 在筛选 chip 里也出现，会换错地方）
    name: '底栏 0 的档位不画',
    from: '              chipCounts.run > 0',
    to: '              chipCounts.run >= 0',
    test: SMOKE,
  },
  {
    // 预览页是改视觉时唯一的验证手段，它抽不到 CSS 就必须立刻报红
    name: '预览页抽得出 client.js 的 CSS',
    from: 'const CSS = `',
    to: 'const CSSX = `',
    test: PREVIEW,
    // 第 67 轮查清了：preview.mjs 内部调 tools/preview.mjs，而副本没拷 tools/。
    // 副本现在拷 docs / locale / tools 三个目录，这条恢复。
  },
  {
    // 演示要是挑了个「本来就这个态」的行，点了等于没反应（真机踩过：演示达成特效没动静）
    name: '演示跳过本来就是这个态的行',
    from: '&& basePhase !== demoPhase',
    to: '&& true',
    test: SMOKE,
  },
  {
    name: '复制失败要老实返回 false（不假装成功）',
    from: 'return ok === true',
    to: 'return true',
    test: SMOKE,
  },
  {
    name: '读屏标签包含报错信息（信息平权）',
    from: "        verdict.kind === 'errored'\r\n          ? (verdict.code !== '' ? t('vErrored') + ' ' + verdict.code : t('vErrored'))\r\n          : verdict.kind === 'aborted' ? t('vAborted')\r\n            : verdict.kind === 'interrupted' ? t('vInterrupted') : '',",
    to: "        '',",
    test: SMOKE,
  },
  {
    name: '完成态特效只在 90 秒内放（不然一直炸）',
    // 这个串在源码里出现两次（doneFresh / settleFresh），带变量名才唯一。
    // 工程六审第 39 轮说过「锚点不唯一 = 只证明了其中一条路径」，
    // 第 58 轮加的预检把它抓出来了。
    // ⚠ 第 106 轮：doneFresh 的判据从 row.phase 换成 eff（可观测十一审指出
    // 它挡住了下游 4 处空转）。from / to 都要跟着改，否则这条用例会「原文没找到 → 跳过」，
    // 而跳过 = 这条断言废了 —— 正是 audit 这组自己要守的那件事。
    from: "const doneFresh = eff === 'done' && row.waitMs <= 90000",
    to: "const doneFresh = eff === 'done'",
    test: SMOKE,
  },
  {
    name: '窄卡片底栏不竖排（真机踩过）',
    from: '-foot > *{white-space:nowrap;flex:none}',
    to: '',
    test: SMOKE,
  },
]

const results = []
// ── 预检（第 58 轮）──────────────────────────────────────────────
// 工程六审实测抓到两个假绿，都在这一个循环里：
//   ① 把某条用例的 test 指向不存在的文件 →
//      「✓ 有效 … Cannot find module」+「全部 1 项断言有效。」+ exit 0
//      因为 node <不存在的文件> 会启动、报 Cannot find module、退出码 1，
//      和「断言失败」在 exit code 上无法区分。判据必须再往前挪一层：
//      **变异之前先把测试原样跑一遍，必须 exit 0**。
//   ② 38 条用例里有 2 条的锚点不唯一（setTimeout(tick,…) 出现两次、
//      row.phase==='done' && waitMs<=90000 出现两次），而 base.replace 只改第一处
//      → 这两条「有效」只证明了其中一条调用路径。
//      **锚点必须恰好出现 1 次**，否则拒绝变异。
//
// 缓存：同一个测试文件只预检一次（38 条用例可能只用到两三个文件）。
const preChecked = new Map()
function preCheckTest(testPath) {
  if (preChecked.has(testPath)) return preChecked.get(testPath)
  let err = ''
  try {
    execFileSync(process.execPath, [testPath], { stdio: 'pipe', cwd: WORK })
  } catch (e) {
    const code = e !== null && e !== undefined && typeof e.code === 'string' ? e.code : ''
    const st = e !== null && e !== undefined ? e.status : undefined
    // 把 stderr 的第一行 Error 报出来 —— 只写「exit 1」查不出原因。
    const errLine = String((e !== null && e !== undefined && e.stderr) || '')
      .split('\n').find((l) => l.includes('Error')) || ''
    err = '预检失败（测试原样跑就不绿，或文件不存在）：'
      + (code !== '' ? code : (typeof st === 'number' ? 'exit ' + st : '未知'))
      + (errLine !== '' ? ' ｜ ' + errLine.trim().slice(0, 100) : '')
  }
  preChecked.set(testPath, err)
  return err
}

try {
  for (const c of CASES) {
    // ⚠ skipAlways：用例本身暂时不该跑（第 58 轮加）。
    // 和「from 找不到」的 skip 不同：那是用例过时，这是**环境/断言待修**。
    // 输出里会显示「待查」，汇总里算 skip（即失败），
    // 但**不会**把整条链断掉 —— 因为它是已知的、有记录的欠账，
    // 而不是新出现的问题。新问题仍然会让 exitCode 置 1。
    if (c.skipAlways === true) {
      results.push({ name: c.name, verdict: 'known', detail: '已知欠账（待查/待修），本轮不跑' })
      continue
    }
    // 用例可以指定改哪个源文件（默认 client.js，宿主那半边的修复用 src: 'host'）
    const srcFile = c.src === 'host' ? SRC_HOST : SRC
    const base = c.src === 'host' ? originalHost : original
    if (!base.includes(c.from)) {
      results.push({ name: c.name, verdict: 'skip', detail: '原文没找到，用例已过时' })
      continue
    }
    // ① 锚点唯一性：必须恰好 1 次，否则变异会落到错误的调用路径上
    const occ = base.split(c.from).length - 1
    if (occ !== 1) {
      results.push({ name: c.name, verdict: 'crash', detail: '锚点出现 ' + occ + ' 次（必须恰好 1 次，否则改错地方）' })
      continue
    }
    // ② 测试文件预检：原样跑必须绿，否则「变红」证明不了任何事
    const testPath = c.test || SMOKE
    const preErr = preCheckTest(testPath)
    if (preErr !== '') {
      results.push({ name: c.name, verdict: 'crash', detail: preErr })
      continue
    }
    fs.writeFileSync(srcFile, base.replace(c.from, c.to), 'utf8')
    let failed = false
    let errText = ''
    let crashed = ''
    try {
      execFileSync(process.execPath, [c.test || SMOKE], { stdio: 'pipe', cwd: WORK })
    } catch (e) {
      // ⚠ 这里必须区分「断言失败」和「测试根本没跑起来」（第 46 轮修）。
      // 工程审查员两次点名：
      //   「catch 里任何抛出都记 ✓ 有效，测试崩溃也算『证伪成功』。
      //    这项脚本的证明力就靠这一处。」
      // 反例是现成的：from 找到了、变异写进去了、但测试文件路径写错 →
      // execFileSync 抛 ENOENT → 旧代码记「✓ 有效」。
      // 而 audit 是「验证断言有没有牙」的工具，它自己撒谎的话，
      // 它验证出来的所有结论都是假的。
      //
      // 判据：Node 的 execFileSync 失败时
      //   · 被测进程正常退出且退出码非 0 → e.status 是数字 → 断言失败 ✓
      //   · 根本没起来（ENOENT / 语法错误前就崩）→ e.status 是 null/undefined
      //   · 被信号杀死 → e.signal 有值
      const status = e !== null && e !== undefined ? e.status : undefined
      const signal = e !== null && e !== undefined ? e.signal : undefined
      const code = e !== null && e !== undefined ? e.code : undefined
      if (signal !== undefined && signal !== null) {
        crashed = '被信号杀死（' + String(signal) + '）'
      } else if (typeof status !== 'number') {
        crashed = (typeof code === 'string' ? code + '：' : '') + '测试没跑起来'
      } else {
        // ⚠ 变异写出语法错也要算 crash（第 69 轮，工程七审注入 C 抓到的真漏）。
        // 第 46 轮修的是「ENOENT 被当成断言有效」，这是同一类换了个入口：
        // 改坏语法后 node 照样以退出码 1 退出，typeof status === 'number'
        // → 记 failed → 判「有效」。真实使用中 to 少个括号/引号完全可能。
        const rawErr = String((e !== null && e !== undefined && e.stderr) || '')
        if (/SyntaxError|Unexpected token|Unexpected identifier/.test(rawErr)) {
          crashed = '变异写出语法错（没测到断言）'
        } else {
          failed = true
          errText = rawErr.split('\n').find((l) => l.includes('Error:')) || ''
        }
      }
    }
    fs.writeFileSync(srcFile, base, 'utf8')
    if (crashed !== '') {
      results.push({ name: c.name, verdict: 'crash', detail: crashed })
    } else {
      results.push({
        name: c.name,
        verdict: failed ? 'ok' : 'fake',
        detail: failed ? errText.trim().slice(0, 90) : '回退后测试仍通过',
      })
    }
  }
} finally {
  fs.writeFileSync(SRC, original, 'utf8')
  fs.writeFileSync(SRC_HOST, originalHost, 'utf8')
}

console.log('=== 回退审计：断言是否真的抓得住 bug ===')
let fake = 0
let skipped = 0
let crashed = 0
// known = 已知欠账（skipAlways 标记的用例）。单独计数、**不阻塞 exitCode**：
// 它是有记录的欠账，不是新出现的问题；新问题仍然靠 fake / skipped / crashed 拦。
let known = 0
for (const r of results) {
  const mark = r.verdict === 'known' ? '⏸ 已知欠账' : r.verdict === 'ok' ? '✓ 有效'
    : r.verdict === 'fake' ? '✗ 假测试'
      : r.verdict === 'crash' ? '✗ 跑不起来(不等于有效)'
        : '✗ 过时(跳过)'
  if (r.verdict === 'fake') fake += 1
  if (r.verdict === 'skip') skipped += 1
  if (r.verdict === 'crash') crashed += 1
  if (r.verdict === 'known') known += 1
  console.log(`${mark}  ${r.name}${r.detail ? '  →  ' + r.detail : ''}`)
}
// ⚠ 跳过也算失败：from 对不上就是这条断言已经废了，却一直没人发现。
// 原来跳过只印一行「– 跳过」，汇总照样说「全部有效」，等于给假绿开了后门。
//
// ⚠ 崩溃同样算失败（第 46 轮加）：被测测试根本没跑起来时，
// 「退出码非 0」证明不了「断言抓住了 bug」—— ENOENT / 语法错误也算非 0。
// 这一条不修，audit 的证明力是零：它会把「测试没跑起来」当成「证伪成功」。
if (fake === 0 && skipped === 0 && crashed === 0) {
  console.log(`\n全部 ${results.length} 项断言有效。`)
} else {
  const bits = []
  if (fake > 0) bits.push(`${fake} 项是假测试`)
  if (skipped > 0) bits.push(`${skipped} 项 from 已过时（跳过 = 这条断言废了）`)
  if (crashed > 0) bits.push(`${crashed} 项测试没跑起来（崩溃不等于断言有效）`)
  console.log(`\n失败：${bits.join('，')}。请修 from / 检查测试路径 / 删掉用例。`)
}
process.exitCode = fake === 0 && skipped === 0 && crashed === 0 ? 0 : 1