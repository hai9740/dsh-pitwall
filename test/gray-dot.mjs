// 灰圆点回归：孩子挂了但 statusMap 里没有条目时，父行的圆点必须是玫红、不是灰的。
//
// 为什么单独一组（第 94 轮，可观测十审）：
//   第 88 轮我把九处 data-* 从 row.phase 换成 eff（= groupPhase ?? phase），
//   修好了「甲（孩子挂了）的圆点是灰的」。但可观测十审实测：
//     「groupPhase 在 28 组 457 条里一次都没被断言过，也没有任何夹具造过
//      『孩子挂了』的父行。你今天修对了，明天谁把 eff 改回 row.phase，套件照样全绿。」
//   这组就是他留的探针（rev10-a-graydot.mjs），直接搬过来当回归。
//
// 只用宿主真的会发的字段：stateMap.failed（宿主 state），
// statusMap 只有 {running, pendingInteraction, completionUnread} —— **没有 failed**。
// 所以「孩子挂了」必须走 stateMap；夹具里 statusMap 故意不给 kF 条目。
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 8988
const now = Date.now()

// 宿主 payload：收拾会话 state（failed 只在这里）
const payload = {
  sessions: {
    kF: { failed: true },        // 甲的孩子：挂了。**statusMap 里故意不给它条目**
    kF2: { failed: true },       // 己的孩子：挂了，但 status 有条目 {}
    j2: { failed: true },        // 乙自己：挂了
    kR: { turnOpen: true },      // 丁的孩子：在跑（靠 statusMap.running）
  },
}

const server = await startServer(PORT, payload)
const browser = await launch()
const { ctx, page } = await openBoard({
  browser, port: PORT, settle: 1800, hour: 14,
  context: { viewport: { width: 1200, height: 900 }, deviceScaleFactor: 1 },
  beforeMount: async (p) => {
    await p.evaluate((n) => {
      localStorage.clear()
      localStorage.setItem('dsh-pitwall:expanded', '1')
      localStorage.setItem('dsh-pitwall:hinted', '1')
      localStorage.setItem('dsh-pitwall:width', 'full')
      localStorage.setItem('dsh-pitwall:skin', 'neutral')
      localStorage.setItem('dsh-pitwall:filter', 'all')
      localStorage.setItem('dsh-pitwall:showall', '1')
      localStorage.setItem('dsh-pitwall:fx', 'off')
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
      const base = { cwd: 'D:/x', updatedAt: n - 60000, blank: false, origin: 'user' }
      const kid = (id, parentId, title, at) => ({ id, parentId, title, cwd: 'D:/x', updatedAt: at, blank: false, origin: 'subagent' })
      window.__set(['j1', 'kF', 'j2', 'j3', 'kW', 'j4', 'kR', 'j5', 'j6', 'kF2', 'j7', 'kD'], {
        j1: Object.assign({}, base, { id: 'j1', title: '甲-孩子挂了' }),
        kF: kid('kF', 'j1', '甲的孩子', n - 61000),
        j2: Object.assign({}, base, { id: 'j2', title: '乙-自己挂了' }),
        j3: Object.assign({}, base, { id: 'j3', title: '丙-孩子在等' }),
        kW: kid('kW', 'j3', '丙的孩子', n - 62000),
        j4: Object.assign({}, base, { id: 'j4', title: '丁-孩子在跑' }),
        kR: kid('kR', 'j4', '丁的孩子', n - 63000),
        j5: Object.assign({}, base, { id: 'j5', title: '戊-纯空闲' }),
        j6: Object.assign({}, base, { id: 'j6', title: '己-孩子挂了有status' }),
        kF2: kid('kF2', 'j6', '己的孩子', n - 64000),
        j7: Object.assign({}, base, { id: 'j7', title: '庚-孩子完成未读' }),
        kD: kid('kD', 'j7', '庚的孩子', n - 65000),
      }, new Map([
        ['j2', {}],
        ['kF2', {}],                 // 有条目，但没有 failed 字段
        ['kW', { pendingInteraction: {
          kind: 'approval', key: 'k1', toolName: 'Bash',
          displayReason: { zh: '删 6 个包' }, get answerable() { return true }, answer() { return Promise.resolve() },
        } }],
        ['kR', { running: true }],
        ['kD', { completionUnread: true }],
      ]))
    }, now)
  },
})
await page.waitForTimeout(1200)

