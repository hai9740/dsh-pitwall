/* ⚠ 改这个文件前先看 docs/SKIN-BIOTECH.md 开头的「硬规则」，三条最容易返工的：
   1) 基础规则是 [data-skin]:not([data-skin="none"])（特异性 2），
      所以皮肤覆盖必须写 [data-skin="cyber"]:not([data-skin="biotech"])，否则静默失效；
   2) 改完跑 node tools/test-all.mjs（它会用计算值对比两套皮肤，抓「写了没生效」）；
   3) 动效分档：状态信号 lite 保留，装饰性一次性动效只在 full 演。 */
// 会话看板 · 生物仪表皮肤 v3（BIO-INSTRUMENT）
//
// 这一版不是凭感觉画，元素和动画都有出处（2026-11-21 从 GitHub 值得一手实现后改写）：
//   A. magicui/border-beam.tsx        —— 1px 边框上跑一段光：mask-composite 抠出边框 + offset-path 沿圆角矩形巡游
//   B. magicui/shine-border.tsx       —— 径向渐变 300% 走位 + mask-composite:exclude 只露边框
//   C. magicui/noise-texture.tsx      —— feTurbulence fractalNoise + saturate(0) + feFunc 斜率，做磨砂颗粒
//   D. magicui/animated-grid-pattern  —— 稀疏方格随机点亮（只有 opacity，几十个 rect 也轻）
//   E. react-bits/Backgrounds/Radar   —— 环形+刻度+扫描尾迹+回波点：尾迹 exp 衰减，回波只在扫过之后亮
//   F. magicui/animated-circular-progress-bar —— strokeDasharray 计数的进度环
//
// 设计口径（先生定的）：深色、稍偏绿、半透明、克制；不要竖线；元素/动画/特效要有小创意。
//   node tools/skin-biotech.mjs
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const P = path.join(here, '..')
const OUT = process.env.SKIN_OUT || path.join(P, '..', '_shots', 'skin-biotech.html')
const PREFIX = 'dsh-pitwall'

// 直接抽插件真身的 CSS：布局/尺寸/间距全部沿用，皮肤只做覆盖。
const src = fs.readFileSync(path.join(P, 'client.js'), 'utf8')
const cssStart = src.indexOf('const CSS = `')
if (cssStart < 0) throw new Error('没找到 const CSS = `')
const cssBody = cssStart + 'const CSS = `'.length
const cssEnd = src.indexOf('\n`', cssBody)
let BASE_CSS = src.slice(cssBody, cssEnd)
const num = (n) => { const m = new RegExp(`const ${n} = (\\d+)`).exec(src); return m ? m[1] : '0' }
for (const k of ['RAIL_W', 'CARD_MAX_W', 'CARD_MIN_W', 'COMPACT_W', 'EDGE']) BASE_CSS = BASE_CSS.split('${' + k + '}').join(num(k))
BASE_CSS = BASE_CSS.split('${PREFIX}').join(PREFIX).replace(/\$\{[^}]*\}/g, '')

// ───────────────────────────── 令牌 ─────────────────────────────
const TOKENS = `
  /* 面：半透明近黑偏绿；只用 1px 发丝边 + 顶部内高光立起来，不靠大阴影 */
  --bio-void:#070B09;
  --bio-surface:rgba(19,27,23,.74);
  --bio-surface-2:rgba(13,19,16,.70);
  --bio-well:rgba(8,12,10,.55);
  --bio-row:rgba(150,210,185,.038);
  --bio-row-hover:rgba(150,210,185,.072);
  /* 线：低对比，全靠 1px 说话 */
  --bio-hair:rgba(160,198,182,.10);
  --bio-hair-2:rgba(160,198,182,.18);
  /* 字 */
  --bio-ink:#E7EFEB;  --bio-ink-2:#9AA9A4;  --bio-ink-3:#67746F;
  /* 唯一强调：低饱和薄荷（偏青绿，不是荧光绿） */
  --bio-mint:#7FD9B4;
  --bio-mint-2:#A6E8CA;
  --bio-mint-soft:rgba(127,217,180,.12);
  --bio-mint-line:rgba(127,217,180,.26);
  /* 状态：降饱和，只做区分 */
  --bio-amber:#C9A87C;
  --bio-rose:#C98A8F;
  --bio-cyan:#8FB9C9;
  --bio-amber-ring:rgba(201,168,124,.30);
  --bio-rose-ring:rgba(201,138,143,.30);
  --bio-cyan-ring:rgba(143,185,201,.30);
  /* 尺寸/曲线 */
  --bio-r-lg:14px; --bio-r-md:10px; --bio-r-sm:7px;
  --bio-ease:cubic-bezier(.22,.8,.2,1);
  --bio-ease-out:cubic-bezier(.16,1,.3,1);
  /* 庆祝色（RGB 三元组，配 rgba() 用）：生物仪表用金，赛博换成电蓝 */
  --bio-celebrate:255,211,122;
`

