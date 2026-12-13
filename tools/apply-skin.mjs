// 把皮肤 CSS 灌进插件真身 client.js（幂等：反复跑只替换标记之间的内容）
//
//   node tools/skin-biotech.mjs   # 先出皮肤 CSS
//   node tools/apply-skin.mjs     # 再灌进 client.js
//
// 标记：client.js 的 CSS 模板里
//   /* ══════ SKIN:BEGIN ══════ */  ……  /* ══════ SKIN:END ══════ */
// 第一次跑会自动在 CSS 模板的收尾反引号前插入空标记对。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const P = path.join(here, '..')
const CLIENT = path.join(P, 'client.js')
const CSS_IN = process.env.SKIN_CSS || path.join(P, '..', '_shots', 'skin-biotech.css')
const BEGIN = '/* ══════ SKIN:BEGIN ══════ */'
const END = '/* ══════ SKIN:END ══════ */'

let css = fs.readFileSync(CSS_IN, 'utf8')
// CSS 会被塞进模板字符串：反引号与 ${ 必须转义，否则整段 JS 崩掉
css = css.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${')
css = css.split('\n').map((l) => (l.trim() === '' ? '' : l)).join('\n').trim()

let src = fs.readFileSync(CLIENT, 'utf8')

const hasBegin = src.includes(BEGIN)
if (!hasBegin) {
  // 找 CSS 模板的收尾：最后一个「单独一行只有反引号」的位置
  const lines = src.split('\n')
  let endIdx = -1
  for (let i = 0; i < lines.length; i += 1) {
    if (/^\s*`\s*$/.test(lines[i]) && lines.slice(0, i).some((l) => l.includes('const CSS = `'))) {
      endIdx = i
      break
    }
  }
  if (endIdx < 0) throw new Error('找不到 const CSS 模板的收尾反引号')
  lines.splice(endIdx, 0, '', BEGIN, END)
  src = lines.join('\n')
  console.log('已在 client.js 的 CSS 模板里插入标记对（位置：第 ' + (endIdx + 1) + ' 行前）')
}

const b = src.indexOf(BEGIN)
const e = src.indexOf(END)
if (b < 0 || e < 0 || e < b) throw new Error('标记不成对，检查 client.js')
// R191 工程评审：只取第一对会静默留下第二份旧皮肤。标记必须全文件唯一。
const beginCount = src.split(BEGIN).length - 1
const endCount = src.split(END).length - 1
if (beginCount !== 1 || endCount !== 1) {
  throw new Error('标记不唯一：BEGIN=' + beginCount + ' END=' + endCount + '，拒绝替换')
}

const before = src.slice(0, b + BEGIN.length)
const after = src.slice(e)
const next = before + '\n' + css + '\n' + after

if (next === src) {
  console.log('皮肤已是最新，client.js 未改动')
} else {
  const backup = CLIENT + '.bak-skin'
  if (!fs.existsSync(backup)) fs.writeFileSync(backup, src, 'utf8')
  fs.writeFileSync(CLIENT, next, 'utf8')
  const delta = next.length - src.length
  console.log('已写入 client.js：皮肤 ' + css.length + 'B，文件 ' + (delta >= 0 ? '+' : '') + delta + 'B')
  console.log('备份（仅第一次）：' + backup)
}
