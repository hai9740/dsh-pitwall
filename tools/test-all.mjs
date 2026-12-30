// 一把跑完所有测试：node tools/test-all.mjs
// 纯 node 的几组顺序跑（本来就快）；需要 playwright/chromium 的三组**并行**跑
// （它们各自起自己的浏览器与端口，互不干扰，串行纯属浪费）。
import { spawn, execFileSync } from 'node:child_process'
import { writeFileSync, readFileSync, unlinkSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const NODE = process.execPath

// ── 互斥锁（2026-11-30 第 29 轮）──────────────────────────────
// 为什么：工程审查员实测抓到过**两个 tools/test-all.mjs 同时在跑**
// （PID 17700 起于 03:48:08、PID 18252 起于 03:48:43）。
// 而 FAST 里含 audit —— 那个脚本会就地改写 client.js，于是源码在
// 「变异态 / 干净态」之间来回跳，任何并发读它的进程都可能读到降级版。
// 另外 15 个浏览器组分端口，两套并发撞端口就会出「0 断言崩溃」这种假红。
//
// 做法：test/.suite.lock 用 wx（独占创建）拿锁，撞了就退出并说清怎么处理。
// 陈锁判定：里面的 PID 已经不存在，或者锁文件超过 30 分钟。
const LOCK = path.join(ROOT, 'test', '.suite.lock')
function acquireLock() {
  try {
    writeFileSync(LOCK, String(process.pid), { flag: 'wx' })
    return true
  } catch (e) {
    let holder = ''
    try { holder = readFileSync(LOCK, 'utf8').trim() } catch {}
    let stale = false
    const pid = Number(holder)
    if (Number.isInteger(pid) && pid > 0) {
      try { process.kill(pid, 0); stale = false } catch { stale = true }
    } else {
      stale = true
    }
    // mtime 判定（第 70 轮）。L20 的注释写了「或者锁文件超过 30 分钟」，
    // 但代码里只有 process.kill —— 注释在替代码说话（工程七审指出的）。
    // 为什么必须有它：Windows 上 PID 会被复用，process.kill(pid,0) 成功
    // 但那个 PID 其实不是 test-all，锁就永远解不开了。
    if (!stale) {
      try {
        const st = statSync(LOCK)
        if (Date.now() - st.mtimeMs > 30 * 60 * 1000) {
          stale = true
          console.error('⚠ 锁文件超过 30 分钟，按陈旧处理。')
        }
      } catch {}
    }
    if (!stale) {
      console.error('✗ 另一个 test-all 正在跑（PID ' + holder + '），不要并发跑测试套件。')
      console.error('  它跑完会自动删锁；如果确认它已经不在了，删掉 ' + LOCK + ' 再重试。')
      return false
    }
    console.error('⚠ 发现陈旧的锁（PID ' + holder + ' 已不存在），接管。')
    try { writeFileSync(LOCK, String(process.pid)) } catch {}
    return true
  }
}
function releaseLock() {
  try { unlinkSync(LOCK) } catch {}
}
if (!acquireLock()) process.exit(1)
process.on('exit', releaseLock)
process.on('SIGINT', () => { releaseLock(); process.exit(130) })
process.on('SIGTERM', () => { releaseLock(); process.exit(143) })
process.on('uncaughtException', (e) => { releaseLock(); console.error(e); process.exit(1) })

const FAST = ['toc-halfbroken', 'host-hash-mismatch', 'after-restart-selfcheck', 'port-discovery', 'press-feedback', 'doc-health', 'meta', 'dock', 'smoke', 'host', 'robust', 'preview', 'jitter', 'audit', 'events', 'host-cancel', 'check-delivery-poison', 'log-tail-window', 'host-trash', 'host-archive', 'statemap-fields', 'unread-persist-r269', 'r177-hardening', 'port-map', 'live-verdict', 'two-tools-agree', 'scan-budget', 'scan-id-variants', 'skin-texture-r189', 'compat-dsh-04', 'official-icons-r246', 'anim-unread-persist', 'compact-eff-key', 'idle-subagent']
const SLOW = ['sparkline', 'sparkline-window', 'gray-dot', 'visibility-compact', 'collapsed-fail', 'kid-wait-age', 'kid-done-visible', 'pv-fail-slot', 'visual-readability', 'raildot-phase', 'kid-unknown-honest', 'dedup-by-id', 'title-fallback', 'focus-offset', 'rename', 'cyber', 'regression', 'visual-skins', 'acceptance', 'collapsed-rail', 'export-periods', 'search-prefix', 'skin-cycle', 'skin-contrast', 'dock-reset', 'dock-toggle', 'key-nav', 'esc-priority', 'copy-title', 'review-fixes', 'events-ui', 'actions', 'visibility-scan', 'panel-opacity', 'chevron-ink', 'provider-icon', 'archive-trash', 'run-loader', 'run-speed', 'scroll-body', 'pin-visible', 'scroll-reset', 'scroll-anchor', 'rail-provider', 'rail-overflow', 'rail-a11y', 'period-tag', 'period-compact', 'period-count', 'period-fold', 'period-cap', 'empty-state', 'menu-fit', 'menu-keyboard', 'a11y-semantics', 'perf-r178', 'theme-adapt', 'compat-fallback', 'menu-a11y', 'ui-r182', 'only-session-alert', 'visual-r184', 'interaction-r188', 'r193-a11y-visual', 'r194-polish', 'narrow-cover-r196', 'list-manage-r197', 'list-r198', 'idle-pause-r199', 'no-minimize-r200', 'period-run-r201', 'period-budget-r202', 'perf-default-r203', 'show-all-r204', 'quiet-poll-r205', 'other-scope-r206', 'visible-active-r207', 'scope-all-r208', 'interaction-r209', 'height-resize-r210', 'unread-native-r227', 'unread-fail-r228', 'perf-r213', 'compact-width-r215', 'compact-autoheight-r229', 'compact-focus-r230', 'perf-r216', 'perf-r217', 'achieve-lite-r218', 'time-label-r219', 'idle-active-r220', 'done-clear-r222', 'gack-pos-r223', 'dsh-official-r224', 'whale-back-r225', 'hooks-order-r232', 'corner-dock-r231', 'reading-ready-r233', 'pin-unread-r234', 'workspace-env-r235', 'esc-corner-r236', 'standby-capsule-r237', 'intent-opt-r238', 'compact-row-r239', 'no-head-r240', 'foot-slim-r241', 'standby-perf-r242', 'workspace-label-r243', 'provider-icons-r245', 'current-done-r248', 'client-perf-r244', 'rail-perf-r249', 'full-perf-r250', 'workspace-perf-r251', 'workspace-colors-r252', 'run-metrics-r253', 'run-data-accuracy-r254', 'foot-display-r255', 'anim-alive-r255', 'panel-scope-r256', 'lite-spin-r257', 'view-tab-r258', 'foot-actions-r259', 'foot-legend-r260', 'icon-rotate', 'menu-more-r262', 'run-pager-spark-r263', 'run-waiting-r264', 'compact-anim-r265', 'rail-tick-r267', 'anim-restart-persist', 'foot-runbar-eff', 'drag-smooth', 'foot-aggregate']

const rows = []
let failed = 0

// 单组硬超时（第183轮，工程评审）：以前没有计时器，一组挂死会把整轮测试拖到天亮。
// 默认 300s；provider-icon 最慢实测 52s，300s 给了约 6 倍余量。
const GROUP_TIMEOUT_MS = Number(process.env.PITWALL_TEST_TIMEOUT_MS || 300000)

function run(name) {
  return new Promise((resolve) => {
    const started = Date.now()
    const child = spawn(NODE, [path.join(ROOT, 'test', name + '.mjs')], { cwd: ROOT, windowsHide: true })
    let text = ''
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      try { child.kill('SIGKILL') } catch (_) {}
    }, GROUP_TIMEOUT_MS)
    child.stdout.on('data', (d) => { text += d.toString() })
    child.stderr.on('data', (d) => { text += d.toString() })
    child.on('close', (code) => {
      clearTimeout(timer)
      const ms = Date.now() - started
      let ok = code === 0 && timedOut !== true
      // 断言条数直接从各组输出里数 ✓ —— 可复现，不靠人记
      const pass = (text.match(/✓/g) || []).length
      const failN = (text.match(/✗/g) || []).length
      let tail = text.trim().split(/\r?\n/).slice(-2).join(' / ').slice(0, 110)
      if (timedOut === true) tail = '超时 ' + GROUP_TIMEOUT_MS + 'ms 被杀 | ' + tail
      // 工程评审（第 180 轮）：光看退出码 = 空测试也能绿。最低限度是 0 条断言判红；
      // 有的组（如 preview）确实只有 1 条「整页生成」验收，不能一刀切要求 2 条。
      if (ok && pass < 1) {
        ok = false
        tail = '断言只有 0 条 | ' + tail
      }
      // ✗ 是测试自己声明的失败，不能因为进程 exit 0 就忽略（R191 测试评审伪造组实测）。
      if (ok && failN > 0) {
        ok = false
        tail = '断言失败 ' + failN + ' 条 | ' + tail
      }
      if (!ok) failed += 1
      // 红了的组要把完整输出落盘。以前只留末两行，而 Node 未捕获异常那两行
      // 恰好是「空行 + Node.js v24.21.0」——真正的堆栈被扔了，只能靠猜。
      // （2026-12-07 就这样被一个 run-loader 偶发红卡了一轮。）
      if (!ok) {
        const dump = path.join(ROOT, 'test', '.fail-' + name + '.log')
        try {
          writeFileSync(dump, text, 'utf8')
          tail = tail + ' | 全文：test/.fail-' + name + '.log'
        } catch (_) {}
      }
      rows.push({ name, ok, ms, pass, failN, tail })
      resolve()
    })
  })
}

