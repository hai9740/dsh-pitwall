// 端口发现必须真的能找到宿主（第 141 轮）
//
// 为什么单独建这一组：host-hash-mismatch / after-restart-selfcheck 两组共 16 条断言，
// **全部**通过 PITWALL_PORT 环境变量直接把端口喂进去 —— 于是「怎么找到端口」
// 这段代码从来没被任何断言碰过。
//
// 而它确实坏过，坏法还是最难发现的那种（本轮实测）：
//   /state 冷启动 59142ms、热态 19ms，差三个数量级；
//   旧实现「暴力扫 50000-65535、每口 120ms」→ 冷启动时 15536 个端口全 miss
//   → 退回写死的 50316（本机真实端口是 59847）→ 一律报「探不到」→ exit 2；
//   而 ship.ps1 把 exit 2 当「这不等于不一致，是没法判断」**静默放过**。
//   结果：ship 每次都打印「· 探不到宿主」，而它看起来和「一切正常」一模一样。
//
// 这一组不测「哈希比对对不对」（那是 host-hash-mismatch 的事），
// 只测「端口找没找到、找不到时说不说实话」。
//
// 这一组**不起浏览器**（只 spawn 命令行工具），所以不该被当成浏览器组。
// ⚠ 第 141 轮踩过：原来的注释里顺手写了那个标记词，而 tools/doc-health.mjs:127
// 是 `c.indexOf('@browser-group') >= 0` 的**字面量包含**判断 ——
// 注释里提一句就被算成浏览器组，于是 doc-health 报「慢组 33 个…实测浏览器组 34 个」。
// 标记词只能出现在真要标记的地方，讨论它的时候得绕开写。

import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const TOOL = path.join(ROOT, 'tools/host-live-check.mjs')
const SHARED = path.join(ROOT, 'tools/ds-port.mjs')

let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? ' — ' + detail : ''))
}

// 跑工具，拿 {code, out}。**不设 PITWALL_PORT** —— 那正是被测的那段。
function runTool(extraEnv) {
  try {
    const out = execFileSync(process.execPath, [TOOL], {
      encoding: 'utf8',
      timeout: 120000,
      env: Object.assign({}, process.env, { PITWALL_PORT: '' }, extraEnv || {}),
    })
    return { code: 0, out }
  } catch (e) {
    return { code: typeof e.status === 'number' ? e.status : -1, out: String(e.stdout || '') + String(e.stderr || '') }
  }
}

// 1. 源码层面：不许再有「暴力扫全端口段」这种结构性失效的写法
//    ⚠ 第 141 轮这里踩过：原来读的是 TOOL（host-live-check.mjs），
//    但那段逻辑已经搬进 ds-port.mjs —— 于是断言还在扫一个**已经不含这段代码**的文件，
//    它永远绿，等于没有。改读共享模块本身。
const src = fs.readFileSync(SHARED, 'utf8')
check('**不再暴力扫 50000-65535**（那是结构性失效：冷启动 59 秒，每口 120ms 必然全 miss）',
  src.indexOf('for (let p = 65535') < 0,
  src.indexOf('for (let p = 65535') >= 0 ? '还留着旧循环' : '已移除')
check('端口来自操作系统（进程表 + netstat），不是猜的',
  src.indexOf('netstat') >= 0 && src.indexOf('DeepSeek Harness') >= 0,
  src.indexOf('netstat') >= 0 ? '有 netstat 探测' : '没有 netstat')