// ───────────────────────────── 皮肤 ─────────────────────────────
const SKIN = `
[data-skin]:not([data-skin="none"]){${TOKENS}}

/* ══════════ 〇·三 第三套：深绿（JADE） ══════════
   先生最早那句「深色稍微偏绿一点，再透明一点」的直接落地：
   面比生物仪表更绿、更薄，光更收敛，不加额外装饰。 */
[data-skin="jade"]{
  --bio-surface:rgba(14,32,25,.66);
  --bio-surface-2:rgba(9,23,18,.62);
  --bio-well:rgba(6,16,12,.52);
  --bio-row:rgba(138,226,186,.048);
  --bio-row-hover:rgba(138,226,186,.085);
  --bio-mint:#7FE3B4;
  --bio-ink-2:rgba(214,242,229,.62);
  --bio-celebrate:141,240,196;
}
/* 深绿的独有识别：完成行换「翡翠底 + 细金边」（其余两套没有）。
   静态 box-shadow —— meta 测试禁止关键帧动阴影，这里不涉及动画。 */
[data-skin="jade"] .dsh-pitwall-row[data-phase="done"]{
  background:linear-gradient(180deg,rgba(26,70,50,.55) 0%,rgba(14,40,29,.42) 100%);
  box-shadow:inset 0 0 0 1px rgba(255,211,122,.42);
}
[data-skin="jade"] .dsh-pitwall-row[data-phase="done"] .dsh-pitwall-ttl{
  color:#D8F5E6;
}[data-skin="jade"] .dsh-pitwall-card{
  box-shadow:inset 0 0 0 1px rgba(127,227,180,.10),0 8px 26px rgba(0,0,0,.46);
}
/* ══════════ 〇 第二套皮肤：赛博仪表（CYBER） ══════════
   同一套结构、同一套动画，只换令牌 + 两处性格：
     · 冷蓝（青 / 电蓝）代替薄荷绿，状态色往蓝紫偏
     · 更小的圆角（4px 而不是 14px）、更硬的边、加一层 3px 扫描线
   因为所有规则都写在 [data-skin]:not([data-skin="none"]) 下，切皮肤等于换一组变量，不重写结构。 */
[data-skin="cyber"]:not([data-skin="biotech"]){
  --bio-void:#05070C;
  --bio-ink:#E4ECF6; --bio-ink-2:#94A6BC; --bio-ink-3:#5E6E85;
  --bio-mint:#6FD3F2; --bio-mint-2:#A7E8FF;
  --bio-amber:#C9B36C; --bio-rose:#D98A9C; --bio-cyan:#8FC9E8;
  --bio-mint-ring:rgba(111,211,242,.34);
  --bio-amber-ring:rgba(201,179,108,.32);
  --bio-rose-ring:rgba(217,138,156,.32);
  --bio-cyan-ring:rgba(143,201,232,.32);
  --bio-hair:rgba(150,190,225,.10);
  --bio-hair-2:rgba(150,190,225,.18);
  --bio-r-lg:4px; --bio-r-md:3px; --bio-r-sm:2px;
  --bio-celebrate:111,211,242;
  --bio-celebrate:111,211,242;
}
/* 扫描线：一层 3px 的重复渐变，静态不耗帧；只在赛博下出现 */
[data-skin="cyber"] .${PREFIX}-card::before{
  content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;z-index:1;
  background:repeating-linear-gradient(0deg,
    rgba(120,190,255,.045) 0 1px, transparent 1px 3px);
}
/* HUD 角在赛博里改直角、加长一点，像瞄准框 */
/* 赛博的「硬」：卡片与行都收成小圆角，边框冷一档，像机柜面板 */
[data-skin="cyber"] .${PREFIX}-card{border-radius:6px}
[data-skin="cyber"] .${PREFIX}-row{border-radius:4px}
[data-skin="cyber"] .${PREFIX}-seg button,[data-skin="cyber"] .${PREFIX}-filters button{border-radius:3px}
[data-skin="cyber"] .${PREFIX}-card{
  box-shadow:inset 0 0 0 1px rgba(111,211,242,.10), 0 18px 40px rgba(0,0,0,.55);
}
[data-skin="cyber"] .bio-corner{width:12px;height:12px;opacity:.7}
[data-skin="cyber"] .bio-corner::before{width:12px}
[data-skin="cyber"] .bio-corner::after{height:12px}

/* ══════════ ① 面板：玻璃 + HUD 角标 + 1px 走光 ══════════
   A/出处：magicui border-beam —— 外层 1px 透明边框，用两层 mask 求交只留边框；
   内层一个方块沿 offset-path: rect(... round 14px) 巡游，就是「边框上一段光在走」。
   这里改成只在「有会话在跑」时走，省电也省眼。 */
[data-skin]:not([data-skin="none"]) .${PREFIX}-card,
[data-skin]:not([data-skin="none"]) .${PREFIX}-rail{
  position:relative;
  background:
    linear-gradient(180deg, rgba(46,62,54,.60) 0%, rgba(28,39,34,.58) 42%, rgba(18,26,22,.66) 100%);
  border:1px solid var(--bio-hair-2);
  border-radius:var(--bio-r-lg);
  box-shadow:
    inset 0 1px 0 rgba(255,255,255,.10),
    inset 0 0 0 1px rgba(255,255,255,.02),
    0 26px 70px -34px rgba(0,0,0,.85);
  color:var(--bio-ink);
  font-variant-numeric:tabular-nums;
}
[data-skin]:not([data-skin="none"]) .${PREFIX}-card{overflow:hidden}

/* ── 走光：这一版把它从「面板」挪到「在跑的那一行」 ──────────────────────
   面板上跑光只是装饰；挂在「在跑」的行上，它就是状态本身：
   这一行还在动 → 框上有一段光在走；停下来光就没了，不用读字也知道谁活着。
   技术同 A（magicui/border-beam）：双层 mask 求交只留 1px 边框，
   内层 44px 的光沿 offset-path: rect(... round 10px) 巡游。
   成本控制：最多同时 4 行带光（buildRows 已把在跑的排前面），每行 1 个元素。 */
.bio-rowbeam{
  position:absolute;inset:0;border-radius:inherit;pointer-events:none;
  border:1px solid transparent;
  -webkit-mask:linear-gradient(#000,#000) padding-box, linear-gradient(#000,#000) border-box;
  -webkit-mask-composite:xor; mask-composite:exclude;
  opacity:0;transition:opacity .4s var(--bio-ease);
  z-index:2;
}
[data-phase="run"] > .bio-rowbeam{opacity:1}
.bio-rowbeam i{
  position:absolute;width:60px;height:1px;
  background:linear-gradient(90deg, transparent, color-mix(in srgb, var(--pw-state, var(--bio-mint)) 65%, white), color-mix(in srgb, var(--pw-state, var(--bio-mint)) 65%, white), transparent);
  offset-path:rect(0 auto auto 0 round 10px);
  offset-distance:0%;
  animation:bio-rowtravel 4.4s linear infinite;
  animation-delay:var(--d, 0s);
}
/* 面板那条光降级为「容器还活着」的辅信号：只有全程没有在跑的行时才走 */
[data-skin]:not([data-skin="none"]) .${PREFIX}-card .bio-beam{
  position:absolute;inset:0;border-radius:inherit;pointer-events:none;
  border:1px solid transparent;
  -webkit-mask:linear-gradient(#000,#000) padding-box, linear-gradient(#000,#000) border-box;
  -webkit-mask-composite:xor; mask-composite:exclude;
  opacity:0;transition:opacity .5s var(--bio-ease);
}
[data-skin]:not([data-skin="none"]) .${PREFIX}-card[data-busy="1"][data-quiet="1"] .bio-beam{opacity:1}
[data-skin]:not([data-skin="none"]) .bio-beam i{
  position:absolute;width:64px;height:1px;
  background:linear-gradient(90deg, transparent, var(--bio-mint), transparent);
  offset-path:rect(0 auto auto 0 round 14px);
  offset-distance:0%;
  animation:bio-travel 8s linear infinite;
}

/* HUD 四角：instrument 味的那一小笔 */
.bio-corner{position:absolute;width:9px;height:9px;pointer-events:none;opacity:.55;color:var(--bio-mint)}
.bio-corner::before,.bio-corner::after{content:"";position:absolute;background:currentColor}
.bio-corner::before{width:9px;height:1px}
.bio-corner::after{width:1px;height:9px}
.bio-corner[data-at="tl"]{left:5px;top:5px}
.bio-corner[data-at="tr"]{right:5px;top:5px}.bio-corner[data-at="tr"]::before{right:0}.bio-corner[data-at="tr"]::after{right:0}
.bio-corner[data-at="bl"]{left:5px;bottom:5px}.bio-corner[data-at="bl"]::before{bottom:0}.bio-corner[data-at="bl"]::after{bottom:0}
.bio-corner[data-at="br"]{right:5px;bottom:5px}.bio-corner[data-at="br"]::before{right:0;bottom:0}.bio-corner[data-at="br"]::after{right:0;bottom:0}

/* ══════════ ② 磨砂颗粒 ══════════
   C/出处：magicui noise-texture —— feTurbulence(fractalNoise) → saturate(0) → feFunc 线性斜率。
   把它压成 data-URI 的内联 SVG、平铺 140px，整块面板盖 3.5% 不透明度：质感全靠它，不是靠渐变。 */
[data-skin]:not([data-skin="none"]) .${PREFIX}-card::after,
[data-skin]:not([data-skin="none"]) .${PREFIX}-rail::after{
  content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;
  opacity:.035;
  background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='140' height='140'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/></filter><rect width='140' height='140' filter='url(%23n)'/></svg>");
  background-repeat:repeat;background-size:140px 140px;
}

/* ══════════ ③ 表头 ══════════ */
[data-skin]:not([data-skin="none"]) .${PREFIX}-head{
  padding:11px 10px 10px 11px;
  border-bottom:1px solid var(--bio-hair);
  background:linear-gradient(180deg, rgba(255,255,255,.03), transparent);
}
[data-skin]:not([data-skin="none"]) .${PREFIX}-h{font-size:12.5px;font-weight:600;letter-spacing:.01em;color:var(--bio-ink)}
[data-skin]:not([data-skin="none"]) .${PREFIX}-h::before{display:none}
[data-skin]:not([data-skin="none"]) .${PREFIX}-grip span{background:var(--bio-ink-3);opacity:1}
[data-skin]:not([data-skin="none"]) .${PREFIX}-grip{opacity:.66}
.bio-brand{display:inline-flex;align-items:center;flex:none;margin-right:7px;color:var(--bio-mint);opacity:.9}
.bio-brand svg{display:block}

/* 分段：ghost */
[data-skin]:not([data-skin="none"]) .${PREFIX}-seg{background:rgba(255,255,255,.028);border:1px solid var(--bio-hair);border-radius:8px;padding:2px;gap:1px}
[data-skin]:not([data-skin="none"]) .${PREFIX}-seg button{color:var(--bio-ink-2);border-radius:6px;padding:3px 7px}
[data-skin]:not([data-skin="none"]) .${PREFIX}-seg button[data-on]{
  background:var(--bio-mint-soft);border:1px solid var(--bio-mint-line);color:var(--bio-mint-2);
  font-weight:600;padding:2px 6px;border-radius:6px;
}
[data-skin]:not([data-skin="none"]) .${PREFIX}-x,[data-skin]:not([data-skin="none"]) .${PREFIX}-w{color:var(--bio-ink-3);border-radius:7px}
[data-skin]:not([data-skin="none"]) .${PREFIX}-x:hover,[data-skin]:not([data-skin="none"]) .${PREFIX}-w:hover{background:rgba(255,255,255,.055);color:var(--bio-ink)}

/* ══════════ ④ 搜索：取样针 + 聚焦扫底 ══════════ */
[data-skin]:not([data-skin="none"]) .${PREFIX}-search{position:relative}
[data-skin]:not([data-skin="none"]) .${PREFIX}-search input{
  background:rgba(255,255,255,.03);border:1px solid var(--bio-hair);border-radius:var(--bio-r-sm);
  color:var(--bio-ink);font-size:11.5px;padding-left:23px;
  background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='13' height='13' viewBox='0 0 24 24' fill='none' stroke='%237FD9B4' stroke-width='1.5' stroke-linecap='round'><path d='M7 3.4v5a5 5 0 0 0 10 0v-5'/><path d='M12 13.4v7.2'/><circle cx='12' cy='10.4' r='.9'/></svg>");
  background-repeat:no-repeat;background-position:7px 50%;
}
[data-skin]:not([data-skin="none"]) .${PREFIX}-search input::placeholder{color:var(--bio-ink-3)}
[data-skin]:not([data-skin="none"]) .${PREFIX}-search input:focus{outline:none;border-color:var(--bio-mint-line);background-color:rgba(255,255,255,.05)}
[data-skin]:not([data-skin="none"]) .${PREFIX}-search::after{
  content:"";position:absolute;left:7px;right:7px;bottom:0;height:1px;opacity:0;
  background:linear-gradient(90deg,transparent,var(--bio-mint),transparent);
  transform:scaleX(0);transform-origin:left center;
}
[data-skin]:not([data-skin="none"]) .${PREFIX}-search:focus-within::after{animation:bio-focus .46s var(--bio-ease-out) 1;opacity:1}

/* ══════════ ⑤ 筛选 ══════════ */
[data-skin]:not([data-skin="none"]) .${PREFIX}-filters button{
  background:transparent;border:1px solid var(--bio-hair);color:var(--bio-ink-2);
  border-radius:999px;padding:3px 9px;font-size:10.5px;
}
[data-skin]:not([data-skin="none"]) .${PREFIX}-filters button:hover{border-color:var(--bio-hair-2);color:var(--bio-ink)}
[data-skin]:not([data-skin="none"]) .${PREFIX}-filters button[data-on]{background:var(--bio-mint-soft);border-color:var(--bio-mint-line);color:var(--bio-mint-2)}
[data-skin]:not([data-skin="none"]) .${PREFIX}-filters button[data-fail]{border-color:var(--bio-rose-ring);color:var(--bio-rose)}

/* ══════════ ⑥ 列表底：稀疏「培养孔」方格 ══════════
   D/出处：magicui animated-grid-pattern —— 一格格随机亮起再熄灭，只有 opacity。
   这里只给 8 格（弱机），36px 一格，压在列表底下 4% 不透明度，不抢字。 */
[data-skin]:not([data-skin="none"]) .${PREFIX}-body{position:relative;padding:6px 6px 7px;background:var(--bio-well)}
[data-skin]:not([data-skin="none"]) .bio-wellgrid{
  position:absolute;inset:0;pointer-events:none;overflow:hidden;opacity:.75;
  background-image:
    linear-gradient(90deg, rgba(160,198,182,.05) 1px, transparent 1px),
    linear-gradient(180deg, rgba(160,198,182,.05) 1px, transparent 1px);
  background-size:38px 38px;
  -webkit-mask-image:radial-gradient(120% 90% at 50% 0%, #000 20%, transparent 78%);
  mask-image:radial-gradient(120% 90% at 50% 0%, #000 20%, transparent 78%);
}
[data-skin]:not([data-skin="none"]) .bio-wellgrid i{
  position:absolute;width:19px;height:19px;border-radius:2px;background:rgba(127,217,180,.22);
  opacity:0;animation:bio-cell 9s var(--bio-ease) infinite;
}
[data-skin]:not([data-skin="none"]) .${PREFIX}-row{
  --pw-state:var(--bio-ink-3);
  position:relative;z-index:1;overflow:hidden;
  background:var(--bio-row);border:1px solid transparent;border-radius:var(--bio-r-md);
  margin-bottom:4px;padding:8px 9px 9px 11px;
}
[data-skin]:not([data-skin="none"]) .${PREFIX}-row:hover{background:var(--bio-row-hover);border-color:var(--bio-hair)}
/* 悬停一道斜光扫过一次（不循环） */
[data-skin]:not([data-skin="none"]) .${PREFIX}-row::after{
  content:"";position:absolute;inset:0;pointer-events:none;opacity:0;
  background:linear-gradient(104deg, transparent 36%, rgba(255,255,255,.09) 48%, transparent 60%);
  transform:translateX(-62%);
}
[data-skin]:not([data-skin="none"]) .${PREFIX}-row:hover::after{animation:bio-sweep .66s var(--bio-ease) 1}
[data-skin]:not([data-skin="none"]) .${PREFIX}-row[data-cur="1"]{
  background:linear-gradient(90deg, var(--bio-mint-soft), rgba(255,255,255,.026) 64%);
  border-color:var(--bio-mint-line);
}
[data-skin]:not([data-skin="none"]) .${PREFIX}-row[data-phase="run"]{--pw-state:var(--bio-mint)}
[data-skin]:not([data-skin="none"]) .${PREFIX}-row[data-phase="wait"]{--pw-state:var(--bio-amber)}
[data-skin]:not([data-skin="none"]) .${PREFIX}-row[data-phase="fail"]{--pw-state:var(--bio-rose)}
[data-skin]:not([data-skin="none"]) .${PREFIX}-row[data-phase="done"]{--pw-state:var(--bio-cyan)}
/* 搜索命中：只染文字，不加 padding/边框，行高不变 */
/* 搜索命中 ID/分支时副标题补的 ID 片段：等宽、偏暗，不抢标题 */
[data-skin]:not([data-skin="none"]) .${PREFIX}-sub [data-tone="idhit"]{
  font-family:ui-monospace,Consolas,monospace;opacity:.72;
}[data-skin]:not([data-skin="none"]) .${PREFIX}-hit{
  background:rgba(127,217,180,.16);color:#CFF6E4;border-radius:2px;
}[data-skin]:not([data-skin="none"]) .${PREFIX}-ttl{font-size:12.5px;font-weight:500;color:var(--bio-ink)}
[data-skin]:not([data-skin="none"]) .${PREFIX}-sub{font-size:10.5px;color:var(--bio-ink-2)}
[data-skin]:not([data-skin="none"]) .${PREFIX}-sub b[data-tone="bad"]{color:var(--bio-rose);font-weight:500}
[data-skin]:not([data-skin="none"]) .${PREFIX}-sub b[data-tone="warn"]{color:var(--bio-amber);font-weight:500}
[data-skin]:not([data-skin="none"]) .${PREFIX}-tok{color:var(--bio-ink-3);font-size:10px}
[data-skin]:not([data-skin="none"]) .${PREFIX}-row:hover .${PREFIX}-tok{color:var(--bio-ink-2)}
[data-skin]:not([data-skin="none"]) .${PREFIX}-ctx{
  border-radius:999px;padding:0 5px;font-size:9.5px;
  background:rgba(201,168,124,.10);border:1px solid var(--bio-amber-ring);color:var(--bio-amber);
}
[data-skin]:not([data-skin="none"]) .${PREFIX}-ctx[data-level="danger"]{background:rgba(201,138,143,.10);border-color:var(--bio-rose-ring);color:var(--bio-rose)}

/* ══════════ ⑦ 状态点（不要竖线，状态全在这一点上） ══════════ */
[data-skin]:not([data-skin="none"]) .${PREFIX}-sbar{display:none !important}
[data-skin]:not([data-skin="none"]) .${PREFIX}-dot{
  position:relative;flex:none;width:9px;height:9px;border-radius:50%;
  background:var(--pw-state);
  box-shadow:0 0 0 1px rgba(255,255,255,.12), inset 0 1px 0 rgba(255,255,255,.3);
  -webkit-mask:none;mask:none;animation:none;
}
[data-skin]:not([data-skin="none"]) .${PREFIX}-dot::before{
  content:"";position:absolute;inset:-4px;border-radius:50%;border:1px solid transparent;pointer-events:none;
}
/* 在跑：外圈一道 3.4s/圈 的弧 + 一颗卫星点绕它转 */
[data-skin]:not([data-skin="none"]) .${PREFIX}-row[data-phase="run"] .${PREFIX}-dot[data-run="1"]{
  background:radial-gradient(circle at 50% 46%, rgba(9,14,12,.92) 0 26%, rgba(9,14,12,.42) 40%, transparent 54%), var(--bio-mint);
}
[data-skin]:not([data-skin="none"]) .${PREFIX}-row[data-phase="run"] .${PREFIX}-dot[data-run="1"]::before{
  inset:-4px;
  background:conic-gradient(from 0deg, rgba(127,217,180,0) 0 200deg, rgba(127,217,180,.5) 280deg, var(--bio-mint-2) 330deg, rgba(127,217,180,0) 358deg);
  -webkit-mask:radial-gradient(farthest-side, transparent 60%, #000 66%);
  mask:radial-gradient(farthest-side, transparent 60%, #000 66%);
  animation:bio-load 3.4s linear infinite;
}
[data-skin]:not([data-skin="none"]) .${PREFIX}-row[data-phase="wait"] .${PREFIX}-dot{border-radius:50% 50% 46% 54%/48% 44% 56% 52%}
[data-skin]:not([data-skin="none"]) .${PREFIX}-row[data-phase="wait"] .${PREFIX}-dot[data-ping="1"]::before{
  border-color:var(--bio-amber-ring);animation:bio-ripple 2.8s ease-out infinite;
}
[data-skin]:not([data-skin="none"]) .${PREFIX}-row[data-phase="fail"] .${PREFIX}-dot[data-fail="1"]{
  background:transparent;box-shadow:inset 0 0 0 1.25px var(--bio-rose);
  clip-path:polygon(48% 0,100% 14%,86% 52%,100% 94%,50% 100%,10% 86%,16% 46%,0 12%);
  animation:bio-blink-soft 3.4s ease-in-out infinite;
}
[data-skin]:not([data-skin="none"]) .${PREFIX}-row[data-phase="done"] .${PREFIX}-dot[data-done="1"]{
  width:8px;height:8px;border-radius:2px;transform:rotate(45deg);
  background:var(--bio-cyan);box-shadow:0 0 0 1px var(--bio-cyan-ring);
}
[data-skin]:not([data-skin="none"]) .${PREFIX}-row[data-phase="done"] .${PREFIX}-dot::before{background:none;-webkit-mask:none;mask:none;border-color:var(--bio-cyan-ring)}
[data-skin]:not([data-skin="none"]) .${PREFIX}-row[data-phase="done"] .${PREFIX}-dot[data-fresh="1"]::before{animation:bio-halo 1s var(--bio-ease-out) 1}
/* ══════════ ⑧ 底栏 + 数字翻牌 ══════════ */
[data-skin]:not([data-skin="none"]) .${PREFIX}-foot{
  border-top:1px solid var(--bio-hair);padding-top:7px;font-size:10.5px;color:var(--bio-ink-3);
  background:linear-gradient(180deg, transparent, rgba(0,0,0,.10));
}
[data-skin]:not([data-skin="none"]) .${PREFIX}-foot b{color:var(--bio-ink-2);font-weight:500}
[data-skin]:not([data-skin="none"]) .${PREFIX}-more{color:var(--bio-ink-2);border-radius:6px;padding:1px 5px;border:1px solid transparent}
[data-skin]:not([data-skin="none"]) .${PREFIX}-more:hover{color:var(--bio-mint-2);background:var(--bio-mint-soft);border-color:var(--bio-mint-line)}

/* 翻牌数字：一位一个窗口，换数时向上滚一格（只动 transform） */
.bio-flap{display:inline-flex;gap:1px;vertical-align:-2px}
.bio-flap span{
  position:relative;display:inline-block;overflow:hidden;
  width:8px;height:13px;line-height:13px;text-align:center;
  font-variant-numeric:tabular-nums;
}
.bio-flap span i{position:absolute;left:0;right:0;display:block;font-style:normal;transition:transform .38s var(--bio-ease-out)}

/* ══════════ ⑨ 收起态：雷达 ══════════
   E/出处：react-bits Radar —— 环形 + 刻度（每 1°、5°/15° 加长）+ 扫描尾迹（指数衰减）+ 回波点。
   这里的取舍：环/刻度用一张静态 SVG（0 成本），只有「扫描线」在转（conic-gradient），
   回波点用 animation-delay 跟扫描同步——扫过才亮，不是无脑闪。 */
.bio-radar{position:relative;width:64px;height:64px;flex:none;display:grid;place-items:center;color:var(--bio-ink-3)}
.bio-radar .bio-radar-grid{position:absolute;inset:0;width:100%;height:100%;opacity:.92;color:rgba(127,217,180,.55)}
.bio-radar .bio-radar-sweep{
  position:absolute;inset:3px;border-radius:50%;pointer-events:none;
  background:conic-gradient(from 0deg, rgba(127,217,180,0) 0 300deg, rgba(127,217,180,.05) 334deg, rgba(127,217,180,.16) 352deg, rgba(166,232,202,.85) 358.6deg, rgba(127,217,180,0) 360deg);
  -webkit-mask:radial-gradient(circle, #000 62%, transparent 100%);
  mask:radial-gradient(circle, #000 62%, transparent 100%);
  animation:bio-load 6s linear infinite;
  opacity:0;
}
.bio-radar[data-busy="1"] .bio-radar-sweep{opacity:1}
.bio-radar .bio-blip{
  position:absolute;left:50%;top:50%;width:4px;height:4px;margin:-2px 0 0 -2px;
  border-radius:50%;background:var(--bio-mint);box-shadow:0 0 6px 1px rgba(127,217,180,.75);opacity:0;
  transform:rotate(var(--a)) translateY(calc(-1 * var(--r)));
  animation:bio-blip 6s linear infinite;
  animation-delay:var(--d);
}
.bio-radar .bio-core{
  position:relative;z-index:2;font-size:15px;font-weight:600;line-height:1;
  color:var(--bio-mint);letter-spacing:-.02em;
}
.bio-radar[data-tone="wait"] .bio-core{color:var(--bio-amber)}
.bio-radar[data-tone="fail"] .bio-core{color:var(--bio-rose)}
.bio-radar[data-tone="idle"] .bio-core{color:var(--bio-ink-3)}
.bio-radar .bio-core small{display:block;font-size:8px;font-weight:500;color:var(--bio-ink-3);letter-spacing:.06em;margin-top:1px}

/* ══════════ ⑩ 动效 ══════════ */
@keyframes bio-travel{from{offset-distance:0%}to{offset-distance:100%}}
@keyframes bio-rowtravel{from{offset-distance:0%}to{offset-distance:100%}}
@keyframes bio-load{from{transform:rotate(0)}to{transform:rotate(360deg)}}
@keyframes bio-ripple{0%{transform:scale(.82);opacity:.7}100%{transform:scale(1.62);opacity:0}}
@keyframes bio-blink-soft{0%,100%{opacity:1}50%{opacity:.5}}
@keyframes bio-halo{0%{transform:scale(.9);opacity:.5}100%{transform:scale(2.2);opacity:0}}
@keyframes bio-sweep{0%{opacity:0;transform:translateX(-62%)}32%{opacity:1}100%{opacity:0;transform:translateX(62%)}}
@keyframes bio-focus{from{transform:scaleX(0)}to{transform:scaleX(1)}}
@keyframes bio-cell{0%,100%{opacity:0}4%{opacity:.5}18%{opacity:0}100%{opacity:0}}
@keyframes bio-blip{0%{opacity:0}2%{opacity:.95}16%{opacity:0}100%{opacity:0}}
@keyframes bio-scanline{0%{transform:translateY(-46px)}100%{transform:translateY(760px)}}
@keyframes bio-ecg{0%{stroke-dashoffset:100}100%{stroke-dashoffset:-26}}

/* 扫描线（可选特效，默认关）：一条 1px 亮线 + 它拖的淡尾 */
.bio-scan{position:absolute;inset:0;pointer-events:none;overflow:hidden;border-radius:inherit;opacity:0}
.bio-scan[data-on="1"]{opacity:1}
.bio-scan i{
  position:absolute;left:0;right:0;height:46px;
  background:linear-gradient(180deg, transparent, rgba(127,217,180,.05) 68%, rgba(127,217,180,.26) 94%, rgba(166,232,202,.75) 99%, transparent 100%);
  animation:bio-scanline 7.5s linear infinite;
}

/* 示波器脉搏：底栏一条 26×10 的折线，有心跳时走一遍（描边动画，不重排） */
.bio-ecg{display:inline-flex;align-items:center;flex:none;color:var(--bio-mint);opacity:0;transition:opacity .3s var(--bio-ease)}
.bio-ecg[data-on="1"]{opacity:.85}
.bio-ecg path{stroke-dasharray:26 74;stroke-dashoffset:100;animation:bio-ecg 3.2s linear infinite}

/* ══════════ ⑩ 艺术层（v4 新增） ══════════
   四处「有意思但不吵」的手艺：
     · 全息虹彩边：整块 conic 彩虹在 mask 里自转（只动 transform，走合成层）
     · 细胞团：SVG gooey 滤镜把 4 个飘动的点融成一团原生质（像显微镜下的细胞群）
     · 极光流动：表头背后两团低饱和柔光缓慢互穿（径向渐变平移，不重排）
     · 失败故障：RGB 分离 + 两帧抖动，只在失败那一行，3.4s 里闪 0.1s
   另有两样交给 JS（页面里可点）：状态词解码、数字 3D 翻牌。 */

/* 全息虹彩边：mask 只留 1px 环，环内一团 conic 在转 */
.bio-holo{
  position:absolute;inset:0;border-radius:inherit;pointer-events:none;overflow:hidden;
  padding:1px;opacity:.8;
  -webkit-mask:linear-gradient(#000,#000) content-box, linear-gradient(#000,#000);
  -webkit-mask-composite:xor; mask-composite:exclude;
}
.bio-holo i{
  position:absolute;left:-60%;top:-60%;width:220%;height:220%;
  background:conic-gradient(from 0deg,
    rgba(127,217,180,1), rgba(143,200,220,.95), rgba(190,160,230,.9),
    rgba(220,150,180,.85), rgba(215,180,130,.9), rgba(127,217,180,1));
  animation:bio-spin 16s linear infinite;
}
.bio-gloss{position:absolute;inset:0;border-radius:inherit;pointer-events:none;overflow:hidden;opacity:.5}
.bio-gloss i{position:absolute;top:-40%;left:-40%;width:38%;height:180%;transform:rotate(18deg);background:linear-gradient(90deg,transparent,rgba(255,255,255,.055) 40%,rgba(255,255,255,.10) 50%,rgba(255,255,255,.055) 60%,transparent);animation:bio-gloss 12s linear infinite}
@keyframes bio-gloss{0%{transform:translateX(-40%) rotate(18deg)}55%,100%{transform:translateX(420%) rotate(18deg)}}
.bio-holo::after{
  content:"";position:absolute;inset:0;
  background:linear-gradient(180deg, rgba(255,255,255,.10), transparent 42%);
}

/* 细胞团（gooey）：一层滤镜把四个点融成一团 */
.bio-goo{position:relative;width:56px;height:56px;flex:none;display:grid;place-items:center}
.bio-goo .bio-goo-in{position:absolute;inset:0;filter:url(#bio-goo);}
.bio-goo .bio-goo-in i{
  position:absolute;top:50%;left:50%;width:17px;height:17px;margin:-8.5px 0 0 -8.5px;
  border-radius:50%;background:var(--bio-mint);
}
.bio-goo .bio-goo-in i:nth-child(1){animation:bio-drift-1 7.5s ease-in-out infinite}
.bio-goo .bio-goo-in i:nth-child(2){animation:bio-drift-2 9.2s ease-in-out infinite;background:var(--bio-mint-2)}
.bio-goo .bio-goo-in i:nth-child(3){animation:bio-drift-3 8.1s ease-in-out infinite}
.bio-goo .bio-goo-in i:nth-child(4){animation:bio-drift-4 10.4s ease-in-out infinite;opacity:.8}
.bio-goo .bio-goo-core{position:relative;z-index:2;font-size:13px;font-weight:600;color:#08120E;letter-spacing:-.02em}

/* 极光：表头背后两团柔光互相穿过去（只动 transform） */
.bio-aurora{position:absolute;inset:-46% -12% auto -12%;height:180px;pointer-events:none;overflow:hidden;opacity:.62}
.bio-aurora i{position:absolute;width:70%;height:120%;border-radius:50%;filter:blur(14px)}
.bio-aurora i:nth-child(1){left:-10%;background:radial-gradient(circle,rgba(127,217,180,.52),transparent 66%);animation:bio-aur-1 17s ease-in-out infinite}
.bio-aurora i:nth-child(2){right:-12%;background:radial-gradient(circle,rgba(143,205,225,.42),transparent 68%);animation:bio-aur-2 21s ease-in-out infinite}

/* 失败故障：只给失败行，3.4s 里闪 0.1s */
[data-skin]:not([data-skin="none"]) .${PREFIX}-row[data-phase="fail"] .${PREFIX}-ttl{animation:bio-glitch 3.4s steps(1,end) infinite}
[data-skin]:not([data-skin="none"]) .${PREFIX}-row[data-phase="fail"] .${PREFIX}-sub b[data-tone="bad"]{animation:bio-glitch-soft 3.4s steps(1,end) infinite}

@keyframes bio-spin{from{transform:rotate(0)}to{transform:rotate(360deg)}}
@keyframes bio-drift-1{0%,100%{transform:translate(-11px,-6px)}50%{transform:translate(3px,-11px)}}
@keyframes bio-drift-2{0%,100%{transform:translate(10px,5px)}50%{transform:translate(-2px,9px)}}
@keyframes bio-drift-3{0%,100%{transform:translate(1px,12px)}50%{transform:translate(12px,2px)}}
@keyframes bio-drift-4{0%,100%{transform:translate(-9px,8px)}50%{transform:translate(6px,11px)}}
@keyframes bio-aur-1{0%,100%{transform:translate3d(0,0,0) scale(1)}50%{transform:translate3d(38%,6%,0) scale(1.18)}}
@keyframes bio-aur-2{0%,100%{transform:translate3d(0,0,0) scale(1.1)}50%{transform:translate3d(-34%,-4%,0) scale(.92)}}
@keyframes bio-glitch{
  0%,93%,100%{transform:none;text-shadow:none}
  94%{transform:translateX(-1.5px);text-shadow:1.5px 0 rgba(201,138,143,.9), -1.5px 0 rgba(143,185,201,.8)}
  96%{transform:translateX(1.5px);text-shadow:-1.5px 0 rgba(201,138,143,.9), 1.5px 0 rgba(143,185,201,.8)}
}
@keyframes bio-glitch-soft{0%,94%,100%{opacity:1}95%{opacity:.35}97%{opacity:1}}

/* 3D 翻牌：一位一个窗口，上下两半各转 90°，机场翻牌那种 */
.bio-flap3d{display:inline-flex;gap:2px;vertical-align:-3px;perspective:120px}
.bio-flap3d span{
  position:relative;display:inline-block;width:9px;height:15px;line-height:15px;text-align:center;
  font-size:11px;font-weight:600;color:#0C1712;background:var(--bio-mint);
  border-radius:2px;overflow:hidden;font-variant-numeric:tabular-nums;
  box-shadow:inset 0 -1px 0 rgba(0,0,0,.28), inset 0 1px 0 rgba(255,255,255,.35);
}
.bio-flap3d span::after{
  content:"";position:absolute;left:0;right:0;top:50%;height:1px;background:rgba(0,0,0,.35);
}
.bio-flap3d span.flip{animation:bio-flap .42s var(--bio-ease-out) 1}
@keyframes bio-flap{
  0%{transform:rotateX(0)}
  50%{transform:rotateX(-88deg);opacity:.45}
  51%{transform:rotateX(88deg);opacity:.45}
  100%{transform:rotateX(0)}
}

/* 解码文字：状态词换值时逐字从乱码还原 */
.bio-decode b{color:var(--bio-mint-2);font-weight:600;font-variant-numeric:tabular-nums}

/* 真身在 data-fresh 上自带一套「达成章 + 像素屑」（品牌蓝八向星）；
   这套皮肤有自己的一套（青色晶体 + 方块网 + 星章），先把它那套关掉，免得两层叠成双星。 */
[data-skin]:not([data-skin="none"]) .${PREFIX}-row[data-fresh="1"]::before,
[data-skin]:not([data-skin="none"]) .${PREFIX}-row[data-fresh="1"]::after,
[data-skin]:not([data-skin="none"]) .${PREFIX}-row[data-fresh="1"] .${PREFIX}-txt::before,
[data-skin]:not([data-skin="none"]) .${PREFIX}-row[data-fresh="1"] .${PREFIX}-txt::after,
[data-skin]:not([data-skin="none"]) .${PREFIX}-dot[data-done="1"][data-fresh="1"]::before{display:none !important}
/* ══════════ ⑩-B 完成动画「像素结晶」 ══════════
   一个会话跑完，只演一次，1.15s 演完就停（不循环，免得满屏烟花）：

     0ms   ▸ 行底一层 8px 方块网，沿 45° 从右下往左上「逐格点亮」再退掉（steps(6)）
     90ms  ▸ 状态点上长出一颗**像素菱形结晶**（clip-path 做出阶梯边，不从圆角开始）
     170ms ▸ 结晶炸开 **9 颗 2px 像素屑**，向外飞 steps(4)，走的是方块不是圆点
     430ms ▸ 标题右侧浮起一枚**像素星章**（中心 + 四臂，7×7 网格），先亮后退
     900ms ▸ 行边一圈薄荷描边收掉，回到静态的结晶点

   实现只用一个 .bio-burst 容器 + 4 个 i 元素：粒子用 box-shadow 摆 9 个位置（经典 8-bit 手法，
   一个元素画一堆方块），全部只动 transform / opacity，配合 steps() 保持「像素感」。 */
.bio-burst{position:absolute;inset:0;pointer-events:none;border-radius:inherit;overflow:hidden;z-index:3}
.bio-burst i{position:absolute;display:block}

/* ① 8px 方块网的斜向擦亮 */
.bio-burst .b-wipe{
  inset:0;opacity:0;
  background:
    repeating-linear-gradient(0deg, rgba(143,185,201,.06) 0 7px, transparent 7px 8px),
    repeating-linear-gradient(90deg, rgba(143,185,201,.06) 0 7px, transparent 7px 8px);
  mix-blend-mode:screen;
  -webkit-mask-image:linear-gradient(135deg, #000 0%, #000 26%, transparent 44%);
  mask-image:linear-gradient(135deg, #000 0%, #000 26%, transparent 44%);
  animation:bio-crystal-wipe 1.15s steps(6,end) 1 forwards;
}
/* ② 像素菱形结晶（阶梯边 = 像素感） */
.bio-burst .b-core{
  left:3px;top:50%;width:16px;height:16px;margin-top:-8px;
  background:linear-gradient(150deg, #F2FDFF 0 44%, #A9E3F2 45% 74%, #6FA8BC 75% 100%);
  box-shadow:inset 0 0 0 1px rgba(46,86,102,.45);
  clip-path:polygon(37.5% 0,62.5% 0,62.5% 12.5%,75% 12.5%,75% 25%,87.5% 25%,87.5% 75%,75% 75%,75% 87.5%,62.5% 87.5%,62.5% 100%,37.5% 100%,37.5% 87.5%,25% 87.5%,25% 75%,12.5% 75%,12.5% 25%,25% 25%,25% 12.5%,37.5% 12.5%);
  opacity:0;transform:scale(.2);
  animation:bio-crystal-core 1.15s var(--bio-ease-out) 1 forwards;
  animation-delay:.09s;
}
/* ③ 9 颗 2px 像素屑：box-shadow 摆位，整体放大即「炸开」 */
.bio-burst .b-px{
  left:10px;top:50%;width:2px;height:2px;margin-top:-1px;
  background:var(--bio-cyan);
  box-shadow:
    -6px -5px var(--bio-cyan), 6px -4px rgba(166,232,202,.9),
    -8px  2px rgba(143,185,201,.95), 8px  3px var(--bio-cyan),
    -4px -8px rgba(166,232,202,.85), 5px -8px rgba(143,185,201,.9),
    -2px  8px var(--bio-cyan), 4px  8px rgba(166,232,202,.8),
     0  -11px rgba(232,251,255,.9);
  opacity:0;
  animation:bio-crystal-px .82s steps(4,end) 1 forwards;
  animation-delay:.17s;
}
/* ④ 像素星章：中心 + 四臂，7×7 网格 */
.bio-burst .b-star{
  right:12px;top:2px;width:3px;height:3px;
  background:#EAFBFF;
  box-shadow:
     0 -4px #BFEFFF, 0 4px #BFEFFF, -4px 0 #BFEFFF, 4px 0 #BFEFFF;
  opacity:0;transform:scale(.6);filter:drop-shadow(0 0 2px rgba(159,232,255,.75));
  animation:bio-crystal-star 1.15s steps(3,end) 1 forwards;
  animation-delay:.43s;
}
/* ⑤ 行边一圈薄荷描边收掉 */
.bio-burst .b-ring{
  inset:0;border-radius:inherit;border:1px solid rgba(143,185,201,.85);opacity:0;
  animation:bio-crystal-ring 1.15s var(--bio-ease-out) 1 forwards;
}

@keyframes bio-crystal-wipe{
  0%{opacity:0}
  18%{opacity:.85}
  60%{opacity:.45}
  100%{opacity:0}
}
@keyframes bio-crystal-core{
  0%{opacity:0;transform:scale(.2)}
  35%{opacity:1;transform:scale(1.35)}
  55%{transform:scale(1)}
  100%{opacity:1;transform:scale(1)}
}
@keyframes bio-crystal-px{
  0%{opacity:0;transform:scale(.2)}
  12%{opacity:1}
  70%{opacity:.85;transform:scale(1)}
  100%{opacity:0;transform:scale(1.7)}
}
@keyframes bio-crystal-star{
  0%{opacity:0;transform:scale(.4) translateY(3px)}
  30%{opacity:1;transform:scale(1.35) translateY(-2px)}
  55%{transform:scale(1.1) translateY(-3px)}
  80%{opacity:.9}
  100%{opacity:0;transform:scale(.9) translateY(-5px)}
}
@keyframes bio-crystal-ring{
  0%{opacity:0}
  25%{opacity:.85}
  100%{opacity:0}
}

/* ══════════ ⑩-C 完成动画「过关金条」 ══════════
   另一种说法：不比像素，比「打通了」的那一下——
   一道金色横光从左到右扫过整行（0.62s），前端一条 1px 白光当下沿，尾端拉长衰减；
   扫过的同时行底亮起一层暖金，扫完就退。像游戏过关的 COMBO 条，但只有 0.6 秒，不驻留。

   与「像素结晶」的分工：
     · 金条 = 时间感（一条线从头走到尾，读得出「完成了」）
     · 结晶 = 身份感（青色像素，跟这皮肤的状态色同族）
   所以第三版直接把两者叠起来：金条先扫，结晶在 0.16s 跟上，两种语言不打架。 */
.bio-clear{position:absolute;inset:0;pointer-events:none;border-radius:inherit;overflow:hidden;z-index:2}
.bio-clear i{
  position:absolute;top:-30%;bottom:-30%;left:-46%;width:42%;
  transform:skewX(-18deg);
  translate:0 0;
  background:linear-gradient(90deg,
    transparent 0%,
    rgba(var(--bio-celebrate),.10) 26%,
    rgba(var(--bio-celebrate),.40) 52%,
    rgba(var(--bio-celebrate),.78) 74%,
    rgba(255,255,255,.95) 88%,
    transparent 100%);
  animation:bio-clear-sweep .72s linear 1 forwards;
}
/* 前端那条白光：金条的上沿，让它像"扫"而不是"糊" */
.bio-clear i::after{
  content:"";position:absolute;right:0;top:0;bottom:0;width:1px;
  background:linear-gradient(180deg, transparent, #FFFDF2 30%, #FFFDF2 70%, transparent);
  box-shadow:0 0 6px rgba(var(--bio-celebrate),.9);
}
/* 扫过的暖金余晖（比金条慢一点退，形成"过曝"感） */
.bio-clear::after{
  content:"";position:absolute;inset:0;
  background:linear-gradient(90deg, rgba(var(--bio-celebrate),.16), rgba(var(--bio-celebrate),.05) 60%, transparent);
  opacity:0;animation:bio-clear-wash .72s var(--bio-ease-out) 1 forwards;
}
@keyframes bio-clear-sweep{
  0%{opacity:0;translate:0 0}
  6%{opacity:1}
  94%{opacity:1}
  100%{opacity:0;translate:357% 0}
}
@keyframes bio-clear-wash{
  0%{opacity:0}
  35%{opacity:1}
  100%{opacity:0}
}

/* 完成态的圆点：真身用品牌蓝，皮肤里统一成天青（不然一排蓝菱形跟薄荷调子打架） */
[data-skin]:not([data-skin="none"]) .${PREFIX}-row[data-phase="done"] .${PREFIX}-dot[data-done="1"]{
  background:var(--bio-cyan) !important;
  box-shadow:0 0 0 1px var(--bio-cyan-ring) !important;
}
[data-skin]:not([data-skin="none"]) .${PREFIX}-row[data-phase="done"] .${PREFIX}-dot[data-done="1"]::before{
  border-color:var(--bio-cyan-ring) !important;
}
/* ══════════ ⑩-D 完成动画「冲击波 · 霓虹点亮 · 印章砸落」（v6 重做） ══════════
  background:linear-gradient(180deg, rgba(12,16,18,.97) 0%, rgba(12,16,18,.94) 100%);
  box-shadow:0 1px 0 rgba(111,211,242,.14);
}
   先生嫌上一版「不够炫、不够夸张」，这版按「演出」来做，1.6 秒分三段：

     0.00s  白光闪两下（相机闪光那一下）——整行 0.26 不透明度的白，只闪 90ms
     0.00s  从状态点炸出 **12 道射线**（repeating-conic 静态渐变，只转+缩放）
     0.02s  两圈冲击波错开 120ms 往外荡到 7 倍，边缘带金
     0.00s  一条白热横杆从点上抽出去（scaleX 0→1，前端 8px 光晕）
     0.35s  行框像**霓虹灯管**那样先闪三下再亮住（不规则 steps），最后收掉
     0.75s  印章砸落：金√ 从 2.4 倍带 -14° 甩进来，回弹到 1 倍，再淡出

   全部只动 transform / opacity；射线是静态渐变，转它不重绘。一屏最多 1 行在演。 */
.bio-ultra{position:absolute;inset:0;pointer-events:none;border-radius:inherit;overflow:hidden;z-index:4}
.bio-ultra i{position:absolute;display:block}
/* ① 闪光 */
.bio-ultra .u-flash{
  inset:0;background:#FFF7E2;opacity:0;
  animation:bio-u-flash .9s steps(3,end) 1 forwards;
}
/* ② 冲击波（两圈，错开 120ms） */
.bio-ultra .u-ring{
  left:3px;top:50%;width:16px;height:16px;margin-top:-8px;border-radius:50%;
  border:1.5px solid rgba(var(--bio-celebrate),.95);opacity:0;transform:scale(.28);
  animation:bio-u-ring 1.05s var(--bio-ease-out) 1 forwards;
}
.bio-ultra .u-ring.r2{animation-delay:.12s;border-color:rgba(var(--bio-celebrate),.8)}
/* ③ 12 道射线：静态接缝渐变，只转与缩放 */
.bio-ultra .u-rays{
  left:3px;top:50%;width:16px;height:16px;margin-top:-8px;opacity:0;
  background:repeating-conic-gradient(from 0deg,
    rgba(var(--bio-celebrate),.95) 0 2.2deg, transparent 2.2deg 30deg);
  -webkit-mask:radial-gradient(circle, #000 10%, rgba(0,0,0,.6) 42%, transparent 72%);
  mask:radial-gradient(circle, #000 10%, rgba(0,0,0,.6) 42%, transparent 72%);
  animation:bio-u-rays 1.15s cubic-bezier(.16,1,.3,1) 1 forwards;
}
/* ④ 白热横杆 */
.bio-ultra .u-bar{
  left:3px;top:50%;height:2px;width:100%;margin-top:-1px;opacity:0;
  transform-origin:0 50%;transform:scaleX(0);
  background:linear-gradient(90deg, #FFFFFF, rgba(var(--bio-celebrate),.85) 38%, rgba(var(--bio-celebrate),0) 88%);
  box-shadow:0 0 10px rgba(var(--bio-celebrate),.95);
  animation:bio-u-bar .58s var(--bio-ease-out) 1 forwards;
}
/* ⑤ 霓虹点亮：先闪三下再亮住 */
.bio-ultra .u-neon{
  inset:0;border-radius:inherit;border:1px solid rgb(var(--bio-celebrate));opacity:0;
  box-shadow:0 0 7px rgba(var(--bio-celebrate),.6), inset 0 0 10px rgba(var(--bio-celebrate),.22);
  animation:bio-u-neon 1.6s steps(1,end) 1 forwards;
}
/* ⑥ 印章：金√ 砸落回弹 */
.bio-ultra .u-stamp{
  right:36px;top:7px;width:13px;height:13px;background:rgb(var(--bio-celebrate));opacity:0;
  clip-path:polygon(0 52%, 16% 36%, 38% 58%, 84% 8%, 100% 24%, 38% 90%);
  filter:drop-shadow(0 0 4px rgba(var(--bio-celebrate),.8));
  transform:scale(2.4) rotate(-14deg);
  animation:bio-u-stamp 1.3s cubic-bezier(.2,1.5,.3,1) .75s 1 forwards;
}
/* ⑦ 结算：印章落下之后，右下角浮出一行「+123M tokens」（本轮新增）。用伪元素挂在 .bio-ultra 上，节点稳定。
   位置必须在 token 数字那一格上，所以显示期间让 token 数字先淡下去（否则两个数字叠一起，真机糊成一团）。 */

/* ⑦ 结算：印章落下之后，右下角浮出一行「+123M tokens」（本轮新增）。
   注意：一度改成挂 .bio-ultra 的 ::after 伪元素，实测 Chromium 里该伪元素的 animation 不启动
   （animationName 认得、就是不跑，opacity 恒 0），所以仍用真实子节点。
   位置正好压在 token 数字上，显示期间让 token 数字让位。 */
/* ⑦ 结算：印章落下之后，右下角显示「+123M」——本轮新增的 token。
   刻意**不**做 opacity 动画：同屏有在跑会话时行会频繁重渲染，带 delay 的动画会被反复重置、永远不出现
   （这一版踩过两次）。只做一次性上浮（transform），稳态可见，谁也打不掉。
   位置正好压在 token 数字上，所以显示期间让 token 数字让位。 */
.bio-ultra .bio-settle{
  position:absolute;right:7px;bottom:3px;display:flex;align-items:baseline;gap:2px;
  font-size:9.5px;line-height:1.1;white-space:nowrap;text-align:right;
  color:rgb(var(--bio-celebrate));
  text-shadow:0 0 5px rgba(var(--bio-celebrate),.5);
  opacity:1;
  animation:bio-settle-rise .5s var(--bio-ease-out) 1;
}
@keyframes bio-settle-rise{
  0%{transform:translateY(8px) scale(.92)}
  60%{transform:translateY(-1px) scale(1.02)}
  100%{transform:translateY(0) scale(1)}
}
/* 单位「tok」不能被 .bio-ultra i{position:absolute} 拖出去（踩过：它会被绝对定位到左边，显示成 to+123M） */
.bio-ultra .bio-settle i{
  position:static;display:inline;
  font-style:normal;font-size:8px;opacity:.6;letter-spacing:.04em;
}
/* 结算里的占比：比主数字弱一档，避免抢注意力 */
.bio-settle-s{
  display:inline;font-size:8px;opacity:.55;color:rgb(var(--bio-celebrate));
  margin-left:1px;letter-spacing:.02em;
}
/* 轻量档的结算：静态文字（不浮出、不闪），位置与完整档一致 */
.bio-settle-lite{
  position:absolute;right:7px;bottom:3px;display:flex;align-items:baseline;gap:2px;
  font-size:9.5px;line-height:1.1;white-space:nowrap;text-align:right;
  color:rgb(var(--bio-celebrate));animation:none;opacity:1;
}
.bio-settle-lite i{position:static;display:inline;font-style:normal;font-size:8px;opacity:.6}
/* token 数字让位：结算显示期间把 token 数字藏起来，避免两个数字叠在一起 */
.${PREFIX}-row[data-settle="1"] .${PREFIX}-tok{
  opacity:0;
}
/* 结算行的进出：从下往上浮一点点，最后淡出（只动 transform/opacity） */
@keyframes bio-settle-in{
  0%{opacity:0;transform:translateY(7px) scale(.9)}
  14%{opacity:1;transform:translateY(-1px) scale(1.03)}
  22%{transform:translateY(0) scale(1)}
  74%{opacity:1}
  100%{opacity:0;transform:translateY(-4px)}
}
@keyframes bio-tok-yield{
  0%{opacity:1}
  9%{opacity:.06}
  78%{opacity:.06}
  100%{opacity:1}
}
@keyframes bio-u-flash{
  0%{opacity:0}
  5%{opacity:.26}
  11%{opacity:0}
  17%{opacity:.13}
  26%,100%{opacity:0}
}
@keyframes bio-u-ring{
  0%{opacity:.95;transform:scale(.28)}
  60%{opacity:.55}
  100%{opacity:0;transform:scale(7)}
}
@keyframes bio-u-rays{
  0%{opacity:0;transform:rotate(-10deg) scale(.24)}
  16%{opacity:1}
  100%{opacity:0;transform:rotate(28deg) scale(2)}
}
@keyframes bio-u-bar{
  0%{opacity:0;transform:scaleX(0)}
  9%{opacity:1}
  100%{opacity:0;transform:scaleX(1.02)}
}
@keyframes bio-u-neon{
  0%{opacity:0}
  5%{opacity:1}
  9%{opacity:0}
  13%{opacity:1}
  17%{opacity:.15}
  22%{opacity:1}
  62%{opacity:.85}
  100%{opacity:0}
}
@keyframes bio-u-stamp{
  0%{opacity:0;transform:scale(2.4) rotate(-14deg)}
  55%{opacity:1;transform:scale(.9) rotate(2deg)}
  76%{transform:scale(1) rotate(0)}
  100%{opacity:0;transform:scale(1) rotate(0)}
}
/* ══════════ ⑩-E 面板闪光（A 方案） ══════════
   一行刚跑完的那一下，整块面板跟着亮一次——像有人在看板前按了下闪光灯。
   只闪 0.5s：比行内六拍短，先给「大场面」，再把注意力交给那一行。
   一层静态色块只动 opacity，不重排、不重绘整块面板。 */
.bio-panel-flash{
  position:absolute;inset:0;border-radius:inherit;pointer-events:none;z-index:6;
  background:radial-gradient(85% 70% at 50% 45%, rgba(var(--bio-celebrate),.72), rgba(var(--bio-celebrate),.34) 55%, rgba(var(--bio-celebrate),0) 85%);
  opacity:0;
}
[data-skin]:not([data-skin="none"]) .${PREFIX}-card[data-panel-flash="1"] .bio-panel-flash{
  animation:bio-panel-flash .52s linear 1 forwards;
}
@keyframes bio-panel-flash{
  0%{opacity:0}
  6%{opacity:.21}
  18%{opacity:.05}
  30%{opacity:.12}
  46%,100%{opacity:0}
}
/* 分组标题的小方块跟着皮肤走：原来只有内联的固定绿，切皮肤不换色 */
[data-skin]:not([data-skin="none"]) .${PREFIX}-group[data-phase="run"] u{background:var(--bio-mint) !important}
[data-skin]:not([data-skin="none"]) .${PREFIX}-group[data-phase="wait"] u{background:var(--bio-amber) !important}
[data-skin]:not([data-skin="none"]) .${PREFIX}-group[data-phase="fail"] u{background:var(--bio-rose) !important}
[data-skin]:not([data-skin="none"]) .${PREFIX}-group[data-phase="done"] u{background:var(--bio-cyan) !important}
/* 赛博的两处专属性格 */
/* ① 完成印章：方形电路章（生物仪表那边仍是圆润的金√） */
[data-skin="cyber"] .bio-ultra .u-stamp{
  background:#A7E8FF;filter:none;
  box-shadow:0 0 7px rgba(167,232,255,.85);
  clip-path:polygon(0 0,100% 0,100% 34%,84% 34%,84% 66%,100% 66%,100% 100%,0 100%,0 66%,16% 66%,16% 34%,0 34%);
}
/* ② 等我行：一条竖扫描光来回扫（只动 transform） */
/* ③ 失败行：生物仪表是「破膜轻闪」，赛博是「坏块」——方点切个缺口 + 数字式抖闪。
   特异性必须配对加 :not()（基础规则是 [data-skin]:not(...) + 三个复合，共 6）。 */
[data-skin="cyber"]:not([data-skin="biotech"]) .${PREFIX}-row[data-phase="fail"] .${PREFIX}-dot[data-fail="1"]{
  border-radius:1px;
  background:transparent;
  clip-path:polygon(0 0, 70% 0, 100% 30%, 100% 100%, 30% 100%, 0 70%);
  box-shadow:inset 0 0 0 1.25px var(--bio-rose);
  animation:bio-cyber-fault 1.2s steps(5,end) infinite;
}
@keyframes bio-cyber-fault{
  0%{opacity:1}
  18%{opacity:.22}
  38%{opacity:1}
  54%{opacity:.42}
  76%{opacity:1}
  88%{opacity:.5}
  100%{opacity:1}
}
/* ② 等我行：两端括号 + 一条硬边扫线（steps 逐列），和方形语言统一 */
[data-skin="cyber"] .${PREFIX}-row[data-phase="wait"]::before{
  content:"";position:absolute;inset:3px;pointer-events:none;border-radius:inherit;
  background:
    linear-gradient(90deg, rgba(111,211,242,.55) 0 6px, transparent 6px) left top / 6px 1px no-repeat,
    linear-gradient(180deg, rgba(111,211,242,.55) 0 6px, transparent 6px) left top / 1px 6px no-repeat,
    linear-gradient(270deg, rgba(111,211,242,.55) 0 6px, transparent 6px) right top / 6px 1px no-repeat,
    linear-gradient(180deg, rgba(111,211,242,.55) 0 6px, transparent 6px) right top / 1px 6px no-repeat,
    linear-gradient(90deg, rgba(111,211,242,.55) 0 6px, transparent 6px) left bottom / 6px 1px no-repeat,
    linear-gradient(0deg, rgba(111,211,242,.55) 0 6px, transparent 6px) left bottom / 1px 6px no-repeat,
    linear-gradient(270deg, rgba(111,211,242,.55) 0 6px, transparent 6px) right bottom / 6px 1px no-repeat,
    linear-gradient(0deg, rgba(111,211,242,.55) 0 6px, transparent 6px) right bottom / 1px 6px no-repeat;
}
[data-skin="cyber"] .${PREFIX}-row[data-phase="wait"]::after{
  content:"";position:absolute;top:0;bottom:0;left:0;width:26%;pointer-events:none;
  background:linear-gradient(90deg, transparent, rgba(167,232,255,.16) 62%, rgba(167,232,255,.5) 96%, transparent);
  -webkit-mask:linear-gradient(90deg, transparent, #000 30%, #000 92%, transparent);
  mask:linear-gradient(90deg, transparent, #000 30%, #000 92%, transparent);
  animation:bio-cyber-sweep 3.2s steps(24,end) infinite;
  opacity:.9;
}
@keyframes bio-cyber-sweep{
  0%{transform:translateX(-50%)}
  100%{transform:translateX(50%)}
}
/* 赛博的在跑行：不巡游，整条边框「电流不稳」地脉冲（steps 跳变，不是平滑呼吸）。
   生物仪表那边是「一段光沿边框走」——两套皮肤在「动」上也拉开差别。 */
[data-skin="cyber"] .${PREFIX}-row[data-phase="run"] > .bio-rowbeam{
  opacity:1;
  background:linear-gradient(90deg,
    rgba(111,211,242,.45), rgba(167,232,255,.95) 32%, rgba(111,211,242,.55) 62%, rgba(167,232,255,.85));
  animation:bio-cyber-hum 2.2s steps(1,end) infinite;
}
[data-skin="cyber"] .bio-rowbeam i{display:none}
@keyframes bio-cyber-hum{
  0%,100%{opacity:.32}
  5%{opacity:.92}
  9%{opacity:.4}
  13%{opacity:1}
  22%{opacity:.36}
  38%{opacity:.82}
  43%{opacity:.32}
  60%{opacity:.7}
  64%{opacity:.34}
}
/* 赛博的完成演出：不用冲击波/射线/霓虹那一套（那是「生物」的仪式），改成
   ① 一整列竖线像数据流从左冲刷到右（repeating-linear-gradient + mask 淡两端）
   ② 一道横线在行中压扁展开
   ③ 方形电路章（已有）
   全部只动 transform / opacity；隐藏共用的四个层，不额外增加 DOM。 */
[data-skin="cyber"] .bio-ultra .u-rays,
[data-skin="cyber"] .bio-ultra .u-ring,
[data-skin="cyber"] .bio-ultra .u-bar,
[data-skin="cyber"] .bio-ultra .u-neon{display:none}

[data-skin="cyber"] .bio-ultra::before{
  content:"";position:absolute;top:0;bottom:0;left:0;width:36%;
  background:repeating-linear-gradient(90deg,
    rgba(167,232,255,.92) 0 1px, rgba(111,211,242,.35) 1px 2px, transparent 2px 6px);
  -webkit-mask-image:linear-gradient(90deg, transparent, #000 26%, #000 74%, transparent);
  mask-image:linear-gradient(90deg, transparent, #000 26%, #000 74%, transparent);
  opacity:0;
  animation:bio-cyber-stream 1.05s linear 1 forwards;
}
[data-skin="cyber"] .bio-ultra::after{
  content:"";position:absolute;left:0;right:0;top:50%;height:1px;
  transform:translateY(-50%) scaleX(.2);transform-origin:50% 50%;
  background:linear-gradient(90deg, transparent, rgba(167,232,255,.95), transparent);
  opacity:0;
  animation:bio-cyber-scanbar .92s steps(4,end) 1 forwards;
}
@keyframes bio-cyber-stream{
  0%{opacity:0;transform:translateX(-100%)}
  9%{opacity:1}
  86%{opacity:1}
  100%{opacity:0;transform:translateX(280%)}
}
@keyframes bio-cyber-scanbar{
  0%{opacity:0;transform:translateY(-50%) scaleX(.2)}
  24%{opacity:1;transform:translateY(-50%) scaleX(1)}
  62%{opacity:.7;transform:translateY(-50%) scaleX(1)}
  100%{opacity:0;transform:translateY(-50%) scaleX(1)}
}
/* 位数 / 单位跳档（998M→1B）：整串换档，一次 0.34s 的上浮 + 淡入。
   逐位翻在长度变化时不成立（位置全错），所以这一档整体来一下。 */
[data-skin]:not([data-skin="none"]) .bio-fliptok-swap{
  animation:bio-fliptok-swap .34s var(--bio-ease-out) 1 both;
}
@keyframes bio-fliptok-swap{
  from{opacity:.35;transform:translateY(28%)}
  to{opacity:1;transform:translateY(0)}
}
/* 赛博的收起态：不用圆雷达，改成一个方形扫描框——
   四角角标 + 一条水平扫线上下走（只动 transform）。和生物仪表的圆环明确区分。 */
[data-skin="cyber"] .bio-railscan{
  position:absolute;left:50%;top:6px;width:34px;height:34px;margin-left:-17px;
  pointer-events:none;z-index:1;opacity:.5;
  border:1px solid rgba(111,211,242,.28);
  background:
    linear-gradient(90deg, rgba(167,232,255,.55) 0 6px, transparent 6px calc(100% - 6px), rgba(167,232,255,.55) calc(100% - 6px)) top left / 100% 1px no-repeat,
    linear-gradient(90deg, rgba(167,232,255,.55) 0 6px, transparent 6px calc(100% - 6px), rgba(167,232,255,.55) calc(100% - 6px)) bottom left / 100% 1px no-repeat;
}
[data-skin="cyber"] .bio-railscan i{
  position:absolute;left:0;right:0;top:0;height:1px;
  background:linear-gradient(90deg, transparent, rgba(167,232,255,.95), transparent);
  animation:bio-railscan 2.4s linear infinite;
}
@keyframes bio-railscan{
  0%{transform:translateY(0);opacity:.2}
  12%{opacity:1}
  88%{opacity:1}
  100%{transform:translateY(32px);opacity:.2}
}
/* 赛博的在跑点：圆点 + 旋转弧 → 方点 + 方形描边一跳一跳。
   这是「状态信号」（它还在跑），所以和走光同档：lite 保留，off 由全局停。 */
[data-skin="cyber"]:not([data-skin="biotech"]) .${PREFIX}-row[data-phase="run"] .${PREFIX}-dot[data-run="1"]{
  border-radius:2px;
}
[data-skin="cyber"]:not([data-skin="biotech"]) .${PREFIX}-row[data-phase="run"] .${PREFIX}-dot[data-run="1"]::before{
  inset:-3px;border-radius:2px;
  background:none;-webkit-mask:none;mask:none;
  border:1px solid rgba(111,211,242,.8);
  animation:bio-cyber-box 1.8s steps(4,end) infinite;
}
@keyframes bio-cyber-box{
  0%{transform:scale(.72);opacity:.25}
  30%{transform:scale(1);opacity:1}
  70%{transform:scale(1.06);opacity:.6}
  100%{transform:scale(.72);opacity:.25}
}
/* ⑱ 收起态窄条上的筛选标记：点数字切筛选（全部 → 等我 → 在跑 → 失败），
   数字下面一个小字表示「现在是哪一档」。只有 44px 宽，所以只放一个字。 */
[data-skin]:not([data-skin="none"]) .${PREFIX}-railstat{cursor:pointer}
/* 窄条筛选标记的小色点：和展开态分段按钮同色，窄条也能一眼认出是哪一档 */
[data-skin]:not([data-skin="none"]) .${PREFIX}-railmode-dot{
  display:inline-block;width:5px;height:5px;margin-right:3px;border-radius:50%;
  background:var(--bio-mint);vertical-align:middle;
}
[data-skin]:not([data-skin="none"]) .${PREFIX}-railmode-dot[data-mode="wait"]{background:#f5a524}
[data-skin]:not([data-skin="none"]) .${PREFIX}-railmode-dot[data-mode="run"]{background:#12a150}
[data-skin]:not([data-skin="none"]) .${PREFIX}-railmode-dot[data-mode="fail"]{background:#d33}[data-skin]:not([data-skin="none"]) .${PREFIX}-railmode{
  display:block;margin-top:2px;font-size:8px;line-height:1;font-style:normal;
  letter-spacing:.04em;opacity:.55;color:var(--bio-ink-2);
}
[data-skin]:not([data-skin="none"]) .${PREFIX}-railstat:hover .${PREFIX}-railmode{opacity:.9}
/* ⑲ 底栏「今日完成」是按钮：点一下只看今天完成的，再点回来。 */
/* 「定位当前」高亮：静态描边 + 0.2s 过渡（**不用 keyframes**——
   meta 测试禁止关键帧动 box-shadow，那会掉帧；一次 220ms 的过渡可以接受）。 */
[data-skin]:not([data-skin="none"]) .${PREFIX}-row[data-jump="1"]{
  box-shadow:inset 0 0 0 2px rgba(var(--bio-celebrate),.85), 0 0 14px rgba(var(--bio-celebrate),.35);
}
/* 底栏「↓ 正在跑」：滚动位置指示器，做得比计数弱，别抢注意力 */
/* 窄宽度（compact，264px）下的底栏优先级：
   只留「现在在哪组 / 待处理 / 在跑 / 定位当前 / 需刷新」，
   把 token、完成统计、展开更多折掉——挤成两行比少显示几项更糟。 */
[data-mode="compact"] .${PREFIX}-tok,
[data-mode="compact"] .${PREFIX}-todaybtn,
[data-mode="compact"] .${PREFIX}-periodbtn,
[data-mode="compact"] .${PREFIX}-fold{
  display:none;
}
[data-mode="compact"] .${PREFIX}-foot{gap:6px}
/* 收起态待办分级：只看得见一个数字时，用它区分「一件事」和「一堆事」。
   lv1 = 1-2 条（慢脉冲 2.6s），lv2 = 3 条以上（快脉冲 1.3s + 更实的心跳环）。
   全部只动 transform / opacity（meta 测试禁止关键帧动 box-shadow）。 */
[data-skin]:not([data-skin="none"]) .${PREFIX}-railstat[data-wait-lv="1"]::after{
  animation:${PREFIX}-rail-need-1 2.6s var(--bio-ease) infinite;
}
[data-skin]:not([data-skin="none"]) .${PREFIX}-railstat[data-wait-lv="2"]::after{
  animation:${PREFIX}-rail-need-2 1.3s var(--bio-ease) infinite;
}
@keyframes ${PREFIX}-rail-need-1{
  0%{opacity:.30;transform:scale(.96)}
  50%{opacity:.62;transform:scale(1.02)}
  100%{opacity:.30;transform:scale(.96)}
}
@keyframes ${PREFIX}-rail-need-2{
  0%{opacity:.38;transform:scale(.94)}
  45%{opacity:.92;transform:scale(1.06)}
  100%{opacity:.38;transform:scale(.94)}
}
/* 快捷键速查浮层：绝对定位铺满卡片，中间一块深面板；不参与布局、不推挤行 */
/* 浮层要贴住卡片：卡片本身没有定位，这里补上（不动布局，只改定位上下文） */
[data-skin]:not([data-skin="none"]) .${PREFIX}-card{position:relative}
[data-skin]:not([data-skin="none"]) .${PREFIX}-keys{
  position:fixed;inset:0;z-index:80;display:flex;align-items:center;justify-content:center;
  background:rgba(6,10,8,.62);
}
[data-skin]:not([data-skin="none"]) .${PREFIX}-keys-panel{
  min-width:230px;max-width:88%;padding:12px 14px 14px;border-radius:10px;
  background:rgba(16,24,20,.96);box-shadow:inset 0 0 0 1px rgba(127,217,180,.22),0 10px 30px rgba(0,0,0,.5);
}
[data-skin]:not([data-skin="none"]) .${PREFIX}-keys-head{
  display:flex;align-items:center;justify-content:space-between;
  font-size:11px;font-weight:600;color:var(--bio-mint);margin-bottom:8px;
}
[data-skin]:not([data-skin="none"]) .${PREFIX}-keys-x{
  background:none;border:0;color:inherit;cursor:pointer;font-size:14px;line-height:1;padding:0 2px;opacity:.7;
}
[data-skin]:not([data-skin="none"]) .${PREFIX}-keys-row{
  display:flex;align-items:center;gap:10px;padding:3px 0;font-size:11px;color:var(--bio-ink-2);
}
[data-skin]:not([data-skin="none"]) .${PREFIX}-keys-k{
  min-width:62px;padding:1px 6px;border-radius:4px;text-align:center;
  font-family:ui-monospace,Consolas,monospace;font-size:10px;
  background:rgba(127,217,180,.12);color:var(--bio-mint);
}
/* 底栏「撤销」：4 秒内有效，做得显眼一点（薄荷色 + 下划线），误点后第一眼能找到 */
/* 危险菜单项：进确认态时整行转红（不只是文字变红，整行底色淡红，扫一眼就知道"这一下会动很多"） */
/* 菜单自己就是 [data-skin] 元素，所以选择器不能写成「祖先 [data-skin] 的后代」 */
/* 菜单分组：细线 + 一小行段标题（打开 / 复制 / 管理 / 危险操作） */
.${PREFIX}-menu[data-skin]:not([data-skin="none"]) .${PREFIX}-menu-sep{
  height:1px;margin:4px 8px;background:rgba(127,217,180,.14);
}
.${PREFIX}-menu[data-skin]:not([data-skin="none"]) .${PREFIX}-menu-label{
  padding:2px 10px 3px;font-size:8.5px;letter-spacing:.10em;
  color:var(--bio-ink-2);opacity:.5;text-transform:uppercase;
}
.${PREFIX}-menu[data-skin]:not([data-skin="none"]) button[data-danger="1"]{
  color:#FF8F97;font-weight:700;
  background:rgba(201,138,143,.20);
  box-shadow:inset 2px 0 0 #FF8F97;
}
[data-skin]:not([data-skin="none"]) .${PREFIX}-undo{
  color:var(--bio-mint);opacity:.95;font-size:9.5px;letter-spacing:.02em;
  box-shadow:inset 0 -1px 0 rgba(127,217,180,.45);
}
[data-skin]:not([data-skin="none"]) .${PREFIX}-undo:hover{opacity:1;color:var(--bio-mint-2)}
/* 底栏两行排整齐：统计类（计数 / 今日完成 / 周期）留在第一行，
   操作类（展开 / 顶部 / 定位当前 / 撤销）统一压到第二行，靠 order + 100% 换行点实现。 */
[data-skin]:not([data-skin="none"]) .${PREFIX}-foot-break{
  flex:0 0 100%;height:0;margin:0;order:5;
}
[data-skin]:not([data-skin="none"]) .${PREFIX}-fold,
[data-skin]:not([data-skin="none"]) .${PREFIX}-top,
[data-skin]:not([data-skin="none"]) .${PREFIX}-jump,
[data-skin]:not([data-skin="none"]) .${PREFIX}-undo{
  order:6;
}[data-skin]:not([data-skin="none"]) .${PREFIX}-atgroup{
  color:var(--bio-mint);opacity:.62;font-size:9.5px;letter-spacing:.02em;
}
[data-skin]:not([data-skin="none"]) .${PREFIX}-todaybtn{
  cursor:pointer;background:none;border:0;padding:0;font:inherit;color:inherit;
  border-radius:5px;
}
[data-skin]:not([data-skin="none"]) .${PREFIX}-todaybtn:hover b{color:var(--bio-mint-2)}
[data-skin]:not([data-skin="none"]) .${PREFIX}-todaybtn[data-on="1"] b{color:var(--bio-mint)}
[data-skin]:not([data-skin="none"]) .${PREFIX}-todaybtn[data-on="1"]{box-shadow:inset 0 -1px 0 var(--bio-mint)}
/* 周期切换按钮（▾）：只做一个小三角，别抢统计数字的注意力。
   注意它是 <button>，必须自己清掉 UA 的底色与边框，否则会露出一块白底（真机见过）。 */
[data-skin]:not([data-skin="none"]) .${PREFIX}-periodbtn{
  cursor:pointer;appearance:none;-webkit-appearance:none;
  background:transparent;border:0;box-shadow:none;padding:0 3px;margin-left:1px;
  font:inherit;font-size:10px;line-height:1;color:var(--bio-ink-2);opacity:.45;
  border-radius:4px;
}
[data-skin]:not([data-skin="none"]) .${PREFIX}-periodbtn:hover{opacity:.95;color:var(--bio-mint);background:transparent}
/* ⑰ 翻牌数字：token 数变化时只有变的那几位向上滚一格（0.38s，只动 transform）。
   没变的位保持静态；一位一个窗口，overflow 裁掉滚出去的那半个字。 */
[data-skin]:not([data-skin="none"]) .bio-fliptok{display:inline-flex;align-items:baseline}
[data-skin]:not([data-skin="none"]) .bio-fliptok-c{
  display:inline-block;position:relative;overflow:hidden;
  height:1.05em;line-height:1.05em;vertical-align:baseline;
}
[data-skin]:not([data-skin="none"]) .bio-fliptok-anim .n{
  display:block;
  animation:bio-flip-in .38s var(--bio-ease-out) 1 both;
}
[data-skin]:not([data-skin="none"]) .bio-fliptok-anim .o{
  position:absolute;left:0;top:0;right:0;
  animation:bio-flip-out .38s var(--bio-ease-out) 1 both;
}
@keyframes bio-flip-in{
  from{transform:translateY(62%)}
  to{transform:translateY(0)}
}
@keyframes bio-flip-out{
  from{transform:translateY(0)}
  to{transform:translateY(-62%)}
}
/* ⑯ 表头心电线：平时静息（暗），完成瞬间「跳」一下（0.95s）。
   34×14 一条折线，pathLength=100 归一化后靠 stroke-dashoffset 描一遍。
   只占一个 34px 的位置，动一次，不动就一直静着。 */
[data-skin]:not([data-skin="none"]) .${PREFIX}-ecg{
  flex:none;width:34px;height:14px;margin-left:8px;
  color:var(--bio-mint);opacity:.28;
}
[data-skin]:not([data-skin="none"]) .${PREFIX}-ecg path{stroke-dasharray:100 100;stroke-dashoffset:0}
[data-skin]:not([data-skin="none"]) .${PREFIX}-ecg[data-on="1"]{
  animation:bio-ecg-fade 1.6s var(--bio-ease-out) 1 forwards;
}
[data-skin]:not([data-skin="none"]) .${PREFIX}-ecg[data-on="1"] path{
  animation:bio-ecg-beat .95s var(--bio-ease-out) 1 forwards;
}
@keyframes bio-ecg-beat{
  0%{stroke-dashoffset:100;opacity:.35}
  16%{opacity:1}
  100%{stroke-dashoffset:0;opacity:1}
}
@keyframes bio-ecg-fade{
  0%{opacity:.28}
  18%{opacity:1}
  100%{opacity:.34}
}
/* ⑮ 收起态雷达：套在主数字外的一圈（32px），只在「有在跑」时渲染。
   主数字是「要我管多少」，雷达是「还有活儿在动」——两件事用两种编码，不互相抢。
   一圈环 + 一道扫描尾迹 + 3 颗回波点；全部 transform / opacity。 */
[data-skin]:not([data-skin="none"]) .${PREFIX}-rail{position:relative}
[data-skin]:not([data-skin="none"]) .${PREFIX}-railstat{position:relative;z-index:2}
[data-skin]:not([data-skin="none"]) .${PREFIX}-radar{
  position:absolute;left:50%;top:6px;width:32px;height:32px;margin-left:-16px;
  pointer-events:none;z-index:1;opacity:.45;
}
[data-skin]:not([data-skin="none"]) .${PREFIX}-radar::before,
[data-skin]:not([data-skin="none"]) .${PREFIX}-radar::after{
  content:"";position:absolute;border-radius:50%;border:1px solid rgba(127,217,180,.22);
}
[data-skin]:not([data-skin="none"]) .${PREFIX}-radar::before{inset:0}
[data-skin]:not([data-skin="none"]) .${PREFIX}-radar::after{inset:8px;border-color:rgba(127,217,180,.13)}
[data-skin]:not([data-skin="none"]) .${PREFIX}-radar .sweep{
  position:absolute;inset:0;border-radius:50%;
  background:conic-gradient(from 0deg,
    rgba(127,217,180,0) 0 248deg,
    rgba(127,217,180,.42) 316deg,
    rgba(166,232,202,.85) 356deg,
    rgba(127,217,180,0) 360deg);
  -webkit-mask:radial-gradient(farthest-side, transparent 60%, #000 66%);
  mask:radial-gradient(farthest-side, transparent 60%, #000 66%);
  animation:bio-rail-sweep 3.6s linear infinite;
}
[data-skin]:not([data-skin="none"]) .${PREFIX}-radar .blip{
  position:absolute;left:50%;top:50%;width:2px;height:2px;border-radius:50%;
  background:var(--bio-mint);opacity:.2;
}
[data-skin]:not([data-skin="none"]) .${PREFIX}-radar .b1{transform:translate(-9px,-7px);animation:bio-rail-blip 4.4s ease-in-out infinite}
[data-skin]:not([data-skin="none"]) .${PREFIX}-radar .b2{transform:translate(7px,-4px);animation:bio-rail-blip 4.4s ease-in-out .9s infinite}
[data-skin]:not([data-skin="none"]) .${PREFIX}-radar .b3{transform:translate(-3px,8px);animation:bio-rail-blip 4.4s ease-in-out 1.8s infinite}
@keyframes bio-rail-sweep{
  from{transform:rotate(0)}
  to{transform:rotate(360deg)}
}
@keyframes bio-rail-blip{
  0%,68%,100%{opacity:.15}
  72%{opacity:1}
  86%{opacity:.4}
}
/* ⑭ 鲸鱼母题：表头品牌位 + 等我行的鲸鱼娘（都极克制，只做小标不画插图） */
[data-skin]:not([data-skin="none"]) .${PREFIX}-h{display:flex;align-items:center}
[data-skin]:not([data-skin="none"]) .${PREFIX}-whale{flex:none;margin-right:6px;color:var(--bio-mint);opacity:.9}
[data-skin]:not([data-skin="none"]) .${PREFIX}-avatar{
  flex:none;margin-left:7px;color:var(--bio-amber);opacity:.85;
  display:flex;align-items:center;
}
/* ⑬ 未读完成：金色描边 + 像素星章，一直亮到「点开确认」为止。
   90 秒窗口之外的完成行也要看得出「有活儿等你验收」——但不能满屏跑光：
   描边只呼吸 opacity（不重排），星章只闪不位移，且 JS 侧限制最多 6 行。 */
.bio-unread{
  position:absolute;inset:0;border-radius:inherit;pointer-events:none;
  border:1px solid rgba(var(--bio-celebrate),.52);
  animation:bio-unread-rim 2.6s ease-in-out infinite;
}
.bio-unread::after{
  content:"";position:absolute;right:9px;top:5px;width:2px;height:2px;
  background:rgb(var(--bio-celebrate));
  box-shadow:0 -3px rgb(var(--bio-celebrate)), 0 3px rgb(var(--bio-celebrate)), -3px 0 rgb(var(--bio-celebrate)), 3px 0 rgb(var(--bio-celebrate)), 0 0 5px rgba(var(--bio-celebrate),.75);
  animation:bio-unread-star 2.6s steps(2,end) infinite;
}
@keyframes bio-unread-rim{
  0%,100%{opacity:.42}
  50%{opacity:1}
}
@keyframes bio-unread-star{
  0%,62%{opacity:1}
  63%,100%{opacity:.32}
}

/* ⑫ 焦点环与取数加载圈：真身用的是品牌蓝，皮肤里改成薄荷，
   否则一聚焦就跳出一圈纯蓝，跟这套低饱和调子打架。 */
[data-skin]:not([data-skin="none"]) .${PREFIX}-row:focus-visible,
[data-skin]:not([data-skin="none"]) .${PREFIX}-card:focus-visible,
[data-skin]:not([data-skin="none"]) .${PREFIX}-seg button:focus-visible,
[data-skin]:not([data-skin="none"]) .${PREFIX}-x:focus-visible,
[data-skin]:not([data-skin="none"]) .${PREFIX}-rail:focus-visible{outline-color:var(--bio-mint)}

[data-skin]:not([data-skin="none"]) .${PREFIX}-pxload{
  background:conic-gradient(from 0deg,
    var(--pw-tint-line),
    var(--bio-mint),
    var(--pw-tint-line),
    var(--bio-mint)) !important;
}
/* ══════════ ⑪ 样张页排版（不属于皮肤） ══════════ */
*{box-sizing:border-box}
html,body{margin:0;color:var(--bio-ink);font:13px/1.62 -apple-system,"Segoe UI","Microsoft YaHei",system-ui,sans-serif}
body{overflow-x:hidden;background:
  radial-gradient(85% 55% at 16% -8%, rgba(127,217,180,.05), transparent 62%),
  radial-gradient(70% 45% at 88% 6%, rgba(143,185,201,.035), transparent 60%),
  var(--bio-void)}
.wrap{max-width:1180px;margin:0 auto;padding:36px 28px 96px}
.hero{display:flex;align-items:flex-end;justify-content:space-between;gap:24px;padding-bottom:24px;border-bottom:1px solid var(--bio-hair);margin-bottom:30px}
.hero h1{margin:0 0 8px;font-size:22px;font-weight:600;letter-spacing:-.01em}
.hero h1 em{font-style:normal;color:var(--bio-mint)}
.hero p{margin:0;color:var(--bio-ink-2);font-size:12px;max-width:660px;line-height:1.8}
.hero .tag{font-size:11px;color:var(--bio-ink-2);border:1px solid var(--bio-hair);border-radius:999px;padding:5px 12px;white-space:nowrap;background:rgba(255,255,255,.03)}
h2{font-size:11.5px;letter-spacing:.16em;color:var(--bio-ink-3);font-weight:600;margin:46px 0 16px;display:flex;align-items:center;gap:12px;text-transform:uppercase}
h2::after{content:"";flex:1;height:1px;background:var(--bio-hair)}
h2 em{font-style:normal;color:var(--bio-ink-3);text-transform:none;letter-spacing:0;font-weight:400}
.grid{display:flex;gap:26px;flex-wrap:wrap;align-items:flex-start}
.cap{font-size:11px;color:var(--bio-ink-3);margin:0 0 10px;letter-spacing:.02em}
.cap b{color:var(--bio-ink-2);font-weight:500}
.stage{position:relative;padding:22px;border-radius:16px;overflow:hidden;background:var(--bio-void);border:1px solid var(--bio-hair)}
.stage-reel{position:absolute;inset:0;padding:20px 22px;pointer-events:none;color:#78837E;font-size:12px;line-height:2.1}
.stage-reel b{color:#9BA5A0;font-weight:500}
.stage-reel .k{color:#626B66}
.stage > *{position:relative}
.swatch{display:grid;grid-template-columns:repeat(auto-fill,minmax(122px,1fr));gap:10px}
.sw{border-radius:10px;overflow:hidden;border:1px solid var(--bio-hair);background:rgba(255,255,255,.02)}
.sw .chip{height:42px}
.sw .meta{padding:6px 8px;font-size:10px;color:var(--bio-ink-3);line-height:1.5}
.sw .meta b{display:block;color:var(--bio-ink-2);font-size:11px;font-weight:500}
.sw .meta code{color:var(--bio-mint);font-size:9.5px}
.icons{display:grid;grid-template-columns:repeat(auto-fill,minmax(92px,1fr));gap:9px}
.ic{display:flex;flex-direction:column;align-items:center;gap:8px;padding:14px 6px 11px;border-radius:10px;background:rgba(255,255,255,.02);border:1px solid var(--bio-hair);color:var(--bio-ink-2)}
.ic:hover{border-color:var(--bio-mint-line);color:var(--bio-mint)}
.ic span{font-size:10px;color:var(--bio-ink-3)}
.ic svg{width:22px;height:22px}
.motion{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:11px}
.mcard{padding:14px;border-radius:11px;background:rgba(255,255,255,.02);border:1px solid var(--bio-hair);cursor:pointer}
.mcard:hover{border-color:var(--bio-hair-2);background:rgba(255,255,255,.032)}
.mcard h3{margin:0 0 5px;font-size:12px;font-weight:600;color:var(--bio-ink)}
.mcard p{margin:0 0 10px;font-size:10.5px;color:var(--bio-ink-2);line-height:1.65}
.mcard .src{display:block;margin-top:9px;font-size:9.5px;color:var(--bio-ink-3);font-family:ui-monospace,Consolas,monospace}
.mstage{height:78px;display:flex;align-items:center;justify-content:center;border-radius:8px;background:rgba(0,0,0,.26);border:1px solid var(--bio-hair);position:relative;overflow:hidden}
/* 状态点放大样张（真机是 9px，这里 16px 好观察） */
.d-dot{position:relative;width:16px;height:16px;border-radius:50%;flex:none}
.d-dot::before{content:"";position:absolute;inset:-6px;border-radius:50%;border:1px solid transparent}
.d-run{background:radial-gradient(circle at 50% 46%, rgba(9,14,12,.92) 0 26%, rgba(9,14,12,.42) 40%, transparent 54%), var(--bio-mint);
  box-shadow:0 0 0 1px rgba(255,255,255,.14)}
.d-run::before{
  border:0;
  background:conic-gradient(from 0deg, rgba(127,217,180,0) 0 200deg, rgba(127,217,180,.5) 280deg, var(--bio-mint-2) 330deg, rgba(127,217,180,0) 358deg);
  -webkit-mask:radial-gradient(farthest-side, transparent 62%, #000 68%);
  mask:radial-gradient(farthest-side, transparent 62%, #000 68%);
  animation:bio-load 3.4s linear infinite}
.d-wait{border-radius:50% 50% 46% 54%/48% 44% 56% 52%;background:var(--bio-amber);box-shadow:0 0 0 1px rgba(255,255,255,.12)}
.d-wait::before{border-color:var(--bio-amber-ring);animation:bio-ripple 2.8s ease-out infinite}
.d-fail{background:transparent;box-shadow:inset 0 0 0 1.6px var(--bio-rose);
  clip-path:polygon(48% 0,100% 14%,86% 52%,100% 94%,50% 100%,10% 86%,16% 46%,0 12%);
  animation:bio-blink-soft 3.4s ease-in-out infinite}
.d-done{width:13px;height:13px;border-radius:2px;transform:rotate(45deg);background:var(--bio-cyan);box-shadow:0 0 0 1px var(--bio-cyan-ring)}
.d-done::before{border-color:var(--bio-cyan-ring);animation:bio-halo 1.6s var(--bio-ease-out) infinite}
/* 行级走光演示：一行 = 1px 边框 + 一段光 */
.demo-rrow{
  position:relative;display:flex;align-items:center;gap:7px;
  height:30px;padding:0 9px;border-radius:8px;overflow:hidden;
  background:rgba(150,210,185,.045);border:1px solid rgba(160,198,182,.10);
  font-size:10.5px;color:var(--bio-ink-2);white-space:nowrap;
}
.demo-rrow[data-phase="run"]{--pw-state:#7FD9B4}
.demo-rrow[data-phase="wait"]{--pw-state:#C9A87C}
.demo-rrow[data-phase="fail"]{--pw-state:#C98A8F}
.demo-rrow > span:last-child{overflow:hidden;text-overflow:ellipsis}
.toggles{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px}
.toggles button{all:unset;cursor:pointer;font-size:11px;padding:5px 12px;border-radius:999px;color:var(--bio-ink-2);background:rgba(255,255,255,.03);border:1px solid var(--bio-hair)}
.toggles button[data-on]{color:var(--bio-mint-2);background:var(--bio-mint-soft);border-color:var(--bio-mint-line)}
.note{font-size:11px;color:var(--bio-ink-3);line-height:1.9;margin:12px 0 0;max-width:780px}
.note code{color:var(--bio-mint)}
.src-table{width:100%;border-collapse:collapse;font-size:11px}
.src-table th,.src-table td{text-align:left;padding:7px 10px;border-bottom:1px solid var(--bio-hair);vertical-align:top}
.src-table th{color:var(--bio-ink-3);font-weight:500;letter-spacing:.04em;font-size:10px}
.src-table td{color:var(--bio-ink-2)}
.src-table td:first-child{color:var(--bio-ink);white-space:nowrap}
.src-table code{color:var(--bio-mint);font-size:10px}
.skintabs{display:flex;align-items:center;gap:8px;margin:18px 0 6px;font-size:11.5px;color:var(--bio-ink-3)}
.skintabs button{
  padding:4px 12px;border-radius:6px;cursor:pointer;font:11.5px/1.4 inherit;
  color:var(--bio-ink-2);background:rgba(150,210,185,.05);
  border:1px solid var(--bio-hair-2);
}
.skintabs button.on{color:var(--bio-void);background:var(--bio-mint);border-color:var(--bio-mint);font-weight:600}
.skingrid{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin:6px 0 4px}
.skcol{border:1px solid var(--bio-hair-2);border-radius:10px;padding:12px;background:rgba(255,255,255,.015)}
.skcol h3{margin:0 0 10px;font-size:12.5px;font-weight:600}
.skdemo{display:flex;flex-direction:column;gap:6px;padding:8px;border-radius:8px;background:rgba(0,0,0,.28);border:1px solid var(--bio-hair)}
.skrailWrap{display:flex;align-items:center;gap:10px;margin-top:12px;padding-top:10px;border-top:1px dashed var(--bio-hair-2)}
.skrailCap{font-size:10.5px;color:var(--bio-ink-3);width:38px;flex:none}
.skrail{position:relative;flex:none;width:40px;height:66px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;border-radius:10px;background:rgba(20,29,25,.92);border:1px solid rgba(160,198,182,.16)}
.skrail b{font-size:17px;line-height:1;color:#E7EFEB}
/* 总表里的迷你窄条：把雷达/扫描框调亮一点，否则在这尺寸下几乎看不见（只影响样张） */
.skrail .dsh-pitwall-radar{opacity:.9}
.skrail .bio-railscan{opacity:.95}
.skrail b{text-shadow:0 0 6px rgba(0,0,0,.9)}
.skrailNote{font-size:10px;color:var(--bio-ink-3);line-height:1.5}
.sklist{list-style:none;margin:10px 0 0;padding:0;display:flex;flex-direction:column;gap:6px}
.sklist li{display:flex;align-items:center;gap:7px;font-size:10.5px;color:var(--bio-ink-2)}
.sklist li i{flex:none;width:9px;height:9px;border-radius:2px}
.sklist li code{color:var(--bio-ink-3);font-size:9.5px}
.duo{display:grid;grid-template-columns:1fr 1fr;gap:14px}
.duocap{display:block;font-size:10.5px;color:var(--bio-ink-3);margin-bottom:6px}
.ultraSlot{display:flex;flex-direction:column;gap:6px;padding:8px;border-radius:8px;background:rgba(0,0,0,.28);border:1px solid var(--bio-hair);min-height:56px}
.st{font-size:9px;padding:1px 6px;border-radius:3px;font-style:normal;margin-left:6px;font-weight:500;vertical-align:1px}
.st.ok{background:rgba(127,217,180,.16);color:var(--bio-mint)}
.st.only{background:rgba(201,138,143,.14);color:var(--bio-rose)}
.src-table td.ok{color:var(--bio-mint)}
.src-table td.off{color:var(--bio-rose)}
.src-table td code{font-size:9px}
.fxTable{width:100%;border-collapse:collapse;margin:6px 0 10px;font-size:11.5px}
.fxTable th,.fxTable td{border-bottom:1px solid var(--bio-hair-2);padding:7px 8px;text-align:left;color:var(--bio-ink-2)}
.fxTable th{color:var(--bio-ink-3);font-weight:500;font-size:10.5px}
.fxTable td.off{color:var(--bio-rose)}
.fxdemo{margin:8px 0 4px;padding:8px;border-radius:8px;background:rgba(0,0,0,.28);border:1px solid var(--bio-hair)}
.fxdemo[data-fx="off"] *,.fxdemo[data-fx="off"]{animation:none!important;transition:none!important}
.toggles button.on{color:var(--bio-void);background:var(--bio-mint);border-color:var(--bio-mint);font-weight:600}
.replaybtn{
  margin-top:8px;padding:4px 10px;border-radius:6px;cursor:pointer;
  font:11px/1.4 inherit;color:#A6E8CA;background:rgba(127,217,180,.08);
  border:1px solid rgba(127,217,180,.28);
}
.replaybtn:hover{background:rgba(127,217,180,.16)}
.beats{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:7px}
.beats li{display:flex;align-items:baseline;gap:10px;padding:7px 10px;border-radius:8px;
  background:rgba(255,255,255,.022);border:1px solid var(--bio-hair)}
.beats li b{flex:none;width:58px;font-size:10.5px;color:var(--bio-cyan);font-weight:600;font-variant-numeric:tabular-nums}
.beats li span{flex:1;font-size:11px;color:var(--bio-ink-2)}
.beats li em{flex:none;font-style:normal;font-size:9.5px;color:var(--bio-ink-3);font-family:ui-monospace,Consolas,monospace}.footnote{margin-top:40px;padding-top:18px;border-top:1px solid var(--bio-hair);font-size:10.5px;color:var(--bio-ink-3);line-height:1.9}
`

