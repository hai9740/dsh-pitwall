// 焦点环偏移必须**真的只有两档**，且兜底规则必须真的生效（第 139 轮，第 45 组）
//
// 为什么单开一组：press-feedback.mjs 里那条焦点断言是**纯文本正则**，
// 判据是「源码里有 outline-offset: 3px」——「有这条规则」为真，「它生效」为假。
// 实测（第 139 轮）：面板里三套偏移同时存在（1px / 2px / 3px），
// 我第 138 轮加的 3px 兜底**一次都没生效过**，而那条正则照样全绿。
//
// 到底怎么被盖掉的（枚举了 3 个 stylesheet 才看清）：
//   规则 1  .dsh-pitwall-node :where(button, ...):focus-visible  → offset 3px   特异度 (0,2,0)
//   规则 2  .dsh-pitwall-rail:focus-visible, .card, .row, .seg button, .x, .menu button
//                                                                → offset 2px   特异度 (0,2,0)
//   规则 3  [data-skin]:not([data-skin="none"]) .dsh-pitwall-row:focus-visible, ...
//                                                                → 只写 outline-color  特异度 (0,4,0)
//   规则 1 与规则 2 特异度相同，规则 2 在源码更靠后 → 后者胜，offset 取 2px；
//   规则 3 特异度最高，但只覆盖颜色 → 薄荷色。
//   合起来屏上是「2px 薄荷环」——**颜色和偏移来自两条不同的规则**，谁也说不清生效的是哪套。
//
// 修法：偏移收进 --pw-focus-offset(3px) / --pw-focus-offset-tight(2px)，
// 所有焦点规则只许引用变量。本组测试就是那个「生效」的判据。
//
// ⚠ 本组必须读 computed style，不能读源码文本 —— 否则重演同一个错。
// ⚠ 第二个坑（我第一版踩了）：`el.focus()` **不触发 :focus-visible**。
//   :focus-visible 的判据是「用户用键盘/无障碍方式聚焦」，程序化 focus() 在按钮上
//   被判定为「不是键盘操作」，规则不生效，computed outline-offset 全读成 0px，
//   30 个元素一个都对不上。必须**按 Tab 键**走查 —— 这才是真的「键盘焦点」。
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

