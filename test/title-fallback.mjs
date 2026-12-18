// 会话标题不显示（第 139 轮）
//
// 先生贴的真机截图：左侧 DSH 会话列表一大片「未命名」，看板里一大片「新会话」。
// 查下去根因在宿主那一半：
//   · 标题**不在** sessionListMetadata 里 —— 那投影只有 { blank, lastPromptAt }。
//   · 标题是**独立投影** `title`（ver=1，值就是标题串，空会话为 null）。
//     实测 393 个会话里 382 个有值。
//   · 宿主 index.js 的 KEYS 从来没要过 'title'，entryOf() 也只读 blank
//     → /state 里 393 个会话**一个 title 字段都没有**（实测：有标题 0、无字段 393）。
//   · 客户端 titleOf() 只能回落成「新会话」。
//
// 这个夹具造的就是「DSH useSessions 不给 title、只有宿主 /state 报 title」那一档 ——
// 也就是真机上绝大多数会话的处境。
//
// ⚠ 关键：title 必须走 startServer 的 payload（→ stateMap），
// 不能走 __set 的 byId（那是 DSH useSessions 的桩，第三条用例专门验证它）。
import { startServer, launch, openBoard } from './harness.mjs'

const mk = (o) => Object.assign({
  total: 400, failed: false, turnOpen: false, lastStepKind: '', step: null, tools: null,
  verify: null, events: null, git: null, cwd: 'D:/x', plan: false, goal: null,
  todos: null, model: null, ctx: null,
}, o || {})

let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? ' — ' + detail : ''))
}

async function shoot(port, cfg) {
  // /state 里给 title（宿主那一半）
  const sessions = {}
  for (const [id, t] of Object.entries(cfg.stateTitles || {})) {
    // zeroUsage 里的会话 total=0 —— 复现「零 token、没计划没待办，只有标题」
    const zero = (cfg.zeroUsage || []).indexOf(id) >= 0
    sessions[id] = mk(zero ? { title: t, total: 0 } : { title: t })
  }
  for (const id of cfg.stateBare || []) sessions[id] = mk()
  const server = await startServer(port, { sessions })
  const browser = await launch()
  const { ctx, page } = await openBoard({
    browser, port, settle: 2400, hour: 14,
    context: { viewport: { width: 820, height: 640 }, deviceScaleFactor: 1 },
    beforeMount: async (p) => {
      await p.evaluate((arg) => {
        localStorage.clear()
        for (const [k, v] of Object.entries({
          expanded: '1', hinted: '1', width: 'full', skin: 'biotech', filter: 'all', showall: '1',
        })) localStorage.setItem('dsh-pitwall:' + k, v)
        localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
        // 搜索词走 SEARCH_KEY（client.js L81: 'dsh-pitwall:search'）
        if (arg.search) localStorage.setItem('dsh-pitwall:search', arg.search)
        const now = Date.now()
        const byId = {}
        const ids = []
        for (const s of arg.rows) {
          ids.push(s.id)
          byId[s.id] = {
            id: s.id,
            // s.summaryTitle === null 时**故意不给** title 字段，
            // 复现 DSH useSessions 对空会话 / 早期会话的行为
            ...(s.summaryTitle === null ? {} : { title: s.summaryTitle }),
            cwd: s.cwd === undefined ? 'D:/x' : s.cwd,
            updatedAt: now - s.ageMin * 60000,
            blank: s.blank === true,
            origin: 'user',
          }
        }
        window.__set(ids, byId, new Map())
      }, cfg)
    },
  })
  await page.waitForTimeout(2600)
  const r = await page.evaluate(() => {
    const rows = Array.from(document.querySelectorAll('.dsh-pitwall-row'))
    const ttl = rows.map((el) => {
      const s = el.querySelector('.dsh-pitwall-ttl')
      return s === null ? null : s.textContent
    })
    const rowIds = rows.map((el) => el.getAttribute('data-id'))
    return { count: rows.length, titles: ttl, ids: rowIds }
  })
  await ctx.close()
  await browser.close()
  server.close()
  return r
}

// ① 真机主场景：DSH 不给 title，宿主 /state 报 title → 必须显示真标题
const A = await shoot(9110, {
  rows: [
    { id: 't1', summaryTitle: null, ageMin: 2 },
    { id: 't2', summaryTitle: null, ageMin: 5 },
  ],
  stateTitles: {
    t1: '整理加油台账',
    t2: '核对维修报账',
  },
})
console.log('=== ① 只有宿主 /state 报 title（DSH 那侧是 null）===')
console.log('  ' + JSON.stringify(A))
check('**两行都显示真标题，不是「新会话」**',
  A.titles.length === 2
  && A.titles.some((x) => x === '整理加油台账')
  && A.titles.some((x) => x === '核对维修报账'),
  JSON.stringify(A.titles))
check('**一个「新会话」都没有**（这是先生截图里那片字）',
  A.titles.indexOf('新会话') < 0, JSON.stringify(A.titles))

