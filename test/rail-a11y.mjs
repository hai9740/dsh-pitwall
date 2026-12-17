// 收起态窄条的键盘与命中区（第 167 轮）
//
// 为什么要有这一组：第 165/166 轮把方点换成来源图标、又加了「＋N」之后，
// 一排 10 颗点意味着**键盘要按 10 次 Tab 才走得出去**；而 16px 的点在触屏上
// 又低于 WCAG 2.5.8 的 24×24 目标。更隐蔽的是读屏：橙/红徽章是视觉上
// 「要不要我管」的全部信息，aria-label 里却只有「哪家 · 哪条」。
//
// 判据分四层：
//   ① 目标：每颗点有 24×24 命中区（视觉仍 16），相邻中心距 ≥ 24；
//   ② 键盘：整条只留一个 Tab 停靠点，↑/↓ 循环、Home/End 到首尾，芯片在链尾；
//   ③ 读屏：状态（等我/失败/已达成）+ 位置（第 n/m）都进 aria-label；
//   ④ 排面：芯片文字不溢出 16px（N 最多两位：MAX_ROWS 14 + 置顶 8）。
import { startServer, launch, openBoard } from './harness.mjs'

const mk = (o) => Object.assign({
  total: 400, failed: false, turnOpen: false, lastStepKind: '', step: null, tools: null,
  verify: null, events: null, git: null, cwd: 'D:/x', plan: false, goal: null,
  todos: null, model: null, ctx: null,
}, o || {})

let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : ''))
}

const TWELVE = [
  ...Array.from({ length: 8 }, (_, i) => ({ id: 'W' + i, title: '等我第 ' + (i + 1) + ' 条', phase: 'wait' })),
  ...Array.from({ length: 4 }, (_, i) => ({ id: 'F' + i, title: '失败第 ' + (i + 1) + ' 条', phase: 'fail' })),
]
const MANY = Array.from({ length: 120 }, (_, i) => ({ id: 'M' + i, title: '今天第 ' + (i + 1) + ' 条', phase: 'idle' }))

// 端口写成名字里带 PORT 的常量：test/port-map.mjs 靠这个名字认出「这组监听哪个口」，
// 直接把数字塞进 mount(9181) 会被漏掉（第 167 轮全量就是因此红了一条）。
const PORT_TWELVE = 9181
const PORT_MANY = 9183

async function mount(port, cases) {
  const sessions = {}
  const byId = {}
  const ids = []
  const now = Date.now()
  cases.forEach((c, i) => {
    ids.push(c.id)
    sessions[c.id] = mk({ total: 1000, failed: c.phase === 'fail', model: { provider: 'magpie', model: 'workbuddy/deepseek-v4.1-flash' } })
    byId[c.id] = { id: c.id, title: c.title, cwd: 'D:/x', updatedAt: now - (i + 1) * 60_000, blank: false, origin: 'user' }
  })
  const server = await startServer(port, { sessions })
  const browser = await launch()
  const { ctx, page } = await openBoard({
    browser, port, settle: 2600, hour: 14,
    context: { viewport: { width: 760, height: 1000 }, deviceScaleFactor: 2 },
    beforeMount: async (p) => {
      await p.evaluate(() => {
        localStorage.clear()
        for (const [k, v] of Object.entries({
          expanded: '0', hinted: '1', width: 'rail', skin: 'biotech', filter: 'all', showall: '1',
        })) localStorage.setItem('dsh-pitwall:' + k, v)
        localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
      })
      await p.evaluate((arg) => {
        const st = new Map()
        for (const c of arg.cases) {
          if (c.phase === 'wait') {
            st.set(c.id, { pendingInteraction: { kind: 'approval', key: 'k' + c.id, toolName: 'Bash', displayReason: { zh: '测试' }, get answerable() { return true }, answer() { return Promise.resolve() } } })
          }
        }
        window.__set(arg.ids, arg.byId, st)
      }, { ids, byId, cases })
    },
  })
  await page.waitForTimeout(900)
  return { server, browser, ctx, page }
}

async function collapseIfOpen(page) {
  const canCollapse = await page.evaluate(() => {
    const btn = document.querySelector('.dsh-pitwall-x')
    if (btn === null) return false
    const r = btn.getBoundingClientRect()
    return btn.closest('[inert]') === null && r.width > 0 && r.height > 0
  })
  if (canCollapse) {
    await page.locator('.dsh-pitwall-x').click()
    await page.waitForTimeout(900)
  }
  await page.addStyleTag({ content: '*{transition:none!important;animation:none!important}' })
}

