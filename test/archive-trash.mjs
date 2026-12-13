/**
 * 右键「归档」与「移入回收站」（第 151 轮，先生原话：「增加右键删除和归档」）。
 *
 * 要验的六件事（少一条这个功能就不算成立）：
 *  ① 右键菜单里真有这两项，且分开在「归档 / 清理」这一组里（不能混进「危险操作」把归档当删除讲）
 *  ② 归档真的 POST 到了 /plugin/dsh-pitwall/archive，且**不带 stopActivity**
 *     （停下来是用户的决定，不由右键代劳 —— 带上它就会替用户杀掉正在跑的活）
 *  ③ 宿主拒绝时（在跑的会话）列表**不许**先藏起来：乐观更新是把谎话画在屏幕上
 *  ④ 归档成功后那一行真的从列表消失，底栏出现「已归档 N」
 *  ⑤ 移入回收站要两步确认：第一下只进确认态、**一个请求都不发**；第二下才发
 *  ⑥ 回收站里 non-zero 时底栏出「回收站 N」，点它逐条 POST restore
 * 外加一条：archive 路由 404（老宿主）时不能假装成功
 */
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 8967
let pass = 0
let fail = 0
const check = (ok, name, detail) => {
  if (ok) { pass += 1; console.log('\u2713 ' + name + (detail !== undefined ? ' \u2014 ' + detail : '')) }
  else { fail += 1; console.log('\u2717 ' + name + (detail !== undefined ? ' \u2014 ' + detail : '')) }
}

const server = await startServer(PORT, { sessions: {}, totals: {} })
const browser = await launch()

const now = Date.now()
const ROWS = [
  { id: 'run1', title: '正在跑的会话', cwd: 'D:/x/run', updatedAt: now, blank: false, origin: 'user' },
  { id: 'idle1', title: '安静的会话', cwd: 'D:/x/idle', updatedAt: now - 60000, blank: false, origin: 'user' },
  { id: 'idle2', title: '另一条安静的', cwd: 'D:/x/idle2', updatedAt: now - 90000, blank: false, origin: 'user' },
]

// 假宿主的行为由这一段脚本控制：哪个动作回什么、记下所有请求
const HOST_SCRIPT = `
  window.__reqs = []
  window.__archived = []
  window.__archivedTitles = { idle1: '安静的会话', idle2: '另一条安静的', run1: '正在跑的会话' }
  window.__trash = []
  window.__mode = { archiveFail: '', archive404: false }
  window.fetch = function (url, opts) {
    var u = String(url)
    var m = (opts && opts.method) ? opts.method.toUpperCase() : 'GET'
    if (u.indexOf('/plugin/dsh-pitwall/archive') >= 0) {
      if (window.__mode.archive404) return Promise.resolve({ ok: false, status: 404, json: function () { return Promise.resolve(null) } })
      if (m === 'GET') return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve({ ok: true, available: true, ids: window.__archived.slice(), items: window.__archived.map(function (id) { return { id: id, title: window.__archivedTitles[id] || '' } }) }) } })
      var body = {}
      try { body = JSON.parse(opts.body) } catch (e) {}
      window.__reqs.push({ route: 'archive', action: body.action, sessionId: body.sessionId, hasStop: body.stopActivity !== undefined })
      if (window.__mode.archiveFail !== '') {
        return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve({ ok: false, error: window.__mode.archiveFail, message: 'session is active' }) } })
      }
      if (body.action === 'archive') { if (window.__archived.indexOf(body.sessionId) < 0) window.__archived.push(body.sessionId) }
      else if (body.action === 'unarchive') { window.__archived = window.__archived.filter(function (x) { return x !== body.sessionId }) }
      return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve({ ok: true, ids: window.__archived.slice(), items: window.__archived.map(function (id) { return { id: id, title: window.__archivedTitles[id] || '' } }) }) } })
    }
    if (u.indexOf('/plugin/dsh-pitwall/trash') >= 0) {
      if (m === 'GET') return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve({ ok: true, items: window.__trash.slice() }) } })
      var b2 = {}
      try { b2 = JSON.parse(opts.body) } catch (e) {}
      window.__reqs.push({ route: 'trash', action: b2.action, sessionId: b2.sessionId })
      if (b2.action === 'trash') {
        window.__trash.push({ id: b2.sessionId, at: Date.now(), title: 'x' })
        return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve({ ok: true, items: window.__trash.slice() }) } })
      }
      window.__trash = window.__trash.filter(function (x) { return x.id !== b2.sessionId })
      return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve({ ok: true, items: window.__trash.slice() }) } })
    }
    if (u.indexOf('plugin') >= 0) {
      return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve(window.__state || { sessions: {}, totals: {} }) } })
    }
    return Promise.resolve({ ok: false, status: 404, json: function () { return Promise.resolve(null) } })
  }
`

