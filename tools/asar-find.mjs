// 在 asar 里按文件名搜索（asar-read 的 list 只打前 200 条，会漏）
// 用法: node tools/asar-find.mjs <asar> <正则> [--dirs]
import { open } from 'node:fs/promises'

const [, , asarPath, pattern, ...rest] = process.argv
if (!asarPath || !pattern) {
  console.log('用法: node tools/asar-find.mjs <asar> <正则> [--dirs]')
  process.exit(2)
}
const onlyDirs = rest.indexOf('--dirs') >= 0
const re = new RegExp(pattern, 'i')

const fh = await open(asarPath, 'r')
try {
  const b = Buffer.alloc(16)
  await fh.read(b, 0, 16, 0)
  const headerPickleSize = b.readUInt32LE(4)
  const jsonLen = b.readUInt32LE(12)
  const jb = Buffer.alloc(jsonLen)
  await fh.read(jb, 0, jsonLen, 16)
  const header = JSON.parse(jb.toString('utf8'))

  const out = []
  const walk = (node, prefix) => {
    for (const [name, v] of Object.entries(node.files || {})) {
      const p = prefix + '/' + name
      if (v.files) {
        if (onlyDirs && re.test(p)) out.push(p + '/')
        walk(v, p)
      } else if (!onlyDirs && re.test(p)) {
        out.push(p + '  ' + v.size + '  @' + v.offset)
      }
    }
  }
  walk(header, '')
  console.log(out.slice(0, 120).join('\n'))
  console.log('--- 命中 ' + out.length + ' 条 ---')
} finally {
  await fh.close()
}
