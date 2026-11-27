/**
 * 异常输入测试：宿主服务返回脏数据时，插件不能抛错（抛错会让整个浮层白屏）。
 *
 * 真实环境里 useSessions 可能给出 null、缺字段、类型不对的 summary，
 * 这类问题平时不会出现，一旦出现就是插件消失、连报错都看不到。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const code = fs.readFileSync(path.join(here, '..', 'client.js'), 'utf8')

let captured = null
const storage = new Map()
const windowStub = {
  __ModuleLoader__: { load: (s) => { captured = s } },
  innerWidth: 1400,
  innerHeight: 900,
  addEventListener() {},
  removeEventListener() {},
  setTimeout: () => 0,
  clearTimeout() {},
  setInterval: () => 0,
  clearInterval() {},
  requestAnimationFrame: (f) => { f(0); return 1 },
  cancelAnimationFrame() {},
  fetch: () => Promise.reject(new Error('no net')),
  matchMedia: () => ({ matches: false }),
  localStorage: {
    getItem: (k) => (storage.has(k) ? storage.get(k) : null),
    setItem: (k, v) => storage.set(k, String(v)),
  },
}
const React = {
  Fragment: Symbol('F'),
  createElement: (t, p, ...c) => ({ type: t, props: p || {}, children: c }),
  useState: (i) => [typeof i === 'function' ? i() : i, () => {}],
  useEffect() {},
  useLayoutEffect() {},
  useRef: (v) => ({ current: v }),
  useCallback: (f) => f,
}
const documentStub = {
  createElement: () => ({ setAttribute() {}, remove() {}, textContent: '' }),
  head: { appendChild() {} },
  addEventListener() {},
  removeEventListener() {},
  querySelector: () => null,
  elementFromPoint: () => null,
  activeElement: null,
  hidden: false,
}

new Function('window', 'document', 'navigator', code)(windowStub, documentStub, { language: 'zh-CN' })
const plugin = captured.factory((n) => (n === 'react' ? React : undefined))

let Component = null
plugin.apply({
  locale: { register() {} },
  effect: (f) => f(),
  get: () => undefined,
  slots: {
    inject: (k, cb) => cb(),
    register: (o, c) => { Component = c; return () => {} },
  },
})

const t = (k) => k
const cwd = 'D:\\work\\demo'

/** 渲染并吞掉异常，返回 { ok, error }。 */
function tryRender(props) {
  try {
    Component(props)
    return { ok: true }
  } catch (e) {
    return { ok: false, error: e && e.message ? e.message : String(e) }
  }
}

const baseProps = {
  useSessionStatus: (s) => s(new Map()),
  usePanelInfo: (s) => s({ activePanel: null }),
  t,
  openSession() {},
}

const cases = [
  {
    name: 'useSessions 返回 null',
    props: { ...baseProps, useSessions: (s) => s(null) },
  },
  {
    name: 'useSessions 返回 undefined',
    props: { ...baseProps, useSessions: (s) => s(undefined) },
  },
  {
    name: 'useSessions 返回字符串（类型不对）',
    props: { ...baseProps, useSessions: (s) => s('oops') },
  },
  {
    name: 'ids 不是数组',
    props: { ...baseProps, useSessions: (s) => s({ ids: 'not-array', byId: {} }) },
  },
  {
    name: 'byId 是 null',
    props: { ...baseProps, useSessions: (s) => s({ ids: ['a'], byId: null }) },
  },
  {
    name: 'summary 是 null',
    props: { ...baseProps, useSessions: (s) => s({ ids: ['a'], byId: { a: null } }) },
  },
  {
    name: 'summary 缺 title / cwd / updatedAt',
    props: { ...baseProps, useSessions: (s) => s({ ids: ['a'], byId: { a: {} } }) },
  },
  {
    name: 'updatedAt 是字符串',
    props: {
      ...baseProps,
      useSessions: (s) => s({ ids: ['a'], byId: { a: { title: 'x', cwd, updatedAt: 'not-a-number' } } }),
    },
  },
  {
    name: 'statusMap 返回 null',
    props: { ...baseProps, useSessions: (s) => s({ ids: ['a'], byId: { a: { title: 'x', cwd } } }), useSessionStatus: (s) => s(null) },
  },
  {
    name: 'statusMap 里的值是 null',
    props: {
      ...baseProps,
      useSessions: (s) => s({ ids: ['a'], byId: { a: { title: 'x', cwd, running: true } } }),
      useSessionStatus: (s) => s(new Map([['a', null]])),
    },
  },
  {
    name: 'usePanelInfo 返回 null',
    props: { ...baseProps, useSessions: (s) => s({ ids: ['a'], byId: { a: { title: 'x', cwd } } }), usePanelInfo: (s) => s(null) },
  },
  {
    name: 't() 抛错（语言服务异常）',
    props: {
      ...baseProps,
      useSessions: (s) => s({ ids: ['a'], byId: { a: { title: 'x', cwd } } }),
      t: () => { throw new Error('locale boom') },
    },
  },
]

let failed = 0
console.log('=== 异常输入：插件不该抛错 ===')
for (const c of cases) {
  const r = tryRender(c.props)
  if (r.ok) {
    console.log(`✓ ${c.name}`)
  } else {
    failed += 1
    console.log(`✗ ${c.name} — 抛错: ${r.error}`)
  }
}

// makeLocalizer 兜底：语言服务抛错时应回落到内置字典，而不是把异常透出去
const { makeLocalizer, DICT } = plugin.__test
if (typeof makeLocalizer === 'function') {
  const localize = makeLocalizer(() => { throw new Error('boom') }, DICT.zh)
  let locOk = true
  for (const [key, expect] of [['title', '会话看板'], ['fail', '失败'], ['searchPlaceholder', '搜标题/目录 · @pin 置顶 · @done 完成']]) {
    const got = localize(key)
    if (got !== expect) {
      locOk = false
      failed += 1
      console.log(`✗ makeLocalizer(${key}) 应回落到「${expect}」，实际「${got}」`)
    }
  }
  if (locOk) console.log('✓ makeLocalizer 在语言服务抛错时回落到内置字典')
}

console.log(failed === 0 ? '\n异常输入全部安全。' : `\n有 ${failed} 项会抛错。`)
process.exitCode = failed === 0 ? 0 : 1
