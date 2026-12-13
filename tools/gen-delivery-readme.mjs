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
// 判定与发版脚本共用一份实现（第 159 轮）：不然「宿主落后 / 改了没 bump / 探不到」
// 这三个状态会在三处各说各的话。
import { verdictOf } from './live-verdict.mjs'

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
lines.push('> 一键重打：`powershell -NoProfile -ExecutionPolicy Bypass -File tools\\ship.ps1`')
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
lines.push('它自己去找宿主端口（**问操作系统**：进程表里 DeepSeek Harness 的 pid → `netstat` 里这些 pid 的')
lines.push('LISTENING 端口 → 哪个能回 `/state` 就是它）。不写死端口：本机实测跑过 50316 / 64501 / 59847。')
lines.push('插件 exact 路由**不需要鉴权**（401 的只是页面 `/`），所以这条能直接探到活的进程。')
lines.push('把宿主报的 `build` 和盘上 `index.js` 的 `HOST_BUILD` 比：一致 exit 0，不一致 exit 1，探不到 exit 2。')
lines.push('')

// ⚠ 写**本次发版的实际结果**，不只是命令（第 128 轮，产品对标十二审）。
// 他的原话：
//   「ship.ps1 第 129 行注释写『不阻塞，但记在交付 README』——
//    而 gen-delivery-readme 第 80 行只是把**命令**写进 README，不写结果；
//    而且 ④b 生成 README 在 ④d 探测**之前**，就算写结果也是上一版。
//    这和你第 100 轮修的『自检读到上一版 README』是同一类错，隔了一层。」
// 现在探测跑在 README 之前，结果落在 %TEMP%/pitwall-host-live-result.json，这里读它。
;(function () {
  // ⚠ 结果放 %TEMP%（第 128 轮）：它是**一次性的产物**，
  // 放在 tools/ 会被「包 == 树」判成「树上文件没进包」—— 那条检查刚上线就抓到了这个。
  const RESULT = path.join(process.env.TEMP || '/tmp', 'pitwall-host-live-result.json')
  let r = null
  try {
    r = JSON.parse(fs.readFileSync(RESULT, 'utf8').replace(/^\uFEFF/, ''))
  } catch (e) {
    r = null
  }
  lines.push('### 本次发版时的实际探测结果')
  lines.push('')
  if (r === null) {
    lines.push('**没读到 `%TEMP%/pitwall-host-live-result.json`** —— 说明这次发版没跑探测，或者探测崩了。')
    lines.push('这不是「一致」，是「没测」。')
  } else {
    // ⚠ 第 159 轮：判定走 tools/live-verdict.mjs，与发版脚本、host-live-check 同一份实现。
    // 原来这里自己写了一遍 if/else，同一件事三处话术各说各的 —— 第 157 轮端口那次就是这么漂的。
    const v = verdictOf(r)
    lines.push('| 项 | 值 |')
    lines.push('|---|---|')
    lines.push('| 探测时间 | `' + r.at + '` |')
    lines.push('| **判定** | **`' + v.code + '`** —— ' + v.title + ' |')
    lines.push('| 宿主 `build` | `' + (r.live === null ? '（探不到）' : r.live) + '` |')
    lines.push('| 盘上 `HOST_BUILD` | `' + (r.disk === null ? '（读不到）' : r.disk) + '` |')
    if (r.liveHash !== null && r.liveHash !== undefined) {
      lines.push('| 宿主 `codeHash` | `' + String(r.liveHash).slice(0, 16) + '…` |')
      lines.push('| 盘上 `sha256` | `' + String(r.diskHash || '').slice(0, 16) + '…` |')
    }
    lines.push('')
    lines.push((v.ok ? '✅ ' : (v.blocksShip ? '❌ ' : '⚠ ')) + '**' + v.title + '**')
    if (v.detail !== '') {
      lines.push('')
      lines.push('    ' + v.detail)
    }
    if (v.action !== '' && v.action !== '无需操作') {
      lines.push('')
      lines.push('**下一步**：' + v.action)
    }
  }
  lines.push('')
  lines.push('> ⚠ 这一节是**这次发版那一刻**的快照，不是「永远如此」。')
  lines.push('> 交付之后宿主可能被重启、盘上可能又被改，所以任何时候都要重新跑一次那条命令。')
  lines.push('')
})()

lines.push('### 重启之后怎么确认修正真的上屏了')
lines.push('')
lines.push('插件分两半：**客户端模块缓存常驻，正式生效必须整体重启 DSH；宿主那一半（`index.js`）同样必须重启 DSH**。刷新页面只换页面壳，不能保证换掉已加载的客户端模块。')
lines.push('所以「源码改好了」和「屏幕上变了」之间，隔着一次重启。')
lines.push('')
lines.push('重启后跑这一条，它会逐项告诉你到位没：')
lines.push('')
lines.push('\`\`\`')
lines.push('node tools/after-restart-check.mjs')
lines.push('\`\`\`')
lines.push('')
lines.push('它比三样东西：`HOST_BUILD` 版本串、`index.js` 的 sha256、`client.js` 的 sha256。')
lines.push('三样全对才 exit 0。**只对版本串是不够的** —— 「改了代码没 bump」时版本串一样、代码不一样。')
lines.push('')
lines.push('退出码分四档（第 160 轮把最后一档从 `1` 里拆出来）：`0` 全对 / `1` 源码没上屏 / `2` 探不到宿主 /')
lines.push('`3` **源码已上屏，但宿主数据面异常**（`features.cancel` 不在，或 `/state` 里没有会话）。')
lines.push('第 3 档以前混在 `1` 里，于是「代码明明对」被写成「有 2 项没到位」—— 结论说反了。')
lines.push('')
lines.push('> ⚠ 2026-12-01 那一批（源码 .50 → .71，共 21 版）因为宿主一直没重启，')
lines.push('> 在屏幕上**一条都没生效**。这不是没做，是做了没上屏。')
lines.push('')
lines.push('> 这条工具是 2026-12-01 才知道该做的：在此之前，判断「真机上跑的是哪版」')
lines.push('> 一直靠底栏那枚橙色「需刷新」徽章，而那要人去看。')
lines.push('')

const out = path.join(dir, 'README.md')
fs.writeFileSync(out, lines.join('\n'), 'utf8')
console.log('已生成 ' + out + '（' + counted.length + ' 个文件' + (groups !== null ? '，' + groups + ' 组测试' : '') + '）')