// ───────────────────────────── 图标 ─────────────────────────────
const ICONS = {
  plate: '<circle cx="12" cy="12" r="8.4"/><circle cx="12" cy="12" r="4.6"/><circle cx="15.4" cy="9.6" r=".9" fill="currentColor" stroke="none"/><circle cx="10.2" cy="13.2" r=".9" fill="currentColor" stroke="none"/>',
  cell: '<circle cx="12" cy="12" r="7.2"/><circle cx="10.4" cy="10.9" r="2"/><path d="M14.2 16c1.5-.6 2.3-1.8 2.5-3.3"/>',
  helix: '<path d="M8.6 3.4c0 3.8 6.8 4.2 6.8 8s-6.8 4-6.8 9.2"/><path d="M15.4 3.4c0 3.8-6.8 4.2-6.8 8s6.8 4 6.8 9.2"/><path d="M9.8 8.4h4.4M9.8 15.6h4.4"/>',
  pipette: '<path d="M9.4 3h5.2"/><path d="M12 3v4.2"/><path d="M8.8 10.2h6.4l-1.4 7a2.5 2.5 0 0 1-3.6 0z"/><path d="M12 18.4v2.6"/>',
  incubator: '<rect x="4.2" y="3.6" width="15.6" height="16.8" rx="2.4"/><path d="M7.6 8.2h5"/><path d="M7.6 12h8.8"/><path d="M7.6 15.8h5.8"/>',
  filter: '<path d="M3.8 5.2h16.4l-6.3 7.2v6l-3.8 2.2v-8.2z"/><circle cx="9.2" cy="8.2" r=".8" fill="currentColor" stroke="none"/>',
  scan: '<path d="M4.2 8.8V5.6A1.4 1.4 0 0 1 5.6 4.2h3.2M19.8 8.8V5.6a1.4 1.4 0 0 0-1.4-1.4h-3.2M4.2 15.2v3.2a1.4 1.4 0 0 0 1.4 1.4h3.2M19.8 15.2v3.2a1.4 1.4 0 0 1-1.4 1.4h-3.2"/><path d="M3.6 12h16.8"/>',
  spore: '<circle cx="8.4" cy="14.6" r="3"/><circle cx="15.2" cy="9.8" r="2"/><circle cx="16.8" cy="16.2" r="1"/>',
  crystal: '<path d="M12 3.4 18 7v10l-6 3.6L6 17V7z"/><path d="M12 3.4v17.2M6 7l6 4 6-4"/>',
  burst: '<path d="M12 3.6v3.6M12 16.8v3.6M3.6 12h3.6M16.8 12h3.6M6.4 6.4l2.4 2.4M15.2 15.2l2.4 2.4M17.6 6.4l-2.4 2.4M8.8 15.2l-2.4 2.4"/><circle cx="12" cy="12" r="2"/>',
  loop: '<path d="M19.6 12a7.6 7.6 0 1 1-2.5-5.6"/><path d="M19.6 4.8v4.8h-4.8"/><path d="M12 9.8c1.3 0 1.9 1.3 1.9 2.4s-.6 2.4-1.9 2.4-1.9-1.3-1.9-2.4.6-2.4 1.9-2.4z"/>',
  close: '<path d="M7.4 7.4l9.2 9.2M16.6 7.4l-9.2 9.2"/><circle cx="12" cy="12" r="8.8"/>',
  whale: '<ellipse cx="10.6" cy="13.4" rx="7.4" ry="4.9"/><path d="M17.4 13.4c2.3-.2 4.1-1.1 5.6-2.6v5.2c-1.5-1.5-3.3-2.4-5.6-2.6"/><circle cx="7" cy="11.8" r=".8" fill="currentColor" stroke="none"/><path d="M5.2 14.6c1 .8 2.3 1 3.4.7"/>',
  whaleGirl: '<path d="M5.8 19.4c0-6.4 2.8-10.4 6.2-10.4s6.2 4 6.2 10.4"/><path d="M12 9V5.6"/><path d="M12 5.6c-1.4-1.1-2.4-.2-2.4 1M12 5.6c1.4-1.1 2.4-.2 2.4 1"/><circle cx="9.8" cy="14.8" r=".85" fill="currentColor" stroke="none"/><circle cx="14.2" cy="14.8" r=".85" fill="currentColor" stroke="none"/><path d="M11.2 16.8c.5.4.8.4 1.4 0"/>',
}
const icon = (n) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${ICONS[n]}</svg>`
const whale = (size = 16, sw = 1.4) => `<svg width="${size}" height="${Math.round(size * 0.66)}" viewBox="0 0 24 18" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">${ICONS.whale}</svg>`
const whaleGirl = (size = 20, sw = 1.4) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">${ICONS.whaleGirl}</svg>`

