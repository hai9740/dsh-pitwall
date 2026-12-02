// 按压 / 回弹 / 焦点环三件套（第 138 轮，参考 guanmo-ai/ui-moments）
//
// 参考的是它 gallery/originals/interaction.css 的真实代码（不是 README）：
//
//   .stage {
//     --press-ease: cubic-bezier(.2,.8,.2,1);
//     --return-ease: cubic-bezier(.2,.9,.34,1.16);
//     --press-duration: 45ms;
//   }
//   @media (hover: hover) and (pointer: fine) {
//     .stage :where(button, label[for]):hover { opacity: .91; }
//   }
//   .stage :where(button, label[for]):active {
//     opacity: .78;
//     transition: opacity var(--press-duration) var(--press-ease);
//   }
//   .stage :where(button, label[for], [role=slider], [tabindex="0"]):focus-visible {
//     outline: 2px solid var(--accent);
//     outline-offset: 3px;
//   }
//   @media (prefers-reduced-motion: reduce) { .stage { --press-duration: 0s; } }
//
// 为什么抄它（三个理由，都不是「好看」）：
//   ① **按压和回弹分成两条曲线**：按下快进慢出（45ms），回弹过冲（1.16）。
//      我们之前只有一条 --pw-ease-out，按下去和弹回来一样，手感是软的。
//   ② **45ms 这个数**：按压反馈必须比人察觉「慢」的阈值快，而回弹可以慢 —— 那正是「弹」的部分。
//   ③ **:where() 压特异性到 0**：任何更具体的规则（禁用态、选中态）都能覆盖它，
//      不会出现「新加的通用规则把某个按钮的特殊样式吃掉」。
//
// ⚠ 这条测试**同时守一个反向约束**：
//   `--pw-ease-settle`（位置过渡）的第 4 控制点必须仍然 <= 1。
//   第 60 轮的抖动就是 1.06 过冲 + 每帧写 transform 造成的，
//   而 test/jitter.mjs 有一条硬断言守着它。**新增回弹曲线不能顺手把那条改了。**
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const SRC = fs.readFileSync(ROOT + 'client.js', 'utf8')

let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? ' — ' + detail : ''))
}

const grab = (re) => {
  const m = re.exec(SRC)
  return m === null ? null : m
}

// ① 三条新变量都在
const pressEase = grab(/--pw-ease-press:\s*cubic-bezier\(([^)]+)\)/)
const returnEase = grab(/--pw-ease-return:\s*cubic-bezier\(([^)]+)\)/)
const pressDur = grab(/--pw-dur-press:\s*(\d+)ms/)

console.log('=== 新增的三条变量 ===')
console.log('  --pw-ease-press: ' + (pressEase ? pressEase[1] : '（缺）'))
console.log('  --pw-ease-return: ' + (returnEase ? returnEase[1] : '（缺）'))
console.log('  --pw-dur-press: ' + (pressDur ? pressDur[1] + 'ms' : '（缺）'))
console.log('')

check('**--pw-ease-press 在**（按下专用）', pressEase !== null, '')
check('**--pw-ease-return 在**（回弹专用）', returnEase !== null, '')
check('**--pw-dur-press 是 45ms**（照 ui-moments：按压要比「察觉慢」快）',
  pressDur !== null && Number(pressDur[1]) === 45, pressDur ? pressDur[1] + 'ms' : '缺')

// ② 回弹必须过冲（第 4 控制点 > 1），按压必须不过冲（<= 1）
const retPts = returnEase === null ? [] : returnEase[1].split(',').map((x) => Number(x.trim()))
const prsPts = pressEase === null ? [] : pressEase[1].split(',').map((x) => Number(x.trim()))
check('**回弹曲线过冲**（第 4 控制点 > 1，才有「弹回来」的物理感）',
  retPts.length === 4 && retPts[3] > 1, retPts.length === 4 ? '第4点=' + retPts[3] : '解析失败')
check('**按压曲线不过冲**（第 4 控制点 <= 1，按下就该停住）',
  prsPts.length === 4 && prsPts[3] <= 1, prsPts.length === 4 ? '第4点=' + prsPts[3] : '解析失败')

