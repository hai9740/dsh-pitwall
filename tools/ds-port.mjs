// 找 DSH 的端口 —— 唯一的实现（第 141 轮）
//
// ⚠ 为什么要抽成一个模块：这段逻辑原本抄了两份
//   tools/host-live-check.mjs  和  tools/asar-manifest.mjs
// 第 141 轮我只修了前者的「暴力扫 50000-65535、每口 120ms」，
// 后者原样留着 —— 于是 ship 里两处探测结论相反：
//   活宿主探测（host-live-check）：「⚠ 宿主与盘不一致（需重启 DSH）」  ← 真的探到了
//   可审计留档（asar-manifest）  ：「build null（探不到：fetch failed）」← 还在旧实现里
// 同一份 ship 输出，两条相邻的检查一个说「探到了、不一致」、一个说「根本没探到」。
// 不是其中一个写错了，是**同一件事有两份实现，我只改了一份**。
// 这正是这个项目反复踩的「两套规则各改一半」，只不过这次的规则是「怎么找到宿主」。
//
// 做法：不再靠网络猜，问**操作系统**谁在监听。
//   ① 进程表里 DeepSeek Harness 的 pid
//   ② netstat -ano 里这些 pid 的 LISTENING 端口
//   ③ 这些端口里，哪个能回插件的 /state 就用哪个（只有这一步需要网络，且只试少数几个口）
// 系统事实比网络探测便宜，且不会因为宿主忙而失效。
//
// 为什么不能暴力扫：实测（真机）/state **冷启动 59142ms、热态 19ms**，差三个数量级。
// 每口 120ms 连一次冷启动都等不到 → 15536 个端口全 miss → 退回写死的 50316
// （本机真实端口是 59847）→ 一律报「探不到」→ exit 2。
// 而 ship.ps1 把 exit 2 当「这不等于不一致，是没法判断」静默放过，
// 于是「真机上跑的是不是这份代码」这条检查在冷启动时**永远不生效**，
// 输出却和「一切正常」长得一模一样 —— 漏报方向。
import { execFileSync } from 'node:child_process'

const STATE_PATH = '/plugin/dsh-pitwall/state'

/** 操作系统告诉我们：哪些端口属于 DeepSeek Harness 进程。 */
export function listenPortsOfDs() {
  // ① 哪些 pid 是 DSH
  let dsPids = new Set()
  try {
    const ps = execFileSync('powershell', ['-NoProfile', '-Command',
      "Get-Process -Name 'DeepSeek Harness' -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Id"],
    { encoding: 'utf8', timeout: 15000 })
    dsPids = new Set(ps.split(/\r?\n/).map((s) => s.trim()).filter(Boolean))
  } catch (e) {}
  if (dsPids.size === 0) return []
  // ② 哪些端口在 LISTENING，且属于上面那些 pid
  const out = []
  try {
    const ns = execFileSync('netstat', ['-ano', '-p', 'TCP'], { encoding: 'utf8', timeout: 20000 })
    for (const line of ns.split(/\r?\n/)) {
      //   TCP    127.0.0.1:59847        0.0.0.0:0              LISTENING       19220
      const m = /^\s*TCP\s+(\S+):(\d+)\s+\S+\s+LISTENING\s+(\d+)\s*$/.exec(line)
      if (!m) continue
      if (!dsPids.has(m[3])) continue
      if (m[1] !== '127.0.0.1' && m[1] !== '0.0.0.0' && m[1] !== '[::]' && m[1] !== '[::1]') continue
      out.push(Number(m[2]))
    }
  } catch (e) {}
  // 端口号大的先试：DSH 的 web 服务通常是启动时随机分配的（实测 50316 / 64501 / 59847）
  return Array.from(new Set(out)).sort((a, b) => b - a)
}

/**
 * 找端口。返回 { port, how }，port 为 null 表示没找到（how 说明为什么）。
 * @param {{ timeoutMs?: number }} [opts]
 */
export async function discoverPort(opts) {
  const timeoutMs = (opts && opts.timeoutMs) || 70000
  if (process.env.PITWALL_PORT) return { port: process.env.PITWALL_PORT, how: '环境变量 PITWALL_PORT' }
  // ① 操作系统告诉我们：这些端口属于 DSH 进程
  const cand = listenPortsOfDs()
  for (const p of cand) {
    try {
      // 冷启动要 59 秒，这里给 70 秒：一次等够，好过 15536 次 120ms 全部落空。
      const r = await fetch('http://127.0.0.1:' + p + STATE_PATH, { signal: AbortSignal.timeout(timeoutMs) })
      if (r.ok) return { port: String(p), how: 'DSH 进程的监听端口（' + cand.length + ' 个候选）' }
      // R194：新版 DSH 给 web/插件路由加了鉴权，401/403 反而证明「这个端口确实是宿主」。
      // 端口发现只解决“进程 ↔ 端口”，不负责带凭据；别把有鉴权误报成找不到进程。
      if (r.status === 401 || r.status === 403) {
        return { port: String(p), how: 'DSH 进程的监听端口（HTTP ' + r.status + '，端口归属已确认）' }
      }
    } catch (e) {}
  }
  // ② 兜底：老办法，但**只试已知出现过的端口**，不扫全段。
  //    扫全段是结构性失效（见文件头注释），留着只会让人以为「扫过了所以没问题」。
  for (const p of ['50316', '64501', '59847']) {
    try {
      const r = await fetch('http://127.0.0.1:' + p + STATE_PATH, { signal: AbortSignal.timeout(timeoutMs) })
      if (r.ok) return { port: p, how: '已知端口兜底' }
      if (r.status === 401 || r.status === 403) return { port: p, how: '已知端口兜底（HTTP ' + r.status + '）' }
    } catch (e) {}
  }
  return { port: null, how: '找不到 DSH 进程的监听端口（进程表里没有 DeepSeek Harness，或者它没起 web 服务）' }
}
