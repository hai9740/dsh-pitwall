// 生成「会话看板重设计」多版对比画廊。
// 内容清单来自 docs/DETAIL.md，逐项照搬，绝不改字/造数。
// 每版只换视觉，功能与内容不变（技能：视觉可推倒，内容不可丢）。
import fs from 'node:fs'
import path from 'node:path'

const OUT = 'D:/Documents/deepseek-harness/default-workspace/_shots/style-gallery.html'

// 真实数据（原样，一字不改）
const ROWS = [
  { ph: 'wait', ttl: '整理 ETC 发票台账', sub: '等了2h · 演示 · 有工具报错 FS_EDIT_NOT_FOUND · 思考中 40s', tok: '824.7M', ctx: 82 },
  { ph: 'fail', ttl: '统计车辆公里数', sub: '等了2h · 有工具报错 JOB_NOT_FOUND · 卡住了 3m', tok: '805.6M', ctx: 96 },
  { ph: 'run', ttl: '优化模型列表并修复 Qoder', sub: '思考中 52s · deepseek-harness/default-workspace', tok: '392.5M', ctx: 0 },
  { ph: 'done', ttl: '安装 ui-taste 技能', sub: '交付路径与效果说明 · projects/today · main', tok: '29.4M', ctx: 0, cur: true },
  { ph: 'idle', ttl: '查询云D01639对应车辆', sub: '1 小时前 · Documents/车辆管理工作', tok: '', ctx: 0 },
]
const PHASE_CN = { wait: '等我', fail: '失败', run: '在跑', done: '完成', idle: '空闲' }
const STATE_COLOR = { wait: '#f5a524', fail: '#e5484d', run: '#12a150', done: '#4c9aff', idle: '#6b7280' }

// 五种视觉风格，共用同一套内容与信息层级
const STYLES = [
  {
    id: 'A', name: 'A · 培养皿（生物荧光）', brief: '深色玻璃皿 + 双层描边 + 荧光绿主强调，状态像菌落发光',
    main: '#5ef2c0', bg: '#080d0c', card: 'rgba(94,242,192,.045)', line: 'rgba(94,242,192,.16)', text: '#dfeae6',
  },
  {
    id: 'B', name: 'B · 全息仪表（青蓝 HUD）', brief: '工业结构外露 + 刻度线 + 等宽数字，单一青色强调',
    main: '#59d8ff', bg: '#080b10', card: 'rgba(89,216,255,.045)', line: 'rgba(89,216,255,.18)', text: '#dde8ef',
  },
  {
    id: 'C', name: 'C · 细胞脉冲（柔光生物）', brief: '浅色半透明膜 + 柔和呼吸光晕，二次元偏软萌',
    main: '#3ec9a8', bg: '#eef4f1', card: 'rgba(255,255,255,.7)', line: 'rgba(62,201,168,.25)', text: '#1a2b26',
  },
  {
    id: 'D', name: 'D · 神经突触（紫粉霓虹）', brief: '深紫底 + 电路走线 + 品红青双色辉光，赛博味最重',
    main: '#e879f9', bg: '#0d0812', card: 'rgba(232,121,249,.055)', line: 'rgba(232,121,249,.2)', text: '#efe3f5',
  },
  {
    id: 'E', name: 'E · 实验记录（冷白图纸）', brief: '浅底图纸 + 网格 + 编号刻度，像实验台记录板',
    main: '#0d9488', bg: '#f4f6f5', card: 'rgba(255,255,255,.85)', line: 'rgba(13,148,136,.22)', text: '#152a26',
  },
]

function cardHtml(s) {
  const rows = ROWS.map((r, i) => {
    const c = STATE_COLOR[r.ph]
    const ctx = r.ctx > 0
      ? `<span class="ctx ${r.ctx >= 95 ? 'danger' : 'warn'}">${r.ctx}%</span>`
      : ''
    return `<div class="row ${r.ph} ${r.cur ? 'cur' : ''}">
      <span class="sbar" style="background:${c}"></span>
      <span class="dot" style="--c:${c}"></span>
      <span class="txt">
        <span class="ttl">${r.ttl}</span>
        <span class="sub">${r.sub}</span>
      </span>
      <span class="right">
        ${r.tok ? `<span class="tok">${r.tok}</span>` : ''}
        ${ctx}
      </span>
    </div>`
  }).join('')
  return `
  <div class="panel" style="--main:${s.main};--bg:${s.bg};--card:${s.card};--line:${s.line};--text:${s.text}">
    <div class="head">
      <span class="grip">⋮</span><span class="brand">会话看板</span>
      <span class="seg"><i>本工作区</i><i class="on">全部</i></span>
      <span class="hbtn">⇤</span><span class="hbtn">✕</span>
    </div>
    <div class="filters"><i class="on">全部 5</i><i>要我管 1</i><i>在跑 1</i><i>已达成 1</i></div>
    <div class="body">${rows}</div>
    <div class="foot">
      <span><i class="bullet" style="background:${STATE_COLOR.run}"></i>1 在跑</span>
      <span><i class="bullet" style="background:${STATE_COLOR.wait}"></i>1 待处理</span>
      <span><i class="bullet" style="background:${STATE_COLOR.fail}"></i>1 失败</span>
      <span class="more">另有 168 · 展开</span>
      <span class="total">18.9B tok</span>
    </div>
  </div>`
}

