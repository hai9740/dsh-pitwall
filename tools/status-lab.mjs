// 状态点实验室：7 个候选方案，全部 CSS/SVG（不用 WebGL / canvas），
// 每个都按「真身尺寸 9px」和「3 倍放大」各摆一遍，四态（在跑/等我/失败/完成）都演。
//
// 出处与取法：
//   · react-bits/Animations/PixelSwap —— 把一块区域切成像素格，按 order（center/spiral/random…）
//     给每格算延迟，逐格消融/重组。这里用它的「顺序表 + 每格延迟」做状态切换（方案 G）。
//   · react-bits/Backgrounds/Radar    —— 同心环 + 波束尾迹，缩减成 9px 的声呐环（方案 A）。
//   · magicui/animated-circular-progress —— conic + mask 只留一圈弧，做轨道（方案 B）。
//   · Claude Code / 各类终端 agent 的 braille spinner —— 极省算力的「在跑」指示（方案 D）。
//
//   node tools/status-lab.mjs
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const OUT = process.env.LAB_OUT || path.join(here, '..', '..', '_shots', 'status-lab.html')

const TOKENS = `
  --void:#070B09;
  --surface:rgba(19,27,23,.80);
  --hair:rgba(160,198,182,.10);
  --hair2:rgba(160,198,182,.18);
  --ink:#E7EFEB; --ink2:#9AA9A4; --ink3:#67746F;
  --mint:#7FD9B4; --mint2:#A6E8CA;
  --amber:#C9A87C; --rose:#C98A8F; --cyan:#8FB9C9;
  --ease:cubic-bezier(.22,.8,.2,1);
  --ease-out:cubic-bezier(.16,1,.3,1);
`

