/* ══════════════════════════════════════════════════════════════════════════
   第 139 轮 · 右键改名（rename）行为验证
   ──────────────────────────────────────────────────────────────────────────
   这个功能从上线起就没生效过，原因不是 UI，是调用写错了：
   旧代码 api.rename(id, title)，其中 api = ctx.get('sessions')。
   DSH 的 ISessions 上根本没有 rename，rename 在会话 face 上，要经 using 拿引用。

   本测试用真 Chromium + 真事件（右键→点菜单→改值→回车）走完整链路，
   四个夹具分别覆盖成功 / 宿主拒绝 / 回调抛错 / 服务没有 using 四条分支。
   静态断言在这里没有意义：旧代码的字符串形态和正确代码完全不同，
   但「看起来对」的代码仍然可能调错对象——必须看行标题到底变没变。
   ══════════════════════════════════════════════════════════════════════════ */
import { readFileSync } from 'node:fs'
import { startServer, launch, openBoard, chromium } from './harness.mjs'

if (!chromium) { console.log('无 playwright'); process.exit(1) }

// 9030-9033（BASE…BASE+3）。原来从 8960 起，和 focus-offset 的 8960、dock-toggle 的 8961 撞车——
// 都在慢组里并行跑，撞上就是 EADDRINUSE 把整组打成「一句版本号」。由 test/port-map.mjs 静态守着。
const BASE = 9030
let pass = 0
const fails = []
function check(name, cond, extra) {
  if (cond) { pass += 1; console.log('  ✓ ' + name) }
  else { fails.push(name + (extra === undefined ? '' : ' — ' + extra)); console.log('  ✗ ' + name + (extra === undefined ? '' : ' — ' + extra)) }
}

async function open(browser, port, mode) {
  const server = await startServer(port)
  const board = await openBoard({
    browser,
    port,
    settle: 900,
    beforeMount: async (p) => {
      await p.evaluate((m) => {
        localStorage.clear()
        localStorage.setItem('dsh-pitwall:expanded', '1')
        localStorage.setItem('dsh-pitwall:skin', 'biotech')
        localStorage.setItem('dsh-pitwall:demo', 'off')
        localStorage.setItem('dsh-pitwall:fx', 'off')
        localStorage.setItem('dsh-pitwall:filter', 'all')
        localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 10 }))
        window.__renameMode = m
        const now = Date.now()
        window.__set(['r1', 'r2'], {
          r1: { id: 'r1', title: '检查车辆台账', cwd: 'Documents/车辆管理工作', updatedAt: now - 60000, blank: false, origin: 'user' },
          r2: { id: 'r2', title: '整理 ETC 发票', cwd: 'Documents/车辆管理工作', updatedAt: now - 120000, blank: false, origin: 'user' },
        }, new Map())
      }, mode)
    },
  })
  return { server, board, page: board.page }
}

async function rightClickRow(page, title) {
  // 右键第一行（按标题找，找不到就退回首行）
  const box = await page.evaluate((want) => {
    const rows = Array.from(document.querySelectorAll('.dsh-pitwall-row'))
    const row = rows.find((r) => (r.textContent || '').indexOf(want) >= 0) || rows[0]
    if (!row) return null
    const b = row.getBoundingClientRect()
    return { x: b.left + b.width / 2, y: b.top + b.height / 2 }
  }, title)
  if (box === null) return false
  await page.mouse.click(box.x, box.y, { button: 'right' })
  await page.waitForTimeout(260)
  return true
}

async function clickMenuItem(page, label) {
  return page.evaluate((want) => {
    const btns = Array.from(document.querySelectorAll('.dsh-pitwall-menu button'))
    const hit = btns.find((b) => (b.textContent || '').indexOf(want) >= 0)
    if (!hit) return false
    hit.click()
    return true
  }, label)
}

async function rowTitles(page) {
  return page.evaluate(() => Array.from(document.querySelectorAll('.dsh-pitwall-row'))
    .map((r) => (r.textContent || '').replace(/\s+/g, ' ').trim()))
}

