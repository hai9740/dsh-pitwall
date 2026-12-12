// 默认皮肤不该背装饰层的债（第 178 轮性能）
//
// 性能评审原话：`client.js:9898-9907` 对除了 none 之外的所有皮肤都渲染
// `.bio-corner ×4`、`.bio-holo`、`.bio-gloss`、`.bio-aurora` 四层，其中
// blur/无限动画在默认皮肤 deepseek 下也照跑；可 deepseek 的视觉只靠 CSS
// 鲸鱼水印与两条光带，这四层对它 0 贡献，纯粹每帧烧 GPU。
//
// 另外滚动原实现每个 scroll 事件都 querySelectorAll 全表 + 读 offsetTop。
// 这一组同时守住：默认皮肤 0 装饰节点、生物皮肤仍有装饰、60 个滚动事件
// 只触发不超过 3 次组查询（rAF 合并生效）。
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

const PORT_DEEP = 9082
const PORT_BIO = 9083

async function mount(port, skin) {
  const sessions = {}
  const byId = {}
  const ids = []
  const now = Date.now()
  for (let i = 0; i < 60; i += 1) {
    const id = 'S' + i
    ids.push(id)
    sessions[id] = mk({ total: 1000 + i * 100, model: { provider: 'magpie', model: 'workbuddy/deepseek-v4.1-flash' } })
    byId[id] = { id, title: '会话 ' + (i + 1), cwd: 'D:/x', updatedAt: now - (i + 1) * 60000, blank: false, origin: 'user' }
  }
  const server = await startServer(port, { sessions })
  const browser = await launch()
  const { ctx, page } = await openBoard({
    browser, port, settle: 2600, hour: 14,
    context: { viewport: { width: 760, height: 420 }, deviceScaleFactor: 1 },
    beforeMount: async (p) => {
      await p.evaluate((arg) => {
        localStorage.clear()
        for (const [k, v] of Object.entries({ expanded: '1', hinted: '1', width: 'full', skin: arg.skin, filter: 'all', showall: '1' })) localStorage.setItem('dsh-pitwall:' + k, v)
        localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
        const st = new Map()
        arg.ids.forEach((id) => st.set(id, {}))
        window.__set(arg.ids, arg.byId, st)
      }, { skin, ids, byId })
    },
  })
  await page.waitForTimeout(1800)
  return { server, browser, ctx, page }
}

// A：默认 deepseek —— 0 个装饰节点
{
  const a = await mount(PORT_DEEP, 'deepseek')
  const dom = await a.page.evaluate(() => {
    const panel = document.querySelector('.dsh-pitwall-card')
    const node = document.querySelector('.dsh-pitwall-node')
    return {
      skin: node ? node.getAttribute('data-skin') : null,
      deco: panel ? panel.querySelectorAll('.bio-corner, .bio-holo, .bio-gloss, .bio-aurora').length : -1,
      ultra: panel ? panel.querySelectorAll('.bio-ultra').length : -1,
    }
  })
  check('**默认 deepseek 皮肤生效**', dom.skin === 'deepseek', 'skin=' + dom.skin)
  check('**默认皮肤不挂 4 层装饰节点**', dom.deco === 0, 'deco=' + dom.deco)
  check('**默认皮肤不挂极光/闪光层**', dom.ultra === 0, 'ultra=' + dom.ultra)
  await a.ctx.close(); await a.browser.close(); a.server.close()
}

// B：生物仪表 —— 装饰节点仍在（不是把装饰一刀切删了）
{
  const a = await mount(PORT_BIO, 'biotech')
  const dom = await a.page.evaluate(() => {
    const panel = document.querySelector('.dsh-pitwall-card')
    const node = document.querySelector('.dsh-pitwall-node')
    return {
      skin: node ? node.getAttribute('data-skin') : null,
      deco: panel ? panel.querySelectorAll('.bio-corner, .bio-holo, .bio-gloss, .bio-aurora').length : -1,
    }
  })
  check('**生物仪表皮肤生效**', dom.skin === 'biotech', 'skin=' + dom.skin)
  check('**生物仪表仍有装饰节点（>=4）**', dom.deco >= 4, 'deco=' + dom.deco)

  // 滚动合并：拦截组查询次数。60 个同步 scroll 事件应只落到 1~3 次
  const n = await a.page.evaluate(async () => {
    const body = document.querySelector('.dsh-pitwall-body')
    if (body === null) return -1
    const info = { sh: body.scrollHeight, ch: body.clientHeight }
    window.__groupQsa = 0
    const orig = Element.prototype.querySelectorAll
    Element.prototype.querySelectorAll = function (sel) {
      if (String(sel).includes('dsh-pitwall-group')) window.__groupQsa += 1
      return orig.call(this, sel)
    }
    for (let i = 0; i < 60; i += 1) {
      body.scrollTop = i % 2 === 0 ? 10 : 20
      body.dispatchEvent(new Event('scroll'))
    }
    await new Promise((r) => setTimeout(r, 250))
    Element.prototype.querySelectorAll = orig
    return { n: window.__groupQsa, sh: info.sh, ch: info.ch }
  })
  check('**60 个 scroll 事件合并成 ≤3 次组查询**', n && n.n >= 1 && n.n <= 3, 'groupQsa=' + (n ? n.n : n) + ' scrollH=' + (n ? n.sh : '?') + '/' + (n ? n.ch : '?'))
  await a.ctx.close(); await a.browser.close(); a.server.close()
}

console.log(failed === 0 ? '✓ 默认皮肤无装饰债、滚动按帧合并' : '✗ 失败 ' + failed + ' 条')
process.exit(failed === 0 ? 0 : 1)
