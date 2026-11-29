// eventsOf 的单元测试：不依赖浏览器、不依赖真日志，用假 JSONL 行锁住行为。
//
// 为什么必须单独有这一组：
// 2026-11-30 那四轮（10~13）我改了 eventsOf 的数据链路七八处，
// 每轮都「22 组 347 条全绿」，但用户一行都看不到 —— 因为没有任何断言覆盖它。
// 评审员早就警告过：「不先补富载荷夹具，改完也测不出来」。
// 这个文件就是那次警告的兑现。
import { eventsOf } from '../index.js'

let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? ' — ' + detail : ''))
}

// 造一行日志：type / time / data 三个字段，和真日志同构
const line = (obj) => JSON.stringify(obj)
const T0 = 1795975400000

// ① 三类事件都认
{
  const text = [
    line({ type: 'tool/call', seq: 1, time: T0, data: { turn: 1, step: 1, name: 'Bash' } }),
    line({ type: 'tool/result', seq: 2, time: T0 + 1000, data: { turn: 1, step: 1, error: { code: 'ENOENT' } } }),
    line({ type: 'turn/end', seq: 3, time: T0 + 2000, data: { turn: 1, reason: { kind: 'completed' } } }),
  ].join('\n')
  const ev = eventsOf(text, 5)
  check('三类事件都认（tool/call、tool/result 带 error、turn/end）', ev.length === 3, JSON.stringify(ev))
  check('tool/call 抽到工具名', ev[0] && ev[0].kind === 'tool' && ev[0].text.indexOf('Bash') >= 0, ev[0] && ev[0].text)
  check('tool/result 抽到错误码', ev[1] && ev[1].kind === 'error' && ev[1].text.indexOf('ENOENT') >= 0, ev[1] && ev[1].text)
  check('turn/end 抽到结束原因', ev[2] && ev[2].kind === 'end' && ev[2].text.indexOf('completed') >= 0, ev[2] && ev[2].text)
  check('每条都带毫秒时间戳', ev.every((e) => typeof e.t === 'number' && e.t > 0), JSON.stringify(ev.map((e) => e.t)))
}

// ② 只取最近 max 条（日志是正序，取尾部）
{
  const parts = []
  for (let i = 0; i < 10; i += 1) {
    parts.push(line({ type: 'tool/call', seq: i, time: T0 + i * 1000, data: { name: 'T' + i } }))
  }
  const ev = eventsOf(parts.join('\n'), 3)
  check('max=3 只取最近 3 条', ev.length === 3, String(ev.length))
  check('取的是尾部（T7/T8/T9）', ev[0].text.indexOf('T7') >= 0 && ev[2].text.indexOf('T9') >= 0, ev.map((e) => e.text).join(','))
}

// ③ 不认的事件类型要跳过（job/registered、assistant/message 这些不该进副标题）
{
  const text = [
    line({ type: 'job/registered', seq: 1, time: T0, data: { id: 'j1' } }),
    line({ type: 'assistant/message', seq: 2, time: T0 + 1000, data: { text: 'hi' } }),
    line({ type: 'step/start', seq: 3, time: T0 + 2000, data: {} }),
    line({ type: 'turn/end', seq: 4, time: T0 + 3000, data: { reason: { kind: 'errored' } } }),
  ].join('\n')
  const ev = eventsOf(text, 5)
  check('只留会改变判断的事件（4 行进、1 条出）', ev.length === 1, JSON.stringify(ev))
  check('留下的那条是 turn/end', ev[0] && ev[0].kind === 'end', ev[0] && ev[0].kind)
}

// ④ 没有 time 字段的行要丢掉（不能给出「1970 年」这种假时间）
{
  const text = [
    line({ type: 'tool/call', seq: 1, data: { name: 'NoTime' } }),
    line({ type: 'tool/call', seq: 2, time: T0, data: { name: 'HasTime' } }),
  ].join('\n')
  const ev = eventsOf(text, 5)
  check('没有 time 的行被丢掉（不给假时间戳）', ev.length === 1 && ev[0].text.indexOf('HasTime') >= 0, JSON.stringify(ev))
}

// ⑤ 脏输入不能抛
{
  const cases = [
    ['空字符串', ''],
    ['纯垃圾行', 'not json\n{broken\n\n'],
    ['null 行', 'null\n'],
    ['数组行', '[]\n'],
    ['只有类型没有 data', line({ type: 'turn/end', time: T0 })],
  ]
  let threw = null
  for (const [name, text] of cases) {
    try {
      eventsOf(text, 3)
    } catch (e) {
      threw = name + ': ' + e.message
      break
    }
  }
  check('⑤ 脏输入都不抛', threw === null, threw === null ? '5 种都安全' : threw)
}

// ⑥ error 没有 code 时兜底成「出错」，不能输出空文本
{
  const text = line({ type: 'tool/result', seq: 1, time: T0, data: { error: {} } })
  const ev = eventsOf(text, 3)
  check('错误码缺失时兜底非空文本', ev.length === 1 && ev[0].text.length > 0, ev[0] && ev[0].text)
}

console.log(failed === 0 ? '\n事件提取全部正确 ✅' : `\n有 ${failed} 项不对`)
process.exit(failed === 0 ? 0 : 1)
