// doc-health 变异测试：每项检查各弄坏一次，确认都会红，然后还原
import fs from 'node:fs'
import { spawnSync } from 'node:child_process'

const ROOT = 'D:/Documents/deepseek-harness/default-workspace/dsh-pitwall-src/'
const DOC = ROOT + 'docs/SKIN-BIOTECH.md'
const running = []

function runHealth() {
  const r = spawnSync(process.execPath, [ROOT + 'tools/doc-health.mjs'], { encoding: 'utf8' })
  const out = (r.stdout || '') + (r.stderr || '')
  const lastCheck = out.split(/\r?\n/).filter((l) => l.indexOf('✗') === 0).slice(-1)[0] || ''
  return { ok: r.status === 0, lastCheck }
}

const docBak = fs.readFileSync(DOC, 'utf8')

function mutate(name, fn) {
  const before = runHealth()
  if (!before.ok) { running.push({ name, verdict: '前置就红（跳过）' }); return }
  fn()
  const after = runHealth()
  fs.writeFileSync(DOC, docBak, 'utf8')
  const restored = runHealth()
  running.push({
    name,
    verdict: !after.ok ? '✅ 被拦住' : '❌ 没拦住',
    detail: (after.lastCheck || '').slice(0, 60),
    restored: restored.ok,
  })
}

// 1) 断号：把「一百四十四」改成「一百四十六」
mutate('章节断号（144→146）', () => {
  const s = fs.readFileSync(DOC, 'utf8')
  fs.writeFileSync(DOC, s.replace('## 一百四十四、断言数闭环自查', '## 一百四十六、断言数闭环自查'), 'utf8')
})

// 2) 重号：把「一百四十三」改成「一百四十二」
mutate('章节重号（143→142）', () => {
  const s = fs.readFileSync(DOC, 'utf8')
  fs.writeFileSync(DOC, s.replace('## 一百四十三、断言统计补全', '## 一百四十二、断言统计补全'), 'utf8')
})

// 3) 目录与正文不等：删掉一条目录项
mutate('目录少一条', () => {
  const lines = fs.readFileSync(DOC, 'utf8').split(/\r?\n/)
  const i = lines.findIndex((l) => /^- 一百四十三、/.test(l))
  if (i >= 0) lines.splice(i, 1)
  fs.writeFileSync(DOC, lines.join('\r\n'), 'utf8')
})

// 4) 文档断言数写错
mutate('断言数写成 999', () => {
  const s = fs.readFileSync(DOC, 'utf8')
  const m = s.match(/断言\s*\d+\s*条/g)
  const last = m[m.length - 1]
  fs.writeFileSync(DOC, s.replace(new RegExp(last.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?!.*断言\\s*\\d+\\s*条)'), '断言 999 条'), 'utf8')
})

// 5) 把非浏览器组伪装成浏览器组
const META = ROOT + 'test/meta.mjs'
const metaBak = fs.readFileSync(META, 'utf8')
mutate('浏览器组数变 7', () => {
  fs.writeFileSync(META, metaBak.replace("import fs from 'node:fs'", "import fs from 'node:fs'\n// playwright-core\n"), 'utf8')
})
fs.writeFileSync(META, metaBak, 'utf8')

for (const r of running) {
  console.log(r.name.padEnd(22), r.verdict.padEnd(10), (r.detail || '') + (r.restored === false ? '  ⚠还原后仍红' : ''))
}
const allCaught = running.every((r) => r.verdict.indexOf('✅') === 0)
const finalOk = runHealth().ok
console.log('')
console.log('还原后 doc-health:', finalOk ? '✅ 通过' : '❌ 仍红')
process.exit(allCaught && finalOk ? 0 : 1)
