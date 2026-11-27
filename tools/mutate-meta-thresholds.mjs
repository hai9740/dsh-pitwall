// 逐条验证 meta 的 5 条阈值断言：每处改坏 → 跑 meta → 应红 → 还原
import fs from 'node:fs'
import { spawnSync } from 'node:child_process'

const ROOT = 'D:/Documents/deepseek-harness/default-workspace/dsh-pitwall-src/'
const C = ROOT + 'client.js'
const bak = fs.readFileSync(C, 'utf8')

function meta() {
  const r = spawnSync(process.execPath, [ROOT + 'test/meta.mjs'], { encoding: 'utf8' })
  const out = ((r.stdout || '') + (r.stderr || '')).split(/\r?\n/).filter((l) => l.indexOf('✗') === 0)
  return { ok: r.status === 0, msg: (out.slice(-1)[0] || '').slice(0, 70) }
}

const rows = []
function mutate(name, from, to) {
  if (bak.indexOf(from) < 0) { rows.push({ name, verdict: '锚点缺失' }); return }
  fs.writeFileSync(C, bak.replace(from, to), 'utf8')
  const after = meta()
  fs.writeFileSync(C, bak, 'utf8')
  rows.push({ name, verdict: after.ok ? '❌ 没拦住' : '✅ 拦住', detail: after.msg })
}

mutate('分批步长 10→11', 'const MORE_BATCH = 10', 'const MORE_BATCH = 11')
mutate('待办分级 3→4', "needCount >= 3 ? '2' : needCount > 0 ? '1'", "needCount >= 4 ? '2' : needCount > 0 ? '1'")
mutate('默认行数 10→11', 'const MAX_ROWS = 10', 'const MAX_ROWS = 11')
mutate('窄档宽度 264→270', 'const COMPACT_W = 264', 'const COMPACT_W = 270')
mutate(
  'stateMap 取舍放宽',
  'if (total > 0 || entry.failed || entry.plan || entry.ctx !== null || entry.todos !== null) map.set(id, entry)',
  'if (true) map.set(id, entry)'
)
mutate(
  '皮肤规则去掉 :not()',
  '[data-skin="cyber"]:not([data-skin="biotech"]) .${PREFIX}-row[data-phase="fail"]{',
  '[data-skin="cyber"] .${PREFIX}-row[data-phase="fail"]{'
)

for (const r of rows) console.log(r.name.padEnd(22), (r.verdict || '').padEnd(10), r.detail || '')
const caught = rows.filter((r) => r.verdict === '✅ 拦住').length
const finalOk = meta().ok
console.log('')
console.log(caught + '/' + rows.length + ' 条被拦住；还原后 meta:', finalOk ? '✅ 通过' : '❌ 仍红')
process.exit(caught === rows.length && finalOk ? 0 : 1)
