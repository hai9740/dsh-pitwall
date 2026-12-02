// 在 asar 里按文件内容搜索（只扫给定路径正则命中的文件）
// 用法: node tools/asar-grep.mjs <asar> <路径正则> <内容正则> [--max N]
import { open } from 'node:fs/promises'

const [, , asarPath, pathRe, contentRe, ...rest] = process.argv
if (!asarPath || !pathRe || !contentRe) {
  console.log('用法: node tools/asar-grep.mjs <asar> <路径正则> <内容正则> [--max N]')
  process.exit(2)
}
const maxIdx = rest.indexOf('--max')
const MAX = maxIdx >= 0 ? Number(rest[maxIdx + 1]) : 40
const pre = new RegExp(pathRe, 'i')
const cre = new RegExp(contentRe, 'i')

const fh = await open(asarPath, 'r')
try {
  const b = Buffer.alloc(16)
  await fh.read(b, 0, 16, 0)
  const headerPickleSize = b.readUInt32LE(4)
  const jsonLen = b.readUInt32LE(12)
  const jb = Buffer.alloc(jsonLen)
  await fh.read(jb, 0, jsonLen, 16)
  const header = JSON.parse(jb.toString('utf8'))
  const dataStart = 8 + headerPickleSize

  const files = []
  const walk = (node, prefix) => {
    for (const [name, v] of Object.entries(node.files || {})) {
      const p = prefix + '/' + name
      if (v.files) walk(v, p)
      else if (pre.test(p)) files.push({ p, size: v.size, offset: v.offset })
    }
  }
  walk(header, '')

  let hits = 0
  for (const f of files) {
    if (hits >= MAX) break
    if (f.size > 4 * 1024 * 1024) continue
    const buf = Buffer.alloc(f.size)
    await fh.read(buf, 0, f.size, dataStart + Number(f.offset))
    const text = buf.toString('utf8')
    if (!cre.test(text)) continue
    const lines = text.split('\n')
    for (let i = 0; i < lines.length; i += 1) {
      if (cre.test(lines[i])) {
        console.log(f.p + ':' + (i + 1) + '  ' + lines[i].trim().slice(0, 200))
        hits += 1
        if (hits >= MAX) break
      }
    }
  }
  console.log('--- 扫了 ' + files.length + ' 个候选文件，命中 ' + hits + ' 行 ---')
} finally {
  await fh.close()
}
