// 活宿主探测：现在**内存里跑的那份**到底是什么构建？
//
// 为什么需要它（第 108 轮，产品对标十一审）：
//   我从第 20 轮起一直说「拿不到带 token 的页面，所以屏上验不了」。
//   他实测：
//     GET http://127.0.0.1:50316/plugin/dsh-pitwall/state
//     → {"at":1796104933124,"build":"2026-12-01.12",…}
//   这条插件 exact 路由**不需要鉴权**（401 的是页面 `/`，不是插件路由）。
//   而这条事实我 2026-11-17 就记进过记忆：页面 index 要鉴权，插件 exact 路由可直接探。
//   「我把一次 401 当成了整条路封死，而这个判断从没再验证过一次。」
//
// 它的价值不在「发现一次不一致」，在于：
//   · 每次都跑 —— 不靠人记得去看徽章；
//   · 会自动变绿 —— 重启后它自己过；
//   · 失败就是失败 —— 那是一条真实存在的缺陷（内存比盘旧），不是环境问题。
//
// 用法：
//   node tools/host-live-check.mjs            # 人类可读
//   node tools/host-live-check.mjs --json     # 机器可读
// 退出码：0 = 一致；1 = 不一致（需重启）；2 = 探不到（DSH 没跑 / 端口不对）
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const PORT = process.env.PITWALL_PORT || '50316'
const URL_STATE = 'http://127.0.0.1:' + PORT + '/plugin/dsh-pitwall/state'
const AS_JSON = process.argv.indexOf('--json') >= 0

// 盘上源码的 HOST_BUILD（不写死，读文件）
let disk = null
try {
  const src = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8')
  const m = /HOST_BUILD = '([^']+)'/.exec(src)
  disk = m === null ? null : m[1]
} catch (e) {
  disk = null
}

// 活宿主
let live = null
let err = ''
try {
  const res = await fetch(URL_STATE, { // 25 秒不是随手取的：ship 里 test-all（30 组、约 3 分钟）刚跑完，
    // 整机还在收尾，宿主响应会慢。8 秒实测会 timeout。
    signal: AbortSignal.timeout(25000) })
  if (!res.ok) {
    err = 'HTTP ' + res.status
  } else {
    live = await res.json()
  }
} catch (e) {
  err = String(e && e.message ? e.message : e).slice(0, 120)
}

const same = live !== null && disk !== null && live.build === disk
const out = {
  at: new Date().toISOString(),
  port: PORT,
  live: live === null ? null : live.build,
  disk,
  same,
  error: err,
}

if (AS_JSON) {
  console.log(JSON.stringify(out, null, 2))
} else {
  console.log('活宿主探测（这条路由不需要鉴权）')
  console.log('  地址：' + URL_STATE)
  if (live === null) {
    console.log('  宿主：探不到（' + (err === '' ? '未知' : err) + '）')
  } else {
    const ageMs = typeof live.at === 'number' ? Date.now() - live.at : null
    console.log('  宿主：' + live.build + (ageMs !== null ? '（数据 ' + Math.round(ageMs / 1000) + ' 秒前）' : ''))
  }
  console.log('  源码：' + (disk === null ? '读不到 index.js 的 HOST_BUILD' : disk))
  console.log('')
  if (same) console.log('  ✅ 内存里跑的就是盘上这份代码')
  else if (live === null) console.log('  ⚠ 探不到宿主（DSH 没跑，或者端口不是 ' + PORT + '）')
  else console.log('  ❌ 宿主 ' + live.build + ' ≠ 源码 ' + disk + ' —— 内存比盘旧，需要重启 DSH')
}

process.exit(same ? 0 : (live === null ? 2 : 1))
