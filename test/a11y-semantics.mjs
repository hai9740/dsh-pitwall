// 无障碍语义：按钮里不许再套按钮（第 178 轮）
//
// 十人评审 a11y 得分最低（62），原话两条：
//   ① `client.js:7176` 行容器是 role="button"，行里 `client.js:7490` 又放了
//      「展开子会话」的真 <button> —— button 里套 button 是无效 ARIA，
//      读屏会把子按钮当装饰吞掉（子会话根本进不去）。
//   ② 收起态 `.dsh-pitwall-rail` 也是 role="button"，里面 10 颗方点和主数字
//      全是按钮 —— 三层嵌套，读屏只认最外层。
//
// 这一组用真实浏览器量三件事：
//   A 展开态：行是 listitem（可聚焦但不是按钮，也不冒充 group），子按钮仍在、可被读到；
//   B 收起态：窄带是 group，主数字 railstat-main 是唯一 Tab 入口，方点各有名字；
//   C 全局面板里不存在 `button button` / `[role=button] [role=button]`。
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

const PORT_EXPANDED = 9080
const PORT_RAIL = 9081

async function mount(port, width) {
  const server = await startServer(port, { sessions: { P: mk({ total: 1200, model: { provider: 'magpie', model: 'workbuddy/deepseek-v4.1-flash' } }) } })
  const browser = await launch()
  const { ctx, page } = await openBoard({
    browser, port, settle: 2600, hour: 14,
    context: { viewport: { width: 760, height: 900 }, deviceScaleFactor: 2 },
    beforeMount: async (p) => {
      await p.evaluate((arg) => {
        localStorage.clear()
        for (const [k, v] of Object.entries({
          expanded: arg.width === 'rail' ? '0' : '1', hinted: '1', width: arg.width, skin: 'biotech', filter: 'all', showall: '1',
        })) localStorage.setItem('dsh-pitwall:' + k, v)
        localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
        const now = Date.now()
        const byId = {
          P: { id: 'P', title: '父会话', cwd: 'D:/x', updatedAt: now - 60000, blank: false, origin: 'user' },
          K1: { id: 'K1', parentId: 'P', title: '子一', cwd: 'D:/x', updatedAt: now - 120000, blank: false, origin: 'subagent' },
          K2: { id: 'K2', parentId: 'P', title: '子二', cwd: 'D:/x', updatedAt: now - 180000, blank: false, origin: 'subagent' },
        }
        const st = new Map([['K1', {}], ['K2', {}]])
        window.__set(['P', 'K1', 'K2'], byId, st)
      }, { width })
    },
  })
  await page.waitForTimeout(2200)
  return { server, browser, ctx, page }
}

// A：展开态
{
  const a = await mount(PORT_EXPANDED, 'full')
  const dom = await a.page.evaluate(() => {
    const panel = document.querySelector('.dsh-pitwall-card')
    const row = panel ? panel.querySelector('.dsh-pitwall-row') : null
    const kidbtn = row ? row.querySelector('.dsh-pitwall-kidbtn') : null
    const scope = panel || document
    const pr = panel ? panel.getBoundingClientRect() : null
    const footBtns = panel ? [...panel.querySelectorAll('button')].filter((b) => {
      const r = b.getBoundingClientRect()
      return pr && r.bottom > pr.bottom - 52 && r.top < pr.bottom
    }).map((b) => {
      const r = b.getBoundingClientRect()
      return { c: b.className, w: Math.round(r.width), h: Math.round(r.height) }
    }) : []
    return {
      hasPanel: panel !== null,
      rowRole: row ? row.getAttribute('role') : null,
      rowTab: row ? row.tabIndex : -1,
      rowAria: row ? (row.getAttribute('aria-label') || '') : '',
      kidTag: kidbtn ? kidbtn.tagName : null,
      kidName: kidbtn ? (kidbtn.getAttribute('aria-label') || kidbtn.textContent || '') : '',
      nested: scope.querySelectorAll('button button, [role="button"] [role="button"]').length,
      footBtns,
    }
  })
  check('**展开态：行是 listitem，不再冒充按钮或分组**', dom.hasPanel && dom.rowRole === 'listitem', 'role=' + dom.rowRole)
  check('**展开态：行仍可聚焦（tabIndex 0）且有名字**', dom.rowTab === 0 && dom.rowAria.length > 0, 'tab=' + dom.rowTab + ' aria=' + dom.rowAria.slice(0, 30))
  check('**展开态：行里保留真按钮（子会话）**', dom.kidTag === 'BUTTON' && dom.kidName.length > 0, 'tag=' + dom.kidTag + ' name=' + dom.kidName.slice(0, 30))
  check('**展开态：面板内没有按钮套按钮**', dom.nested === 0, 'nested=' + dom.nested)
  const smallFoot = dom.footBtns.filter((b) => b.w < 24 || b.h < 24)
  check('**展开态：底栏每个按钮命中区至少 24×24**', smallFoot.length === 0, smallFoot.length ? JSON.stringify(smallFoot) : dom.footBtns.map((b) => b.w + '×' + b.h).join(','))
  await a.ctx.close(); await a.browser.close(); a.server.close()
}