// 示波器脉搏：一条 44 长的折线，靠 stroke-dashoffset 走一遍（不重排、不合成层）
const ecgSvg = (on) => `<svg class="bio-ecg"${on ? ' data-on="1"' : ''} width="34" height="14" viewBox="0 0 44 14" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path pathLength="100" d="M0 8h9l2.5-6 3 12 3-9 2 3h5"/></svg>`

// 雷达环 + 刻度（静态 SVG，0 运行成本）
const radarSvg = () => `<svg class="bio-radar-grid" viewBox="0 0 100 100" aria-hidden="true">
  <g fill="none" stroke="currentColor" stroke-width=".7">
    <circle cx="50" cy="50" r="46"/><circle cx="50" cy="50" r="31"/><circle cx="50" cy="50" r="16"/>
  </g>
  <g stroke="currentColor" stroke-width=".9" opacity=".9">
${Array.from({ length: 72 }, (_, i) => {
  const a = (i * 5) * Math.PI / 180
  const len = i % 3 === 0 ? 7 : 4
  const x1 = 50 + Math.sin(a) * 46, y1 = 50 - Math.cos(a) * 46
  const x2 = 50 + Math.sin(a) * (46 - len), y2 = 50 - Math.cos(a) * (46 - len)
  return `    <line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`
}).join('\n')}
  </g>
</svg>`

