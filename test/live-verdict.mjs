// 活宿主探测的判定（第 159 轮）：五种状态各有各的话，只有一种会拦发版。
//
// 为什么值得单独测：这东西的全部价值在**措辞和归属**上 —— 同一份探测结果，
//   「宿主没重启」（发版常态，不该报警）
//   「改了代码没 bump」（真缺陷，必须拦住）
//   「探不到宿主」（没测，不是不一致）
// 以前被压成同一句「发版完成（但有一条检查没生效）」，于是说了几十次也没人再看。
// 措辞错了，等于判定错了。
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { verdictOf, VERDICT_CODES } from '../tools/live-verdict.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? ' — ' + detail : ''))
}

// host-live-check.mjs --json 的真实输出形状（字段照抄，值换成夹具）。
// ⚠ port 写 null 不是偷懒：`test/port-map.mjs` 会把 `port: 数字` 当成「这个文件要监听这个端口」，
//   而这里只是一个 JSON 夹具、根本不开端口。写成数字等于往端口地图上撒一个假声明。
const probe = (o) => Object.assign({
  at: '2026-12-07T14:00:00.000Z',
  port: null,
  how: '问操作系统的 TCP 表（PID 12936）',
  live: '2026-12-07.18',
  disk: '2026-12-07.18',
  liveHash: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  diskHash: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  hashSame: true,
  buildSame: true,
  same: true,
  exact: true,
  error: '',
  clientHashSame: true,
}, o || {})

/* ── ① 每个判定码都能被到达（且没有一个是孤儿） ─────────────────── */
const fixtures = {
  verified: probe(),
  // 代码哈希一致、版本串不一致 = 自相矛盾（第 160 轮补的第六种）
  inconsistent: probe({ buildSame: false, live: '2026-12-01.01' }),
  'changed-without-bump': probe({ same: false, hashSame: false, liveHash: 'BBBB', diskHash: 'AAAA' }),
  'needs-restart': probe({ same: false, hashSame: false, buildSame: false, live: '2026-12-07.08' }),
  unreachable: probe({ live: null, same: false, error: 'fetch failed' }),
  'no-result': null,
}
const got = new Set(Object.keys(fixtures).map((k) => verdictOf(fixtures[k]).code))
check('六个判定码都能被到达（没有死分支）',
  VERDICT_CODES.every((c) => got.has(c)) && got.size === VERDICT_CODES.length,
  [...got].join(','))
check('夹具的名字就是它该判出来的码（防止夹具写歪了还以为在测）',
  Object.keys(fixtures).every((k) => verdictOf(fixtures[k]).code === k),
  Object.keys(fixtures).filter((k) => verdictOf(fixtures[k]).code !== k).join(',') || '全对')

/* ── ② 只有「改了没 bump」会拦发版 ────────────────────────────── */
const blocked = VERDICT_CODES.map((c) => [c, verdictOf(fixtures[c === 'verified' ? 'verified' : c])])
  .filter(([, v]) => v.blocksShip).map(([c]) => c)
check('五种状态里只有 changed-without-bump 会拦住发版（重启能解的不许拦）',
  blocked.length === 1 && blocked[0] === 'changed-without-bump', '[' + blocked.join(',') + ']')

/* ── ③ 每种状态的话得说到点上 ────────────────────────────────── */
const vVerified = verdictOf(probe())
check('verified：只认哈希，不冒充「浏览器那份也验了」',
  vVerified.ok === true && /codeHash/.test(vVerified.detail) && /浏览器/.test(vVerified.detail), vVerified.title)

const vBuildOnly = verdictOf(probe({ exact: false, liveHash: null, hashSame: false }))
check('宿主不报 codeHash 时，必须明说「只证明了版本串」（不许算成哈希验证）',
  vBuildOnly.ok === true && /只证明了版本串/.test(vBuildOnly.title + vBuildOnly.detail), vBuildOnly.title)

