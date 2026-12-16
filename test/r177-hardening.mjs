/**
 * 第 177 轮硬化：对抗性评审点名的 6 个「不会报错、但会在真实数据上出错」的点。
 * 这组不点浏览器：能离线装模块的就真调，纯结构约束的就读源码。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const code = fs.readFileSync(path.join(here, '..', 'client.js'), 'utf8')
let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✅ ✓ ' : '❌ ✗ ') + name + (detail === undefined ? '' : '  — ' + detail))
}

let captured = null
const windowStub = {
  __ModuleLoader__: { load: (spec) => { captured = spec } },
  innerWidth: 1728, innerHeight: 990, addEventListener() {}, removeEventListener() {},
  localStorage: { getItem: () => null, setItem() {} },
}
const ReactStub = {
  Fragment: Symbol('Fragment'), createElement: () => ({}),
  useState: (v) => [typeof v === 'function' ? v() : v, () => {}],
  useEffect() {}, useLayoutEffect() {}, useRef: (v) => ({ current: v }),
  useCallback: (f) => f, useMemo: (f) => f(),
}
const documentStub = {
  createElement: () => ({ setAttribute() {}, remove() {}, textContent: '' }),
  head: { appendChild() {} }, addEventListener() {}, removeEventListener() {},
  querySelector: () => null, elementFromPoint: () => null,
}
new Function('window', 'document', 'navigator', code)(windowStub, documentStub, { language: 'zh-CN' })
const T = captured.factory((n) => (n === 'react' ? ReactStub : undefined)).__test

// ① CSV 公式注入：= + - @ 与制表/回车开头必须先变成文本
const csv = T.csvEscape
const cases = [
  ['=HYPERLINK("http://x")', '"\'=HYPERLINK(""http://x"")"'],
  ['+1+2', "'+1+2"],
  ['-2+3', "'-2+3"],
  ['@SUM(A1:A2)', "'@SUM(A1:A2)"],
  ['\tcmd', "'\tcmd"],
  ['普通标题, 带逗号', '"普通标题, 带逗号"'],
  ['普通标题', '普通标题'],
]
for (const [input, expect] of cases) {
  const out = csv(input)
  check('CSV 转义：' + JSON.stringify(input), out === expect, JSON.stringify(out))
}
check('CSV 公式注入：每个危险前缀都真的加了前导单引号',
  ['=1', '+1', '-1', '@1'].every((x) => csv(x).charAt(0) === "'"), '')

// ② 周期行不再绕过 limit：普通活跃行先占预算，周期组只补空位，置顶组额外可见不占预算
check('周期行吃同一份 limit 预算（普通活跃行优先，周期只补空位，置顶不占预算）',
  /function periodRowsWithin\(rows, budget\)/.test(code)
  && /const urgentNormalCount = Math\.max\(/.test(code)
  && /Math\.max\(0, limit - urgentNormalCount\)/.test(code)
  && /Math\.max\(0, limit - restRows\.length\)/.test(code), '')
check('周期组头只数总数 periodAll.length，不数组内已画条数',
  /count:\s*periodAll\.length/.test(code), '')

// ③ 多窗口 storage 同步
check('置顶/隐藏/周期标签监听 storage 事件',
  /addEventListener\('storage',\s*onStorage\)/.test(code) && /setPinned\(readPinned\(\)\)/.test(code) && /setHiddenIds\(readHidden\(\)\)/.test(code) && /setPeriodTags\(readPeriodTags\(\)\)/.test(code), '')

// ④ 键盘巡览只走 navRows（折叠的周期行没有 DOM）
check('focusIndex 用 navRows 而不是 rows',
  /const focusIndex = navRows\.findIndex/.test(code) && !/const focusIndex = rows\.findIndex/.test(code), '')

// ⑤ 零会话空态：keepAlive 必须包含 allRows.length === 0
check('首次安装零会话也画空态（keepAlive 含 allRows.length === 0）',
  /const keepAlive =[\s\S]{0,520}allRows\.length === 0/.test(code), '')

console.log(failed === 0 ? '\n第 177 轮硬化 6 项全过 ✅' : '\n有 ' + failed + ' 条没过')
process.exit(failed === 0 ? 0 : 1)