async function shoot(port) {
  const sessions = {}
  const now = Date.now()
  sessions.P1 = mk({ total: 800, turnOpen: true })
  sessions.k1 = mk({ total: 300 })
  sessions.P2 = mk({ total: 1200, plan: true })
  sessions.P3 = mk({ total: 500 })
  const server = await startServer(port, { sessions })
  const browser = await launch()
  const { ctx, page } = await openBoard({
    browser, port, settle: 2600, hour: 14,
    context: { viewport: { width: 900, height: 700 }, deviceScaleFactor: 1 },
    beforeMount: async (p) => {
      await p.evaluate((arg) => {
        localStorage.clear()
        for (const [k, v] of Object.entries({
          expanded: '1', hinted: '1', width: 'full', skin: 'biotech', filter: 'all', showall: '1',
        })) localStorage.setItem('dsh-pitwall:' + k, v)
        localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
        const byId = {}
        const st = new Map()
        const ap = () => ({
          pendingInteraction: {
            kind: 'approval', key: 'k', toolName: 'Bash', displayReason: { zh: '要批准' },
            get answerable() { return true }, answer() { return Promise.resolve() },
          },
        })
        byId.P1 = { id: 'P1', title: 'P1-在跑', cwd: 'D:/x', updatedAt: arg.now - 60000, blank: false, origin: 'user' }
        byId.k1 = { id: 'k1', parentId: 'P1', title: 'k1', cwd: 'D:/x', updatedAt: arg.now - 120000, blank: false, origin: 'subagent' }
        byId.P2 = { id: 'P2', title: 'P2-孩子在等', cwd: 'D:/x', updatedAt: arg.now - 180000, blank: false, origin: 'user' }
        byId.P3 = { id: 'P3', title: 'P3-普通', cwd: 'D:/x', updatedAt: arg.now - 240000, blank: false, origin: 'user' }
        st.set('P2', ap())
        window.__set(Object.keys(byId), byId, st)
      }, { now })
    },
  })
  await page.waitForTimeout(3000)

  // 用 Tab 走查：每按一次 Tab，读 document.activeElement 的 computed outline
  // 走 60 步（面板里可聚焦元素约 30 个，留一倍余量防重入）
  const walked = []
  for (let i = 0; i < 60; i += 1) {
    await page.keyboard.press('Tab')
    const r = await page.evaluate(() => {
      const el = document.activeElement
      if (!el || el === document.body) return null
      const cs = getComputedStyle(el)
      const cls = (el.className && el.className.baseVal !== undefined ? el.className.baseVal : el.className) || ''
      const mine = String(cls).split(' ').filter((x) => x.indexOf('dsh-pitwall') === 0)
      return {
        cls: mine.length ? mine.join('.') : el.tagName.toLowerCase(),
        inPanel: mine.length > 0,
        off: cs.outlineOffset,
        color: cs.outlineColor,
        style: cs.outlineStyle,
        width: cs.outlineWidth,
        fv: el.matches(':focus-visible'),
        current: el.getAttribute('data-current') === '1',
      }
    })
    if (r !== null && r.inPanel) walked.push(r)
  }

  const vars = await page.evaluate(() => {
    const node = document.querySelector('.dsh-pitwall-node')
    const cs = getComputedStyle(node)
    return {
      base: cs.getPropertyValue('--pw-focus-offset').trim(),
      tight: cs.getPropertyValue('--pw-focus-offset-tight').trim(),
    }
  })

  await ctx.close()
  await browser.close()
  server.close()
  return { walked, vars }
}

const R = await shoot(8960)

console.log('=== ① Tab 走查：面板里每个可聚焦元素真正生效的 outline-offset ===')
const seen = new Map()
for (const w of R.walked) {
  const key = w.cls + '|' + w.off
  if (!seen.has(key)) seen.set(key, w)
}
for (const w of seen.values()) {
  console.log('  ' + (w.off + '    ').slice(0, 6) + w.cls +
    (w.current ? ' [当前颗]' : '') + '  ' + w.style + ' ' + w.width + ' ' + w.color)
}
console.log('  走查到的面板元素 ' + R.walked.length + ' 个（去重 ' + seen.size + ' 种）')

// 「当前颗」是身份标记（1px 贴死圆点），不是焦点环，从两档统计里排除
const ringOffsets = [...new Set(R.walked.filter((w) => !w.current).map((w) => w.off))]
const dotOffsets = [...new Set(R.walked.filter((w) => w.current).map((w) => w.off))]
console.log('  焦点环偏移集合 ' + JSON.stringify(ringOffsets) + '；当前颗身份标记 ' + JSON.stringify(dotOffsets))

check('**焦点环偏移只有两档：3px 和 2px**（出现第三个值就说明又有人各改一半）',
  ringOffsets.length === 2 && ringOffsets.indexOf('3px') >= 0 && ringOffsets.indexOf('2px') >= 0,
  JSON.stringify(ringOffsets))

check('**没有任何焦点环落在 1px**（1px 是第 138 轮之前六处字面量的遗留，必须全部改走变量）',
  ringOffsets.indexOf('1px') < 0, JSON.stringify(ringOffsets))

check('**走查真的覆盖到了元素**（少于 5 个说明 Tab 没进面板，后面的断言都不算数）',
  R.walked.length >= 5, R.walked.length + ' 个')

