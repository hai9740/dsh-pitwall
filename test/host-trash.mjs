// 宿主回收站路由的断言：GET /plugin/dsh-pitwall/trash、POST {action:'trash'|'restore'}。
//
// 为什么单独立组（第 151 轮，先生要「右键删除和归档」）：
// 这是插件里**第二个写接口**，而且第一个真的动磁盘的接口。
// cancel 出错只是「一轮没停下来」；这里出错是一次误搬文件 —— 会话从列表消失，
// 用户找不到，而文件躺在 _pitwall_trash 里他也不知道。
// 所以三条底线必须逐条钉住：
//   ① 搬走不是删掉：搬完文件还在，字节不变，还原后回到原位；
//   ② 不认识的 id 要明说 session-not-found，**绝不假装成功**；
//   ③ 跨站请求必须挡（dsh-host-webserver 的 handler 路由不做 Origin 校验）。
//
// 做法：和 test/host-cancel.mjs 同一招 —— mock 一个 ctx 调 apply(ctx)，
// 把 webServer.register 收到的 handler 存下来，再用假 req/res 打进去。
// 磁盘用真的（临时目录 + DSH_HOME 环境变量）：搬文件这件事用桩是测不出来的。
import assert from 'node:assert/strict'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? ' — ' + detail : ''))
}

// ── 建一个假 DSH_HOME ────────────────────────────────────────
const ROOT = path.join(os.tmpdir(), 'pitwall-trash-test-' + Date.now())
const SESSIONS = path.join(ROOT, 'sessions')
const PROJ = path.join(ROOT, 'storages', 'session_projcache', 'sessions')
const GROUP = '--D-work--'
const ID_WITH_PREFIX = 'session-1af06829-312a-437b-a02d-7faebddc9196'
const ID_BARE = 'a0c42093-7b92-485e-a7ad-c818b9664ed1'
const ID_ACTIVE = 'session-7c9f52b7-8f4e-4b45-9f0f-9c4b5d1e2a30'
const ID_NO_PROJ = 'session-8d0e63c8-9a5f-4c56-a0a1-0d5c6e7f8a91'

// 日志内容用固定字节，还原后要逐字节比对（证明「搬」不是「重建」）
const LOG_BYTES = Buffer.from([0x28, 0xB5, 0x2F, 0xFD, 1, 2, 3, 4, 5, 6, 7, 8])

async function seed() {
  await fsp.rm(ROOT, { recursive: true, force: true })
  // 带前缀的那个放在组目录下，目录名也带前缀
  await fsp.mkdir(path.join(SESSIONS, GROUP, ID_WITH_PREFIX), { recursive: true })
  await fsp.writeFile(path.join(SESSIONS, GROUP, ID_WITH_PREFIX, 'session.v4.jsonl.zstd'), LOG_BYTES)
  // 不带前缀的那个：目录名也不带前缀（真机上两种都见过，直接照原样建）
  await fsp.mkdir(path.join(SESSIONS, GROUP, ID_BARE), { recursive: true })
  await fsp.writeFile(path.join(SESSIONS, GROUP, ID_BARE, 'session.v4.jsonl.zstd'), LOG_BYTES)
  // R186：正在跑的会话 —— 投影里的 turnBoundary.openTurnStartSeq 有值
  await fsp.mkdir(path.join(SESSIONS, GROUP, ID_ACTIVE), { recursive: true })
  await fsp.writeFile(path.join(SESSIONS, GROUP, ID_ACTIVE, 'session.v4.jsonl.zstd'), LOG_BYTES)
  // R191：没有投影缓存的会话 —— 判断不了是否在跑，必须按「未核实」拒绝
  await fsp.mkdir(path.join(SESSIONS, GROUP, ID_NO_PROJ), { recursive: true })
  await fsp.writeFile(path.join(SESSIONS, GROUP, ID_NO_PROJ, 'session.v4.jsonl.zstd'), LOG_BYTES)
  // 投影缓存：只有带前缀那条有标题，用来验「清单能认人」和「标题跟着搬」
  await fsp.mkdir(PROJ, { recursive: true })
  await fsp.writeFile(
    path.join(PROJ, ID_WITH_PREFIX + '.json'),
    JSON.stringify({ record: { rows: { title: { ver: 1, seq: 7, val: '月度会议' } } } }),
    'utf8',
  )
  await fsp.writeFile(
    path.join(PROJ, ID_ACTIVE + '.json'),
    JSON.stringify({
      record: {
        rows: {
          title: { ver: 1, seq: 9, val: '正在跑的会话' },
          turnBoundary: { ver: 1, seq: 11, val: { openTurnStartSeq: 42 } },
        },
      },
    }),
    'utf8',
  )
}
await seed()

