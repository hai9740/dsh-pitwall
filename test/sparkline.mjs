// sparkline：时间窗 / 空窗可见 / 固定标度 / hover 提示
//
// 为什么单独一组（2026-11-30 第 76 轮）：
//   第 72 轮我把 sparkline 从「第几次采样」改成「10 秒一格 × 20 格」，
//   第 73 轮又补了静态断言（smoke.mjs 里检查 SLOT_MS / SLOTS / FULL 这些常量）。
//   但静态断言只证明「代码里有这个结构」，不证明浏览器里画对了。
//   第 72~74 轮我写了三个探针都拿不到数据，一直以为「token 不走 /state」——
//   第 75 轮才查清是**探针自己造不出行**（rowCount: 0）。
//   照 test/events-ui.mjs 的夹具抄了一遍，立刻通了。
//
// 这组就是那份能通的探针，正式化：
//   ① 一行真的渲染出来（不然下面全是假绿）
//   ② token 增长两次之后 sparkline 出现
//   ③ 固定 20 格（时间窗，不是「第几次采样」）
//   ④ 有空格子（空窗可见）
//   ⑤ <title> 子元素存在且写的是时间口径（第 35~75 轮它一直是属性，永不显示）
//
// ⚠ 这组要等两次轮询（每次 8~20 秒），单个跑约 30 秒。别塞进快组。
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 8995

// payload 走 startServer（→ stateMap），sessions 走 __set（→ 行本身）。
// 两条路都要：只有 payload 没有 __set 就没行，只有 __set 没有 payload 就没 token。
const payload = {
  sessions: {
    sp1: {
      total: 12000, failed: false, turnOpen: true, lastStepKind: '', step: null, tools: null,
      verify: null, events: null, git: null, cwd: 'D:/x/sp', plan: false, goal: null,
      todos: null, model: null, ctx: null,
    },
  },
}

const server = await startServer(PORT, payload)
const browser = await launch()
let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? ' — ' + detail : ''))
}

try {
  const errs = []
  const { ctx, page } = await openBoard({
    browser, port: PORT, settle: 1800, hour: 14,
    context: { viewport: { width: 1100, height: 800 }, deviceScaleFactor: 1 },
    beforeMount: async (p) => {
      p.on('pageerror', (e) => errs.push(e.name + ': ' + e.message))
      await p.evaluate(() => {
        localStorage.clear()
        localStorage.setItem('dsh-pitwall:expanded', '1')
        localStorage.setItem('dsh-pitwall:hinted', '1')
        localStorage.setItem('dsh-pitwall:width', 'full')
        localStorage.setItem('dsh-pitwall:skin', 'biotech')
        localStorage.setItem('dsh-pitwall:filter', 'all')
        localStorage.setItem('dsh-pitwall:showall', '1')
        localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
        const n = Date.now()
        window.__set(['sp1'], {
          sp1: { id: 'sp1', title: '烧 token', cwd: 'D:/x/sp', updatedAt: n, blank: false, origin: 'user' },
        }, new Map([['sp1', { running: true }]]))
      })
    },
  })

  await page.waitForTimeout(1500)

  // ① 行先得在 —— 不然下面全是假绿（第 74 轮的教训）
  const rowCount = await page.evaluate(() => document.querySelectorAll('.dsh-pitwall-row').length)
  check('夹具真的造出了行（不然下面全是假绿）', rowCount === 1, 'rowCount=' + rowCount)
  check('页面没有未捕获的 JS 错误', errs.length === 0, errs.join(' | '))

  // 初始只有一个基线：total 变了才产生点，所以这时还没有 sparkline
  const before = await page.evaluate(() => ({
    tok: (document.querySelector('.dsh-pitwall-tok') || {}).textContent || null,
    spk: document.querySelector('.dsh-pitwall-spk') !== null,
  }))
  check('初始 token 已渲染（stateMap 通了）', before.tok === '12k', String(before.tok))
  // ⚠ 断言名原来写的是「两个点才成线」，但第 72 轮把 spark.length >= 2 改成了 >= 1，
  // 一个点就画。它今天通过是因为「0 个点」，不是因为它名字里那个理由 ——
  // 对标八审指出「断言名在说假话，以后谁照着名字改代码就会被带沟里」（第 78 轮改）。
  check('还没有任何增量点时不出 sparkline', before.spk === false, String(before.spk))

  // ② 第一次增长 → 第一个点
  payload.sessions.sp1.total = 20000
  await page.waitForTimeout(12000)
  const mid = await page.evaluate(() => ({
    tok: (document.querySelector('.dsh-pitwall-tok') || {}).textContent || null,
    spk: document.querySelector('.dsh-pitwall-spk') !== null,
  }))
  check('token 增长后渲染出新值', mid.tok === '20k', String(mid.tok))
  check('第一次增长后 sparkline 出现', mid.spk === true, String(mid.spk))

  // ③ 第二次增长 → 第二个点
  payload.sessions.sp1.total = 35000
  await page.waitForTimeout(12000)
  const after = await page.evaluate(() => {
    const svg = document.querySelector('.dsh-pitwall-spk')
    if (svg === null) return { spk: false }
    const rects = [...svg.querySelectorAll('rect')]
    const titleEl = svg.querySelector('title')
    return {
      spk: true,
      rects: rects.length,
      empty: rects.filter((x) => Number(x.getAttribute('opacity')) < 1).length,
      title: titleEl !== null ? titleEl.textContent : null,
    }
  })

  // ④ 固定 20 格 —— 这是「时间窗」和「第几次采样」的分水岭
  check('固定 20 格（时间窗，不是「第几次采样」）', after.rects === 20, 'rects=' + after.rects)
  // ⑤ 空窗可见：只过了 ~25 秒，大部分格子应该是空的
  check('有空格子且可见（空窗不是「没有这一格」）', after.empty > 0, 'empty=' + after.empty)
  // ⑥ title 必须是 <title> 子元素 —— 第 35~75 轮它挂在 svg 的 attrs 上，SVG 不显示，40 轮没人发现
  check('hover 提示存在（<title> 子元素，不是 svg 属性）', after.title !== null, String(after.title))
  check('hover 提示写的是时间口径（不是「最近 N 次采样」）',
    after.title !== null && after.title.indexOf('200 秒') >= 0, String(after.title))

  await ctx.close()
} finally {
  try { await browser.close() } catch (_) {}
  try { server.close() } catch (_) {}
}

console.log('')
if (failed === 0) console.log('sparkline 时间窗 / 空窗 / hover 全部正确 ✅')
else console.log('有 ' + failed + ' 项失败 ❌')
process.exit(failed === 0 ? 0 : 1)
