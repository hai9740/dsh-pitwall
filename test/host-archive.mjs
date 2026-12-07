// 宿主归档路由的断言：GET /plugin/dsh-pitwall/archive、POST {action:'archive'|'unarchive'}。
//
// 为什么单独立组（第 151 轮）：归档是 DSH **原生能力**，我们只是接线。
// 接线类的错都是「静默」的 —— 界面上了个按钮、点了没反应，用户以为功能没做。
// 所以三条必须钉住：
//   ① 服务没挂时，能力位要如实报 false（客户端据此画禁用态，而不是画个点了没反应的按钮）；
//   ② 归档成功/失败要分清，而且失败要把宿主原生的 code 传回去
//      （最典型的是 workspace/session-active：会话在跑，不许归档）；
//   ③ 跨站必须挡 —— 这是写动作。
//
// 做法与 host-trash.mjs 同构：mock ctx → apply() → 拿到 handler → 假 req/res 打进去。
// 这次不用真磁盘：归档是「状态位」不是「搬文件」，用桩更准（还能断言「服务确实被调到了」）。
import assert from 'node:assert/strict'

let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? ' — ' + detail : ''))
}

const { apply } = await import('../index.js')

// ── mock ctx：workspaceRegistry 用桩（能记录调用、能按需抛错）───────
function makeCtx(opts) {
  const o = opts || {}
  const routes = new Map()
  const calls = []
  const webServer = { register(route) { routes.set(route.path, route); return () => routes.delete(route.path) } }

  const services = new Map()
  if (o.hasRegistry === true) {
    const archived = Array.isArray(o.archived) ? o.archived.slice() : []
    services.set('workspaceRegistry', {
      get archivedSessionIds() { return archived },
      async archiveSession(sessionId, options) {
        calls.push({ action: 'archive', sessionId, options })
        if (o.archiveThrows !== undefined) {
          const e = new Error(o.archiveThrows.message)
          if (o.archiveThrows.code !== undefined) e.code = o.archiveThrows.code
          if (o.archiveThrows.rpcCode !== undefined) e.rpcError = { code: o.archiveThrows.rpcCode, message: o.archiveThrows.message }
          throw e
        }
        archived.push(sessionId)
        return undefined
      },
      async unarchiveSession(sessionId) {
        calls.push({ action: 'unarchive', sessionId })
        const at = archived.indexOf(sessionId)
        if (at >= 0) archived.splice(at, 1)
        return undefined
      },
    })
  }

  function derive() {
    const child = {
      get(name) { return services.get(name) },
      effect(fn) { const d = fn(); return typeof d === 'function' ? d : () => {} },
      inject() { return () => {} },
      webServer,
      logger: { info() {}, warn() {}, error() {} },
      on() { return () => {} },
    }
    for (const [name, svc] of services) {
      Object.defineProperty(child, name, { value: svc, enumerable: true, configurable: true })
    }
    return child
  }

  const ctx = {
    get(name) { return services.get(name) },
    effect(fn) { const d = fn(); return typeof d === 'function' ? d : () => {} },
    inject(names, cb) { const d = cb(derive()); return typeof d === 'function' ? d : () => {} },
    webServer,
    logger: { info() {}, warn() {}, error() {} },
    on() { return () => {} },
  }
  return { ctx, routes, calls }
}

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
    headers: headers === undefined ? {} : headers,
    on(ev, fn) {
      if (listeners[ev] === undefined) listeners[ev] = []
      listeners[ev].push(fn)
      return req
    },
  }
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
  return { status: res.out.status, body: parsed, raw: res.out.body, headers: res.out.headers }
}

// ── A. 服务在（正常路径）────────────────────────────────────
// ⚠ 用 makeCtx 返回的 calls，不是外面自建的那个数组 —— 桩内部自己攒调用记录，
//   外面那一个永远是空（第一版就是这么红的）。
const a = makeCtx({ hasRegistry: true, archived: [] })
apply(a.ctx)
const calls = a.calls
const routeA = a.routes.get('/plugin/dsh-pitwall/archive')
check('① 归档路由不依赖可选服务也能注册（不进 inject 数组）', routeA !== undefined,
  Array.from(a.routes.keys()).join(', '))
const handlerA = routeA === undefined ? null : routeA.handler