const cards = STYLES.map((s) => `
<section class="variant">
  <div class="vhead"><h2>${s.name}</h2><p>${s.brief}</p></div>
  ${cardHtml(s)}
</section>`).join('')

const html = `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8">
<title>会话看板 · 风格对比（内容原样，只换视觉）</title>
<style>
*{box-sizing:border-box}
body{margin:0;padding:32px;background:#101114;color:#e8eaef;
  font:13px/1.6 -apple-system,"Segoe UI","Microsoft YaHei",sans-serif}
h1{font-size:24px;margin:0 0 6px;letter-spacing:-.02em}
.intro{color:#9aa0aa;margin:0 0 28px;max-width:760px}
.gallery{display:flex;flex-wrap:wrap;gap:32px;align-items:flex-start}
.variant{width:376px}
.vhead{margin-bottom:12px}
.vhead h2{font-size:16px;margin:0 0 2px;letter-spacing:-.01em}
.vhead p{margin:0;color:#9aa0aa;font-size:12px;min-height:38px}
.panel{width:344px;background:var(--bg);color:var(--text);
  border:1px solid var(--line);border-radius:8px;overflow:hidden;
  box-shadow:0 2px 8px rgba(0,0,0,.3)}
.head{display:flex;align-items:center;gap:8px;padding:10px 12px;
  border-bottom:1px solid var(--line)}
.grip{color:var(--main);opacity:.8}
.brand{font-weight:600;letter-spacing:-.01em;flex:1}
.seg{display:flex;border:1px solid var(--line);border-radius:6px;overflow:hidden;font-size:11px}
.seg i{padding:3px 7px;font-style:normal;opacity:.6}
.seg i.on{background:var(--main);color:var(--bg);opacity:1;font-weight:600}
.hbtn{opacity:.55;font-size:12px}
.filters{display:flex;gap:6px;padding:8px 12px 2px;font-size:11px}
.filters i{font-style:normal;padding:3px 8px;border:1px solid var(--line);border-radius:999px;opacity:.7}
.filters i.on{opacity:1;border-color:var(--main)}
.body{padding:6px}
.row{position:relative;display:flex;align-items:center;gap:8px;
  padding:8px 8px 9px 16px;margin-bottom:2px;border-radius:6px;min-height:48px}
.row::before{content:'';position:absolute;inset:0;border:1px solid transparent;border-radius:6px;pointer-events:none}
.row.cur::before{border-color:var(--main);background:var(--card)}
.row.wait .ttl{color:#f5b84a}
.row.fail .ttl{color:#ff6b70}
.row.done{opacity:.85}
.row.idle .ttl{opacity:.7}
.sbar{position:absolute;left:4px;top:10px;bottom:10px;width:5px;border-radius:0;
  background-image:repeating-linear-gradient(180deg,currentColor 0 4px,transparent 4px 6px)}
.dot{width:6px;height:6px;flex:none;background:var(--c);border-radius:0}
.row.wait .dot{background:linear-gradient(180deg,var(--c) 0 2px,transparent 2px 3px,var(--c) 3px 6px)}
.row.fail .dot{background:transparent;box-shadow:inset 0 0 0 1.5px var(--c)}
.row.done .dot{position:relative}
.row.done .dot::after{content:'';position:absolute;inset:2px;background:var(--bg)}
.txt{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.ttl{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sub{font-size:10px;opacity:.62;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.right{display:flex;align-items:center;gap:5px;flex:none}
.tok{font-size:10px;opacity:.7;font-variant-numeric:tabular-nums}
.ctx{font-size:9px;padding:2px 4px;border-radius:4px;font-weight:600}
.ctx.warn{color:#f5a524;background:rgba(245,165,36,.16)}
.ctx.danger{color:#e5484d;background:rgba(229,72,77,.18)}
.foot{display:flex;align-items:center;gap:8px;padding:8px 12px;
  border-top:1px solid var(--line);font-size:10px;flex-wrap:wrap}
.foot>span{display:flex;align-items:center;gap:3px;white-space:nowrap}
.bullet{width:5px;height:5px;border-radius:0;display:inline-block}
.more{opacity:.8}
.total{margin-left:auto;opacity:.6;font-variant-numeric:tabular-nums}
.note{margin-top:36px;padding:16px 20px;background:#181a1f;border:1px solid #2a2d35;
  border-radius:8px;color:#b9bec7;max-width:820px}
.note b{color:#e8eaef}
</style></head><body>
<h1>会话看板 · 生物科技二次元风格对比</h1>
<p class="intro">五版使用<b>完全相同的真实内容与信息层级</b>（标题/副标题/数字/状态/底栏一字未改），只换视觉材料与构图。
判过品类：C1 开发工具 · 深色仪表（dense-console + industrial），首屏主角是真实会话内容，不用推广面巨字。</p>
<div class="gallery">${cards}</div>
<div class="note">
<b>怎么看</b>：五版在「材料」和「强调色相」两轴不同——A 荧光绿玻璃皿、B 青蓝仪表、C 浅色柔光、D 紫粉霓虹、E 冷白图纸。
请直接说「我要 A」或「A 的材质 + B 的颜色」这种组合，我按你选的做进插件。
另有一版<b>自由版</b>（不套任何规范、凭直觉做）在 <code>style-free.html</code>，一并参选。
</div>
</body></html>`

fs.mkdirSync(path.dirname(OUT), { recursive: true })
fs.writeFileSync(OUT, html, 'utf8')
console.log('written:', OUT, html.length, 'bytes')