// ───────────────────────────── 样张数据 ─────────────────────────────
const ROWS = [
  { ph: 'run', ttl: '优化模型列表并修复 Qoder', sub: '思考中 52s · deepseek-harness/default-workspace', tok: '324M' },
  { ph: 'run', ttl: 'dsh 重启后窗口位置没记忆', sub: '输出中 18s · Documents/车辆管理工作', tok: '598.8k' },
  { ph: 'wait', ttl: '整理 ETC 发票台账', sub: '等了2h · 有工具报错 FS_EDIT_NOT_FOUND', tok: '644.2M', ctx: ['warn', 82], avatar: true },
  { ph: 'fail', ttl: '统计车辆公里数', sub: '有工具报错 JOB_NOT_FOUND · 卡住了 3m', tok: '12.4M', ctx: ['danger', 96] },
  { ph: 'done', ttl: '安装 ui-taste 技能', sub: '刚刚 · projects/today · main', tok: '1.0B', cur: true, fresh: true },
  { ph: 'idle', ttl: '查询云D01639对应车辆', sub: '1 小时前 · Documents/车辆管理工作', tok: '' },
]
const DOT_ATTR = { run: ' data-run="1"', wait: ' data-ping="1"', fail: ' data-fail="1"', done: ' data-done="1" data-fresh="1"', idle: '' }

