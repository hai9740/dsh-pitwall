// 列表可滚动（第 161 轮，先生原话「增加可滚动的滑条功能」）
//
// 守四件事，缺一件就是白改：
//   ① **真能滚**：body 出现溢出、scrollTop 能改、滚轮能带动 —— 只改 CSS 声明不算数
//   ② **滑条真的定义了**：::-webkit-scrollbar 有 8px 宽 + 拇指颜色来自主题变量
//      （headless Chromium 启动带 --hide-scrollbars，`offsetWidth-clientWidth` 恒为 0，
//       所以「占不占位」只能真机看，这里守「样式规则在不在 + 变量有没有值」）
//   ③ **行数不再被窗口高度砍**：40 条会话必须渲染出 MAX_ROWS(14) 行而不是一屏 6 行
//   ④ **表头/底栏不跟着缩**：flex:1 只给 body，head/foot 必须 flex:none
//
// 为什么必须量不能只读代码：第 152/161 轮的教训 —— 「声明了 overflow-y:auto」和
// 「真的滚得动」是两件事（父级 flex 没给 min-height:0 就滚不动，CSS 上看不出来）。
import { startServer, launch, openBoard } from './harness.mjs'

// 端口 9040（port-map.mjs 静态守着不许撞）
const PORT = 9040

let failed = 0
// 末尾的 ✓ 是给 tools/test-all.mjs 数断言用的
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✅' : '❌') + (ok ? ' ✓ ' : ' ✗ ') + name + (detail ? '  — ' + detail : ''))
}

const N = 40
const ids = []
const titles = []
for (let i = 0; i < N; i += 1) {
  ids.push('s' + i)
  titles.push('会话 ' + (i + 1))
}

const setup = async (p, arg) => p.evaluate((a) => {
  localStorage.clear()
  const kv = { expanded: '1', hinted: '1', width: a.width, skin: a.skin, filter: 'all', showall: '1' }
  for (const [k, v] of Object.entries(kv)) localStorage.setItem('dsh-pitwall:' + k, v)
  localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
  const now = Date.now()
  const byId = {}
  for (let i = 0; i < a.ids.length; i += 1) {
    byId[a.ids[i]] = { id: a.ids[i], title: a.titles[i], cwd: 'D:/x', updatedAt: now - i * 60000, blank: false, origin: 'user' }
  }
  window.__current = ''
  window.__set(a.ids, byId, new Map())
}, arg)

