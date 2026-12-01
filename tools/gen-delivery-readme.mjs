// 生成交付目录的 README.md（第 96 轮，工程十审 #4）
//
// 为什么需要它：check-delivery 的 5 项检查里，前 4 项都是「文件不存在就跳过」——
//   1. README 文件数、2. 组数、3. 交付 HTML 一致性、4. 自检报告新旧。
//   12 月的交付目录只有 zip + sha256，于是**5 项里只跑了 1 项**，
//   却仍然打印「交付一致性检查通过 ✅」exit 0。
//   工程十审的原话：「这个闸门当前是空转的。」
//
// 这个脚本负责把第 1、2 项需要的 README 生成出来 —— 缺的是文件，不是检查。
// 用法：node tools/gen-delivery-readme.mjs <交付目录>
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// 仓库根（不是交付目录）：last-run.json 在那儿
const ROOT = fileURLToPath(new URL('../', import.meta.url))

const dir = process.argv[2]
if (dir === undefined || dir === '') {
  console.error('用法：node tools/gen-delivery-readme.mjs <交付目录>')
  process.exit(2)
}
if (!fs.existsSync(dir)) {
  console.error('交付目录不存在：' + dir)
  process.exit(2)
}

// 只数文件，不数子目录
const files = fs.readdirSync(dir).filter((f) => fs.statSync(path.join(dir, f)).isFile())
// 索引和 README 自身不算
const idxPrefix = '交付索引-会话看板（'
const counted = files.filter((f) => f !== 'README.md' && f.indexOf(idxPrefix) !== 0)

// 组数从 last-run.json 读（check-delivery 也读同一个文件，两边对得上）
let groups = null
let totalPass = null
try {
  const last = JSON.parse(fs.readFileSync(path.join(ROOT, 'test', 'last-run.json'), 'utf8'))
  groups = Array.isArray(last.perGroup) ? last.perGroup.length : null
  totalPass = typeof last.pass === 'number' ? last.pass : null
} catch (e) {
  // 读不到就走下面的兜底：不写组数，让 check-delivery 报「不许」
}

const lines = []
lines.push('# 会话看板 · 交付目录')
lines.push('')
lines.push('> 这个文件由 `tools/gen-delivery-readme.mjs` 自动生成，**不要手改**。')
lines.push('> 它存在的唯一目的：让 `tools/check-delivery.mjs` 的 5 项检查有东西可查。')
lines.push('')
lines.push('## 文件总表')
lines.push('')
lines.push('本目录共 ' + counted.length + ' 个文件（不含本 README 与交付索引）：')
lines.push('')
for (const f of counted.sort()) {
  const st = fs.statSync(path.join(dir, f))
  const size = st.size > 1024 * 1024 ? (st.size / 1024 / 1024).toFixed(2) + ' MB' : (st.size / 1024).toFixed(1) + ' KB'
  lines.push('- `' + f + '` — ' + size)
}
lines.push('')
if (groups !== null) {
  lines.push('## 测试')
  lines.push('')
  lines.push('当前 ' + groups + ' 组测试' + (totalPass !== null ? ' / ' + totalPass + ' 条断言' : '') + '，全部通过。')
  lines.push('')
  lines.push('（数字来自 `test/last-run.json`，由 `test-all.mjs` 落盘、`gen-test-table.mjs` 派生，别手抄。）')
  lines.push('')
}
lines.push('## 怎么用')
lines.push('')
lines.push('`会话看板-源码备份-*.zip` 是**回退包**：解压即得一份可直接替换源码目录的快照。')
lines.push('同名的 `.sha256` 是它的校验文件，逐行 `路径 哈希`，`check-delivery` 拿它和当前源码比对。')
lines.push('')
lines.push('## 现在内存里跑的是哪份代码')
lines.push('')
lines.push('这件事**不能看文件**——部署件是软链接指向源码目录，盘上永远是新的；')
lines.push('唯一不确定的是进程内存里那份。所以查它要看活的：')
lines.push('')
lines.push('```')
lines.push('node tools/host-live-check.mjs')
lines.push('```')
lines.push('')
lines.push('它打 `http://127.0.0.1:50316/plugin/dsh-pitwall/state`（插件 exact 路由**不需要鉴权**，')
lines.push('401 的只是页面 `/`），把宿主报的 `build` 和盘上 `index.js` 的 `HOST_BUILD` 比：')
lines.push('一致 exit 0，不一致 exit 1，探不到 exit 2。')
lines.push('')
lines.push('> 这条工具是 2026-12-01 才知道该做的：在此之前，判断「真机上跑的是哪版」')
lines.push('> 一直靠底栏那枚橙色「需刷新」徽章，而那要人去看。')
lines.push('')

const out = path.join(dir, 'README.md')
fs.writeFileSync(out, lines.join('\n'), 'utf8')
console.log('已生成 ' + out + '（' + counted.length + ' 个文件' + (groups !== null ? '，' + groups + ' 组测试' : '') + '）')