// 3×3 像素状态点：9 个 i 子元素（CSS 按 state 决定哪些亮、怎么动）
const PIXELS = '<i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i>'
const pixelDot = (attrs) => `<span class="${PREFIX}-dot" aria-hidden="true"${attrs}></span>`

// 完成动画：只在「刚跑完」的那一行出现，演完就停（没有 .bio-burst 的行什么都不多）
const burstHtml = () => `<span class="bio-burst" aria-hidden="true"><i class="b-wipe"></i><i class="b-ring"></i><i class="b-core"></i><i class="b-px"></i><i class="b-star"></i></span>`
// v6 完成演出：闪光 + 12 道射线 + 双冲击波 + 白热横杆 + 霓虹点亮 + 印章砸落
const ultraHtml = () => '<span class="bio-ultra" aria-hidden="true">'
  + '<i class="u-flash"></i><i class="u-rays"></i>'
  + '<i class="u-ring"></i><i class="u-ring r2"></i>'
  + '<i class="u-bar"></i><i class="u-neon"></i><i class="u-stamp"></i></span>'

// 过关金条：一道斜向金光滑过整行（可单独用，也可与上面的像素结晶叠着用）
const clearHtml = () => `<span class="bio-clear" aria-hidden="true"><i></i></span>`

const rowHtml = (r, beamDelay) => `
            <div class="${PREFIX}-row" data-phase="${r.ph}"${r.cur ? ' data-cur="1"' : ''}${r.fresh ? ' data-fresh="1"' : ''}>
              ${r.fresh ? ultraHtml() + burstHtml() : ''}
              ${beamDelay === undefined ? '' : `<span class="bio-rowbeam" aria-hidden="true"><i style="--d:${beamDelay}s"></i></span>`}
              ${pixelDot(DOT_ATTR[r.ph] || '')}
              <span class="${PREFIX}-txt">
                <span class="${PREFIX}-ttl">${r.ttl}</span>
                <span class="${PREFIX}-sub">${r.sub.replace(/(有工具报错[^·]*|卡住了[^·]*|等了2h)/g, '<b data-tone="' + (r.ph === 'wait' ? 'warn' : 'bad') + '">$1</b>')}</span>
              </span>
              ${r.tok ? `<span class="${PREFIX}-tok">${r.tok}</span>` : ''}
              ${r.avatar ? `<span class="bio-avatar" title="鲸鱼娘在等你">${whaleGirl(14, 1.5)}</span>` : ''}
              ${r.ctx ? `<span class="${PREFIX}-ctx" data-level="${r.ctx[0]}">${r.ctx[1]}%</span>` : ''}
            </div>`

// 培养孔方格：8 个随机位置、随机延迟
const wellCells = () => {
  const spots = [[2, 14], [7, 52], [4, 78], [9, 30], [1, 44]]
  return spots.map(([cx, cy], i) =>
    `<i style="left:${cx * 38 + 9}px;top:${cy}px;animation-delay:${(i * 1.4 + 0.5).toFixed(1)}s"></i>`).join('')
}
// 回波点：角度→延迟，扫过才亮（6s 一圈）
const blips = () => {
  const list = [[42, 30], [128, 20], [214, 34], [300, 26]]
  return list.map(([deg, r]) =>
    `<i class="bio-blip" style="--a:${deg}deg;--r:${r}px;--d:${((deg / 360) * 6).toFixed(2)}s"></i>`).join('')
}

const cardHtml = (mode, rows, opts = {}) => {
  // 只给前 4 个「在跑」的行挂走光；延迟错开，免得四段光同步得像跑马灯
  let runSeen = 0
  const body = rows.map((r) => {
    let d
    if (r.ph === 'run' && runSeen < 4) {
      d = (runSeen * 1.1).toFixed(1)
      runSeen += 1
    }
    return rowHtml(r, d)
  }).join('\n')
  const quiet = runSeen === 0 ? ' data-quiet="1"' : ''
  return `
        <div class="${PREFIX}-node">
          <div class="${PREFIX}-card" data-mode="${mode}" data-density="cozy" data-busy="1"${quiet} style="width:${mode === 'compact' ? 264 : 344}px">
            <span class="bio-beam" aria-hidden="true"><i></i></span>
            <span class="bio-holo" aria-hidden="true"><i></i></span>
            <span class="bio-gloss" aria-hidden="true"><i></i></span>
            <span class="bio-corner" data-at="tl"></span><span class="bio-corner" data-at="tr"></span>
            <span class="bio-corner" data-at="bl"></span><span class="bio-corner" data-at="br"></span>
            <div class="bio-scan"${opts.scan ? ' data-on="1"' : ''}><i></i></div>
            <div class="${PREFIX}-head">
              <span class="bio-aurora" aria-hidden="true"><i></i><i></i></span>
              <span class="${PREFIX}-grip"><span></span><span></span><span></span></span>
              <span class="bio-brand">${whale(18, 1.3)}</span>
              <span class="${PREFIX}-h">会话看板</span>
              <span class="${PREFIX}-seg"><button>本工作区</button><button data-on>全部</button></span>
              <button class="${PREFIX}-w" title="宽度">${icon('pipette')}</button>
              <button class="${PREFIX}-x" title="收起">${icon('close')}</button>
            </div>
            <div class="${PREFIX}-search"><input placeholder="搜索标题或目录…" readonly></div>
            <div class="${PREFIX}-filters">
              <button data-on>全部 6</button><button>等我 1</button><button>在跑 2</button><button data-fail>失败 1</button>
            </div>
            <div class="${PREFIX}-body">
              <div class="bio-wellgrid" aria-hidden="true">${wellCells()}</div>
${body}
            </div>
            <div class="${PREFIX}-foot">
              <span class="${PREFIX}-badge" style="flex-direction:row;gap:4px"><i style="background:#7FD9B4;margin-bottom:0"></i><b>2 在跑</b></span>
              <span class="${PREFIX}-badge" style="flex-direction:row;gap:4px"><i style="background:#C9A87C;margin-bottom:0"></i><b>1 待处理</b></span>
              <span class="${PREFIX}-badge" style="flex-direction:row;gap:4px"><i style="background:#C98A8F;margin-bottom:0"></i><b>1 失败</b></span>
              <button class="${PREFIX}-more">另有 <b>164</b> · 展开</button>
              ${ecgSvg(true)}
              <span class="${PREFIX}-tok" style="margin-left:auto">20.1B tok</span>
            </div>
          </div>
        </div>`
}

const radarHtml = (tone, need, runN, busy) => `
          <div class="bio-radar"${busy ? ' data-busy="1"' : ''}${tone ? ` data-tone="${tone}"` : ''} style="width:64px;height:64px">
            ${radarSvg()}
            <span class="bio-radar-sweep"></span>
            ${busy ? blips() : ''}
            <span class="bio-core">${need}<small>${runN ? runN + ' 跑' : '空闲'}</small></span>
          </div>`

const REEL = `
          <div class="stage-reel">
            <div><b>先生</b> 这份台账把 8 月的油量也带进来</div>
            <div><span class="k">›</span> 读取任务输出 · pws-bc4838d4d0f4fe2 · 已完成</div>
            <div><span class="k">›</span> 运行命令 · Verify 3.1.311 deployment</div>
            <div>已按 8 月口径重算：柴油 12 台、汽油 41 台，合计 53 台；差额来自两辆新增车。</div>
            <div><span class="k">›</span> 写入 · Documents/车辆管理/台账.xlsx 4.2 KB</div>
            <div>要不要顺手把百公里油耗那张也重算一遍？</div>
            <div><b>先生</b> 先放着，把 ETC 那批发票核完再说。</div>
          </div>`

