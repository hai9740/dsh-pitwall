/**
 * 元数据一致性检查：package.json / locale 文案是否还跟得上实际功能。
 *
 * 为什么需要：功能改了十几轮，描述文案很容易停在第一版
 * （曾经还写着「对话栏右侧」，实际早已是「会话栏外侧、可贴左贴右」）。
 */
import fs from 'node:fs'
const CLIENT_SRC = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'client.js'), 'utf8')
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.join(here, '..')
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8')

let failed = 0
const check = (name, fn) => {
  try {
    fn()
    console.log(`✓ ${name}`)
  } catch (e) {
    failed += 1
    console.log(`✗ ${name} — ${e.message}`)
  }
}

const pkg = JSON.parse(read('package.json'))
const zh = JSON.parse(read('locale/zh.json'))
const en = JSON.parse(read('locale/en.json'))
const client = read('client.js')
const detail = read('docs/DETAIL.md')

check('package.json 的 files 带上了 test 目录', () => {
  if (!pkg.files.includes('test')) throw new Error('files 里没有 test')
})

check('版本号不是最初的 0.1.0（功能已大改过）', () => {
  if (pkg.version === '0.1.0') throw new Error('版本还停在 0.1.0')
  if (!/^\d+\.\d+\.\d+$/.test(pkg.version)) throw new Error('版本格式不对: ' + pkg.version)
})

check('描述不再写「对话栏右侧」（实际是会话栏外侧、可贴左右）', () => {
  const texts = [pkg.description, zh.meta.description, en.meta.description]
  for (const t of texts) {
    if (t.includes('对话栏右侧')) throw new Error('还在写「对话栏右侧」: ' + t.slice(0, 40))
  }
})

check('描述覆盖了核心能力（失败态 / token / 上下文）', () => {
  const d = zh.meta.description
  for (const kw of ['token', '上下文']) {
    if (!d.includes(kw)) throw new Error('描述缺关键词: ' + kw)
  }
  if (!/挂|失败/.test(d)) throw new Error('描述没提失败态')
})

check('DETAIL.md 覆盖了各主要功能章节', () => {
  for (const kw of ['拖动与吸附', '动效', '演示开关', '键盘与无障碍', '数据从哪来', '已知边界']) {
    if (!detail.includes(kw)) throw new Error('DETAIL 缺章节: ' + kw)
  }
})

check('client.js 里没有遗留的调试输出', () => {
  if (/console\.log\(/.test(client)) throw new Error('client.js 里有 console.log')
  if (/\bDIAG\b/.test(client)) throw new Error('client.js 里有 DIAG 调试标记')
})

// 构建标记：DSH 缓存客户端模块时，靠它确认加载的是哪一版
check('有构建标记 data-build（排查缓存问题要用）', () => {
  const m = /const BUILD = '([^']+)'/.exec(client)
  if (m === null) throw new Error('缺少 BUILD 常量')
  if (!/^\d{4}-\d{2}-\d{2}\.\d+$/.test(m[1])) throw new Error('BUILD 格式应为 YYYY-MM-DD.N: ' + m[1])
  if (!/'data-build': BUILD/.test(client)) throw new Error('BUILD 没有挂到节点上')
})

check('README 记录了各测试脚本', () => {
  const readme = read('README.md')
  for (const f of ['smoke.mjs', 'host.mjs', 'dock.mjs', 'audit.mjs']) {
    if (!readme.includes(f)) throw new Error('README 没提 ' + f)
  }
})

// ── 动画流畅性：只许动合成属性 ────────────────────────────────────
// 这台是海光 C86 + 4GB 显卡，一次整块重绘就能看出卡。
// transform / opacity 交给合成器；background-position、box-shadow、
// width/height/left/top 都会重新光栅化或重排，帧率直接掉。
// transform / opacity 交给合成器；clip-path 也只裁不改布局，同样走合成层。
// background-position、box-shadow、width/height/left/top 都会重新光栅化或重排，帧率直接掉。
const COMPOSITE_ONLY = new Set([
  // CSS 独立的 translate / scale / rotate 属性同样由合成器处理（不是 left/top）
  'translate', 'scale', 'rotate', 'transform', 'opacity', 'clip-path',
])

