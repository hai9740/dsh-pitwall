// 一把跑完所有测试：node tools/test-all.mjs
// 纯 node 的几组顺序跑（本来就快）；需要 playwright/chromium 的三组**并行**跑
// （它们各自起自己的浏览器与端口，互不干扰，串行纯属浪费）。
import { spawn } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const NODE = process.execPath

const FAST = ['doc-health', 'meta', 'dock', 'smoke', 'host', 'robust', 'preview', 'jitter', 'audit', 'events', 'host-cancel']
const SLOW = ['cyber', 'regression', 'visual-skins', 'acceptance', 'collapsed-rail', 'export-periods', 'search-prefix', 'skin-cycle', 'dock-reset', 'key-nav', 'esc-priority', 'copy-title', 'review-fixes', 'events-ui', 'actions', 'visibility-scan']

const rows = []
let failed = 0

function run(name) {
  return new Promise((resolve) => {
    const started = Date.now()
    const child = spawn(NODE, [path.join(ROOT, 'test', name + '.mjs')], { cwd: ROOT })
    let text = ''
    child.stdout.on('data', (d) => { text += d.toString() })
    child.stderr.on('data', (d) => { text += d.toString() })
    child.on('close', (code) => {
      const ms = Date.now() - started
      const ok = code === 0
      if (!ok) failed += 1
      // 断言条数直接从各组输出里数 ✓ —— 可复现，不靠人记
      const pass = (text.match(/✓/g) || []).length
      const failN = (text.match(/✗/g) || []).length
      rows.push({ name, ok, ms, pass, failN, tail: text.trim().split(/\r?\n/).slice(-2).join(' / ').slice(0, 110) })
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
console.log('断言合计 ' + totalPass + ' 条')
console.log('快组 ' + tFast + 'ms（顺序） / 慢组 ' + tSlow + 'ms（并行） / 合计 ' + total + 'ms')
console.log(failed === 0 ? `全部 ${rows.length} 组通过 ✅` : `有 ${failed} 组失败 ❌`)
process.exit(failed === 0 ? 0 : 1)
