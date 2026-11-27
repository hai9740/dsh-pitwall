// 文档健康自查的测试入口：转发到 tools/doc-health.mjs（test-all 按 test/<name>.mjs 找文件）
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const tool = path.join(here, '..', 'tools', 'doc-health.mjs')
const r = spawnSync(process.execPath, [tool], { encoding: 'utf8' })
process.stdout.write(r.stdout || '')
process.stderr.write(r.stderr || '')
process.exit(r.status === null ? 1 : r.status)
