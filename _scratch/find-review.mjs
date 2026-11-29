import { readFileSync } from 'node:fs'
import { zstdDecompressSync } from 'node:zlib'

const FILE = process.argv[2]
const NEEDLES = (process.argv[3] || '态势板|最薄的可用控制台|赢三输一|四维').split('|')
const buf = readFileSync(FILE)
const MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd])
let rest = buf
let frames = 0
const parts = []
while (rest.length > 4) {
  let out
  try {
    out = zstdDecompressSync(rest)
  } catch (e) {
    console.log('stop: frame error at', rest.length, String(e.message).slice(0, 80))
    break
  }
  parts.push(out)
  frames++
  const next = rest.indexOf(MAGIC, 4)
  if (next < 0) break
  rest = rest.subarray(next)
}
const text = Buffer.concat(parts).toString('utf8')
console.log('frames', frames, 'chars', text.length)
const lines = text.split('\n')
for (const n of NEEDLES) {
  const idx = []
  for (let i = 0; i < lines.length; i++) if (lines[i].includes(n)) idx.push(i)
  console.log(`\n### ${n}: ${idx.length} hits`)
  for (const i of idx.slice(-4)) {
    console.log('--- line', i)
    console.log(lines[i].slice(0, 2000))
  }
}
