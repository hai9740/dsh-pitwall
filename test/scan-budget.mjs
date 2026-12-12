// 第181轮（对抗性评审 P1）：投影缓存扫描的 80 份预算必须逐轮推进，不是永久截断。
// 起因：评审认为 scanFiles 只读前 80 个，第 81 个以后永远不读。
// 用真函数 scanCacheDir 建 120 个投影文件跑两轮：第一轮记 80，第二轮记 120。
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { scanCacheDir } from '../index.js'

let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : ''))
}

const dir = await mkdtemp(join(tmpdir(), 'pitwall-scan-'))
try {
  for (let i = 0; i < 120; i += 1) {
    await writeFile(join(dir, 's' + i + '.json'), JSON.stringify({
      record: { rows: { tokenUsage: { val: { totalTokens: 1000 + i } }, sessionListMetadata: { val: { blank: false } } } },
    }), 'utf8')
  }
  const memo = new Map()
  const first = await scanCacheDir(dir, memo, 80)
  check('第一轮只读 80 份', memo.size === 80, `memo=${memo.size} result=${Object.keys(first).length}`)
  const second = await scanCacheDir(dir, memo, 80)
  check('第二轮继续读到 120 份（不是永久截断）', memo.size === 120, `memo=${memo.size} result=${Object.keys(second).length}`)
  const third = await scanCacheDir(dir, memo, 80)
  check('第三轮全部命中缓存、不再读盘', memo.size === 120 && Object.keys(third).length === 120, `memo=${memo.size} result=${Object.keys(third).length}`)
} finally {
  await rm(dir, { recursive: true, force: true })
}

console.log(failed === 0 ? '\n扫描预算逐轮推进 ✅' : `\n有 ${failed} 项不正确`)
process.exit(failed === 0 ? 0 : 1)