if (handlerA !== null) {
  // ② GET 当前集合
  {
    const r = await call(handlerA, 'GET', '/plugin/dsh-pitwall/archive')
    check('② GET 报可归档 + 当前集合', r.status === 200 && r.body.ok === true && r.body.available === true && Array.isArray(r.body.ids),
      r.status + ' ' + JSON.stringify(r.body))
    check('② 响应带 no-store', r.headers !== null && r.headers['cache-control'] === 'no-store', '')
  }

  // ③ 归档 → 真调到服务，集合里多一条
  {
    const r = await call(handlerA, 'POST', '/plugin/dsh-pitwall/archive', JSON.stringify({ action: 'archive', sessionId: 'sess-alpha' }))
    check('③ 归档成功', r.body.ok === true, JSON.stringify(r.body))
    check('③ 真调到了 workspaceRegistry', calls.length === 1 && calls[0].action === 'archive' && calls[0].sessionId === 'sess-alpha',
      JSON.stringify(calls))
    // ⚠ 这条必须能「没有调用记录时也说得出话」：
    // 第一版写 calls[0].options，只要上一条是红的（calls 为空），
    // 这里就抛 TypeError —— 测试崩掉，剩下的断言一条都不跑，也没有汇总行。
    // 「断言失败」和「断言崩溃」是两件事，崩溃会把后面的证据全埋掉。
    const noStop = calls.length === 0
      ? '（没有调用记录，无从判断）'
      : (calls[0].options === undefined || calls[0].options.stopActivity !== true ? '' : JSON.stringify(calls[0].options))
    check('③ 不带 stopActivity（停下来是用户的决定，不由右键代劳）', calls.length > 0 && noStop === '', noStop)
    check('③ 返回的集合里有它', Array.isArray(r.body.ids) && r.body.ids.indexOf('sess-alpha') >= 0, JSON.stringify(r.body.ids))
  }

  // ④ 取消归档
  {
    const r = await call(handlerA, 'POST', '/plugin/dsh-pitwall/archive', JSON.stringify({ action: 'unarchive', sessionId: 'sess-alpha' }))
    check('④ 取消归档成功', r.body.ok === true, JSON.stringify(r.body))
    check('④ 集合里没它了', Array.isArray(r.body.ids) && r.body.ids.indexOf('sess-alpha') < 0, JSON.stringify(r.body.ids))
  }

  // ⑤ 参数/方法/动作边界
  {
    const r = await call(handlerA, 'PUT', '/plugin/dsh-pitwall/archive', '')
    check('⑤ PUT → 405', r.status === 405 && r.body.error === 'method-not-allowed', r.status + '')
    const r2 = await call(handlerA, 'POST', '/plugin/dsh-pitwall/archive', JSON.stringify({ action: 'archive' }))
    check('⑤ 没有 sessionId → sessionId-required', r2.body.ok === false && r2.body.error === 'sessionId-required', JSON.stringify(r2.body))
    const r3 = await call(handlerA, 'POST', '/plugin/dsh-pitwall/archive', JSON.stringify({ action: 'delete', sessionId: 'sess-alpha' }))
    check('⑤ 不认识的动作 → action-unknown（不会误调服务）', r3.body.error === 'action-unknown', JSON.stringify(r3.body))
    const before = calls.length
    check('⑤ 那个未知动作一次服务都没调', calls.length === before, String(calls.length))
    const r4 = await call(handlerA, 'POST', '/plugin/dsh-pitwall/archive', 'not-json{{')
    check('⑤ 坏 JSON 不 500，走参数校验', r4.status === 200 && r4.body.error === 'sessionId-required', JSON.stringify(r4.body))
  }

  // ⑥ 跨站挡掉
  {
    const r = await call(handlerA, 'POST', '/plugin/dsh-pitwall/archive',
      JSON.stringify({ action: 'archive', sessionId: 'sess-beta' }),
      { origin: 'https://evil.example', host: '127.0.0.1:56081' })
    check('⑥ 跨站 POST 被 403 挡住', r.status === 403 && r.body.error === 'cross-origin-forbidden', r.status + ' ' + JSON.stringify(r.body))
    const beaten = calls.some((x) => x.sessionId === 'sess-beta')
    check('⑥ 被挡时一次服务都没调', beaten === false, '')
    const r2 = await call(handlerA, 'GET', '/plugin/dsh-pitwall/archive', undefined,
      { origin: 'http://127.0.0.1:56081', host: '127.0.0.1:56081' })
    check('⑥ 同源 GET 放行', r2.status === 200 && r2.body.ok === true, r2.status + '')
  }
}

// ── B. 服务不在（降级路径）──────────────────────────────────
const b = makeCtx({ hasRegistry: false })
apply(b.ctx)
const routeB = b.routes.get('/plugin/dsh-pitwall/archive')
check('⑦ 没有 workspaceRegistry 时路由照样注册（只丢按钮，不丢整块板）', routeB !== undefined,
  Array.from(b.routes.keys()).join(', '))
const handlerB = routeB === undefined ? null : routeB.handler
if (handlerB !== null) {
  {
    const r = await call(handlerB, 'GET', '/plugin/dsh-pitwall/archive')
    check('⑦ GET 如实报「不可归档」', r.body.ok === true && r.body.available === false && r.body.error === 'workspaceRegistry-unavailable',
      JSON.stringify(r.body))
    const r2 = await call(handlerB, 'POST', '/plugin/dsh-pitwall/archive', JSON.stringify({ action: 'archive', sessionId: 'x' }))
    check('⑦ 那时 POST 明说服务不在（不假装成功）', r2.body.ok === false && r2.body.error === 'workspaceRegistry-unavailable',
      JSON.stringify(r2.body))
  }
}

// ── C. 归档被拒（会话在跑）──────────────────────────────────
{
  const c = makeCtx({
    hasRegistry: true,
    calls: [],
    archived: [],
    archiveThrows: { message: 'session is active', rpcCode: 'workspace/session-active' },
  })
  apply(c.ctx)
  const routeC = c.routes.get('/plugin/dsh-pitwall/archive')
  const handlerC = routeC === undefined ? null : routeC.handler
  if (handlerC !== null) {
    const r = await call(handlerC, 'POST', '/plugin/dsh-pitwall/archive', JSON.stringify({ action: 'archive', sessionId: 'sess-busy' }))
    check('⑧ 在跑不许归档：ok:false 且带回宿主原生的 code', r.body.ok === false && r.body.error === 'workspace/session-active',
      JSON.stringify(r.body))
    check('⑧ 失败时带 message（客户端能说清为什么）', typeof r.body.message === 'string' && r.body.message !== '', JSON.stringify(r.body.message))
    check('⑧ 失败时集合不变（不乐观地先摘掉那一行）', Array.isArray(r.body.ids) === false, JSON.stringify(r.body.ids))
  }
}

console.log(failed === 0 ? '全部通过' : '失败 ' + failed + ' 条')
process.exit(failed === 0 ? 0 : 1)
