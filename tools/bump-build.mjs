// 把 BUILD / HOST_BUILD 更新为今天（同一天再跑就递增尾号）
// 为什么需要：两端一致性由 test/host.mjs 守着，但「及时性」没有机制——
// BUILD 停在几天前的话，「需刷新」提示对真正的模块更新就感知不到。
import fs from 'node:fs'

const ROOT = new URL('../', import.meta.url)
const CLIENT = new URL('client.js', ROOT)
const HOST = new URL('index.js', ROOT)

const pad = (n) => (n < 10 ? '0' + n : String(n))
const d = new Date()
const today = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())

const clientSrc = fs.readFileSync(CLIENT, 'utf8')
const hostSrc = fs.readFileSync(HOST, 'utf8')

const cm = /const BUILD = '([^']+)'/.exec(clientSrc)
const hm = /const HOST_BUILD = '([^']+)'/.exec(hostSrc)
if (cm === null || hm === null) {
  console.error('找不到 BUILD / HOST_BUILD 常量')
  process.exit(1)
}

const cur = cm[1]
const [curDate, curSeqRaw] = cur.split('.')
const curSeq = Number(curSeqRaw) || 0

// 同一天就递增尾号，跨天从 .01 开始
const nextSeq = curDate === today ? curSeq + 1 : 1
const next = today + '.' + pad(nextSeq)

if (cur === next) {
  console.log('构建号已是今天的最新：' + cur)
  process.exit(0)
}

fs.writeFileSync(CLIENT, clientSrc.split("const BUILD = '" + cur + "'").join("const BUILD = '" + next + "'"), 'utf8')
fs.writeFileSync(HOST, hostSrc.split("const HOST_BUILD = '" + hm[1] + "'").join("const HOST_BUILD = '" + next + "'"), 'utf8')
console.log('构建号：' + cur + ' → ' + next)

// 回读确认（脚本写文件后必须验，node --check 通过不代表改对了）
const after = /const BUILD = '([^']+)'/.exec(fs.readFileSync(CLIENT, 'utf8'))
const afterHost = /const HOST_BUILD = '([^']+)'/.exec(fs.readFileSync(HOST, 'utf8'))
if (after === null || after[1] !== next) { console.error('client.js 回读不一致：' + (after ? after[1] : 'null')); process.exit(1) }
if (afterHost === null || afterHost[1] !== next) { console.error('index.js 回读不一致：' + (afterHost ? afterHost[1] : 'null')); process.exit(1) }
console.log('回读确认：两端都是 ' + next)