const t0 = Date.now()
for (const n of FAST) await run(n)
const tFast = Date.now() - t0
const t1 = Date.now()
// 并发上限 2：这台海光 C86 同时起 4 个 chromium 会超时，产生假红（已实测）
// 2026-11-28：这里曾写成 3，导致端口冲突（EADDRINUSE 127.0.0.1:8966）——
// 表现是「某几组 0 断言 + Node 未捕获异常退出」，单跑却全绿，极具误导性。
const LIMIT = 2
const queue = SLOW.slice()
const workers = Array.from({ length: Math.min(LIMIT, queue.length) }, async () => {
  while (queue.length > 0) {
    const name = queue.shift()
    await run(name)
  }
})
await Promise.all(workers)
const tSlow = Date.now() - t1
const total = Date.now() - t0

// 按声明顺序打印，别让并行打乱可读性
const order = FAST.concat(SLOW)
rows.sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name))

console.log('测试'.padEnd(14), '结果'.padEnd(6), '耗时'.padEnd(9), '断言'.padEnd(9), '末行')
for (const r of rows) {
  console.log(r.name.padEnd(14), (r.ok ? '✅' : '❌').padEnd(6), (r.ms + 'ms').padEnd(9), (r.pass + '✓' + (r.failN ? ' ' + r.failN + '✗' : '')).padEnd(9), r.tail)
}
console.log('')
const totalPass = rows.reduce((a, r) => a + r.pass, 0)
// 落盘：doc-health 会拿这个数字核对文档是否过期
try {
  writeFileSync(path.join(ROOT, 'test', 'last-run.json'), JSON.stringify({
    at: new Date().toISOString(),
    groups: rows.length,
    pass: totalPass,
    perGroup: rows.map((r) => ({ name: r.name, pass: r.pass, ok: r.ok })),
  }, null, 2))
} catch (e) { console.log('（落盘失败，不影响测试结果）', String(e).slice(0, 80)) }
// ⚠ 谁写谁负责（第 92 轮，工程十审坚持的方案）。
// 这一步原来在 ship.ps1 的 ②b，裸在 Step 外面 —— 他实测：
//   「gen-test-table 失败 → 退出码 1 → build-toc 把 LASTEXITCODE 覆盖成 0
//    → Step 拦不住 → 包带着旧表打出来 → finalize 在打包之后又修好树
//    → ship exit=0 +『发版完成 ✅』→ 绿着发出一个文档过期的包，连红都没有。」
// 根因是「last-run.json 由 test-all 写，派生的表却由别人重生」。
// 现在 test-all 自己落完盘就把表重生 —— 逻辑上闭合，函数上不留洞。
try {
  execFileSync(process.execPath, [path.join(ROOT, 'tools', 'gen-test-table.mjs')], { stdio: 'pipe', cwd: ROOT, windowsHide: true })
  execFileSync(process.execPath, [path.join(ROOT, 'tools', 'build-toc.mjs')], { stdio: 'pipe', cwd: ROOT, windowsHide: true })
} catch (e) {
  // 不吞：说清楚它会以什么形式暴露（doc-health 会红），但不改测试的退出码
  console.log('（重生测试清单失败，doc-health 会报这一条）', String(e).slice(0, 80))
}
console.log('断言合计 ' + totalPass + ' 条')
console.log('快组 ' + tFast + 'ms（顺序） / 慢组 ' + tSlow + 'ms（并行） / 合计 ' + total + 'ms')
console.log(failed === 0 ? `全部 ${rows.length} 组通过 ✅` : `有 ${failed} 组失败 ❌`)
process.exit(failed === 0 ? 0 : 1)
