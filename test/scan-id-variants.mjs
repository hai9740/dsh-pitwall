// 第183轮（工程评审：scanLogs idVariants）：会话表 id 与磁盘目录名可能差 session- 前缀。
// 以前 `only[s.name]` 直接比对，带前缀的目录会被当成历史目录跳过，状态永远不更新。
// 这里用真 scanLogs 跑两种方向：表里无前缀 / 目录有前缀，以及反过来。
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { zstdCompressSync } from 'node:zlib'
import { __internals } from '../index.js'

const { scanLogs } = __internals

let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? ' — ' + detail : ''))
}

const frame = (obj) => zstdCompressSync(Buffer.from(JSON.stringify(obj) + '\n', 'utf8'))
const logBytes = frame({ kind: 'turn/end', data: { reason: { kind: 'completed' } } })

const home = await mkdtemp(join(tmpdir(), 'pitwall-scanid-'))
const UUID = '1af06829-312a-437b-a02d-7faebddc9196'
const PREFIXED = 'session-' + UUID

try {
  // ① 目录名带 session-，会话表 key 不带
  await mkdir(join(home, 'sessions', '--D-work--', PREFIXED), { recursive: true })
  await writeFile(join(home, 'sessions', '--D-work--', PREFIXED, 'session.v4.jsonl.zstd'), logBytes)
  const memo1 = new Map()
  const got1 = await scanLogs(home, memo1, { [UUID]: {} })
  check('① 表里无前缀、目录有前缀 → 能扫到（不再漏）', got1[UUID] !== undefined, Object.keys(got1).join(',') || '空')
  check('① 结果 key 用会话表里的 id（无前缀）', got1[UUID] !== undefined && got1[PREFIXED] === undefined, Object.keys(got1).join(',') || '空')
  check('① 解出的状态是真的 completed', got1[UUID] !== undefined && got1[UUID].verify.lastEnd === 'completed',
    got1[UUID] === undefined ? '无结果' : String(got1[UUID].verify.lastEnd))

  // ② 目录名不带前缀，会话表 key 带
  await mkdir(join(home, 'sessions', '--D-work--', UUID), { recursive: true })
  await writeFile(join(home, 'sessions', '--D-work--', UUID, 'session.v4.jsonl.zstd'), logBytes)
  const memo2 = new Map()
  const got2 = await scanLogs(home, memo2, { [PREFIXED]: {} })
  check('② 表里有前缀、目录无前缀 → 能扫到', got2[PREFIXED] !== undefined, Object.keys(got2).join(',') || '空')
  check('② 结果 key 用会话表里的 id（带前缀）', got2[PREFIXED] !== undefined && got2[UUID] === undefined, Object.keys(got2).join(',') || '空')

  // ③ 不在会话表里的历史目录绝不读
  const memo3 = new Map()
  const got3 = await scanLogs(home, memo3, { 'other-id': {} })
  check('③ 只扫会话表里的 id，历史目录不读', Object.keys(got3).length === 0 && memo3.size === 0,
    `result=${Object.keys(got3).length} memo=${memo3.size}`)

  // ④ 非法的 key 不参与扫描（路径穿越的同一入口）
  const memo4 = new Map()
  const got4 = await scanLogs(home, memo4, { '../../evil': {} })
  check('④ 非法 id 被忽略', Object.keys(got4).length === 0 && memo4.size === 0,
    `result=${Object.keys(got4).length} memo=${memo4.size}`)
} finally {
  await rm(home, { recursive: true, force: true })
}

console.log(failed === 0 ? '\n扫描 id 变体全过 ✅' : `\n有 ${failed} 项不正确`)
process.exit(failed === 0 ? 0 : 1)
