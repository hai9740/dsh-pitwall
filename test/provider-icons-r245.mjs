// R245 — 窄版恢复供应商图标 + 补全商汤小浣熊/蚂蚁数科等常用图标（独占端口 9377）
// 先生原话：「窄版供应商图标不需要删除，很紧凑不占位置，帮我去magpie找到常用的供应商图标补全插件显示，特别是商汤小浣熊 和 蚂蚁数科」
// 真实标识依据：DSH profile cordis.patch.yml
//   raccoon/sn-deepseek-v4-1-flash-1214 → 商汤小浣熊
//   dtmaas/deepseek-v4.1-flash-1214     → 蚂蚁数科 DTMaaS
// R246 起 7 枚新图标全部改用 magpie / 官网官方素材（详见 docs/R246-OFFICIAL-ICONS.md）
// 支持 PITWALL_CLIENT 指向基线 client.js 做反假对照。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = Number(process.env.R245_PORT || 9377)
const SHOT_DIR = process.env.R245_SHOTS || path.join(process.env.TEMP || process.env.TMP || '.', 'r245-shots')
const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url))
let passed = 0
let failed = 0
const check = (name, ok, detail) => {
  if (ok) { passed += 1; console.log('✓ ' + name + (detail ? '  — ' + detail : '')) }
  else { failed += 1; console.log('✗ ' + name + (detail ? '  — ' + detail : '')) }
}

const NOW = Date.now()
const M = 60000
const H = 3600000
const BASE_LS = {
  expanded: '1', hinted: '1', width: 'compact', skin: 'deepseek', fx: 'lite',
  filter: 'all', showall: '1', demo: 'off',
}

// 真实标识与常用品牌（7 枚新增 + 1 枚老图标 + 未知/无模型/CC/MM 对照）
const ROWS = {
  RAC: { title: 'R245 商汤小浣熊 · 巡检周报', age: 3 * M, model: { provider: 'magpie', model: 'raccoon/sn-deepseek-v4-1-flash-1214' }, want: '商汤小浣熊' },
  DTM: { title: 'R245 蚂蚁数科 · 车辆台账', age: 4 * M, model: { provider: 'magpie', model: 'dtmaas/deepseek-v4.1-flash-1214' }, want: '蚂蚁数科' },
  GLM: { title: 'R245 智谱 GLM · 护网日报', age: 5 * M, model: { provider: 'magpie', model: 'glm/glm-5.3-flash' }, want: '智谱 GLM' },
  KIMI: { title: 'R245 月之暗面 Kimi · 会议纪要', age: 6 * M, model: { provider: 'magpie', model: 'kimi/kimi-k2.5' }, want: '月之暗面 Kimi' },
  CLD: { title: 'R245 Claude · 安全学习', age: 7 * M, model: { provider: 'anthropic', model: 'claude-sonnet-4' }, want: 'Anthropic Claude' },
  GPT: { title: 'R245 GPT · 月度报表', age: 8 * M, model: { provider: 'openai', model: 'gpt-5' }, want: 'OpenAI GPT' },
  HY4: { title: 'R245 腾讯混元 · 额度核对', age: 9 * M, model: { provider: 'magpie', model: 'hy4/hy4flash' }, want: '腾讯混元 Hy4' },
  OLD9: { title: 'R245 OpenCode · 老图标', age: 10 * M, model: { provider: 'magpie', model: 'opencode-go/deepseek-v4.1-flash' }, want: 'OpenCode' },
  UNK: { title: 'R245 未知供应商', age: 11 * M, model: { provider: 'some-unknown-vendor', model: 'weird/abc' }, want: '?' },
  NOM: { title: 'R245 无模型', age: 12 * M, model: null, want: '' },
  CC: { title: 'R245 CommandCode', age: 13 * M, model: { provider: 'commandcode', model: 'deepseek/deepseek-v4.1-flash' }, want: 'CommandCode' },
  MM: { title: 'R245 MiniMax', age: 14 * M, model: { provider: 'minimax-cn', model: 'MiniMax M3.1' }, want: 'MiniMax' },
  OLD_3H: { title: 'R245 三小时前空闲', age: 3 * H, model: null, want: '' },
}
const ids = Object.keys(ROWS)
const byId = {}
const stateSessions = {}
for (const id of ids) {
  const r = ROWS[id]
  byId[id] = { id, title: r.title, cwd: 'D:/r245/' + id, updatedAt: NOW - r.age, blank: false, origin: 'user' }
  stateSessions[id] = {
    total: 1234, failed: 0, phase: 'idle', waitMs: r.age, cwd: byId[id].cwd, title: r.title,
    model: r.model, ctx: null, todos: id === 'DTM' ? { current: '整理测试清单', done: 1, total: 4 } : null,
    events: null, verify: null, tools: id === 'DTM' ? { count: 2, since: NOW - 4000 } : null,
  }
}
const A_STATUS = [
  ['RAC', { pendingInteraction: { kind: 'approval', answerable: true, key: 'r245-rac', displayReason: { zh: '允许读取测试目录' } } }],
  ['DTM', { running: true }],
  ['GLM', { completionFailed: true }],
  ['KIMI', { completionUnread: true }],
]
const WS_SNAP = {
  items: [
    { workspaceId: 'w-r245', defaultEnvironmentId: 'e1', path: 'D:/r245', title: '者海巡维中心', sessionIds: ['RAC', 'DTM', 'GLM', 'KIMI', 'CLD', 'GPT'], createdAt: '', updatedAt: '2026-12-25T00:00:00.000Z' },
  ],
  archivedSessionIds: [], pinnedSessionIds: [], state: 'idle', phase: 'ready', error: null,
}