const probe = (p) => p.evaluate(() => {
  const body = document.querySelector('.dsh-pitwall-body')
  const card = document.querySelector('.dsh-pitwall-card')
  const head = document.querySelector('.dsh-pitwall-head')
  const foot = document.querySelector('.dsh-pitwall-foot')
  const rows = document.querySelectorAll('.dsh-pitwall-row')
  const node = document.querySelector('.dsh-pitwall-node')
  if (!body) return { ok: false }
  const bcs = getComputedStyle(body)
  const r = (el) => (el ? Math.round(el.getBoundingClientRect().height) : -1)
  // 从样式表里找 ::-webkit-scrollbar 规则（headless 看不见滑条，只能看规则）
  let sbWidth = false
  let sbThumb = false
  try {
    for (const sheet of Array.from(document.styleSheets)) {
      let rules = []
      try { rules = Array.from(sheet.cssRules) } catch (_) { continue }
      for (const rule of rules) {
        const sel = rule.selectorText || ''
        if (sel.indexOf('::-webkit-scrollbar') < 0) continue
        if (/width:\s*(8|10)px/.test(rule.cssText) && sel.indexOf('thumb') < 0) sbWidth = true
        if (sel.indexOf('thumb') >= 0 && /var\(--pw-scroll-thumb/.test(rule.cssText)) sbThumb = true
      }
    }
  } catch (_) {}
  return {
    ok: true,
    mode: card ? card.getAttribute('data-mode') : null,
    rowCount: rows.length,
    scrollH: body.scrollHeight,
    clientH: body.clientHeight,
    overflowY: bcs.overflowY,
    flex: bcs.flex,
    minH: bcs.minHeight,
    scrollbarW: body.offsetWidth - body.clientWidth,
    thumbVar: getComputedStyle(node).getPropertyValue('--pw-scroll-thumb').trim(),
    sbWidth, sbThumb,
    headH: r(head),
    headNull: head === null,
    footH: r(foot),
    cardH: Math.round(card.getBoundingClientRect().height),
    footInside: foot ? (foot.getBoundingClientRect().bottom <= card.getBoundingClientRect().bottom + 1) : false,
  }
})

const main = async () => {
  const server = await startServer(PORT, { sessions: {} })
  const browser = await launch()
  try {
    // ── 场景 A：满宽 + 40 条会话 ──
    const a = await openBoard({
      browser, port: PORT, settle: 1200,
      beforeMount: (p) => setup(p, { ids, titles, skin: 'biotech', width: 'full' }),
    })
    const m = await probe(a.page)
    check('列表能拿到 body', m.ok === true)
    check('满宽档拿到了（data-mode=full）', m.mode === 'full', String(m.mode))
    check('R209：40 条会话一次全渲染（不再只画 14 行，也不分批展开）', m.rowCount === 40, '实际 ' + m.rowCount + ' 行')
    check('body 真的溢出了（scrollHeight > clientHeight）', m.scrollH > m.clientH + 20, m.scrollH + ' vs ' + m.clientH)
    check('body 的 overflow-y 是 auto', m.overflowY === 'auto', m.overflowY)
    check('body 有 flex-grow 且 min-height:0（否则滚不动）', /1 1 auto/.test(m.flex) && m.minH === '0px', m.flex + ' / minH ' + m.minH)
    check('滑条样式规则在（::-webkit-scrollbar 宽 8~10px）', m.sbWidth === true)
    check('拇指规则用主题变量（--pw-scroll-thumb）', m.sbThumb === true)
    check('滑条颜色来自主题变量（非空）', m.thumbVar !== '', m.thumbVar.slice(0, 48))
    check('表头没被挤缩（>0 且 <60）', m.headH > 0 && m.headH < 60, m.headH + 'px')
    check('底栏没被挤掉、仍在卡片内', m.footH > 0 && m.footInside === true, m.footH + 'px inside=' + m.footInside)

    // 真的滚：直接设 scrollTop
    const s1 = await a.page.evaluate(() => {
      const b = document.querySelector('.dsh-pitwall-body')
      const before = b.scrollTop
      b.scrollTop = 200
      return { before, after: b.scrollTop, max: b.scrollHeight - b.clientHeight }
    })
    check('设 scrollTop=200 真的滚动了', s1.after > 0 && s1.after === Math.min(200, s1.max), JSON.stringify(s1))

    // 滚轮：必须用真指针（合成 WheelEvent 是不受信任事件，Chromium 不会滚）
    const box = await a.page.evaluate(() => {
      const b = document.querySelector('.dsh-pitwall-body')
      const r = b.getBoundingClientRect()
      b.scrollTop = 0
      return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }
    })
    await a.page.mouse.move(box.x, box.y)
    await a.page.waitForTimeout(50)
    await a.page.mouse.wheel(0, 240)
    await a.page.waitForTimeout(250)
    const s2 = await a.page.evaluate(() => document.querySelector('.dsh-pitwall-body').scrollTop)
    check('真滚轮（mouse.wheel 240）能带动列表', s2 > 0, 'scrollTop=' + s2)

    // 滚到底能看见最后一行（说明「展开出来的行被裁掉」已修）
    const s3 = await a.page.evaluate(async () => {
      const b = document.querySelector('.dsh-pitwall-body')
      b.scrollTop = b.scrollHeight
      await new Promise((r) => setTimeout(r, 80))
      const rows = document.querySelectorAll('.dsh-pitwall-row')
      const last = rows[rows.length - 1]
      const box2 = b.getBoundingClientRect()
      const lr = last.getBoundingClientRect()
      return { visible: lr.top >= box2.top - 1 && lr.bottom <= box2.bottom + 1, rows: rows.length }
    })
    check('滚到底时最后一行真的进视口了', s3.visible === true, JSON.stringify(s3))

    // ── 场景 B：R209 改成滚动条后，「另有 N · 展开 / 收起」按钮不应再出现 ──
    const footMore = await a.page.evaluate(() => {
      const foot = document.querySelector('.dsh-pitwall-foot')
      return foot ? [...foot.querySelectorAll('button')].map((b) => b.textContent.trim()).filter((x) => x.includes('另有') || x.includes('展开') || x.includes('收起')) : []
    })
    check('底栏不再有「另有 N · 展开 / 收起」按钮', footMore.length === 0, JSON.stringify(footMore))
    const after = await probe(a.page)
    check('滚动之后行数不会变（一次铺完，不需要追加）', after.rowCount === 40, String(after.rowCount))

    // ── 场景 C：默认皮肤（skin=none）下也必须有滑条规则和拇指变量 ──
    const c = await openBoard({
      browser, port: PORT, settle: 1000,
      beforeMount: (p) => setup(p, { ids, titles, skin: 'neutral', width: 'full' }),
    })
    const mc = await probe(c.page)
    check('skin=none 下滑条规则同样在', mc.sbWidth === true && mc.sbThumb === true)
    check('skin=none 下拇指变量同样有值（不是写死的白）', mc.thumbVar !== '', mc.thumbVar.slice(0, 48))

    // ── 场景 D：R230 窄档（compact）聚焦——全 idle 走安静态 0 行；重点/近期会话足够时仍能真溢出滚动 ──
    // D①：40 个超过 1 小时的全 idle 会话进窄版（1 小时内 idle 属 B 层不在此列）→ 紧凑安静态 0 行、面板不白屏
    const setupOldIdle = (p) => p.evaluate((a) => {
      localStorage.clear()
      for (const [k, v] of Object.entries({ expanded: '1', hinted: '1', width: 'compact', skin: 'biotech', filter: 'all', showall: '1' })) localStorage.setItem('dsh-pitwall:' + k, v)
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
      const now = Date.now()
      const byId = {}
      for (let i = 0; i < a.ids.length; i += 1) {
        byId[a.ids[i]] = { id: a.ids[i], title: a.titles[i], cwd: 'D:/x', updatedAt: now - (i + 90) * 60000, blank: false, origin: 'user' }
      }
      window.__current = ''
      window.__set(a.ids, byId, new Map())
    }, { ids, titles })
    const d1 = await openBoard({ browser, port: PORT, settle: 1000, beforeMount: setupOldIdle })
    // R237：窄版全 idle 先收成待机胶囊；点开胶囊才显示 R230 .quiet 安静态
    if (await d1.page.locator('.dsh-pitwall-standby').count() > 0) {
      await d1.page.locator('.dsh-pitwall-standby').click()
      await d1.page.waitForTimeout(350)
    }
    const mdQuiet = await d1.page.evaluate(() => {
      const card = document.querySelector('.dsh-pitwall-card')
      const quiet = card ? card.querySelector('.dsh-pitwall-quiet') : null
      const foot = card ? card.querySelector('.dsh-pitwall-foot') : null
      return {
        mode: card ? card.getAttribute('data-mode') : null,
        rowCount: card ? card.querySelectorAll('.dsh-pitwall-row').length : -1,
        hasQuiet: quiet !== null && quiet !== undefined,
        quietText: quiet ? quiet.textContent : '',
        cardH: card ? Math.round(card.getBoundingClientRect().height) : 0,
        footH: foot ? Math.round(foot.getBoundingClientRect().height) : 0,
      }
    })
    check('窄档全 idle：data-mode=compact 且面板不白屏（卡片/底栏正常渲染）',
      mdQuiet.mode === 'compact' && mdQuiet.cardH > 0 && mdQuiet.footH > 0, JSON.stringify(mdQuiet))
    check('窄档 40 个全 idle 不凑行：0 行且显示 .dsh-pitwall-quiet 安静态提示',
      mdQuiet.rowCount === 0 && mdQuiet.hasQuiet === true && mdQuiet.quietText.trim() !== '', JSON.stringify(mdQuiet))
    await d1.ctx.close()

    // D②：40 个在跑（A 层完整行）进窄版 → 列表真溢出、overflow-y:auto、滚到底末行可见、表头底栏不缩
    const setupRun = (p) => p.evaluate((a) => {
      localStorage.clear()
      for (const [k, v] of Object.entries({ expanded: '1', hinted: '1', width: 'compact', skin: 'biotech', filter: 'all', showall: '1' })) localStorage.setItem('dsh-pitwall:' + k, v)
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
      const now = Date.now()
      const byId = {}
      const status = []
      for (let i = 0; i < a.ids.length; i += 1) {
        byId[a.ids[i]] = { id: a.ids[i], title: a.titles[i], cwd: 'D:/x', updatedAt: now - i * 60000, blank: false, origin: 'user' }
        status.push([a.ids[i], { running: true }])
      }
      window.__current = ''
      window.__set(a.ids, byId, new Map(status))
    }, { ids, titles })
    const d2 = await openBoard({ browser, port: PORT, settle: 1200, beforeMount: setupRun })
    const mdRun = await probe(d2.page)
    check('窄档有 40 个重点行：mode=compact 且行全渲染（不靠「另有 N」截断）', mdRun.ok === true && mdRun.mode === 'compact' && mdRun.rowCount === 40, mdRun.rowCount + ' 行')
    check('窄档重点行足够多时 body 真的溢出（scrollHeight > clientHeight）', mdRun.scrollH > mdRun.clientH + 20, mdRun.scrollH + ' vs ' + mdRun.clientH)
    check('窄档 body 的 overflow-y 是 auto 且 flex 1 1 auto / min-height:0', mdRun.overflowY === 'auto' && /1 1 auto/.test(mdRun.flex) && mdRun.minH === '0px', mdRun.overflowY + ' / ' + mdRun.flex + ' / ' + mdRun.minH)
    // R240/R241：窄版已彻底移除 .head，无表头即「上方不挤占内容区」的新规格
    check('窄档溢出时无 .dsh-pitwall-head（R240 去表头新规格，上方不挤占内容区）',
      mdRun.headNull === true && mdRun.headH === -1, mdRun.headH + 'px (headNull=' + mdRun.headNull + ')')
    check('窄档溢出时底栏没被挤掉、仍在卡片内', mdRun.footH > 0 && mdRun.footInside === true, mdRun.footH + 'px inside=' + mdRun.footInside)
    const ds = await d2.page.evaluate(async () => {
      const b = document.querySelector('.dsh-pitwall-body')
      b.scrollTop = 0
      const before = b.scrollTop
      b.scrollTop = b.scrollHeight
      await new Promise((r) => setTimeout(r, 120))
      const rows = document.querySelectorAll('.dsh-pitwall-row')
      const last = rows[rows.length - 1]
      const box2 = b.getBoundingClientRect()
      const lr = last.getBoundingClientRect()
      return { before, st: b.scrollTop, max: b.scrollHeight - b.clientHeight, visible: lr.top >= box2.top - 1 && lr.bottom <= box2.bottom + 1 }
    })
    check('窄档列表真的能滚且滚到底最后一行进视口（scrollTop 从 0 到 max）',
      ds.st > 0 && Math.abs(ds.st - ds.max) <= 2 && ds.visible === true, JSON.stringify(ds))

    // ── 静态：rowLimit 那行不许再出现「满宽按高度砍」 ──
    const fsMod = await import('node:fs')
    const code = fsMod.readFileSync(new URL('../client.js', import.meta.url), 'utf8')
    check('rowLimit 满宽档写死 MAX_ROWS（静态守卫，防回退）', /const rowLimit = mode === 'compact' \? Math\.min\(compactRowLimit\(allRows\), rowsByHeight\) : MAX_ROWS/.test(code))
  } finally {
    await browser.close()
    server.close()
  }
  console.log(failed === 0 ? '\n全部通过 ✓' : '\n失败 ' + failed + ' 条 ✗')
  process.exit(failed === 0 ? 0 : 1)
}

main()
