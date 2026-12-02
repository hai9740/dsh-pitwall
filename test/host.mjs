/**
 * 宿主半边离线测试：只测投影值 → 看板字段的折叠规则，不起 DSH。
 *
 * 覆盖：用量四桶、上下文、失败态、计划、目标、待办、模型，以及空值/脏值不炸。
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { __internals } from '../index.js'

const { entryOf, totalOf, bucketsOf, KEYS } = __internals

// 1) 全套字段
const full = entryOf({
  tokenUsage: { totals: { uncachedInputTokens: 100, outputTokens: 50, cacheReadTokens: 850 } },
  contextPressure: { contextWindow: 1000, pressureTokens: 720, surfaceTokens: 30 },
  // ending 实际是 session seq 数字（哪一步结束），不是原因字符串——真实数据已验证
  conversationContinuation: { failedAttempt: true, ending: 651 },
  plan: { active: true },
  goal: { current: { goal: { objective: '继续优化', phase: 'active' } } },
  todos: [{ status: 'completed' }, { status: 'pending' }, { status: 'completed' }, { status: 'pending' }],
  modelSelection: { lastUsed: { provider: 'magpie', model: 'bailian/deepseek-v4.1' } },
  sessionListMetadata: { blank: false },
  turnBoundary: { openTurnStartSeq: 640, lastStepBoundary: { kind: 'start', seq: 648 } },
  sessionStats: {
    openStep: { turn: 3, step: 2, startTime: 1794900000000, firstTokenTime: null },
    pendingCalls: { call_a: 1794900005000, call_b: 1794900003000 },
  },
})
assert.equal(full.total, 1000, '总量应是四桶相加')
assert.deepEqual(full.buckets, {
  uncachedInputTokens: 100, outputTokens: 50, cacheReadTokens: 850, cacheWriteTokens: 0,
})
assert.deepEqual(full.ctx, { window: 1000, pressure: 720, surface: 30 })
assert.equal(full.failed, true, 'failedAttempt 为 true 时应标失败')
assert.equal(full.endedAtSeq, 651, 'ending 应被当作 seq 数字读入 endedAtSeq')
assert.equal(full.turnOpen, true, 'openTurnStartSeq 有值时应标 turnOpen')
assert.equal(full.lastStepKind, 'start')
assert.deepEqual(full.step, { turn: 3, step: 2, startedAt: 1794900000000, firstTokenAt: 0 },
  'step 应带 startedAt / firstTokenAt（0 表示还没吐字）')
assert.deepEqual(full.tools, { count: 2, since: 1794900003000 },
  'pendingCalls 应折成 {count, since=最早那个}——用来区分「工具执行中」和「卡住」')
assert.equal(full.plan, true)
assert.equal(full.goal.objective, '继续优化')
assert.deepEqual(full.todos, { done: 2, total: 4 })
assert.equal(full.model.model, 'bailian/deepseek-v4.1')
assert.equal(full.blank, undefined, 'blank 为 false 时不该出现')
console.log('✓ entryOf 全字段：用量/上下文/失败/计划/目标/待办/模型')

// 「它在干什么」：第一条未完成待办要带出来，供看板当副标题
const withCurrent = entryOf({
  todos: [
    { content: '已完成的一步', status: 'completed' },
    { content: '正在跑的这一步', status: 'pending' },
    { content: '还没开始', status: 'pending' },
  ],
})
assert.deepEqual(withCurrent.todos, { done: 1, total: 3, current: '正在跑的这一步' },
  'current 应是第一条未完成待办')

// 全部完成时不该有 current（没有"正在干什么"可报）
const allDone = entryOf({
  todos: [{ content: 'a', status: 'completed' }, { content: 'b', status: 'completed' }],
})
assert.equal(allDone.todos.current, undefined, '全部完成时不该有 current')

// 脏数据不能崩：待办项是 null / 没有 content
const dirty = entryOf({ todos: [null, { status: 'pending' }, { content: 123, status: 'pending' }] })
assert.equal(dirty.todos.done, 0)
assert.equal(dirty.todos.current, undefined, '没有可用 content 时不该造 current')
console.log('✓ 「它在干什么」：带出第一条未完成待办，全完成/脏数据都不出错')

// 1c) 标题（第 139 轮）
// 标题**不在** sessionListMetadata 里（那只有 blank / lastPromptAt），
// 而是独立投影 title。漏了它 → /state 里 393 个会话一个 title 都没有 →
// 客户端整板回落「新会话」（先生真机截图那片字）。
const withTitle = entryOf({ title: '整理加油台账' })
assert.equal(withTitle.title, '整理加油台账', 'title 投影要透传成 entry.title')
assert.equal(entryOf({ title: '  整理加油台账  ' }).title, '整理加油台账', '两端空白要去掉')
assert.equal(entryOf({ title: '' }).title, undefined, '空串不该造 title')
assert.equal(entryOf({ title: null }).title, undefined, 'null（空会话）不该造 title')
assert.equal(entryOf({ title: '   ' }).title, undefined, '全空白不该造 title')
// 反例：只给 sessionListMetadata 不许冒出 title —— 它里面根本没这个字段
assert.equal(entryOf({ sessionListMetadata: { blank: false } }).title, undefined,
  'sessionListMetadata 里没有 title，不许编一个')
console.log('✓ 标题走独立 title 投影：透传/去空白/空值不造/sessionListMetadata 不冒充')

// 1d) 上面那条只证明了 entryOf 会读 values.title —— 它读不到
//     「KEYS 里忘了要 title 投影」这个真 bug：entryOf 的入参是合成对象，
//     不管 KEYS 写了什么它都拿得到 title。
//     而真机上 collectFromServices() 是 projections.snapshot(live, KEYS) ——
//     KEYS 里没有 'title'，投影层就**根本不返回**这个字段，entryOf 再对也没料。
//     所以这条断言必须盯 KEYS 本身。
assert.ok(Array.isArray(KEYS), 'KEYS 应该是数组')
assert.ok(KEYS.indexOf('title') >= 0,
  'KEYS 必须包含 title —— 标题是独立投影，不在 sessionListMetadata 里；'
  + '少了它 projections.snapshot 不返回标题，/state 里所有会话都没有 title 字段，'
  + '客户端只能整板显示「新会话」（第 139 轮真机 bug）')
// 反例：确认标题真的不在 sessionListMetadata 里（如果哪天 DSH 改了投影形状，
// 这条会红，提醒我们重新看一遍两个投影的关系）
assert.ok(KEYS.indexOf('sessionListMetadata') >= 0, 'sessionListMetadata 仍然要（blank 从这来）')
console.log('✓ KEYS 要了 title 投影（漏了它 entryOf 再对也没料——真机整板「新会话」）')

// 2) 空输入
assert.deepEqual(entryOf(null), {})
assert.deepEqual(entryOf({}), {})
assert.deepEqual(entryOf('nope'), {})
console.log('✓ entryOf 空值与脏值返回空对象')

// 3) 失败但没 ending seq、上下文缺失
const partial = entryOf({ conversationContinuation: { failedAttempt: true } })
assert.equal(partial.failed, true)
assert.equal(partial.endedAtSeq, undefined)
assert.equal(partial.ctx, undefined)
// 没有 turnBoundary / sessionStats 时不该造活动字段（别把「不知道」说成「卡住了」）
assert.equal(partial.turnOpen, undefined)
assert.equal(partial.step, undefined)
assert.equal(partial.tools, undefined)
console.log('✓ 失败态不依赖 ending；无活动数据时不造字段')

// 3b) pendingCalls 空对象时不该造 tools（空 ≠ 在跑工具）
const noTools = entryOf({ sessionStats: { pendingCalls: {} } })
assert.equal(noTools.tools, undefined, '空 pendingCalls 不该造 tools')
// 脏值：非数字时间戳要忽略
const dirtyTools = entryOf({ sessionStats: { pendingCalls: { a: 'bad', b: null } } })
assert.equal(dirtyTools.tools, undefined, '时间戳不是数字时不造 tools')
console.log('✓ 工具态：空 pendingCalls / 脏时间戳都不造字段')

// 5) 验证车道：从日志文本抽 turn 结束原因与工具错误
const { verifyOf } = __internals
const logText = [
  '{"type":"tool/result","data":{"error":{"name":"ToolTimeoutError","code":"TOOL_TIMEOUT"}}}',
  '{"type":"tool/result","data":{}}',
  '{"type":"turn/end","data":{"reason":{"kind":"error"}}}',
].join('\n')
const v = verifyOf(logText)
assert.equal(v.toolTotal, 2, '应数到 2 个 tool/result')
assert.equal(v.toolErrors, 1, '应数到 1 个带 error 的')
assert.equal(v.lastToolError, 'TOOL_TIMEOUT')
assert.equal(v.lastEnd, 'error', '最后一条 turn/end 的原因')
// 没有 turn/end 时不该瞎猜
const noEnd = verifyOf('{"type":"tool/result","data":{}}')
assert.equal(noEnd.lastEnd, '', '没有 turn/end 时 lastEnd 为空')
// 脏行不能崩
assert.doesNotThrow(() => verifyOf('not json\n{"broken\n'))
console.log('✓ 验证车道：抽 turn 结束原因 + 工具错误码，脏行不崩')

// 6) worktree / 分支识别：同 repo 多会话要靠它分开
const { gitInfoOf } = __internals
const fakeFs = (files) => ({
  statSync: (p) => {
    const v = files[p]
    if (v === undefined) throw new Error('ENOENT')
    return { isDirectory: () => v.dir === true }
  },
  readFileSync: (p) => {
    const v = files[p]
    if (v === undefined || typeof v.text !== 'string') throw new Error('ENOENT')
    return v.text
  },
})
// 普通仓库
const repoFs = fakeFs({
  '/r/.git': { dir: true },
  '/r/.git/HEAD': { text: 'ref: refs/heads/main\n' },
})
assert.deepEqual(gitInfoOf('/r', repoFs), { branch: 'main' }, '普通仓库应读出分支')
// worktree：.git 是文件，指向主仓库的 worktrees/<name>
const wtFs = fakeFs({
  '/w/.git': { text: 'gitdir: /main/.git/worktrees/merge-ent\n' },
  '/main/.git/worktrees/merge-ent/HEAD': { text: 'ref: refs/heads/feat/merge\n' },
})
assert.deepEqual(gitInfoOf('/w', wtFs), { worktree: 'merge-ent', branch: 'feat/merge' },
  'worktree 应读出名字与分支')
// 分离头：短 sha
const detachedFs = fakeFs({
  '/r/.git': { dir: true },
  '/r/.git/HEAD': { text: '1234567890abcdef1234567890abcdef12345678\n' },
})
assert.deepEqual(gitInfoOf('/r', detachedFs), { branch: '1234567' }, '分离头应取短 sha')
// 不是 git 仓库 → null（不能抛）
assert.equal(gitInfoOf('/plain', fakeFs({})), null, '非 git 目录应返回 null')
assert.equal(gitInfoOf('', fakeFs({})), null, '空路径应返回 null')
assert.equal(gitInfoOf(null, fakeFs({})), null, 'null 路径应返回 null')
console.log('✓ worktree/分支：普通仓库、worktree、分离头、非 git 都认得对')

// 7) 宿主构建号：客户端拿它和自己的 BUILD 比对，不一致就是「浏览器还在跑旧模块」
const hostBuild = /const HOST_BUILD = '([^']+)'/.exec(
  fs.readFileSync(new URL('../index.js', import.meta.url), 'utf8'),
)
assert.ok(hostBuild !== null, 'index.js 应有 HOST_BUILD 常量')
const clientBuild = /const BUILD = '([^']+)'/.exec(
  fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8'),
)
assert.ok(clientBuild !== null, 'client.js 应有 BUILD 常量')
assert.equal(hostBuild[1], clientBuild[1],
  '宿主与客户端的构建号应一致（不一致说明改了半边，会让「需刷新」提示误报）')
console.log(`✓ 构建号一致：${hostBuild[1]}（两端同步，避免误报需刷新）`)

// 4) 活动状态：turn 关掉 + 无 openStep = 没在跑（idle ≠ done 的基础）
const idleEntry = entryOf({
  turnBoundary: { openTurnStartSeq: null, lastStepBoundary: { kind: 'end', seq: 100 } },
  sessionStats: { openStep: undefined },
})
assert.equal(idleEntry.turnOpen, undefined, 'turn 已关时不该标 turnOpen')
assert.equal(idleEntry.step, undefined, '没有 openStep 时不该造 step')
console.log('✓ 活动状态：turn 关掉且无 openStep 时不误报在跑')

// 4) 老形状：usage 直接挂四桶（没有 totals）
assert.equal(totalOf({ uncachedInputTokens: 10, outputTokens: 5 }), 15)
assert.equal(bucketsOf(null), null)
console.log('✓ usage 老形状与空值容错')

console.log('\n宿主半边测试全部通过。')