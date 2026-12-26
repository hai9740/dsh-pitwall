/* ══════ 挂载桩注意事项（踩过的两个坑，改这个文件前先看）══════
   1) 插件用 ctx.effect(fn) 注入皮肤的 <style>：effect 必须真的执行 fn()，
      写成空函数 = 整页没有皮肤 CSS，表现为"裸 HTML 竖排 + 高亮/颜色全不生效"。
   2) 挂载 props 是三行并列的键（useSessions / useSessionStatus / usePanelInfo），
      别按行做"整行替换"——删掉一行就等于把那项能力摘了，面板会提示"会话资源未就绪"。
   3) 当前会话由 window.__current 指定，经 usePanelInfo 的 selector 返回 activePanel。
   ══════════════════════════════════════════════════════════ */
window.__errs = []
window.__bootTrace = []
var st = { sessions: { ids: [], byId: {} }, status: new Map() }
// R227：DSH 原版未读标记 API 的桩：ctx.uiSession.sessionStatus.mark(id, unread) 会改状态表并广播。
var sessionStatusStub = { mark: function (id, unread) {
  ;(window.__marked = window.__marked || []).push([id, unread === true])
  var next = new Map(st.status || [])
  var cur = next.get(id) || {}
  next.set(id, Object.assign({}, cur, { completionUnread: unread === true }))
  st.status = next
  emit()
  return Promise.resolve()
} }
var uiSessionStub = { sessionStatus: sessionStatusStub }
var subs = new Set()
function subscribe(fn) { subs.add(fn); return function () { subs.delete(fn) } }
function emit() { Array.from(subs).forEach(function (f) { try { f() } catch (e) { window.__errs.push(String(e)) } }) }

// R213：真钩子（SnapshotSelectorHook）支持第二参 equal；桩也得认，否则「快照换了但内容没变
// 不该重渲染」这条优化在夹具里测不出来（优化被桩吞掉 → 测试全绿但等于没测）。
// 用和 useSyncExternalStoreWithSelector 一样的语义：输入没换直接返回上次结果；输入换了但
// equal(上次选中, 这次选中) → 仍返回上次那个引用（React 不重渲染）。
function selectorHook(getSource) {
  return function (sel, eq) {
    var cache = React.useRef(null)
    if (cache.current === null) cache.current = { has: false, input: undefined, out: undefined }
    var getSnapshot = function () {
      var c = cache.current
      var input = getSource()
      if (c.has && c.input === input) return c.out
      var next = sel(input)
      if (c.has && typeof eq === 'function' && eq(c.out, next)) { c.input = input; return c.out }
      c.has = true; c.input = input; c.out = next
      return next
    }
    return React.useSyncExternalStore(subscribe, getSnapshot)
  }
}
window.__useSessions = selectorHook(function () { return st.sessions })
window.__useSessionStatus = selectorHook(function () { return st.status })
window.__usePanelInfo = function (select) {
  // R256：真实 DSH 0.4 的 layout 还带 activePanelId —— null = 会话/对话主视图，非 null = 插件页/设置页等 MainPanel。
  // 桩默认给 null（= 对话视图，浮层照常显示）；用例想模拟「切到插件页」时在挂载前设 window.__panelId。
  var info = { activePanel: window.__current || 's1', activePanelId: window.__panelId === undefined ? null : window.__panelId }
  return typeof select === 'function' ? select(info) : info
}

window.__set = function (ids, byId, status) {
  st.sessions = { ids: ids, byId: byId }
  st.status = status || new Map()
  emit()
}
// 暴露桩内部状态：断言要能区分「只在界面上改了」和「真的写回了宿主投影」
window.__stubState = st

