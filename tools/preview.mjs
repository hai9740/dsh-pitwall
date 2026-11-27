// 从 client.js 抽出面板 CSS + DOM 结构，生成一个自包含的静态预览页。
// 目的：不用重启 DSH 就能看到四种状态长什么样（那台机器换不掉客户端模块缓存）。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const P = path.join(here, '..')
// 输出路径可用 PW_PREVIEW_OUT 覆盖（test/preview.mjs 自检时写到临时目录）
const OUT = process.env.PW_PREVIEW_OUT || path.join(P, '..', '_shots', 'pitwall-preview.html')

const src = fs.readFileSync(path.join(P, 'client.js'), 'utf8')

// 1. 抽 CSS 模板（从 const CSS = ` 到第一个独占一行的反引号）
const start = src.indexOf('const CSS = `')
if (start < 0) throw new Error('没找到 const CSS = `')
const bodyStart = start + 'const CSS = `'.length
const end = src.indexOf('\n`', bodyStart)
if (end < 0) throw new Error('没找到 CSS 模板结束')
let css = src.slice(bodyStart, end)

// 2. 把模板插值换成真值（PREFIX 等常量）
const PREFIX = 'dsh-pitwall'
const RAIL_W = 44
const num = (name) => {
  const m = new RegExp(`const ${name} = (\\d+)`).exec(src)
  return m ? m[1] : '0'
}
for (const k of ['RAIL_W', 'CARD_MAX_W', 'CARD_MIN_W', 'COMPACT_W', 'EDGE']) {
  css = css.split('${' + k + '}').join(num(k))
}
css = css.split('${PREFIX}').join(PREFIX)
// 剩下任何 ${...} 都去掉（预览页不跑 JS）
css = css.replace(/\$\{[^}]*\}/g, '')

// 3. 造 5 行，覆盖五种状态
// tag 字段现在只用来提取「等了多久」（· 2h）；状态文字已不显示，靠特效表达
const rows = [
  { ph: 'wait', ttl: '整理 ETC 发票台账', sub: '有工具报错 FS_EDIT_NOT_FOUND · 思考中 40s', tag: '待处理 · 2h', demo: true, dot: 'wait', ctx: 'warn', ctxPct: 82 },
  { ph: 'fail', ttl: '统计车辆公里数', sub: '有工具报错 JOB_NOT_FOUND · 卡住了 3m', tag: '失败 · 2h', dot: 'fail', ctx: 'danger', ctxPct: 96 },
  { ph: 'run', ttl: '优化模型列表并修复 Qoder', sub: '思考中 52s · deepseek-harness/default-workspace', tag: '在跑', dot: 'run' },
  { ph: 'done', ttl: '安装 ui-taste 技能', sub: '交付路径与效果说明 · projects/today · main', tag: '完成', dot: 'done', cur: true },
  { ph: 'idle', ttl: '查询云D01639对应车辆', sub: '1 小时前 · Documents/车辆管理工作', tag: '1 小时前', dot: 'idle' },
]

const DOT = {
  wait: 'var(--dsw-alias-state-warn-primary,#f5a524)',
  fail: 'var(--dsw-alias-state-error-primary,#e5484d)',
  run: 'var(--dsw-alias-state-success-primary,#12a150)',
  done: 'var(--dsw-alias-brand-primary,#1476ff)',
  idle: 'var(--dsw-alias-border-l3,#c8ccd4)',
}
// 徽章 2026-11-20 已移除，TAG_BG / TAG_FG 随之删除

const arrow = '›'

// 收起态（窄条）：tone = 最急的那档（fail / wait / idle）
const railHtml = (tone, needCount, failN, runN) => {
  const waitN = needCount - failN
  const bars = needCount === 0
    ? ''
    : `<u>${failN > 0 ? `<i style="background:${DOT.fail}"></i>` : ''}${waitN > 0 ? `<i style="background:${DOT.wait}"></i>` : ''}</u>`
  const toneAttr = tone === 'idle' ? '' : ` data-tone="${tone}"`
  return `
      <div class="${PREFIX}-rail"${runN > 0 ? ' data-busy="1"' : ''}>
        <div class="${PREFIX}-railstat"${needCount === 0 ? ' data-idle="1"' : ''}${toneAttr}>
          <b>${needCount}</b>${bars}
        </div>
        ${runN > 0 ? `<span class="${PREFIX}-railnum"><span class="${PREFIX}-dna"><i></i><i></i></span>${runN}</span>` : ''}
        <span class="${PREFIX}-chev"></span>
      </div>`
}