const out = await page.evaluate(() => {
  const P = 'dsh-pitwall-'
  const body = document.querySelector('.' + P + 'body')
  const kidsByRow = {}
  const result = { rows: [], groups: [], bodyText: body ? body.innerText : '' }
  if (!body) return result
  let group = ''
  for (const el of body.children) {
    const cls = String(el.className || '')
    if (cls.indexOf(P + 'group') >= 0) {
      group = el.innerText.replace(/\s+/g, ' ').trim()
      result.groups.push({ text: group, phase: el.getAttribute('data-phase') })
      continue
    }
    if (cls.indexOf(P + 'kid') >= 0) {
      const parentId = el.getAttribute('data-kid-of') || ''
      const ttl = el.querySelector('.' + P + 'kidttl')
      const rec = { title: ttl ? ttl.textContent : '', phase: el.getAttribute('data-phase') }
      ;(kidsByRow[group] = kidsByRow[group] || []).push(rec)
      continue
    }
    if (cls.indexOf(P + 'row') < 0) continue
    const ttl = el.querySelector('.' + P + 'ttl')
    const sub = el.querySelector('.' + P + 'sub')
    const dot = el.querySelector('.' + P + 'dot')
    const sbar = el.querySelector('.' + P + 'sbar')
    const cs = dot ? getComputedStyle(dot) : null
    const sb = getComputedStyle(el).getPropertyValue('--pw-state').trim()
    const kidTitles = []
    // 紧跟在本行后面的子行
    let sib = el.nextElementSibling
    while (sib && String(sib.className || '').indexOf(P + 'kid') >= 0) {
      const kt = sib.querySelector('.' + P + 'kidttl')
      kidTitles.push((kt ? kt.textContent : '') + '[' + sib.getAttribute('data-phase') + ']')
      sib = sib.nextElementSibling
    }
    result.rows.push({
      group,
      title: ttl ? ttl.textContent : '',
      phase: el.getAttribute('data-phase'),
      fail: el.getAttribute('data-fail'),
      done: el.getAttribute('data-done'),
      arrow: el.getAttribute('data-cur'),
      sub: sub ? sub.textContent : '',
      label: el.getAttribute('aria-label'),
      dotInline: dot ? dot.getAttribute('style') : null,
      // R272：视觉改由内联 SVG 负责，状态色挂在 .dot 的 color 上（currentColor 链路）；圆点底色恒为透明
      dotBg: cs ? cs.color : null,
      dotRun: dot ? dot.getAttribute('data-run') : null,
      dotFail: dot ? dot.getAttribute('data-fail') : null,
      dotPing: dot ? dot.getAttribute('data-ping') : null,
      pwState: sb,
      sbarBefore: sbar ? getComputedStyle(sbar, '::before').backgroundColor : null,
      kidTitles,
    })
  }
  const seg = document.querySelector('.' + P + 'filters')
  result.filters = seg ? [...seg.querySelectorAll('button')].map((b) => b.innerText.replace(/\s+/g, ' ').trim()) : null
  return result
})

console.log('=== 分组头（渲染出来的顺序）===')
for (const g of out.groups) console.log('  [' + g.phase + '] ' + g.text)
console.log('')
console.log('=== 每一行：同源检查表 ===')
const pad = (s, n) => String(s === null || s === undefined ? 'null' : s).padEnd(n)
for (const r of out.rows) {
  console.log('  ' + pad(r.title, 20) + ' phase=' + pad(r.phase, 5) + ' data-fail=' + pad(r.fail, 5) + ' dot.fail=' + pad(r.dotFail, 5) + ' dot.bg=' + pad(r.dotBg, 22) + ' --pw-state=' + pad(r.pwState, 22) + ' 组=' + r.group)
  console.log('      sub=' + JSON.stringify(r.sub) + '  子=' + JSON.stringify(r.kidTitles))
  console.log('      label=' + JSON.stringify(r.label))
}
console.log('')
console.log('=== chips ===')
console.log('  ' + JSON.stringify(out.filters))

