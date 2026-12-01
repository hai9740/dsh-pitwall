// 给技能文档加一份目录：扫描所有 ## 标题，插在开头块之后
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
// ⚠ fileURLToPath，不是 pathname（第 86 轮，工程八审）：
// pathname 不做 URL 解码 —— 中文变成 %E5%B7%A5…、~ 变成 %7E，fs 必然 ENOENT。
// 交付包正好解到 E:\工作DSH\数智化\（中文路径），一撞就崩。
const F = fileURLToPath(new URL('../docs/SKIN-BIOTECH.md', import.meta.url))
const src = fs.readFileSync(F, 'utf8')
const lines = src.split(/\r?\n/)

const heads = []
for (let i = 0; i < lines.length; i += 1) {
  const m = /^##\s+(.+)$/.exec(lines[i])
  if (m && m[1].trim() !== '目录') heads.push({ line: i, text: m[1].trim() })
}

// 已有目录就先删掉，避免重复
const oldStart = lines.findIndex((l) => l.trim() === '<!-- TOC:BEGIN -->')
const oldEnd = lines.findIndex((l) => l.trim() === '<!-- TOC:END -->')
// ⚠ 标记半损必须报错，不许静默追加（第 125 轮，工程十二审实测）。
// 他的原话：
//   「残留一个，不是幂等问题，是『坏一次就永远坏』：标记半损（只剩 BEGIN 或只剩 END）时
//    不进删除分支，会永久留下 2 个 BEGIN / 2 个「## 目录」/ +881 字节，
//    之后每次跑都稳定在这个错尺寸上。我实测 doc-health 对它报
//    ✓ 目录 17 条 = 正文 17 节 · 文档健康检查通过 ✅ exit 0 ——
//    因为它只数第一个 BEGIN..END 之间、且把「## 目录」排除掉，所以看不出来。
//    修一行就够：BEGIN/END 不配对就报错 exit 1。」
//
// 「坏一次就永远坏」比「每次坏一点」更坏：前者的尺寸稳定，所以任何
// 「连续两次跑结果一致」的幂等检查都会放它过。
const hasBegin = oldStart >= 0
const hasEnd = oldEnd >= 0
if (hasBegin !== hasEnd || (hasBegin && hasEnd && oldEnd < oldStart)) {
  console.error('✗ TOC 标记半损，拒绝继续：')
  console.error('  BEGIN 在 ' + (hasBegin ? '第 ' + (oldStart + 1) + ' 行' : '（缺失）'))
  console.error('  END   在 ' + (hasEnd ? '第 ' + (oldEnd + 1) + ' 行' : '（缺失）'))
  console.error('  这会永久留下重复目录块，而且 doc-health 看不出来（它只数第一个 BEGIN..END）。')
  console.error('  请手工修：把多余的 <!-- TOC:BEGIN --> 或 <!-- TOC:END --> 删掉，只留一对。')
  process.exit(1)
}
if (hasBegin && hasEnd) {
  // ⚠ 把 END 后面那一行空行也一起删（第 101 轮，工程十一审实测）。
  // 不删的话：下面 toc 末尾那个空串会在每次重写时留下一行空行，
  // 而这里只删到 END —— 于是每跑一次文档 +2 字节（CRLF），build-toc 不幂等。
  // 实测 run0→run3 是 177884 → 177890。
  // 每次 ship 会跑两遍（test-all 一遍、finalize 一遍），每发一版胖 4 字节，
  // 而且包里的 docs 永远比树上的少一遍。
  let end = oldEnd
  if (lines[end + 1] !== undefined && lines[end + 1].trim() === '') end += 1
  lines.splice(oldStart, end - oldStart + 1)
}

const toc = ['<!-- TOC:BEGIN -->', '## 目录', '']
for (const h of heads) {
  // 「一、xxx」这种编号开头，取编号做锚点文字
  const num = /^([一二三四五六七八九十百]+)[、.]/.exec(h.text)
  const label = num ? num[1] : ''
  toc.push('- ' + h.text)
}
toc.push('', '<!-- TOC:END -->', '')

// 插在第一个 --- 分隔线之后（开头的说明块下面）
const anchor = lines.findIndex((l) => l.trim() === '---')
const at = anchor >= 0 ? anchor + 1 : 1
lines.splice(at, 0, ...toc)

fs.writeFileSync(F, lines.join('\r\n'), 'utf8')
console.log('已写目录：', heads.length, '节，插在行', at + 1)