// 第190轮（交互 U4）：菜单只能有一个关闭出口。除了 closeMenu 内部那一处，
// 任何地方直接 setMenu(null) 都会让 menuWasOpen 卡在 true，下次右键不聚焦首项。
// 这条静态断言不是替代行为测试，只是把「旁路」钉死，防止修好又被人绕回去。
const SRC = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
const menuNulls = SRC.split(/\r?\n/).filter((line) => /^\s*setMenu\(null\)/.test(line)).length
check('A0 菜单关闭只有一个统一出口（setMenu(null) 仅 1 处）', menuNulls === 1, 'setMenu(null)=' + menuNulls)

const browser = await launch()
try {
  /* ── 夹具 A：成功改名 ───────────────────────────────────────────── */
  {
    const { server, board } = await open(browser, BASE, 'ok')
    const page = board.page
    console.log('夹具 A · 成功改名')

    const opened = await rightClickRow(page, '检查车辆台账')
    check('A1 右键能打开菜单', opened && (await page.locator('.dsh-pitwall-menu').count()) > 0)

    const clicked = await clickMenuItem(page, '重命名')
    check('A2 菜单里有「重命名这条」且可点', clicked)

    const hasBox = (await page.locator('.dsh-pitwall-rename').count()) > 0
    check('A3 出现改名浮层', hasBox)

    if (hasBox) {
      const focused = await page.evaluate(() => {
        const input = document.querySelector('.dsh-pitwall-rename input')
        return input !== null && document.activeElement === input
      })
      check('A4 浮层自动获得焦点（能直接打字）', focused)

      // 真键盘：全选 → 输入 → 回车
      await page.keyboard.press('Control+a')
      await page.keyboard.type('加油台账核对')
      await page.keyboard.press('Enter')
      await page.waitForTimeout(420)

      const titles = await rowTitles(page)
      check('A5 回车后行标题真的变成新名字', titles.some((t) => t.indexOf('加油台账核对') >= 0), JSON.stringify(titles).slice(0, 200))
      check('A6 旧名字不再出现', !titles.some((t) => t.indexOf('检查车辆台账') >= 0))
      check('A7 浮层已关闭', (await page.locator('.dsh-pitwall-rename').count()) === 0)
      const flashText = await page.evaluate(() => {
        const el = document.querySelector('.dsh-pitwall-flash')
        return el ? el.textContent || '' : ''
      })
      check('A8 成功时不报错', flashText === '', flashText)
      const store = await page.evaluate(() => (window.__stubState ? window.__stubState.sessions.byId.r1.title : null))
      check('A9 写回的是宿主投影（不是只在本地改显示）', store === null || store === '加油台账核对', String(store))

      // 第190轮 U4：Enter 提交后输入框卸载，焦点必须回到原行而不是 BODY。
      const focusedRow = await page.evaluate(() => {
        const a = document.activeElement
        return a === null ? null : a.getAttribute('data-rowid')
      })
      check('A10 回车改名后焦点回到原行', focusedRow === 'r1', 'activeRow=' + String(focusedRow))

      // 再开一次菜单：menuWasOpen 若被重命名分支绕过，这里会停在行上而不是首项。
      await rightClickRow(page, '整理 ETC 发票')
      const menuFocus = await page.evaluate(() => {
        const a = document.activeElement
        return {
          role: a === null ? '' : (a.getAttribute('role') || ''),
          text: a === null ? '' : (a.textContent || '').trim().slice(0, 20),
          inMenu: !!(a && a.closest && a.closest('.dsh-pitwall-menu')),
        }
      })
      check('A11 重命名后再开菜单，焦点落在首个菜单项', menuFocus.inMenu === true && menuFocus.role === 'menuitem', JSON.stringify(menuFocus))
      await page.keyboard.press('Escape')
      await page.waitForTimeout(120)
      const escRow = await page.evaluate(() => {
        const a = document.activeElement
        return a === null ? null : a.getAttribute('data-rowid')
      })
      check('A12 菜单 Esc 关闭后焦点回到打开它的行', escRow === 'r2', 'activeRow=' + String(escRow))
    }
    await board.ctx.close()
    server.close()
  }

  /* ── 夹具 B：宿主拒绝，必须把原因露出来 ─────────────────────────── */
  {
    const { server, board } = await open(browser, BASE + 1, 'reject')
    const page = board.page
    console.log('夹具 B · 宿主拒绝')
    await rightClickRow(page, '检查车辆台账')
    await clickMenuItem(page, '重命名')
    if ((await page.locator('.dsh-pitwall-rename').count()) > 0) {
      await page.keyboard.press('Control+a')
      await page.keyboard.type('新名字')
      await page.keyboard.press('Enter')
      await page.waitForTimeout(420)
      const flashText = await page.evaluate(() => {
        const el = document.querySelector('.dsh-pitwall-flash')
        return el ? el.textContent || '' : ''
      })
      check('B1 宿主拒绝时给出提示', flashText !== '', flashText)
      check('B2 提示里带宿主给的真实原因（不是只说「改名没成功」）', flashText.indexOf('宿主拒绝了') >= 0, flashText)
      const titles = await rowTitles(page)
      check('B3 标题没被改（不许假成功）', titles.some((t) => t.indexOf('检查车辆台账') >= 0))
      check('B4 浮层已关，不卡住', (await page.locator('.dsh-pitwall-rename').count()) === 0)
    } else {
      check('B1 宿主拒绝', false, '浮层没出现')
      check('B2 提示里带宿主给的真实原因', false, '浮层没出现')
      check('B3 标题没被改', false, '浮层没出现')
      check('B4 浮层已关', false, '浮层没出现')
    }
    await board.ctx.close()
    server.close()
  }

  /* ── 夹具 C：回调抛错 ───────────────────────────────────────────── */
  {
    const { server, board } = await open(browser, BASE + 2, 'throw')
    const page = board.page
    console.log('夹具 C · 回调抛错')
    await rightClickRow(page, '检查车辆台账')
    await clickMenuItem(page, '重命名')
    if ((await page.locator('.dsh-pitwall-rename').count()) > 0) {
      await page.keyboard.press('Control+a')
      await page.keyboard.type('新名字')
      await page.keyboard.press('Enter')
      await page.waitForTimeout(420)
      const flashText = await page.evaluate(() => {
        const el = document.querySelector('.dsh-pitwall-flash')
        return el ? el.textContent || '' : ''
      })
      check('C1 抛错时给出提示', flashText !== '', flashText)
      check('C2 提示里带异常信息', flashText.indexOf('stub boom') >= 0, flashText)
      const titles = await rowTitles(page)
      check('C3 标题没被改', titles.some((t) => t.indexOf('检查车辆台账') >= 0))
    } else {
      check('C1 抛错时给出提示', false, '浮层没出现')
      check('C2 提示里带异常信息', false, '浮层没出现')
      check('C3 标题没被改', false, '浮层没出现')
    }
    await board.ctx.close()
    server.close()
  }

  /* ── 夹具 D：服务没有 using → 才是真的「环境不支持」 ───────────── */
  {
    const { server, board } = await open(browser, BASE + 3, 'nousing')
    const page = board.page
    console.log('夹具 D · 服务没有 using')
    await rightClickRow(page, '检查车辆台账')
    await clickMenuItem(page, '重命名')
    if ((await page.locator('.dsh-pitwall-rename').count()) > 0) {
      await page.keyboard.press('Control+a')
      await page.keyboard.type('新名字')
      await page.keyboard.press('Enter')
      await page.waitForTimeout(420)
      const flashText = await page.evaluate(() => {
        const el = document.querySelector('.dsh-pitwall-flash')
        return el ? el.textContent || '' : ''
      })
      check('D1 缺 using 时才报「不支持」', flashText.indexOf('不支持') >= 0, flashText)
      const titles = await rowTitles(page)
      check('D2 标题没被改', titles.some((t) => t.indexOf('检查车辆台账') >= 0))
    } else {
      check('D1 缺 using 时才报「不支持」', false, '浮层没出现')
      check('D2 标题没被改', false, '浮层没出现')
    }
    await board.ctx.close()
    server.close()
  }
} finally {
  await browser.close()
}

console.log('')
if (fails.length === 0) { console.log('全部通过：' + pass + ' 条') }
else { console.log('失败 ' + fails.length + ' 条 / 通过 ' + pass + ' 条'); fails.forEach((f) => console.log('  · ' + f)) }
process.exit(fails.length === 0 ? 0 : 1)
