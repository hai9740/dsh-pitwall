// 活宿主探测：宿主进程和盘上是不是同一份代码？
//
// ⚠ 两个哈希的语义**不一样**，别写成「两边都是内存里跑的」（第 147 轮）：
//   · codeHash（index.js 自己）：模块加载时算的，代表【进程内存里正在执行的 index.js】。
//   · clientHash（client.js 的快照）：index.js 在**加载那一刻读盘**算的 client.js sha256，
//     代表【宿主启动时看到的 client.js】，不是浏览器此刻执行的那份。
//     浏览器 artifact 走 Web GUI 的 bundle（package.json 的 dsh.client.platform=web），
//     不在本工具的 3 条 HTTP 路由里，本工具也读不到浏览器 DOM。
//   · 所以 clientHash 相同 ⇒ 宿主启动时的 client.js = 现在盘上的；
//     它**不能单独证明**浏览器此刻执行的就是这份。要确认浏览器版本，
//     看面板顶部有无「宿主 X / 本页 Y」错配提示（client.js 的 buildMismatch），
//     或开发者工具里 .dsh-pitwall-node 的 data-build。
//   真机第 147 轮实测：宿主 build=.06、盘上=.02、面板**无**错配提示
//   ⇒ 浏览器与宿主同版（都是 .06），clientHash 当代理成立——但这是真机证据撑的，
//     不是工具自己证明的。工具只报告它能量到的，推断链写清楚由人判断。
//
// 为什么需要它（第 108 轮，产品对标十一审）：
//   我从第 20 轮起一直说「拿不到带 token 的页面，所以屏上验不了」。
//   他实测：
//     GET http://127.0.0.1:<DSH 端口>/plugin/dsh-pitwall/state
//     → {"at":1796104933124,"build":"2026-12-01.12",…}
//   这条插件 exact 路由**不需要鉴权**（401 的是页面 `/`，不是插件路由）。
//   而这条事实我 2026-11-17 就记进过记忆：页面 index 要鉴权，插件 exact 路由可直接探。
//   「我把一次 401 当成了整条路封死，而这个判断从没再验证过一次。」
//   ⚠ 端口别写死（第 141 轮）：本机实测跑过 50316 / 64501 / 59847。
//     端口怎么找见 tools/ds-port.mjs —— 问操作系统，不靠扫。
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
import crypto from 'node:crypto'
// ⚠ 端口发现是**共享实现**（第 141 轮）：tools/ds-port.mjs。
// 原来 host-live-check.mjs 和 asar-manifest.mjs 各抄了一份，
// 我修了前者的「暴力扫 50000-65535、每口 120ms」，后者原样留着 ——
// 于是同一份 ship 输出里两条相邻检查结论相反：
//   「⚠ 宿主与盘不一致（需重启）」 vs 「build null（探不到：fetch failed）」。
// 不是其中一个写错了，是同一件事有两份实现、我只改了一份。
import { discoverPort } from './ds-port.mjs'
// 判定抽成纯函数（第 159 轮）：发版脚本与交付 README 用同一套话术，
// 不再各自把「宿主落后 / 改了没 bump / 探不到」压成一句「不一致」。
import { verdictOf } from './live-verdict.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const FOUND = await discoverPort()
const PORT = FOUND.port
const URL_STATE = PORT === null ? null : 'http://127.0.0.1:' + PORT + '/plugin/dsh-pitwall/state'
const AS_JSON = process.argv.indexOf('--json') >= 0

// 盘上源码的 HOST_BUILD + sha256（不写死，读文件）
let disk = null
let diskHash = null
let diskClientHash = null
try {
  const src = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8')
  const m = /HOST_BUILD = '([^']+)'/.exec(src)
  disk = m === null ? null : m[1]
  // 盘上 index.js 的 sha256（第 126 轮）：宿主会在 /state 里报一个
  // 「加载时算出的 codeHash」，两个比才是真的「同一份代码」。
  diskHash = crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, 'index.js'))).digest('hex').toUpperCase()
  // ⚠ client.js 也要算（第 135 轮）：第 134 轮宿主已经报 clientHash 了，但工具还没用 ——
  // 工程十三审的原话：「『改了代码没 bump』这个最常见的状态，**在客户端那一半仍然是假绿**。」
  diskClientHash = crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, 'client.js'))).digest('hex').toUpperCase()
} catch (e) {
  disk = null
}

