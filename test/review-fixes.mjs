// 评审修复的回归断言（工程甲 #5）
//
// 这四条都是「评审专家指出、我改完了」的路径。之前它们一条断言都没有，
// 所以同一个地方能被改坏好几次（compact 档调宽、卡住样式插错 CSS 块）。
//
// 写成真跑浏览器的行为测试，不是源码字符串匹配：
//   字符串匹配只能证明「这行还在」，证明不了「用户点下去是什么样」。
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 9941
let failed = 0
function check(ok, msg) {
  if (ok) console.log('  ✓ ' + msg)
  else { console.log('  ✗ ' + msg); failed += 1 }
}

const browser = await launch()
const server = await startServer(PORT)

// 等一个页面内的数值稳定：连续两次取样相同（间隔 120ms），或超时。
// 存在的理由：这台是 8 核弱机，慢组并行跑全量时十几个浏览器同时在跑，
// 任何「睡 600ms 再读」都在赌调度。第 163 轮发版连红两次就是栽在这上面。
async function waitStable(page, fn, timeout = 6000) {
  const t0 = Date.now()
  let prev = null
  let same = 0
  while (Date.now() - t0 < timeout) {
    let v = null
    try { v = await page.evaluate(fn) } catch (e) { v = null }
    if (v !== null && v === prev) same += 1
    else same = 0
    if (same >= 2) return v
    prev = v
    await page.waitForTimeout(120)
  }
  return prev
}

