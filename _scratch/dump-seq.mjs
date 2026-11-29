import { readFileSync, writeFileSync } from 'node:fs'
import { zstdDecompressSync } from 'node:zlib'

const FILE = process.argv[2]
const SEQS = (process.argv[3] || '').split(',').map(Number)
const OUT = process.argv[4]
const buf = readFileSync(FILE)
const MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd])
let rest = buf
const parts = []
while (rest.length > 4) {
  let out
  try { out = zstdDecompressSync(rest) } catch { break }
  parts.push(out)
  const next = rest.indexOf(MAGIC, 4)
  if (next < 0) break
  rest = rest.subarray(next)
}
const text = Buffer.concat(parts).toString('utf8')
const lines = text.split('\n')
const picked = []
for (const line of lines) {
  if (!line.startsWith('{"type"')) continue
  let rec
  try { rec = JSON.parse(line) } catch { continue }
  if (!SEQS.includes(rec.seq)) continue
  const d = rec.data || {}
  const bits = []
  const walk = (o) => {
    if (o === null || o === undefined) return
    if (typeof o === 'string') { if (o.length > 20) bits.push(o); return }
    if (Array.isArray(o)) { o.forEach(walk); return }
    if (typeof o === 'object') {
      if (typeof o.text === 'string' && o.text.length > 20) bits.push(o.text)
      else if (typeof o.arguments === 'string' && o.arguments.length > 20) bits.push(o.arguments)
      else Object.values(o).forEach(walk)
    }
  }
  walk(d)
  picked.push({ seq: rec.seq, type: rec.type, bits })
}
writeFileSync(OUT, picked.map((p) => `### seq ${p.seq} ${p.type}\n` + p.bits.join('\n---\n')).join('\n\n'), 'utf8')
console.log('wrote', OUT, 'records', picked.length, 'chars', picked.reduce((n, p) => n + p.bits.join('').length, 0))
