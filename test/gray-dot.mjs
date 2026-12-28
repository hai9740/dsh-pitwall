// 灰圆点/相位同源回归（第 94 轮；R278 按新口径重写）
//
// R277/R278 口径：父行相位 = 自身相位 + 子会话只贡献 wait/run；子失败不再上浮成父行 fail，
// 只在父行 subCounts「x 败」与自己展开的子会话行里体现。所以本组现在守三件事：
//   A 父自身失败（state.failed）→ data-phase=fail / data-fail=1 / 圆点 data-fail=1 / 进「失败」组 / 能被「失败」筛选选中；
//   B 子会话失败（statusMap 没有条目，或只有空条目 {}）→ 父行不 fail（idle），但 subCounts 仍显示「1 败」；
//   C 孩子在等 / 在跑 → 父行 wait / run（eff 仍来自 groupPhase），与圆点属性同源。
//
// 只用宿主真的会发的字段：stateMap.failed（宿主 state），
// statusMap 只有 {running, pendingInteraction, completionUnread} —— **没有 failed**。
// 夹具里 kF 故意不给 status 条目，kF2 给空条目 {}。
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = Number(process.env.PITWALL_GRAYDOT_PORT || 8988)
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
const f = get('己-孩子挂了有status')
const idle = get('戊-纯空闲')
const w = get('丙-孩子在等')
const run = get('丁-孩子在跑')
check('R278 甲(孩子挂了自己空闲) data-phase=idle、data-fail 为空（子失败不再上浮）', a && a.phase === 'idle' && a.fail === null, a ? 'data-phase=' + a.phase + ' data-fail=' + a.fail : '缺行')
check('R278 甲 圆点 data-fail 为空（不再被标成玫红失败）', a && a.dotFail === null, a ? 'dot data-fail=' + a.dotFail : '缺行')
check('R278 乙(自己挂了) 仍 fail：data-phase=fail、data-fail=1、圆点 data-fail=1', b && b.phase === 'fail' && b.fail === '1' && b.dotFail === '1', b ? 'phase=' + b.phase + ' fail=' + b.fail + ' dotFail=' + b.dotFail : '缺行')
check('R278 乙 圆点不是灰的（≠ 戊纯空闲）', !!b && !!idle && b.dotBg !== idle.dotBg, (b ? b.dotBg : '?') + ' vs ' + (idle ? idle.dotBg : '?'))
check('R278 乙 有状态带底色（--pw-state 非空）', !!b && b.pwState !== '', b ? b.pwState : '缺行')
check('R278 甲 不在「失败」组里（落在非失败组）', !!a && !/失败/.test(a.group), a ? a.group : '缺行')
check('R278 己(孩子挂了+status空条目) data-phase=idle、data-fail 为空（不上浮）', f && f.phase === 'idle' && f.fail === null, f ? 'data-phase=' + f.phase + ' data-fail=' + f.fail : '缺行')
check('R278 丙(孩子在等) data-phase=wait、圆点 data-ping=1', w && w.phase === 'wait' && w.dotPing === '1', w ? 'phase=' + w.phase + ' ping=' + w.dotPing : '缺行')
check('R278 丁(孩子在跑) data-phase=run、圆点 data-run=1', run && run.phase === 'run' && run.dotRun === '1', run ? 'phase=' + run.phase + ' run=' + run.dotRun : '缺行')
check('R278 副标题里甲与己都仍有「1 败」（子失败仍进 subCounts）', !!a && /1\s*败/.test(a.sub) && !!f && /1\s*败/.test(f.sub), (a ? a.sub : '缺行') + ' || ' + (f ? f.sub : '缺行'))
check('R278 读屏串里乙说的是「失败」、甲不再说「失败」', !!b && /失败/.test(b.label || '') && !!a && !/失败/.test(a.label || ''), (b ? b.label : '缺行') + ' || ' + (a ? a.label : '缺行'))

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
  const hitB = Array.isArray(after) && after.indexOf('乙-自己挂了') >= 0
  const hitA = Array.isArray(after) && after.indexOf('甲-孩子挂了') >= 0
  if (hitB && !hitA) {
    ok.push('R278 点「失败」筛出父自身失败的乙，不含子失败的甲')
  } else {
    fails.push('R278 点「失败」应筛出乙且不含甲 | after=' + JSON.stringify(after))
  }
}

await ctx.close()
await browser.close()
server.close()
process.exit(fails.length === 0 ? 0 : 1)