try {
  // ── 断言 1：渲染守卫 —— 只有一条会话且 showAll=false 时，面板不该出现
  // （这条守卫历史上改坏过：改成「有隐藏会话就活着」时误伤了「真没会话」的情况）
  {
    const { ctx, page } = await openBoard({
      browser, port: PORT, settle: 1600, hour: 14,
      context: { viewport: { width: 1000, height: 760 }, deviceScaleFactor: 1 },
      beforeMount: async (p) => {
        await p.evaluate(() => {
          localStorage.clear()
          localStorage.setItem('dsh-pitwall:expanded', '1')
          localStorage.setItem('dsh-pitwall:width', 'full')
          localStorage.setItem('dsh-pitwall:skin', 'biotech')
          localStorage.setItem('dsh-pitwall:hinted', '1')
          localStorage.setItem('dsh-pitwall:filter', 'all')
          localStorage.setItem('dsh-pitwall:showall', '0') // 只看本工作区
          localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
          const n = Date.now()
          // 两条不同 cwd 的会话：只有一条属于「当前工作区」
          window.__set(['a', 'b'], {
            a: { id: 'a', title: '当前工作区', cwd: 'D:/w1', updatedAt: n, blank: false, origin: 'user' },
            b: { id: 'b', title: '别的工作区', cwd: 'D:/w2', updatedAt: n - 1000, blank: false, origin: 'user' },
          }, new Map([['a', { running: true }], ['b', { running: true }]]))
        })
      },
    })
    // 注意：测试桩里没有「当前会话」（currentId 恒 undefined），
    // 所以 others===0 这条守卫在这里永远不触发，测不到。
    // 改为验证它旁边那条真正会被触发的：keepAlive 保活（全隐藏时面板必须还在）。
    const beforeHide = await page.evaluate(() => ({ node: !!document.querySelector('.dsh-pitwall-node') }))
    check(beforeHide.node === true, '有会话时面板存在')

    // 把唯一那条本工作区会话隐藏掉：面板必须活着，否则底栏的「恢复」点不到
    await page.evaluate(() => {
      const row = document.querySelector('.dsh-pitwall-row')
      if (!row) return
      row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 100, clientY: 100 }))
    })
    await page.waitForTimeout(260)
    const hid = await page.evaluate(() => {
      const m = document.querySelector('.dsh-pitwall-menu')
      const btn = m ? Array.prototype.find.call(m.querySelectorAll('button'), (x) => (x.textContent || '').trim() === '隐藏这条') : null
      if (btn) { btn.click(); return true }
      return false
    })
    if (!hid) {
      // 跳过不能算通过：以前这里只写了 if，菜单项没找到时整条断言直接消失，测试照样绿
      check(false, '找到「隐藏这条」菜单项')
    }
    if (hid) {
      await page.waitForTimeout(500)
      const kept = await page.evaluate(() => ({
        node: !!document.querySelector('.dsh-pitwall-node'),
        foot: !!document.querySelector('.dsh-pitwall-foot'),
      }))
      check(kept.node && kept.foot, '全隐藏后面板仍在、底栏可恢复（keepAlive 守卫）')
    }

    // 先把刚才隐藏的那条恢复回来，否则下面「两条都出现」会因为上一步的状态污染而失败
    await page.evaluate(() => {
      const foot = document.querySelector('.dsh-pitwall-foot')
      if (!foot) return false
      const btn = Array.prototype.find.call(foot.querySelectorAll('button'), (x) => (x.textContent || '').indexOf('恢复') >= 0)
      if (btn) { btn.click(); return true }
      return false
    })
    await page.waitForTimeout(500)

    // 再点界面上的「全部」：两条都该出现
    // （注意不能直接改 localStorage 再 dispatch('storage')——同页面不触发那个事件）
    const clicked = await page.evaluate(() => {
      const seg = document.querySelector('.dsh-pitwall-seg')
      if (!seg) return false
      const btn = Array.prototype.find.call(seg.querySelectorAll('button'), (x) => (x.textContent || '').trim() === '全部')
      if (btn) { btn.click(); return true }
      return false
    })
    if (clicked) {
      await page.waitForTimeout(700)
      const all = await page.evaluate(() => ({
        node: !!document.querySelector('.dsh-pitwall-node'),
        rows: document.querySelectorAll('.dsh-pitwall-row').length,
      }))
      check(all.node === true && all.rows >= 2, '点「全部」后两条会话都出现（实测 ' + all.rows + ' 行）')
    } else {
      check(false, '没找到「全部」分段按钮')
    }
    await ctx.close()
  }

  // ── 断言 2：重命名失败要有提示，不能静默
  // （原来先 setRenaming(null) 再调宿主，失败时框没了也没话说）
  //
  // 2026-12-02 更新：这条断言原来靠「测试桩的 get('sessions') 返回 undefined」来制造失败，
  // 属于借环境的巧。第 139 轮把改名修好之后，桩的 sessions 分支能成功了，
  // 这条就变成「成功时也要求出现提示」——断言意图跑偏了。
  // 现在改成显式指定失败模式 window.__renameMode='reject'，测的仍然是它当初要测的那件事：
  // 宿主拒绝时不许静默。
  {
    const { ctx, page } = await openBoard({
      browser, port: PORT, settle: 1500, hour: 14,
      context: { viewport: { width: 1000, height: 760 }, deviceScaleFactor: 1 },
      beforeMount: async (p) => {
        await p.evaluate(() => {
          localStorage.clear()
          localStorage.setItem('dsh-pitwall:expanded', '1')
          localStorage.setItem('dsh-pitwall:width', 'full')
          localStorage.setItem('dsh-pitwall:skin', 'biotech')
          localStorage.setItem('dsh-pitwall:hinted', '1')
          localStorage.setItem('dsh-pitwall:filter', 'all')
          localStorage.setItem('dsh-pitwall:showall', '1')
          localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
          window.__renameMode = 'reject'
          const n = Date.now()
          window.__set(['a'], {
            a: { id: 'a', title: '原名', cwd: 'D:/x', updatedAt: n, blank: false, origin: 'user' },
          }, new Map([['a', { running: true }]]))
        })
      },
    })
    await page.waitForTimeout(500)
    // 右键 → 重命名
    const row = await page.$('.dsh-pitwall-row')
    if (row) {
      const b = await row.boundingBox()
      await page.mouse.click(b.x + 40, b.y + b.height / 2, { button: 'right' })
      await page.waitForTimeout(250)
      await page.evaluate(() => {
        const m = document.querySelector('.dsh-pitwall-menu')
        const btn = m ? Array.prototype.find.call(m.querySelectorAll('button'), (x) => (x.textContent || '').indexOf('重命名') >= 0) : null
        if (btn) btn.click()
      })
      await page.waitForTimeout(280)
      const opened = await page.evaluate(() => !!document.querySelector('.dsh-pitwall-rename'))
      check(opened, '右键菜单能打开重命名浮层')

      // 改名并回车（测试桩的 services.get 不返回 sessions，等于「宿主不支持」）
      await page.evaluate(() => {
        const inp = document.querySelector('.dsh-pitwall-rename input')
        if (!inp) return
        const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
        set.call(inp, '新名字')
        inp.dispatchEvent(new Event('input', { bubbles: true }))
      })
      await page.waitForTimeout(140)
      await page.keyboard.press('Enter')
      await page.waitForTimeout(420)
      const after = await page.evaluate(() => {
        const flash = document.querySelector('.dsh-pitwall-flash')
        return { overlay: !!document.querySelector('.dsh-pitwall-rename'), flash: flash ? (flash.textContent || '').trim() : '' }
      })
      check(after.overlay === false, '提交后浮层关闭')
      check(after.flash !== '', '失败时给出提示（不再静默）→ ' + JSON.stringify(after.flash))
    } else {
      check(false, '没找到行，无法测试重命名')
    }
    await ctx.close()
  }

  // ── 断言 3：调宽 —— 拖过的宽度必须生效，档位跟着实际宽度切
  // （原来 compact 档 min(264, dragW) 把拖出来的宽度吃掉了）
  {
    const cases = [
      { dragW: 400, wantW: 400, wantMode: 'full', wantTxt: 51 },
      // R215（先生）：窄版按窄版口径 264（不继承满宽拖出来的宽度）——原 wantW 300 是旧口径
      { dragW: 300, wantW: 264, wantMode: 'compact', wantTxt: 25 },
      // 240 已不可达：DRAG_MIN_W 从 240 抬到 COMPACT_W=264（240 时标题被压成 5px 的一片残字）
      { dragW: 264, wantW: 264, wantMode: 'compact', wantTxt: 25 },
    ]
    for (const c of cases) {
      const { ctx, page } = await openBoard({
        browser, port: PORT, settle: 1400, hour: 14,
        context: { viewport: { width: 1000, height: 760 }, deviceScaleFactor: 1 },
        beforeMount: async (p) => {
          await p.evaluate((w) => {
            localStorage.clear()
            localStorage.setItem('dsh-pitwall:expanded', '1')
            localStorage.setItem('dsh-pitwall:width', 'full')
            localStorage.setItem('dsh-pitwall:skin', 'biotech')
            localStorage.setItem('dsh-pitwall:hinted', '1')
            localStorage.setItem('dsh-pitwall:filter', 'all')
            localStorage.setItem('dsh-pitwall:showall', '1')
            localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
            localStorage.setItem('dsh-pitwall:dragw', String(w))
            const n = Date.now()
            window.__set(['a', 'b'], {
              a: { id: 'a', title: '会话看板测试标题', cwd: 'D:/x', updatedAt: n, blank: false, origin: 'user' },
              b: { id: 'b', title: 'B', cwd: 'D:/x', updatedAt: n - 1000, blank: false, origin: 'user' },
            }, new Map([['a', { running: true }]]))
          }, c.dragW)
        },
      })
      await page.waitForTimeout(600)
      // ⚠ 第 163 轮：卡宽是带 CSS 过渡的，弱机上（并行跑全量时同时开十几个浏览器）
      // 600ms 可能还停在过渡中间 —— 实测读到 386 而不是 400。等它稳定下来（连续两次
      // 取样相同），而不是赌一个固定毫秒。
      await waitStable(page, () => document.querySelector('.dsh-pitwall-card')
        ? Math.round(document.querySelector('.dsh-pitwall-card').getBoundingClientRect().width) : 0)
      const r = await page.evaluate(() => {
        const card = document.querySelector('.dsh-pitwall-card')
        const head = document.querySelector('.dsh-pitwall-head')
        const htxt = document.querySelector('.dsh-pitwall-htxt')
        const seg = document.querySelector('.dsh-pitwall-seg')
        const foot = document.querySelector('.dsh-pitwall-foot')
        const toggle = document.querySelector('.dsh-pitwall-seg button[data-scope-toggle="1"]')
        const cardRect = card ? card.getBoundingClientRect() : null
        const footRect = foot ? foot.getBoundingClientRect() : null
        const segRect = seg ? seg.getBoundingClientRect() : null
        const badgeRects = foot ? Array.from(foot.querySelectorAll('.dsh-pitwall-badge, .dsh-pitwall-more')).map((b) => b.getBoundingClientRect()) : []
        return {
          w: card ? Math.round(card.getBoundingClientRect().width) : 0,
          mode: card ? card.getAttribute('data-mode') : null,
          hasHead: head !== null,
          overflow: head ? head.scrollWidth - head.clientWidth : 0,
          htxtW: htxt ? Math.round(htxt.getBoundingClientRect().width) : 0,
          // 第 168 轮真机抓到：表头不溢出 ≠ 不重叠。标题的 min-width:56 在窄卡上
          // 会把文字挤出自己的盒子、压在「本工作区/全部」上面。这里量两者的边距。
          gap: htxt && seg ? Math.round(seg.getBoundingClientRect().left - htxt.getBoundingClientRect().right) : 0,
          // R240：窄版去掉表头后，以底栏几何守住「单行、不溢出、切换钮与计数不重叠」
          footH: footRect ? Math.round(footRect.height) : -1,
          footOverflow: foot ? foot.scrollWidth - foot.clientWidth : -1,
          footInViewport: footRect !== null && cardRect !== null
            && footRect.left >= cardRect.left - 1 && footRect.right <= cardRect.right + 1,
          toggleW: toggle ? Math.round(toggle.getBoundingClientRect().width) : -1,
          toggleOverlap: segRect ? badgeRects.filter((b) => segRect.right > b.left + 1 && segRect.left < b.right - 1
            && segRect.bottom > b.top + 1 && segRect.top < b.bottom - 1).length : -1,
        }
      })
      check(r.w === c.wantW, 'dragW=' + c.dragW + ' → 卡宽 ' + r.w + '（期望 ' + c.wantW + '）')
      check(r.mode === c.wantMode, 'dragW=' + c.dragW + ' → 表头档 ' + r.mode + '（期望 ' + c.wantMode + '）')
      if (c.wantMode === 'compact') {
        // R240：窄版无表头，验证目标等价迁移到底栏单行、不溢出、切换钮与计数不重叠
        check(r.hasHead === false, 'dragW=' + c.dragW + ' → 窄版无 .dsh-pitwall-head')
        check(r.footH > 0 && r.footH <= 34, 'dragW=' + c.dragW + ' → 窄版底栏单行高度 ≤34px（实测 ' + r.footH + 'px）')
        check(r.footOverflow <= 1 && r.footInViewport, 'dragW=' + c.dragW + ' → 窄版底栏不溢出视口（实测 ' + r.footOverflow + 'px）')
        // R241：切换钮去按钮感，改 20×14px 轻量「全/本」微标（区间 16–24px）
        check(r.toggleW >= 16 && r.toggleW <= 24 && r.toggleOverlap === 0,
          'dragW=' + c.dragW + ' → 范围微标与状态计数不重叠（实测 ' + r.toggleW + 'px，重叠 ' + r.toggleOverlap + '）')
      } else {
        check(r.overflow <= 0, 'dragW=' + c.dragW + ' → 表头不溢出（实测 ' + r.overflow + 'px）')
        // 溢出为 0 抓不到「标题被压成 0 宽」：.htxt 是 overflow:hidden 的 flex 子项，压到 0 也不产生溢出。
        // 但阈值也不能随便定 —— 原来写 >= 4，审查员把标题压成 5px，四个点全绿还打印「有可见宽度 ✓」。
        // 按档位表给下限（这套数字是实测量出来的，不是拍的）：容 1px 取整误差。
        check(r.htxtW >= c.wantTxt - 1, 'dragW=' + c.dragW + ' → 标题宽度达标（实测 ' + r.htxtW + 'px，下限 ' + (c.wantTxt - 1) + '）')
        check(r.gap >= 0, 'dragW=' + c.dragW + ' → 标题不压到分段按钮（实测间距 ' + r.gap + 'px）')
      }
      await ctx.close()
    }
  }

  // ── 断言 4：真拖拽（pointer 事件，不是只种 localStorage）
  // 之前四条宽度断言都是「种一个 dragw 再读结果」，等于只测了计算、没测交互。
  // 复审指出：pointercancel 收尾、拖动中重渲染、data-dragging 挂哪个节点，全都没覆盖。
  {
    const { ctx, page } = await openBoard({
      browser, port: PORT, settle: 1400, hour: 14,
      context: { viewport: { width: 1000, height: 760 }, deviceScaleFactor: 1 },
      beforeMount: async (p) => {
        await p.evaluate(() => {
          localStorage.clear()
          localStorage.setItem('dsh-pitwall:expanded', '1')
          localStorage.setItem('dsh-pitwall:width', 'full')
          localStorage.setItem('dsh-pitwall:skin', 'biotech')
          localStorage.setItem('dsh-pitwall:hinted', '1')
          localStorage.setItem('dsh-pitwall:filter', 'all')
          localStorage.setItem('dsh-pitwall:showall', '1')
          localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
          const n = Date.now()
          window.__set(['a', 'b'], {
            a: { id: 'a', title: 'A', cwd: 'D:/x', updatedAt: n, blank: false, origin: 'user' },
            b: { id: 'b', title: 'B', cwd: 'D:/x', updatedAt: n - 1000, blank: false, origin: 'user' },
          }, new Map([['a', { running: true }]]))
        })
      },
    })
    await page.waitForTimeout(600)

    const handle = await page.evaluate(() => {
      const r = document.querySelector('.dsh-pitwall-resizer')
      if (!r) return null
      const b = r.getBoundingClientRect()
      return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) }
    })
    check(handle !== null, '存在调宽把手')

    if (handle) {
      const w0 = await page.evaluate(() => Math.round(document.querySelector('.dsh-pitwall-card').getBoundingClientRect().width))
      await page.mouse.move(handle.x, handle.y)
      await page.mouse.down()
      // 同右停靠：慢机上指针事件可能晚到，重复发 move 直到被接住（出现 data-dragging）
      for (let i = 0; i < 8; i += 1) {
        await page.mouse.move(handle.x + 60, handle.y, { steps: 4 })
        const caught = await page.evaluate(() => {
          const card = document.querySelector('.dsh-pitwall-card')
          return card !== null && card.hasAttribute('data-dragging')
        })
        if (caught) break
        await page.waitForTimeout(150)
      }
      await page.waitForTimeout(120)

      const during = await page.evaluate(() => {
        const card = document.querySelector('.dsh-pitwall-card')
        return {
          w: Math.round(card.getBoundingClientRect().width),
          onCard: card.hasAttribute('data-dragging'),
          dock: card.getAttribute('data-dock'),
        }
      })
      check(during.w > w0, '拖动中宽度跟随（' + w0 + ' → ' + during.w + '）')
      check(during.onCard === true, 'data-dragging 落在卡片节点上（不是 rail）')
      check(during.dock === 'left', '卡片带 data-dock（把手靠它决定贴哪边）')

      // 关键：拖动中触发一次无关重渲染，宽度不能被打回
      await page.evaluate(() => {
        const seg = document.querySelector('.dsh-pitwall-seg')
        if (!seg) return
        const btn = Array.prototype.find.call(seg.querySelectorAll('button'), (x) => (x.textContent || '').trim() === '本工作区')
        if (btn) btn.click()
      })
      await page.waitForTimeout(260)
      const afterRender = await page.evaluate(() => Math.round(document.querySelector('.dsh-pitwall-card').getBoundingClientRect().width))
      check(afterRender === during.w, '拖动中一次重渲染没有把宽度打回（' + during.w + ' → ' + afterRender + '）')

      await page.mouse.up()
      await page.waitForTimeout(260)
      const ended = await page.evaluate(() => ({
        dragging: document.querySelector('.dsh-pitwall-card').hasAttribute('data-dragging'),
        stored: localStorage.getItem('dsh-pitwall:dragw'),
      }))
      check(ended.dragging === false, '松手后 data-dragging 已清')
      check(ended.stored !== null, '松手后宽度已写盘（' + ended.stored + '）')

      // pointercancel 收尾：派发后监听器必须摘干净，之后的鼠标移动不能再改宽度
      const before = await page.evaluate(() => Math.round(document.querySelector('.dsh-pitwall-card').getBoundingClientRect().width))
      const h2 = await page.evaluate(() => {
        const r = document.querySelector('.dsh-pitwall-resizer')
        if (!r) return null
        const b = r.getBoundingClientRect()
        return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) }
      })
      if (h2) {
        await page.mouse.move(h2.x, h2.y)
        await page.mouse.down()
        await page.mouse.move(h2.x + 30, h2.y, { steps: 3 })
        await page.waitForTimeout(100)
        await page.evaluate(() => { window.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true })) })
        await page.waitForTimeout(200)
        await page.mouse.up()
        const w1 = await page.evaluate(() => Math.round(document.querySelector('.dsh-pitwall-card').getBoundingClientRect().width))
        // 再移动鼠标：监听器若没摘，宽度会继续变
        await page.mouse.move(h2.x + 200, h2.y)
        await page.waitForTimeout(200)
        const w2 = await page.evaluate(() => Math.round(document.querySelector('.dsh-pitwall-card').getBoundingClientRect().width))
        check(w1 === w2, 'pointercancel 后监听器已摘干净（再移动鼠标宽度不变：' + w1 + ' → ' + w2 + '）')
      }
    }
    await ctx.close()
  }

  // ── 断言 5b：右停靠拖宽（默认停靠，之前一次没测过）
  // 左停靠时卡片的左边线跟着走，永远不越界；右停靠左边线是固定的，
  // 只加宽会把右缘推出窗口——实测右缘 1050 > 窗口 1000，关闭键/宽度键/把手全被裁在窗外。
  {
    const { ctx, page } = await openBoard({
      browser, port: PORT, settle: 1400, hour: 14,
      context: { viewport: { width: 1000, height: 760 }, deviceScaleFactor: 1 },
      beforeMount: async (p) => {
        await p.evaluate(() => {
          localStorage.clear()
          localStorage.setItem('dsh-pitwall:expanded', '1')
          localStorage.setItem('dsh-pitwall:width', 'auto')
          localStorage.setItem('dsh-pitwall:skin', 'biotech')
          localStorage.setItem('dsh-pitwall:hinted', '1')
          localStorage.setItem('dsh-pitwall:filter', 'all')
          localStorage.setItem('dsh-pitwall:showall', '1')
          localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'right', center: false, top: 8 }))
          const n = Date.now()
          window.__set(['a', 'b'], {
            a: { id: 'a', title: '会话看板测试标题', cwd: 'D:/x', updatedAt: n, blank: false, origin: 'user' },
            b: { id: 'b', title: 'B', cwd: 'D:/x', updatedAt: n - 1000, blank: false, origin: 'user' },
          }, new Map([['a', { running: true }]]))
        })
      },
    })
    await page.waitForTimeout(600)

    const h = await page.evaluate(() => {
      const r = document.querySelector('.dsh-pitwall-resizer')
      if (!r) return null
      const b = r.getBoundingClientRect()
      return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) }
    })
    check(h !== null, '右停靠：存在调宽把手')

    if (h) {
      await page.mouse.move(h.x, h.y)
      await page.mouse.down()
      // 右停靠的把手在左边缘，往左拖才是加宽
      // 单帧快速拖宽，**立刻**取样：之前等 200ms 才读，读到的是过渡跑完的稳态，
      // 而真实的「出窗」只存在于过渡的那 300ms 里 —— 那条断言因此是假绿。
      //
      // ⚠ 第 163 轮补：慢机上（慢组并行跑全量）pointermove 可能比紧接着的 evaluate
      // 晚到一两帧，读到的是拖动前的稳态 —— 发版时这条红过一次、单独跑又全绿，是竞态。
      // 现在改成「拖着等它被接住」：重复发同样的 move，直到 node 出现 data-dragging。
      // 不等到过渡结束，那条「不出窗口」要的正是过渡中的一瞬。
      for (let i = 0; i < 8; i += 1) {
        await page.mouse.move(h.x - 116, h.y, { steps: 2 })
        const caught = await page.evaluate(() => document.querySelector('.dsh-pitwall-node[data-dragging]') !== null)
        if (caught) break
        await page.waitForTimeout(150)
      }
      const r = await page.evaluate(() => {
        const c = document.querySelector('.dsh-pitwall-card').getBoundingClientRect()
        const closeBtn = document.querySelector('.dsh-pitwall-x')
        const cb = closeBtn ? closeBtn.getBoundingClientRect() : null
        return {
          left: Math.round(c.x), right: Math.round(c.right), w: Math.round(c.width),
          vw: window.innerWidth,
          closeIn: cb ? (cb.right <= c.right + 1 && cb.left >= c.left - 1) : null,
          dock: document.querySelector('.dsh-pitwall-card').getAttribute('data-dock'),
        }
      })
      check(r.dock === 'right', '右停靠：卡片带 data-dock="right"')
      check(r.w > 344, '右停靠：拖动中宽度跟随（实测 ' + r.w + '）')
      check(r.right <= r.vw - 8, '右停靠：拖动中不出窗口（右缘 ' + r.right + ' ≤ ' + (r.vw - 8) + '）')
      check(r.closeIn === true, '右停靠：拖动中关闭键仍在卡内')
      const nodeState = await page.evaluate(() => {
        const n = document.querySelector('.dsh-pitwall-node[data-active="1"]') || document.querySelector('.dsh-pitwall-node')
        return n ? { dragging: n.hasAttribute('data-dragging'), trans: getComputedStyle(n).transitionProperty } : null
      })
      check(nodeState !== null && nodeState.dragging === true, '右停靠：承载宽度的 node 带 data-dragging')
      check(nodeState !== null && nodeState.trans === 'none', '右停靠：拖动中 transform 过渡已关（实测 ' + (nodeState ? nodeState.trans : '-') + '）')
      await page.mouse.up()
      await page.waitForTimeout(250)
    }
    await ctx.close()
  }

  // ── 断言 6：off 档真的一个动画都不剩（含伪元素）
  // 这条之前完全没有覆盖：13 个浏览器组跑的都是 fx=full。
  // 而且 count 的方式也错过——node.getAnimations({subtree:true}) **数不到伪元素动画**，
  // off 档实测 apiCount=0 但实际有 3~5 个 bio-wave 在跑。只能逐元素读 getComputedStyle(el,'::before')。
  {
    const { ctx, page } = await openBoard({
      browser, port: PORT, settle: 1600, hour: 14,
      context: { viewport: { width: 1000, height: 760 }, deviceScaleFactor: 1 },
      beforeMount: async (p) => {
        await p.evaluate(() => {
          localStorage.clear()
          localStorage.setItem('dsh-pitwall:expanded', '1')
          localStorage.setItem('dsh-pitwall:width', 'full')
          localStorage.setItem('dsh-pitwall:skin', 'biotech')
          localStorage.setItem('dsh-pitwall:hinted', '1')
          localStorage.setItem('dsh-pitwall:filter', 'all')
          localStorage.setItem('dsh-pitwall:showall', '1')
          localStorage.setItem('dsh-pitwall:fx', 'off')
          localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
          const n = Date.now()
          // 三种状态都放一条：在跑（水纹）、等我（水纹）、完成未读超 90 秒（鲸鱼循环）
          window.__set(['run', 'ping', 'done'], {
            run: { id: 'run', title: '在跑', cwd: 'D:/x', updatedAt: n, blank: false, origin: 'user' },
            ping: { id: 'ping', title: '等我', cwd: 'D:/x', updatedAt: n - 1000, blank: false, origin: 'user' },
            done: { id: 'done', title: '完成未读', cwd: 'D:/x', updatedAt: n - 200000, blank: false, origin: 'user' },
          }, new Map([
            ['run', { running: true }],
            ['ping', { pendingInteraction: { kind: 'approval' } }],
            ['done', { running: false, completionUnread: true }],
          ]))
        })
      },
    })
    await page.waitForTimeout(1400)
    const leftover = await page.evaluate(() => {
      const out = []
      const root = document.querySelector('.dsh-pitwall-node')
      if (!root) return ['(没有 node 元素)']
      ;(function walk(el) {
        for (const ps of [null, '::before', '::after']) {
          const n = getComputedStyle(el, ps).animationName
          if (n && n !== 'none') out.push((el.className || el.tagName) + String(ps || '') + '=' + n)
        }
        for (const c of el.children) walk(c)
      })(root)
      return out
    })
    check(leftover.length === 0, 'off 档静置零动画（含伪元素）' + (leftover.length ? ' → ' + leftover.join(' ') : ''))

    // 上面那条扫描有结构性盲区：\`[data-fx="off"] *{animation:none!important}\` 会把元素级动画
    // 的 animationName 全压成 none，所以扫描永远数不到。审查员用变异实验证明过：
    // 把鲸鱼循环的档位门原样回退，这条照样全绿。
    // 所以再补一条「节点压根不该被渲染」的 DOM 断言 —— 它不受 !important 影响。
    const showNodes = await page.evaluate(() => ({
      burstLoop: document.querySelectorAll('.bio-burst-loop').length,
      burst: document.querySelectorAll('.bio-burst').length,
      ultra: document.querySelectorAll('.bio-ultra').length,
    }))
    check(showNodes.burstLoop === 0 && showNodes.burst === 0 && showNodes.ultra === 0,
      'off 档不该出现演出节点（burst-loop=' + showNodes.burstLoop + ' burst=' + showNodes.burst + ' ultra=' + showNodes.ultra + '）')

    // 静置干净不等于 off 档干净：走光挂在 .row::after 上（hover 才触发），
    // 聚焦动画挂在 .search::after 上。只测静置的话这两条永远抓不到 ——
    // 上一轮就是这么假绿的（断言没动过，我却在汇报里说补了状态）。
    const scan = async () => page.evaluate(() => {
      const out = []
      const root = document.querySelector('.dsh-pitwall-node')
      if (!root) return ['(没有 node)']
      ;(function walk(el) {
        for (const ps of [null, '::before', '::after']) {
          const cs = getComputedStyle(el, ps)
          const n = cs.animationName
          if (n && n !== 'none' && cs.display !== 'none') out.push((el.className || el.tagName) + String(ps || '') + '=' + n)
        }
        for (const c of el.children) walk(c)
      })(root)
      return out
    })

    const rowBox = await page.evaluate(() => {
      const r = document.querySelector('.dsh-pitwall-row')
      if (!r) return null
      const b = r.getBoundingClientRect()
      return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) }
    })
    if (rowBox) {
      await page.mouse.move(rowBox.x, rowBox.y)
      await page.waitForTimeout(150)
      const hovered = await scan()
      check(hovered.length === 0, 'off 档 hover 一行后零动画' + (hovered.length ? ' → ' + hovered.join(' ') : ''))
    } else {
      check(false, 'off 档断言：找到一行以测 hover')
    }

    const searchBox = await page.evaluate(() => {
      const el = document.querySelector('.dsh-pitwall-search')
      if (!el) return null
      const b = el.getBoundingClientRect()
      return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) }
    })
    if (searchBox) {
      await page.mouse.click(searchBox.x, searchBox.y)
      await page.waitForTimeout(150)
      const focused = await scan()
      check(focused.length === 0, 'off 档聚焦搜索框后零动画' + (focused.length ? ' → ' + focused.join(' ') : ''))
    } else {
      check(false, 'off 档断言：找到搜索框以测聚焦')
    }

    await ctx.close()
  }

  // ── 断言 5：cardWOf 单一出口 —— 三处抄写必须已经收成一个函数
  {
    const fs = await import('node:fs')
    // 同上：审查员用变异实验证明过，读绝对路径时在副本里改坏代码仍判绿。
    const code = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')
    // 只在「代码行」里数，注释里引用旧写法不算
    const codeLines = code.split(/\r?\n/).filter((l) => !/^\s*\/\//.test(l) && !/^\s*\*/.test(l) && l.indexOf('之前 ') < 0)
    const dup = (codeLines.join('\n').match(/mode === 'compact' \? Math\.min\(COMPACT_W, cardWidthOf\(vw, dragW\)\)/g) || []).length
    check(dup === 0, '宽度表达式没有重复抄写（残留 ' + dup + ' 处）')
    check(/function cardWOf\(/.test(code), '存在唯一的宽度出口 cardWOf()')
  }
} finally {
  await browser.close()
  server.close()
}

if (failed > 0) {
  console.log('评审修复断言有 ' + failed + ' 项未通过 ❌')
  process.exit(1)
}
console.log('评审修复断言全部通过 ✅')