// home() 读的是 DSH_HOME 环境变量，必须在 apply() 之前设好
process.env.DSH_HOME = ROOT

const { apply } = await import('../index.js')

// ── mock ctx（与 host-cancel.mjs 同构，只为拿到路由）────────────
function makeCtx() {
  const routes = new Map()
  const webServer = { register(route) { routes.set(route.path, route); return () => routes.delete(route.path) } }
  function derive() {
    return {
      get() { return undefined },
      effect(fn) { const d = fn(); return typeof d === 'function' ? d : () => {} },
      inject() { return () => {} },
      webServer,
      logger: { info() {}, warn() {}, error() {} },
      on() { return () => {} },
    }
  }
  const live = new Map([[ID_NO_PROJ, {}]])
  const ctx = {
    get(name) {
      if (name === 'sessions') return { get(id) { return live.get(id) } }
      return undefined
    },
    effect(fn) { const d = fn(); return typeof d === 'function' ? d : () => {} },
    inject(names, cb) { const d = cb(derive()); return typeof d === 'function' ? d : () => {} },
    webServer,
    logger: { info() {}, warn() {}, error() {} },
    on() { return () => {} },
  }
  return { ctx, routes }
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

const m = makeCtx()
apply(m.ctx)
const route = m.routes.get('/plugin/dsh-pitwall/trash')
check('① 回收站路由不依赖任何可选服务也能注册', route !== undefined, Array.from(m.routes.keys()).join(', '))
check('① 只读两条 + 回收站都在常驻 ROUTES 里', m.routes.has('/plugin/dsh-pitwall/state') && m.routes.has('/plugin/dsh-pitwall/tokens'), '')
const handler = route === undefined ? null : route.handler

if (handler !== null) {
  // ② 空回收站 → 空清单，不是 null / 不是报错
  {
    const r = await call(handler, 'GET', '/plugin/dsh-pitwall/trash')
    check('② 一开始清单为空（空数组，不是 null）', r.status === 200 && Array.isArray(r.body.items) && r.body.items.length === 0,
      r.status + ' ' + JSON.stringify(r.body.items))
    check('② 响应带 no-store（清单不能缓存）', r.headers !== null && r.headers['cache-control'] === 'no-store', '')
  }

  // ③ 不认识的 id → session-not-found，且磁盘一个字没动
  {
    const r = await call(handler, 'POST', '/plugin/dsh-pitwall/trash', JSON.stringify({ action: 'trash', sessionId: 'session-nope-0000' }))
    check('③ 不认识的 id 说 session-not-found（不假装成功）', r.body.ok === false && r.body.error === 'session-not-found',
      JSON.stringify(r.body))
    const stillThere = fs.existsSync(path.join(SESSIONS, GROUP, ID_WITH_PREFIX, 'session.v4.jsonl.zstd'))
    check('③ 那种情况下真文件没被动', stillThere === true, String(stillThere))
  }

  // ④ 移入回收站：日志目录搬走、投影搬走、清单能认出人
  {
    const r = await call(handler, 'POST', '/plugin/dsh-pitwall/trash', JSON.stringify({ action: 'trash', sessionId: ID_WITH_PREFIX }))
    check('④ 搬成功且带回标题', r.body.ok === true && r.body.title === '月度会议', JSON.stringify(r.body))
    const gone = fs.existsSync(path.join(SESSIONS, GROUP, ID_WITH_PREFIX, 'session.v4.jsonl.zstd'))
    check('④ 原位置的日志已经不在了（列表里会消失）', gone === false, String(gone))
    const landed = path.join(ROOT, '_pitwall_trash', ID_WITH_PREFIX, 'session', 'session.v4.jsonl.zstd')
    check('④ 日志落在回收站里', fs.existsSync(landed) === true, landed)
    const sameBytes = fs.readFileSync(landed).equals(LOG_BYTES)
    check('④ 字节一模一样（搬，不是重建）', sameBytes === true, '')
    const meta = JSON.parse(await fsp.readFile(path.join(ROOT, '_pitwall_trash', ID_WITH_PREFIX, 'meta.json'), 'utf8'))
    check('④ meta 记住了原分组和原目录名（还原全靠它）',
      meta.group === GROUP && meta.name === ID_WITH_PREFIX, meta.group + ' / ' + meta.name)
    const projMoved = fs.existsSync(path.join(ROOT, '_pitwall_trash', ID_WITH_PREFIX, 'proj-' + ID_WITH_PREFIX + '.json'))
    check('④ 投影缓存也跟着搬了', projMoved === true, '')
    check('④ 清单里那一条带标题和时间', r.body.items.length === 1 && r.body.items[0].title === '月度会议' && r.body.items[0].at > 0,
      JSON.stringify(r.body.items[0]))
  }

  // ⑤ 还原：搬回原位、字节不变、回收站目录清空
  {
    const r = await call(handler, 'POST', '/plugin/dsh-pitwall/trash', JSON.stringify({ action: 'restore', sessionId: ID_WITH_PREFIX }))
    check('⑤ 还原报成功', r.body.ok === true, JSON.stringify(r.body))
    const back = path.join(SESSIONS, GROUP, ID_WITH_PREFIX, 'session.v4.jsonl.zstd')
    check('⑤ 回到原来那个分组目录下', fs.existsSync(back) === true, back)
    check('⑤ 字节和搬走之前一致', fs.existsSync(back) === true && fs.readFileSync(back).equals(LOG_BYTES), '')
    check('⑤ 投影也回到原处', fs.existsSync(path.join(PROJ, ID_WITH_PREFIX + '.json')) === true, '')
    const leftover = fs.existsSync(path.join(ROOT, '_pitwall_trash', ID_WITH_PREFIX))
    check('⑤ 回收站里那一层清掉了（不留半拉状态）', leftover === false, String(leftover))
    check('⑤ 还原后清单空了', r.body.items.length === 0, String(r.body.items.length))
  }

  // ⑥ 不带 session- 前缀的 id 也要能删（真机两种都有）
  {
    const r = await call(handler, 'POST', '/plugin/dsh-pitwall/trash', JSON.stringify({ action: 'trash', sessionId: ID_BARE }))
    check('⑥ 无前缀 id 也能搬', r.body.ok === true && r.body.group === GROUP, JSON.stringify(r.body))
    // 再还原一次，把现场恢复干净
    await call(handler, 'POST', '/plugin/dsh-pitwall/trash', JSON.stringify({ action: 'restore', sessionId: ID_BARE }))
    check('⑥ 无前缀 id 也能还原', fs.existsSync(path.join(SESSIONS, GROUP, ID_BARE, 'session.v4.jsonl.zstd')) === true, '')
  }

  // ⑦ 跨站请求必须挡掉（这是动文件的路由）
  {
    const r = await call(handler, 'POST', '/plugin/dsh-pitwall/trash',
      JSON.stringify({ action: 'trash', sessionId: ID_WITH_PREFIX }),
      { origin: 'https://evil.example', host: '127.0.0.1:56081' })
    check('⑦ 跨站 POST 被 403 挡住', r.status === 403 && r.body.error === 'cross-origin-forbidden',
      r.status + ' ' + JSON.stringify(r.body))
    check('⑦ 被挡时没有动文件', fs.existsSync(path.join(SESSIONS, GROUP, ID_WITH_PREFIX, 'session.v4.jsonl.zstd')) === true, '')
  }
  // ⑦ 同源放行
  {
    const r = await call(handler, 'GET', '/plugin/dsh-pitwall/trash', undefined,
      { origin: 'http://127.0.0.1:56081', host: '127.0.0.1:56081' })
    check('⑦ 同源 GET 放行', r.status === 200 && r.body.ok === true, r.status + '')
  }

  // ⑧ 方法/参数边界
  {
    const r = await call(handler, 'PUT', '/plugin/dsh-pitwall/trash', '')
    check('⑧ PUT → 405', r.status === 405 && r.body.error === 'method-not-allowed', r.status + '')
    const r2 = await call(handler, 'POST', '/plugin/dsh-pitwall/trash', JSON.stringify({ action: 'trash' }))
    check('⑧ 没有 sessionId → sessionId-required', r2.body.ok === false && r2.body.error === 'sessionId-required', JSON.stringify(r2.body))
    const r3 = await call(handler, 'POST', '/plugin/dsh-pitwall/trash', JSON.stringify({ action: 'purge', sessionId: ID_WITH_PREFIX }))
    check('⑧ 不认识的动作 → action-unknown（不会误删）', r3.body.error === 'action-unknown' && fs.existsSync(path.join(SESSIONS, GROUP, ID_WITH_PREFIX, 'session.v4.jsonl.zstd')) === true,
      JSON.stringify(r3.body))
    const r4 = await call(handler, 'POST', '/plugin/dsh-pitwall/trash', 'not-json{{')
    check('⑧ 坏 JSON 也走参数校验，不 500', r4.status === 200 && r4.body.error === 'sessionId-required', JSON.stringify(r4.body))
  }

  // ⑨ 还原时元信息缺失 → 明说 meta-missing，不猜原位置
  {
    const src = path.join(ROOT, '_pitwall_trash', 'ghost-id')
    await fsp.mkdir(path.join(src, 'session'), { recursive: true })
    await fsp.writeFile(path.join(src, 'session', 'session.v4.jsonl.zstd'), LOG_BYTES)
    const r = await call(handler, 'POST', '/plugin/dsh-pitwall/trash', JSON.stringify({ action: 'restore', sessionId: 'ghost-id' }))
    check('⑨ 没有 meta 就报 meta-missing（不猜它原本在哪）', r.body.ok === false && r.body.error === 'meta-missing', JSON.stringify(r.body))
    check('⑨ 那时回收站里的文件一个字节没动', fs.existsSync(path.join(src, 'session', 'session.v4.jsonl.zstd')) === true, '')
  }

  // ⑩ meta 不完整（缺 group）→ meta-incomplete
  {
    const src = path.join(ROOT, '_pitwall_trash', 'half-id')
    await fsp.mkdir(path.join(src, 'session'), { recursive: true })
    await fsp.writeFile(path.join(src, 'session', 'session.v4.jsonl.zstd'), LOG_BYTES)
    await fsp.writeFile(path.join(src, 'meta.json'), JSON.stringify({ id: 'half-id', name: 'half-id' }), 'utf8')
    const r = await call(handler, 'POST', '/plugin/dsh-pitwall/trash', JSON.stringify({ action: 'restore', sessionId: 'half-id' }))
    check('⑩ meta 缺 group → meta-incomplete', r.body.ok === false && r.body.error === 'meta-incomplete', JSON.stringify(r.body))
  }

  // ⑪ 路径穿越：id / meta 的 group、name 都只能是单层名字（第183轮）
  {
    const r1 = await call(handler, 'POST', '/plugin/dsh-pitwall/trash', JSON.stringify({ action: 'trash', sessionId: '../../evil' }))
    check('⑪ trash 的 id 含 .. → invalid-id（不碰磁盘）', r1.body.ok === false && r1.body.error === 'invalid-id', JSON.stringify(r1.body))
    const r2 = await call(handler, 'POST', '/plugin/dsh-pitwall/trash', JSON.stringify({ action: 'restore', sessionId: '..' }))
    check('⑪ restore 的 id=.. → invalid-id', r2.body.ok === false && r2.body.error === 'invalid-id', JSON.stringify(r2.body))
    const src = path.join(ROOT, '_pitwall_trash', 'evil-meta')
    await fsp.mkdir(path.join(src, 'session'), { recursive: true })
    await fsp.writeFile(path.join(src, 'session', 'session.v4.jsonl.zstd'), LOG_BYTES)
    await fsp.writeFile(path.join(src, 'meta.json'), JSON.stringify({ id: 'evil-meta', group: '../../escape', name: 'pwn' }), 'utf8')
    const r3 = await call(handler, 'POST', '/plugin/dsh-pitwall/trash', JSON.stringify({ action: 'restore', sessionId: 'evil-meta' }))
    check('⑪ meta.group 含 .. → meta-incomplete（不往外搬）', r3.body.ok === false && r3.body.error === 'meta-incomplete', JSON.stringify(r3.body))
    check('⑪ 恶意 meta 的文件还在回收站里', fs.existsSync(path.join(src, 'session', 'session.v4.jsonl.zstd')) === true, '')
  }

  // ⑫ 目标已存在：restore 必须拒绝覆盖现役会话，且回收站原样保留
  {
    const r1 = await call(handler, 'POST', '/plugin/dsh-pitwall/trash', JSON.stringify({ action: 'trash', sessionId: ID_BARE }))
    check('⑫ 先正常移入回收站', r1.body.ok === true, JSON.stringify(r1.body))
    const live = path.join(SESSIONS, GROUP, ID_BARE)
    await fsp.mkdir(live, { recursive: true })
    await fsp.writeFile(path.join(live, 'session.v4.jsonl.zstd'), Buffer.from('live'))
    const r2 = await call(handler, 'POST', '/plugin/dsh-pitwall/trash', JSON.stringify({ action: 'restore', sessionId: ID_BARE }))
    check('⑫ 目标已存在 → target-exists（不覆盖）', r2.body.ok === false && r2.body.error === 'target-exists', JSON.stringify(r2.body))
    const still = path.join(ROOT, '_pitwall_trash', ID_BARE, 'session', 'session.v4.jsonl.zstd')
    check('⑫ 回收站里的原文件没丢', fs.existsSync(still) === true, still)
    check('⑫ 现役目录没被旧文件盖掉', fs.readFileSync(path.join(live, 'session.v4.jsonl.zstd'), 'utf8') === 'live', '')
    await fsp.rm(live, { recursive: true, force: true })
    const r3 = await call(handler, 'POST', '/plugin/dsh-pitwall/trash', JSON.stringify({ action: 'restore', sessionId: ID_BARE }))
    check('⑫ 清掉冲突后能正常还原', r3.body.ok === true, JSON.stringify(r3.body))
  }

  // ⑬ R186：正在跑的会话不许搬走 —— 文件句柄还开着，搬完就是残档
  {
    const before = fs.readFileSync(path.join(SESSIONS, GROUP, ID_ACTIVE, 'session.v4.jsonl.zstd'))
    const r = await call(handler, 'POST', '/plugin/dsh-pitwall/trash', JSON.stringify({ action: 'trash', sessionId: ID_ACTIVE }))
    check('⑬ 运行中的会话被 session-active 拒绝', r.body.ok === false && r.body.error === 'session-active', JSON.stringify(r.body))
    check('⑬ 被拒时日志原地没动、字节不变',
      fs.existsSync(path.join(SESSIONS, GROUP, ID_ACTIVE, 'session.v4.jsonl.zstd')) === true
      && fs.readFileSync(path.join(SESSIONS, GROUP, ID_ACTIVE, 'session.v4.jsonl.zstd')).equals(before), '')
    check('⑬ 被拒时回收站里没有半拉目录', fs.existsSync(path.join(ROOT, '_pitwall_trash', ID_ACTIVE)) === false, '')
    // 反证：没有 turnBoundary 的静态投影仍可正常搬（④ 已覆盖）；这里补「有边界但已结束」
    await fsp.writeFile(path.join(PROJ, ID_ACTIVE + '.json'), JSON.stringify({
      record: { rows: { title: { ver: 1, seq: 12, val: '刚跑完的会话' }, turnBoundary: { ver: 1, seq: 13, val: { openTurnStartSeq: null } } } },
    }), 'utf8')
    const r2 = await call(handler, 'POST', '/plugin/dsh-pitwall/trash', JSON.stringify({ action: 'trash', sessionId: ID_ACTIVE }))
    check('⑬ 边界已闭合（openTurnStartSeq=null）就放行', r2.body.ok === true, JSON.stringify(r2.body))
    await call(handler, 'POST', '/plugin/dsh-pitwall/trash', JSON.stringify({ action: 'restore', sessionId: ID_ACTIVE }))
  }

  // ⑭ R191：没有投影就判断不了是否在跑 —— 宁可拒绝，不可「看不见就当它没跑」
  {
    const before = fs.readFileSync(path.join(SESSIONS, GROUP, ID_NO_PROJ, 'session.v4.jsonl.zstd'))
    const r = await call(handler, 'POST', '/plugin/dsh-pitwall/trash', JSON.stringify({ action: 'trash', sessionId: ID_NO_PROJ }))
    check('⑭ 无投影的会话被 session-unverified 拒绝', r.body.ok === false && r.body.error === 'session-unverified', JSON.stringify(r.body))
    check('⑭ 被拒时日志原地没动、字节不变',
      fs.existsSync(path.join(SESSIONS, GROUP, ID_NO_PROJ, 'session.v4.jsonl.zstd')) === true
      && fs.readFileSync(path.join(SESSIONS, GROUP, ID_NO_PROJ, 'session.v4.jsonl.zstd')).equals(before), '')
    check('⑭ 被拒时回收站里没有半拉目录', fs.existsSync(path.join(ROOT, '_pitwall_trash', ID_NO_PROJ)) === false, '')
  }

  // ⑮ R193：restore-partial 之后必须能重试，不能永远卡在 target-exists
  {
    const r1 = await call(handler, 'POST', '/plugin/dsh-pitwall/trash', JSON.stringify({ action: 'trash', sessionId: ID_WITH_PREFIX }))
    check('⑮ 先正常移入回收站', r1.body.ok === true, JSON.stringify(r1.body))
    // 用目录占住投影目标，让第一次还原只搬回 session、投影失败
    const projTarget = path.join(PROJ, ID_WITH_PREFIX + '.json')
    await fsp.mkdir(projTarget, { recursive: true })
    await fsp.writeFile(path.join(projTarget, 'blocker'), 'x')
    const r2 = await call(handler, 'POST', '/plugin/dsh-pitwall/trash', JSON.stringify({ action: 'restore', sessionId: ID_WITH_PREFIX }))
    check('⑮ 第一次还原报 restore-partial', r2.body.ok === false && r2.body.error === 'restore-partial' && r2.body.partial === true, JSON.stringify(r2.body))
    check('⑮ session 已回原位', fs.existsSync(path.join(SESSIONS, GROUP, ID_WITH_PREFIX, 'session.v4.jsonl.zstd')) === true, '')
    check('⑮ 投影仍留在回收站等待重试', fs.existsSync(path.join(ROOT, '_pitwall_trash', ID_WITH_PREFIX, 'proj-' + ID_WITH_PREFIX + '.json')) === true, '')
    await fsp.rm(projTarget, { recursive: true, force: true })
    const r3 = await call(handler, 'POST', '/plugin/dsh-pitwall/trash', JSON.stringify({ action: 'restore', sessionId: ID_WITH_PREFIX }))
    check('⑮ 清掉冲突后第二次还原成功（session 已回也不报 target-exists）', r3.body.ok === true, JSON.stringify(r3.body))
    check('⑮ 投影补回原位', fs.existsSync(projTarget) === true, projTarget)
    check('⑮ 回收站目录已清空', fs.existsSync(path.join(ROOT, '_pitwall_trash', ID_WITH_PREFIX)) === false, '')
  }
}

// ── 清场 ────────────────────────────────────────────────────
await fsp.rm(ROOT, { recursive: true, force: true })
console.log(failed === 0 ? '全部通过' : '失败 ' + failed + ' 条')
process.exit(failed === 0 ? 0 : 1)