// ① + ③：12 条，看命中区、间距、aria、roving tabindex、方向键
{
  const a = await mount(PORT_TWELVE, TWELVE)
  const p = a.page
  await collapseIfOpen(p)
  const dom = await p.evaluate(() => {
    const dots = Array.from(document.querySelectorAll('.dsh-pitwall-raildot'))
    const boxes = dots.map((d) => { const b = d.getBoundingClientRect(); return { cx: b.x + b.width / 2, cy: b.y + b.height / 2, w: b.width, h: b.height } })
    const first = dots[0]
    const fb = boxes[0]
    const hitTop = document.elementFromPoint(fb.cx, fb.cy - 11)
    const tabStops = dots.map((d) => d.tabIndex)
    const labels = dots.map((d) => d.getAttribute('aria-label') || '')
    const chip = document.querySelector('.dsh-pitwall-railmore')
    return {
      n: dots.length,
      boxes,
      hitOk: hitTop !== null && hitTop.closest('.dsh-pitwall-raildot') === first,
      tabStops,
      labels,
      chipText: chip === null ? null : chip.textContent,
      chipAria: chip === null ? null : (chip.getAttribute('aria-label') || ''),
      chipFont: chip === null ? null : getComputedStyle(chip).fontSize,
    }
  })
  check('**12 条 → 10 个槽位（9 会话 + 1 芯片）**', dom.n === 10, 'dots=' + dom.n)
  // 间距：相邻中心距 ≥ 24（WCAG 2.5.8 的 spacing 例外）
  let minGap = 999
  for (let i = 1; i < dom.boxes.length; i += 1) minGap = Math.min(minGap, dom.boxes[i].cy - dom.boxes[i - 1].cy)
  check('**相邻方点中心距 ≥ 24px**', minGap >= 23.9, 'minPitch=' + minGap.toFixed(1))
  check('**16px 视觉外面有 24px 命中区**（点中心上方 11px 仍命中）', dom.hitOk === true, 'hit=' + dom.hitOk)
  // roving：只有一颗 tabIndex=0，其余（含芯片）-1
  const zeros = dom.tabStops.filter((v) => v === 0).length
  check('**整条只有 1 个 Tab 停靠点**（其余 tabIndex=-1）', zeros === 1 && dom.tabStops[9] === -1, 'stops=' + JSON.stringify(dom.tabStops))
  check('**读屏念状态**：第一颗是「等我」', dom.labels[0].includes('等我') && dom.labels[0].includes('1/9'), 'label=' + dom.labels[0])
  check('**读屏念状态**：失败颗说「失败」', dom.labels.slice(0, 9).some((s) => s.includes('失败')), 'labels=' + dom.labels.slice(0, 9).join(' | '))
  check('**芯片说精确条数**：aria 含 3', dom.chipAria !== null && dom.chipAria.includes('3'), 'aria=' + dom.chipAria)
  check('**芯片字号 ≥ 9px**', dom.chipFont === '9px', 'font=' + dom.chipFont)

  // 键盘：聚焦第一颗 → ↓ 到第二颗 → End 到芯片 → Home 回第一颗
  await p.evaluate(() => document.querySelectorAll('.dsh-pitwall-raildot')[0].focus())
  const activeIdx = () => p.evaluate(() => {
    const list = Array.from(document.querySelectorAll('.dsh-pitwall-raildot'))
    return { i: list.indexOf(document.activeElement), cls: document.activeElement.className }
  })
  await p.keyboard.press('ArrowDown')
  let st = await activeIdx()
  check('**↓ 移到第二颗**', st.i === 1, 'active=' + st.i)
  await p.keyboard.press('End')
  st = await activeIdx()
  check('**End 落到芯片**', st.i === 9 && /railmore/.test(st.cls), 'active=' + st.i + ' ' + st.cls)
  await p.keyboard.press('Home')
  st = await activeIdx()
  check('**Home 回到第一颗**', st.i === 0, 'active=' + st.i)
  await p.keyboard.press('ArrowUp')
  st = await activeIdx()
  check('**↑ 从第一颗绕到芯片**', st.i === 9, 'active=' + st.i)

  await a.browser.close()
  await a.server.close()
}

// ④：条数很多时（R209 全量渲染后可达三位数），芯片文字仍要在 16px 里放得下：>99 只写 +99，精确数进 aria/title
{
  const b = await mount(PORT_MANY, MANY)
  const p = b.page
  await collapseIfOpen(p)
  const dom = await p.evaluate(() => {
    const chip = document.querySelector('.dsh-pitwall-railmore')
    return {
      text: chip === null ? null : chip.textContent,
      aria: chip === null ? null : (chip.getAttribute('aria-label') || ''),
      title: chip === null ? null : (chip.getAttribute('title') || ''),
      // 不能用 scrollWidth：::before 把命中区外扩 4px，scrollWidth 会算成 24。
      textW: chip === null ? null : (function () {
        const r = document.createRange(); r.selectNodeContents(chip)
        return r.getBoundingClientRect().width
      })(),
    }
  })
  check('**芯片文字不溢出 16px**（120 条 → 111 条没画，标签封顶 +99）', dom.text === '+99' && dom.textW !== null && dom.textW <= 14, 'text=' + dom.text + ' w=' + (dom.textW === null ? 'null' : dom.textW.toFixed(1)))
  check('**精确条数仍可读**：aria/title 含 111', dom.aria !== null && dom.aria.includes('111') && dom.title !== null && dom.title.includes('111'), 'aria=' + dom.aria)
  await b.browser.close()
  await b.server.close()
}

console.log(failed === 0 ? '\n全部通过' : '\n有 ' + failed + ' 条失败')
process.exit(failed === 0 ? 0 : 1)