const vRestart = verdictOf(probe({ same: false, hashSame: false, buildSame: false, live: '2026-12-07.08', disk: '2026-12-07.18' }))
check('needs-restart：说出「发版时必然成立」，别让人以为是自己弄坏了',
  /必然/.test(vRestart.detail) && vRestart.blocksShip === false, vRestart.detail.slice(0, 40) + '…')
check('needs-restart：把宿主和盘上两个 build 都念出来（不然没法判断落后多少）',
  /2026-12-07\.08/.test(vRestart.detail) && /2026-12-07\.18/.test(vRestart.detail), '')

const vBump = verdictOf(probe({ same: false, hashSame: false, liveHash: 'BBBBBBBB', diskHash: 'AAAAAAAA' }))
check('changed-without-bump：说清「重启也解不掉」（否则会被当环境问题放过去）',
  /重启也解不掉/.test(vBump.detail), vBump.detail.slice(0, 30) + '…')
check('changed-without-bump：给出下一步（先 bump 再重启）',
  /bump/.test(vBump.action) && /重启/.test(vBump.action), vBump.action)

const vUnreach = verdictOf(probe({ live: null, same: false, how: '没找到监听端口', error: 'ECONNREFUSED' }))
check('unreachable：把「探不到」与「不一致」分开说',
  /没测/.test(vUnreach.detail) && /没找到监听端口/.test(vUnreach.detail) && /ECONNREFUSED/.test(vUnreach.detail),
  vUnreach.detail.slice(0, 40) + '…')

const vNone = verdictOf(null)
check('no-result：没跑探测时说「没测」，不许当成一致',
  /没测/.test(vNone.detail) && vNone.ok === false, vNone.title)

check('每条都有非空 title 与 detail（README 直接把它们印出去，空话等于没说）',
  VERDICT_CODES.every((c) => {
    const v = verdictOf(fixtures[c])
    return v.title.length > 4 && v.detail.length > 10
  }), '')

/* ── ④ 三个消费方用的是同一份实现，不是各写一遍 ────────────────── */
const ship = fs.readFileSync(ROOT + 'tools/ship.ps1', 'utf8')
const readme = fs.readFileSync(ROOT + 'tools/gen-delivery-readme.mjs', 'utf8')
const hl = fs.readFileSync(ROOT + 'tools/host-live-check.mjs', 'utf8')

check('ship.ps1 读的是 verdict 字段，不再按退出码猜',
  /\.verdict/.test(ship) && /liveVerdictCode/.test(ship), '')
check('ship.ps1 里那句含糊的「有一条检查没生效」已经没了',
  ship.indexOf('但有一条检查没生效') < 0, '')
check('ship.ps1 遇到会拦发版的判定就 throw（不是打印一行了事）',
  /blocksShip[\s\S]{0,80}throw/.test(ship), '')
check('交付 README 也从 live-verdict 取判定（不是自己再写一遍 if/else）',
  /from '\.\/live-verdict\.mjs'/.test(readme) && /verdictOf\(r\)/.test(readme), '')
check('host-live-check 把 verdict 一起写进 --json（消费方才有得读）',
  /out\.verdict = verdictOf\(out\)/.test(hl), '')
// 第 160 轮：退出码是第二个「结论」。它以前按 `same`（只看哈希）自己算一遍，
// 于是「哈希一致、版本串不同」被判成 inconsistent（ok:false）却 exit 0 ——
// 同一个文件里两套结论各说各的。现在只许听 verdict。
check('host-live-check 的退出码也只信 verdict（不许再自己按 same 算一遍）',
  /process\.exit\([A-Z]+\.ok \?/.test(hl) && !/process\.exit\(same \?/.test(hl),
  (hl.match(/process\.exit\([^\n]*/) || [''])[0])

console.log('')
if (failed > 0) {
  console.log('有 ' + failed + ' 项失败 ❌')
  process.exit(1)
}
console.log('活宿主判定：五种状态分得清、只有真缺陷才拦发版 ✅')
process.exit(0)
