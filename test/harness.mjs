// 浏览器组的共用桩：起静态服务 + 挂载看板。七个组原来各写一份，改夹具要改七处。
import http from 'node:http'
// ⚠ 必须用 fileURLToPath，不能用 new URL(...).pathname（第 69 轮）。
// pathname 不做 URL 解码：路径里的 `~` 会变成 %7E、空格会变成 %20。
// 工程七审实测被它绊了一跤：ENOENT … ADMINI%7E1 … fixtures\react.development.js。
// 这台机器 %TEMP% 就是 ADMINI~1，而 audit 正是把副本拷到 %TEMP% 里跑 ——
// 只要以后有一条用例指向 dock-reset/review-fixes 这类浏览器组，audit 会 38/38 全崩。
import { fileURLToPath } from 'node:url'
// 允许用环境变量覆盖：硬编码绝对路径一换机器就整组 ENOENT，
// 而 12 个浏览器组都写着「chromium 缺失就跳过 + exit 0」，于是会静默变成 0 断言全绿。
const PW_PATH = process.env.PITWALL_PLAYWRIGHT ||
  'file:///C:/Users/Administrator/.dsh/profiles/desktop/node_modules/playwright-core/index.js'
const PW = (await import(PW_PATH)).default

const pw = PW.default || PW
export const chromium = pw.chromium || pw.chromium

export const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url))
// ⚠ 可被 PITWALL_CLIENT 覆盖（第 113 轮）：做「改动前 vs 改动后」并排对照时，
// 要从 git 历史里取旧版 client.js 渲染，而不动工作区那份。
// 用法：PITWALL_CLIENT=/path/to/old-client.js node test/xxx.mjs
export const CLIENT = process.env.PITWALL_CLIENT || fileURLToPath(new URL('../client.js', import.meta.url))
export const CHROME = process.env.PITWALL_CHROME ||
  'C:/Users/Administrator/AppData/Local/ms-playwright/chromium-1248/chrome-win64/chrome.exe'

const HTML = '<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;height:100%;background:#0b0f0d;overflow:hidden}#overlay{position:fixed;inset:0}</style></head><body><div id="overlay"></div></body></html>'

// 起一个只会返回空状态的静态服务（状态数据由 seed 写 localStorage / 各组自己给 route）
/**
 * 起一个假宿主。
 * payload 可选：路由 /plugin 返回的 state 载荷。
 * 不传时返回空 sessions —— 注意空 sessions 会把 localStorage 里种的 state 冲掉，
 * 所以想测「失败态 / token / 模型 / 目标」这类依赖 state 的功能，必须从这里给数据。
 */
export async function startServer(port, payload) {
  const server = http.createServer((req, res) => {
    if (req.url && req.url.indexOf('plugin') >= 0) {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify(payload !== undefined && payload !== null
        ? Object.assign({ at: Date.now(), source: 'seed' }, payload)
        : { at: Date.now(), source: 'seed', totals: {}, sessions: {} }))
      return
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    res.end(HTML)
  })
  await new Promise((r) => server.listen(port, '127.0.0.1', r))
  return server
}

export async function launch() {
  return chromium.launch({ executablePath: CHROME, headless: true })
}

/**
 * 挂载一块看板。
 * @param {object} opts
 * @param {import('playwright-core').Browser} opts.browser
 * @param {number} opts.port
 * @param {(page:any)=>Promise<void>|void} opts.beforeMount 挂载前注入（localStorage / __set / 覆盖 API）
 * @param {object} [opts.context] 传给 newContext 的额外参数（locale / acceptDownloads / permissions）
 * @returns {Promise<{ctx:any, page:any}>}
 */
export async function openBoard(opts) {
  const { browser, port, beforeMount } = opts
  const ctx = await browser.newContext(Object.assign({ viewport: { width: 760, height: 640 } }, opts.context || {}))
  const page = await ctx.newPage()
  // 页面里未捕获的异常要当场打出来。
  // 起因：第 324 轮我在 Row 组件里用了不存在的 skin 变量，页面抛 ReferenceError，
  // 但 14 个浏览器组的表现是「0 断言 + 退出 1 + 只印末两行 Node.js 版本号」，
  // 那 14 组红被读成 14 个互不相干的问题。挂了 pageerror 之后，
  // 每个组会直接打印 `ReferenceError: skin is not defined at Row` + 源码行。
  page.on('pageerror', (err) => {
    const name = err && err.name ? err.name : 'Error'
    const msg = err && err.message ? err.message : String(err)
    const stack = err && err.stack ? String(err.stack).split('\n').slice(0, 3).join('\n    ') : ''
    process.stderr.write('\n[pageerror] ' + name + ': ' + msg + '\n    ' + stack + '\n')
  })
  // 把 getHours 钉在白天（14 点）：界面现在会按时间换一档背景色，
  // 如果傍晚跑测试，断言颜色的用例会因为背景变暗而莫名失败。
  // 需要测夜色的用例传 hour: 23；想用真实时间传 hour: null。
  const fixedHour = opts.hour === undefined ? 14 : opts.hour
  await page.addInitScript((h) => {
    if (h === null || h === undefined) return
    window.__harnessHour = h
    Date.prototype.getHours = function () { return h }
  }, fixedHour)
  await page.goto('http://127.0.0.1:' + port + '/')
  // 第179轮：DSH 深色主题的真实状态是 body[data-ds-dark-theme]（浅色时该属性不存在）。
  // 测试默认按深色跑，否则新增的浅色规则会让全部老组悄悄换主题；要测浅色由用例自己移除。
  await page.evaluate(() => document.body.setAttribute('data-ds-dark-theme', ''))
  if (opts.paintVars !== false) {
    await page.addStyleTag({ content: ':root{--dsw-alias-card-fill:#1e1e21;--dsw-alias-border-l2:rgba(255,255,255,.12);--dsw-alias-label-secondary:#9aa0a6;--dsw-alias-label-primary:#e6e6e6}' })
  }
  await page.addScriptTag({ path: FIXTURES + 'react.development.js' })
  await page.addScriptTag({ path: FIXTURES + 'react-dom.development.js' })
  await page.addScriptTag({ content: 'window.__ModuleLoader__ = { load: function (s) { window.__spec = s } }' })
  await page.addScriptTag({ path: FIXTURES + 'boot-flip.js' })
  if (typeof beforeMount === 'function') await beforeMount(page)
  await page.addScriptTag({ path: CLIENT })
  await page.evaluate(() => window.__mount())
  await page.waitForTimeout(opts.settle || 900)
  return { ctx, page }
}