// B：收起态
{
  const a = await mount(PORT_RAIL, 'rail')
  const p = a.page
  const dom = await p.evaluate(() => {
    const panel = document.querySelector('.dsh-pitwall-card')
    const rail = document.querySelector('.dsh-pitwall-rail')
    const stat = document.querySelector('.dsh-pitwall-railstat')
    const main = document.querySelector('.dsh-pitwall-railstat-main')
    return {
      hasPanel: panel !== null,
      railRole: rail ? rail.getAttribute('role') : null,
      railTab: rail ? rail.tabIndex : 0,
      statRole: stat ? stat.getAttribute('role') : null,
      mainRole: main ? main.tagName : null,
      mainTab: main ? main.tabIndex : -1,
      mainExpanded: main ? main.getAttribute('aria-expanded') : null,
      mainName: main ? (main.getAttribute('aria-label') || '') : '',
      dots: rail ? rail.querySelectorAll('.dsh-pitwall-raildot').length : 0,
      nested: panel ? panel.querySelectorAll('button button, [role="button"] [role="button"]').length : -1,
    }
  })
  check('**收起态：窄带是 group，不再是按钮**', dom.hasPanel && dom.railRole === 'group' && dom.railTab === -1, 'role=' + dom.railRole + ' tab=' + dom.railTab)
  check('**收起态：主数字是唯一展开按钮（原生 button + aria-expanded）**', dom.statRole === 'group' && dom.mainRole === 'BUTTON' && dom.mainTab === 0 && dom.mainExpanded === 'false', 'stat=' + dom.statRole + ' main=' + dom.mainRole + ' tab=' + dom.mainTab + ' exp=' + dom.mainExpanded)
  check('**收起态：主数字读屏有名字**', dom.mainName.length > 0, 'name=' + dom.mainName.slice(0, 40))
  check('**收起态：面板内没有按钮套按钮**', dom.nested === 0, 'nested=' + dom.nested)
  check('**收起态：方点仍是独立可聚焦元素（>=1 颗）**', dom.dots >= 1, 'dots=' + dom.dots)

  // 键盘：从主数字 Tab 出去，应落在第一颗方点（而不是又被外层吞掉）
  await p.evaluate(() => document.querySelector('.dsh-pitwall-railstat-main').focus())
  await p.keyboard.press('Tab')
  const active = await p.evaluate(() => (document.activeElement && document.activeElement.className) || '')
  check('**收起态：Tab 从主数字进到方点**', /raildot/.test(active), 'active=' + active)

  // 点主数字展开，aria-expanded 应翻成 true
  await p.locator('.dsh-pitwall-railstat-main').click()
  await p.waitForTimeout(900)
  const exp = await p.evaluate(() => {
    const main = document.querySelector('.dsh-pitwall-railstat-main')
    const rail = document.querySelector('.dsh-pitwall-rail')
    return {
      aria: main ? main.getAttribute('aria-expanded') : null,
      // 展开后窄带被 inert/aria-hidden 收起；属性挂在外层 wrap 上，用 closest 找
      railHidden: rail ? (rail.closest('[inert]') !== null || rail.closest('[aria-hidden="true"]') !== null) : false,
    }
  })
  check('**收起态：点主数字能展开（aria-expanded=true）**', exp.aria === 'true' && exp.railHidden === true, 'aria=' + exp.aria + ' hidden=' + exp.railHidden)

  await a.ctx.close(); await a.browser.close(); a.server.close()
}

// C：compact 264px 档——四个角键和预览键也不能缩到 21px
{
  const a = await mount(9084, 'compact')
  const dom = await a.page.evaluate(() => {
    const card = document.querySelector('.dsh-pitwall-card')
    if (!card) return { mode: null, btns: [], overflow: -1 }
    const wanted = ['w', 'rf', 'dock', 'pv', 'x']
    const btns = [...card.querySelectorAll('button')].filter((b) =>
      wanted.some((k) => b.className.includes('dsh-pitwall-' + k + ' ')) ||
      wanted.some((k) => b.className.endsWith('dsh-pitwall-' + k))
    ).filter((b) => {
      const r = b.getBoundingClientRect()
      const pr = card.getBoundingClientRect()
      return r.top < pr.top + 44
    }).map((b) => {
      const r = b.getBoundingClientRect()
      return { c: b.className, w: Math.round(r.width), h: Math.round(r.height) }
    })
    const head = card.querySelector('.dsh-pitwall-h')
    return { mode: card.getAttribute('data-mode'), btns, overflow: head ? head.scrollWidth - head.clientWidth : -1 }
  })
  check('**紧凑档：确实进入 compact 布局**', dom.mode === 'compact', 'mode=' + dom.mode)
  const small = dom.btns.filter((b) => b.w < 24 || b.h < 24)
  check('**紧凑档：头部每个可操作键命中区至少 24×24**', small.length === 0,
    small.length ? JSON.stringify(small) : dom.btns.map((b) => b.w + '×' + b.h).join(','))
  check('**紧凑档：放大命中区后没有横向溢出**', dom.overflow <= 1, 'overflow=' + dom.overflow)
  await a.ctx.close(); await a.browser.close(); a.server.close()
}

console.log(failed === 0 ? '✓ 无障碍语义：行/窄条层级合法、每个按钮都有名字' : '✗ 失败 ' + failed + ' 条')
process.exit(failed === 0 ? 0 : 1)
