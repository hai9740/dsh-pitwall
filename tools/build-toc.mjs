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
if (oldStart >= 0 && oldEnd > oldStart) {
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