// 断言区（我只信自己量的）
const byTitle = {}
for (const r of out.rows) (byTitle[r.title] = byTitle[r.title] || []).push(r)
const get = (t) => (byTitle[t] && byTitle[t][0]) || null
const fails = []
const ok = []
function check(name, cond, detail) {
  ;(cond ? ok : fails).push(name + (detail ? ' | ' + detail : ''))
}

const a = get('甲-孩子挂了')
const b = get('乙-自己挂了')
check('甲(孩子挂了) data-phase=fail', a && a.phase === 'fail', a ? 'data-phase=' + a.phase : '缺行')
check('甲 data-fail=1', a && a.fail === '1', a ? 'data-fail=' + a.fail : '缺行')
check('甲 圆点 data-fail=1', a && a.dotFail === '1', a ? 'dot data-fail=' + a.dotFail : '缺行')
check('甲 圆点底色 = 乙 圆点底色', !!a && !!b && a.dotBg === b.dotBg, (a ? a.dotBg : '?') + ' vs ' + (b ? b.dotBg : '?'))
check('甲 圆点不是灰的（≠ 戊纯空闲）', !!a && !!get('戊-纯空闲') && a.dotBg !== get('戊-纯空闲').dotBg, (a ? a.dotBg : '?') + ' vs ' + (get('戊-纯空闲') ? get('戊-纯空闲').dotBg : '?'))
check('甲 状态带底色 = 乙 状态带底色', !!a && !!b && a.pwState === b.pwState, (a ? a.pwState : '?') + ' vs ' + (b ? b.pwState : '?'))
check('甲 落在「失败」组里', !!a && /失败/.test(a.group), a ? a.group : '缺行')
check('己(孩子挂了+status条目) data-fail=1', !!get('己-孩子挂了有status') && get('己-孩子挂了有status').fail === '1', get('己-孩子挂了有status') ? 'data-fail=' + get('己-孩子挂了有status').fail : '缺行')
check('丙(孩子在等) data-phase=wait', !!get('丙-孩子在等') && get('丙-孩子在等').phase === 'wait', get('丙-孩子在等') ? get('丙-孩子在等').phase : '缺行')
check('丁(孩子在跑) data-phase=run', !!get('丁-孩子在跑') && get('丁-孩子在跑').phase === 'run', get('丁-孩子在跑') ? get('丁-孩子在跑').phase : '缺行')
check('副标题里甲有「1 败」', !!a && /1\s*败/.test(a.sub), a ? a.sub : '缺行')
check('读屏串里甲说的是「失败」而不是「刚刚」', !!a && /失败/.test(a.label || ''), a ? a.label : '缺行')

console.log('')
for (const s of ok) console.log('  ✓ ' + s)
for (const s of fails) console.log('  ✗ ' + s)
console.log('')
console.log('小结：' + ok.length + ' 条过 / ' + fails.length + ' 条不过')

// 点「失败」筛选，看甲能不能被筛出来（用户真正会做的事）
const clicked = await page.evaluate(() => {
  const P = 'dsh-pitwall-'
  const seg = document.querySelector('.' + P + 'filters')
  if (!seg) return { ok: false }
  const btn = [...seg.querySelectorAll('button')].find((x) => /失败/.test(x.innerText))
  if (!btn) return { ok: false }
  btn.click()
  return { ok: true }
})
if (clicked.ok) {
  await page.waitForTimeout(700)
  const after = await page.evaluate(() => {
    const P = 'dsh-pitwall-'
    const body = document.querySelector('.' + P + 'body')
    if (!body) return null
    return [...body.querySelectorAll('.' + P + 'ttl')].map((x) => x.textContent)
  })
  console.log('')
  console.log('点「失败」后剩下的行：' + JSON.stringify(after))
  const hit = Array.isArray(after) && after.indexOf('甲-孩子挂了') >= 0
  console.log(hit ? '  ✓ 甲（孩子挂了）能被「失败」筛出来' : '  ✗ 甲筛不出来 —— chip 说失败，点进去没有它')
}

await ctx.close()
await browser.close()
server.close()
process.exit(fails.length === 0 ? 0 : 1)