// ───────────────────────────── 页面 ─────────────────────────────
const html = `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="color-scheme" content="dark">
<meta name="description" content="会话看板 · 生物仪表皮肤 v3：在跑行的边框走光、雷达扫描、培养孔方格、翻牌数字、磨砂颗粒（单文件零依赖）">
<title>会话看板 · 生物仪表皮肤 v4</title>
<style>
:root{
  /* 宿主深色主题真实色值（真机采样），皮肤在它上面做「稍偏绿 + 半透明」 */
  --dsw-alias-card-fill:#212123;
  --dsw-alias-label-primary:#e8e8ea;
  --dsw-alias-label-secondary:#8a8f98;
  --dsw-alias-label-tertiary:#6b7280;
  --dsw-alias-border-l2:rgba(255,255,255,.10);
  --dsw-alias-border-l3:#3d3d40;
  --dsw-alias-interactive-bg-hover:rgba(255,255,255,.06);
  --dsw-alias-interactive-bg-active:rgba(255,255,255,.05);
  --dsw-alias-state-error-primary:#e5484d;
  --dsw-alias-state-warn-primary:#f5a524;
  --dsw-alias-state-success-primary:#12a150;
  --dsw-alias-brand-primary:#4c9aff;
${TOKENS}
}
/* ① 插件真身 CSS（布局/尺寸/间距） */
${BASE_CSS}
.${PREFIX}-node{position:static !important;transform:none !important;width:auto;transition:none !important}
/* ② 皮肤覆盖层 */
${SKIN}
</style></head>
<body>
<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
  <filter id="bio-goo">
    <feGaussianBlur in="SourceGraphic" stdDeviation="3.2" result="blur"/>
    <feColorMatrix in="blur" mode="matrix"
      values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 19 -8" result="goo"/>
    <feComposite in="SourceGraphic" in2="goo" operator="atop"/>
  </filter>
</defs></svg>
<div class="wrap" id="skinroot">
  <div class="skintabs" role="group" aria-label="皮肤">
    <span>皮肤</span>
    <button type="button" data-skinpick="biotech" class="on">生物仪表</button>
    <button type="button" data-skinpick="cyber">赛博仪表</button>
    <button type="button" data-skinpick="none">原版</button>
  </div>
  <div class="hero">
    <div>
      <h1>会话看板 · <em>仪表</em>皮肤 <span style="font-size:12px;color:var(--bio-ink-3);font-weight:400">v5</span></h1>
      <p>元素与动画不是凭感觉画的，是从两个成熟项目里扒实现再改写：<b>magicui</b>（行级走光、磨砂颗粒、方格点亮、进度环）与
      <b>react-bits</b>（雷达环/刻度/扫描尾迹/回波点）。面是半透明近黑，每套皮肤只有一个低饱和强调色；
      行首竖线已删，状态全交给一个点。</p>
      <p style="margin-top:8px;color:var(--bio-ink-2);font-size:12px">现在有<b>两套皮肤</b>：<b>生物仪表</b>（薄荷 / 大圆角 / 磨砂颗粒）与 <b>赛博仪表</b>（电蓝 / 小圆角 / 扫描线）。顶部「皮肤」三个按钮可直接切换，切换只换令牌、不动结构。</p>
    </div>
    <span class="tag">v5 · 2026-11-21 · 两套皮肤 / 三态切换 / 全息 · gooey · 故障</span>
  </div>

  <h2>00 出处 <em>每条都标了「真用着 / 只在样张 / 未接入」，并给出 client.js 行号（2026-11-21 复核）</em></h2>
  <table class="src-table">
    <tr><th>元素 / 动画</th><th>出处文件</th><th>扒到的关键做法</th><th>状态</th></tr>
    <tr>
      <td>行级走光</td>
      <td><code>magicui/border-beam.tsx</code></td>
      <td>外层 1px 透明边框 + 双层 mask 求交只留边框；内层 44px 光沿 <code>offset-path:rect(… round 10px)</code> 巡游（面板那层是 round 14px）</td>
      <td class="ok">真用着<br><code>client.js:764/786</code></td>
    </tr>
    <tr>
      <td>边框流光</td>
      <td><code>magicui/shine-border.tsx</code></td>
      <td>径向渐变走位 + <code>mask-composite:exclude</code>，只让边框那 1px 显色</td>
      <td class="ok">真用着（改为全息边 <code>.bio-holo</code>）<br><code>client.js:792/810</code></td>
    </tr>
    <tr>
      <td>磨砂颗粒</td>
      <td><code>magicui/noise-texture.tsx</code></td>
      <td><code>feTurbulence(fractalNoise)</code> → <code>feFunc slope</code> 压平，做成内联 SVG 平铺</td>
      <td class="ok">真用着<br><code>client.js:833/839</code></td>
    </tr>
    <tr>
      <td>培养孔方格</td>
      <td><code>magicui/animated-grid-pattern.tsx</code></td>
      <td>稀疏方格随机「亮起→熄灭」，只动 opacity</td>
      <td class="off">未接入（只有 CSS，无渲染节点）<br>样张里作风格备选</td>
    </tr>
    <tr>
      <td>雷达</td>
      <td><code>react-bits/Backgrounds/Radar</code></td>
      <td>收起态：双环 + 40° conic 扫描束 + 3 颗回波；样张那枚大盘另有刻度（每 5° 一根、每三根加长）</td>
      <td class="ok">真用着（收起态 <code>.pw-radar</code>）<br>样张另有一枚 64px 大盘</td>
    </tr>
    <tr>
      <td>进度环</td>
      <td><code>magicui/animated-circular-progress-bar.tsx</code></td>
      <td><code>strokeDasharray = percent × (周长/100)</code></td>
      <td class="off">未接入（客户端只在心电线上用 <code>stroke-dasharray</code>）</td>
    </tr>
  </table>
  <p class="note">
    复核方式：<code>grep</code> 关键实现 + 命中行号；只命中 CSS 而没有任何渲染节点的，一律判「未接入」。
    <b>上一版把三行写成「真机在用」，实际一是无节点、二是刻度描述错、三是根本没做</b>——已改。
  </p>
  <h2>01 令牌</h2>
  <div class="swatch">
    <div class="sw"><div class="chip" style="background:rgba(19,27,23,.74)"></div><div class="meta"><b>面板</b>surface · <code>rgba(19,27,23,.74)</code></div></div>
    <div class="sw"><div class="chip" style="background:rgba(150,210,185,.045)"></div><div class="meta"><b>行底</b>row · <code>mint 4%</code></div></div>
    <div class="sw"><div class="chip" style="background:rgba(160,198,182,.10)"></div><div class="meta"><b>发丝线</b>hair · <code>rgba(160,198,182,.10)</code></div></div>
    <div class="sw"><div class="chip" data-token="mint" style="background:#7FD9B4"></div><div class="meta"><b>强调色</b>mint · <code data-tokenval="mint">#7FD9B4</code></div></div>
    <div class="sw"><div class="chip" data-token="mint-2" style="background:#A6E8CA"></div><div class="meta"><b>强调色（亮）</b>mint-2 · <code data-tokenval="mint-2">#A6E8CA</code></div></div>
    <div class="sw"><div class="chip" data-token="amber" style="background:#C9A87C"></div><div class="meta"><b>等我</b>amber · <code>#C9A87C</code></div></div>
    <div class="sw"><div class="chip" data-token="rose" style="background:#C98A8F"></div><div class="meta"><b>失败</b>rose · <code>#C98A8F</code></div></div>
    <div class="sw"><div class="chip" style="background:rgba(var(--bio-celebrate),1)"></div><div class="meta"><b>庆祝色</b>celebrate · <code>--bio-celebrate</code></div></div>
    <div class="sw"><div class="chip" data-token="cyan" style="background:#8FB9C9"></div><div class="meta"><b>完成</b>cyan · <code>#8FB9C9</code></div></div>
    <div class="sw"><div class="chip" style="background:#E7EFEB"></div><div class="meta"><b>主字</b>ink · <code>#E7EFEB</code></div></div>
    <div class="sw"><div class="chip" style="background:#9AA9A4"></div><div class="meta"><b>次字</b>ink-2 · <code>#9AA9A4</code></div></div>
    <div class="sw"><div class="chip" style="background:#67746F"></div><div class="meta"><b>三级</b>ink-3 · <code>#67746F</code></div></div>
    <div class="sw"><div class="chip" style="background:#070B09"></div><div class="meta"><b>画布</b>void · <code>#070B09</code></div></div>
  </div>

  <h2>02 面板 <em>压在正文上，看它透成什么样；在跑行的框上有光在走（最多 4 行，逐行错开 1.1s）</em></h2>
  <div class="grid">
    <div class="col">
      <p class="cap">满宽 344px · <b>玻璃 + HUD 角标</b>（培养孔方格是样张装饰，真机未接入）；在跑行框上有光</p>
      <div class="stage" style="width:392px">
        ${REEL}
${cardHtml('full', ROWS, { scan: false })}
      </div>
    </div>
    <div class="col">
      <p class="cap">中间态 264px</p>
      <div class="stage" style="width:310px">
        ${REEL}
${cardHtml('compact', ROWS.slice(0, 4))}
      </div>
    </div>
    <div class="col">
      <p class="cap">样张里的 <b>64px 大盘</b>（环 + 刻度 + 扫描 + 回波）；真机收起态是 32px 缩水版，只留双环 + 扫描 + 3 回波，没有刻度</p>
      <div class="stage" style="padding:22px">
        <div style="display:flex;gap:18px;align-items:center">
${radarHtml('fail', 3, 2, true)}
${radarHtml('wait', 2, 1, true)}
${radarHtml('idle', 0, 0, false)}
        </div>
      </div>
      <p class="cap" style="margin-top:12px">扫过才亮的回波点（延迟＝角度/360×6s）</p>
    </div>
  </div>

  <h2>03 状态点 <em>一个点说清四态</em></h2>
  <div class="motion">
    <div class="mcard"><h3>在跑 · 弧 + 卫星</h3><p>外圈 3.4s 一圈的弧，中心是细胞核。慢，但一直活着。</p>
      <div class="mstage"><span class="d-dot d-run"></span></div></div>
    <div class="mcard"><h3>等我 · 一圈涟漪</h3><p>2.8s 荡出一次，只荡一圈。点是不规则细胞。</p>
      <div class="mstage"><span class="d-dot d-wait"></span></div></div>
    <div class="mcard"><h3>失败 · 破膜轻闪 <i class="st only">仅样张</i></h3><p>3.4s 一次明暗，膜上留缺口。要你注意，但不扎眼。</p>
      <div class="mstage"><span class="d-dot d-fail"></span></div></div>
    <div class="mcard"><h3>完成 · 沉成菱形</h3><p>转 45°，只放一次 1s 光晕，之后完全静止。</p>
      <div class="mstage"><span class="d-dot d-done"></span></div></div>
  </div>
  <h2>04 动画 <em>全部只动 transform / opacity（由 test/meta.mjs 强制）；下面每张都标了是否进了真机</em></h2>
  <div class="motion">
    <div class="mcard"><h3>bio-rowtravel · 在跑的行走光 <i class="st ok">真机</i></h3><p>光走在这一行的 1px 边框上（4.4s 一圈）。<b>只有「在跑」的行有</b>——光在走＝它还在动，停下光就没了。</p>
      <div class="mstage" style="padding:10px 12px;flex-direction:column;gap:6px;align-items:stretch">
        <div class="demo-rrow" data-phase="run"><span class="bio-rowbeam"><i style="--d:0s"></i></span><span class="d-dot d-run" style="width:9px;height:9px"></span><span>优化模型列表并修复 Qoder · 思考中 52s</span></div>
        <div class="demo-rrow" data-phase="wait"><span class="d-dot d-wait" style="width:9px;height:9px"></span><span>整理 ETC 发票台账 · 等我（无光）</span></div>
        <div class="demo-rrow" data-phase="fail"><span class="d-dot d-fail" style="width:9px;height:9px"></span><span>统计车辆公里数 · 失败（无光）</span></div>
      </div>
      <span class="src">A · magicui/border-beam.tsx（已下沉到行级）</span></div>
    <div class="mcard"><h3>bio-cell · 培养孔点亮 <i class="st only">仅样张</i></h3><p>8 格随机「亮→灭」，9s 一轮，延迟错开；只有 opacity。<b>真机未接入</b>，只在样张里作风格备选。</p>
      <div class="mstage"><div class="bio-wellgrid" style="position:absolute;inset:0">${wellCells()}</div></div>
      <span class="src">D · magicui/animated-grid-pattern.tsx</span></div>
    <div class="mcard"><h3>bio-load · 雷达扫掠 <i class="st only">仅样张（大盘 6s）</i></h3><p>conic-gradient 6s 一圈，尾部靠角度分布做衰减；回波点延迟跟角度同步。</p>
      <div class="mstage">${radarHtml('', 0, 0, true)}</div>
      <span class="src">E · react-bits/Backgrounds/Radar</span></div>
    <div class="mcard"><h3>bio-scanline · 扫描线 <i class="st only">仅样张</i></h3><p>一条 56px 渐变自上而下 7.5s。<b>真机未接入</b>：客户端里只有 CSS，右键菜单也没有这一项（旧文案写「可开」是错的）。</p>
      <div class="mstage" style="padding:0"><div class="bio-scan" data-on="1" style="position:absolute;inset:0"><i></i></div></div>
      <span class="src">— 自建（呼应 Radar 的波束）</span></div>
    <div class="mcard"><h3>bio-flap · 翻牌数字 <i class="st ok">真机（token 位 · 仅完整档）</i></h3><p>token 数变化时，<b>只有变了的那几位</b>向上滚一格 0.38s；位数/单位跳档（998M→1B）改成整串上浮淡入。<b>轻量档与关闭档不翻</b>（退化成纯文本）。</p>
      <div class="mstage"><span id="flapdemo" style="font-size:14px;color:#9AA9A4"><b style="color:#7FD9B4">324</b>M tok</span></div>
      <span class="src">— 自建（机场翻牌式）</span></div>
    <div class="mcard"><h3>bio-sweep · 悬停扫光 <i class="st only">仅样张</i></h3><p>行悬停一道斜光扫过一次 0.66s；不循环、不位移。</p>
      <div class="mstage"><span style="width:150px;height:30px;border-radius:8px;background:rgba(150,210,185,.05);border:1px solid rgba(160,198,182,.12);display:grid;place-items:center;font-size:10px;color:#67746F">悬停我</span></div>
      <span class="src">— 自建</span></div>
    <div class="mcard"><h3>bio-ecg · 示波器脉搏 <i class="st ok">真机（表头）</i></h3><p>底栏一条 26px 折线，stroke-dashoffset 走一遍 3.2s；有心跳才显示。</p>
      <div class="mstage">${ecgSvg(true)}</div>
      <span class="src">— 自建（仪表味）</span></div>
  </div>

  <h2>05 图标 <em>22px / 1.5 描边 / currentColor</em></h2>
  <div class="icons">
    ${Object.keys(ICONS).map((k) => `<div class="ic">${icon(k)}<span>${k}</span></div>`).join('\n    ')}
  </div>

  <h2>08 艺术层 <em>四处「有意思但不吵」的手艺</em></h2>
  <div class="motion">
    <div class="mcard"><h3>全息虹彩边 <i class="st ok">真机</i></h3><p>整块 conic 彩虹在 mask 里自转（16s），只留 1px 环。动的是 transform，走合成层，不重排。</p>
      <div class="mstage" style="padding:0">
        <div style="position:relative;width:190px;height:60px;border-radius:10px;background:rgba(20,29,25,.9);border:1px solid rgba(160,198,182,.16)">
          <span class="bio-holo" style="opacity:.85"><i></i></span>
        </div>
      </div>
      <span class="src">— 自建（mask + conic 自转）</span></div>

    <div class="mcard"><h3>细胞团 · gooey <i class="st only">仅样张</i></h3><p>四个点各走各的，被一层 SVG 滤镜（blur + 对比）融成一团原生质；像显微镜下正在分裂的细胞。</p>
      <div class="mstage"><div class="bio-goo"><div class="bio-goo-in"><i></i><i></i><i></i><i></i></div><span class="bio-goo-core">3</span></div></div>
      <span class="src">— 自建（feGaussianBlur + feColorMatrix）</span></div>

    <div class="mcard"><h3>极光流动 <i class="st ok">真机</i></h3><p>表头背后两团低饱和柔光 17s / 21s 互相穿过；只动 transform，静帧也能看出层次。</p>
      <div class="mstage" style="padding:0;background:rgba(10,16,13,.9)">
        <div style="position:relative;width:100%;height:100%;overflow:hidden">
          <span class="bio-aurora" style="opacity:.9"><i></i><i></i></span>
        </div>
      </div>
      <span class="src">— 自建（径向渐变 + 平移）</span></div>

    <div class="mcard"><h3>失败故障</h3><p>RGB 分离 + 两帧抖动，3.4s 里只闪 0.1s。只在失败那一行，其它行一点不吵。</p>
      <div class="mstage"><span style="font-size:13px;font-weight:500;color:var(--bio-rose);animation:bio-glitch 3.4s steps(1,end) infinite">统计车辆公里数</span></div>
      <span class="src">— 自建（text-shadow 分离 + translateX）</span></div>

    <div class="mcard"><h3>3D 翻牌数字</h3><p>机场翻牌那种：每位绕 X 轴翻 180°（0.42s）。token 数变化时只翻变的那一位。</p>
      <div class="mstage"><span id="flap3d" style="font-size:12px;color:var(--bio-ink-2)"><span class="bio-flap3d"><span>3</span><span>2</span><span>4</span></span>M tok</span></div>
      <span class="src">— 思路参 react-bits/SplitFlapText</span></div>

    <div class="mcard"><h3>状态词解码</h3><p>状态从「思考中」变「输出中」时，先跳 5 帧乱码再落字（36ms/帧）。改字有过程感，不突兀。</p>
      <div class="mstage"><span class="bio-decode" style="font-size:12px;color:var(--bio-ink-2)">状态：<b id="decode">思考中</b></span></div>
      <span class="src">— 思路参 react-bits/DecryptedText</span></div>
  </div>
  <p class="note">
    这六样里，<b>全息虹彩边</b> 与 <b>极光流动</b> 建议默认开（都是 transform，几乎零成本）；
    <b>细胞团</b> 用在收起态代替数字环；<b>失败故障</b> 只在 fail 行；<b>翻牌</b> 与 <b>解码</b> 是 JS 小件，随状态变化触发。
  </p>

  <h2>09 完成演出 <em>v6 现状：金条 0.72s + 六拍 1.6s，逐层时间轴（2026-11-21 复核）</em></h2>
  <div class="grid">
    <div class="col">
      <p class="cap">现状 · <b>金条 + 六拍</b>（≈1.6s）</p>
      <div class="stage" style="width:406px;padding:16px 14px">
        <div id="doneReplay"></div>
      </div>
    </div>
    <div class="col">
      <p class="cap">单看 · <b>过关金条</b>（0.72s linear）</p>
      <div class="stage" style="width:406px;padding:16px 14px">
        <div id="clearReplay"></div>
      </div>
    </div>
    <div class="col">
      <p class="cap">早期的 <b>像素结晶</b>（已归档，保留备选）</p>
      <div class="stage" style="width:406px;padding:16px 14px">
        <div id="bothReplay"></div>
      </div>
    </div>
  </div>
  <p class="note" style="max-width:860px">
    三个都是<b>每 3.2s 自动重播</b>，点一下也会重播。金条管时间——一条线从左走到右，读得出「完成了」；
    六拍管分量——白光、射线、冲击波、横杆、霓虹、印章依次压上来。
    <b>扫完绝不回环</b>：循环的庆祝会变成噪音，所以金条与六拍都只跑一次（<code>forwards</code>）。
  </p>

  <p class="cap" style="margin-top:14px">v6 逐层时间轴（数值取自 CSS，不是估的）</p>
  <table class="fxTable">
    <thead><tr><th>层</th><th>起点</th><th>参数</th><th>作用</th></tr></thead>
    <tbody>
      <tr><td>过关金条 <code>.bio-clear i</code></td><td>0ms</td><td><code>skewX(-18°)</code> · <b>0.72s linear</b></td><td>时间：从左扫到右，读得出「完成」</td></tr>
      <tr><td>白光闪 <code>.u-flash</code></td><td>0ms</td><td><code>steps(3)</code> · 0.9s</td><td>先把画面「闪白」，压住噪点</td></tr>
      <tr><td>射线 <code>.u-rays</code></td><td>0ms</td><td>conic 2.2° 亮 / 30° 间隔 · 1.15s</td><td>12 道放射光，制造爆发感</td></tr>
      <tr><td>冲击波 <code>.u-ring</code> ×2</td><td>0ms / 120ms</td><td><code>scale .28 → 7</code> · 1.05s</td><td>双层扩散，第二环错开 120ms</td></tr>
      <tr><td>白热横杆 <code>.u-bar</code></td><td>0ms</td><td><code>scaleX 0 → 1.02</code> · 0.58s</td><td>一道白热横扫，像过线</td></tr>
      <tr><td>霓虹点亮 <code>.u-neon</code></td><td>0ms</td><td><code>steps(1)</code> 不规则 · 1.6s</td><td>整条边框忽明忽暗地「通电」</td></tr>
      <tr><td>印章 <code>.u-stamp</code></td><td>750ms</td><td><code>scale 2.4 → .9 → 1</code> · 1.3s</td><td>砸下来一个 √（赛博是方形电路章）</td></tr>
      <tr><td>未读呼吸 <code>.bio-unread</code></td><td>完成后常驻</td><td>2.6s 循环 · 上限 6 行</td><td>没点开就一直呼吸，直到确认</td></tr>
      <tr><td>面板闪光</td><td>同一时刻</td><td>0.52s · 峰值不透明度 0.21</td><td>整块面板亮一下（实测 +27.5%）</td></tr>
    </tbody>
  </table>
  <p class="note">
    金条用 <code>--bio-celebrate</code>（生物仪表金 <code>#FFD37A</code>／赛博电蓝 <code>#6FD3F2</code>），
    与四个状态色不同族——它只在完成那一瞬间出现，<b>绝不进静态配色</b>。
    早期「像素结晶」一版已归档为备选，不再随皮肤出。
  </p>
  <h2>10 本轮新增 <em>收起态雷达 · 面板闪光 · 未读呼吸 · 表头心电</em></h2>
  <div class="motion">
    <div class="mcard"><h3>收起态雷达</h3><p>44px 窄条塞不下大雷达，缩到主数字那一点上：外环 + 内环 + 40° 扫描尾迹 + 3 颗回波。没有在跑就不渲染。</p>
      <div class="mstage" style="padding:16px">
        <div>
          <div style="position:relative;width:44px;height:76px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;border-radius:12px;background:rgba(20,29,25,.92);border:1px solid rgba(160,198,182,.16)">
            <span class="${PREFIX}-radar"><i class="sweep"></i><i class="blip b1"></i><i class="blip b2"></i><i class="blip b3"></i></span>
            <b style="position:relative;z-index:2;font-size:19px;line-height:1;color:#E7EFEB">0</b>
            <span style="position:relative;z-index:2;font-size:11px;color:#9AA9A4">1</span>
          </div>
        </div>
      </div>
      <span class="src">— 自建（环 + 扫描 + 回波，全屏 1 个）</span></div>

    <div class="mcard"><h3>面板闪光</h3><p>完成那一刻整块面板亮一下：31ms 冲到峰值（0.21），0.52s 归零。实测整块平均亮度 <b>+27.5%</b>。</p>
      <div class="mstage">
        <div id="flashDemo" data-panel-flash="0" class="${PREFIX}-card" style="position:relative;width:210px;height:92px;padding:0;border-radius:10px;overflow:hidden">
          <span class="bio-panel-flash"></span>
          <span style="position:absolute;left:12px;top:12px;font-size:11px;color:#9AA9A4">整块面板</span>
        </div>
      </div>
      <button type="button" data-replay="flash" class="replaybtn">重播闪光</button></div>

    <div class="mcard"><h3>未读完成</h3><p>跑完没点开的行一直带金色呼吸描边 + 右上像素星章，直到点开确认。不随「90 秒窗口」消失。</p>
      <div class="mstage" style="padding:14px;align-items:stretch">
        <div style="display:flex;flex-direction:column;gap:6px">
          <div class="${PREFIX}-row" data-phase="done" data-unread="1" style="position:relative">
            <span class="bio-unread" aria-hidden="true"></span>
            <span class="${PREFIX}-dot" data-done="1" aria-hidden="true"></span>
            <span class="${PREFIX}-txt"><span class="${PREFIX}-ttl">装 ui-taste 技能</span><span class="${PREFIX}-sub">刚刚 · 还没点开</span></span>
            <span class="${PREFIX}-tok">1.0B</span>
          </div>
        </div>
      </div>
      <span class="src">— 描边只呼吸 opacity · 上限 6 行</span></div>

    <div class="mcard"><h3>表头心电线</h3><p>平时是暗的静息线（.28），完成瞬间描一遍并亮到 1（0.95s）。</p>
      <div class="mstage">
        <span style="display:flex;align-items:center;gap:10px">
          <svg id="ecgDemo" class="${PREFIX}-ecg" width="34" height="14" viewBox="0 0 44 14" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path pathLength="100" d="M0 8h9l2.5-6 3 12 3-9 2 3h5"/></svg>
          <span style="font-size:11px;color:#67746F">会话看板</span>
        </span>
      </div>
      <button type="button" data-replay="ecg" class="replaybtn">重播心电</button></div>
    <div class="mcard" style="grid-column:1/-1"><h3>完成演出 · 两套皮肤</h3><p>同一行结构，两套皮肤各演各的：生物仪表是射线/冲击波/霓虹/金√；赛博是数据流冲刷/横线压扁/方形电路章。</p>
      <div class="duo">
        <div>
          <span class="duocap">生物仪表</span>
          <div data-skin="biotech" id="ultraBio" class="ultraSlot"></div>
          <button type="button" data-replay="ultra-bio" class="replaybtn">重播</button>
        </div>
        <div>
          <span class="duocap">赛博仪表</span>
          <div data-skin="cyber" id="ultraCyber" class="ultraSlot"></div>
          <button type="button" data-replay="ultra-cyber" class="replaybtn">重播</button>
        </div>
      </div></div>  </div>
  <p class="note">
    另有一项不进样张：<b>皮肤开关</b>（右键表头 →「皮肤：生物仪表 / 原版」）。
    切回原版时这些节点<b>根本不再渲染</b>——实测 <code>[class*=bio-]</code> 命中 0 个，不是靠 CSS 藏。
  </p>

  <h2>12 三态总表 <em>生物仪表 / 赛博仪表 / 原版，一页看全</em></h2>
  <div class="skingrid">
    <div class="skcol">
      <h3>生物仪表</h3>
      <div class="skdemo" data-skin="biotech">
        <div class="${PREFIX}-row" data-phase="run" style="position:relative">
          <span class="bio-rowbeam" aria-hidden="true"><i></i></span>
          <span class="${PREFIX}-dot" data-run="1"></span>
          <span class="${PREFIX}-txt"><span class="${PREFIX}-ttl">优化模型列表</span><span class="${PREFIX}-sub">在跑</span></span>
        </div>
        <div class="${PREFIX}-row" data-phase="done" data-unread="1" style="position:relative">
          <span class="bio-unread" aria-hidden="true"></span>
          <span class="${PREFIX}-dot" data-done="1"></span>
          <span class="${PREFIX}-txt"><span class="${PREFIX}-ttl">装 ui-taste 技能</span><span class="${PREFIX}-sub">刚完成</span></span>
        </div>
      </div>
      <ul class="sklist">
        <li><i style="background:#7FD9B4"></i>主色 <code>#7FD9B4</code> 薄荷</li>
        <li><i style="background:rgba(19,27,23,.9);border:1px solid rgba(160,198,182,.3)"></i>圆角 14px · 磨砂颗粒</li>
        <li><i style="background:#FFD37A"></i>庆祝色 金 · 完成=射线+冲击波+霓虹</li>
        <li><i style="background:#C9A87C"></i>在跑边框：一段光沿框巡游 4.4s</li>
      </ul>
      <div class="skrailWrap">
        <span class="skrailCap">收起态</span>
        <div class="skrail">
          <span class="${PREFIX}-radar" aria-hidden="true"><i class="sweep"></i><i class="blip b1"></i><i class="blip b2"></i><i class="blip b3"></i></span>
          <b style="position:relative;z-index:2">0</b>
          <span style="position:relative;z-index:2;font-size:10px;opacity:.7">1</span>
        </div>
        <span class="skrailNote">圆雷达（环 + 扫描 + 回波 3.6s）</span>
      </div>
    </div>

    <div class="skcol">
      <h3>赛博仪表</h3>
      <div class="skdemo" data-skin="cyber">
        <div class="${PREFIX}-row" data-phase="run" style="position:relative">
          <span class="bio-rowbeam" aria-hidden="true"><i></i></span>
          <span class="${PREFIX}-dot" data-run="1"></span>
          <span class="${PREFIX}-txt"><span class="${PREFIX}-ttl">优化模型列表</span><span class="${PREFIX}-sub">在跑</span></span>
        </div>
        <div class="${PREFIX}-row" data-phase="done" data-unread="1" style="position:relative">
          <span class="bio-unread" aria-hidden="true"></span>
          <span class="${PREFIX}-dot" data-done="1"></span>
          <span class="${PREFIX}-txt"><span class="${PREFIX}-ttl">装 ui-taste 技能</span><span class="${PREFIX}-sub">刚完成</span></span>
        </div>
      </div>
      <ul class="sklist">
        <li><i style="background:#6FD3F2"></i>主色 <code>#6FD3F2</code> 电蓝</li>
        <li><i style="background:rgba(18,26,38,.9);border:1px solid rgba(150,190,225,.35)"></i>圆角 4px · 3px 扫描线</li>
        <li><i style="background:#6FD3F2"></i>庆祝色 蓝 · 完成=数据流+横线+方章</li>
        <li><i style="background:#6FD3F2"></i>在跑边框：整框电流脉冲 2.2s</li>
      </ul>
      <div class="skrailWrap">
        <span class="skrailCap">收起态</span>
        <div class="skrail">
          <span class="bio-railscan" aria-hidden="true"><i></i></span>
          <b style="position:relative;z-index:2">0</b>
          <span style="position:relative;z-index:2;font-size:10px;opacity:.7">1</span>
        </div>
        <span class="skrailNote">方形扫描框（角标 + 上下扫线 2.4s）</span>
      </div>
    </div>

    <div class="skcol">
      <h3>原版（宿主默认）</h3>
      <div class="skdemo" data-skin="none">
        <div class="${PREFIX}-row" data-phase="run" style="position:relative">
          <span class="${PREFIX}-sbar" aria-hidden="true"></span>
          <span class="${PREFIX}-dot" data-run="1"></span>
          <span class="${PREFIX}-txt"><span class="${PREFIX}-ttl">优化模型列表</span><span class="${PREFIX}-sub">在跑</span></span>
        </div>
        <div class="${PREFIX}-row" data-phase="done" style="position:relative">
          <span class="${PREFIX}-sbar" aria-hidden="true"></span>
          <span class="${PREFIX}-dot" data-done="1"></span>
          <span class="${PREFIX}-txt"><span class="${PREFIX}-ttl">装 ui-taste 技能</span><span class="${PREFIX}-sub">刚完成</span></span>
        </div>
      </div>
      <ul class="sklist">
        <li><i style="background:#7c8794"></i>主色 跟随宿主（灰）</li>
        <li><i style="background:#212123"></i>圆角 10px · 无质感层</li>
        <li><i style="background:#1476ff"></i>达成章 品牌蓝八向星</li>
        <li><i style="background:#12a150"></i>无在跑走光（静态）</li>
      </ul>
      <div class="skrailWrap">
        <span class="skrailCap">收起态</span>
        <div class="skrail">
          <b style="position:relative;z-index:2">0</b>
          <span style="position:relative;z-index:2;font-size:10px;opacity:.7">1</span>
        </div>
        <span class="skrailNote">只有数字（无雷达）</span>
      </div>
    </div>
  </div>
  <p class="note">
    三列用同一份行结构渲染，差别全在皮肤令牌与覆盖规则里——<b>布局、行高完全一致</b>，
    这也是之前那套防抖改造能保住的前提：换皮不动骨架。<br>两列底部的窄条是 <b>40px 缩略图</b>，真机是 44px，环/角标会更清楚一点。
  </p>
  <h2>06 特效档位 <em>与真机实现逐档对齐（2026-11-21 复核）</em></h2>
  <table class="fxTable">
    <thead><tr><th>档位</th><th>走光</th><th>完成演出 / 面板闪光 / 雷达 / 心电跳（未读呼吸单独保留）</th><th>行位移（FLIP）</th></tr></thead>
    <tbody>
      <tr><td><b>完整</b> full</td><td>开</td><td>开</td><td>开</td></tr>
      <tr><td><b>轻量</b> lite</td><td>开（状态信号保留）</td><td class="off">关（只留未读呼吸）</td><td class="off">关（省合成层）</td></tr>
      <tr><td><b>关闭</b> off</td><td class="off">停（节点仍在，不画动画）</td><td class="off">停</td><td class="off">关</td></tr>
    </tbody>
  </table>
  <p class="note">
    <b>实测口径</b>：<code>data-fx</code> 只挂两处——<code>full/lite</code> 的差别在「行位移 FLIP」与慢机提示；
    <code>off</code> 是靠一条 <code>[data-fx="off"] *{animation:none!important}</code> 把动画整体停掉，
    <b>不是把节点删掉</b>（停住的走光仍是一小段静止的光）。
  </p>
  <div class="fxdemo" id="fxDemo" data-skin="biotech" data-fx="full">
    <div class="${PREFIX}-row" data-phase="run" style="position:relative">
      <span class="bio-rowbeam" aria-hidden="true"><i></i></span>
      <span class="${PREFIX}-dot" data-run="1" aria-hidden="true"></span>
      <span class="${PREFIX}-txt"><span class="${PREFIX}-ttl">优化模型列表并修复 Qoder</span><span class="${PREFIX}-sub">在跑 · 完整档时边框上有光在走</span></span>
    </div>
  </div>  <div class="toggles" role="group" aria-label="档位">
    <button data-fxset="full" class="on">完整</button>
    <button data-fxset="lite">轻量</button>
    <button data-fxset="off">关闭</button>
  </div>
  <p class="note">
    <b>培养孔方格</b> 与 <b>扫描线</b> 只在样张里作风格备选展示，<b>真机未接入</b>（客户端里只有 CSS，没有对应节点）——
    之前这里写「真机保留培养孔方格」是错的，已改。
  </p>
  <div class="footnote">
    单文件、零依赖、可离线打开 ｜ 由 <code>tools/skin-biotech.mjs</code> 生成；
    布局与尺寸抽自 DSH 插件 <code>dsh-pitwall</code> 的 <code>client.js</code>，皮肤层是纯覆盖 ｜
    规范见 <code>docs/SKIN-BIOTECH.md</code>（开头有「硬规则」：特异性要配对 <code>:not()</code>、改完跑 <code>node tools/test-all.mjs</code>）
  </div>
</div>

<script>
  // 06 档位演示：只切 data-fx（真机也是靠这条属性 + CSS 停动画）
  document.querySelectorAll('[data-fxset]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var v = btn.getAttribute('data-fxset')
      var demo = document.getElementById('fxDemo')
      document.querySelectorAll('[data-fxset]').forEach(function (b) { b.classList.remove('on') })
      btn.classList.add('on')
      if (demo) demo.setAttribute('data-fx', v)
    })
  })
  // 10 节「完成演出」两个槽：按皮肤各自注入一条完成行，点重播就重插一遍
  function ultraRowHtml() {
    return '<div class="${PREFIX}-row" data-phase="done" data-unread="1" style="position:relative">'
      + '<span class="bio-ultra" aria-hidden="true"><i class="u-flash"></i><i class="u-rays"></i>'
      + '<i class="u-ring"></i><i class="u-ring r2"></i><i class="u-bar"></i><i class="u-neon"></i>'
      + '<i class="u-stamp"></i></span>'
      + '<span class="bio-clear" aria-hidden="true"><i></i></span>'
      + '<span class="bio-unread" aria-hidden="true"></span>'
      + '<span class="${PREFIX}-dot" data-done="1" aria-hidden="true"></span>'
      + '<span class="${PREFIX}-txt"><span class="${PREFIX}-ttl">装 ui-taste 技能</span>'
      + '<span class="${PREFIX}-sub">刚刚 · 未读</span></span>'
      + '<span class="${PREFIX}-tok">1.0B</span></div>'
  }
  function fillUltra(id) {
    var el = document.getElementById(id)
    if (el) el.innerHTML = ultraRowHtml().replaceAll('${PREFIX}-', '${PREFIX}-')
  }
  fillUltra('ultraBio')
  fillUltra('ultraCyber')
  // 切皮肤时同步「01 令牌」的色块与数值（文档页得能证明它真的换了）
  function syncTokens() {
    var root = document.getElementById('skinroot')
    if (!root) return
    var cs = getComputedStyle(root)
    document.querySelectorAll('[data-token]').forEach(function (chip) {
      var k = chip.getAttribute('data-token')
      var v = cs.getPropertyValue('--bio-' + k).trim()
      if (!v) return
      chip.style.background = v
      var out = document.querySelector('[data-tokenval="' + k + '"]')
      if (out) out.textContent = v
    })
  }
  syncTokens()
  // 皮肤切换：只改外层的 data-skin，整页跟着换令牌
  var skinRoot = document.getElementById('skinroot')
  document.querySelectorAll('[data-skinpick]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var v = btn.getAttribute('data-skinpick')
      document.querySelectorAll('[data-skinpick]').forEach(function (b) { b.classList.remove('on') })
      btn.classList.add('on')
      if (v === 'none') skinRoot.removeAttribute('data-skin')
      else skinRoot.setAttribute('data-skin', v)
      syncTokens()
    })
  })
  // 10 节的重播按钮：面板闪光 / 表头心电
  document.querySelectorAll('[data-replay]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var k = btn.getAttribute('data-replay')
      if (k === 'flash') {
        var el = document.getElementById('flashDemo')
        if (!el) return
        el.setAttribute('data-panel-flash', '0')
        void el.offsetWidth
        el.setAttribute('data-panel-flash', '1')
      } else if (k === 'ultra-bio') {
        fillUltra('ultraBio')
      } else if (k === 'ultra-cyber') {
        fillUltra('ultraCyber')
      } else if (k === 'ecg') {
        var s = document.getElementById('ecgDemo')
        if (!s) return
        s.removeAttribute('data-on')
        void s.getBoundingClientRect()
        s.setAttribute('data-on', '1')
      }
    })
  })
  var PIXELS9 = ''
  // ⑨ 完成动画演示：三版并排，各自每 3.2s 重注入一次（点一下也重来）
  var doneBox = document.getElementById('doneReplay')
  var clearBox = document.getElementById('clearReplay')
  var bothBox = document.getElementById('bothReplay')

  var ROW_HEAD =
    '<div class="dsh-pitwall-row" data-phase="done" data-cur="1" data-fresh="1" style="margin:0">'
  var ROW_TAIL =
      '<span class="dsh-pitwall-dot" data-done="1" data-fresh="1" aria-hidden="true">' + PIXELS9 + '</span>' +
      '<span class="dsh-pitwall-txt">' +
        '<span class="dsh-pitwall-ttl">安装 ui-taste 技能</span>' +
        '<span class="dsh-pitwall-sub">刚刚 · projects/today · main</span>' +
      '</span>' +
      '<span class="dsh-pitwall-tok">1.0B</span>' +
    '</div>'

  var BURST = '<span class="bio-burst" aria-hidden="true"><i class="b-wipe"></i><i class="b-ring"></i><i class="b-core"></i><i class="b-px"></i><i class="b-star"></i></span>'
  var CLEAR = '<span class="bio-clear" aria-hidden="true"><i></i></span>'
  // 叠加版：金条在下层先扫，结晶在上层 0.16s 跟上
  var BOTH = '<span class="bio-clear" aria-hidden="true"><i style="animation-delay:0s"></i></span>' +
             '<span class="bio-burst" style="animation-delay:.16s" aria-hidden="true">' +
               '<i class="b-wipe" style="animation-delay:.16s"></i>' +
               '<i class="b-ring" style="animation-delay:.16s"></i>' +
               '<i class="b-core" style="animation-delay:.25s"></i>' +
               '<i class="b-px" style="animation-delay:.33s"></i>' +
               '<i class="b-star" style="animation-delay:.59s"></i>' +
             '</span>'

  var DONE_ROW = ROW_HEAD + BURST + ROW_TAIL
  var CLEAR_ROW = ROW_HEAD + CLEAR + ROW_TAIL
  var BOTH_ROW = ROW_HEAD + BOTH + ROW_TAIL

  function replayDone() { if (doneBox) doneBox.innerHTML = DONE_ROW }
  function replayClear() { if (clearBox) clearBox.innerHTML = CLEAR_ROW }
  function replayBoth() { if (bothBox) bothBox.innerHTML = BOTH_ROW }

  replayDone(); replayClear(); replayBoth()
  setInterval(function () { replayDone(); replayClear(); replayBoth() }, 3200)
  ;[doneBox, clearBox, bothBox].forEach(function (b) {
    if (b) b.addEventListener('click', function () {
      if (b === doneBox) replayDone()
      else if (b === clearBox) replayClear()
      else replayBoth()
    })
  })
  // 供离线取证脚本使用（tools/shoot-done.mjs 会读这三个模板）
  window.__CLEAR_ROWS = { burst: DONE_ROW, clear: CLEAR_ROW, both: BOTH_ROW }

  // ① 3D 翻牌：只翻「变了的那一位」，没变的不动（真机上就是 token 数更新）
  var flap3d = document.getElementById('flap3d')
  var n3 = 324
  setInterval(function () {
    var next = String(n3 + Math.round(Math.random() * 9 + 1))
    var prev = String(n3)
    n3 = Number(next)
    var pad = next.length > prev.length ? next : prev
    var out = ''
    for (var i = 0; i < next.length; i += 1) {
      var changed = next[i] !== (prev[prev.length - next.length + i] || '')
      out += '<span' + (changed ? ' class="flip"' : '') + '>' + next[i] + '</span>'
    }
    flap3d.innerHTML = '<span class="bio-flap3d">' + out + '</span>M tok'
  }, 2400)

  // ② 状态词解码：换值时先跳 5 帧乱码再落字（36ms/帧）
  var decodeEl = document.getElementById('decode')
  var words = ['思考中', '输出中', '跑工具', '卡住了']
  var wi = 0
  var GLYPH = '01<>[]{}/*+-=~^#'
  function scramble(el, text) {
    var frames = 0
    var timer = setInterval(function () {
      frames += 1
      if (frames >= 5) {
        clearInterval(timer)
        el.textContent = text
        return
      }
      var s = ''
      for (var i = 0; i < text.length; i += 1) {
        s += Math.random() < 0.5 ? GLYPH[(Math.random() * GLYPH.length) | 0] : text[i]
      }
      el.textContent = s
    }, 36)
  }
  setInterval(function () {
    wi = (wi + 1) % words.length
    scramble(decodeEl, words[wi])
  }, 3000)

  // ③ 旧的竖向翻牌（第 04 节那张卡）
  var flap = document.getElementById('flapdemo')
  if (flap) {
    var n = 324
    setInterval(function () {
      n += Math.round(Math.random() * 14 + 1)
      var s = String(n)
      var out = ''
      for (var i = 0; i < s.length; i += 1) {
        out += '<span class="bio-flap"><span><i>' + s[i] + '</i></span></span>'
      }
      flap.innerHTML = '<b style="color:#7FD9B4">' + out + '</b>M tok'
    }, 2000)
  }
  // 特效开关
  document.querySelectorAll('[data-fx]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var on = btn.hasAttribute('data-on')
      if (on) btn.removeAttribute('data-on'); else btn.setAttribute('data-on', '1')
      var k = btn.getAttribute('data-fx')
      if (k === 'beam') document.querySelectorAll('.bio-beam').forEach(function (n) { n.style.opacity = on ? '0' : '1' })
      if (k === 'cells') document.querySelectorAll('.bio-wellgrid').forEach(function (n) { n.style.display = on ? 'none' : '' })
      if (k === 'scan') document.querySelectorAll('.bio-scan').forEach(function (n) { n.setAttribute('data-on', on ? '0' : '1') })
    })
  })
  // 点动效卡重播
  document.querySelectorAll('.mcard').forEach(function (card) {
    card.addEventListener('click', function () {
      card.querySelectorAll('.mstage *').forEach(function (n) {
        var a = n.style.animation
        n.style.animation = 'none'
        void n.offsetWidth
        n.style.animation = a || ''
      })
    })
  })
</script>
</body></html>`

fs.mkdirSync(path.dirname(OUT), { recursive: true })
fs.writeFileSync(OUT, html, 'utf8')
console.log('written:', OUT, html.length, 'bytes')

// 同时导出一份「只有皮肤」的 CSS（TOKENS 已展开、PREFIX 已替换），
// 给 tools/apply-skin.mjs 灌进 client.js 用——避免手抄两份不一样。
const CSS_OUT = path.join(path.dirname(OUT), 'skin-biotech.css')
fs.writeFileSync(CSS_OUT, SKIN, 'utf8')
console.log('written:', CSS_OUT, SKIN.length, 'bytes')