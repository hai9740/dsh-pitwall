// R211 — 未读（已达成）的已读口径（先生：只有手动点击看板里这一行，或已经在当前会话页面
// 滚动/获得焦点等操作，才算已读）。
//
// 背景：DSH 自带 completionUnread 在主视图可见+窗口聚焦+内容到了时会自动 acknowledge
// （session-status/acknowledge.ts）——等于「把会话摆在眼前」就算读过。插件这轮改成自己记账：
//   · 发现未读：宿主 completionUnread=true，或当前会话 running 真→假（宿主对当前条永远报 false）
//   · 算已读：① 点看板里那一行（openRow→ackSession） ② 当前会话页面上有操作（滚动/点击/按键/聚焦）
//     看板自己浮窗里的操作不算
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 9151
let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : ''))
}

const now = Date.now()
const ids = ['c1', 'u1', 'u2']
const byId = {}
const titles = { c1: '当前会话', u1: '别处跑完的甲', u2: '别处跑完的乙' }
for (const id of ids) byId[id] = { id, title: titles[id], cwd: 'D:/x', updatedAt: now - 60e3, blank: false, origin: 'user' }

const server = await startServer(PORT, { sessions: {} })
const browser = await launch()
const { page } = await openBoard({
  browser, port: PORT, settle: 1300, hour: 14,
  context: { viewport: { width: 1000, height: 760 } },
  beforeMount: async (p) => {
    await p.evaluate(() => {
      localStorage.clear()
      for (const [k, v] of Object.entries({ expanded: '1', hinted: '1', width: 'full', skin: 'neutral', filter: 'all', showall: '1' })) localStorage.setItem('dsh-pitwall:' + k, v)
      window.__current = 'c1'
    })
    await p.evaluate((arg) => {
      window.__set(arg.ids, arg.byId, new Map([['c1', { running: true }], ['u1', { completionUnread: true }], ['u2', {}]]))
    }, { ids, byId })
  },
})
await page.waitForTimeout(700)

const setState = async (current, statusObj) => {
  await page.evaluate((arg) => {
    window.__current = arg.current
    window.__set(arg.ids, arg.byId, new Map(Object.entries(arg.status)))
  }, { current, ids, byId, status: statusObj })
  await page.waitForTimeout(350)
}
const snap = () => page.evaluate(() => {
  const rowPhase = (id) => {
    const r = document.querySelector('.dsh-pitwall-row[data-rowid="' + id + '"]')
    return r ? r.getAttribute('data-phase') : null
  }
  return {
    u1: rowPhase('u1'), u2: rowPhase('u2'), c1: rowPhase('c1'),
    groups: [...document.querySelectorAll('.dsh-pitwall-group')].map((g) => g.getAttribute('data-phase') + ':' + g.getAttribute('data-count')),
    unread: localStorage.getItem('dsh-pitwall:unread'),
    ack: localStorage.getItem('dsh-pitwall:done-ack'),
  }
})

// 1) 宿主报 completionUnread=true（别处跑完）→ 未读
const a0 = await snap()
check('① 别处跑完（宿主 completionUnread=true）→ 未读甲在「已达成」组（data-phase=done）', a0.u1 === 'done' && (a0.groups || []).some((g) => g.indexOf('done') === 0), JSON.stringify(a0))

// 2) 把当前会话切到 u1 并把宿主的 completionUnread 去掉（模拟 DSH 自己的自动 acknowledge）：
//    按旧逻辑这就已读了；新逻辑要仍然未读
await setState('u1', { c1: { running: true }, u1: {}, u2: {} })
const a1 = await snap()
check('② 切到未读会话 + 宿主把 completionUnread 置 false（自动 ack）→ 仍未读', a1.u1 === 'done', JSON.stringify(a1))
check('② localStorage dsh-pitwall:unread 里仍有 u1', (a1.unread || '').indexOf('u1') >= 0, String(a1.unread))

// 3) 在看板自己的浮窗里操作（点表头）不算「在会话页面操作」→ 仍未读
await page.evaluate(() => {
  const head = document.querySelector('.dsh-pitwall-head')
  head.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 }))
})
await page.waitForTimeout(250)
const a2 = await snap()
check('③ 看板浮窗里的 pointerdown 不算已读（u1 仍 done）', a2.u1 === 'done', JSON.stringify(a2))

// 4) 在会话页面上有操作（按键）→ u1 已读
await page.evaluate(() => {
  document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'x', bubbles: true }))
})
await page.waitForTimeout(300)
const a3 = await snap()
check('④ 在会话页面上按键（非看板）→ u1 变已读（不再 done）', a3.u1 !== 'done', JSON.stringify(a3))
check('④ dsh-pitwall:unread 里已清掉 u1', (a3.unread || '').indexOf('u1') < 0, String(a3.unread))

// 5) 别处跑完 u2 → 未读；在会话页面上滚动 → 不应清掉 u2（当前会话是 u1，不是 u2）
await setState('u1', { c1: { running: true }, u1: {}, u2: { completionUnread: true } })
const a4 = await snap()
check('⑤ u2 报未读 → 已达成', a4.u2 === 'done', JSON.stringify(a4))
await page.evaluate(() => {
  document.body.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: 120 }))
})
await page.waitForTimeout(250)
const a5 = await snap()
check('⑤ 在当前会话(u1)页面滚动，不会把别条 u2 算已读', a5.u2 === 'done', JSON.stringify(a5))

// 6) 手动点看板里 u2 这一行 → u2 已读（即使宿主还报 completionUnread=true）
await page.evaluate(() => {
  const r = document.querySelector('.dsh-pitwall-row[data-rowid="u2"]')
  if (r) r.click()
})
await page.waitForTimeout(350)
const a6 = await snap()
check('⑥ 手动点看板里 u2 这一行 → 已读（不再 done）', a6.u2 !== 'done', JSON.stringify(a6))
check('⑥ done-ack 记下 u2', (a6.ack || '').indexOf('u2') >= 0, String(a6.ack))

// 7) 当前会话 c1 自己跑完（running true→false；宿主 completionUnread 从未变 true）→ 插件补记未读
await setState('c1', { c1: { running: false }, u1: {}, u2: {} })
const a7 = await snap()
check('⑦ 当前会话自己跑完（running 真→假）→ 未读（done）', a7.c1 === 'done', JSON.stringify(a7))
check('⑦ dsh-pitwall:unread 里记了 c1', (a7.unread || '').indexOf('c1') >= 0, String(a7.unread))

// 8) 窗口获得焦点（focus）→ 当前会话已读
await page.evaluate(() => { window.dispatchEvent(new FocusEvent('focus')) })
await page.waitForTimeout(300)
const a8 = await snap()
check('⑧ 窗口 focus → 当前会话 c1 已读', a8.c1 !== 'done', JSON.stringify(a8))

await browser.close()
server.close()
console.log(failed === 0 ? '\nR211 未读/已读口径 全部通过 ✅' : '\n有 ' + failed + ' 条没过')
process.exit(failed === 0 ? 0 : 1)