window.__mount = function () {
  var mod = window.__spec.factory(function (id) {
    if (id === 'react') return React
    throw new Error('req:' + id)
  })
  var Comp = null
  var ctx = {
    locale: { register: function () {} },
    // 插件用 ctx.effect 注入皮肤的 <style>；这里必须真的执行，否则整页没有皮肤 CSS
    effect: function (fn) { try { return fn() } catch (e) { window.__bootTrace.push('effect:' + String(e)); return function () {} } },
    logger: { info: function () {}, warn: function () {}, error: function () {} },
    // ⚠ 产品代码的 openSession 用的是 ctx.get('uiWorkspace').openSession(id)，
    // 不是 props.openSession。这里一直返回 undefined 的话，「打开会话」这条链路
    // 在测试里永远走不到（点击 / Enter 都只会 flash「该会话不可切换」）。
    // ⚠ 改名走的是 ctx.get('sessions').using(id, {source}, ref => ref.binding.session.rename(t))，
    // 不是 sessions.rename。这里不实现 using 的话，右键改名在测试里永远只 flash
    // 「这个环境不支持改名」——测出来的不是产品行为，是桩的缺口。
    // window.__renameMode 控制三种结局：
    //   'ok'（默认）→ 真的改 byId[id].title 并 emit，列表随之刷新
    //   'reject'    → RemoteResult {ok:false, error:{message}}，验证失败原因能露到界面
    //   'throw'     → 回调抛错，验证 catch 分支
    //   'nousing'   → 服务上没有 using，验证「环境不支持」这条分支
    get: function (name) {
      if (name === 'uiSession') return uiSessionStub
      if (name === 'uiWorkspace') {
        return {
          openSession: function (id) { (window.__opened = window.__opened || []).push(id); return true },
        }
      }
      if (name === 'sessions') {
        var mode = window.__renameMode || 'ok'
        var svc = {
          // 第 152 轮：findCurrentId 走的是 retainInfo(id).getSnapshot().retainedBy.mainView > 0，
          // 桩没有这个方法时**每一行都不是「当前」**，于是 data-cur 恒空、行级横扫测不出来。
          // window.__current 指定哪一行被主视图持有；不给就返回空对象（行为与旧桩一致）。
          retainInfo: function (id) {
            return {
              getSnapshot: function () {
                return {
                  referenceCount: window.__current === id ? 1 : 0,
                  retainedBy: window.__current === id ? { mainView: 1 } : {},
                }
              },
            }
          },
          using: function (id, options, fn) {
            // 真 DSH 的 using 是 async 方法（contract/sessions.ts:66 返回 Promise<T>），
            // 回调里的同步 throw 会变成 rejected promise，不是同步抛。
            // 桩这里必须 async 同构，否则「回调抛错」在桩里走的是同步 catch 分支，
            // 测出来的失败路径和线上不是同一条。
            return (async function () {
              var ref = {
                sessionId: id,
                binding: {
                  session: {
                    rename: function (title) {
                      if (mode === 'throw') throw new Error('stub boom')
                      if (mode === 'reject') {
                        return Promise.resolve({ ok: false, error: { message: '宿主拒绝了' } })
                      }
                      if (st.sessions.byId[id]) st.sessions.byId[id].title = title
                      emit()
                      return Promise.resolve({ ok: true, title: title })
                    },
                  },
                },
                release: function () {},
              }
              return await fn(ref)
            })()
          },
        }
        if (mode === 'nousing') delete svc.using
        return svc
      }
      return undefined
    },
    on: function () { return function () {} },
    slots: {
      inject: function (name, fn) { window.__bootTrace.push('inject:' + name); Comp = fn() },
      register: function (meta, comp) { window.__bootTrace.push('register'); return comp },
    },
  }
  try {
    mod.apply(ctx)
  } catch (e) {
    window.__bootTrace.push('throw:' + String(e))
  }
  if (!Comp) return false
  ReactDOM.createRoot(document.getElementById('overlay')).render(React.createElement(Comp, {
    useSessions: window.__useSessions,
    useSessionStatus: window.__useSessionStatus,
    usePanelInfo: window.__usePanelInfo,
    t: function (k) { return k },
    openSession: function (id) { (window.__opened = window.__opened || []).push(id) },
    services: ctx,
  }))
  return true
}

window.__seedSessions = function () {
  var now = Date.now()
  var ids = ['s1', 's2']
  var byId = {
    s1: { id: 's1', title: '优化模型列表并修复 Qoder', cwd: 'Documents/车辆管理工作', updatedAt: now, blank: false, origin: 'user' },
    s2: { id: 's2', title: '整理 ETC 发票台账', cwd: 'Documents/车辆管理工作', updatedAt: now - 3600000, blank: false, origin: 'user' },
  }
  var status = new Map()
  status.set('s1', { running: true })
  status.set('s2', { pendingInteraction: { kind: 'approval' } })
  window.__set(ids, byId, status)
}