// ⚠ 这条断言第 141 轮返工过：原来只认 `AbortSignal.timeout(70000)` 这种**字面量**写法。
//    抽出共享模块后，默认值变成了 `const timeoutMs = (opts && opts.timeoutMs) || 70000`，
//    fetch 里写的是 `AbortSignal.timeout(timeoutMs)` —— 断言当场变红。
//    但它红得**没道理**：超时确实是 70 秒，只是不再是字面量了。
//    现在两条都认：要么字面量 ≥60 秒，要么默认值 ≥60 秒且 fetch 用这个变量。
const timeoutLiteral = /AbortSignal\.timeout\((6\d{4}|7\d{4}|[89]\d{4}|\d{6,})\)/.test(src)
const timeoutDefault = /(?:opts\.timeoutMs\)\s*\|\|\s*|\btimeoutMs\s*=\s*)(6\d{4}|7\d{4}|[89]\d{4}|\d{6,})/.test(src)
const timeoutViaVar = /AbortSignal\.timeout\(\s*timeoutMs\s*\)/.test(src)
check('**请求超时够冷启动用**（≥60 秒；实测冷启动 59142ms）',
  timeoutLiteral || (timeoutDefault && timeoutViaVar),
  (src.match(/AbortSignal\.timeout\([^)]*\)/g) || []).join(' / ') +
    (timeoutDefault ? '（默认值 ≥60 秒）' : '（默认值也看不到）'))

// 2. 行为层面：真跑一次，必须找到端口（这台机器上 DSH 正在跑）
const live = runTool()
const foundPort = /地址：(http:\/\/127\.0\.0\.1:(\d+)\/plugin\/dsh-pitwall\/state)/.exec(live.out)
const notFound = live.out.indexOf('没找到端口，没发请求') >= 0
check('**真跑一次能找到宿主端口**（不是「探不到」）',
  foundPort !== null && !notFound,
  notFound ? '报了「没找到端口」' : (foundPort ? '找到 ' + foundPort[2] : '输出里没有地址行'))
check('输出里写清了「端口是怎么找到的」（不许只说「探不到」）',
  /端口来源：\S/.test(live.out),
  (/端口来源：(.+)/.exec(live.out) || [])[1] || '没有这一行')
// ⚠ 这一条是变异测出来的：上面那条「能找到端口」在「OS 探测失效、只剩兜底名单」时**仍然绿**
//   —— 因为兜底名单里正好有 59847。也就是说它只证明了「能找到」，
//   没证明「靠 OS 找到」。而靠兜底找到等于「我猜对了」，换台机器、换个端口就又失效。
//   必须单独断言「这一次是靠进程表找到的」。
check('**这一次是靠进程表找到的**，不是靠兜底名单猜中的',
  live.out.indexOf('DSH 进程的监听端口') >= 0,
  (/端口来源：(.+)/.exec(live.out) || [])[1] || '没有来源行')
// 找到端口时：正常应 0/1；新 DSH 若给 /state 加鉴权，允许 exit 2，
// 但必须明说「HTTP 401/403」——不能把「有鉴权」说成「找不到进程」。
const authBlocked = foundPort !== null && /HTTP 40[13]/.test(live.out)
check('找到端口时不再误报「找不到进程」（有鉴权则明说 401/403）',
  foundPort === null || live.code !== 2 || authBlocked,
  'exit=' + live.code + (authBlocked ? '（HTTP 401/403：端口已找到，鉴权挡住核对）' : ''))

// 3. 假宿主：PITWALL_PORT 指到一个没人监听的端口，必须如实报「探不到」而不是「一致」
const dead = runTool({ PITWALL_PORT: '1' })
check('**指向死端口时必须 exit 2 且说探不到**（不许当成一致）',
  dead.code === 2 && dead.out.indexOf('探不到宿主') >= 0,
  'exit=' + dead.code)
check('死端口时文案要点明来源是环境变量（别让人以为系统探测失败了）',
  dead.out.indexOf('环境变量') >= 0,
  (/端口来源：(.+)/.exec(dead.out) || [])[1] || '没有来源行')
// 关键：宿主没连上时，不许说「这个宿主版本不报 clientHash」——
// 那是把「没问到」说成「问了但对方没有」，是漏报方向的谎。
check('**宿主没连上时不许说「这个宿主版本不报」**（那是把没问到说成对方没有）',
  dead.out.indexOf('这个宿主版本不报') < 0 && dead.out.indexOf('宿主没连上') >= 0,
  dead.out.indexOf('这个宿主版本不报') >= 0 ? '仍在说「版本不报」' : '已改成「宿主没连上」')

