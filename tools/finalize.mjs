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
  // ⚠ 「交付一致性」（check-delivery）**不在这里**（第 137 轮）。
  // 它验的是「交付目录里的回退包和源码树一致」，而包必须等 finalize 跑完
  // （finalize 会改 docs/SKIN-BIOTECH.md）才能打 —— 放这儿就是循环依赖：
  //   先检查包 → 包还没打 → 报「回退包过期」→ 而打完包又不检查了。
  // 现在由 ship.ps1 在「打完包 + 更新 sha256」之后调用它。
  // 顺序：finalize（改树）→ 打包 → sha256 → check-delivery → 功能自检。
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