// ② summary.title 有值时以它为准（DSH 自己算的更新）
const B = await shoot(9111, {
  rows: [{ id: 't3', summaryTitle: 'DSH 给的标题', ageMin: 3 }],
  stateTitles: { t3: '宿主给的旧标题' },
})
console.log('')
console.log('=== ② summary.title 与 /state title 同时存在 ===')
console.log('  ' + JSON.stringify(B))
check('**以 summary.title 为准**（DSH 那侧最新，不能被兜底盖掉）',
  B.titles.length === 1 && B.titles[0] === 'DSH 给的标题', JSON.stringify(B.titles))

// ③ 两边都没有 title：第 140 轮起不再一律「新会话」，先用 cwd 末两级当名字。
//    为什么改：原来 ③④ 是两个同值分支（`if (summary.blank) return t('newSession')`
//    紧跟 `return t('newSession')`），那句 blank 判断从来没起过作用 —— 死代码。
//    而活宿主 397 个会话里真有 11 个 total=0 的空壳，它们永远不会有名字，
//    对着用户一律显示「新会话」。给个目录名至少能认出「这是哪个工作区的」。
//    ⚠ 不能用 blank:true：blank + idle + 非当前 会被直接跳过（client.js 那条
//    `if (summary.blank === true && basePhase === 'idle' && !isCurrent) continue`），
//    行根本不画。真实场景是「有内容但 DSH 和宿主都没算出标题」。
const C = await shoot(8952, {
  rows: [{ id: 't4', summaryTitle: null, ageMin: 1, cwd: 'D:/Documents/车辆管理工作' }],
  stateBare: ['t4'],
})
console.log('')
console.log('=== ③ 两边都没有标题，但有 cwd ===')
console.log('  ' + JSON.stringify(C))
check('**没标题时用 cwd 末两级当名字**（不是一律「新会话」）',
  C.titles.length === 1 && C.titles[0] === 'Documents/车辆管理工作', JSON.stringify(C.titles))
check('**这一行不再是「新会话」**（空壳会话也能被认出来是哪个工作区的）',
  C.titles.indexOf('新会话') < 0, JSON.stringify(C.titles))

// ③b 连 cwd 都没有 → 才是真·「新会话」
const C2 = await shoot(8957, {
  rows: [{ id: 't9', summaryTitle: null, ageMin: 1, cwd: '' }],
  stateBare: ['t9'],
})
console.log('')
console.log('=== ③b 标题和 cwd 都没有（真·空壳）===')
console.log('  ' + JSON.stringify(C2))
check('**什么都没有才回落「新会话」**',
  C2.titles.length === 1 && C2.titles[0] === '新会话', JSON.stringify(C2.titles))

// ④ 搜索要能搜到兜底来的标题（屏上写着却搜不到＝同一行两张脸）
const D = await shoot(8953, {
  rows: [
    { id: 't5', summaryTitle: null, ageMin: 2 },
    { id: 't6', summaryTitle: null, ageMin: 4 },
  ],
  stateTitles: { t5: '整理加油台账', t6: '核对维修报账' },
  search: '加油',
})
console.log('')
console.log('=== ④ 搜「加油」===')
console.log('  ' + JSON.stringify(D))
check('**搜得到**（标题来自 /state 也要能被搜索命中）',
  D.count === 1 && D.titles[0] === '整理加油台账', JSON.stringify(D.titles))

// ⑤ 零 token 的会话也要有名字（第 139 轮补）
//    readStatePayload 原来有一条「一点有用的都没有就不必占位置」的取舍：
//    total>0 || failed || plan || ctx || todos || events —— 一个 0 token、
//    没计划没待办的会话被整条丢掉，stateMap 里没有它，titleOf 就取不到
//    宿主报的标题，屏上又是「新会话」。真机上这种会话占多数（393 个里
//    大部分不是活跃会话）。这条断言盯的正是「只有 title 也算数」。
const E = await shoot(8954, {
  rows: [
    { id: 't7', summaryTitle: null, ageMin: 3 },
    { id: 't8', summaryTitle: null, ageMin: 6 },
  ],
  stateTitles: { t7: '零用量的会话甲', t8: '零用量的会话乙' },
  zeroUsage: ['t7', 't8'],
})
console.log('')
console.log('=== ⑤ 零 token 会话（total=0，只有标题）===')
console.log('  ' + JSON.stringify(E))
check('**零用量会话也显示真标题**（stateMap 不许把只有 title 的会话丢掉）',
  E.titles.length === 2
  && E.titles.indexOf('零用量的会话甲') >= 0
  && E.titles.indexOf('零用量的会话乙') >= 0,
  JSON.stringify(E.titles))
check('**零用量会话不是「新会话」**',
  E.titles.indexOf('新会话') < 0, JSON.stringify(E.titles))

console.log('')
console.log(failed === 0
  ? '标题兜底、优先级、空会话、搜索四处一致 ✅'
  : '有 ' + failed + ' 项失败 ❌')
process.exit(failed === 0 ? 0 : 1)
