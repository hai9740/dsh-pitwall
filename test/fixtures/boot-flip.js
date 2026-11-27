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
var subs = new Set()
function subscribe(fn) { subs.add(fn); return function () { subs.delete(fn) } }
function emit() { Array.from(subs).forEach(function (f) { try { f() } catch (e) { window.__errs.push(String(e)) } }) }

window.__useSessions = function (sel) {
  return React.useSyncExternalStore(subscribe, function () { return sel(st.sessions) })
}
window.__useSessionStatus = function (sel) {
  return React.useSyncExternalStore(subscribe, function () { return sel(st.status) })
}
window.__usePanelInfo = function (select) {
  var info = { activePanel: window.__current || 's1' }
  return typeof select === 'function' ? select(info) : info
}

window.__set = function (ids, byId, status) {
  st.sessions = { ids: ids, byId: byId }
  st.status = status || new Map()
  emit()
}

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
    get: function (name) {
      if (name === 'uiWorkspace') {
        return {
          openSession: function (id) { (window.__opened = window.__opened || []).push(id); return true },
        }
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
