// 回归巩固：故意改坏三处，确认对应测试会红；全部还原后再跑全套
import fs from 'node:fs'
import { spawnSync } from 'node:child_process'

const SRC = 'D:/Documents/deepseek-harness/default-workspace/dsh-pitwall-src'
const C = SRC + '/client.js'
const NODE = process.execPath
const backup = fs.readFileSync(C, 'utf8')
const results = []

function runTest(file) {
  const r = spawnSync(NODE, [SRC + '/test/' + file], { cwd: SRC, encoding: 'utf8' })
  const text = (r.stdout || '') + (r.stderr || '')
  return { ok: r.status === 0, tail: text.trim().split(/\r?\n/).slice(-1)[0] || '' }
}

function mutate(name, from, to, testFile, expectFail) {
  const before = fs.readFileSync(C, 'utf8')
  if (before.indexOf(from) < 0) {
    results.push({ name, verdict: '锚点缺失', detail: from.slice(0, 30) })
    return
  }
  fs.writeFileSync(C, before.replace(from, to), 'utf8')
  const r = runTest(testFile)
  fs.writeFileSync(C, backup, 'utf8')
  const caught = expectFail ? r.ok === false : r.ok === true
  results.push({ name, verdict: caught ? '✅ 被拦住' : '❌ 没拦住', detail: testFile + ' → ' + r.tail.slice(0, 50) })
}

// A 卡住阈值 90s → 95s（dock 断言 95s→slow 应挂）
mutate('卡住阈值 90000→95000', 'const STALL_MS = 90000', 'const STALL_MS = 95000', 'dock.mjs', true)

// B 皮肤规则去掉 :not()（meta 第 39 项应挂）
mutate(
  '皮肤规则去掉 :not()',
  '[data-skin="cyber"]:not([data-skin="biotech"]) .${PREFIX}-row[data-phase="fail"]{',
  '[data-skin="cyber"] .${PREFIX}-row[data-phase="fail"]{',
  'meta.mjs', true
)

// C 90 秒判定放宽到 120 秒（smoke 9b6 应挂）
mutate(
  '90 秒判定放宽到 120 秒',
  'row.waitMs <= 90000',
  'row.waitMs <= 120000',
  'smoke.mjs', true
)

// 全部还原后跑全套
const final = spawnSync(NODE, [SRC + '/tools/test-all.mjs'], { cwd: SRC, encoding: 'utf8' })
const finalOk = final.status === 0

for (const r of results) console.log(r.name.padEnd(24), r.verdict.padEnd(10), r.detail)
console.log('')
console.log('还原后全套:', finalOk ? '✅ 12 组通过' : '❌ 有失败')
const allCaught = results.every((r) => r.verdict.indexOf('✅') === 0)
process.exit(allCaught && finalOk ? 0 : 1)