// ─────────────────────── 七个方案的状态点 ───────────────────────
// 统一约定：容器 .sd（status dot），四态用 data-s="run|wait|fail|done"。
const DOTS = `
/* ══════════ A · 声呐环 ══════════
   两个环错开 0.7s 往外荡（ease-out），核心不动。像雷达在扫，但只有 12px 大。 */
.sd-a{position:relative;width:9px;height:9px;border-radius:50%;background:var(--mint);flex:none}
.sd-a::before,.sd-a::after{content:"";position:absolute;inset:0;border-radius:50%;border:1px solid var(--mint);opacity:0}
.sd-a::after{animation-delay:.7s}
[data-s="run"] .sd-a::before,[data-s="run"] .sd-a::after{animation:sonar 1.9s var(--ease-out) infinite}
[data-s="wait"] .sd-a{background:var(--amber);border-radius:50% 50% 46% 54%/48% 44% 56% 52%}
[data-s="wait"] .sd-a::before,[data-s="wait"] .sd-a::after{border-color:var(--amber);animation:sonar 2.6s var(--ease-out) infinite}
[data-s="fail"] .sd-a{background:transparent;box-shadow:inset 0 0 0 1.25px var(--rose);
  clip-path:polygon(48% 0,100% 14%,86% 52%,100% 94%,50% 100%,10% 86%,16% 46%,0 12%)}
[data-s="fail"] .sd-a::before{border-color:var(--rose);animation:sonar 3.2s var(--ease-out) infinite}
[data-s="fail"] .sd-a::after{display:none}
[data-s="done"] .sd-a{width:8px;height:8px;border-radius:2px;transform:rotate(45deg);background:var(--cyan)}
[data-s="done"] .sd-a::before{border-color:var(--cyan);animation:halo .9s var(--ease-out) 1}
[data-s="done"] .sd-a::after{display:none}
@keyframes sonar{0%{transform:scale(.9);opacity:.85}100%{transform:scale(2.4);opacity:0}}
@keyframes halo{0%{transform:scale(.9);opacity:.6}100%{transform:scale(2.2);opacity:0}}

/* ══════════ B · 轨道卫星 ══════════
   一圈 1px 轨道 + 一颗 2px 卫星绕它转；转速跟着「有没有在跑」。 */
.sd-b{position:relative;width:9px;height:9px;border-radius:50%;background:var(--mint);flex:none}
.sd-b::before{content:"";position:absolute;inset:-4px;border-radius:50%;border:1px solid rgba(127,217,180,.28);opacity:0}
.sd-b i{position:absolute;left:50%;top:50%;width:2px;height:2px;margin:-1px 0 0 -1px;border-radius:50%;
  background:var(--mint2);transform-origin:0 0;opacity:0}
[data-s="run"] .sd-b::before{opacity:1}
[data-s="run"] .sd-b i{opacity:1;animation:orbit 1.6s linear infinite}
[data-s="wait"] .sd-b{background:var(--amber);border-radius:50% 50% 46% 54%/48% 44% 56% 52%}
[data-s="wait"] .sd-b::before{opacity:1;border-color:rgba(201,168,124,.3)}
[data-s="wait"] .sd-b i{background:var(--amber);opacity:1;animation:orbit 3.4s linear infinite}
[data-s="fail"] .sd-b{background:transparent;box-shadow:inset 0 0 0 1.25px var(--rose);
  clip-path:polygon(48% 0,100% 14%,86% 52%,100% 94%,50% 100%,10% 86%,16% 46%,0 12%)}
[data-s="fail"] .sd-b::before{opacity:1;border-color:rgba(201,138,143,.3)}
[data-s="fail"] .sd-b i{background:var(--rose);opacity:1;animation:orbit 4.5s linear infinite}
[data-s="done"] .sd-b{width:8px;height:8px;border-radius:2px;transform:rotate(45deg);background:var(--cyan)}
[data-s="done"] .sd-b::before{border-color:rgba(143,185,201,.35)}
[data-s="done"] .sd-b i{background:var(--cyan);opacity:.9;animation:orbit 8s linear infinite}
@keyframes orbit{from{transform:rotate(0) translateX(7px)}to{transform:rotate(360deg) translateX(7px)}}

/* ══════════ C · 三柱声波 ══════════
   三根 1.5px 的柱子按 steps 跳动——不是「在跑」而是「在吐字」，读得出输出强度。 */
.sd-c{display:flex;align-items:center;gap:1.5px;width:9px;height:9px;flex:none}
.sd-c i{display:block;width:1.5px;border-radius:1px;background:var(--mint);height:3px}
[data-s="run"] .sd-c i:nth-child(1){animation:eq1 .9s steps(4,end) infinite}
[data-s="run"] .sd-c i:nth-child(2){animation:eq2 .7s steps(4,end) infinite}
[data-s="run"] .sd-c i:nth-child(3){animation:eq3 1.1s steps(4,end) infinite}
[data-s="wait"] .sd-c i{background:var(--amber)}
[data-s="wait"] .sd-c i:nth-child(1){height:3px;animation:eq1 2.4s steps(3,end) infinite}
[data-s="wait"] .sd-c i:nth-child(2){height:5px;animation:eq2 2.4s steps(3,end) infinite}
[data-s="wait"] .sd-c i:nth-child(3){height:3px;animation:eq3 2.4s steps(3,end) infinite}
[data-s="fail"] .sd-c i{background:var(--rose);height:2px;animation:none}
[data-s="fail"] .sd-c i:nth-child(2){height:5px}
[data-s="done"] .sd-c i{background:var(--cyan);animation:none}
[data-s="done"] .sd-c i:nth-child(1){height:2px}
[data-s="done"] .sd-c i:nth-child(2){height:4px}
[data-s="done"] .sd-c i:nth-child(3){height:6px}
@keyframes eq1{0%,100%{height:2px}50%{height:7px}}
@keyframes eq2{0%,100%{height:7px}50%{height:2px}}
@keyframes eq3{0%,100%{height:4px}50%{height:8px}}

/* ══════════ D · 终端 braille spinner ══════════
   一个等宽字符在 10 帧里轮转（80ms/帧），CPU 几乎为零。agent 世界最省的做法。 */
.sd-d{width:11px;height:9px;flex:none;display:grid;place-items:center;
  font:10px/1 ui-monospace,Consolas,monospace;color:var(--mint)}
.sd-d b{font-weight:400}
[data-s="run"] .sd-d b::after{content:"⠋";animation:braille .8s steps(1,end) infinite}
[data-s="wait"] .sd-d{color:var(--amber)}
[data-s="wait"] .sd-d b::after{content:"⠋";animation:braille 2s steps(1,end) infinite}
[data-s="fail"] .sd-d{color:var(--rose)}
[data-s="fail"] .sd-d b::after{content:"✕";animation:none}
[data-s="done"] .sd-d{color:var(--cyan)}
[data-s="done"] .sd-d b::after{content:"✓";animation:none}
@keyframes braille{
  0%{content:"⠋"}10%{content:"⠙"}20%{content:"⠹"}30%{content:"⠸"}
  40%{content:"⠼"}50%{content:"⠴"}60%{content:"⠦"}70%{content:"⠧"}
  80%{content:"⠇"}90%{content:"⠏"}100%{content:"⠋"}
}

/* ══════════ E · 像素 LED 追逐 ══════════
   3×3 的 2px 方块，沿边框顺序点亮（steps），一共 8 格绕一圈。9px 正好放得下。 */
.sd-e{display:grid;grid-template-columns:repeat(3,2px);grid-template-rows:repeat(3,2px);gap:1px;width:8px;height:8px;flex:none}
.sd-e i{background:rgba(127,217,180,.22)}
[data-s="run"] .sd-e i{animation:led .96s steps(1,end) infinite}
[data-s="run"] .sd-e i:nth-child(1){animation-delay:0s}
[data-s="run"] .sd-e i:nth-child(2){animation-delay:.12s}
[data-s="run"] .sd-e i:nth-child(3){animation-delay:.24s}
[data-s="run"] .sd-e i:nth-child(6){animation-delay:.36s}
[data-s="run"] .sd-e i:nth-child(9){animation-delay:.48s}
[data-s="run"] .sd-e i:nth-child(8){animation-delay:.6s}
[data-s="run"] .sd-e i:nth-child(7){animation-delay:.72s}
[data-s="run"] .sd-e i:nth-child(4){animation-delay:.84s}
[data-s="wait"] .sd-e i{background:rgba(201,168,124,.24)}
[data-s="wait"] .sd-e i:nth-child(5){background:var(--amber);animation:pip 1.6s steps(2,end) infinite}
[data-s="fail"] .sd-e i{background:rgba(201,138,143,.3)}
[data-s="fail"] .sd-e i:nth-child(1),[data-s="fail"] .sd-e i:nth-child(3),
[data-s="fail"] .sd-e i:nth-child(7),[data-s="fail"] .sd-e i:nth-child(9){background:var(--rose);animation:pip 2.6s steps(2,end) infinite}
[data-s="done"] .sd-e i{background:var(--cyan);opacity:.45}
[data-s="done"] .sd-e i:nth-child(5){opacity:1}
@keyframes led{0%,11%{background:var(--mint);box-shadow:0 0 4px rgba(127,217,180,.9)}12%,100%{background:rgba(127,217,180,.22);box-shadow:none}}
@keyframes pip{0%,100%{opacity:1}50%{opacity:.35}}

/* ══════════ F · 活体细胞（分裂/融合） ══════════
   在跑：一个细胞带两个小卫星细胞绕着它缓慢聚散（gooey 滤镜把它们融在一起）。
   等我：主细胞拉长成双核（分裂中）。完成：两个细胞并成一个方块（结晶）。 */
.sd-f{position:relative;width:13px;height:11px;flex:none}
.sd-f .cell{position:absolute;border-radius:50%;background:var(--mint);filter:url(#lab-goo)}
[data-s="run"] .sd-f .c1{left:2px;top:3px;width:6px;height:6px}
[data-s="run"] .sd-f .c2{left:8px;top:1px;width:3px;height:3px;animation:f-swim1 3.2s ease-in-out infinite}
[data-s="run"] .sd-f .c3{left:8px;top:7px;width:2.5px;height:2.5px;animation:f-swim2 4.1s ease-in-out infinite}
[data-s="run"] .sd-f .c4{display:none}
[data-s="wait"] .sd-f .c1{left:1px;top:3px;width:5px;height:6px;background:var(--amber)}
[data-s="wait"] .sd-f .c2{left:5px;top:3px;width:5px;height:6px;background:var(--amber);animation:f-split 2.6s ease-in-out infinite}
[data-s="wait"] .sd-f .c3,[data-s="wait"] .sd-f .c4{display:none}
[data-s="fail"] .sd-f .c1{left:2px;top:3px;width:6px;height:6px;background:var(--rose);animation:pip 2.8s steps(2,end) infinite}
[data-s="fail"] .sd-f .c2{display:none}
[data-s="fail"] .sd-f .c3{left:9px;top:1px;width:2px;height:2px;background:var(--rose);animation:f-fly 1.6s ease-out infinite}
[data-s="fail"] .sd-f .c4{display:none}
[data-s="done"] .sd-f .c1{left:3px;top:2px;width:7px;height:7px;border-radius:1.5px;background:var(--cyan);transform:rotate(45deg);filter:none}
[data-s="done"] .sd-f .c2,[data-s="done"] .sd-f .c3,[data-s="done"] .sd-f .c4{display:none}
@keyframes f-swim1{0%,100%{transform:translate(0,0)}50%{transform:translate(-2px,3px)}}
@keyframes f-swim2{0%,100%{transform:translate(0,0)}50%{transform:translate(-3px,-2px)}}
@keyframes f-split{0%,100%{transform:translateX(0)}50%{transform:translateX(2px)}}
@keyframes f-fly{0%{transform:translate(0,0);opacity:1}100%{transform:translate(3px,-3px);opacity:0}}

/* ══════════ G · 像素溶解切换（PixelSwap 取法） ══════════
   状态变的一瞬间，点先碎成 3×3 的方块，再按「中心→外圈」的顺序重组成新形态。
   逐格延迟 = 顺序表 × 步长；只有 9 个格子，成本可忽略。 */
.sd-g{position:relative;width:9px;height:9px;flex:none}
.sd-g span{position:absolute;width:3px;height:3px;background:var(--mint);transition:opacity .16s linear,transform .16s var(--ease)}
.sd-g span:nth-child(1){left:0;top:0}.sd-g span:nth-child(2){left:3px;top:0}.sd-g span:nth-child(3){left:6px;top:0}
.sd-g span:nth-child(4){left:0;top:3px}.sd-g span:nth-child(5){left:3px;top:3px}.sd-g span:nth-child(6){left:6px;top:3px}
.sd-g span:nth-child(7){left:0;top:6px}.sd-g span:nth-child(8){left:3px;top:6px}.sd-g span:nth-child(9){left:6px;top:6px}
/* 中心优先：中间先亮，再四边，最后四角 */
.sd-g span:nth-child(5){transition-delay:0s}
.sd-g span:nth-child(2),.sd-g span:nth-child(4),.sd-g span:nth-child(6),.sd-g span:nth-child(8){transition-delay:.05s}
.sd-g span:nth-child(1),.sd-g span:nth-child(3),.sd-g span:nth-child(7),.sd-g span:nth-child(9){transition-delay:.1s}
[data-s="run"] .sd-g span{background:var(--mint);animation:g-chase 1.4s steps(1,end) infinite}
[data-s="run"] .sd-g span:nth-child(5){animation-delay:0s}
[data-s="run"] .sd-g span:nth-child(1),[data-s="run"] .sd-g span:nth-child(3),
[data-s="run"] .sd-g span:nth-child(7),[data-s="run"] .sd-g span:nth-child(9){animation-delay:.35s}
[data-s="run"] .sd-g span:nth-child(2),[data-s="run"] .sd-g span:nth-child(4),
[data-s="run"] .sd-g span:nth-child(6),[data-s="run"] .sd-g span:nth-child(8){animation-delay:.7s}
[data-s="wait"] .sd-g span{background:var(--amber);opacity:.35}
[data-s="wait"] .sd-g span:nth-child(5){opacity:1;animation:pip 1.8s steps(2,end) infinite}
[data-s="fail"] .sd-g span{background:var(--rose);opacity:.2}
[data-s="fail"] .sd-g span:nth-child(1),[data-s="fail"] .sd-g span:nth-child(3),
[data-s="fail"] .sd-g span:nth-child(7),[data-s="fail"] .sd-g span:nth-child(9){opacity:1;animation:pip 2.6s steps(2,end) infinite}
[data-s="done"] .sd-g span{background:var(--cyan);opacity:.25}
[data-s="done"] .sd-g span:nth-child(5){opacity:1}
[data-s="done"] .sd-g span:nth-child(2),[data-s="done"] .sd-g span:nth-child(4),
[data-s="done"] .sd-g span:nth-child(6),[data-s="done"] .sd-g span:nth-child(8){opacity:.85}
@keyframes g-chase{0%,24%{opacity:1}25%,100%{opacity:.25}}
`

