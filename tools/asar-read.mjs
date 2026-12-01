// 最小可用 asar 读取器：列目录 / 抽单文件 / 读版本号。零依赖。
// 用法：
//   node rev11-asar.mjs list  <asar> <前缀>
//   node rev11-asar.mjs cat   <asar> <内部路径>
//   node rev11-asar.mjs stat  <asar> <内部路径>
import { open, readFile } from 'node:fs/promises'

const [, , cmd, asarPath, arg] = process.argv

async function readHeader(p) {
  const fh = await open(p, 'r')
  try {
    const b = Buffer.alloc(16)
    await fh.read(b, 0, 16, 0)
    const headerPickleSize = b.readUInt32LE(4)
    const jsonLen = b.readUInt32LE(12)
    const jb = Buffer.alloc(jsonLen)
    await fh.read(jb, 0, jsonLen, 16)
    return { header: JSON.parse(jb.toString('utf8')), dataStart: 8 + headerPickleSize }
  } finally { await fh.close() }
}

function walk(node, prefix, out, wantDirs) {
  for (const [name, v] of Object.entries(node.files || {})) {
    const p = prefix + '/' + name
    if (v.files) { if (wantDirs) out.push(p + '/'); walk(v, p, out, wantDirs) }
    else if (!wantDirs) out.push(p + '  ' + v.size + '  @' + v.offset)
  }
}

const { header, dataStart } = await readHeader(asarPath)
if (cmd === 'list') {
  const out = []
  const node = arg ? (function find(n, parts) {
    if (!parts.length) return n
    return n.files && n.files[parts[0]] ? find(n.files[parts[0]], parts.slice(1)) : null
  })(header, arg.split('/').filter(Boolean)) : header
  if (!node) { console.log('NOT FOUND'); process.exit(2) }
  walk(node, arg ? '/' + arg.replace(/^\/+|\/+$/g, '') : '', out, false)
  console.log(out.slice(0, 200).join('\n'))
  console.log('total files under prefix: ' + out.length)
} else {
  const parts = arg.split('/').filter(Boolean)
  let n = header
  for (const part of parts) { if (!n.files || !n.files[part]) { console.log('NOT FOUND'); process.exit(2) } n = n.files[part] }
  if (cmd === 'stat') { console.log(JSON.stringify({ size: n.size, offset: n.offset, executable: n.executable }, null, 2)) }
  else {
    const fh = await open(asarPath, 'r')
    try {
      const b = Buffer.alloc(n.size)
      await fh.read(b, 0, n.size, dataStart + Number(n.offset))
      process.stdout.write(b)
    } finally { await fh.close() }
  }
}
