// 抖动回归测试：把 client.js 里的 place() 守卫逻辑抽出来，
// 模拟 100 次「相同位置」的渲染，验证 transform 只写 1 次（修复前会写 100 次）。
import fs from 'node:fs'

// 用 import.meta.url 定位源码：硬编码绝对路径会让这组在异地跑直接 ENOENT（整组归零），
// 更糟的是在副本里改坏代码它照样绿 —— 那时它测的已经不是被测代码了。
const src = new URL('../client.js', import.meta.url)
const code = fs.readFileSync(src, 'utf8')

// 断言 1：位置写入有「值未变跳过」守卫
if (!/if \(el\.style\.transform !== next\) el\.style\.transform = next/.test(code)) {
  throw new Error('transform 没有「值未变跳过」守卫——每次渲染都写会抖')
}

// 断言 2：宽度写入也有守卫
// 守卫现在多了一层「拖拽中不覆写」（resizingRef），所以不锚死 if 开头，只要求「值未变跳过」这个模式还在
  if (!/el\.style\.width !== nw \+ 'px'\) el\.style\.width = nw/.test(code)) {
  throw new Error('width 没有守卫——反复写会触发布局重算')
}

// 断言 3：侧栏测量有阈值
// 阈值必须存在且 >= 2px（具体值可调：现在是 8px，为了挡住侧栏几像素的来回跳）
const th = /setSidebarEdge\(\(prev\) => \(Math\.abs\(prev - next\) < (\d+)/.exec(code)
if (th === null) {
  throw new Error('setSidebarEdge 没有阈值——1px 波动就重渲染')
}
if (Number(th[1]) < 2) {
  throw new Error('setSidebarEdge 阈值 ' + th[1] + 'px 太小，微动就会重渲染（应 >= 2）')
}

// 断言 4：位置过渡缓动不过冲（第4控制点 <= 1）
const ease = /--pw-ease-settle:\s*cubic-bezier\(([\d.]+),([\d.]+),([\d.]+),([\d.]+)\)/.exec(code)
if (ease === null) throw new Error('缺 --pw-ease-settle 定义')
if (Number(ease[4]) > 1) {
  throw new Error('位置缓动第4控制点 ' + ease[4] + ' > 1（过冲会回弹，表现为抖动）')
}

// 断言 5：切会话时的两道防线
// 5a) 尺寸 ResizeObserver 只建一次（[] 依赖）——否则每次渲染都 observe() 立即回调，形成反馈环
const roStart = code.indexOf('new ResizeObserver')
const roEnd = code.indexOf('observer.disconnect()', roStart)
const roTail = code.slice(roEnd, roEnd + 300)
if (!/\}\s*,\s*\[\]\s*\)/.test(roTail)) {
  throw new Error('尺寸 ResizeObserver 没有 [] 依赖——每次渲染重建会形成反馈环，切会话时卡片上下弹')
}

// 5b) 数据回来时复用旧 stateMap，内容没变就不重渲染
if (!/setStateMap\(\(prev\) => \(sameStateMap\(prev, next\) \? prev : next\)\)/.test(code)) {
  throw new Error('setStateMap 没有内容守卫——每次 fetch 都重渲染，切会话时列表跳两下')
}
if (!/function sameStateMap\(a, b\)/.test(code)) {
  throw new Error('缺 sameStateMap 比较函数')
}

// ── 2026-11-20 第二批（先生第二次报「列表自己隔一会儿抖一下 / 滚动时上下弹」）──
// 真机复现台（真 React + 真 Chromium）：三个在跑的会话轮流刷新 updatedAt，
// 1.8 秒内列表换位 6 次、每行上下窜 104px；面板重定中心时行再跟着弹 81px。

// 断言 6：FLIP 只许用 offsetTop 量行位置。
// getBoundingClientRect().top 含**面板自身的位移过渡**（重定中心 320ms）和滚动量，
// 面板一动，下一次渲染就把这段位移当成「行换位了」，给每行套 translateY 再弹回 0。
if (/nextTops\.set\(id, el\.getBoundingClientRect\(\)\.top\)/.test(code)) {
  throw new Error('FLIP 用 getBoundingClientRect().top 量位置——面板一滑，整列内容就上下弹')
}
if (!/nextTops\.set\(id, el\.offsetTop\)/.test(code)) {
  throw new Error('FLIP 没有用 offsetTop 量位置（纯布局位置，与 transform / scrollTop 无关）')
}