/** 从 CSS 里切出每个 @keyframes 的块体（花括号配对）。 */
function extractKeyframes(css) {
  const out = []
  const re = /@keyframes\s+([\w-]+)\s*\{/g
  let m
  while ((m = re.exec(css)) !== null) {
    const start = m.index + m[0].length
    let depth = 1
    let i = start
    while (i < css.length && depth > 0) {
      if (css[i] === '{') depth += 1
      else if (css[i] === '}') depth -= 1
      i += 1
    }
    out.push({ name: m[1], body: css.slice(start, i - 1) })
  }
  return out
}

// 源码里的 CSS 是模板字符串，选择器写成 `${PREFIX}-xxx`；
// 分析前先把插值换成固定串，否则正则一遇到 `${` 就断。
const CSS_SRC = client.split('${PREFIX}').join('pwp')

// 皮肤里少数关键帧不得不用非合成属性——每一个都必须讲得出「为什么不会掉帧」。
// 名字里带这些前缀/后缀的帧 + 属性组合才放行；新加的一律按规矩改成 transform/opacity。
const KEYFRAME_ALLOW = new Map([
  ['bio-travel', 'offset-distance'],  // 面板边框走光，全屏只有 1 条
  ['bio-rowtravel', 'offset-distance'],   // 走光方块沿 1px 边框巡游，最多 4 行（beamIds 上限 4）
  ['bio-ecg', 'stroke-dashoffset'],       // 心电线描一次，面板里只有 1 条
  ['bio-ecg-beat', 'stroke-dashoffset'], // 完成时表头心电跳一下：1 条 34px 线，0.95s 只跳一次
  ['bio-glitch', 'text-shadow'],          // 失败行 3.4s 里只闪 0.1s，一屏最多 1-2 行
])

check('所有 @keyframes 只动 transform / opacity（否则掉帧）', () => {
  const frames = extractKeyframes(CSS_SRC)
  if (frames.length === 0) throw new Error('一个 @keyframes 都没找到，检查逻辑有问题')
  const bad = []
  for (const f of frames) {
    // 只抓 CSS 声明（`属性:` 形式）；0%/50% 这类选择器后面跟的是 `{`，不会误判
    const props = [...f.body.matchAll(/([a-z][a-z-]*)\s*:/g)].map((x) => x[1])
    for (const p of props) {
      if (!COMPOSITE_ONLY.has(p)) {
        if (KEYFRAME_ALLOW.get(f.name) === p) continue
        bad.push(`${f.name} → ${p}`)
      }
    }
  }
  if (bad.length > 0) {
    throw new Error('这些关键帧动了非合成属性，会掉帧: ' + [...new Set(bad)].join(', '))
  }
  console.log(`    （检查了 ${frames.length} 个 @keyframes）`)
})

check('will-change 不常驻（否则白吃显存）', () => {
  // node 整体靠 transform 定位，常驻 will-change 是必需的（不提升反而每帧抖）。
  // 其余情况 will-change 只该出现在条件选择器里（动画瞬时态 / 动效档位），不能无条件常驻。
  const blocks = [...CSS_SRC.matchAll(/([^{}]+)\{([^{}]*will-change[^{}]*)\}/g)]
  for (const b of blocks) {
    const selector = b[1].trim()
    const body = b[2]
    // 重置成 auto 是无害的（反而在清理合成层）
    if (/will-change:\s*auto/.test(body)) continue
    if (selector === '.pwp-node' || selector.endsWith('pwp-node')) continue
    // 带任何条件（data-* 属性选择器）就是只在特定态生效，可以接受
    if (/\[data-/.test(selector)) continue
    throw new Error('will-change 挂在了无条件常驻选择器上: ' + selector.slice(0, 90))
  }
})

// ── 状态色源联动：状态带 / 圆点 / 标题必须同源 ──────────────────────
// 「联动」靠的是同一个 --pw-state 被多处引用，不是在各处各写一遍颜色。
// 各写一遍的话，改一处忘一处就花了；所以这里锁死「同源」这个结构。
// 徽章 2026-11-20 已移除，原来那套 currentColor 检查作废。
check('状态色同源：五个 phase 都有 --pw-state，且状态带/状态图标都引用它', () => {
  for (const phase of ['run', 'wait', 'fail', 'done']) {
    const re = new RegExp(`\\.pwp-row\\[data-phase="${phase}"\\]\\{\\s*--pw-state:`)
    if (!re.test(CSS_SRC)) throw new Error(`缺 data-phase="${phase}" 的 --pw-state 定义`)
  }
  // 状态带是像素格，变量写在 repeating-linear-gradient 里，所以只要求「引用到了」
  const railBlock = (CSS_SRC.match(/\.pwp-sbar\{[^}]*\}/) || [''])[0]
  if (!railBlock.includes('var(--pw-state)')) {
    throw new Error('状态带没有引用 --pw-state')
  }
  // R275：四套风格（ENAMEL/GLASS/JELLY/NEON）共用 StatusIcon，静态 SVG 在 ICON_SVG；取色链路仍是 .pwp-dot{color:var(--pw-state)} -> .pwp-sico{color:inherit} -> currentColor。
  if (!/\.pwp-dot\{[^}]*color:var\(--pw-state\)/.test(CSS_SRC)) {
    throw new Error('状态图标容器没有用 color:var(--pw-state) 取色')
  }
  if (!/\.pwp-sico\{[^}]*color:inherit/.test(CSS_SRC)) {
    throw new Error('状态图标没有继承状态色（currentColor 链路断了）')
  }
  const iconFn = (CLIENT_SRC.match(/function StatusIcon\(props\) \{[\s\S]*?\n    \}/) || [''])[0]
  if (iconFn === '') throw new Error('找不到 StatusIcon（状态图标组件）')
  if (!iconFn.includes('props.iconStyle') || !iconFn.includes('ICON_SVG[style][eff]') || !iconFn.includes('dangerouslySetInnerHTML')) {
    throw new Error('StatusIcon 没有按 iconStyle 选五套静态 SVG')
  }
  // R276：SVG 内 id 必须按原 id 唯一生成；旧的删字符清洗会让 a.b 与 ab 撞成同一套 defs id。
  if (!CLIENT_SRC.includes('function iconUid(raw)')) {
    throw new Error('StatusIcon 缺稳定 iconUid（a.b 与 ab 会撞 SVG defs id）')
  }
  if (CLIENT_SRC.includes('const rawId = String(props.uid === undefined || props.uid === null ? eff : props.uid).replace(')) {
    throw new Error('StatusIcon 仍用删字符清洗 uid（a.b 与 ab 会撞 SVG defs id）')
  }
  // R276 复核：删掉按会话缓存的 ICON_HTML_CACHE（key 含唯一 row.id，永不清理会内存泄漏）
  if (CLIENT_SRC.includes('ICON_HTML_CACHE')) {
    throw new Error('StatusIcon 仍保留 ICON_HTML_CACHE（按会话缓存 HTML 会内存泄漏）')
  }
  // R276 复核：iconUid 必须是逐 UTF-16 码元定长 hex 的严格单射编码（不是 32 位哈希），动态执行真实函数体断言零碰撞
  const iconUidSrc = (CLIENT_SRC.match(/function iconUid\(raw\) \{[\s\S]*?\n    \}/) || [''])[0]
  if (iconUidSrc === '') throw new Error('提取不到 iconUid 函数体')
  const iconUid = new Function('return ' + iconUidSrc)()
  const uidRe = /^u[a-z0-9]+$/
  if (iconUid('a.b') === iconUid('ab')) throw new Error("iconUid('a.b') 与 iconUid('ab') 碰撞")
  const uidEdges = ['', '0', 'a', '😀', '😀\uD83D', 'u0', 'uh', 'a.b', 'ab', 'a:b', 'a b']
  const uidSeen = new Set()
  for (const s of uidEdges) {
    const u = iconUid(s)
    if (!uidRe.test(u)) throw new Error('iconUid 输出不符合 /^u[a-z0-9]+$/：' + JSON.stringify(s) + ' → ' + u)
    if (uidSeen.has(u)) throw new Error('iconUid 边界值碰撞：' + JSON.stringify(s) + ' → ' + u)
    uidSeen.add(u)
  }
  const uidSuite = []
  for (let i = 0; i < 1000; i += 1) uidSuite.push('sess-' + i + '.ab')
  const uidUnique = new Set(uidSuite.map((s) => iconUid(s)))
  if (uidUnique.size !== uidSuite.length) throw new Error('iconUid 1000 个相似会话 id 出现碰撞：' + uidUnique.size + '/' + uidSuite.length)
  const iconMap = (CLIENT_SRC.match(/const ICON_SVG = \{[\s\S]*?\n    \}/) || [''])[0]
  if (iconMap === '') throw new Error('找不到 ICON_SVG（五套图标表）')
  for (const style of ['enamel', 'glass', 'clay', 'neon', 'halo']) {
    if (!iconMap.includes('      ' + style + ': {')) throw new Error('ICON_SVG 缺风格：' + style)
  }
  if ((iconMap.match(/<svg /g) || []).length !== 25) throw new Error('ICON_SVG 应为 5 风格 × 5 态 = 25 个 SVG')
  for (const cls of ['sico-run-spin', 'sico-gl-run-spin', 'sico-cl-run-orbit', 'sico-ne-run-spin', 'sico-wait-l', 'sico-gl-wait-l', 'sico-cl-wait-l', 'sico-ne-wait-l', 'sico-fail-body', 'sico-gl-fail-l', 'sico-cl-fail-a', 'sico-ne-fail-body', 'sico-done-in', 'sico-gl-done-in', 'sico-cl-done-in', 'sico-ne-done-in', 'sico-done-burst', 'sico-gl-done-burst', 'sico-cl-done-burst', 'sico-ne-done-burst', 'sico-ha-wait', 'sico-ha-fail', 'sico-ha-idle', 'sico-run-trail', 'sico-idle-drift']) {
    if (!iconMap.includes(cls)) throw new Error('ICON_SVG 缺运动层：' + cls)
  }
  // 材质不是线稿：ENAMEL 必须有香槟金/釉面/镜面/内阴影/扫光五层，并且 run 的环用 evenodd 挖空。
  for (const mat of ['-enamel-metal', '-enamel-fill', '-enamel-gloss', '-enamel-shade', '-enamel-sweep', 'evenodd']) {
    if (!iconMap.includes(mat)) throw new Error('ICON_SVG 缺珐琅材质层：' + mat)
  }
  // 五选一的持久化：默认 ENAMEL；非法值回退；菜单至少两处（共享网格 + compactFoot 循环）。
  for (const key of ['enamel', 'glass', 'clay', 'neon', 'halo']) {
    if (!new RegExp("key: '" + key + "'").test(CLIENT_SRC)) throw new Error('ICON_STYLE_LIST 缺选项：' + key)
  }
  for (const needle of ["ICON_STYLE_DEFAULT = 'enamel'", "ICON_STYLE_KEY = 'dsh-pitwall:icon-style'", 'function readIconStyle()', 'return ICON_STYLE_DEFAULT', 'writeIconStyle(']) {
    if (!CLIENT_SRC.includes(needle)) throw new Error('图标风格持久化缺：' + needle)
  }
  if ((CLIENT_SRC.match(/data-icon-style-opt/g) || []).length < 2) throw new Error('图标风格菜单入口应至少两处（共享网格 + compactFoot）')
})

// ── 无限动画必须克制：列表里每行都挂就是合成器一直满转 ────────────
// 同类插件实测过：12 行全挂无限动画 1.298s，改成只挂 1 个后 0.243s（差 5 倍）。
// 规矩：行内无限动画只允许出现在 wait / fail 两档（少见且紧急），
// 「在跑」往往同时好几个，绝不能每行都动。
check('lite 档下加载动画必须降到 1 层', () => {
  // 对标六审实测：「lite 档只关了 11-28 那一版的 ::before；
  // 新增的 pxring / ::after / pxcore / pxcomet 四层是 11-30 加的，
  // 在 lite 档下仍然 infinite 转。off 档没问题（全杀），lite 档漏了。」
  // 规矩：lite 档只留主环那一层（它是「在加载」的唯一信号），
  // 其余三层（雷达弧 / 中心核 / 彗尾）必须 animation:none。
  const css = CSS_SRC
  const liteKill = /\.pwp-node\[data-fx="lite"\][^{]*\.pwp-pxload::after[^{]*\{[^}]*animation:\s*none/
  if (!liteKill.test(css)) throw new Error('lite 档没关掉雷达弧（.pxload::after）')
  if (!/\.pwp-node\[data-fx="lite"\][^{]*\.pwp-pxcore[^{]*\{[^}]*animation:\s*none/.test(css)) {
    throw new Error('lite 档没关掉中心核呼吸（.pxcore）')
  }
  if (!/\.pwp-node\[data-fx="lite"\][^{]*\.pwp-pxcomet[^{]*\{[^}]*animation:\s*none/.test(css)) {
    throw new Error('lite 档没关掉彗尾（.pxcomet）')
  }
  // 主环必须还在转 —— lite 不等于「看不出在加载」
  if (!/\.pwp-pxring\{[^}]*animation:/.test(css)) throw new Error('主环没有动画（lite 档会看不出在加载）')
})

check('无限动画只给 wait / fail，不在跑的行不许常驻动', () => {
  // 先去掉 CSS 注释再扫——否则注释里的「在跑」字样会被当成选择器误抓
  const cssNoComment = CSS_SRC.replace(/\/\*[\s\S]*?\*\//g, '')
  const blocks = [...cssNoComment.matchAll(/([^{}]+)\{([^{}]*animation:[^{}]*infinite[^{}]*)\}/g)]
  for (const b of blocks) {
    const selector = b[1].trim()
    // 窄条只有一根，常驻呼吸可以接受
    // 窄条只有一根，常驻呼吸可以接受（原来只按 pwp- 前缀判，实际类名是 dsh-pitwall-railstat）
    if (selector.includes('railstat') || selector.includes('data-busy')) continue
    // 取数加载条：只在「还没拿到数据」那几秒存在，取完就卸载，不是常驻
    if (selector.includes('pwp-pxload')) continue
    // 加载器的三层子元素（第 53 轮）：pxring / pxcomet / pxcore。
    // 它们**只作为 .pxload 的子节点渲染**，而 .pxload 只在 !tokenReady 时挂载，
    // 取完数据整个子树就卸载了 —— 和 pxload 本身同一个生命周期，不是常驻动画。
    // （为什么必须放行：主环从 .pxload 自身挪到了子元素，因为 .pxload 上的 mask
    //   会把中心核和彗尾一起裁掉。位置换了，生命周期没换。）
    if (selector.includes('pwp-pxring') || selector.includes('pwp-pxcomet') || selector.includes('pwp-pxcore')) continue
    // 小窗方点：未读完成的脉冲（第 191 轮先生明确要「完成未读要一直有动效」）。
  // 上限 6 个点、且只动 transform/opacity，成本固定，不随会话数增长。
  if (selector.includes('raildot')) continue
  // DNA 双螺旋：只在收起窄条渲染一次（有在跑会话时），不是列表每行，成本固定
    if (selector.includes('pwp-dna')) continue
    // 在跑圆点的 R5 渐变环（先生选的）：替换原来静止的方块。虽然每行一个，
    // 但这是用户明确要的视觉标识，且只动 transform；原本「在跑不许动」的顾虑
    // 是怕 7 个会话同时呼吸成噪音，而旋转环语义清晰、不算噪音。
    if (selector.includes('pwp-dot[data-run') || selector.includes('dsh-pitwall-dot[data-run')) continue
    // R273：四套图标在 wait/fail/done/idle 都有了持续微动；R300 起渲染桶上限放到 ICON_LOOP_LIMIT=999：
    // Board 计算 iconLoopIds → Row/CompactRow 写 data-iloop="1"，crisp 修复后由视口门控（IntersectionObserver，root=卡片滚动容器 + 160px 余量）摘掉屏幕外行的属性。
    // done（root 余辉）+ idle（四套自身微动）的无限动画只有带 [data-iloop="1"] + data-phase + .pwp-sico 才放行。
    if (selector.includes('[data-iloop="1"]') && /data-phase="(?:done|idle)"/.test(selector) && selector.includes('.pwp-sico')) continue
    // wait/fail 的 data-iloop 循环由下面的 allowed(data-phase wait/fail) 放行；full 追加层仍带 dot[data-run] 由上面放行（crisp 后另加 data-ilfull="1" 只给视口内前 3 条 run 行）。
    // 第 152 轮：在跑行的能量横扫（.row[data-phase="run"]::before）。
    // 为什么放行：它是「在跑」这一档唯一的整行级信号，先生明确要更夸张；
    // 成本上限明确 —— 同一时刻在跑的行最多 1 屏（面板高度封顶，实测最多 7~9 行），
    // 一条横扫 = 1 个合成层且只动 transform/opacity；lite/off 档已在 CSS 里点名停掉。
    if (selector.includes('data-phase="run"') && /-row(?:\[|::before)/.test(selector) && selector.includes('::before')) continue
    // 皮肤的行级走光：JS 侧 beamIds 已限制「最多 4 条在跑行」，不随行数增长
    if (selector.includes('bio-rowbeam')) continue
    // 面板边框走光：整个面板只有 1 条，且只在「有会话在跑」时才有意义
    if (selector.includes('bio-beam')) continue
    // 培养孔方格：固定 8 格、只在面板里出现一次，是「活着」的底噪
    if (selector.includes('bio-wellgrid')) continue
    // 雷达扫描：全屏只有 1 个（收起态/样张），且只转一根锥形渐变
    if (selector.includes('bio-radar')) continue
    // 扫描线：样张里的可选档（真机未接），全屏 1 条
    if (selector.includes('bio-scan')) continue
    // 收起态雷达：整个看板只有 1 个（窄条里），且只在有在跑时渲染
    if (selector.includes('pwp-radar') || selector.includes('dsh-pitwall-radar')) continue
    // 赛博在跑点的方形脉冲：状态信号（在跑），全屏最多几行，同走光一档
    if (selector.includes('bio-cyber-box')) continue
    // 心电线：面板里 1 条，描边流动（stroke-dashoffset 已在 KEYFRAME_ALLOW 说明）
    if (selector.includes('bio-ecg')) continue
    // 冷启动全屏加载态（第 160 轮，先生要的「更夸张更炫酷」）：
    // **整块面板只有一份**，不是每行一个 —— 它替代的是「一行都还没有」时的空面板，
    // 生命周期和 pxload 同档：拿不到第一份 /state 时才挂，数据一到整个子树卸载。
    // 节点数恒定（3 halo + 3 ring + 1 sat + 1 flare + 1 core + 1 scan + 3 dot + 1 bar），
    // 不随会话数增长，且全部只动 transform / opacity。
    if (selector.includes('pwp-boot')) continue
    // 皮肤的面板级装饰（.bio-*）全屏只有一份，与「每行一个」是两回事：放行。
    // 判据：属于皮肤装饰，且没有挂在行/圆点上——行级的一律不放行。
    if (/\.bio-[\\w-]/.test(selector) && !/pwp-row|dsh-pitwall-row|pwp-dot|dsh-pitwall-dot/.test(selector)) continue
    // 样张演示类（.d-dot/.d-run…）：只存在于皮肤文档页，真机不渲染这些节点
    if (/\.d-(dot|run|wait|fail|done)\b/.test(selector)) continue
    // 皮肤的面板级装饰（.bio-*）全屏只有一份，与「每行一个」是两回事：放行。
    // 判据：属于皮肤装饰，且没有挂在行/圆点上——行级的一律不放行。
    if (/\.bio-[\w-]/.test(selector) && !/pwp-row|dsh-pitwall-row|pwp-dot|dsh-pitwall-dot/.test(selector)) continue
    // R270 提醒层：整卡环已移除（用户要求只高亮目标行）；只放行这一条精确选择器——
    // 行内亮框由 JS 侧 alertPulseIds 按实际渲染行限 3 行常驻呼吸，其余提醒行只保留静态高亮。
    // 默认 lite 档也要播（否则达成/阻塞看不见），但只动 transform/opacity。
    if (/^\.pwp-row\[data-alert-pulse="1"\][^{]*\.pwp-rowalert$/.test(selector)) continue
    const allowed = /data-phase="wait"|data-phase="fail"/.test(selector)
    if (!allowed) {
      throw new Error('无限动画挂到了不该动的选择器上（每行都动会吃满合成器）: ' + selector.slice(0, 90))
    }
  }
})

check('R273/R300 图标常驻循环：已渲染行带 data-iloop（ICON_LOOP_LIMIT=999 渲染桶上限 + 视口门控），且有代码级桶计数', () => {
  if (!/const ICON_LOOP_LIMIT = 999/.test(CLIENT_SRC)) throw new Error('缺 ICON_LOOP_LIMIT = 999')
  for (const needle of ['iconLoopIds.add(item.row.id)', 'iconLoopSeen[ep] = n + 1', 'if (n >= ICON_LOOP_LIMIT) continue', 'iconLoop: iconLoopIds.has(item.row.id)']) {
    if (!CLIENT_SRC.includes(needle)) throw new Error('缺每类渲染行桶计数：' + needle)
  }
  if ((CLIENT_SRC.match(/'data-iloop': iconLoop === true \? '1' : undefined/g) || []).length !== 2) {
    throw new Error('Row / CompactRow 没有都写 data-iloop')
  }
  // 所有挂在 .sico 上的常驻循环都必须带 data-iloop="1"（crisp 后 run 的呼吸/旋转/拖尾也按视口门控）；否则屏幕外的行也会动。
  const cssNoComment = CSS_SRC.replace(/\/\*[\s\S]*?\*\//g, '')
  const blocks = [...cssNoComment.matchAll(/([^{}]+)\{([^{}]*animation:[^{}]*infinite[^{}]*)\}/g)]
  for (const b of blocks) {
    const selector = b[1].trim()
    if (!selector.includes('.pwp-sico')) continue
    if (selector.includes('data-iloop="1"')) continue
    // 唯一允许不带 data-iloop 的是 run 的主旋转（全部 run 行都要体现速度），由既有的 dot[data-run] 白名单放行。
    if (selector.includes('data-run="1"')) continue
    throw new Error('状态图标常驻循环缺少 data-iloop 限额：' + selector.slice(0, 100))
  }
  // v5：done 常驻只动四套光环（.sico-*-done-burst，fresh 行不叠），不再给 .sico 根挂呼吸。
  if (/\.pwp-row\[data-iloop="1"\]\[data-phase="done"\] \.pwp-dot \.pwp-sico\{[^}]*animation:/.test(CSS_SRC)) {
    throw new Error('done 常驻不再动 .sico 根（v5 只动光环）')
  }
  for (const needle of ['.pwp-row[data-iloop="1"][data-phase="wait"] .pwp-dot .pwp-sico-wait-l', '.pwp-row[data-iloop="1"][data-phase="fail"] .pwp-dot .pwp-sico-fail-body', '.pwp-row[data-iloop="1"][data-phase="done"] .pwp-dot:not([data-fresh="1"]) .pwp-sico-done-burst', '.pwp-row[data-iloop="1"][data-phase="idle"] .pwp-dot .pwp-sico-idle-drift']) {
    if (!CSS_SRC.includes(needle)) throw new Error('缺 data-iloop 绑定的状态循环：' + needle)
  }
  console.log('    （图标常驻循环：已渲染行（渲染桶上限 ICON_LOOP_LIMIT=999）+ 视口门控 data-iloop；run 呼吸/旋转/拖尾也带 data-iloop；full 追加层只给视口内前 3 条 run 行 data-ilfull）')
})

check('状态带只在 wait / fail 动（在跑静态）', () => {
  // 等我 / 失败都必然带无限动画（像素逐格填充 / 硬闪）；
  // 在跑绝不能带，否则同时 7 个会话一起动就是纯噪音。
  if (!/data-phase="wait"\]\s+\.pwp-sbar(::after)?\{[^}]*animation:/.test(CSS_SRC)) {
    throw new Error('等我的状态带没有动画')
  }
  if (!/data-phase="fail"\]\s+\.pwp-sbar(::after)?\{[^}]*animation:/.test(CSS_SRC)) {
    throw new Error('失败的状态带没有动画')
  }
  if (/data-phase="(run|idle|done)"\]\s+\.pwp-sbar(::after)?\{[^}]*animation:/.test(CSS_SRC)) {
    throw new Error('在跑/空闲/已达成 的状态带挂了动画——他们常常同时好几个，会叠加成噪音')
  }
})

// ── 主题适配身份（2026-11-20 先生要求：颜色适配当前主题）────────────
// 原先锁的是 A 版固定墨绿，但那样看板永远绿、跟 DSH 深灰主题脱节。
// 现在锁「不写死品牌色 / 从主题派生」——主题切深切浅，看板自动跟着走。
check('配色适配主题（不写死品牌色，从主题变量派生）', () => {
  // 不许再把 --dsw-alias-* 重定义成固定色（那是上一版脱节的根因）
  if (/--dsw-alias-brand-primary:\s*#/.test(CSS_SRC)) {
    throw new Error('品牌色被写死了——看板不会跟随 DSH 主题')
  }
  if (/--dsw-alias-card-fill:\s*#/.test(CSS_SRC)) {
    throw new Error('卡面底色被写死了——看板不会跟随 DSH 主题')
  }
  // 必须从主题 brand 派生描边/底色
  if (!/--pw-tint:color-mix\(in srgb,var\(--dsw-alias-brand-primary/.test(CSS_SRC)) {
    throw new Error('描边/底色没有从主题 brand 派生')
  }
  // A 版的结构指纹仍在：双层描边 + 8px 圆角 + 品牌光点
  if (!/box-shadow:inset 0 0 0 1px var\(--pw-tint-line\)/.test(CSS_SRC)) {
    throw new Error('培养皿双层描边丢了（A 版结构指纹）')
  }
  if (!/\.pwp-h::before\{content:'';display:inline-block;width:6px/.test(CSS_SRC)) {
    throw new Error('品牌光点丢了（A 版结构指纹）')
  }
  // 不许出现任何上一版的硬编码荧光绿
  if (/94,242,192|#5ef2c0|#080d0c/.test(CSS_SRC)) {
    throw new Error('还残留上一版写死的墨绿/荧光绿')
  }
})

// 同一个主题变量的 fallback 不该随手写好几个值——除下列「有意区分」的语义：
// border 类（边框 vs 分隔线）、state-*-primary（亮色圆点 vs 暗色文字）、state-*-secondary（底色 vs 描边）
const INTENTIONAL_MULTI = new Set([
  '--dsw-alias-border-l2',
  '--dsw-alias-border-l3',
  '--dsw-alias-state-warn-primary',
  '--dsw-alias-state-error-primary',
  '--dsw-alias-state-success-primary',
  '--dsw-alias-brand-primary',
  '--dsw-alias-state-error-secondary',
])

check('主题变量 fallback 没有随手写的多余差异', () => {
  const refs = client.match(/var\(--dsw-alias-[a-z0-9-]+(?:,[^)]+)?\)/g) || []
  const byVar = {}
  for (const v of refs) {
    const name = (v.match(/var\((--[a-z0-9-]+)/) || [])[1]
    if (!name) continue
    ;(byVar[name] = byVar[name] || new Set()).add(v)
  }
  const offenders = Object.entries(byVar)
    .filter(([name, set]) => set.size > 1 && !INTENTIONAL_MULTI.has(name))
    .map(([name, set]) => `${name}（${set.size} 种）`)
  if (offenders.length > 0) throw new Error('这些变量有多个 fallback: ' + offenders.join(', '))
})

// 皮肤专用规则必须抬特异性：client CSS 里凡是 [data-skin="xxx"] 打头的选择器，
// 必须用 :not(...) 再抬一级，否则和皮肤基础规则特异性打平、又被后注入的皮肤 CSS 盖掉。
// 第八轮踩过这个坑（赛博失败行整条静默失效），这里守住。
check('client 里的皮肤专用规则都抬过特异性（带 :not()）', () => {
  // 只看皮肤块之前的那段：皮肤块本身是后注入的，同特异性也能赢，不在本检查范围
  const skinAt = CSS_SRC.indexOf('SKIN:BEGIN')
  const basePart = skinAt > 0 ? CSS_SRC.slice(0, skinAt) : CSS_SRC
  const noComment = basePart.replace(/\/\*[\s\S]*?\*\//g, '')
  const blocks = [...noComment.matchAll(/([^{}]+)\{/g)]
  const bad = []
  for (const b of blocks) {
    const sel = b[1].trim()
    if (!sel.startsWith('[data-skin="')) continue
    // 只看"皮肤专用覆盖"：以 [data-skin="x"] 开头、且不是 :not 形态
    if (sel.indexOf('[data-skin="') !== 0) continue
    if (sel.indexOf(':not(') >= 0) continue
    bad.push(sel.slice(0, 60))
  }
  if (bad.length > 0) throw new Error('这些皮肤规则没抬特异性（缺 :not()）: ' + bad.join(' | '))
})
// 阈值这类参数，行为测试容易在边界上不可分辨——这里在源码层再钉一道。
check('分批展开步长固定为 10', () => {
  if (!/const MORE_BATCH = 10\b/.test(CSS_SRC + CLIENT_SRC)) throw new Error('MORE_BATCH 不是 10（改它要同步 smoke 与文档 §七十八）')
})

check('待办分级阈值固定为 3（1-2 轻 / 3+ 明显）', () => {
  if (!/needCount >= 3 \? '2' : needCount > 0 \? '1'/.test(CLIENT_SRC)) throw new Error('待办分级阈值变了（见 §五十四 / 文档「收起态待办分级」）')
})

// 列表行数与宽度这些常量，改一位就整屏变样；在源码层钉住。
// 无限动画必须有上限：一条未读行带 7 个动画，不限额时会随未读数线性叠加。
// 这条锁住「上限存在」这件事本身——之前鲸鱼循环就是漏了它。
// 实测：full 8 个动画 → lite 4 个 → off 0 个。这条锁住「三档真的分级」，
// 防止以后有人加动画时绕过 fx 判断，把 lite/off 变成摆设。
check('动效档位必须真的能关（lite 有规则 / off 全关）', () => {
  if (!/\[data-fx="lite"\]/.test(CLIENT_SRC)) throw new Error('找不到 [data-fx="lite"] 的关闭规则')
  if (!/\[data-fx="off"\]/.test(CLIENT_SRC)) throw new Error('找不到 [data-fx="off"] 的关闭规则')
  const offBlock = /\[data-fx="off"\]\s*\*?[^{]*\{([^}]*animation:\s*none[^}]*)\}/.exec(CLIENT_SRC)
  if (!offBlock) throw new Error('off 档没有 animation:none 兜底')
})

check('无限动画必须限额（beam 4 / avatar 3 / unread 3 / loop 3 / alert 3 / whale 3）', () => {
  const want = [
    [/beamCount < 4/, '在跑走光上限 4'],
    [/avatarCount < 3/, '等我头像上限 3'],
    [/unreadCount < 3/, '未读呼吸上限 3'],
    [/loopCount < 3/, '鲸鱼循环上限 3'],
    [/if \(alertPulseIds\.size < 3\) alertPulseIds\.add\(item\.row\.id\)/, '行内提醒呼吸上限 3（按实际渲染行取前 3）'],
    [/if \(whaleStateIds\.size < 3\) whaleStateIds\.add\(item\.row\.id\)/, 'wait/fail 状态鲸鱼上限 3（按实际渲染行取前 3）'],
  ]
  const bad = want.filter(([re]) => !re.test(CLIENT_SRC)).map(([, msg]) => msg)
  if (bad.length > 0) throw new Error('缺上限或值被改：' + bad.join('、'))
})

check('列表行数常量未被动过（14 / 3 / 8 / 264）', () => {
  const want = [
    [/const MAX_ROWS = 14\b/, 'MAX_ROWS 应为 14（缩略后能多装，别让 body 空着）'],
    [/const COMPACT_ROWS = 3\b/, 'COMPACT_ROWS 应为 3（下限；今天有几条活动就显示几条）'],
    [/const PIN_MAX = 8\b/, 'PIN_MAX 应为 8（最多置顶数）'],
    [/const COMPACT_W = 264\b/, 'COMPACT_W 应为 264（窄档宽度）'],
  ]
  const bad = want.filter(([re]) => !re.test(CLIENT_SRC)).map(([, msg]) => msg)
  if (bad.length > 0) throw new Error(bad.join('；'))
})

// 这条过滤决定了「什么样的会话会有 token/分支/计划等状态数据」。
// 调松会让空会话占位，调紧会让有量的会话丢状态——两头都出过问题。
// 2026-11-30：加了 entry.events（宿主 eventsOf 从日志抽的最近事件）。
// 不加这一条的话，一条「只有事件、没有 token/plan/ctx/todos」的会话会被整条丢掉，
// 右键菜单里的「复制最近事件」就永远不出现 —— 这个坑我这轮踩了两次。
// 2026-12-02（第 139 轮）：加了 entry.title。
// 不加的话，一个 0 token / 没计划 / 没待办的会话进不了 stateMap，
// titleOf 拿不到宿主报的标题，只能显示「新会话」—— 而这类会话恰恰是最多的
// （真机实测 393 个里 10 个没有标题，其余 383 个全靠这一条才拿到名字）。
// 安全性已核：phaseOf 读的是 state.failed，只有 title 的 entry 不会让
// 任何会话被误判成 fail / done，只是让它「有名字」。
check('stateMap 只收有活动的会话（total>0 / failed / plan / ctx / todos / events / title / tl）', () => {
  const re = /if \(total > 0 \|\| entry\.failed \|\| entry\.plan \|\| entry\.ctx !== null \|\| entry\.todos !== null \|\| entry\.events !== null \|\| entry\.title !== '' \|\| entry\.tl !== null\) map\.set\(id, entry\)/
  if (!re.test(CLIENT_SRC)) throw new Error('readStatePayload 的取舍条件变了（见文档 §一百一十六）')
})

console.log(failed === 0 ? '\n元数据一致性全部通过。' : `\n有 ${failed} 项不一致。`)
process.exitCode = failed === 0 ? 0 : 1