const PAGE_CSS = `
*{box-sizing:border-box}
html,body{margin:0;color:var(--ink);background:
  radial-gradient(85% 55% at 16% -8%, rgba(127,217,180,.05), transparent 62%), var(--void);
  font:13px/1.62 -apple-system,"Segoe UI","Microsoft YaHei",system-ui,sans-serif}
.wrap{max-width:1180px;margin:0 auto;padding:34px 26px 80px}
.hero{padding-bottom:22px;border-bottom:1px solid var(--hair);margin-bottom:26px}
h1{margin:0 0 8px;font-size:21px;font-weight:600;letter-spacing:-.01em}
h1 em{font-style:normal;color:var(--mint)}
.hero p{margin:0;color:var(--ink2);font-size:12px;max-width:760px;line-height:1.8}
h2{font-size:11.5px;letter-spacing:.16em;color:var(--ink3);font-weight:600;margin:34px 0 14px;
  display:flex;align-items:center;gap:12px;text-transform:uppercase}
h2::after{content:"";flex:1;height:1px;background:var(--hair)}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(340px,1fr));gap:14px}
.card{border-radius:12px;background:linear-gradient(180deg,rgba(34,46,41,.55),rgba(16,23,20,.62));
  border:1px solid var(--hair2);padding:14px 15px 13px}
.card h3{margin:0 0 4px;font-size:13px;font-weight:600;display:flex;align-items:center;gap:8px}
.card h3 b{font-size:10px;font-weight:600;color:var(--void);background:var(--mint);
  border-radius:4px;padding:1px 5px;letter-spacing:.04em}
.card .why{margin:0 0 11px;font-size:10.5px;color:var(--ink2);line-height:1.7}
.rows{display:flex;flex-direction:column;gap:5px;margin-bottom:10px}
.mrow{display:flex;align-items:center;gap:9px;padding:5px 8px;border-radius:7px;
  background:rgba(150,210,185,.04);border:1px solid rgba(160,198,182,.08);font-size:10.5px;color:var(--ink2)}
.mrow .lbl{flex:none;width:34px;font-size:9.5px;color:var(--ink3)}
.mrow .ttl{flex:1;color:var(--ink);font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.zoom{display:flex;align-items:center;gap:14px;padding:9px 10px;border-radius:8px;
  background:rgba(0,0,0,.30);border:1px solid var(--hair);margin-bottom:9px}
.zoom .z{transform:scale(3);transform-origin:center;margin:0 16px}
.meta{display:flex;flex-wrap:wrap;gap:6px;margin-top:2px}
.tagx{font-size:9.5px;color:var(--ink3);border:1px solid var(--hair);border-radius:999px;padding:1px 7px}
.tagx.good{color:var(--mint);border-color:rgba(127,217,180,.32)}
.tagx.bad{color:var(--rose);border-color:rgba(201,138,143,.32)}
.src{display:block;margin-top:8px;font-size:9.5px;color:var(--ink3);font-family:ui-monospace,Consolas,monospace}
.note{font-size:11px;color:var(--ink3);line-height:1.9;margin:14px 0 0;max-width:820px}
.note code{color:var(--mint)}
.foot{margin-top:36px;padding-top:16px;border-top:1px solid var(--hair);font-size:10.5px;color:var(--ink3)}
`