try {
  // ═══ 菜单里有这两项 ═══
  {
    const { ctx, page } = await openBoard({
      browser, port: PORT, settle: 1400, hour: 14,
      context: { viewport: { width: 1200, height: 800 }, deviceScaleFactor: 1 },
      beforeMount: async (p) => {
        await p.evaluate(new Function('rows', HOST_SCRIPT + `
          window.__state = { at: Date.now(), source: 'seed', totals: {}, sessions: {} }
          localStorage.clear()
          localStorage.setItem('dsh-pitwall:expanded', '1')
          localStorage.setItem('dsh-pitwall:hinted', '1')
          localStorage.setItem('dsh-pitwall:skin', 'neutral')
          localStorage.setItem('dsh-pitwall:filter', 'all')
          localStorage.setItem('dsh-pitwall:showall', '1')
          localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'right', center: false, top: 8 }))
          window.__set(rows.map(function (r) { return r.id }), rows.reduce(function (a, r) { a[r.id] = r; return a }, {}), new Map())
        `), ROWS)
      },
    })

    // 打开 idle1 那一行的右键菜单
    await page.evaluate(() => {
      const el = document.querySelector('[data-pw-row="idle1"], .dsh-pitwall-row')
      const rows = Array.from(document.querySelectorAll('.dsh-pitwall-row'))
      const target = rows.find((r) => r.textContent.indexOf('安静的会话') >= 0)
      if (target === undefined) return
      const box = target.getBoundingClientRect()
      target.dispatchEvent(new MouseEvent('contextmenu', {
        bubbles: true, cancelable: true, clientX: box.left + 30, clientY: box.top + 20,
      }))
    })
    await page.waitForTimeout(300)

    const menu = await page.evaluate(() => {
      const m = document.querySelector('.dsh-pitwall-menu')
      if (m === null) return null
      const btns = Array.from(m.querySelectorAll('button')).map((b) => b.textContent.trim())
      const labels = Array.from(m.querySelectorAll('.dsh-pitwall-menu-label')).map((b) => b.textContent.trim())
      return { btns, labels }
    })
    check(menu !== null, '右键菜单打得开')
    check(menu !== null && menu.btns.indexOf('归档这条') >= 0, '菜单里有「归档这条」')
    check(menu !== null && menu.btns.indexOf('移入回收站') >= 0, '菜单里有「移入回收站」')
    check(menu !== null && menu.labels.indexOf('归档 / 清理') >= 0,
      '两项归在「归档 / 清理」一组（不混进危险操作）', menu ? menu.labels.join(' | ') : '-')
    check(menu !== null && menu.labels.indexOf('危险操作') >= 0,
      '原来的「危险操作」组还在（隐藏入口没被我改坏）')

    ctx.close()
  }

  // ═══ 归档：真的发请求、带对参数、行消失 ═══
  {
    const { ctx, page } = await openBoard({
      browser, port: PORT, settle: 1400, hour: 14,
      context: { viewport: { width: 1200, height: 800 }, deviceScaleFactor: 1 },
      beforeMount: async (p) => {
        await p.evaluate(new Function('rows', HOST_SCRIPT + `
          window.__state = { at: Date.now(), source: 'seed', totals: {}, sessions: {} }
          localStorage.clear()
          localStorage.setItem('dsh-pitwall:expanded', '1')
          localStorage.setItem('dsh-pitwall:hinted', '1')
          localStorage.setItem('dsh-pitwall:skin', 'neutral')
          localStorage.setItem('dsh-pitwall:filter', 'all')
          localStorage.setItem('dsh-pitwall:showall', '1')
          localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'right', center: false, top: 8 }))
          window.__set(rows.map(function (r) { return r.id }), rows.reduce(function (a, r) { a[r.id] = r; return a }, {}), new Map())
        `), ROWS)
      },
    })

    const before = await page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll('.dsh-pitwall-row'))
      return { count: rows.length, hasIdle: rows.some((r) => r.textContent.indexOf('安静的会话') >= 0) }
    })
    check(before.hasIdle, '归档之前那一行在列表里')

    // 右键 → 点「归档这条」
    await page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll('.dsh-pitwall-row'))
      const target = rows.find((r) => r.textContent.indexOf('安静的会话') >= 0)
      if (target === undefined) return
      const box = target.getBoundingClientRect()
      target.dispatchEvent(new MouseEvent('contextmenu', {
        bubbles: true, cancelable: true, clientX: box.left + 30, clientY: box.top + 20,
      }))
    })
    await page.waitForTimeout(250)
    await page.evaluate(() => {
      const m = document.querySelector('.dsh-pitwall-menu')
      if (m === null) return
      const btn = Array.from(m.querySelectorAll('button')).find((b) => b.textContent.trim() === '归档这条')
      if (btn !== undefined) btn.click()
    })
    await page.waitForTimeout(600)

    const after = await page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll('.dsh-pitwall-row'))
      const reqs = window.__reqs.filter((r) => r.route === 'archive')
      const foot = document.querySelector('.dsh-pitwall-foot')
      return {
        hasIdle: rows.some((r) => r.textContent.indexOf('安静的会话') >= 0),
        reqs,
        archived: window.__archived.slice(),
        foot: foot === null ? '' : foot.textContent,
      }
    })
    check(after.reqs.length === 1, '归档只发一次 POST', String(after.reqs.length))
    check(after.reqs.length === 1 && after.reqs[0].action === 'archive',
      'POST 的 action 是 archive', after.reqs.length === 1 ? after.reqs[0].action : '-')
    check(after.reqs.length === 1 && after.reqs[0].sessionId === 'idle1',
      'POST 带的是那一行的 id', after.reqs.length === 1 ? after.reqs[0].sessionId : '-')
    check(after.reqs.length === 1 && after.reqs[0].hasStop === false,
      '**不带 stopActivity**（不替用户杀掉正在跑的活）')
    check(after.archived.indexOf('idle1') >= 0, '宿主侧真的收到并记下了', after.archived.join(','))
    check(after.hasIdle === false, '归档成功后那一行从列表消失')
    check(after.foot.indexOf('已归档') >= 0, '底栏出现「已归档」入口', after.foot.slice(0, 60))

    // R187 产品 P3：归档不能只能一键全放，点开必须能认出谁是谁、单条恢复
    await page.evaluate(() => {
      const btn = document.querySelector('.dsh-pitwall-archived')
      if (btn !== null) btn.click()
    })
    await page.waitForTimeout(500)
    const panel = await page.evaluate(() => {
      const pop = document.querySelector('.dsh-pitwall-archivepop')
      const rows = pop === null ? [] : Array.from(pop.querySelectorAll('.dsh-pitwall-archivepop-row'))
      return {
        exists: pop !== null,
        heading: pop === null ? '' : (pop.querySelector('.dsh-pitwall-archivepop-heading')?.textContent || ''),
        titles: rows.map((r) => (r.querySelector('.dsh-pitwall-archivepop-title')?.textContent || '')),
        buttons: rows.map((r) => (r.querySelector('.dsh-pitwall-archivepop-btn')?.textContent || '')),
      }
    })
    check(panel.exists, '点「已归档」打开清单面板')
    check(panel.heading.indexOf('已归档 1') >= 0, '面板标题显示归档条数', panel.heading)
    check(panel.titles.length === 1 && panel.titles[0] === '安静的会话', '面板按标题认出归档的是哪条', JSON.stringify(panel.titles))
    check(panel.buttons.length === 1 && panel.buttons[0] === '取消归档', '每条都有单独「取消归档」', JSON.stringify(panel.buttons))
    if (process.env.PITWALL_SHOT_DIR) {
      const fs = await import('node:fs')
      const path = await import('node:path')
      fs.mkdirSync(process.env.PITWALL_SHOT_DIR, { recursive: true })
      const card = await page.$('.dsh-pitwall-card')
      if (card !== null) await card.screenshot({ path: path.join(process.env.PITWALL_SHOT_DIR, 'archive-panel.png') })
    }

    await page.evaluate(() => {
      const btn = document.querySelector('.dsh-pitwall-archivepop-btn')
      if (btn !== null) btn.click()
    })
    await page.waitForTimeout(700)
    const restored = await page.evaluate(() => {
      const reqs = window.__reqs.filter((r) => r.route === 'archive')
      const foot = document.querySelector('.dsh-pitwall-foot')
      return {
        reqs,
        archived: window.__archived.slice(),
        panel: document.querySelector('.dsh-pitwall-archivepop') !== null,
        foot: foot === null ? '' : foot.textContent,
      }
    })
    check(restored.reqs.length === 2 && restored.reqs[1].action === 'unarchive' && restored.reqs[1].sessionId === 'idle1',
      '单条恢复只对那一条发 unarchive', JSON.stringify(restored.reqs))
    check(restored.archived.length === 0, '宿主归档集合真的空了', restored.archived.join(','))
    check(restored.panel === false, '恢复后清单面板自动收起')
    check(restored.foot.indexOf('已归档') < 0, '底栏「已归档」入口随之为空', restored.foot.slice(0, 60))

    ctx.close()
  }

  // ═══ 宿主拒绝（在跑）时不许先藏行 ═══
  {
    const { ctx, page } = await openBoard({
      browser, port: PORT, settle: 1400, hour: 14,
      context: { viewport: { width: 1200, height: 800 }, deviceScaleFactor: 1 },
      beforeMount: async (p) => {
        await p.evaluate(new Function('rows', HOST_SCRIPT + `
          window.__mode.archiveFail = 'workspace/session-active'
          window.__state = { at: Date.now(), source: 'seed', totals: {}, sessions: {} }
          localStorage.clear()
          localStorage.setItem('dsh-pitwall:expanded', '1')
          localStorage.setItem('dsh-pitwall:hinted', '1')
          localStorage.setItem('dsh-pitwall:skin', 'neutral')
          localStorage.setItem('dsh-pitwall:filter', 'all')
          localStorage.setItem('dsh-pitwall:showall', '1')
          localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'right', center: false, top: 8 }))
          window.__set(rows.map(function (r) { return r.id }), rows.reduce(function (a, r) { a[r.id] = r; return a }, {}), new Map())
        `), ROWS)
      },
    })

    await page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll('.dsh-pitwall-row'))
      const target = rows.find((r) => r.textContent.indexOf('正在跑的会话') >= 0)
      if (target === undefined) return
      const box = target.getBoundingClientRect()
      target.dispatchEvent(new MouseEvent('contextmenu', {
        bubbles: true, cancelable: true, clientX: box.left + 30, clientY: box.top + 20,
      }))
    })
    await page.waitForTimeout(250)
    await page.evaluate(() => {
      const m = document.querySelector('.dsh-pitwall-menu')
      if (m === null) return
      const btn = Array.from(m.querySelectorAll('button')).find((b) => b.textContent.trim() === '归档这条')
      if (btn !== undefined) btn.click()
    })
    await page.waitForTimeout(700)

    const res = await page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll('.dsh-pitwall-row'))
      const foot = document.querySelector('.dsh-pitwall-foot')
      const flashBox = document.querySelector('.dsh-pitwall-flash')
      return {
        stillThere: rows.some((r) => r.textContent.indexOf('正在跑的会话') >= 0),
        foot: foot === null ? '' : foot.textContent,
        flash: flashBox === null ? '' : flashBox.textContent,
      }
    })
    check(res.stillThere === true, '**被拒绝时那一行还在**（没有乐观地把谎话画上屏）')
    check(res.flash.indexOf('还在跑') >= 0, '提示条说清为什么没成（这个会话还在跑）', res.flash.slice(0, 60))

    ctx.close()
  }

  // ═══ 移入回收站：两步确认 ═══
  {
    const { ctx, page } = await openBoard({
      browser, port: PORT, settle: 1400, hour: 14,
      context: { viewport: { width: 1200, height: 800 }, deviceScaleFactor: 1 },
      beforeMount: async (p) => {
        await p.evaluate(new Function('rows', HOST_SCRIPT + `
          window.__state = { at: Date.now(), source: 'seed', totals: {}, sessions: {} }
          localStorage.clear()
          localStorage.setItem('dsh-pitwall:expanded', '1')
          localStorage.setItem('dsh-pitwall:hinted', '1')
          localStorage.setItem('dsh-pitwall:skin', 'neutral')
          localStorage.setItem('dsh-pitwall:filter', 'all')
          localStorage.setItem('dsh-pitwall:showall', '1')
          localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'right', center: false, top: 8 }))
          window.__set(rows.map(function (r) { return r.id }), rows.reduce(function (a, r) { a[r.id] = r; return a }, {}), new Map())
        `), ROWS)
      },
    })

    await page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll('.dsh-pitwall-row'))
      const target = rows.find((r) => r.textContent.indexOf('另一条安静的') >= 0)
      if (target === undefined) return
      const box = target.getBoundingClientRect()
      target.dispatchEvent(new MouseEvent('contextmenu', {
        bubbles: true, cancelable: true, clientX: box.left + 30, clientY: box.top + 20,
      }))
    })
    await page.waitForTimeout(250)

    // 第一下：只进确认态
    await page.evaluate(() => {
      const m = document.querySelector('.dsh-pitwall-menu')
      if (m === null) return
      const btn = Array.from(m.querySelectorAll('button')).find((b) => b.textContent.trim() === '移入回收站')
      if (btn !== undefined) btn.click()
    })
    await page.waitForTimeout(400)
    const first = await page.evaluate(() => {
      const m = document.querySelector('.dsh-pitwall-menu')
      const reqs = window.__reqs.filter((r) => r.route === 'trash')
      const label = m === null ? '' : Array.from(m.querySelectorAll('button')).map((b) => b.textContent.trim()).find((s) => s.indexOf('回收站') >= 0) || ''
      return { reqs: reqs.length, label, danger: m === null ? null : (Array.from(m.querySelectorAll('button')).find((b) => b.textContent.trim() === label) || {}).getAttribute ? (Array.from(m.querySelectorAll('button')).find((b) => b.textContent.trim() === label).getAttribute('data-danger')) : null }
    })
    check(first.reqs === 0, '**第一下不发请求**（只进确认态）', String(first.reqs))
    check(first.label === '再点一次移入回收站', '第一下之后按钮改成确认文案', first.label)

    // 第二下：真执行
    await page.evaluate(() => {
      const m = document.querySelector('.dsh-pitwall-menu')
      if (m === null) return
      const btn = Array.from(m.querySelectorAll('button')).find((b) => b.textContent.trim() === '再点一次移入回收站')
      if (btn !== undefined) btn.click()
    })
    await page.waitForTimeout(700)
    const second = await page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll('.dsh-pitwall-row'))
      const reqs = window.__reqs.filter((r) => r.route === 'trash')
      const foot = document.querySelector('.dsh-pitwall-foot')
      return {
        reqs,
        gone: rows.some((r) => r.textContent.indexOf('另一条安静的') >= 0) === false,
        foot: foot === null ? '' : foot.textContent,
        trash: window.__trash.slice(),
      }
    })
    check(second.reqs.length === 1, '第二下才真发请求', String(second.reqs.length))
    check(second.reqs.length === 1 && second.reqs[0].action === 'trash', '请求 action 是 trash')
    check(second.reqs.length === 1 && second.reqs[0].sessionId === 'idle2', '请求带对了 id')
    check(second.gone === true, '搬走后那一行从列表消失')
    check(second.foot.indexOf('回收站') >= 0, '底栏出现「回收站 N」入口', second.foot.slice(0, 80))
    check(second.trash.length === 1, '宿主侧真的进了回收站')

    // 点底栏「回收站 N」→ 打开清单；全部还原要再点一次确认
    await page.evaluate(() => {
      const b = Array.from(document.querySelectorAll('.dsh-pitwall-foot button')).find((x) => x.textContent.indexOf('回收站') >= 0)
      if (b !== undefined) b.click()
    })
    await page.waitForTimeout(400)
    const panel = await page.evaluate(() => {
      const p = document.querySelector('.dsh-pitwall-trashpop')
      return { open: !!p, text: p ? p.textContent : '' }
    })
    check(panel.open === true && panel.text.indexOf('回收站') >= 0, '底栏点开回收站清单', panel.text.slice(0, 80))
    const clickAll = async () => {
      await page.evaluate(() => {
        const p = document.querySelector('.dsh-pitwall-trashpop')
        if (p === null) return
        const b = p.querySelector('.dsh-pitwall-archivepop-all')
        if (b !== null) b.click()
      })
      await page.waitForTimeout(250)
    }
    await clickAll()
    const armed = await page.evaluate(() => {
      const p = document.querySelector('.dsh-pitwall-trashpop')
      return p === null ? '' : p.querySelector('.dsh-pitwall-archivepop-all').textContent
    })
    check(armed === '再点一次全部还原', '全部还原需要二次确认', armed)
    await clickAll()
    await page.waitForTimeout(700)
    const restored = await page.evaluate(() => {
      const reqs = window.__reqs.filter((r) => r.route === 'trash' && r.action === 'restore')
      const foot = document.querySelector('.dsh-pitwall-foot')
      const rows = Array.from(document.querySelectorAll('.dsh-pitwall-row'))
      return { reqs, foot: foot === null ? '' : foot.textContent, trash: window.__trash.slice(), back: rows.some((r) => r.textContent.indexOf('另一条安静的') >= 0) }
    })
    check(restored.reqs.length === 1, '全部还原发 1 次 restore', String(restored.reqs.length))
    check(restored.trash.length === 0, '宿主侧回收站空了')
    check(restored.back === true, '还原后那一行立刻回到列表（不用刷新）')
    check(restored.foot.indexOf('回收站') < 0, '还原后底栏那个入口消失')

    ctx.close()
  }

  // ═══ R186：运行中的会话，回收站入口必须明着不能点 ═══
  {
    const { ctx, page } = await openBoard({
      browser, port: PORT, settle: 1400, hour: 14,
      context: { viewport: { width: 1200, height: 800 }, deviceScaleFactor: 1 },
      beforeMount: async (p) => {
        await p.evaluate(new Function('rows', HOST_SCRIPT + `
          window.__state = { at: Date.now(), source: 'seed', totals: {}, sessions: {} }
          window.__current = 'run1'
          localStorage.clear()
          localStorage.setItem('dsh-pitwall:expanded', '1')
          localStorage.setItem('dsh-pitwall:hinted', '1')
          localStorage.setItem('dsh-pitwall:skin', 'neutral')
          localStorage.setItem('dsh-pitwall:filter', 'all')
          localStorage.setItem('dsh-pitwall:showall', '1')
          localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'right', center: false, top: 8 }))
          window.__set(rows.map(function (r) { return r.id }), rows.reduce(function (a, r) { a[r.id] = r; return a }, {}), new Map([['run1', { running: true }]]))
        `), ROWS)
      },
    })

    await page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll('.dsh-pitwall-row'))
      const target = rows.find((r) => r.textContent.indexOf('正在跑的会话') >= 0)
      if (target === undefined) return
      const box = target.getBoundingClientRect()
      target.dispatchEvent(new MouseEvent('contextmenu', {
        bubbles: true, cancelable: true, clientX: box.left + 30, clientY: box.top + 20,
      }))
    })
    await page.waitForTimeout(300)
    const btn = await page.evaluate(() => {
      const m = document.querySelector('.dsh-pitwall-menu')
      if (m === null) return null
      const b = Array.from(m.querySelectorAll('button')).find((x) => x.textContent.trim() === '移入回收站')
      return b === undefined ? null : { disabled: b.getAttribute('aria-disabled'), data: b.getAttribute('data-disabled'), title: b.getAttribute('title') }
    })
    check(btn !== null && btn.disabled === 'true' && btn.data === '1', '运行中会话的「移入回收站」是禁用态', JSON.stringify(btn))
    check(btn !== null && String(btn.title).indexOf('正在跑') >= 0, '禁用理由写在 title 上（不是无声灰掉）', btn === null ? '-' : btn.title)
    await page.evaluate(() => {
      const m = document.querySelector('.dsh-pitwall-menu')
      if (m === null) return
      const b = Array.from(m.querySelectorAll('button')).find((x) => x.textContent.trim() === '移入回收站')
      if (b !== undefined) b.click()
    })
    await page.waitForTimeout(350)
    const res = await page.evaluate(() => ({
      reqs: window.__reqs.filter((r) => r.route === 'trash').length,
      flash: document.querySelector('.dsh-pitwall-flash') === null ? '' : document.querySelector('.dsh-pitwall-flash').textContent,
    }))
    check(res.reqs === 0, '**点了也不发请求**（客户端第一道就拦住）', String(res.reqs))
    check(res.flash.indexOf('正在跑') >= 0, '提示条说清为什么不能搬', res.flash.slice(0, 80))

    ctx.close()
  }

  // ═══ archive 路由 404 时不能假装成功 ═══
  {
    const { ctx, page } = await openBoard({
      browser, port: PORT, settle: 1400, hour: 14,
      context: { viewport: { width: 1200, height: 800 }, deviceScaleFactor: 1 },
      beforeMount: async (p) => {
        await p.evaluate(new Function('rows', HOST_SCRIPT + `
          window.__mode.archive404 = true
          window.__state = { at: Date.now(), source: 'seed', totals: {}, sessions: {} }
          localStorage.clear()
          localStorage.setItem('dsh-pitwall:expanded', '1')
          localStorage.setItem('dsh-pitwall:hinted', '1')
          localStorage.setItem('dsh-pitwall:skin', 'neutral')
          localStorage.setItem('dsh-pitwall:filter', 'all')
          localStorage.setItem('dsh-pitwall:showall', '1')
          localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'right', center: false, top: 8 }))
          window.__set(rows.map(function (r) { return r.id }), rows.reduce(function (a, r) { a[r.id] = r; return a }, {}), new Map())
        `), ROWS)
      },
    })

    await page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll('.dsh-pitwall-row'))
      const target = rows.find((r) => r.textContent.indexOf('安静的会话') >= 0)
      if (target === undefined) return
      const box = target.getBoundingClientRect()
      target.dispatchEvent(new MouseEvent('contextmenu', {
        bubbles: true, cancelable: true, clientX: box.left + 30, clientY: box.top + 20,
      }))
    })
    await page.waitForTimeout(250)
    await page.evaluate(() => {
      const m = document.querySelector('.dsh-pitwall-menu')
      if (m === null) return
      const btn = Array.from(m.querySelectorAll('button')).find((b) => b.textContent.trim() === '归档这条')
      if (btn !== undefined) btn.click()
    })
    await page.waitForTimeout(600)

    const res = await page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll('.dsh-pitwall-row'))
      const foot = document.querySelector('.dsh-pitwall-foot')
      return {
        stillThere: rows.some((r) => r.textContent.indexOf('安静的会话') >= 0),
        foot: foot === null ? '' : foot.textContent,
        flash: document.querySelector('.dsh-pitwall-flash') === null ? '' : document.querySelector('.dsh-pitwall-flash').textContent,
      }
    })
    check(res.stillThere === true, '老宿主（404）时那一行还在')
    check(res.flash.indexOf('没成功') >= 0, '提示条说「没成功」（不假装归档了）', res.flash.slice(0, 60))

    ctx.close()
  }
} finally {
  await browser.close()
  server.close()
}

console.log('')
if (fail === 0) {
  console.log('PASS ' + pass + ' / ' + (pass + fail))
  process.exit(0)
} else {
  console.log('FAIL ' + fail + ' / ' + (pass + fail))
  process.exit(1)
}