const pageErrors = []
const hooksErrors = []
const workspaceRequests = []
const server = await startServer(PORT, { sessions: stateSessions, totals: {}, archived: [] })
const browser = await launch()

async function mountScenario(opts) {
  const o = Object.assign({ width: 'compact', scenarioIds: ids, status: A_STATUS, withWorkspaces: true }, opts || {})
  const opened = await openBoard({
    browser, port: PORT, settle: 1200, hour: 14,
    context: { viewport: { width: 1200, height: 820 }, locale: 'zh-CN', deviceScaleFactor: 1 },
    beforeMount: async (p) => {
      p.on('pageerror', (err) => pageErrors.push(String(err && err.message ? err.message : err)))
      p.on('console', (msg) => { const txt = msg.text(); if (msg.type() === 'error' && /hooks|Rendered fewer|Rendered more/i.test(txt)) hooksErrors.push(txt) })
      p.on('request', (req) => { if (/workspace/i.test(req.url())) workspaceRequests.push(req.url()) })
      await p.evaluate((arg) => {
        localStorage.clear()
        for (const [k, v] of Object.entries(arg.ls)) localStorage.setItem('dsh-pitwall:' + k, v)
        localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'right', center: false, top: 10, corner: 'br' }))
        window.__current = 'RAC'
        window.__answers = []
        const st = new Map()
        for (const [id, raw] of arg.status) st.set(id, Object.assign({}, raw))
        window.__set(arg.ids, arg.byId, st)
        if (arg.withWorkspaces) {
          const snap = arg.wsSnap
          const subs = new Set()
          window.__setWorkspaces = (next) => { snap = next; Array.from(subs).forEach((f) => { try { f() } catch (e) {} }) }
          window.__useWorkspaces = function (sel, eq) {
            const cache = React.useRef(null)
            if (cache.current === null) cache.current = { has: false, input: undefined, out: undefined }
            const getSnapshot = () => {
              const c = cache.current
              if (c.has && c.input === snap) return c.out
              const next = sel(snap)
              if (c.has && typeof eq === 'function' && eq(c.out, next)) { c.input = snap; return c.out }
              c.has = true; c.input = snap; c.out = next
              return next
            }
            return React.useSyncExternalStore((fn) => { subs.add(fn); return () => subs.delete(fn) }, getSnapshot)
          }
          const origCreateRoot = ReactDOM.createRoot
          ReactDOM.createRoot = function (el) {
            const root = origCreateRoot(el)
            const origRender = root.render.bind(root)
            root.render = function (element) {
              if (element && element.props && typeof element.props.useSessions === 'function') {
                element = Object.assign({}, element, { props: Object.assign({}, element.props, { useWorkspaces: window.__useWorkspaces }) })
              }
              return origRender(element)
            }
            return root
          }
        }
      }, { ls: Object.assign({}, BASE_LS, { width: o.width }), ids: o.scenarioIds, byId, status: o.status, withWorkspaces: o.withWorkspaces, wsSnap: WS_SNAP })
    },
  })
  // /state 载荷异步到达后才会有 model；不等待就会出现 stateMap.size=0 的假红
  await opened.page.waitForFunction(() => window.__stateMapDebug && window.__stateMapDebug.size > 0, null, { timeout: 8000 })
  await opened.page.waitForTimeout(400)
  const data = await opened.page.evaluate(() => {
    const card = document.querySelector('.dsh-pitwall-card')
    const cap = document.querySelector('.dsh-pitwall-standby')
    const head = card ? card.querySelector('.dsh-pitwall-head') : null
    const foot = card ? card.querySelector('.dsh-pitwall-foot') : null
    const sheet = [...document.styleSheets].find((s) => s.ownerNode && s.ownerNode.getAttribute('data-plugin') === 'dsh-pitwall')
    let rules = -1
    try { rules = sheet ? sheet.cssRules.length : -1 } catch (_) {}
    const infinite = [...document.querySelectorAll('.dsh-pitwall-card *')].filter((el) => {
      // R257：默认 lite 档保留在跑点主环（::before）+ 中心核（>i，dotcore 无限）——要的「还在动」信号；
      // 这里只数除在跑点之外的无限循环动画（装饰/呼吸类仍不许常驻）。
      if (el.closest && el.closest('.dsh-pitwall-dot[data-run="1"]') !== null) return false
      // R265：窄版补回未读循环层后，lite 档由 CSS display:none 关闭；隐藏节点不产生实际动画，不计入。
      if (el.getClientRects().length === 0) return false
      // R268/R271：提醒脉冲（≤3 行）与鲸鱼循环（≤3 条）是设计内的无限动画，由 meta.mjs 守上限；
      // 这里只放过这两类，其他装饰/呼吸类仍禁止常驻。
      if (el.closest && el.closest('.dsh-pitwall-rowalert, .bio-burst-loop') !== null) return false
      // R276：状态图标（.sico 及其内部层）的常驻动画是设计内动效；crisp 起按行 data-iloop 视口门控（视口内/临近视口的已渲染行，ICON_LOOP_LIMIT=999 为渲染桶上限），full 额外层只给视口内前 3 条 run 行（data-ilfull），由 meta.mjs 守住。
      if (el.closest && el.closest('.dsh-pitwall-sico') !== null) return false
      const a = getComputedStyle(el).animationName
      return a && a !== 'none' && /infinite/.test(getComputedStyle(el).animationIterationCount)
    }).map((el) => (typeof el.className === 'string' ? el.className : (el.getAttribute('class') || '')))
    const rows = card ? Array.from(card.querySelectorAll('.dsh-pitwall-body .dsh-pitwall-row')) : []
    return {
      mode: card ? card.getAttribute('data-mode') : null,
      cap: cap ? cap.textContent.trim() : null,
      hasHead: !!head,
      footH: foot ? +foot.getBoundingClientRect().height.toFixed(1) : null,
      footText: foot ? foot.textContent.replace(/\s+/g, ' ').trim() : '',
      footJump: foot ? (foot.querySelector('.dsh-pitwall-jump') || {}).textContent || '' : '',
      scopeToggle: foot ? !!foot.querySelector('.dsh-pitwall-seg button[data-scope-toggle="1"]') : false,
      wsLabels: Array.from(card ? card.querySelectorAll('.dsh-pitwall-wslabel') : []).map((el) => el.textContent.trim()),
      rules,
      infinite,
      rows: rows.map((el) => {
        const dot = el.querySelector('.dsh-pitwall-dot')
        const txt = el.querySelector('.dsh-pitwall-txt')
        const ttl = el.querySelector('.dsh-pitwall-ttl')
        const imgs = Array.from(el.querySelectorAll('.dsh-pitwall-pico'))
        const monos = Array.from(el.querySelectorAll('.dsh-pitwall-pmono'))
        const icon = imgs.length > 0 ? imgs[0] : null
        const mono = monos.length > 0 ? monos[0] : null
        const box = (n) => {
          if (!n) return null
          const b = n.getBoundingClientRect()
          return { w: +b.width.toFixed(1), h: +b.height.toFixed(1) }
        }
        return {
          id: el.getAttribute('data-rowid'),
          compact: el.getAttribute('data-compact'),
          compactW: el.getAttribute('data-compact-w'),
          h: +el.getBoundingClientRect().height.toFixed(1),
          ttlText: ttl ? ttl.textContent : '',
          aria: el.getAttribute('aria-label') || '',
          src: icon ? icon.getAttribute('src') : null,
          imgTitle: icon ? icon.title : null,
          imgBox: box(icon),
          naturalW: icon ? icon.naturalWidth : null,
          complete: icon ? icon.complete : null,
          monoText: mono ? mono.textContent : null,
          monoTitle: mono ? mono.title : null,
          monoBox: box(mono),
          imgCount: imgs.length,
          monoCount: monos.length,
          inTtl: imgs.concat(monos).some((n) => ttl && ttl.contains(n)),
          inTxt: imgs.concat(monos).some((n) => txt && txt.contains(n)),
          afterDot: !!icon && !!dot && !!(dot.compareDocumentPosition(icon) & Node.DOCUMENT_POSITION_FOLLOWING),
          beforeTxt: !!icon && !!txt && !!(icon.compareDocumentPosition(txt) & Node.DOCUMENT_POSITION_FOLLOWING),
        }
      }),
    }
  })
  return Object.assign({}, opened, { data })
}