// 一行四态：真身尺寸
const rowMini = (cls) => `
  <div class="mrow"><span class="lbl">在跑</span>${dot(cls, 'run')}<span class="ttl">优化模型列表并修复 Qoder</span></div>
  <div class="mrow"><span class="lbl">等我</span>${dot(cls, 'wait')}<span class="ttl">整理 ETC 发票台账</span></div>
  <div class="mrow"><span class="lbl">失败</span>${dot(cls, 'fail')}<span class="ttl">统计车辆公里数</span></div>
  <div class="mrow"><span class="lbl">完成</span>${dot(cls, 'done')}<span class="ttl">安装 ui-taste 技能</span></div>`

function dot(cls, s) {
  if (cls === 'c') return `<span data-s="${s}" style="display:flex"><span class="sd-c"><i></i><i></i><i></i></span></span>`
  if (cls === 'd') return `<span data-s="${s}" style="display:flex"><span class="sd-d"><b></b></span></span>`
  if (cls === 'e') return `<span data-s="${s}" style="display:flex"><span class="sd-e"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span></span>`
  if (cls === 'f') return `<span data-s="${s}" style="display:flex"><span class="sd-f"><i class="cell c1"></i><i class="cell c2"></i><i class="cell c3"></i><i class="cell c4"></i></span></span>`
  if (cls === 'g') return `<span data-s="${s}" style="display:flex"><span class="sd-g"><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span></span></span>`
  if (cls === 'b') return `<span data-s="${s}" style="display:flex"><span class="sd-b"><i></i></span></span>`
  return `<span data-s="${s}" style="display:flex"><span class="sd-a"></span></span>`
}

