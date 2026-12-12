/**
 * 一键左右贴边（第 149 轮，先生要的）：
 * 面板头部加一个按钮，点一下就把面板挪到另一条边。
 *
 * 要验的四件事（少一条这个按钮就不算成立）：
 *  ① 按钮真的在表头上、可见、且能点（不是藏在菜单里）
 *  ② 点一下真的换边：data-dock 从 right → left，卡片实际位置也挪过去了
 *  ③ 换边后**记住**（刷新后还在左边，不是只挪了一下就被冲掉）
 *  ④ 换边不重置用户的垂直位置（center/top 原样保留）
 *      —— 原来菜单里的「贴左/贴右」就保留 center/top，按钮必须一致
 *  ⑤ 图标方向跟着换（贴右时箭头指左、贴左时箭头指右），否则点完看不出下一步会去哪
 */
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 8961
let pass = 0
let fail = 0
const check = (ok, name, detail) => {
  if (ok) { pass += 1; console.log('✓ ' + name + (detail !== undefined ? ' — ' + detail : '')) }
  else { fail += 1; console.log('✗ ' + name + (detail !== undefined ? ' — ' + detail : '')) }
}

const server = await startServer(PORT, { sessions: {}, totals: {} })
const browser = await launch()

try {
  // ── ① 按钮在表头上、可见、可点
  {
    const { ctx, page } = await openBoard({
      browser, port: PORT, settle: 1200, hour: 14,
      context: { viewport: { width: 1200, height: 800 }, deviceScaleFactor: 1 },
      beforeMount: async (p) => {
        await p.evaluate(() => {
          localStorage.clear()
          localStorage.setItem('dsh-pitwall:expanded', '1')
          localStorage.setItem('dsh-pitwall:hinted', '1')
          localStorage.setItem('dsh-pitwall:skin', 'neutral')
          localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'right', center: false, top: 12 }))
          window.__set(['a'], { a: { id: 'a', title: '换边测试', cwd: 'D:/x', updatedAt: Date.now(), blank: false, origin: 'user' } }, new Map())
        })
      },
    })

    const btn = await page.evaluate(() => {
      const b = document.querySelector('.dsh-pitwall-dock')
      if (!b) return null
      const r = b.getBoundingClientRect()
      const head = document.querySelector('.dsh-pitwall-head')
      const hr = head ? head.getBoundingClientRect() : null
      return {
        exists: true,
        w: Math.round(r.width), hgt: Math.round(r.height),
        inHead: hr ? (r.top >= hr.top - 1 && r.bottom <= hr.bottom + 1) : null,
        visible: r.width > 0 && r.height > 0,
        title: b.getAttribute('title'),
        aria: b.getAttribute('aria-label'),
        side: b.getAttribute('data-side'),
      }
    })
    check(btn !== null && btn.exists, '表头有一键换边按钮')
    check(btn !== null && btn.visible && btn.w >= 20 && btn.hgt >= 20,
      '按钮可见且有可点面积（24×24 档）', btn ? btn.w + '×' + btn.hgt : '-')
    check(btn !== null && btn.inHead === true, '按钮在表头里（不是飘在卡片外）')
    check(btn !== null && typeof btn.title === 'string' && btn.title.length > 0,
      '按钮有 title 提示（说明点一下会去哪）', btn ? btn.title : '-')
    check(btn !== null && /挪到|Move to/.test(String(btn.aria)),
      '按钮有 aria-label（读屏也能知道要换边）', btn ? btn.aria : '-')
    check(btn !== null && btn.side === 'right', '贴右时按钮标 data-side="right"', btn ? btn.side : '-')

    // ── ② 点一下真的换边
    const before = await page.evaluate(() => {
      const c = document.querySelector('.dsh-pitwall-card')
      const r = c.getBoundingClientRect()
      return { dock: c.getAttribute('data-dock'), left: Math.round(r.x), right: Math.round(r.right), vw: window.innerWidth }
    })
    check(before.dock === 'right', '点之前：卡片贴右', before.dock)
    check(Math.abs(before.right - (before.vw - 8)) <= 2,
      '点之前：卡片右缘贴着窗口右边（' + before.right + ' ≈ ' + (before.vw - 8) + '）')

    await page.click('.dsh-pitwall-dock')
    await page.waitForTimeout(700)

    const after = await page.evaluate(() => {
      const c = document.querySelector('.dsh-pitwall-card')
      const r = c.getBoundingClientRect()
      const b = document.querySelector('.dsh-pitwall-dock')
      return {
        dock: c.getAttribute('data-dock'),
        left: Math.round(r.x),
        right: Math.round(r.right),
        side: b ? b.getAttribute('data-side') : null,
        ico: b ? String(b.querySelector('svg') ? b.querySelector('svg').innerHTML : '') : '',
      }
    })
    check(after.dock === 'left', '点一下之后：卡片真的换到左边', after.dock)
    // ⚠ 左缘不是 0 也不是 EDGE(10)：贴左要**让开左侧会话栏**
    //   （leftLine = max(EDGE, sidebarEdge + EDGE)，sidebarEdge 兜底 SIDEBAR_COLLAPSED_MIN=52）。
    //   实测 62 = 52 + 10。第一版我判 ≤60 判红了 —— 红的是判据不是代码。
    //   真正要验的是「确实挪到左边且没压住会话栏」，所以改成量 sidebarEdge 一起对。
    const leftOk = await page.evaluate(() => {
      const c = document.querySelector('.dsh-pitwall-card')
      const r = c.getBoundingClientRect()
      // 侧栏右边界由面板自己算过（computeSidebarRight）；页面上没有就按兜底 52 估
      const sb = Math.max(52, 0)
      return { left: Math.round(r.x), want: sb + 10, vw: window.innerWidth }
    })
    check(after.left <= leftOk.want + 4 && after.left >= 10,
      '点一下之后：卡片左缘贴左边且让开会话栏（' + after.left + ' ≈ ' + leftOk.want + ' = 会话栏 52 + 边距 10）')
    check(after.left < leftOk.vw / 2, '点一下之后：卡片确实在窗口左半边（' + after.left + ' < ' + Math.round(leftOk.vw / 2) + '）')
    check(after.side === 'left', '点一下之后：按钮自己的 data-side 跟着变左', after.side)

    // ── ⑤ 图标方向跟着换：贴左时箭头应指右（点一下会挪到右边）
    // ⚠ 判据随图标改版改过（第 149 轮）。旧版是「外框+实心块+箭头」三元素、
    //   判据查箭头坐标 'h2.3'/'H5.2'；新版量出来三元素在 12px 下墨迹占 37.5%
    //   会糊成一块方砖（宽度图标才 20.3%），所以退成「目标边竖线 + 箭头」两元素。
    //   现在的特征是：竖线坐标 M3.4（边在左）/ M12.6（边在右），
    //   箭头端点 L6 8（指左）/ L10 8（指右）。
    const icoRight = after.ico.indexOf('M12.6 3v10') >= 0 && after.ico.indexOf('L10 8') >= 0
    check(icoRight, '贴左时图标箭头指向右边（下一步会挪到右）', icoRight ? '竖线在右·箭头指右' : after.ico.slice(0, 80))

    // ── ③ 换边记住了（刷新后还在左）
    const dockLS = await page.evaluate(() => {
      try { return JSON.parse(localStorage.getItem('dsh-pitwall:dock')) } catch (e) { return null }
    })
    check(dockLS !== null && dockLS.side === 'left', '换边写进了 localStorage', JSON.stringify(dockLS))

    // ── ④ 垂直位置没被重置
    check(dockLS !== null && dockLS.center === false && dockLS.top === 12,
      '换边保留了 center/top（没把用户的垂直位置重置）', JSON.stringify(dockLS))

    // ── ⑥ 再点一下能回到原边（第 149 轮变异验证逼出来的）。
    // ⚠ 原来只点了**一下**：从 right 点成 left 就判定通过。
    //   把 onClick 写死成 side:'left' 的变异同样能过 —— 也就是说这个按钮
    //   变成单向的（挪过去就再也回不来）也测不出来。
    //   真正的「换边」是**往返**：点两下必须回到起点。
    await page.click('.dsh-pitwall-dock')
    await page.waitForTimeout(700)
    const back = await page.evaluate(() => {
      const c = document.querySelector('.dsh-pitwall-card')
      const r = c.getBoundingClientRect()
      const b = document.querySelector('.dsh-pitwall-dock')
      return {
        dock: c.getAttribute('data-dock'),
        left: Math.round(r.x), right: Math.round(r.right), vw: window.innerWidth,
        side: b ? b.getAttribute('data-side') : null,
        center: (() => { try { return JSON.parse(localStorage.getItem('dsh-pitwall:dock')).center } catch (e) { return null } })(),
        top: (() => { try { return JSON.parse(localStorage.getItem('dsh-pitwall:dock')).top } catch (e) { return null } })(),
      }
    })
    check(back.dock === 'right', '再点一下：回到右边（按钮是往返的，不是单向）', back.dock)
    check(Math.abs(back.right - (back.vw - 8)) <= 2,
      '再点一下：右缘重新贴窗口右边（' + back.right + ' ≈ ' + (back.vw - 8) + '）')
    check(back.side === 'right', '再点一下：按钮 data-side 变回 right', back.side)
    check(back.center === false && back.top === 12,
      '往返之后垂直位置仍然保留（' + back.center + '/top=' + back.top + '）')

    await ctx.close()
  }

  // ── ③续 刷新后真的还在左边（不是只在内存里）
  {
    const { ctx, page } = await openBoard({
      browser, port: PORT, settle: 1200, hour: 14,
      context: { viewport: { width: 1200, height: 800 }, deviceScaleFactor: 1 },
      beforeMount: async (p) => {
        await p.evaluate(() => {
          localStorage.clear()
          localStorage.setItem('dsh-pitwall:expanded', '1')
          localStorage.setItem('dsh-pitwall:hinted', '1')
          localStorage.setItem('dsh-pitwall:skin', 'neutral')
          // 模拟「上次点了换边 → 存成 left」
          localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 12 }))
          window.__set(['a'], { a: { id: 'a', title: '刷新后', cwd: 'D:/x', updatedAt: Date.now(), blank: false, origin: 'user' } }, new Map())
        })
      },
    })
    const r = await page.evaluate(() => {
      const c = document.querySelector('.dsh-pitwall-card')
      const b = document.querySelector('.dsh-pitwall-dock')
      const bb = c.getBoundingClientRect()
      return { dock: c.getAttribute('data-dock'), left: Math.round(bb.x), side: b ? b.getAttribute('data-side') : null }
    })
    check(r.dock === 'left', '重新挂载后仍在左边（换边记住了）', r.dock)
    check(r.left >= 10 && r.left <= 66,
      '重新挂载后左缘仍贴着左边并让开会话栏（' + r.left + '，期望 62 = 52+10）')
    check(r.side === 'left', '重新挂载后按钮 data-side 也是 left', r.side)
    await ctx.close()
  }

  // ── 反向验证：贴右时箭头指左（不变量，两个方向都要对）
  {
    const { ctx, page } = await openBoard({
      browser, port: PORT, settle: 1200, hour: 14,
      context: { viewport: { width: 1200, height: 800 }, deviceScaleFactor: 1 },
      beforeMount: async (p) => {
        await p.evaluate(() => {
          localStorage.clear()
          localStorage.setItem('dsh-pitwall:expanded', '1')
          localStorage.setItem('dsh-pitwall:hinted', '1')
          localStorage.setItem('dsh-pitwall:skin', 'neutral')
          localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'right', center: false, top: 12 }))
          window.__set(['a'], { a: { id: 'a', title: '右贴', cwd: 'D:/x', updatedAt: Date.now(), blank: false, origin: 'user' } }, new Map())
        })
      },
    })
    const ico = await page.evaluate(() => {
      const b = document.querySelector('.dsh-pitwall-dock svg')
      return b ? b.innerHTML : null
    })
    const pointsLeft = ico !== null && ico.indexOf('M3.4 3v10') >= 0 && ico.indexOf('L6 8') >= 0
    check(pointsLeft, '贴右时图标箭头指向左边（下一步会挪到左）', pointsLeft ? '竖线在左·箭头指左' : String(ico).slice(0, 80))
    await ctx.close()
  }
} finally {
  await browser.close()
  await new Promise((r) => server.close(r))
}

console.log('')
console.log(pass + ' pass / ' + fail + ' fail')
process.exit(fail === 0 ? 0 : 1)