// 活宿主
let live = null
let err = ''
try {
  if (URL_STATE === null) throw new Error(FOUND.how)
  const res = await fetch(URL_STATE, {
    // ⚠ 第 141 轮：从 25 秒改成 75 秒。
    // 实测冷启动 /state 要 **59142ms**（热态 19ms）。25 秒连一次冷启动都等不完，
    // 于是 ship 里那条「内存与盘一致」在宿主刚重启时**必然**降级成 exit 2「没法判断」，
    // 而 exit 2 被 ship.ps1 当「这不等于不一致」静默放过 —— 漏报。
    // 宁可等 75 秒，也不要一个看起来正常、实际没验的结果。
    signal: AbortSignal.timeout(75000),
  })
  if (!res.ok) {
    err = 'HTTP ' + res.status
  } else {
    live = await res.json()
  }
} catch (e) {
  err = String(e && e.message ? e.message : e).slice(0, 120)
}

// 判据从「版本串相同」改成「源码哈希相同」（第 126 轮，产品对标十二审）。
// 他的实测：
//   「版本串相同、代码不同 → 照样 ✅ exit 0。
//    根因：比的是自报版本串，而版本串只在 bump-build 时变。
//    『改了代码没 bump』是开发中最常见的状态，那时它就是假绿。」
// 现在宿主多报一个 codeHash（加载时算一次，之后不变），拿它和盘上 sha256 比。
// 老宿主不报 codeHash 时退回版本串比对，但文案要说清楚它只证明了版本串一致。
// ⚠ 宿主自己说算不出哈希时，要明说，不能当成「老宿主」静默退回（第 134 轮）。
const liveHashError = live !== null && typeof live.codeHashError === 'string' ? live.codeHashError : null
const liveHash = live !== null && typeof live.codeHash === 'string' ? live.codeHash : null
// 客户端那一半的哈希（第 135 轮）
const liveClientHash = live !== null && typeof live.clientHash === 'string' ? live.clientHash : null
const buildSame = live !== null && disk !== null && live.build === disk
const hashSame = liveHash !== null && diskHash !== null && liveHash === diskHash
// ⚠ 两边都要对上（第 135 轮）：只比 index.js 时，client.js 改了不 bump 仍然假绿。
const clientHashSame = liveClientHash !== null && diskClientHash !== null && liveClientHash === diskClientHash
// 宿主不报 clientHash（老版本）时，这一条不参与判定，但文案要说清楚。
const clientChecked = liveClientHash !== null
const same = liveHash !== null ? (hashSame && (clientChecked ? clientHashSame : true)) : buildSame
const out = {
  at: new Date().toISOString(),
  port: PORT,
  // ⚠ 端口来源也写进结果（第 141 轮）：以前 README 只会说「DSH 没跑，或端口不是 50316」，
  // 把「我没找到它在哪」和「它没起」说成同一句话。带上 how，README 才能说清是哪种。
  how: FOUND.how,
  live: live === null ? null : live.build,
  disk,
  liveHash,
  diskHash,
  hashSame,
  buildSame,
  same,
  exact: liveHash !== null,
  error: err,
}
// 判定（第 159 轮）：退出码只说「过没过」，这里说「是哪一种」。
// `--json` 的消费方（ship.ps1 / gen-delivery-readme.mjs）都读这个字段，别自己再判一遍。
out.verdict = verdictOf(out)