// 4. 不许再抄出第四份（第 141 轮）
//    这一轮真正的教训不是「超时太短」，是**同一件事有三份实现，我只改了一份**：
//      host-live-check.mjs  改了
//      asar-manifest.mjs    没改
//      after-restart-check.mjs 没改（连注释都一样）
//    于是同一份 ship 输出里，两条相邻的检查一个说「探到了、不一致」，
//    一个说「根本没探到」—— 而后者看起来和「一切正常」一模一样。
//    只把三份合成一份还不够：**下一次加个工具，照样能再抄第四份**。
//    所以这里直接扫盘：特征代码只许出现在共享模块里。
const SIGNS = [
  'for (let p = 65535',
  "const quick = ['50316']",
]
function walk(dir, out) {
  let ents = []
  try { ents = fs.readdirSync(dir, { withFileTypes: true }) } catch (e) { return out }
  for (const e of ents) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name === 'node_modules' || e.name === '.git' || e.name === '_scratch') continue
      walk(p, out)
    } else if (/\.(mjs|js|cjs)$/.test(e.name)) out.push(p)
  }
  return out
}
const scanDirs = [path.join(ROOT, 'tools'), path.join(ROOT, 'test')]
const allJs = scanDirs.reduce((acc, d) => walk(d, acc), [])
const offenders = []
for (const f of allJs) {
  if (path.resolve(f) === path.resolve(SHARED)) continue
  let c = ''
  try { c = fs.readFileSync(f, 'utf8') } catch (e) { continue }
  for (const s of SIGNS) {
    // ⚠ 不能只判「文件里有没有这串字符」：**本文件自己**就把它当数据存着
    //    （SIGNS 数组里），第一版就是这么把自己抓了的。
    //    所以只认「当代码写的」：命中的位置前一个字符若是引号，说明它是字符串字面量（数据），跳过。
    //    真被抄成实现时，那行是 `for (let p = 65535; p >= 50000; p -= 1) {`，前面是空白。
    let at = c.indexOf(s)
    while (at >= 0) {
      const prev = at > 0 ? c[at - 1] : '\n'
      if (prev !== "'" && prev !== '"' && prev !== '`') {
        offenders.push(path.relative(ROOT, f) + ' 含 ' + JSON.stringify(s))
        break
      }
      at = c.indexOf(s, at + 1)
    }
  }
}
check('**端口发现只有一份实现**（暴力扫 / 写死 50316 不许再出现在别处）',
  offenders.length === 0,
  offenders.length === 0
    ? '扫了 ' + allJs.length + ' 个文件，只有 ds-port.mjs 一处'
    : '又抄了：' + offenders.join('；'))

// 消费者必须真的用它，而不是自己留着旧的
const CONSUMERS = ['tools/host-live-check.mjs', 'tools/asar-manifest.mjs', 'tools/after-restart-check.mjs']
const notImporting = CONSUMERS.filter((rel) => {
  let c = ''
  try { c = fs.readFileSync(path.join(ROOT, rel), 'utf8') } catch (e) { return true }
  return c.indexOf("from './ds-port.mjs'") < 0
})
check('**三个消费者都 import 共享模块**（而不是各自留着旧副本）',
  notImporting.length === 0,
  notImporting.length === 0 ? CONSUMERS.length + ' 个都用了' : '没用上：' + notImporting.join('、'))

// 反向：共享模块自己不许退化成「写死一个端口就完事」
const sharedSrc = fs.readFileSync(SHARED, 'utf8')
check('共享模块仍然靠操作系统找端口（进程表 + netstat，不是猜）',
  sharedSrc.indexOf('netstat') >= 0 && sharedSrc.indexOf('DeepSeek Harness') >= 0,
  sharedSrc.indexOf('netstat') >= 0 ? '有 netstat' : '没有 netstat')

console.log('')
console.log(failed === 0
  ? '端口发现：能找到、找得到时说得清、找不到时说实话、且只有一份实现 ✅'
  : '有 ' + failed + ' 项失败 ❌')
process.exit(failed === 0 ? 0 : 1)