/**
 * 量一段文字在屏幕上到底看不看得见。
 *
 * 为什么需要它（2026-11-30 第 24 轮的教训）：
 * 副标题是 overflow:ellipsis，CSS 截断**不改 textContent**。
 * 所以 assert(sub.textContent.includes('…')) 这种写在 DOM 上的断言，
 * 在文字被省略号吃掉时**照样是绿的** —— 这就是「DOM 有、屏幕没有」。
 * 判据只有一条：scrollWidth > clientWidth 就是被裁了。
 *
 * @param {any} page  playwrigt page
 * @param {string} selector  CSS 选择器
 * @returns {Promise<null|{text:string, clientW:number, scrollW:number, clipped:boolean, visibleChars:number}>}
 */
export async function textBox(page, selector) {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel)
    if (el === null || el === undefined) return null
    const clientW = Math.round(el.clientWidth)
    const scrollW = Math.round(el.scrollWidth)
    const text = el.textContent === null ? '' : el.textContent
    // 粗略估「看得见几个字」：按 clientW / scrollW 的比例乘总字数
    const visibleChars = scrollW <= clientW ? text.length : Math.floor(text.length * (clientW / scrollW))
    return { text, clientW, scrollW, clipped: scrollW > clientW + 1, visibleChars }
  }, selector)
}

/**
 * 右键一个元素：默认走真实指针，超时了才兜底。
 *
 * 为什么要兜底：Playwright 点之前要先确认元素「稳定」（连续两帧盒子不变）。
 * 面板在轮询重渲染、换皮肤、开机入场动画还没落地的时候偶尔做不到 —— 于是整组
 * 卡满 30 秒然后报一句 `Timeout 30000ms exceeded / waiting for element to be
 * visible, enabled and stable`，看上去像功能坏了。第 158 轮发版时就这样红了一次
 * （单跑三次全绿，全量里红）。
 *
 * 兜底**不是跳过检查**，而是把指针那一步该证的两件事自己做掉：
 *   ① 命中测试：`elementFromPoint` 必须落在这一行里 —— 被别的东西盖住照样判红；
 *   ② 派发真的 `contextmenu` 事件（带真实坐标），React 的处理链与真右键一致。
 * 走了兜底会打印一行，不让它悄悄发生。
 *
 * @param {any} locator  Playwright locator
 * @param {{timeout?: number}} [opts]
 * @returns {Promise<'pointer'|'dispatch'>}
 */
export async function contextMenu(locator, opts) {
  const timeout = opts !== undefined && typeof opts.timeout === 'number' ? opts.timeout : 8000
  try {
    await locator.click({ button: 'right', timeout })
    return 'pointer'
  } catch (err) {
    const r = await locator.evaluate((el) => {
      const b = el.getBoundingClientRect()
      const cx = b.left + b.width / 2
      const cy = b.top + b.height / 2
      const hit = document.elementFromPoint(cx, cy)
      const inside = hit !== null && (hit === el || el.contains(hit))
      const name = hit === null ? '(null)' : (typeof hit.className === 'string' && hit.className !== '' ? hit.className : String(hit.tagName))
      el.dispatchEvent(new MouseEvent('contextmenu', {
        bubbles: true, cancelable: true, view: window,
        clientX: cx, clientY: cy, button: 2, buttons: 2,
      }))
      return { inside, cx: Math.round(cx), cy: Math.round(cy), name }
    })
    if (!r.inside) {
      throw new Error('右键兜底失败：这一行中心被「' + r.name + '」盖住了（不是时序问题，是真的点不到）')
    }
    console.log('  · 右键走了兜底（指针不稳定，改成命中测试 + 派发）：' + r.cx + ',' + r.cy + ' ← ' + String(err).split('\n')[0].slice(0, 60))
    return 'dispatch'
  }
}

/**
 * R262：窄版右键菜单默认把低频项收进「更多…」。需要在菜单里找四角/皮肤/管理/演示的测试，
 * 打开菜单后先调它展开（满宽菜单没有这个按钮 → 返回 false，什么都不做）。
 * 返回是否展开（已展开也算 true）。
 */
export async function expandMenuMore(page) {
  const more = page.locator('.dsh-pitwall-menu [data-menu-more]')
  if (await more.count() === 0) return false
  const expanded = await more.getAttribute('aria-expanded')
  if (expanded === 'true') return true
  await more.click({ timeout: 5000 })
  await page.waitForTimeout(250)
  return true
}