console.log('')
console.log('=== ② 兜底规则对「没被点名」的按钮是否生效 ===')
// 兜底规则的特征：薄荷色 rgb(127,217,180) + 3px。被点名的五条都是 tight(2px)。
const fallback = R.walked.filter((w) => /127,\s*217,\s*180/.test(w.color) && w.off === '3px')
const fallbackAny = R.walked.filter((w) => w.off === '3px')
if (fallbackAny.length) {
  console.log('  3px 那档的元素：' + JSON.stringify(fallbackAny.map((w) => w.cls + ' ' + w.color).slice(0, 8)))
} else {
  console.log('  ⚠ 一个 3px 都没有 —— 兜底规则没生效，或走查没走到没被点名的按钮')
}
check('**兜底规则真的生效**：有元素落到 3px 那档（第 138 轮写死 3px 时实测全是 2px）',
  fallback.length > 0, '3px 元素 ' + fallbackAny.length + ' 个 / 其中薄荷色 ' + fallback.length + ' 个')

console.log('')
console.log('=== ③ 两条变量本身 ===')
console.log('  --pw-focus-offset       = ' + (R.vars.base || '（空）'))
console.log('  --pw-focus-offset-tight = ' + (R.vars.tight || '（空）'))
check('**--pw-focus-offset 是 3px**', R.vars.base === '3px', R.vars.base)
check('**--pw-focus-offset-tight 是 2px**', R.vars.tight === '2px', R.vars.tight)

// ④ 反向约束：贴着行边框的小圆按钮必须是 2px 那档。
//    ⚠ 名单要精确 —— `.dsh-pitwall-x` 不在这里：它是**表头**关闭按钮（24×24，四周有留白），
//    归 L893 那条 3px 规则。第一版我把它算进「小圆按钮」，结果读出一半 3px 一半 2px 判红，
//    红的是我的判据不是代码。真正紧贴行缘的是这五个：
//    raildot（窄条里 14×14）、ans button（批准按钮）、stopb / go（行尾 18×18）、kidbtn（行缘）。
const smallOnes = R.walked.filter((w) => /(^|\.)dsh-pitwall-(go|stopb|kidbtn|ans|ansy|ansn)$/.test(w.cls))
console.log('')
console.log('=== ④ 贴行缘的小圆按钮那一档 ===')
console.log('  找到 ' + smallOnes.length + ' 个：' + JSON.stringify([...new Set(smallOnes.map((w) => w.cls + '=' + w.off))]))
check('**贴行缘的小圆按钮（go/stopb/kidbtn/ans）用 2px 那档**',
  smallOnes.length > 0 && smallOnes.every((w) => w.off === '2px'),
  smallOnes.length === 0 ? '一个都没走到（夹具缺元素，本断言视为失败）' : JSON.stringify([...new Set(smallOnes.map((w) => w.off))]))

// ⑤ 反向的另一半：表头那些 24×24 的按钮（x / rf / w / more / jump / dock）用 3px 那档
const headOnes = R.walked.filter((w) => /(^|\.)dsh-pitwall-(x|rf|w|more|jump|badge|todaybtn|periodbtn|dock)$/.test(w.cls) || /dsh-pitwall-(todaybtn|periodbtn|jump)$/.test(w.cls))
console.log('')
console.log('=== ⑤ 表头按钮那一档 ===')
console.log('  找到 ' + headOnes.length + ' 个：' + JSON.stringify([...new Set(headOnes.map((w) => w.cls + '=' + w.off))]))
check('**表头按钮（x/rf/w/more/jump/todaybtn/periodbtn/dock）用 3px 那档**（它们四周有留白，环不该贴着边缘）',
  headOnes.length > 0 && headOnes.every((w) => w.off === '3px'),
  headOnes.length === 0 ? '一个都没走到（夹具缺元素，本断言视为失败）' : JSON.stringify([...new Set(headOnes.map((w) => w.off))]))

console.log('')
console.log(failed === 0
  ? '焦点环偏移：两档、都来自变量、兜底规则真的生效 ✅'
  : '有 ' + failed + ' 项失败 ❌')
process.exit(failed === 0 ? 0 : 1)