if (AS_JSON) {
  console.log(JSON.stringify(out, null, 2))
} else {
  console.log('活宿主探测（这条路由不需要鉴权）')
  console.log('  地址：' + (URL_STATE === null ? '（没找到端口，没发请求）' : URL_STATE))
  console.log('  端口来源：' + FOUND.how)
  if (live === null) {
    console.log('  宿主：探不到（' + (err === '' ? '未知' : err) + '）')
  } else {
    const ageMs = typeof live.at === 'number' ? Date.now() - live.at : null
    console.log('  宿主：' + live.build + (ageMs !== null ? '（数据 ' + Math.round(ageMs / 1000) + ' 秒前）' : ''))
    console.log('  codeHash：' + (liveHash === null
      ? (liveHashError !== null ? '**本宿主算不出源码哈希**（' + liveHashError + '），只能比版本串' : '（这个宿主版本不报，只能比版本串）')
      : String(liveHash).slice(0, 16) + '…'))
  }
  console.log('  源码：' + (disk === null ? '读不到 index.js 的 HOST_BUILD' : disk))
  console.log('  盘上 sha：' + (diskHash === null ? '读不到' : String(diskHash).slice(0, 16) + '…'))
  // 客户端那一半（第 135 轮）：只比 index.js 时，client.js 改了不 bump 仍然假绿。
  // ⚠ 第 141 轮：宿主根本没连上时，不能说「这个宿主版本不报」——
  //    那是把「没问到」说成「问了但对方没有」，是漏报方向的谎。
  console.log('  clientHash：' + (live === null
    ? '（宿主没连上，客户端那一半没验）'
    : (liveClientHash === null
      ? '（这个宿主版本不报，客户端那一半没验）'
      : String(liveClientHash).slice(0, 16) + '…')))
  console.log('  盘上 client sha：' + (diskClientHash === null ? '读不到' : String(diskClientHash).slice(0, 16) + '…'))
  console.log('')
  if (live === null) console.log('  ⚠ 探不到宿主 —— ' + FOUND.how + (err !== '' && err !== FOUND.how ? '；请求报错：' + err : ''))
  else if (same) {
    console.log(liveHash !== null
      ? ('  ✅ 源码哈希和盘上一致：index.js 进程的 codeHash 对上（这是内存里正在跑的那份）'
        + (clientChecked
          ? '；client.js 的 clientHash 也对上（这是宿主**启动时读盘**的快照 = 盘上这份，不等于浏览器此刻执行的那份——浏览器版本看面板有无「宿主 X / 本页 Y」错配提示）'
          : '；客户端那一半这个宿主不报 clientHash，没验'))
      : '  ✅ 版本串一致（这个宿主版本不报 codeHash，所以只证明了版本串，没证明是同一份代码）')
  } else if (buildSame && hashSame && clientChecked && !clientHashSame) {
    // 版本串一样、index.js 一样，只有 client.js 不同（第 135 轮）。
    // 这就是工程十三审实测的那个洞：「client.js 加一行注释、不动 BUILD、不动 index.js
    //   → 改之前 exit=0；改之后 exit=0」。现在它红了，但文案要说对原因。
    console.log('  ❌ **客户端代码不同** —— index.js 一样、BUILD 一样，但 client.js 变了')
    console.log('     内存 ' + String(liveClientHash).slice(0, 16) + '…  ≠  盘上 ' + String(diskClientHash).slice(0, 16) + '…')
    console.log('     这就是「改了代码没 bump」在客户端那一半的表现。')
  } else if (liveHash !== null && !hashSame && buildSame) {
    console.log('  ❌ 版本串一样但源码不同 —— 改了代码没 bump，或者内存里是旧版')
    console.log('     内存 ' + String(liveHash).slice(0, 16) + '…  ≠  盘上 ' + String(diskHash).slice(0, 16) + '…')
  } else {
    console.log('  ❌ 宿主 ' + live.build + ' ≠ 源码 ' + disk + ' —— 内存比盘旧，需要重启 DSH')
  }
  // 判定那一行（第 159 轮）：上面那些是「量到了什么」，这一行是「所以怎么办」。
  // 三种情况以前被发版脚本压成同一句「有一条检查没生效」，现在分开说。
  const v = out.verdict
  console.log('')
  console.log('  判定：' + v.code + ' —— ' + v.title)
  if (v.detail !== '') console.log('    ' + v.detail)
  if (v.action !== '' && v.action !== '无需操作') console.log('    下一步：' + v.action)
}

// 退出码也是「结论」的一部分（第 160 轮）：以前这里按 `same`（只看哈希）自己算一遍，
// 于是「哈希一致但版本串不同」被判成 inconsistent（ok:false）却 exit 0 —— 同一个文件里
// 两套结论各说各的。现在只信 verdict。
const FINAL = out.verdict
process.exit(FINAL.ok ? 0 : (FINAL.code === 'unreachable' ? 2 : 1))