// ③ 反向约束：位置过渡仍然不过冲（不许被这次改动顺手改掉）
const settle = grab(/--pw-ease-settle:\s*cubic-bezier\(([^)]+)\)/)
const settlePts = settle === null ? [] : settle[1].split(',').map((x) => Number(x.trim()))
console.log('')
console.log('=== 反向约束：位置过渡仍不过冲 ===')
console.log('  --pw-ease-settle: ' + (settle ? settle[1] : '（缺）'))
check('**--pw-ease-settle 第 4 控制点仍 <= 1**（第 60 轮抖动的真因，不许被顺手改掉）',
  settlePts.length === 4 && settlePts[3] <= 1, settlePts.length === 4 ? '第4点=' + settlePts[3] : '解析失败')

// ④ :active 真的挂了 opacity .78，且用 :where 压特异性
check('**有 :active { opacity: .78 }**（原来全项目只有 2 处 :active，按钮按下去没反馈）',
  /:active\s*\{[^}]*opacity:\s*\.78/.test(SRC) || /opacity:\s*\.78[^}]*\}\s*$/m.test(SRC), '')
check('**按压规则用 :where() 压特异性**（不然会吃掉更具体的按钮样式）',
  /:where\(button[^)]*\)[^{]*:active/.test(SRC), '')

// ⑤ focus-visible 兜底：2px 实心环 + 偏移引用变量
// ⚠ 这条断言**只证明规则存在，不证明它生效**（第 139 轮的教训）：
//   实测三套偏移（1px / 2px / 3px）同时存在时，这条正则照样全绿 ——
//   因为规则 1 与 L893 特异度相同 (0,2,0)、L893 在源码更靠后，写死的 3px 被它写死的 2px 盖掉，
//   而 [data-skin] 那条 (0,4,0) 只写 outline-color 不写 offset，凑出「2px 薄荷环」。
//   真正读屏的断言在 test/focus-offset.mjs（第 45 组），这里只守「别把变量又写回字面量」。
const focusRule = /:where\([^)]*\):focus-visible\s*\{[^}]*outline:\s*2px solid[^}]*outline-offset:\s*var\(--pw-focus-offset\)/.test(SRC)
check('**有 focus-visible 兜底规则**（2px 实心环 + 偏移引用 --pw-focus-offset，不许写字面量）',
  focusRule, '')
check('**偏移只有两档，且都由变量给出**（出现第三个字面量就说明又有人各改一半）',
  (() => {
    const all = [...SRC.matchAll(/outline-offset:\s*([^;}]+)/g)].map((m) => m[1].trim())
    const lits = all.filter((v) => !/^var\(--pw-focus-offset(-tight)?\)$/.test(v))
    // 唯一允许的字面量：raildot[data-current="1"] 的 1px —— 它是「当前颗」身份标记，不是焦点环
    return lits.length === 1 && lits[0] === '1px'
  })(), (() => {
    const all = [...SRC.matchAll(/outline-offset:\s*([^;}]+)/g)].map((m) => m[1].trim())
    return '共 ' + all.length + ' 处：' + JSON.stringify([...new Set(all)])
  })())

// ⑥ reduced-motion 归零
// ⚠ 正则要允许「@media 里面还套了一层选择器」（实测代码是：
//   @media (prefers-reduced-motion: reduce) {
//     .dsh-pitwall-node { --pw-dur-press: 0s; }
//   }
// 我第一版写的是 \{ [^}]* --pw-dur-press —— 那个 [^}] 遇到内层的 } 就停了，永远匹配不到。）
check('**prefers-reduced-motion 下 --pw-dur-press 归零**',
  /@media \(prefers-reduced-motion: reduce\)[\s\S]{0,200}--pw-dur-press:\s*0s/.test(SRC), '')

console.log('')
console.log(failed === 0
  ? '按压 / 回弹 / 焦点环：三件套齐，且位置过渡仍不过冲 ✅'
  : '有 ' + failed + ' 项失败 ❌')
process.exit(failed === 0 ? 0 : 1)
