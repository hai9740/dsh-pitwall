// 宿主写路由的断言：POST /plugin/dsh-pitwall/cancel。
//
// 为什么必须有这一组（2026-11-30 第 28 轮）：
// 这是整个插件**唯一的写接口**，而工程审查员指出「cancel 在 test/host.mjs 里出现 0 次，
// 405 / 空 id / 非字符串 / service 未挂 / error.code / 4096 上限一条都没测」。
// 写接口出错不是「显示错」，是会误伤真实会话的停止动作 —— 所以单独立组。
//
// 捕获 handler 的办法：mock 一个 ctx 调 apply(ctx)（和 test/fixtures/boot-flip.js 同一招），
// 把 webServer.register 收到的 handler 存下来。
import assert from 'node:assert/strict'
import { apply } from '../index.js'

let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? ' — ' + detail : ''))
}

// ── mock ctx：捕获所有注册的路由 ──────────────────────────────
function makeCtx(opts) {
  const o = opts || {}
  const routes = new Map()
  const ctx = {
    effect(fn) {
      const d = fn()
      return typeof d === 'function' ? d : () => {}
    },
    inject(names, cb) {
      // 只有 sessionController 存在时才执行回调，模拟 cordis 的真实行为
      if (o.hasSessionController === true) {
        const d = cb(ctx)
        return typeof d === 'function' ? d : () => {}
      }
      return () => {}
    },
    webServer: {
      register(route) {
        routes.set(route.path, route)
        return () => routes.delete(route.path)
      },
    },
    logger: { info() {}, warn() {}, error() {} },
    on() { return () => {} },
  }
  if (o.hasSessionController === true) {
    ctx.sessionController = {
      cancel(req) {
        o.calls.push(req)
        if (o.cancelThrows === true) {
          const e = new Error('session "x" not found (not attached)')
          e.code = 'session/not-found'
          throw e
        }
        return { accepted: true }
      },
    }
  }
  return { ctx, routes }
}

// ── mock req/res ──────────────────────────────────────────────
function makeRes() {
  const out = { status: 0, headers: null, body: '' }
  return {
    out,
    writeHead(status, headers) { out.status = status; out.headers = headers },
    end(chunk) { out.body = chunk === undefined ? '' : String(chunk) },
  }
}
function makeReq(method, url, body, headers) {
  const listeners = {}
  const req = {
    method,
    url,
    // 真机的 req 是 Node 原生 IncomingMessage，一定有 headers；
    // 桩里必须补上，否则 handler 里读 req.headers.origin 会抛 TypeError
    // （第 30 轮加 Origin 校验时踩到的）。
    headers: headers === undefined ? {} : headers,
    on(ev, fn) {
      if (listeners[ev] === undefined) listeners[ev] = []
      listeners[ev].push(fn)
      return req
    },
  }
  // 微任务后把 body 推给监听器（模拟真实 stream）
  setTimeout(() => {
    if (listeners.data !== undefined && body !== undefined) {
      for (const fn of listeners.data) fn(Buffer.from(body, 'utf8'))
    }
    if (listeners.end !== undefined) for (const fn of listeners.end) fn()
  }, 0)
  return req
}
async function call(handler, method, url, body, headers) {
  const res = makeRes()
  await handler(makeReq(method, url, body, headers), res)
  let parsed = null
  try { parsed = JSON.parse(res.out.body) } catch (e) { parsed = null }
  return { status: res.out.status, body: parsed, raw: res.out.body }
}

// ── 建一个装好 handler 的实例 ─────────────────────────────────
const calls = []
const m1 = makeCtx({ hasSessionController: true, calls })
apply(m1.ctx)
const cancelRoute = m1.routes.get('/plugin/dsh-pitwall/cancel')

check('① sessionController 在时，cancel 路由被注册', cancelRoute !== undefined,
  Array.from(m1.routes.keys()).join(', '))
check('① 只读的两条路由也都在', m1.routes.has('/plugin/dsh-pitwall/state') && m1.routes.has('/plugin/dsh-pitwall/tokens'),
  Array.from(m1.routes.keys()).join(', '))

