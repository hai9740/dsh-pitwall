// @browser-group
// 窄档（compact）下的可见性扫描 —— 把 full 的全部断言在 264px 世界里再跑一遍。
//
// 为什么单独成组（第 99 轮，可观测十审）：
//   他的原话：「两颗牙为什么没咬到窄档：visibility-scan.mjs 把 dsh-pitwall:width 写死成 full、
//   viewport 1100 —— **它只在一个世界里咬**。窄档是用户点右上角就能进的正常状态，不是边角。」
//   我按他说的让 visibility-scan 支持 PITWALL_WIDTH，然后：
//     · full     → 去重 5/5，无出口 0 行，exit 0
//     · compact  → 一开始 去重 4/5 + 2 行无出口（他说的 1/8 复现了）
//   修完（头省略 + 尾固定 + 父行也查出口）后两个宽度都是 exit 0。
//
// 这个文件就是把 compact 那一半固化成常驻的一组，
// 免得以后有人只跑 full，又回到「只在一个世界里咬」。
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const here = path.dirname(fileURLToPath(import.meta.url))
const r = spawnSync(process.execPath, [path.join(here, 'visibility-scan.mjs')], {
  stdio: 'inherit',
  env: Object.assign({}, process.env, { PITWALL_WIDTH: 'compact' }),
})
process.exit(r.status === null ? 1 : r.status)