const rowHtml = rows.map((r) => {
  const cur = r.cur ? ' data-cur="1"' : ''
  const done = r.ph === 'done' ? ' data-done="1"' : ''
  const ping = r.dot === 'wait' ? ' data-ping="1"' : ''
  const fail = r.dot === 'fail' ? ' data-fail="1"' : ''
  const doned = r.dot === 'done' ? ' data-done="1"' : ''
  // 徽章已移除：状态靠状态带 + 圆点 + 标题色表达；等待时长与演示标记并入副标题开头
  const sep = r.tag.indexOf(' · ')
  const tagAge = sep < 0 ? '' : r.tag.slice(sep + 3)
  const head = (tagAge === '' ? '' : `等了${tagAge} · `) + (r.demo ? '演示 · ' : '')
  const subText = head + r.sub
  return `
  <div class="${PREFIX}-row" data-phase="${r.ph}"${cur}${done}>
    <span class="${PREFIX}-sbar" aria-hidden="true"></span>
    <span class="${PREFIX}-dot"${r.ph === 'run' ? ' data-run="1"' : ` style="background:${DOT[r.dot]}"`}${ping}${fail}${doned}></span>
    <span class="${PREFIX}-txt">
      <span class="${PREFIX}-ttl">${r.ttl}</span>
      <span class="${PREFIX}-sub">${subText}</span>
    </span>
    <span class="${PREFIX}-tok">${r.ph === 'idle' ? '' : (Math.random() * 900 + 20).toFixed(1) + 'M'}</span>
    ${r.ctx ? `<span class="${PREFIX}-ctx" data-level="${r.ctx}" title="上下文占用 ${r.ctxPct}%">${r.ctxPct}%</span>` : ''}
  </div>`
}).join('\n')