// 断言 11：FLIP 必须用 Web Animations 播位移，不能靠「设 style → 清 transition → 清 style」
// 那套写法浏览器会把「清过渡」和「改值」合并进同一帧，按无过渡处理 —— 实测 30ms 就到终点（瞬移）。
if (/el\.style\.transform = 'translateY\(/.test(code)) {
  throw new Error('FLIP 用 style.transform 切值播动画——清 transition 与改值同帧，过渡不触发（实测瞬移）')
}
if (!/el\.animate\(/.test(code)) {
  throw new Error('FLIP 没有用 el.animate 播位移动画')
}
// 断言 7：换了一屏内容（切会话换工作区 / 搜索 / 筛选）不做位移动画
if (!/shared \* 2 < Math\.max\(before\.size, nextTops\.size\)/.test(code)) {
  throw new Error('FLIP 缺「交集太少＝换了一屏」的守卫——切工作区时会把整列甩一遍')
}

// 断言 8：居中态跟「定心高度」走，不跟实时高度走
if (!/centerH\.current\[slot\]/.test(code)) {
  throw new Error('居中态没有定心高度——列表增减一行，整块面板就上下位移一次')
}
if (/Math\.round\(\(vh - \(h \|\| 0\)\) \/ 2\)/.test(code)) {
  throw new Error('居中态还在用实时高度 (vh-h)/2——内容一变面板就弹')
}

// 断言 9：档位内「粘住」上一屏次序，并发会话不许互相换位
if (!/function buildRows\([^)]*prevOrder[^)]*\)/.test(code)) {
  throw new Error('buildRows 缺 prevOrder 参数（档位内次序粘着要用）')
}
if (code.indexOf('rankOf') < 0) {
  throw new Error('缺档位内次序粘着 rankOf')
}
// 判据换成「最后一个实参必须是 orderIds.current」：第 151 轮起跳过集合从 hiddenIds
// 改名成 skipIds（隐藏 + 已归档 + 刚进回收站三合一），写死变量名会把对的实现判红。
// 现在只认「传了 doneAck、且末位是 orderIds.current」这两件事。
if (!/buildRows\([^;]*doneAck, orderIds\.current[^)]*\)/.test(code)) {
  throw new Error('Board 没把上一屏行序传给 buildRows——粘着不生效')
}

// 断言 12：orderIds 只能在 filter=all 时记录。allRows 是筛选后的结果，
// 切到「今日完成」只剩 1 条时会把顺序记忆覆盖成 1 个 id，切回全部整列就乱序（实测复现）。
if (!/if \(filter === 'all'\) orderIds\.current = allRows/.test(code)) {
  throw new Error('orderIds 在筛选下也记录——切「今日完成」会把顺序记忆覆盖成 1 条，切回来列表乱序')
}

// 断言 10：列表容器关掉滚动锚定（浏览器补偿 + 自己位移，两套叠加＝看着内容飘）
if (!/overflow-anchor:none/.test(code)) {
  throw new Error('缺 overflow-anchor:none')
}

// 模拟守卫行为：同样的 next 写 100 次，实际 DOM 写入应只有 1 次
const el = { style: { transform: '', width: '' } }
let writes = 0
const next = 'translate3d(100px,200px,0)'
for (let i = 0; i < 100; i += 1) {
  if (el.style.transform !== next) {
    el.style.transform = next
    writes += 1
  }
}
if (writes !== 1) throw new Error('守卫失效：100 次相同位置写了 ' + writes + ' 次')
if (el.style.transform !== next) throw new Error('最终位置不对')

console.log('✓ 抖动防线（十一条）：transform/width 守卫 + 侧栏阈值 + 不过冲缓动 + ResizeObserver 单次 + stateMap 复用')
console.log('  + FLIP 用 offsetTop 量位置 + FLIP 用 el.animate 播 + 换一屏不做位移 + 居中态定心高度 + 档位内次序粘着 + 关滚动锚定')
// 断言 13：phaseOf 里「失败」必须排在「完成」之前。
// 跑挂了比跑完了没看更该管，顺序反了用户第一眼看到的就不是该处理的那条。
// 这条以前只写在注释里；用 harness 的 payload 能力（startServer 第二参）才第一次真正测到。
const phaseOfSrc = code.slice(code.indexOf('function phaseOf'), code.indexOf('function phaseOf') + 900)
const failAt = phaseOfSrc.indexOf("state.failed === true")
const doneAt = phaseOfSrc.indexOf('completionUnread === true')
if (failAt < 0 || doneAt < 0) {
  throw new Error('phaseOf 里找不到失败/完成判定')
}
if (failAt > doneAt) {
  throw new Error('phaseOf 里失败没有排在完成之前（跑挂了比跑完了没看更该管）')
}

// 断言 14：导出 CSV 的 token 列必须是纯数字，不能走 formatTokens 缩写。
// 123.5k 拿去算不了账；加千分位又会被 Excel 当成文本，加总全 0。
if (/const tok = [^\n]*formatTokens\(/.test(code)) {
  throw new Error('CSV 的 token 列用了 formatTokens（缩写），导出数据算不了账')
}
if (!/const tok = [^\n]*String\(Math\.round\(/.test(code)) {
  throw new Error('CSV 的 token 列没有用纯数字')
}

// 断言 15：导出 CSV 的状态列不能用分组标题。
// 分组标题里「要你管」带情绪、「更早」是时间词，当状态列会让人误读。
if (/waitState: t\('group/.test(code)) {
  throw new Error('CSV 状态列用了分组标题（「要你管」「更早」），导出语义不对')
}
if (!/waitState: t\('csvStateWait'\)/.test(code)) {
  throw new Error('CSV 状态列没有用 csvState* 专用词条')
}

// 断言 16：导出文件名必须带范围标识。
// 不带的话同一分钟内导「当前视图」和「全部」会撞名，浏览器加 (1) 后用户分不清哪个是哪个。
if (!/a\.download = '会话看板-' \+ t\('csvScope'/.test(code)) {
  throw new Error('导出文件名没有范围标识，四档会撞名')
}

console.log('✓ 模拟 100 次相同位置渲染，transform 只写 1 次')
