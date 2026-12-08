// 活宿主探测的判定（第 159 轮）：把「一致 / 不一致」这一句话，拆成可判定的几种状态。
//
// 为什么要有这个文件：`tools/host-live-check.mjs` 早就把「宿主内存里的代码 == 盘上这份」
// 量得很准（codeHash + clientHash 两边都验），但**发版脚本只会读它的退出码**，
// 于是三种完全不同的情况被压成同一句「有一条检查没生效」：
//   ① 宿主是更早的一次构建（改了还没重启）—— 发版流程里 bump 先跑，所以这一条
//      **必然**成立，它既不是缺陷，也构不成真机验证；
//   ② 版本串一样、代码不一样 —— 改了代码没 bump，重启也解不掉，是**真缺陷**；
//   ③ 探不到宿主 —— 是「没测」，不是「不一致」。
// 把判定抽成纯函数，一是能在离线测试里把每种状态钉死，二是让发版脚本、交付 README
// 用**同一套话术**，不再各写一份 if/else（第 157 轮端口那次就是两份实现漂了）。
//
// 用法：
//   import { verdictOf } from './live-verdict.mjs'
//   const v = verdictOf(probe)   // probe = host-live-check.mjs --json 的对象
//
// 返回 { code, ok, blocksShip, title, detail, action }

/** 所有可能的判定码。测试会遍历它，保证每种都有话说。 */
export const VERDICT_CODES = ['verified', 'inconsistent', 'changed-without-bump', 'needs-restart', 'unreachable', 'no-result']

const short = (h) => (typeof h === 'string' && h.length > 16 ? h.slice(0, 16) + '…' : String(h))

/**
 * @param {null|object} probe  host-live-check.mjs --json 的结果
 * @returns {{code:string, ok:boolean, blocksShip:boolean, title:string, detail:string, action:string}}
 */
export function verdictOf(probe) {
  if (probe === null || probe === undefined) {
    return {
      code: 'no-result',
      ok: false,
      blocksShip: false,
      title: '没跑活宿主探测',
      detail: '这次发版没跑探测，或者探测崩了 —— 这不是「一致」，是「没测」。',
      action: '跑一次：node tools/host-live-check.mjs',
    }
  }

  if (probe.live === null || probe.live === undefined) {
    const how = typeof probe.how === 'string' && probe.how !== '' ? probe.how : ('端口 ' + String(probe.port))
    const err = typeof probe.error === 'string' && probe.error !== '' ? '；请求报错：' + probe.error : ''
    return {
      code: 'unreachable',
      ok: false,
      blocksShip: false,
      title: '探不到宿主',
      detail: how + err + ' —— 这是「没测」，不是「不一致」。',
      action: '确认 DSH 在跑（或宿主冷启动超过 75 秒还没起来），再跑 node tools/host-live-check.mjs',
    }
  }

  if (probe.same === true) {
    const exact = probe.exact === true
    // ⚠ 自相矛盾（第 160 轮）：代码哈希对得上，版本串却对不上。
    // 现实中造不出来（`bump-build.mjs` 同时改两个文件的版本串，哈希必然跟着变），
    // 所以它一旦出现，说明宿主或盘上有一方被人动过手 —— 那正是最该报出来的时候。
    // 原来这一支直接归进 verified：两个信号打架，工具却挑好听的说。
    if (probe.buildSame === false) {
      return {
        code: 'inconsistent',
        ok: false,
        blocksShip: false,
        title: '代码哈希一致，但版本串对不上 —— 自相矛盾',
        detail: '宿主 build ' + String(probe.live) + '，盘上 ' + String(probe.disk)
          + '；可两边 index.js 的哈希是相同的。正常流程造不出这个状态（bump 会同时改版本串和哈希），'
          + '说明其中一方被人手动改过。',
        action: '看一眼：是不是有人只改了 BUILD 字符串，或者宿主报的 build 是旧缓存',
      }
    }
    return {
      code: 'verified',
      ok: true,
      blocksShip: false,
      title: exact ? '内存里跑的就是这份源码' : '版本串一致（这个宿主不报 codeHash，只证明了版本串）',
      detail: exact
        ? 'index.js 的 codeHash 与盘上 sha256 相同。client.js 的 clientHash 是宿主**启动时**读盘的快照，'
          + '不等于浏览器此刻执行的那份 —— 浏览器那一半看面板顶部有无「宿主 X / 本页 Y」错配提示。'
        : '这个宿主版本不报 codeHash，所以只证明了版本串，没证明是同一份代码。',
      action: '无需操作',
    }
  }

  if (probe.buildSame === true) {
    return {
      code: 'changed-without-bump',
      ok: false,
      blocksShip: true,
      title: '版本串一样、代码不一样',
      detail: 'index.js 内存 ' + short(probe.liveHash) + ' ≠ 盘上 ' + short(probe.diskHash)
        + '。这是「改了代码没 bump」——重启也解不掉，版本串一样，重启后仍是这个状态。',
      action: '先 node tools/bump-build.mjs 再重启 DSH',
    }
  }

  return {
    code: 'needs-restart',
    ok: false,
    blocksShip: false,
    title: '宿主是更早的一次构建（改了还没重启）',
    detail: '宿主 build ' + String(probe.live) + '，盘上 ' + String(probe.disk)
      + '。发版流程里 bump 先跑，所以这一条在发版时**必然**成立 —— 它既不说明代码坏了，也构不成真机核对。',
    action: '重启 DSH 后再跑一次 node tools/host-live-check.mjs，判成 verified 才算真机核对过',
  }
}
