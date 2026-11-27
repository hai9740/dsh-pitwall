// 预览页自检：tools/preview.mjs 是我改视觉时唯一的验证手段，
// 它自己坏了就没人知道——所以单独兜一层。
//
// 检查点：CSS 抽得出来（不是空壳）、五种状态都在、三档宽度都在、
// 收起态窄条在、样式变量替换干净（没有残留 ${...}）。
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.join(here, '..')
const GEN = path.join(ROOT, 'tools', 'preview.mjs')

const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-preview-'))
const out = path.join(outDir, 'preview.html')

let html = ''
try {
  execFileSync(process.execPath, [GEN], {
    stdio: 'pipe',
    env: Object.assign({}, process.env, { PW_PREVIEW_OUT: out }),
  })
  html = fs.readFileSync(out, 'utf8')
} finally {
  try {
    fs.rmSync(outDir, { recursive: true, force: true })
  } catch (_) {}
}

const fail = (msg) => {
  throw new Error(msg)
}

// 1) 生成成功且有内容
if (html.length < 20000) fail('预览页太小（' + html.length + ' 字节），CSS 可能没抽出来')

// 2) 模板插值必须被替换干净——残留 ${...} 说明有个常量没认出来
const leftover = html.match(/\$\{[^}]{1,40}\}/g)
if (leftover !== null) {
  fail('预览页还有没替换的模板插值：' + leftover.slice(0, 3).join(' / '))
}

// 3) 五档状态都要有行
for (const phase of ['wait', 'fail', 'run', 'done', 'idle']) {
  if (!html.includes(`data-phase="${phase}"`)) fail('预览页缺 data-phase="' + phase + '" 的行')
}

// 4) 三档宽度都要有
for (const mode of ['full', 'compact']) {
  if (!html.includes(`data-mode="${mode}"`)) fail('预览页缺 data-mode="' + mode + '" 的卡片')
}
if (!html.includes('data-fx="lite"')) fail('预览页缺轻量档（data-fx="lite"）')

// 5) 收起态窄条要画出来，且三档色调各一
if (!html.includes('dsh-pitwall-railstat')) fail('预览页缺收起态窄条')
for (const tone of ['fail', 'wait']) {
  if (!html.includes(`data-tone="${tone}"`)) fail('预览页窄条缺 data-tone="' + tone + '"')
}

// 6) 深色主题变量必须注入——不然是拿浅色 fallback 在评设计
for (const v of ['--dsw-alias-card-fill', '--dsw-alias-label-primary']) {
  if (!html.includes(v + ':')) fail('预览页没注入深色主题变量：' + v)
}

// 7) 关键组件的样式必须真的抽进来了（不是只有骨架）
// 徽章 2026-11-20 已移除，不再检查 -tag；状态改由状态带/圆点/标题表达
for (const cls of ['-sbar{', '-dot{', '-ttl{', '-ctx{', '-foot{']) {
  if (!html.includes('dsh-pitwall' + cls)) fail('预览页缺样式规则：dsh-pitwall' + cls)
}
if (html.includes('dsh-pitwall-tag{')) fail('预览页还带着已移除的状态徽章样式')

// 8) 动效演示区：DSH 里动画不重绘，预览页是唯一能看到动效的地方，不能丢
if (!html.includes('动效演示')) fail('预览页缺动效演示区')

  // 三套皮肤的样式块都要进预览页，否则切皮肤时样张看不出差别
  for (const sk of ['biotech', 'jade', 'cyber']) {
    if (!html.includes('data-skin="' + sk + '"')) fail('预览页缺皮肤块：' + sk)
  }
  // 快捷键浮层样式（fixed 遮罩 + 面板），漏了会让浮层跑到左上角
  if (!html.includes('dsh-pitwall-keys-panel')) fail('预览页缺快捷键浮层样式')
  if (!/dsh-pitwall-keys\{[^}]*position:fixed/.test(html)) fail('快捷键遮罩没用 fixed 定位')
for (const kf of ['pixel-fill', 'pixel-blink', 'burst', 'pixel-star']) {
  if (!html.includes('dsh-pitwall-' + kf)) fail('动效演示缺关键帧：' + kf)
}
// 一次性动效必须被改成循环重播，否则打开时早跑完了
if (!/dsh-pitwall-burst 2\.4s[^;]*infinite/.test(html)) {
  fail('达成爆发没改成循环重播，打开预览页时看不到')
}

console.log('✓ 预览页生成正常：五档状态 + 三档宽度 + 窄条色调 + 深色变量 + 动效演示齐全')