// handler 提到块外：第 30 轮的 Origin 断言在块之后，也要用它
const handler = cancelRoute === undefined ? null : cancelRoute.handler
if (cancelRoute !== undefined) {

  // ② 非 POST → 405，而且不能碰 cancel
  {
    const r = await call(handler, 'GET', '/plugin/dsh-pitwall/cancel', undefined)
    check('② GET → 405', r.status === 405 && r.body !== null && r.body.error === 'method-not-allowed',
      r.status + ' ' + JSON.stringify(r.body))
    check('② 405 时没有调用 cancel', calls.length === 0, String(calls.length))
  }

  // ③ 空 body → sessionId-required
  {
    const r = await call(handler, 'POST', '/plugin/dsh-pitwall/cancel', '')
    check('③ 空 body → sessionId-required', r.body !== null && r.body.error === 'sessionId-required',
      JSON.stringify(r.body))
  }

  // ④ sessionId 不是字符串 → sessionId-required（不能把数字当 id）
  {
    const r = await call(handler, 'POST', '/plugin/dsh-pitwall/cancel', JSON.stringify({ sessionId: 123 }))
    check('④ 数字 sessionId → sessionId-required', r.body !== null && r.body.error === 'sessionId-required',
      JSON.stringify(r.body))
  }

  // ⑤ 正常 → 调 cancel 且只透传 { sessionId }
  {
    calls.length = 0
    const r = await call(handler, 'POST', '/plugin/dsh-pitwall/cancel', JSON.stringify({ sessionId: 'abc', extra: 'ignored' }))
    check('⑤ 正常 POST → ok:true accepted:true', r.body !== null && r.body.ok === true && r.body.accepted === true,
      JSON.stringify(r.body))
    check('⑤ 只把 sessionId 透传给宿主（extra 不传）',
      calls.length === 1 && JSON.stringify(calls[0]) === JSON.stringify({ sessionId: 'abc' }),
      JSON.stringify(calls))
  }

  // ⑥ 超长 body 被截断（4096 上限）→ fail-closed，不能把截断后的串当 id
  {
    calls.length = 0
    const huge = 'x'.repeat(6000)
    const r = await call(handler, 'POST', '/plugin/dsh-pitwall/cancel', JSON.stringify({ sessionId: huge }))
    // 截断后 JSON 坏掉 → sessionId-required（fail-closed）
    check('⑥ 超长 body 被截断且 fail-closed', r.body !== null && r.body.ok !== true, JSON.stringify(r.body))
    check('⑥ 截断时不调用 cancel', calls.length === 0, String(calls.length))
  }
}

// ── ⑥b Origin 同源校验（第 30 轮）────────────────────────────
// 为什么要管：dsh-host-webserver 对 handler 路由**不做任何 Origin 校验**，
// 工程审查员实测带 Origin: https://evil.example 的 POST 直接被受理。
// 这是插件唯一的写接口，不该让任意页面能触发。
{
  // 跨源 → 403，且不调用 cancel
  calls.length = 0
  const r1 = await call(handler, 'POST', '/plugin/dsh-pitwall/cancel',
    JSON.stringify({ sessionId: 'abc' }),
    { origin: 'https://evil.example', host: '127.0.0.1:51821', 'content-type': 'application/json' })
  check('⑥b 跨源 POST → 403 cross-origin-forbidden',
    r1.status === 403 && r1.body !== null && r1.body.error === 'cross-origin-forbidden',
    r1.status + ' ' + JSON.stringify(r1.body))
  check('⑥b 跨源时没有调用 cancel', calls.length === 0, String(calls.length))

  // 同源 → 放行
  calls.length = 0
  const r2 = await call(handler, 'POST', '/plugin/dsh-pitwall/cancel',
    JSON.stringify({ sessionId: 'abc' }),
    { origin: 'http://127.0.0.1:51821', host: '127.0.0.1:51821', 'content-type': 'application/json' })
  check('⑥b 同源 POST → 放行（ok:true）',
    r2.body !== null && r2.body.ok === true && calls.length === 1,
    JSON.stringify(r2.body))

  // 没有 Origin（非浏览器发起，比如 curl / 别的进程）→ 放行
  calls.length = 0
  const r3 = await call(handler, 'POST', '/plugin/dsh-pitwall/cancel',
    JSON.stringify({ sessionId: 'abc' }),
    { host: '127.0.0.1:51821', 'content-type': 'application/json' })
  check('⑥b 无 Origin 的 POST → 放行（服务端/命令行发起）',
    r3.body !== null && r3.body.ok === true && calls.length === 1,
    JSON.stringify(r3.body))
}

// ⑦ service 抛 session/not-found → 透出 error.code，不能假装成功
{
  const calls2 = []
  const m2 = makeCtx({ hasSessionController: true, calls: calls2, cancelThrows: true })
  apply(m2.ctx)
  const route2 = m2.routes.get('/plugin/dsh-pitwall/cancel')
  if (route2 !== undefined) {
    const r = await call(route2.handler, 'POST', '/plugin/dsh-pitwall/cancel', JSON.stringify({ sessionId: 'nope' }))
    check('⑦ 服务抛 session/not-found → ok:false 且透出 error.code',
      r.body !== null && r.body.ok === false && r.body.error === 'session/not-found',
      JSON.stringify(r.body))
  } else {
    check('⑦ 服务抛 session/not-found → ok:false 且透出 error.code', false, '路由没注册')
  }
}

// ⑧ sessionController 不存在 → cancel 路由根本不注册（而不是注册个报错的）
{
  const m3 = makeCtx({ hasSessionController: false })
  apply(m3.ctx)
  check('⑧ 没有 sessionController 时 cancel 路由不注册',
    m3.routes.get('/plugin/dsh-pitwall/cancel') === undefined,
    Array.from(m3.routes.keys()).join(', '))
  check('⑧ 但没有 sessionController 时只读路由照常注册（面板不该整块消失）',
    m3.routes.has('/plugin/dsh-pitwall/state') && m3.routes.has('/plugin/dsh-pitwall/tokens'),
    Array.from(m3.routes.keys()).join(', '))
}

console.log(failed === 0 ? '\n宿主写路由全部正确 ✅' : `\n有 ${failed} 项不对`)
process.exit(failed === 0 ? 0 : 1)