const card = (letter, name, why, cls, tags, src, extra = '') => `
  <div class="card">
    <h3><b>${letter}</b>${name}</h3>
    <p class="why">${why}</p>
    <div class="rows">${rowMini(cls)}</div>
    <div class="zoom">
      <span style="font-size:9.5px;color:var(--ink3)">3× 放大</span>
      <span class="z">${dot(cls, 'run')}</span>
      <span class="z">${dot(cls, 'wait')}</span>
      <span class="z">${dot(cls, 'fail')}</span>
      <span class="z">${dot(cls, 'done')}</span>
    </div>
    ${extra}
    <div class="meta">${tags.map((t) => `<span class="tagx ${t[0]}">${t[1]}</span>`).join('')}</div>
    <span class="src">${src}</span>
  </div>`

const html = `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="color-scheme" content="dark">
<title>状态点 · 七个方案</title>
<style>
:root{${TOKENS}}
${DOTS}
${PAGE_CSS}
</style></head>
<body>
<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
  <filter id="lab-goo"><feGaussianBlur in="SourceGraphic" stdDeviation="1.6" result="b"/>
    <feColorMatrix in="b" mode="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 16 -7" result="g"/>
    <feComposite in="SourceGraphic" in2="g" operator="atop"/></filter>
</defs></svg>
<div class="wrap">
  <div class="hero">
    <h1>状态点 · <em>七个方案</em></h1>
    <p>同一个位置（行首 9px），七种说法。每个都按<b>真身尺寸</b>摆了四态（在跑 / 等我 / 失败 / 完成），
    下面还有 3× 放大版；全部是 CSS/SVG，没有一个用 canvas 或 WebGL。
    挑一个（或挑两三个让我合成），我再接进皮肤。</p>
  </div>

  <h2>候选</h2>
  <div class="cards">
    ${card('A', '声呐环', '两个环错开 0.7s 往外荡，核心不动。像雷达在扫，但只有 12px 大——最稳、最不挑人。', 'a',
      [['good', '成本极低'], ['', '两环错开'], ['', '四态通用']], '— 自建（缩减自 react-bits/Radar 的波束思路）')}

    ${card('B', '轨道卫星', '一圈轨道 + 一颗 2px 卫星绕着转，转速跟着状态走（跑 1.6s / 等 3.4s / 完成 8s）。有「在围绕一个核心工作」的意思。', 'b',
      [['good', '成本低'], ['good', '转速即语义'], ['bad', '9px 下卫星偏小']], '— magicui/animated-circular-progress 的 conic 弧 + mask')}

    ${card('C', '三柱声波', '三根 1.5px 的柱子按 steps 跳——它不是「在跑」而是「在吐字」，扫一眼就知道是卡着还是在输出。', 'c',
      [['good', '能读出输出强度'], ['good', '轻量档可静止'], ['bad', '失败/完成态没什么戏']], '— 自建（终端/音频条惯例）')}

    ${card('D', '终端 braille', '一个等宽字符在 10 帧里轮转（80ms/帧）。CPU 几乎为零，是 agent 世界最省的做法；缺点是字形小、要等宽字体。', 'd',
      [['good', '成本最低'], ['good', 'agent 味最正'], ['bad', '依赖等宽字体']], '— Claude Code / 各类 CLI agent 的 spinner 做法')}

    ${card('E', '像素 LED 追逐', '3×3 的 2px 方块沿外圈顺序点亮，绕一圈 0.96s。像素风，和「像素结晶」完成动画是同一套语言。', 'e',
      [['good', '与完成动画同族'], ['good', '四态各有明确图案'], ['', '在 9px 下仍可辨']], '— 自建（8-bit LED 惯例）')}

    ${card('F', '活体细胞', '在跑：一个细胞带两个小卫星细胞聚散；等我：主细胞拉长成双核（分裂中）；失败：碎屑飞走；完成：合成菱形。最贴「生物仪表」这套皮肤。', 'f',
      [['good', '主题最贴'], ['bad', 'gooey 滤镜略重'], ['bad', '9px 下细节会丢']], '— 自建（feGaussianBlur + feColorMatrix）')}

    ${card('G', '像素溶解切换', '状态变的一瞬间，点先碎成 3×3 方块，再按「中心→四边→四角」重组成新形态（每格延迟 0/50/100ms）。', 'g',
      [['good', '切换有过程感'], ['good', '顺序表可换'], ['bad', '稳态时不如 A 好看']], '— react-bits/Animations/PixelSwap（取「顺序表 + 每格延迟」）')}
  </div>

  <h2>我的建议</h2>
  <p class="note">
    稳态用 <b>A（声呐环）</b> 打底 —— 它最稳，四态都成立，成本最低；<br>
    「在跑」把内核换成 <b>C（三柱声波）</b> 或 <b>E（像素 LED）</b>，让「在跑」和「在等我」一眼分开；<br>
    状态切换那一刻借用 <b>G（像素溶解）</b> 的顺序表：0/50/100ms 三档延迟，只演 0.16s，几乎不要钱。<br>
    如果想把主题拉到最满，<b>F（活体细胞）</b> 用在收起态那种大一点的地方（13px 以上），不要在 9px 的行首硬上。
  </p>

  <p class="note">
    像素语言统一说明：E 和 G 都用 2–3px 的整数方块 + <code>steps()</code>，跟已经做好的「像素结晶」完成动画是同一套语法，
    不会出现「一个像素风一个拟物风」的割裂。
  </p>

  <div class="foot">生成：<code>node tools/status-lab.mjs</code> · 单文件、零依赖、可离线打开 · 2026-11-21</div>
</div>
</body></html>`

fs.mkdirSync(path.dirname(OUT), { recursive: true })
fs.writeFileSync(OUT, html, 'utf8')
console.log('written:', OUT, html.length, 'bytes')