const html = `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8">
<title>会话看板 · 状态预览</title>
<style>
  /* 预览页必须用 DSH 深色主题的真实色值，否则是在错的调色板上做设计。
     这些值取自真机截图采样（卡片 #212123 / 主文字 #e8e8ea / 次文字 #8a8f98）。 */
  :root{
    --dsw-alias-card-fill:#212123;
    --dsw-alias-label-primary:#e8e8ea;
    --dsw-alias-label-secondary:#8a8f98;
    --dsw-alias-label-tertiary:#6b7280;
    --dsw-alias-border-l2:rgba(255,255,255,.10);
    --dsw-alias-border-l3:#3d3d40;
    --dsw-alias-interactive-bg-hover:rgba(255,255,255,.06);
    --dsw-alias-interactive-bg-active:rgba(255,255,255,.05);
    --dsw-alias-bg-multi-select:rgba(20,118,255,.18);
    --dsw-alias-state-error-primary:#e5484d;
    --dsw-alias-state-warn-primary:#f5a524;
    --dsw-alias-state-success-primary:#12a150;
    --dsw-alias-brand-primary:#4c9aff;
  }
  html,body{margin:0;padding:0;background:#141416;font:13px/1.5 -apple-system,"Segoe UI","Microsoft YaHei",sans-serif;color:#e6e6e8}
  /* 顶部档位切换条：粘住不滚，随时能点 */
  .fxbar{position:sticky;top:0;z-index:9;display:flex;align-items:center;gap:8px;
    padding:10px 28px;background:#1b1b1e;border-bottom:1px solid #2a2a2e}
  .fxlbl{font-size:12px;color:#8a8f98}
  .fxnote{font-size:11px;color:#6b7280;margin-left:6px}
  .fxbar button{all:unset;cursor:pointer;font-size:12px;line-height:1;padding:5px 10px;
    border-radius:6px;background:#2a2a2e;color:#c9ccd2}
  .fxbar button:hover{background:#34343a}
  .fxbar button[data-on]{background:#2f6fd0;color:#fff;font-weight:600}
  .wrap{padding:28px;display:flex;gap:26px;align-items:flex-start;flex-wrap:wrap}
  .col{flex:none}
  .cap{font-size:12px;color:#8a8f98;margin:0 0 10px 2px;letter-spacing:.3px}
${css}
  /* 预览页专用：把一次性动效改成循环重播，否则打开时早跑完了看不见。
     ⚠ 必须排除 data-fx="off"：这几条比「off 档全关」的规则更具体，
     不排除的话切到「关闭」档它们照转，档位开关就成了摆设（实测还有 205px 在动）。 */
  .${PREFIX}-node:not([data-fx="off"]) .${PREFIX}-row[data-fresh="1"] .${PREFIX}-dot::before{
    animation:${PREFIX}-burst 2.4s steps(4,end) infinite !important;
  }
  .${PREFIX}-node:not([data-fx="off"]) .${PREFIX}-row[data-fresh="1"] .${PREFIX}-txt::before{
    animation:${PREFIX}-pixel-star 2.4s steps(5,end) infinite !important;
  }
  .${PREFIX}-node:not([data-fx="off"]) .${PREFIX}-row[data-fresh="1"] .${PREFIX}-txt::after{
    animation:${PREFIX}-pixel-spark 2.4s steps(4,end) infinite !important;
  }
  /* 预览页专用：把面板摆正、不许 fixed 定位 */
  .${PREFIX}-node{position:static !important;transform:none !important;width:344px}
  .${PREFIX}-card{width:344px !important;position:static !important}
  .${PREFIX}-card[data-mode="compact"]{width:264px !important}
  .${PREFIX}-rail{position:static !important;transform:none !important}
</style></head>
<body>
<div class="fxbar">
  <span class="fxlbl">动效档位</span>
  <button type="button" data-fx-btn="full" data-on="1">完整</button>
  <button type="button" data-fx-btn="lite">轻量</button>
  <button type="button" data-fx-btn="off">关闭</button>
  <span class="fxnote">点一下切换；真机上这个开关在「右键表头 → 动效」</span>
</div>
<script>
  // 预览页专用：切换 data-fx 就能对比三档，不用重启 DSH
  document.querySelectorAll('[data-fx-btn]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var tier = btn.getAttribute('data-fx-btn')
      document.querySelectorAll('[data-fx]').forEach(function (node) {
        node.setAttribute('data-fx', tier)
      })
      document.querySelectorAll('[data-fx-btn]').forEach(function (b) {
        if (b === btn) b.setAttribute('data-on', '1')
        else b.removeAttribute('data-on')
      })
    })
  })
</script>
<div class="wrap">
  <div class="col">
    <p class="cap">满宽 344px · 四种状态 + 空闲</p>
    <div class="${PREFIX}-node" data-fx="full">
      <div class="${PREFIX}-card" data-mode="full" data-density="cozy">
        <div class="${PREFIX}-head">
          <span class="${PREFIX}-grip"><span></span><span></span><span></span></span>
          <span class="${PREFIX}-h">会话看板</span>
          <span class="${PREFIX}-seg"><button>本工作区</button><button data-on>全部</button></span>
          <button class="${PREFIX}-w">⇤</button>
          <button class="${PREFIX}-x">✕</button>
        </div>
        <div class="${PREFIX}-filters">
          <button data-on>全部 5</button><button>要我管 1</button><button>在跑 1</button><button>已达成 1</button>
        </div>
        <div class="${PREFIX}-body">
${rowHtml}
        </div>
        <div class="${PREFIX}-foot">
          <span class="${PREFIX}-badge" style="flex-direction:row;gap:4px"><i style="background:${DOT.run};margin-bottom:0"></i><b style="font-weight:500">1 在跑</b></span>
          <span class="${PREFIX}-badge" style="flex-direction:row;gap:4px"><i style="background:${DOT.wait};margin-bottom:0"></i><b style="font-weight:500">1 待处理</b></span>
          <span class="${PREFIX}-badge" style="flex-direction:row;gap:4px"><i style="background:${DOT.fail};margin-bottom:0"></i><b style="font-weight:500;color:var(--dsw-alias-state-error-primary,#d33)">1 失败</b></span>
          <button class="${PREFIX}-more">另有 <b class="${PREFIX}-dim">168</b> · 展开</button>
          <span class="${PREFIX}-tok" style="margin-left:auto">18.9B tok</span>
        </div>
      </div>
    </div>
  </div>

  <div class="col">
    <p class="cap">中间态 264px</p>
    <div class="${PREFIX}-node" data-fx="full">
      <div class="${PREFIX}-card" data-mode="compact" data-density="cozy">
        <div class="${PREFIX}-head">
          <span class="${PREFIX}-grip"><span></span><span></span><span></span></span>
          <span class="${PREFIX}-h">会话看板</span>
          <span class="${PREFIX}-seg"><button>本工作区</button><button data-on>全部</button></span>
          <button class="${PREFIX}-w">⇤</button>
          <button class="${PREFIX}-x">✕</button>
        </div>
        <div class="${PREFIX}-body">
${rowHtml.replace(new RegExp(`class="${PREFIX}-tok"`, 'g'), `class="${PREFIX}-tok" style="display:none"`)}
        </div>
        <div class="${PREFIX}-foot">
          <span class="${PREFIX}-badge" style="flex-direction:row;gap:4px"><i style="background:${DOT.run};margin-bottom:0"></i><b style="font-weight:500">1 在跑</b></span>
          <button class="${PREFIX}-more">另有 <b class="${PREFIX}-dim">168</b> · 展开</button>
          <span class="${PREFIX}-tok" style="margin-left:auto">18.9B tok</span>
        </div>
      </div>
    </div>
  </div>

  <div class="col">
    <p class="cap">轻量档（动画全关）</p>
    <div class="${PREFIX}-node" data-fx="lite">
      <div class="${PREFIX}-card" data-mode="full" data-density="cozy">
        <div class="${PREFIX}-head"><span class="${PREFIX}-grip"><span></span><span></span><span></span></span><span class="${PREFIX}-h">会话看板</span></div>
        <div class="${PREFIX}-body">
${rowHtml}
        </div>
      </div>
    </div>
  </div>
</div>

<div class="wrap" style="padding-top:0">
  <div class="col">
    <p class="cap">收起态 · 有待办（红＝有失败 / 橙＝只在等我）</p>
    <div class="${PREFIX}-node" data-fx="full" style="position:static !important">
      ${railHtml('fail', 2, 1, 3)}
      ${railHtml('wait', 2, 0, 3)}
    </div>
  </div>
  <div class="col">
    <p class="cap">收起态 · 没有待办</p>
    <div class="${PREFIX}-node" data-fx="full" style="position:static !important">
      ${railHtml('idle', 0, 0, 2)}
      ${railHtml('idle', 0, 0, 0)}
    </div>
  </div>
</div>

<div class="wrap" style="padding-top:0">
  <div class="col">
    <p class="cap">动效演示 —— DSH 里可能不动，这里一定动</p>
    <div class="${PREFIX}-node" data-fx="full" style="position:static !important">
      <div class="${PREFIX}-card" data-mode="full" style="width:344px !important;position:static !important">
        <div class="${PREFIX}-body">

          <div class="${PREFIX}-row" data-phase="wait">
            <span class="${PREFIX}-sbar" aria-hidden="true"></span>
            <span class="${PREFIX}-dot" style="background:${DOT.wait}" data-ping="1"></span>
            <span class="${PREFIX}-txt">
              <span class="${PREFIX}-ttl">等我：像素格逐格填充</span>
              <span class="${PREFIX}-sub">1.7s 循环 · 从下往上一格格点亮</span>
            </span>
          </div>

          <div class="${PREFIX}-row" data-phase="fail">
            <span class="${PREFIX}-sbar" aria-hidden="true"></span>
            <span class="${PREFIX}-dot" style="background:${DOT.fail}" data-fail="1"></span>
            <span class="${PREFIX}-txt">
              <span class="${PREFIX}-ttl">失败：整条硬闪</span>
              <span class="${PREFIX}-sub">2.4s 循环 · 两态跳变，不是呼吸</span>
            </span>
          </div>

          <div class="${PREFIX}-row" data-phase="done" data-fresh="1">
            <span class="${PREFIX}-sbar" aria-hidden="true"></span>
            <span class="${PREFIX}-dot" style="background:${DOT.done}" data-done="1" data-fresh="1"></span>
            <span class="${PREFIX}-txt">
              <span class="${PREFIX}-ttl">达成：星爆 + 一圈外扩</span>
              <span class="${PREFIX}-sub">一次性 1s · 预览页里改成 2.4s 循环重播，方便看</span>
            </span>
          </div>

        </div>
      </div>
    </div>
    <p class="cap" style="margin-top:10px;max-width:344px;line-height:1.6">
      上面三种动效都受「动效档位」控制：右键表头 → 动效，切「关闭」就全停。<br>
      在 DSH 里这三行很可能是不动的（重绘频率太低），那就以静态形状为准——
      每档的圆点和状态带形状本来就不一样，不靠动画也分得清。
    </p>
  </div>
</div>
</body></html>`

fs.mkdirSync(path.dirname(OUT), { recursive: true })
fs.writeFileSync(OUT, html, 'utf8')
console.log('written:', OUT, html.length, 'bytes')
