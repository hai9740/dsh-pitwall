// 一键收尾：先刷目录（doc-health 在 test-all 里查目录），再跑测试、生成清单、体检
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const NODE = process.execPath
const quick = process.argv.indexOf('--quick') >= 0
const steps = [
  ['刷新文档目录', 'build-toc.mjs'],
  ['测试全跑', 'test-all.mjs'],
  ['生成测试清单', 'gen-test-table.mjs'],
  ['交付一致性', 'check-delivery.mjs'],
  ['文档体检', '../test/doc-health.mjs'],
]

let failed = 0
for (const [name, file] of steps) {
  // --quick：跳过最慢的测试全跑，只收尾文档（改文档时用，实测省 55 秒）
  if (quick && file === 'test-all.mjs') { console.log('⏭  测试全跑   （--quick 跳过）'); continue }
  const started = Date.now()
  const r = spawnSync(NODE, [path.join(HERE, file)], { cwd: path.join(HERE, '..'), encoding: 'utf8' })
  const ms = Date.now() - started
  const ok = r.status === 0
  if (!ok) failed += 1
  const out = ((r.stdout || '') + (r.stderr || '')).trim().split(/\r?\n/).filter(Boolean)
  const bad = out.filter((l) => l.indexOf('❌') >= 0 || l.indexOf('✗') >= 0).slice(0, 1)[0] || ''
  const tail = bad || out.slice(-1)[0] || ''
  console.log((ok ? '✅' : '❌') + ' ' + name.padEnd(8) + ' ' + String(ms).padStart(6) + 'ms  ' + tail.slice(0, 80))
}
console.log('')
console.log(failed === 0 ? '一键收尾全部通过 ✅' : '有 ' + failed + ' 步失败 ❌')
process.exit(failed === 0 ? 0 : 1)