const byRow = (data, id) => data.rows.find((r) => r.id === id) || null
const imgOf = (data, id) => byRow(data, id)

try {
  fs.mkdirSync(SHOT_DIR, { recursive: true })
  // ── 场景 1：窄版 A 层商汤小浣熊 + 蚂蚁数科 + GLM/Kimi，B 层 Claude + GPT ──
  const s1 = await mountScenario({ scenarioIds: ['RAC', 'DTM', 'GLM', 'KIMI', 'CLD', 'GPT'] })
  await s1.page.screenshot({ path: path.join(SHOT_DIR, '01-compact-raccoon-dtmaas.png') })
  const d1 = s1.data
  const rac = imgOf(d1, 'RAC')
  const dtm = imgOf(d1, 'DTM')
  const glm = imgOf(d1, 'GLM')
  const kimi = imgOf(d1, 'KIMI')
  const cld = imgOf(d1, 'CLD')
  const gpt = imgOf(d1, 'GPT')

  check('1 窄版 A 层商汤小浣熊图标真解码、title/aria 正确、12px、位置不污染标题',
    rac && rac.naturalW > 0 && rac.complete === true && rac.imgTitle === '商汤小浣熊'
      && rac.imgBox.w === 12 && rac.imgBox.h === 12 && rac.compact === null && rac.compactW === '1'
      && rac.afterDot && rac.beforeTxt && !rac.inTtl && !rac.inTxt && rac.ttlText === ROWS.RAC.title
      && rac.aria.includes('商汤小浣熊'),
    JSON.stringify(rac && { box: rac.imgBox, naturalW: rac.naturalW, title: rac.imgTitle, compact: rac.compact, ttl: rac.ttlText }))
  check('2 窄版 A 层蚂蚁数科图标真解码、title/aria 正确、12px、位置不污染标题',
    dtm && dtm.naturalW > 0 && dtm.complete === true && dtm.imgTitle === '蚂蚁数科'
      && dtm.imgBox.w === 12 && dtm.imgBox.h === 12 && dtm.compact === null
      && dtm.afterDot && dtm.beforeTxt && !dtm.inTtl && !dtm.inTxt && dtm.ttlText === ROWS.DTM.title
      && dtm.aria.includes('蚂蚁数科'),
    JSON.stringify(dtm && { box: dtm.imgBox, naturalW: dtm.naturalW, title: dtm.imgTitle, compact: dtm.compact, ttl: dtm.ttlText }))
  check('3 商汤小浣熊（magpie 官方 PNG）与蚂蚁数科（官网 SVG）是两枚不同的真实图标',
    !!rac && !!dtm && rac.src !== dtm.src && /^data:image\/png;base64,/.test(rac.src) && /^data:image\/svg\+xml;base64,/.test(dtm.src))
  check('4 常用品牌 GLM / Kimi 在窄版 A 层均命中已解码图标且中文名正确',
    [['GLM', glm, '智谱 GLM'], ['KIMI', kimi, '月之暗面 Kimi']].every(([, r, name]) => r && r.naturalW > 0
      && r.imgTitle === name && r.imgBox.w === 12 && r.imgBox.h === 12 && r.aria.includes(name)),
    JSON.stringify([glm, kimi].map((r) => r && [r.imgTitle, r.naturalW, r.imgBox])))
  check('5 常用品牌 Claude / GPT 在窄版 B 层均命中已解码 10px 图标且名称正确',
    [['CLD', cld, 'Anthropic Claude'], ['GPT', gpt, 'OpenAI GPT']].every(([, r, name]) => r && r.naturalW > 0
      && r.imgTitle === name && r.imgBox.w === 10 && r.imgBox.h === 10 && r.compact === '1' && r.aria.includes(name)),
    JSON.stringify([cld, gpt].map((r) => r && [r.imgTitle, r.naturalW, r.imgBox, r.compact])))
  check('6 窄版 A 层 12px / B 层 10px 全部实测一致，每行恰 1 枚图标且不在标题/正文内',
    d1.rows.every((r) => r.imgCount === 1 && r.monoCount === 0 && r.afterDot && r.beforeTxt
      && !r.inTtl && !r.inTxt && r.naturalW > 0
      && (r.compact === '1' ? (r.imgBox.w === 10 && r.imgBox.h === 10) : (r.imgBox.w === 12 && r.imgBox.h === 12))),
    d1.rows.map((r) => r.id + ':' + (r.compact === '1' ? 'B' : 'A') + (r.imgBox ? r.imgBox.w : '无图标')).join(' '))
  check('7 窄版 A/B 行高未变（A wait/fail/run 44px、done 未读 31px、B 19.6px）',
    rac.h === 44 && dtm.h === 44 && glm.h === 44 && kimi.h === 31
      && cld.h === 19.6 && gpt.h === 19.6,
    JSON.stringify({ RAC: rac.h, DTM: dtm.h, GLM: glm.h, KIMI: kimi.h, CLD: cld.h, GPT: gpt.h }))
  check('8 窄版标题文字干净、无图标污染',
    d1.rows.every((r) => r.ttlText === ROWS[r.id].title))
  check('9 R243 工作区名微标在窄版 A 层仍在，且 0 额外 workspace 请求',
    d1.wsLabels.length === 4 && d1.wsLabels.every((t) => t === '者海巡维中心') && workspaceRequests.length === 0,
    JSON.stringify({ wsLabels: d1.wsLabels, reqs: workspaceRequests.length }))
  check('10 R240 无表头 / R241 细底栏 24px 且无「定位当前」仍在',
    d1.mode === 'compact' && d1.hasHead === false && d1.footH > 0 && d1.footH <= 24
      && d1.footJump === '' && !d1.footText.includes('定位当前') && d1.scopeToggle === true,
    JSON.stringify({ mode: d1.mode, head: d1.hasHead, footH: d1.footH, footText: d1.footText }))
  await s1.ctx.close()

  // ── 场景 2：窄版 B 层 Hy4 + 老图标 OpenCode ──
  const s2 = await mountScenario({ scenarioIds: ['RAC', 'DTM', 'GLM', 'KIMI', 'HY4', 'OLD9'] })
  const hy4 = imgOf(s2.data, 'HY4')
  const old9 = imgOf(s2.data, 'OLD9')
  check('11 常用品牌 Hy4（腾讯混元）在窄版 B 层命中已解码 10px 图标',
    hy4 && hy4.naturalW > 0 && hy4.imgTitle === '腾讯混元 Hy4' && hy4.imgBox.w === 10 && hy4.imgBox.h === 10
      && hy4.compact === '1' && hy4.aria.includes('腾讯混元 Hy4'),
    JSON.stringify(hy4 && [hy4.imgTitle, hy4.naturalW, hy4.imgBox]))
  check('12 已有 9 枚老图标行为一字不变（OpenCode 10px 真解码、title/aria 正确）',
    old9 && old9.naturalW > 0 && old9.imgTitle === 'OpenCode' && old9.imgBox.w === 10 && old9.imgBox.h === 10
      && old9.aria.includes('OpenCode'),
    JSON.stringify(old9 && [old9.imgTitle, old9.naturalW, old9.imgBox]))
  check('13 7 枚新图标 + 老 OpenCode 共 8 枚 src 两两不同（不编假 logo、不复用同一张）',
    (() => {
      const all = [rac, dtm, glm, kimi, cld, gpt, hy4, old9].map((r) => r && r.src)
      return all.every(Boolean) && new Set(all).size === 8
    })())
  await s2.ctx.close()

  // ── 场景 3：窄版未知 provider 走 '?' 兜底、无 model 什么都不画 ──
  const s3 = await mountScenario({ scenarioIds: ['RAC', 'DTM', 'GLM', 'KIMI', 'UNK', 'NOM'] })
  const unk = imgOf(s3.data, 'UNK')
  const nom = imgOf(s3.data, 'NOM')
  check('14 未知 provider 仍走 ? 兜底，不编假 logo、不画 img',
    unk && unk.imgCount === 0 && unk.monoCount === 1 && unk.monoText === '?' && unk.monoTitle === 'some-unknown-vendor'
      && unk.monoBox.w === 10 && unk.monoBox.h === 10,
    JSON.stringify(unk && [unk.monoText, unk.monoTitle, unk.monoBox]))
  check('15 无 model 时什么都不画（无 img 也无 mono），标题仍干净',
    nom && nom.imgCount === 0 && nom.monoCount === 0 && nom.ttlText === ROWS.NOM.title,
    JSON.stringify(nom && [nom.imgCount, nom.monoCount, nom.ttlText]))
  await s3.ctx.close()

  // ── 场景 4：PROVIDER_MONO（CC / MM）一字不变 ──
  const s4 = await mountScenario({ scenarioIds: ['RAC', 'DTM', 'GLM', 'KIMI', 'CC', 'MM'] })
  const cc = imgOf(s4.data, 'CC')
  const mm = imgOf(s4.data, 'MM')
  check('16 PROVIDER_MONO 仍保持 CC / MM 缩写优先、不画 img、10px 紧凑',
    cc && mm && cc.monoText === 'CC' && cc.monoTitle === 'CommandCode' && cc.imgCount === 0
      && mm.monoText === 'MM' && mm.monoTitle === 'MiniMax' && mm.imgCount === 0
      && cc.monoBox.w === 10 && mm.monoBox.w === 10,
    JSON.stringify([cc && [cc.monoText, cc.monoBox], mm && [mm.monoText, mm.monoBox]]))
  await s4.ctx.close()

  // ── 场景 5：满宽 Row 图标行为不动（12px + 真解码 + 位置正确）──
  const s5 = await mountScenario({ width: 'full', scenarioIds: ['RAC', 'DTM', 'GLM', 'KIMI', 'CLD', 'GPT', 'HY4'], withWorkspaces: false })
  const f = s5.data
  const fr = (id) => imgOf(f, id)
  check('17 满宽 Row 的 7 枚新图标同样真解码、12px、title 正确、位置不污染标题',
    ['RAC', 'DTM', 'GLM', 'KIMI', 'CLD', 'GPT', 'HY4'].every((id) => {
      const r = fr(id)
      return r && r.naturalW > 0 && r.imgTitle === ROWS[id].want && r.imgBox.w === 12 && r.imgBox.h === 12
        && r.afterDot && r.beforeTxt && !r.inTtl && !r.inTxt && r.ttlText === ROWS[id].title
    }),
    JSON.stringify(['RAC', 'DTM', 'GLM', 'KIMI', 'CLD', 'GPT', 'HY4'].map((id) => fr(id) && [id, fr(id).imgTitle, fr(id).naturalW, fr(id).imgBox && fr(id).imgBox.w, fr(id).monoText])))
  check('18 满宽表头 / 定位当前底栏不受影响',
    f.mode === 'full' && f.hasHead === true && f.footJump.includes('定位当前') && f.footH > 24,
    JSON.stringify({ mode: f.mode, head: f.hasHead, footJump: f.footJump, footH: f.footH }))
  await s5.ctx.close()

  // ── 场景 6：R242 待机胶囊不受影响 ──
  const s6 = await mountScenario({ scenarioIds: ['OLD_3H'], status: [], withWorkspaces: false })
  check('19 R242 待机胶囊仍在（无 A/B 任务时收起、不发 workspace 请求）',
    s6.data.cap !== null && s6.data.mode === null && s6.data.rows.length === 0 && s6.data.infinite.length === 0,
    JSON.stringify({ cap: s6.data.cap, mode: s6.data.mode, infinite: s6.data.infinite }))
  await s6.ctx.close()

  check('20 CSS 规则数 <1000（R272 新口径）、窄版无额外无限动画（提醒脉冲/鲸鱼循环除外）',
    d1.rules > 0 && d1.rules < 1000 && f.rules === d1.rules && d1.infinite.length === 0,
    JSON.stringify({ compactRules: d1.rules, fullRules: f.rules, compactInfinite: d1.infinite }))
  check('21 0 pageerror、0 hooks 报错',
    pageErrors.length === 0 && hooksErrors.length === 0,
    JSON.stringify({ pageErrors, hooksErrors }))
} finally {
  await browser.close()
  server.close()
}

console.log('')
console.log('R245 合计 ' + passed + ' / ' + (passed + failed) + ' 条断言通过，截图目录 ' + SHOT_DIR)
process.exit(failed === 0 ? 0 : 1)
