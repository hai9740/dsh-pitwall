/**
 * Host half of the session-board bundle（会话看板）。
 *
 * 客户端那半边只拿到「会话列表 + 运行状态」，拿不到每个会话的 token、上下文占用、
 * 失败标记这些东西，所以这里开只读路由把投影缓存里的信号掏出来：
 *
 *     GET /plugin/dsh-pitwall/state      （新，推荐）
 *     GET /plugin/dsh-pitwall/tokens     （旧路径，形状一致，保留兼容）
 *
 * 返回：
 *   { at, source, sessions: { [id]: {
 *       total, buckets, last?,              // token 用量
 *       ctx?: { surface, pressure, window } // 上下文占用
 *       failed?, ending?,                   // 上一轮是不是挂了
 *       plan?, goal?, todos?, model?, blank?
 *   } } }
 *
 * 取数优先级（借用 dsh-session-token-badge 已跑通的那套）：
 *   1. 官方服务：sessionQuery.listSessions() + 活动会话 sessionProjections.snapshot /
 *      冷会话 sessionProjectionCache.cachedSnapshot，一次读多个 key
 *   2. 兜底：直接读 <DSH_HOME>/storages/session_projcache/sessions/*.json
 *
 * 结果做 5 秒进程内 memo：看板 8 秒轮询一次，没必要每次都重扫会话列表。
 */

import { readdir, readFile, stat, mkdir, rename, rm, writeFile, open } from 'node:fs/promises'
import { readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { zstdDecompressSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

export const name = 'dsh-pitwall'
// 2026-11-30：加了 sessionController —— 这是「行内停止」唯一的能力来源。
// 它提供 'session/cancel'（描述：Cancel one active Agent turn without dropping its pending inbox，
// 参数就一个 { sessionId: string }，invocation.kind='direct'）。
// 之前只 inject webServer，两条路由全是只读，所以看板能看不能动。
export const inject = ['webServer']
// 宿主构建标记：和 client.js 的 BUILD 一起更新。
// 两边不一致 = 服务端是新的、浏览器还在用旧模块（缓存），排查时一眼可判。
const HOST_BUILD = '2026-12-14.04'

// ⚠ 模块加载时算一次 index.js 自己的 sha256（第 126 轮，产品对标十二审）。
// 为什么需要它：HOST_BUILD 是**手写**的版本串，只在 bump-build 时变。
// 而「改了代码没 bump」是开发中最常见的状态 —— 那时 host-live-check 会报假绿：
//   盘上 HOST_BUILD='.47' + 一行内存里没有的代码
//   → ✅ 内存里跑的就是盘上这份代码   exit=0
// 这个值在 import 那一刻算，之后不变，所以它代表「进程内存里那份代码」；
// 工具拿它和盘上文件的 sha256 比，才是真的「同一份代码」。
// 算不出来就报 null（不冒充成功）。
const SELF_HASH = (() => {
  try {
    const selfPath = fileURLToPath(import.meta.url)
    return createHash('sha256').update(readFileSync(selfPath)).digest('hex').toUpperCase()
  } catch (_) {
    return null
  }
})()

// ⚠ client.js 的 sha256，也在加载时算一次（第 134 轮）。
// 客户端那一半的「改了代码没 bump」原来抓不到 —— 现在两边都有哈希。
const CLIENT_HASH = (() => {
  try {
    const p = fileURLToPath(new URL('./client.js', import.meta.url))
    return createHash('sha256').update(readFileSync(p)).digest('hex').toUpperCase()
  } catch (_) { return null }
})()

const ROUTES = ['/plugin/dsh-pitwall/state', '/plugin/dsh-pitwall/tokens', '/plugin/dsh-pitwall/trash', '/plugin/dsh-pitwall/archive']
// cancel 单独注册：它依赖 sessionController，不能进上面的常驻 ROUTES
const CANCEL_ROUTE = '/plugin/dsh-pitwall/cancel'
// 回收站路由（第 151 轮）。和 cancel 不同，它不依赖任何可选服务 —— 搬文件而已，
// 所以进常驻 ROUTES：宿主少一个服务也照样能删能还原。
const TRASH_ROUTE = '/plugin/dsh-pitwall/trash'

// ── 回收站：搬文件，不删文件 ────────────────────────────────────────────
// 先说清为什么这么做（先生 2026-12-04 选的口径是「移入回收站，可还原」）：
//   · DSH 原生**没有**删除会话的接口。宿主 ISessions 只有 create/list/retain/
//     using/rename/fork/scope…；ACP 协议层那个 `session/delete` 本宿主不提供
//     （搜遍 app.asar，只有协议定义和测试夹具）。所以「删除」只能由这一半自己做。
//   · 一旦自己做，「真删」与「搬走」的差别是能否反悔。本机 sessions 目录实测
//     565 个会话日志共 697MB，先生未必记得哪条里面有东西 —— 误删一次就是永久没了。
//   · 所以落地方案是 rename（同盘原子）到 <DSH_HOME>/_pitwall_trash/<id>/，
//     日志目录 + 投影缓存一起搬。搬完宿主再也读不到它，DSH 列表里也不再有，
//     面板上就是「消失了」；还原就是把两样搬回原位，字节不变。
const TRASH_DIR_NAME = '_pitwall_trash'

// 归档路由（第 151 轮）。归档是 DSH **原生就有**的能力，我们只做接线：
// workspaceRegistry.archiveSession(id) / unarchiveSession(id)，archivedSessionIds 是当前集合。
// 走宿主路由而不是客户端直连服务，有两个理由：
//   ① 客户端那半边拿到的是 client-store 的快照，写动作得回落宿主 ctx 上的 workspaceRegistry；
//   ② 写动作要过同源校验 —— 客户端 fetch 自带 Origin，宿主这边能挡，直连服务挡不了。
// ⚠ 不让它进 inject 数组：归档是可选能力，缺了它只该丢按钮，不该丢整块板（与 cancel 同理）。
const ARCHIVE_ROUTE = '/plugin/dsh-pitwall/archive'

function trashRoot() {
	return join(home(), TRASH_DIR_NAME)
}

function projRoot() {
	return join(home(), 'storages', 'session_projcache', 'sessions')
}

/**
 * 会话 id 在磁盘上可能带也可能不带 `session-` 前缀。
 * 真机两种都见过（`a0c42093-…` 与 `session-1af06829-…`），不能只认一种 ——
 * 只认一种的后果是「删除按钮对一半会话报 session-not-found」。
 */
function idVariants(id) {
	const prefix = 'session-'
	const bare = id.startsWith(prefix) ? id.slice(prefix.length) : id
	return bare === id ? [id, prefix + bare] : [id, bare]
}

/**
 * 路径段安全校验（第 183 轮，工程评审实测的路径穿越）：
 * id / meta.group / meta.name 会直接 join 进 sessions 或 _pitwall_trash，
 * 以前 `../../x` 能把文件搬到 DSH_HOME 之外，restore 的 meta 还能指到任意目录。
 * 只放行「单层名字」：非空、不是 . / ..、不含分隔符 / 盘符 / Windows 保留字符。
 * UUID 与真机组名（--D-work--）都过；中文组名也过。
 */
function isSafeSegment(value) {
	if (typeof value !== 'string' || value === '' || value === '.' || value === '..') return false
	if (/[\/\\\0<>:"|?*]/.test(value)) return false
	return true
}

/** 在 sessions/<组>/<id>/session.v4.jsonl.zstd 里找这条会话的日志目录。 */
async function findLogDir(id) {
	const root = join(home(), 'sessions')
	let groups
	try {
		groups = await readdir(root, { withFileTypes: true })
	} catch {
		return null
	}
	const names = idVariants(id)
	for (const group of groups) {
		if (group.isDirectory() !== true) continue
		for (const name of names) {
			const dir = join(root, group.name, name)
			try {
				await stat(join(dir, 'session.v4.jsonl.zstd'))
			} catch {
				continue
			}
			return { group: group.name, name, dir }
		}
	}
	return null
}

/** 投影缓存里读标题（回收站清单要能认人，只给一串 uuid 等于没给）。 */
async function titleOfProjection(id) {
	for (const name of idVariants(id)) {
		try {
			const doc = JSON.parse(await readFile(join(projRoot(), name + '.json'), 'utf8'))
			const row = doc?.record?.rows?.title
			if (row !== null && row !== undefined && typeof row.val === 'string' && row.val.trim() !== '') {
				return row.val.trim()
			}
		} catch { /* 没有就退回空串 */ }
	}
	return ''
}

/**
 * 投影里的 turnBoundary 是 DSH 自己维护的「这一轮有没有结束」事实。
 * 有 openTurnStartSeq 就是还在跑；文件存在但没有这个字段 = 明确没在跑；
 * 一份投影都读不到 = 不知道（null），由调用方决定是保守拒绝还是放行。
 */
async function turnOpenOfProjection(id, ctx) {
	for (const name of idVariants(id)) {
		try {
			const doc = JSON.parse(await readFile(join(projRoot(), name + '.json'), 'utf8'))
			const row = doc?.record?.rows?.turnBoundary
			const value = row !== null && row !== undefined ? row.val : null
			if (value !== null && value !== undefined && typeof value === 'object') {
				const seq = value.openTurnStartSeq
				if (typeof seq === 'number' && Number.isFinite(seq)) return true
			}
			return false
		} catch { /* 换下一个 id 变体 */ }
	}
	// 没有投影但会话在内存里活着：可能是刚开的新会话，不能当冷档处理。
	// 注意这里不是「一定在跑」，而是「无法核实」——交给调用方按最坏情况拒绝。
	try {
		const sessions = ctx !== null && ctx !== undefined && typeof ctx.get === 'function' ? ctx.get('sessions') : undefined
		if (sessions !== null && sessions !== undefined && typeof sessions.get === 'function') {
			const live = sessions.get(id)
			if (live !== null && live !== undefined) return 'unknown'
		}
	} catch { /* 服务不可用按冷档放行 */ }
	return false
}

/** 回收站清单：每条只报 id / 时间 / 标题 / 原分组，够还原也够认人。 */
async function trashList() {
	let entries
	try {
		entries = await readdir(trashRoot(), { withFileTypes: true })
	} catch {
		return []
	}
	const items = []
	for (const entry of entries) {
		if (entry.isDirectory() !== true) continue
		let meta = null
		try {
			meta = JSON.parse(await readFile(join(trashRoot(), entry.name, 'meta.json'), 'utf8'))
		} catch { /* 元信息丢了也要能列出来，只是还原会失败 */ }
		items.push({
			id: entry.name,
			at: meta !== null && typeof meta.at === 'number' ? meta.at : 0,
			title: meta !== null && typeof meta.title === 'string' ? meta.title : '',
			group: meta !== null && typeof meta.group === 'string' ? meta.group : '',
			metaOk: meta !== null && typeof meta.group === 'string' && meta.group !== '',
		})
	}
	items.sort((a, b) => b.at - a.at)
	return items
}

/** 移入回收站。返回 ok:false + 原因，绝不假装成功。 */
async function trashOne(id, ctx) {
	if (isSafeSegment(id) !== true) return { ok: false, error: 'invalid-id' }
	const found = await findLogDir(id)
	if (found === null) return { ok: false, error: 'session-not-found' }
	// R186：正在跑的会话不许搬。这不是「小心一点」的问题——日志目录被 rename 走以后，
	// 运行中的 writer 还握着旧 inode，之后写进去的每一段都不在回收站里，还原回来也是残档。
	// 判据来自 DSH 自己的 turnBoundary 投影，比客户端猜 phase 更硬。
	// R191：没有投影、但 sessions 服务里还在内存里的会话 = 无法核实，按最坏情况拒绝；
	// 真正的冷档（既无投影、服务里也没有）才放行，否则历史会话全都搬不动。
	const turnOpen = await turnOpenOfProjection(id, ctx)
	if (turnOpen === true) return { ok: false, error: 'session-active' }
	if (turnOpen === 'unknown') return { ok: false, error: 'session-unverified' }
	// 目录名以磁盘上真实那个为准，不用请求里的 id —— 两者可能差 session- 前缀
	const dest = join(trashRoot(), found.name)
	try {
		await stat(dest)
		return { ok: false, error: 'already-trashed' }
	} catch { /* 不存在才继续 */ }
	const title = await titleOfProjection(id)
	const projMoved = []
	let sessionMoved = false
	try {
		await mkdir(dest, { recursive: true })
		// 元信息必须**先**落盘：还原全靠它知道「回哪个组、用哪个目录名」。
		// 以前先搬文件最后写 meta，写失败就留下「搬走了但没有档案」的黑洞（工程评审实测）。
		await writeFile(
			join(dest, 'meta.json'),
			JSON.stringify({ id: found.name, group: found.group, name: found.name, proj: projMoved, title, at: Date.now() }),
			'utf8',
		)
		// 先搬日志目录（rename 同盘即原子；搬失败会 reject）
		await rename(found.dir, join(dest, 'session'))
		sessionMoved = true
		// 再搬投影缓存。搬不动不算失败 —— 日志已经走了，这条会话不会再出现在列表里。
		for (const name of idVariants(id)) {
			try {
				await rename(join(projRoot(), name + '.json'), join(dest, 'proj-' + name + '.json'))
				projMoved.push(name)
			} catch { /* 没有这份投影就算了 */ }
		}
		// 投影清单后写回 meta：还原时知道该搬哪些 proj-*.json
		await writeFile(
			join(dest, 'meta.json'),
			JSON.stringify({ id: found.name, group: found.group, name: found.name, proj: projMoved, title, at: Date.now() }),
			'utf8',
		)
		return { ok: true, title, group: found.group }
	} catch (error) {
		// 任一步失败都要回到「操作前」：投影搬回去、日志搬回去、空目录清掉。
		// ⚠ 回滚本身也可能失败。以前这里 catch 吞掉后无条件 rm(dest)，若宿主已在
		// 原路径重建目录，就会把回收站里唯一一份日志整棵删掉（工程评审 R191 实测）。
		let rollbackFailed = false
		for (const name of [...projMoved].reverse()) {
			try { await rename(join(dest, 'proj-' + name + '.json'), join(projRoot(), name + '.json')) } catch { rollbackFailed = true }
		}
		if (sessionMoved === true) {
			try { await rename(join(dest, 'session'), found.dir) } catch { rollbackFailed = true }
		}
		if (rollbackFailed === true) {
			return {
				ok: false,
				error: 'trash-rollback-failed',
				trashId: found.name,
				message: String(error && error.message ? error.message : error),
			}
		}
		try { await rm(dest, { recursive: true, force: true }) } catch { /* 尽力而为 */ }
		return { ok: false, error: 'trash-failed', message: String(error && error.message ? error.message : error) }
	}
}

/** 从回收站还原：搬回原位，然后清掉回收站里那一层目录（只剩 meta.json）。 */
async function restoreOne(id) {
	if (isSafeSegment(id) !== true) return { ok: false, error: 'invalid-id' }
	const src = join(trashRoot(), id)
	let meta
	try {
		meta = JSON.parse(await readFile(join(src, 'meta.json'), 'utf8'))
	} catch {
		return { ok: false, error: 'meta-missing' }
	}
	if (meta === null || typeof meta !== 'object'
		|| isSafeSegment(meta.group) !== true
		|| isSafeSegment(meta.name) !== true) {
		return { ok: false, error: 'meta-incomplete' }
	}
	const groupDir = join(home(), 'sessions', meta.group)
	const target = join(groupDir, meta.name)
	const srcSession = join(src, 'session')
	const exists = async (p) => {
		try { await stat(p); return true } catch { return false }
	}
	const targetExists = await exists(target)
	const srcExists = await exists(srcSession)
	// 目标已存在有两种含义：真冲突（回收站里也还有 session）绝不允许覆盖；
	// 或者上一次 restore-partial 已经把 session 搬回去了（src 已空），这时必须允许继续补投影。
	// R193：旧版遇到后一种会永远报 target-exists，用户第二次点还原再也补不完。
	if (targetExists === true && srcExists === true) return { ok: false, error: 'target-exists' }
	if (targetExists === false && srcExists === false) return { ok: false, error: 'session-missing' }
	if (srcExists === true) {
		await mkdir(groupDir, { recursive: true })
		try {
			await rename(srcSession, target)
		} catch (error) {
			return { ok: false, error: 'restore-failed', message: String(error && error.message ? error.message : error) }
		}
	}
	const proj = Array.isArray(meta.proj) ? meta.proj.filter((name) => isSafeSegment(name) === true) : []
	let projFailed = false
	for (const name of proj) {
		const from = join(src, 'proj-' + name + '.json')
		const to = join(projRoot(), name + '.json')
		const fromExists = await exists(from)
		if (fromExists === false) continue // 上次已经搬走，或本来就没有投影
		if (await exists(to)) { projFailed = true; continue } // 绝不覆盖现役投影
		try {
			await rename(from, to)
		} catch (error) {
			// ENOENT = 投影本来就没有，宿主会重建；其它错误说明搬不动，meta 先留着
			if (error === null || error === undefined || error.code !== 'ENOENT') projFailed = true
		}
	}
	if (projFailed !== true) {
		// 目录搬空了才清掉：剩 meta.json 说明还有一半没搬回去，留着才能再试
		await rm(src, { recursive: true, force: true })
	}
	// 部分失败绝不能说 ok:true：客户端会把条目从回收站删掉，用户再也点不到重试。
	// 日志已经回原位，但投影还留在回收站，保留条目并让调用方显示可重试的错误。
	if (projFailed === true) {
		return { ok: false, error: 'restore-partial', partial: true, title: typeof meta.title === 'string' ? meta.title : '' }
	}
	return { ok: true, title: typeof meta.title === 'string' ? meta.title : '', partial: false }
}

/** Origin 同源校验：有 Origin 就必须同源，没有说明不是浏览器发起的（放行）。 */
function sameOriginOk(req) {
	const originHdr = typeof req.headers.origin === 'string' ? req.headers.origin : ''
	if (originHdr === '') return true
	const hostHdr = typeof req.headers.host === 'string' ? req.headers.host : ''
	try {
		return new URL(originHdr).host === hostHdr
	} catch {
		return false
	}
}
// 看板 8 秒轮询一次。TTL 必须**略大于**轮询间隔，否则每次请求都恰好过期、
// 每次都要全量重算（实测首次 980ms、命中只要 148ms）。设 9 秒让相邻两次请求能命中，
// 数据新鲜度不变（显示上最多还是 8 秒旧），但重算次数减半。
// 缓存 TTL 必须**略大于最长轮询间隔**（客户端空闲档是 20s）。
// 原来写 9000 是按忙时 8s 定的，结果空闲档相邻两次请求永远超过 TTL，
// 缓存一次也命不中 —— 每次都要全量扫文件、解日志。
// 真机实测：命中 11~30ms，未命中 763~1240ms，约 1.2s/20s。
// 显示新鲜度本来就等于轮询间隔，调大 TTL 不损失任何东西。
const CACHE_TTL_MS = 21000

// 内存水位闸（第 151 轮）。
// 真机现场：宿主进程 heapUsed 长期 2.2GB 上下，V8 默认上限约 2.42GB，顶破就是 exit 134。
// 「扫日志」是整份读文件那条路径里**唯一可以被推迟**的开销（投影、git 都是小文件，几十毫秒）。
// 所以只在这件事上加闸：水位到线，这一轮就不扫日志，沿用上一轮的结果。
// 取 1600MB 是留足余量：一轮扫描本身峰值再占 100~200MB，也不会撞到 2.42GB。
const LOG_SCAN_HEAP_GUARD_MB = 1600

/** 一次要的投影 key；顺序无所谓，少一个就少一个字段，不报错。 */const KEYS = [
	'tokenUsage',
	'contextPressure',
	'conversationContinuation',
	'plan',
	'goal',
	'todos',
	'modelSelection',
	'sessionListMetadata',
	// 这两个是判断「真在跑 / 卡住了」的依据：turn 是否还开着、当前 step 有没有吐字
	'turnBoundary',
	'sessionStats',
	// 认 worktree / 分支要用
	'workingDirectory',
	// 会话标题（第 139 轮补）。标题**不在** sessionListMetadata 里 ——
	// 那里面只有 blank / lastPromptAt，是个独立的 title 投影（ver=1，值就是
	// 标题串，空会话是 null）。漏了这个 key，整块板 393 个会话标题全是空，
	// 客户端 titleOf() 只能一路回落成「新会话」，看起来像「标题功能没做」。
	'title',
]

function home() {
	const fromEnv = process.env.DSH_HOME
	if (typeof fromEnv === 'string' && fromEnv !== '') return fromEnv
	return join(homedir(), '.dsh')
}

function bucketNum(value) {
	return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0
}

/** 从 usage 或 usage.totals 折出四桶；形状不认识返回 null。 */
function bucketsOf(usage) {
	if (usage === null || typeof usage !== 'object') return null
	const t = usage.totals !== undefined && usage.totals !== null ? usage.totals : usage
	return {
		uncachedInputTokens: bucketNum(t.uncachedInputTokens) || bucketNum(t.inputTokens),
		outputTokens: bucketNum(t.outputTokens),
		cacheReadTokens: bucketNum(t.cacheReadTokens),
		cacheWriteTokens: bucketNum(t.cacheWriteTokens),
	}
}

/** 与输入框下方「会话总用量」一致的口径。 */
function totalOf(usage) {
	if (usage === null || typeof usage !== 'object') return 0
	const t = usage.totals !== undefined && usage.totals !== null ? usage.totals : usage
	const buckets = bucketsOf(usage)
	const sum = buckets === null ? 0
		: buckets.uncachedInputTokens + buckets.outputTokens + buckets.cacheReadTokens + buckets.cacheWriteTokens
	if (sum > 0) return sum
	return bucketNum(t.totalTokens)
}

/** 把投影值折成看板要用的那一坨；空对象表示这条会话没什么可说的。 */
function entryOf(values) {
	const entry = {}
	if (values === null || typeof values !== 'object') return entry

	const usage = values.tokenUsage
	const total = totalOf(usage)
	if (total > 0) {
		entry.total = total
		entry.buckets = bucketsOf(usage)
		const last = usage !== null && typeof usage === 'object' ? usage.last : null
		if (last !== null && typeof last === 'object') {
			const lastBuckets = bucketsOf(last.buckets)
			if (lastBuckets !== null) entry.last = { turn: last.turn, step: last.step, buckets: lastBuckets }
		}
	}

	const pressure = values.contextPressure
	if (pressure !== null && typeof pressure === 'object') {
		const window = bucketNum(pressure.contextWindow)
		if (window > 0) {
			entry.ctx = {
				window,
				pressure: bucketNum(pressure.pressureTokens),
				surface: bucketNum(pressure.surfaceTokens),
			}
		}
	}

	const continuation = values.conversationContinuation
	if (continuation !== null && typeof continuation === 'object' && continuation.failedAttempt === true) {
		entry.failed = true
		// 注意：ending 是 session seq 数字（哪一步结束的），不是原因字符串。
		// 之前按 string 判断所以永远取不到——别再用它当「失败原因」。
		if (typeof continuation.ending === 'number' && Number.isFinite(continuation.ending)) {
			entry.endedAtSeq = continuation.ending
		}
	}

	// ── 活动状态：turn 还开着吗、当前 step 有没有吐字 ──────────────────
	// 这是「真在跑 / 卡住了」的依据。idle ≠ done：turn 关掉不代表任务成功。
	const boundary = values.turnBoundary
	if (boundary !== null && typeof boundary === 'object') {
		const openTurn = boundary.openTurnStartSeq
		if (typeof openTurn === 'number' && Number.isFinite(openTurn)) {
			entry.turnOpen = true
		}
		const stepBoundary = boundary.lastStepBoundary
		if (stepBoundary !== null && typeof stepBoundary === 'object' && typeof stepBoundary.kind === 'string') {
			entry.lastStepKind = stepBoundary.kind
		}
	}

	const stats = values.sessionStats
	if (stats !== null && typeof stats === 'object') {
		const open = stats.openStep
		if (open !== null && typeof open === 'object') {
			entry.step = {
				turn: typeof open.turn === 'number' ? open.turn : 0,
				step: typeof open.step === 'number' ? open.step : 0,
				// 有 startTime 但 firstTokenTime 为空 = 已发请求还没吐字（在思考 / 卡住）
				startedAt: typeof open.startTime === 'number' ? open.startTime : 0,
				firstTokenAt: typeof open.firstTokenTime === 'number' ? open.firstTokenTime : 0,
			}
		}
		// pendingCalls：正在跑的工具（key=callId, value=开始时间戳）。
		// 有它就是「工具执行中」，不是卡住——这两个必须分开，否则长任务会被误判成卡死。
		const pending = stats.pendingCalls
		if (pending !== null && typeof pending === 'object') {
			let count = 0
			let earliest = 0
			for (const id of Object.keys(pending)) {
				const at = pending[id]
				// 只认有效时间戳：脏值跳过，免得造出 since=0 让下游误判成「在跑工具」
				if (typeof at !== 'number' || !Number.isFinite(at) || at <= 0) continue
				count += 1
				if (earliest === 0 || at < earliest) earliest = at
			}
			if (count > 0) entry.tools = { count, since: earliest }
		}
	}

	const plan = values.plan
	if (plan !== null && typeof plan === 'object' && plan.active === true) entry.plan = true

	const goal = values.goal
	if (goal !== null && typeof goal === 'object' && goal.current !== null && typeof goal.current === 'object') {
		const inner = goal.current.goal
		if (inner !== null && typeof inner === 'object') {
			entry.goal = {
				objective: typeof inner.objective === 'string' ? inner.objective : '',
				phase: typeof inner.phase === 'string' ? inner.phase : '',
			}
		}
	}

	const todos = values.todos
	if (Array.isArray(todos) && todos.length > 0) {
		let done = 0
		let current = ''
		for (const item of todos) {
			if (item === null || typeof item !== 'object') continue
			if (item.status === 'completed') done += 1
			// 第一条未完成的待办就是「它现在在干什么」——比只给 3/5 有用得多
			else if (current === '' && typeof item.content === 'string') current = item.content.slice(0, 80)
		}
		entry.todos = { done, total: todos.length }
		if (current !== '') entry.todos.current = current
	}

	const model = values.modelSelection
	if (model !== null && typeof model === 'object') {
		const lastUsed = model.lastUsed
		if (lastUsed !== null && typeof lastUsed === 'object' && typeof lastUsed.model === 'string') {
			entry.model = {
				provider: typeof lastUsed.provider === 'string' ? lastUsed.provider : '',
				model: lastUsed.model,
			}
		}
	}

	const meta = values.sessionListMetadata
	if (meta !== null && typeof meta === 'object' && meta.blank === true) entry.blank = true

	// 标题（第 139 轮补）：独立的 title 投影，值是标题串本身，空会话为 null。
	// 它和 sessionListMetadata 是两回事 —— 后者只有 blank / lastPromptAt。
	// 客户端 titleOf() 靠 entry.title 显示；不给就一路回落成「新会话」。
	const rawTitle = values.title
	if (typeof rawTitle === 'string') {
		const trimmed = rawTitle.trim()
		if (trimmed !== '') entry.title = trimmed
	}

	// 工作目录：后面要拿它认 worktree / 分支，也是「本工作区」筛选的依据
	const wd = values.workingDirectory
	if (typeof wd === 'string' && wd !== '') entry.cwd = wd

	return entry
}

/**
 * 从会话日志（session.v4.jsonl.zstd）里抽「验证车道」信号。
 *
 * 为什么需要：投影里没有「这轮是正常完成还是报错中断」，只有日志里有。
 * 参考同类产品的教训——idle ≠ done，跑完不等于跑成；没有验证就明说。
 *
 * 成本控制：日志是 zstd 多帧拼接，单个文件解压要几十毫秒。
 * 所以只处理**最近改过**的日志（默认 2 小时内），并且按 mtime+size 做记忆，
 * 没变过的文件直接跳过。
 */
const LOG_MAGIC = Buffer.from([0x28, 0xB5, 0x2F, 0xFD])
const LOG_FRESH_MS = 2 * 60 * 60 * 1000
// 第178轮（性能评审）：scanLogs 每跑一次要 readdir 全部 group + stat 每个会话的
// session 日志（本机 780 个文件 / 862MB，只有 12 个是两小时内动过的）。CACHE_TTL
// 是 21 秒，扫描本身不必跟得一样勤：30 秒一次足够，周期标签最多晚半分钟。
const LOG_SCAN_MIN_MS = 30000
// 单次全文扫描的硬预算：84MB 日志实测 10.4 秒、RSS +194MB；超过预算就退回尾窗结论。
const STREAM_BUDGET_MS = 1500
// 冷启动一次最多读这么多份投影，剩下的下一轮继续，避免 66MB/805 文件卡 3.4 秒。
const SCAN_FILES_READ_BUDGET = 80
// 分支会切换，git 缓存不能永久有效
const GIT_TTL_MS = 60000
// 日志只解尾部若干帧：长会话全解要 1.8 秒，而我们只要最近这轮的结果。
// 20 帧实测足够覆盖「最后一轮 + 一些工具调用」，拿不到再逐档放大（见 verifyFromLog）。
const LOG_TAIL_FRAMES = 20
// 尾部窗口分级（第 150 轮）。原来「尾 20 帧解不出 turn/end 就全解整份」——
// 真机实测这一条是**每轮轮询最大的开销**：
//   63.0MB 日志全解 4769ms（解出 192.6MB 文本）
//   56.2MB 日志全解 3825ms（170.1MB）
//   41.7MB 日志全解 2729ms（125.1MB）
//   14 个活跃日志的全解兜底合计 11424ms，而轮询间隔只有 21 秒
// 但这些结论其实都在尾部：63MB 只需尾 400 帧（0.55MB 压缩）、56MB 需 800 帧、
// 41.7MB 需 1600 帧。所以改成逐档放大，比全解省 19 倍，**结论一字不改**。
// 最后一档仍解不出时保留全解兜底（宁可慢这一次，也不把「不知道」当结论）。
const LOG_TAIL_TIERS = [LOG_TAIL_FRAMES, 400, 800, 1600, 3200]

/** 切出所有 zstd 帧的起始偏移（多帧拼接，必须按 magic 切开）。 */
function frameStarts(buf) {
  const starts = []
  let off = 0
  while (off < buf.length) {
    const idx = buf.indexOf(LOG_MAGIC, off)
    if (idx < 0) break
    starts.push(idx)
    off = idx + 4
  }
  return starts
}

/** 解 starts[from..to) 这一段帧，拼成文本。 */
function decodeFrames(buf, starts, from, to) {
  const lo = Math.max(0, from)
  const hi = Math.min(starts.length, to)
  let text = ''
  for (let i = lo; i < hi; i += 1) {
    const begin = starts[i]
    const end = i + 1 < starts.length ? starts[i + 1] : buf.length
    try {
      text += zstdDecompressSync(buf.subarray(begin, end)).toString('utf8')
    } catch {}
  }
  return text
}

function decodeLog(buf, tailFrames) {
  // 日志是多帧 zstd 拼接，整体解压只能拿到第一帧，必须按 magic 切帧。
  // 但**不能全解**：长会话的日志能到几十 MB 文本，全解一次要 1.8 秒。
  // 我们只关心「最近这一轮怎么结束的」，所以从**尾部**往前取若干帧就够。
  // tailFrames <= 0 表示全解（兜底用）。
  const starts = frameStarts(buf)
  if (starts.length === 0) return ''
  if (tailFrames <= 0) return decodeFrames(buf, starts, 0, starts.length)
  return decodeFrames(buf, starts, starts.length - tailFrames, starts.length)
}

/**
 * 从一份日志里抽验证信号：尾部窗口逐档放大，不全解。
 * @returns {{verify:{lastEnd?:string, toolErrors:number, toolTotal:number, lastToolError?:string}, frames:number, scope:'tail'|'whole', text:string}}
 */
function verifyFromLog(buf) {
  const starts = frameStarts(buf)
  if (starts.length === 0) {
    return { verify: verifyOf(''), frames: 0, scope: 'whole', text: '', events: [], period: null }
  }
  let text = ''
  let verify = verifyOf('')
  let frames = 0
  for (const tier of LOG_TAIL_TIERS) {
    frames = Math.min(tier, starts.length)
    text = decodeFrames(buf, starts, starts.length - frames, starts.length)
    verify = verifyOf(text)
    if (verify.lastEnd !== '') break
    // 这一档已经是全文了，再放大没有意义
    if (frames >= starts.length) break
  }
  // 档位用尽仍没有 turn/end：保留原有的全解兜底，不把「不知道」当结论
  if (verify.lastEnd === '' && frames < starts.length) {
    text = decodeFrames(buf, starts, 0, starts.length)
    verify = verifyOf(text)
    frames = starts.length
  }
  // toolErrors / toolTotal 是**解出来的这一段**里的计数，不是整个会话历史。
  // 旧法一旦走全解兜底，这两个数会变成「全会话累计」（实测某个 63MB 会话是
  // 9211 次调用 / 38 个错误）——那是个假信号：五百轮以前报过的错，不该算到
  // 刚刚这一轮头上。新法只在尾部窗口里数，更接近「这轮怎么样」。
  // 「窗口」= 从最后往前解出来的连续帧；scope 告诉调用方这两个数管多宽。
  const scope = frames >= starts.length ? 'whole' : 'tail'
  return { verify, frames, scope, text, events: eventsOf(text, 3), period: periodOf(text) }
}

// ── 第 151 轮：不再把整份日志读进内存 ────────────────────────────────
// 真机事故（2026-12-04 17:00）：宿主 node 堆 OOM（exit 134），
// 崩溃现场 2.4GB 吃满，栈里有 Cr_z_deflateEnd —— 就是这条解压路径。
//
// 现场量出来的数字：2 小时内动过的活跃日志 17 份、合计 209MB，
// scanLogs 每轮对**每份**先 readFile 整份读入再解尾部：
//   64.7MB 全读 + 全解 → 197.5MB 文本，单份就跑 4674ms、堆冲到 410MB；
//   12 份同时全解，文本总量 655MB —— 21 秒一轮的轮询，堆根本来不及回收。
//
// 病根不是「解压慢」，是「读整份」：尾部窗口明明最多只要 3200 帧（约 2MB），
// 却每次都把几十 MB 的压缩体整个搬进堆里等着 GC。
// 修法：只从文件尾部回读够用的字节；真要全解兜底时改流式逐帧扫，
// 堆上永远只留一帧 —— 结论一个字不改，峰值内存从「文件大小」降到「一帧大小」。
const TAIL_PROBE = 64 * 1024
const TAIL_READ_CHUNK = 256 * 1024
const STREAM_CHUNK = 1024 * 1024

/** 数一段 buf 里有多少个帧起点。 */
function countStarts(buf) {
  let n = 0
  let off = 0
  for (;;) {
    const idx = buf.indexOf(LOG_MAGIC, off)
    if (idx < 0) return n
    n += 1
    off = idx + LOG_MAGIC.length
  }
}

/** 把 buf 里所有帧起点收集出来（相对偏移）。 */
function startsIn(buf) {
  const starts = []
  let off = 0
  for (;;) {
    const idx = buf.indexOf(LOG_MAGIC, off)
    if (idx < 0) return starts
    starts.push(idx)
    off = idx + LOG_MAGIC.length
  }
}

/**
 * 从文件尾部回读，凑够 wantFrames 个帧起点就停。
 *
 * 分配策略（这一版的重点）：旧写法从 256KB 起每次 ×4 重新 alloc 一块更大的，
 * 凑够 16MB 时累计已经分配了 21MB —— 而 Buffer 是 external 内存，V8 不会立刻回收，
 * RSS 一路往上顶。现在先探 64KB 数出「平均多少字节一个帧」，
 * 一次估准窗口大小、只分配一次；估小了才翻倍重来（翻倍是几何级数，最多几次）。
 *
 * 「尾巴先舍弃」：探针里一个 magic 都没有，可能是最后一帧还没写完（宿主正在写），
 * 也可能最后一帧本身就比窗口大。这时**不能**从 64KB 一路 ×2 翻上去 —— 最坏要
 * 分配近两倍文件大小的垃圾 Buffer。改为先按 1/8 文件大小给一次，还找不到就整份读，
 * 只多花一次 IO，不多造一堆没人用的堆。
 *
 * @param {import('node:fs/promises').FileHandle} fh
 * @param {number} size 文件字节数
 * @param {number} wantFrames 想要多少个帧起点
 * @returns {Promise<{buf: Buffer, starts: number[], atStart: boolean}>}
 *   starts 是**相对 buf** 的偏移；atStart 表示 buf 已经含文件开头（即整份）。
 */
async function readTail(fh, size, wantFrames) {
  if (size <= 0) return { buf: Buffer.alloc(0), starts: [], atStart: true }
  const want = wantFrames + 1

  // 探针：尾部 64KB，量出帧密度
  const probeLen = Math.min(size, TAIL_PROBE)
  const probe = Buffer.allocUnsafe(probeLen)
  const pr = await fh.read(probe, 0, probeLen, size - probeLen)
  const probeView = probe.subarray(0, pr.bytesRead)
  const probeStarts = countStarts(probeView)

  if (probeStarts >= want) {
    // 探针里就够数了，直接用探针这段
    return { buf: probeView, starts: startsIn(probeView), atStart: probeLen >= size }
  }

  let window
  if (probeStarts > 0) {
    // 帧密度 × 安全系数 1.15，估一次到位
    const perFrame = probeView.length / probeStarts
    window = Math.ceil(want * perFrame * 1.15) + TAIL_READ_CHUNK
  } else {
    // 尾部连一个完整帧的起点都没有（最后一帧没写完）：按文件大小一次给到位，
    // 不在 64KB / 128KB / 256KB…… 这条路上白分配一串没人用的 Buffer。
    window = Math.max(TAIL_READ_CHUNK, Math.ceil(size / 8))
  }
  window = Math.min(size, Math.max(window, probeLen))

  for (;;) {
    if (window >= size) {
      const whole = Buffer.allocUnsafe(size)
      const r = await fh.read(whole, 0, size, 0)
      const view = whole.subarray(0, r.bytesRead)
      return { buf: view, starts: startsIn(view), atStart: true }
    }
    const buf = Buffer.allocUnsafe(window)
    const { bytesRead } = await fh.read(buf, 0, window, size - window)
    const view = buf.subarray(0, bytesRead)
    const starts = startsIn(view)
    // 够数了 —— 正常出口
    if (starts.length >= want) return { buf: view, starts, atStart: false }
    // 一个都没找到：不是「估小了」，可能是最后一帧本身就比窗口还大。
    // 别从 64KB 一路 ×2 翻上去（累计分配接近 2 倍文件大小），直接一次读整份。
    if (starts.length === 0) {
      const whole = Buffer.allocUnsafe(size)
      const r = await fh.read(whole, 0, size, 0)
      const v = whole.subarray(0, r.bytesRead)
      return { buf: v, starts: startsIn(v), atStart: true }
    }
    // 有帧但不够：翻倍重来（几何级数，最多几次就到底）
    window = Math.min(size, window * 2)
  }
}

/** 读文件头部一小段（周期识别用）：会话最早的几句用户话都在这里。 */
async function readHead(fh, size) {
  const n = Math.min(size, TAIL_PROBE)
  if (n <= 0) return { buf: Buffer.alloc(0), starts: [] }
  const buf = Buffer.allocUnsafe(n)
  const { bytesRead } = await fh.read(buf, 0, n, 0)
  const view = buf.subarray(0, bytesRead)
  return { buf: view, starts: startsIn(view) }
}

/**
 * 流式扫全文件：逐帧解压、逐帧累加，堆上只留一帧。
 * 行的跨界用 carry 接上，结论与「整份拼成一个字符串再 verifyOf」等价。
 */
async function streamWhole(fh, size, tailText, headText) {
  const state = { lastEnd: '', toolErrors: 0, toolTotal: 0, lastToolError: '' }
  let frames = 0
  let aborted = false
  const startedAt = Date.now()
  let carryLine = ''
  // 周期识别只看 user/assistant 两类行，最多留 160 行 × 3000 字符（约 480KB 上限），
  // 不把整份文本拼起来——这条路径存在的理由就是「堆上只留一帧」。
  const periodic = []
  const feed = (text) => {
    if (text === '') return
    const s = carryLine + text
    const nl = s.lastIndexOf('\n')
    if (nl < 0) { carryLine = s; return }
    const body = s.slice(0, nl)
    verifyInto(state, body)
    if (periodic.length < 160) {
      for (const line of body.split('\n')) {
        if (line.indexOf('"user/message"') >= 0 || line.indexOf('"assistant/message"') >= 0) {
          periodic.push(line.slice(0, 3000))
          if (periodic.length >= 160) break
        }
      }
    }
    carryLine = s.slice(nl + 1)
  }

  let pos = 0
  let overlap = Buffer.alloc(0)   // 上一块末尾 3 字节，防 magic 跨块被劈开
  let frameStart = null
  let parts = []
  let partsLen = 0
  const flushFrame = () => {
    if (frameStart === null) return
    const frameBuf = partsLen === 1 ? parts[0] : Buffer.concat(parts, partsLen)
    parts = []
    partsLen = 0
    frames += 1
    try { feed(zstdDecompressSync(frameBuf).toString('utf8')) } catch {}
  }

  while (pos < size) {
    const len = Math.min(STREAM_CHUNK, size - pos)
    const chunk = Buffer.allocUnsafe(len)
    const { bytesRead } = await fh.read(chunk, 0, len, pos)
    if (bytesRead <= 0) break
    const body = chunk.subarray(0, bytesRead)
    // 把 overlap 拼到前面一起找 magic；base 是 window[0] 的绝对偏移
    const window = overlap.length > 0 ? Buffer.concat([overlap, body]) : body
    const base = pos - overlap.length
    // magic 在这块里的绝对位置（升序）
    const marks = []
    let scan = 0
    for (;;) {
      const idx = window.indexOf(LOG_MAGIC, scan)
      if (idx < 0) break
      marks.push(base + idx)
      scan = idx + LOG_MAGIC.length
    }
    let cursor = pos  // 已归入当前帧的绝对末尾
    for (const mark of marks) {
      if (mark < pos) continue          // 落在 overlap 里的旧位置，已经算过
      if (frameStart === null) { frameStart = mark; cursor = mark; continue }
      // 上一帧在 mark 处结束
      const takeFrom = cursor - pos
      const takeTo = mark - pos
      if (takeTo > takeFrom) {
        const sl = body.subarray(takeFrom, takeTo)
        parts.push(sl)
        partsLen += sl.length
      }
      flushFrame()
      frameStart = mark
      cursor = mark
    }
    if (frameStart !== null && cursor < pos + bytesRead) {
      const sl = body.subarray(cursor - pos)
      parts.push(sl)
      partsLen += sl.length
    }
    overlap = body.length >= LOG_MAGIC.length - 1
      ? Buffer.from(body.subarray(body.length - (LOG_MAGIC.length - 1)))
      : Buffer.from(body)
    pos += bytesRead
    if (Date.now() - startedAt > STREAM_BUDGET_MS) { aborted = true; break }
  }
  if (aborted) {
    // 超预算：不返回半份 verify（会给出假的 lastEnd），退回尾窗的结论并明说 scope=tail。
    return { verify: verifyOf(tailText), frames, scope: 'tail', text: tailText, events: eventsOf(tailText, 3), period: periodOf(headText || '') }
  }
  flushFrame()                        // 最后一帧
  if (carryLine !== '') {
    verifyInto(state, carryLine)
    if (periodic.length < 160 && (carryLine.indexOf('"user/message"') >= 0 || carryLine.indexOf('"assistant/message"') >= 0)) periodic.push(carryLine.slice(0, 3000))
  }
  // events 取尾部窗口那份（最近的事件），不回读全文
  return { verify: state, frames, scope: 'whole', text: tailText, events: eventsOf(tailText, 3), period: periodOf((headText || '') + '\n' + periodic.join('\n')) }
}

/**
 * 从文件句柄抽验证信号：先只读尾部；尾窗给不出结论才流式扫全文。
 * 与 verifyFromLog(buf) 结论一致，但峰值内存不再随文件大小增长。
 */
async function verifyFromLogFile(fh, size) {
  const wanted = LOG_TAIL_TIERS[LOG_TAIL_TIERS.length - 1]
  const tail = await readTail(fh, size, wanted)
  const head = await readHead(fh, size)
  const headText = head.starts.length > 0
    ? decodeFrames(head.buf, head.starts, 0, Math.min(head.starts.length, 40))
    : ''
  const starts = tail.starts
  if (starts.length === 0) {
    return { verify: verifyOf(''), frames: 0, scope: tail.atStart ? 'whole' : 'tail', text: '', events: [], period: periodOf(headText) }
  }
  let text = ''
  let verify = verifyOf('')
  let frames = 0
  for (const tier of LOG_TAIL_TIERS) {
    frames = Math.min(tier, starts.length)
    text = decodeFrames(tail.buf, starts, starts.length - frames, starts.length)
    verify = verifyOf(text)
    if (verify.lastEnd !== '') break
    if (tail.atStart && frames >= starts.length) break
  }
  // 尾窗档位用尽仍没有结论：不许把「不知道」当结论 —— 走去全量，但不是整份读入
  if (verify.lastEnd === '' && !tail.atStart) {
    return streamWhole(fh, size, text, headText)
  }
  if (verify.lastEnd === '' && tail.atStart && frames < starts.length) {
    // 整份都在手里的那种小文件：直接全解（与旧行为逐字节一致）
    text = decodeFrames(tail.buf, starts, 0, starts.length)
    verify = verifyOf(text)
    frames = starts.length
  }
  const scope = tail.atStart && frames >= starts.length ? 'whole' : 'tail'
  return { verify, frames, scope, text, events: eventsOf(text, 3), period: periodOf(headText + '\n' + text) }
}

/**
 * 从一份日志文本里提取验证信号。
 * @returns {{lastEnd?:string, toolErrors:number, toolTotal:number, lastToolError?:string}}
 */
export function verifyOf(text) {
  return verifyInto({ lastEnd: '', toolErrors: 0, toolTotal: 0, lastToolError: '' }, text)
}

/**
 * 把一段日志文本的信号累加进 state（原地改），返回 state。
 *
 * 为什么要拆这一层：全文兜底时不能先把整份日志拼成一个字符串再调 verifyOf，
 * 那正是把 192MB 文本压在堆里的做法。逐帧解、逐帧累加，堆上永远只有一帧。
 *
 * @param {{lastEnd:string, toolErrors:number, toolTotal:number, lastToolError:string}} state
 * @param {string} text
 */
function verifyInto(state, text) {
  let lastEnd = state.lastEnd
  let toolErrors = state.toolErrors
  let toolTotal = state.toolTotal
  let lastToolError = state.lastToolError
  for (const line of text.split('\n')) {
    if (line === '') continue
    if (line.includes('"turn/end"')) {
      try {
        const o = JSON.parse(line)
        const kind = o?.data?.reason?.kind
        if (typeof kind === 'string') lastEnd = kind
      } catch {}
    } else if (line.includes('"tool/result"')) {
      toolTotal += 1
      try {
        const o = JSON.parse(line)
        const err = o?.data?.error
        if (err !== null && err !== undefined) {
          toolErrors += 1
          const code = typeof err.code === 'string' ? err.code : (typeof err.name === 'string' ? err.name : '')
          if (code !== '') lastToolError = code
        }

      } catch {}
    }
  }
  state.lastEnd = lastEnd
  state.toolErrors = toolErrors
  state.toolTotal = toolTotal
  state.lastToolError = lastToolError
  return state
}

/**
 * 从同一份日志文本里抽「最近几条会改变判断的事件」。
 *
 * 为什么只要三类：这块板是常驻的一行摘要，不是日志浏览器。
 * 用户要的是「刚才发生了什么、要不要我管」，不是完整 trace。
 * 所以只留 tool/call（开始干活）、工具报错（出事了）、turn/end（这轮怎么结束的）。
 * 每条带毫秒时间戳（实测日志行里就有 time：{"type":"tool/result","seq":46701,"time":1795975419395,...}）。
 *
 * @returns {Array<{t:number, kind:string, text:string}>} 按时间正序，最多 max 条
 */
export function eventsOf(text, max) {
	const limit = typeof max === 'number' && max > 0 ? max : 3
	const out = []
	for (const line of text.split('\n')) {
		if (line === '') continue
		if (line.indexOf('"tool/call"') < 0 && line.indexOf('"tool/result"') < 0 && line.indexOf('"turn/end"') < 0) continue
		let o
		try { o = JSON.parse(line) } catch { continue }
		if (o === null || typeof o !== 'object') continue
		const t = typeof o.time === 'number' ? o.time : 0
		if (t === 0) continue
		const type = typeof o.type === 'string' ? o.type : ''
		const d = o.data !== null && typeof o.data === 'object' ? o.data : {}
		if (type === 'tool/call') {
			const name = typeof d.name === 'string' ? d.name : ''
			out.push({ t, kind: 'tool', text: name === '' ? '跑工具' : '跑 ' + name })
		} else if (type === 'tool/result') {
			const err = d.error
			if (err !== null && err !== undefined) {
				const code = typeof err.code === 'string' ? err.code : (typeof err.name === 'string' ? err.name : '出错')
				out.push({ t, kind: 'error', text: '工具报错 ' + code })
			}
		} else if (type === 'turn/end') {
			const kind = d.reason !== null && typeof d.reason === 'object' && typeof d.reason.kind === 'string' ? d.reason.kind : ''
			if (kind !== '') out.push({ t, kind: 'end', text: '这轮 ' + kind })
		}
	}
	return out.slice(-limit)
}

// ── 第 168 轮：周期标签的自动识别 ──────────────────────────────────
// 用户说「每天发一次」「每周五汇总」这类周期性任务时，会话自动带周期标签，
// 不用再手动右键。只读**用户消息**与助手正文，不读 reasoning：
// reasoning 里常有「我在想这是不是每天」这种自我讨论，拿它当证据会误标。
//
// 为什么不用模型再判一遍：宿主这一侧只能读日志，调模型要新开一次推理，
// 每轮轮询都做一遍不现实。关键词 + 权重已经够用，而且**可解释**——
// 返回里带 evidence 原文片段，用户能看出为什么被打上这个标签。
const PERIOD_RULES = [
  // custom 先判：每两周 / 每半月 / 每隔 3 天 / 每 2 小时
  { key: 'custom', re: /(每(?:两|二|半)(?:个)?(?:周|星期|月)|双周|每(?:隔)?\s*\d+\s*(?:天|日|小时|周|个?月)|每隔[一二三]?[天周月])/ },
  { key: 'day', re: /(每天|每日|天天|按日|日更|日报|每日一[次更]|daily|every\s*day)/i },
  { key: 'week', re: /(每周|每星期|每礼拜|周报|按周|weekly|every\s*week)/i },
  { key: 'month', re: /(每月|每个月|月度|月报|按月|monthly|every\s*month)/i },
  { key: 'quarter', re: /(每季|每季度|季报|按季|quarterly)/i },
  { key: 'year', re: /(每年|年度|年报|按年|yearly|annually)/i },
]

/** 从日志文本里取「用户说过什么」和「助手正文说过什么」（各自封顶，防大文本）。 */
function messageTextOf(text) {
  const out = { user: '', assistant: '' }
  for (const line of text.split('\n')) {
    if (line === '') continue
    const isUser = line.indexOf('"user/message"') >= 0
    const isAsst = line.indexOf('"assistant/message"') >= 0
    if (!isUser && !isAsst) continue
    let o
    try { o = JSON.parse(line) } catch { continue }
    const msg = o?.data?.message
    if (msg === null || msg === undefined || typeof msg !== 'object') continue
    const content = msg.content
    let s = ''
    if (typeof content === 'string') s = content
    else if (Array.isArray(content)) {
      for (const part of content) {
        if (part === null || part === undefined || typeof part !== 'object') continue
        if (part.type !== 'text' || typeof part.text !== 'string') continue
        s += part.text + '\n'
      }
    }
    if (s === '') continue
    const key = isUser ? 'user' : 'assistant'
    const room = (isUser ? 6000 : 4000) - out[key].length
    if (room <= 0) continue
    out[key] += (s.length > room ? s.slice(0, room) : s) + '\n'
  }
  return out
}

/** 一条规则在一段文本里命中几次、第一次在哪、命中的原文。 */
function matchInfo(str, re) {
  if (str === '') return { n: 0, idx: -1, hit: '' }
  const flags = re.flags.indexOf('g') < 0 ? re.flags + 'g' : re.flags
  const g = new RegExp(re.source, flags)
  let n = 0
  let idx = -1
  let hit = ''
  let m
  while ((m = g.exec(str)) !== null) {
    if (idx < 0) { idx = m.index; hit = m[0] }
    n += 1
    if (n >= 3) break
    if (m[0] === '') g.lastIndex += 1
  }
  return { n, idx, hit }
}

/**
 * 从会话日志文本判断周期标签。
 * 用户消息命中记 2 分、助手正文记 1 分；≥2 分才采信（用户说一次就够，
 * 助手得说两处，避免它复述用户问题被当成两次证据）。
 * @returns {{key:string,label:string,source:'auto',score:number,evidence:string}|null}
 */
export function periodOf(text) {
  if (typeof text !== 'string' || text === '') return null
  const parts = messageTextOf(text)
  let best = null
  for (const rule of PERIOD_RULES) {
    const u = matchInfo(parts.user, rule.re)
    const a = matchInfo(parts.assistant, rule.re)
    const score = u.n * 2 + a.n
    // 用户必须自己说过周期：助手的话只作加证，不能单独贴标。
    // 否则一段讨论「每周/每月」的代码或方案会被误认成周期性任务——实测本插件
    // 自己的开发会话就被助手正文里的注释打上过「每周」。
    if (u.n === 0) continue
    if (score < 2) continue
    // 同分取「更早被提到」的那档；再同就按规则顺序（custom → day → …）
    const idx = u.idx >= 0 ? u.idx : a.idx
    if (best === null || score > best.score || (score === best.score && idx >= 0 && idx < best.idx)) {
      const src = u.idx >= 0 ? parts.user : parts.assistant
      const at = u.idx >= 0 ? u.idx : a.idx
      const len = u.idx >= 0 ? u.hit.length : a.hit.length
      // 依据取「一整句」而不是固定 14+18 字：固定窗口会在句尾切出半截词
      // （实测出现过「…汇总本周进展 再」这种尾巴，正是下一句的开头）。
      let s0 = at
      while (s0 > 0 && !/[。！？!?\n；;]/.test(src.charAt(s0 - 1))) s0 -= 1
      let s1 = at + len
      while (s1 < src.length && !/[。！？!?\n；;]/.test(src.charAt(s1))) s1 += 1
      // 整句太长时只围绕命中处取 48 字，别把整段贴进 tooltip
      if (s1 - s0 > 48) {
        s0 = Math.max(s0, at - 12)
        s1 = Math.min(s1, at + len + 24)
      }
      const evidence = at >= 0
        ? src.slice(s0, s1).replace(/\s+/g, ' ').trim()
        : ''
      best = { key: rule.key, label: (u.hit || a.hit).slice(0, 12), source: 'auto', score, evidence }
    }
  }
  return best
}

/**
 * 认一下这个工作目录是不是 git worktree，以及当前分支。
 *
 * 为什么只做 worktree、不去解析完整 git 状态：
 * 同类产品强调「同 repo 多会话要能分开」，而 worktree 正是这种情况的来源。
 * 代价要压住——只读两个小文件（.git 指针 + HEAD），不跑 git 命令。
 *
 * @returns {{worktree?:string, branch?:string}|null}
 */
export function gitInfoOf(cwd, fsSync) {
  if (typeof cwd !== 'string' || cwd === '') return null
  const fsx = fsSync ?? { statSync, readFileSync }
  const joinPath = (...parts) => parts.join('/').replace(/\/+/g, '/')
  const dotGit = joinPath(cwd, '.git')
  let kind
  try {
    const st = fsx.statSync(dotGit)
    kind = st.isDirectory() ? 'repo' : 'file'
  } catch {
    return null
  }
  // 普通仓库：读 .git/HEAD
  if (kind === 'repo') {
    try {
      const head = fsx.readFileSync(joinPath(dotGit, 'HEAD'), 'utf8').trim()
      const m = /^ref:\s*refs\/heads\/(.+)$/.exec(head)
      if (m !== null) return { branch: m[1] }
      // 分离头：短 sha 就够认了
      if (/^[0-9a-f]{40}$/.test(head)) return { branch: head.slice(0, 7) }
    } catch {}
    return null
  }
  // worktree：.git 是文件，内容形如 "gitdir: /path/to/main/.git/worktrees/<name>"
  try {
    const text = fsx.readFileSync(dotGit, 'utf8')
    const m = /gitdir:\s*(.+)/.exec(text)
    if (m === null) return null
    const gitdir = m[1].trim().replace(/\\/g, '/')
    const nameMatch = /worktrees\/([^/]+)$/.exec(gitdir)
    const out = {}
    if (nameMatch !== null) out.worktree = nameMatch[1]
    try {
      const head = fsx.readFileSync(joinPath(gitdir, 'HEAD'), 'utf8').trim()
      const hm = /^ref:\s*refs\/heads\/(.+)$/.exec(head)
      if (hm !== null) out.branch = hm[1]
      else if (/^[0-9a-f]{40}$/.test(head)) out.branch = head.slice(0, 7)
    } catch {}
    return Object.keys(out).length > 0 ? out : null
  } catch {
    return null
  }
}

/** 扫描最近改过的会话日志，返回 { [sessionId]: 验证信号 }。 */async function scanLogs(homeDir, logMemo, only) {
  const root = join(homeDir, 'sessions')
  const result = {}
  const now = Date.now()
  let groups
  try {
    groups = await readdir(root, { withFileTypes: true })
  } catch {
    return result
  }
  const seen = new Set()
  // 第183轮（工程评审：scanLogs idVariants）：调用方传的是会话表 id（可能不带
  // session- 前缀），磁盘目录名可能带；以前直接 only[s.name] 比对，后缀不同的真会话
  // 会被当成历史目录跳过，状态/事件永远不更新。这里把 id 和目录名都归一成一张映射。
  const onlySet = only === undefined || only === null ? null : new Set()
  const dirToId = new Map()
  if (onlySet !== null) {
    for (const key of Object.keys(only)) {
      if (isSafeSegment(key) !== true) continue
      for (const name of idVariants(key)) {
        onlySet.add(name)
        if (dirToId.has(name) !== true) dirToId.set(name, key)
      }
    }
  }
  for (const group of groups) {
    if (!group.isDirectory()) continue
    const groupPath = join(root, group.name)
    let sessions
    try {
      sessions = await readdir(groupPath, { withFileTypes: true })
    } catch {
      continue
    }
    for (const s of sessions) {
      if (!s.isDirectory()) continue
      // 只给当前会话表里的 id 做 stat：历史 800 个目录里绝大多数早已定局。
      if (onlySet !== null && onlySet.has(s.name) !== true) continue
      const file = join(groupPath, s.name, 'session.v4.jsonl.zstd')
      let info
      try {
        info = await stat(file)
      } catch {
        continue
      }
      // 只处理最近动过的：老会话的结果早就定了，没必要每轮重解压
      if (now - info.mtimeMs > LOG_FRESH_MS) continue
      seen.add(file)
      const publicId = dirToId.has(s.name) ? dirToId.get(s.name) : s.name
      const known = logMemo.get(file)
      if (known !== undefined && known.mtimeMs === info.mtimeMs && known.size === info.size) {
        result[publicId] = { verify: known.verify, events: known.events, period: known.period !== undefined ? known.period : null }
        continue
      }
      let verify
      let events = []
      let period = null
      let fh = null
      try {
        // 第 151 轮：不再 readFile 整份（详见 verifyFromLogFile 上面的注释）。
        // 打开句柄只读尾部；尾窗给不出结论时才流式扫全文，堆上永远只留一帧。
        fh = await open(file, 'r')
        const got = await verifyFromLogFile(fh, info.size)
        verify = got.verify
        events = got.events !== undefined ? got.events : []
        period = got.period !== undefined ? got.period : null
      } catch {
        continue
      } finally {
        if (fh !== null) { try { await fh.close() } catch {} }
      }
      logMemo.set(file, { mtimeMs: info.mtimeMs, size: info.size, verify, events, period })
      result[publicId] = { verify, events, period }
    }
  }
  for (const key of [...logMemo.keys()]) if (!seen.has(key)) logMemo.delete(key)
  return result
}

/** 官方服务取数；服务不齐返回 null，让调用方走文件兜底。 */
async function collectFromServices(ctx) {
	const query = ctx.get('sessionQuery')
	const projections = ctx.get('sessionProjections')
	const cache = ctx.get('sessionProjectionCache')
	const sessions = ctx.get('sessions')
	if (query === undefined || projections === undefined || cache === undefined) return null
	if (typeof query.listSessions !== 'function') return null

	const records = await query.listSessions()
	if (!Array.isArray(records)) return null

	const result = {}
	for (const record of records) {
		const id = record?.header?.id
		if (typeof id !== 'string' || id === '') continue
		let block
		try {
			const live = typeof sessions?.get === 'function' ? sessions.get(id) : undefined
			block = live !== undefined && live !== null
				? projections.snapshot(live, KEYS)
				: cache.cachedSnapshot(record.header, KEYS)
		} catch {
			continue
		}
		const entry = entryOf(block?.values)
		if (Object.keys(entry).length > 0) result[id] = entry
	}
	return result
}

export const __internals = { bucketsOf, totalOf, entryOf, collectFromServices, verifyOf, verifyInto, gitInfoOf, KEYS, verifyFromLog, verifyFromLogFile, streamWhole, readTail, frameStarts, eventsOf, LOG_TAIL_TIERS, scanLogs, idVariants, isSafeSegment }

/**
 * 扫描投影缓存目录，按 mtime 新→旧读，单次最多读 `budget` 份**未缓存**的文件。
 * memo 跨调用保存：第二次调用会跳过第一次已读的，继续读下一批。
 * 这是第180轮对抗性评审「第81个以后永不读」的反证：逐轮推进，不是永久截断。
 * 单独抽出来是为了能在 test/scan-budget.mjs 里用真函数验证这一点。
 */
export async function scanCacheDir(dir, memo, budget = SCAN_FILES_READ_BUDGET) {
	let names
	try {
		names = await readdir(dir)
	} catch {
		return {}
	}
	const seen = new Set()
	const result = {}
	const rowsBuf = []
	for (const fileName of names) {
		if (!fileName.endsWith('.json')) continue
		const path = join(dir, fileName)
		let info
		try {
			info = await stat(path)
		} catch {
			continue
		}
		rowsBuf.push({ fileName, path, info })
	}
	rowsBuf.sort((a, b) => b.info.mtimeMs - a.info.mtimeMs)
	let reads = 0
	for (const it of rowsBuf) {
		const fileName = it.fileName
		const info = it.info
		seen.add(fileName)
		const known = memo.get(fileName)
		let entry = known !== undefined && known.mtimeMs === info.mtimeMs && known.size === info.size
			? known.entry
			: null
		if (entry === null && reads < budget) {
			reads += 1
			try {
				const doc = JSON.parse(await readFile(it.path, 'utf8'))
				const rows = doc?.record?.rows
				const values = {}
				if (rows !== null && typeof rows === 'object') {
					for (const key of KEYS) {
						const row = rows[key]
						if (row !== null && typeof row === 'object' && 'val' in row) values[key] = row.val
					}
				}
				entry = entryOf(values)
			} catch {
				entry = known?.entry ?? {}
			}
		}
		if (entry === null) entry = known?.entry ?? null
		if (entry === null) continue
		memo.set(fileName, { mtimeMs: info.mtimeMs, size: info.size, entry })
		if (Object.keys(entry).length > 0) result[fileName.slice(0, -'.json'.length)] = entry
	}
	for (const fileName of [...memo.keys()]) if (!seen.has(fileName)) memo.delete(fileName)
	return result
}

export function apply(ctx) {
	const dir = join(home(), 'storages', 'session_projcache', 'sessions')
	const memo = new Map()
	// 日志扫描的记忆（按文件 mtime+size）：没变过的日志不用重新解压
	const logMemo = new Map()
	// git 信息按 cwd 缓存：分支不会每 5 秒变一次，不必反复读盘
	const gitMemo = new Map()
	let running = null
	let cachedAt = 0
	let cachedBody = null
	// 日志扫描节流（第178轮）：上次扫描时刻与结果，间隔内直接复用，不再 stat 780 个文件
	let logScanAt = 0
	let logScanResult = {}

	async function scanFiles() {
		return scanCacheDir(dir, memo, SCAN_FILES_READ_BUDGET)
	}

	async function collect(forceFresh) {
		if (!forceFresh && cachedBody !== null && Date.now() - cachedAt < CACHE_TTL_MS) return cachedBody
		if (running !== null) return running
		running = (async () => {
			// 内存水位闸（第 151 轮）：真机上宿主进程长期贴在 2.2GB，崩溃线是 2.42GB。
			// 整份读日志是**可以被推迟**的那部分开销 —— 水位高时这一轮就跳过日志扫描，
			// 沿用上一轮的结果（多十几分钟的旧数据，好过把宿主顶崩）。
			// 判定用 heapUsed 而不是 rss：rss 含映射文件，压不下去也说明不了问题。
			const heapMB = Math.round(process.memoryUsage().heapUsed / 1048576)
			const underPressure = heapMB >= LOG_SCAN_HEAP_GUARD_MB
			let sessions = null
			let source = 'services'
			try {
				sessions = await collectFromServices(ctx)
			} catch {
				sessions = null
			}
			if (sessions === null) {
				source = 'files'
				sessions = await scanFiles()
			} else {
				// 服务快照只带它「当时请求过」的 key，新加的 turnBoundary / sessionStats
				// 在已结束会话上可能为空。但「补字段」只在**确实缺**时才做：
				// 全量读 233 个缓存要 387ms，不能每 8 秒都白烧一遍。
				const ids = Object.keys(sessions)
				let missing = 0
				for (const id of ids) {
					const e = sessions[id]
					if (e.turnOpen === undefined && e.step === undefined && e.lastStepKind === undefined) missing += 1
				}
				// 缺得不多就不补（几个会话缺字段不值得为它读全量）；缺得多才走文件
				if (missing > 0 && missing * 3 >= ids.length) {
					try {
						const fromFiles = await scanFiles()
						let patched = 0
						for (const [id, fileEntry] of Object.entries(fromFiles)) {
							const live = sessions[id]
							if (live === undefined) continue
							for (const [k, v] of Object.entries(fileEntry)) {
								if (live[k] === undefined) {
									live[k] = v
									patched += 1
								}
							}
						}
						if (patched > 0) source = 'services+files'
					} catch {}
				}
			}
			// 验证车道：从最近改过的会话日志里补「这轮是怎么结束的、有没有工具报错」。
			// 投影里没有这些，只有日志里有；失败了也不影响主流程。
			// 水位到线就整段跳过（见 LOG_SCAN_HEAP_GUARD_MB）：上一轮的 verify/events
			// 已经在 logMemo 里，这里不写就意味着这一轮沿用旧值，不是「数据丢了」。
			try {
				const scanNow = Date.now()
				// 水位高时不重新扫盘，但仍把上一轮的 verify/events/period 合并回 sessions：
				// 原来直接 throw，catch 吞掉，堆一高所有会话的失败灯和事件就一起消失。
				const verified = underPressure
					? logScanResult
					: (scanNow - logScanAt >= LOG_SCAN_MIN_MS
						? await scanLogs(home(), logMemo, sessions)
						: logScanResult)
				if (!underPressure && scanNow - logScanAt >= LOG_SCAN_MIN_MS) {
					logScanAt = scanNow
					logScanResult = verified
				}
				let hit = 0
				for (const [id, v] of Object.entries(verified)) {
					const entry = sessions[id]
					if (entry === undefined) continue
					entry.verify = v.verify
					// 周期标签（第 168 轮）：只读日志就能判断，客户端见到后持久化。
					if (v.period !== undefined && v.period !== null) entry.period = v.period
					// 最近几条会改变判断的事件（带毫秒时间戳），客户端在行里展开。
					if (v.events !== undefined && v.events.length > 0) entry.events = v.events
					hit += 1
				}
				if (hit > 0) source = source + '+logs'
			} catch {}
			// 同 repo 多会话要能分开：认 worktree 与分支（只读 .git 指针 + HEAD，不跑 git 命令）
			try {
				// 悬浮窗会连着开几天，gitMemo 只增不减会慢慢攒垃圾。
				// 超过上限直接清空重来——重建成本只是几次读小文件，不值得做 LRU。
				if (gitMemo.size > 200) gitMemo.clear()
				const nowGit = Date.now()
				let gitHit = 0
				for (const entry of Object.values(sessions)) {
					const cwd = entry.cwd
					if (typeof cwd !== 'string' || cwd === '') continue
					const cached = gitMemo.get(cwd)
					// 分支会切换，缓存不能永久有效；一分钟内复用就够省下重复读盘了
					if (cached !== undefined && nowGit - cached.at < GIT_TTL_MS) {
						if (cached.info !== null) entry.git = cached.info
						continue
					}
					const info = gitInfoOf(cwd)
					gitMemo.set(cwd, { at: nowGit, info })
					if (info !== null) {
						entry.git = info
						gitHit += 1
					}
				}
				if (gitHit > 0) source = source + '+git'
			} catch {}
			cachedBody = { at: Date.now(), source, sessions }
			cachedAt = Date.now()
			return cachedBody
		})().finally(() => {
			running = null
		})
		return running
	}

	const handler = async (req, res) => {
		try {
		// ── 归档：GET 当前集合 / POST {action:'archive'|'unarchive', sessionId} ──
		// 直接落到 DSH 原生的 workspaceRegistry —— 归档是官方能力，不是我们自己造的：
		// Archive 之后 DSH 自己的侧栏也会把它收进「已归档」，两条路同一个事实源。
		// 和回收站（trash）的区别必须说清，否则用户分不清两个按钮：
		//   · 归档 = 官方状态位，文件留在原地，可以一键取消归档，宿主**接受**它被恢复；
		//   · 回收站 = 我们自己把文件搬走，宿主看不见它，但能搬回来。
		// 先生要的是「面板消失」，两者都做到了，但一个是官方的、一个是我们的。
		if (typeof req.url === 'string' && req.url.indexOf(ARCHIVE_ROUTE) === 0) {
			if (!sameOriginOk(req)) {
				res.writeHead(403, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
				res.end(JSON.stringify({ ok: false, error: 'cross-origin-forbidden' }))
				return
			}
			let registry
			try {
				// ctx.get() 是无守卫口（本文件里读 sessions 也这么写），读不到返回 undefined
				registry = typeof ctx.get === 'function' ? ctx.get('workspaceRegistry') : undefined
			} catch (_) {
				registry = undefined
			}
			const hasArchive = registry !== undefined && registry !== null && typeof registry.archiveSession === 'function'
			const idsOf = () => {
				if (!hasArchive) return null
				try {
					const ids = registry.archivedSessionIds
					return Array.isArray(ids) ? ids.slice() : null
				} catch (_) {
					return null
				}
			}
			// R187：已归档会话只给 id，底栏的「已归档 N」就没法逐条认人，更没法单条恢复。
			// 标题从投影缓存读（和回收站清单同一个来源），拿不到就退回空串，不编。
			const itemsOf = async () => {
				const ids = idsOf()
				if (ids === null) return null
				return Promise.all(ids.map(async (id) => ({ id, title: await titleOfProjection(id) })))
			}
			let out
			if (req.method === 'GET') {
				out = hasArchive
					? { ok: true, available: true, ids: idsOf(), items: await itemsOf() }
					: { ok: true, available: false, ids: [], items: [], error: 'workspaceRegistry-unavailable' }
			} else if (req.method === 'POST') {
				let raw = ''
				await new Promise((resolve) => {
					req.on('data', (chunk) => {
						raw += chunk
						if (raw.length > 4096) raw = raw.slice(0, 4096)
					})
					req.on('end', resolve)
					req.on('error', resolve)
					req.on('close', resolve)
				})
				let action = ''
				let sessionId = ''
				try {
					const parsed = JSON.parse(raw === '' ? '{}' : raw)
					if (parsed !== null && typeof parsed === 'object') {
						if (typeof parsed.action === 'string') action = parsed.action
						if (typeof parsed.sessionId === 'string') sessionId = parsed.sessionId
					}
				} catch { /* 坏 JSON 走参数校验 */ }
				if (!hasArchive) {
					out = { ok: false, error: 'workspaceRegistry-unavailable' }
				} else if (sessionId === '') {
					out = { ok: false, error: 'sessionId-required' }
				} else if (action === 'archive' || action === 'unarchive') {
					try {
						// 归档有「会话正在跑就不许归档」的守卫（workspace/session-active）。
						// 我们**不传 stopActivity**：停下来是用户的决定，不该由一个右键动作代劳。
						// 那种情况如实把 code 报回去，客户端据此说「它在跑，先停一下」。
						if (action === 'archive') await registry.archiveSession(sessionId)
						else await registry.unarchiveSession(sessionId)
						out = { ok: true, ids: idsOf(), items: await itemsOf() }
					} catch (error) {
						const code = error !== null && error !== undefined && typeof error.code === 'string' ? error.code : ''
						const rpc = error !== null && error !== undefined && error.rpcError !== null && typeof error.rpcError === 'object'
							? error.rpcError : null
						const code2 = rpc !== null && typeof rpc.code === 'string' ? rpc.code : ''
						out = {
							ok: false,
							error: code !== '' ? code : (code2 !== '' ? code2 : 'archive-failed'),
							message: String(error && error.message ? error.message : error),
						}
					}
				} else {
					out = { ok: false, error: 'action-unknown' }
				}
				// 归档状态变了，列表缓存必须变脏：下一次 /state 要能立刻反映
				cachedBody = null
				cachedAt = 0
			} else {
				res.writeHead(405, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
				res.end(JSON.stringify({ ok: false, error: 'method-not-allowed' }))
				return
			}
			const body = JSON.stringify(out)
			res.writeHead(200, {
				'content-type': 'application/json; charset=utf-8',
				'cache-control': 'no-store',
				'content-length': Buffer.byteLength(body),
			})
			res.end(body)
			return
		}
		// ── 回收站：GET 列表 / POST 移入 / POST 还原 ────────────────────────
		// 三个动作走同一条路由，靠 `action` 区分。GET 返回清单（客户端底栏「回收站 N」要它）；
		// POST {action:'trash'|'restore', sessionId}。
		// ⚠ 这是**写**路由，和 cancel 一样要有同源校验：dsh-host-webserver 的 handle()
		//   对 handler 路由不做 Origin/Host/cookie 校验，任意页面都能打。
		//   cancel 的代价是「中止一轮」可恢复；这里动了文件，必须挡。
		if (typeof req.url === 'string' && req.url.indexOf(TRASH_ROUTE) === 0) {
			if (!sameOriginOk(req)) {
				res.writeHead(403, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
				res.end(JSON.stringify({ ok: false, error: 'cross-origin-forbidden' }))
				return
			}
			let out
			if (req.method === 'GET') {
				out = { ok: true, items: await trashList(), dir: trashRoot() }
			} else if (req.method === 'POST') {
				let raw = ''
				await new Promise((resolve) => {
					req.on('data', (chunk) => {
						raw += chunk
						if (raw.length > 4096) raw = raw.slice(0, 4096)
					})
					req.on('end', resolve)
					req.on('error', resolve)
					req.on('close', resolve)
				})
				let action = ''
				let sessionId = ''
				try {
					const parsed = JSON.parse(raw === '' ? '{}' : raw)
					if (parsed !== null && typeof parsed === 'object') {
						if (typeof parsed.action === 'string') action = parsed.action
						if (typeof parsed.sessionId === 'string') sessionId = parsed.sessionId
					}
				} catch { /* 坏 JSON 走参数校验 */ }
				if (sessionId === '') {
					out = { ok: false, error: 'sessionId-required' }
				} else if (action === 'trash') {
					try {
						out = await trashOne(sessionId, ctx)
					} catch (error) {
						out = { ok: false, error: 'trash-failed', message: String(error && error.message ? error.message : error) }
					}
				} else if (action === 'restore') {
					try {
						out = await restoreOne(sessionId)
					} catch (error) {
						out = { ok: false, error: 'restore-failed', message: String(error && error.message ? error.message : error) }
					}
				} else {
					out = { ok: false, error: 'action-unknown' }
				}
				// 动完文件，列表缓存必须是脏的 —— 否则下一次 /state 还在报那条已搬走的会话
				cachedBody = null
				cachedAt = 0
				if (out.ok === true) out.items = await trashList()
			} else {
				res.writeHead(405, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
				res.end(JSON.stringify({ ok: false, error: 'method-not-allowed' }))
				return
			}
			const body = JSON.stringify(out)
			res.writeHead(200, {
				'content-type': 'application/json; charset=utf-8',
				'cache-control': 'no-store',
				'content-length': Buffer.byteLength(body),
			})
			res.end(body)
			return
		}
		// ── 行内停止：POST /plugin/dsh-pitwall/cancel  { sessionId } ──────────
		// 唯一的写路由。原来整条链路只有 GET，看板能看不能动。
		// 能力来自 sessionController 的 'session/cancel'（参数 { sessionId }）。
		// ⚠ accepted:true 只代表「受理」，不代表已经停了 —— 真正落地是 turnOpen 变 false，
		//   客户端必须盯到那一步才改灯，否则只是把「只读谎言」换成「按了没反应的谎言」。
		if (typeof req.url === 'string' && req.url.indexOf('/plugin/dsh-pitwall/cancel') === 0) {
			if (req.method !== 'POST') {
				res.writeHead(405, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
				res.end(JSON.stringify({ ok: false, error: 'method-not-allowed' }))
				return
			}
			// Origin 同源校验（第 30 轮加）。
			// 为什么必须有：这是整个插件唯一的写接口，而 dsh-host-webserver 的 handle()
			// 对 handler 路由**不做任何 Origin / Host / cookie 校验**（工程审查员实测：
			// 带 Origin: https://evil.example 的 POST 直接被受理并走到 sessionController.cancel）。
			// 影响是「中止一轮」，可恢复，但这是个写动作，不该让任意页面能触发。
			// 判据：有 Origin 就必须与 Host 同源；没有 Origin 说明不是浏览器发起的（放行）。
			const originHdr = typeof req.headers.origin === 'string' ? req.headers.origin : ''
			const hostHdr = typeof req.headers.host === 'string' ? req.headers.host : ''
			if (originHdr !== '') {
				let sameOrigin = false
				try {
					sameOrigin = new URL(originHdr).host === hostHdr
				} catch (_) {
					sameOrigin = false
				}
				if (!sameOrigin) {
					res.writeHead(403, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
					res.end(JSON.stringify({ ok: false, error: 'cross-origin-forbidden' }))
					return
				}
			}
			let raw = ''
			await new Promise((resolve) => {
				req.on('data', (chunk) => {
					raw += chunk
					if (raw.length > 4096) raw = raw.slice(0, 4096)
				})
				req.on('end', resolve)
				req.on('error', resolve)
				// close 也 resolve：客户端发一半就断开时不要悬着（工程说更稳）
				req.on('close', resolve)
			})
			let sessionId = ''
			try {
				const parsed = JSON.parse(raw === '' ? '{}' : raw)
				if (parsed !== null && typeof parsed === 'object' && typeof parsed.sessionId === 'string') sessionId = parsed.sessionId
			} catch (_) { /* 坏 JSON 走参数校验 */ }
			let out
			if (sessionId === '') {
				out = { ok: false, error: 'sessionId-required' }
			} else {
				// ⚠ 必须用 ctx.get('sessionController')，不能写 ctx.sessionController。
				// 根因（工程审查员在真宿主上抓到的，第 31 轮）：
				// handler 是在 apply(ctx) 里定义的，闭包抓的是**外层 ctx**，
				// 而 sessionController 只挂在 ctx.inject(['sessionController'], (c) => …)
				// 交给我们的**子 ctx c** 上。cordis 对外层 ctx 读未 inject 的名字是**直接抛**
				// （cannot get property "sessionController" without inject），
				// 所以连 `=== undefined` 那个优雅分支都走不到，直接掉进 500 兜底 ——
				// 结果就是「路由注册成功、一调用就 500、cancel 一次都没被调用」，
				// 也就是行内停止 100% 空转。
				// ctx.get() 是无守卫口（本文件里读 sessions 也是这么写的），读不到返回 undefined。
				let sc
				try {
					sc = typeof ctx.get === 'function' ? ctx.get('sessionController') : undefined
				} catch (_) {
					sc = undefined
				}
				if (sc === undefined || sc === null || typeof sc.cancel !== 'function') {
					out = { ok: false, error: 'sessionController-unavailable' }
				} else {
					try {
						const r = await sc.cancel({ sessionId })
						out = { ok: true, accepted: r !== null && r !== undefined && r.accepted === true }
					} catch (error) {
						const code = error !== null && error !== undefined && typeof error.code === 'string' ? error.code : ''
						out = { ok: false, error: code === '' ? 'cancel-failed' : code, message: String(error && error.message ? error.message : error) }
					}
				}
			}
			const body = JSON.stringify(out)
			res.writeHead(200, {
				'content-type': 'application/json; charset=utf-8',
				'cache-control': 'no-store',
				'content-length': Buffer.byteLength(body),
			})
			res.end(body)
			return
		}
			// ?fresh=1 绕过缓存立即重算（用户手动刷新 / 刚操作完要看到新数据时用）
			const fresh = typeof req.url === 'string' && /[?&]fresh=1(&|$)/.test(req.url)
			const payload = await collect(fresh)
			const totals = {}
			for (const [id, entry] of Object.entries(payload.sessions)) {
				if (typeof entry.total === 'number') totals[id] = entry.total
			}
			// 能力位（第 43 轮）：让客户端在**画按钮之前**就知道这个动作能不能用。
			// 可指挥 + 工程两位评审都点名了同一条：
			//   「宿主回 {ok:false,error:'sessionController-unavailable'} →
			//     按钮 80ms 内悄悄回到 ■，整块板文字零变化。」
			// 也就是：用户点了一个永远承诺不了事情的 affordance，而且失败无声。
			// 这里把「有没有 sessionController」如实报上去：
			//   true  → 停止按钮正常出现
			//   false → 客户端把它画成禁用态 + 说明原因，而不是等用户点了才发现
			let canCancel = false
			try {
				const scProbe = typeof ctx.get === 'function' ? ctx.get('sessionController') : undefined
				canCancel = scProbe !== undefined && scProbe !== null && typeof scProbe.cancel === 'function'
			} catch (_) {
				canCancel = false
			}
			// 归档能力位（第 151 轮）：同一个理由，画按钮之前就要知道。
			let canArchive = false
			let archivedList = []
			try {
				const wsProbe = typeof ctx.get === 'function' ? ctx.get('workspaceRegistry') : undefined
				canArchive = wsProbe !== undefined && wsProbe !== null && typeof wsProbe.archiveSession === 'function'
				if (canArchive) {
					const ids = wsProbe.archivedSessionIds
					if (Array.isArray(ids)) archivedList = ids.slice()
				}
			} catch (_) {
				canArchive = false
				archivedList = []
			}
			const body = JSON.stringify({
				at: payload.at,
				source: payload.source,
				// 宿主构建标记：客户端拿它和自己的 BUILD 比对，
				// 不一致就说明「服务端已更新、浏览器还在用旧模块」——缓存问题一眼可判。
				build: HOST_BUILD,
				// ⚠ 加载时算出的源码哈希（第 126 轮，产品对标十二审）。
				// 他的实测：「版本串相同、代码不同 → 照样 ✅ exit 0。
				//   根因：比的是**自报版本串**，而版本串只在 bump-build 时变。
				//   『改了代码没 bump』是开发中最常见的状态，那时它就是假绿。」
				// 这个值在**模块加载那一刻**算一次，之后不变 ——
				// 所以它代表的是「进程内存里那份代码」，不是「盘上现在那份」。
				// ⚠ 哈希要**两边都算**（第 134 轮，工程十三审实测）：
				// 「只覆盖 index.js，不覆盖 client.js。我把 client.js 加一行注释、
				//   不动 BUILD、不动 index.js：改之前 exit=0；改之后 exit=0。
				//   『改了代码没 bump』这个最常见的状态，**在客户端那一半仍然是假绿**。」
				// 所以宿主把 client.js 的 sha256 也算一份报上来（它读的是部署目录里的那份，
				// 也就是被真正加载的那份）。
				codeHash: SELF_HASH,
				clientHash: CLIENT_HASH,
				// ⚠ 算不出源码哈希时要**说出来**，不能无声降级（第 134 轮，工程十三审）：
				// 「SELF_HASH === null 应该报『本宿主算不出源码哈希』，而不是无声降级。」
				// 静默 null 会让 host-live-check 退回版本串比对，
				// 而那正是第 126 轮修掉的那个假绿。
				codeHashError: SELF_HASH === null ? 'self-hash-unavailable' : null,
				// 能力位：目前只有 cancel 一个。以后加动作就往这里加。
				// 第 151 轮加 archive：客户端要**画按钮之前**就知道能不能归档，
				// 否则就是一个点了没反应的承诺（第 43 轮踩过的同一个坑）。
				features: { cancel: canCancel, archive: canArchive },
				// 已归档集合（第 151 轮）：客户端用它把行从列表里剔掉，
				// 底栏才有「已归档 N · 展开」可点。
				// ⚠ 不塞进 sessions 的每条 entry：那是 565 条 × 一个布尔，白占 300KB 载荷；
				//   一个 id 数组（实测通常个位数）就够了。
				archived: archivedList,
				sessions: payload.sessions,
				totals,
			})
			res.writeHead(200, {
				'content-type': 'application/json; charset=utf-8',
				'cache-control': 'no-store',
				'content-length': Buffer.byteLength(body),
			})
			res.end(body)
		} catch (error) {
			res.writeHead(500, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
			res.end(JSON.stringify({
				at: Date.now(),
				source: 'error',
				sessions: {},
				totals: {},
				error: String(error?.message ?? error),
			}))
		}
	}

	ctx.effect(
		() => {
			const disposers = ROUTES.map((path) => ctx.webServer.register({ kind: 'exact', path, handler }))
			return () => {
				for (const dispose of disposers) {
					try {
						if (typeof dispose === 'function') dispose()
					} catch {}
				}
			}
		},
		'dsh-pitwall: session state routes',
	)

	// /cancel 单独注册，**只在 sessionController 存在时**。
	// 为什么不用 inject 数组：cordis 的 _refresh() 要求 inject 里每个名字都在 store 里，
	// 缺一个就把 fiber 置 INACTIVE、apply 一次都不跑 —— 后果是三条路由全消失、
	// 面板整块空屏，而不是「停止按钮不可用」。
	// 停止是可选能力，看板是核心能力：少一个服务只该丢按钮，不该丢整块板。
	ctx.inject(['sessionController'], (c) => {
		const dispose = c.webServer.register({ kind: 'exact', path: CANCEL_ROUTE, handler })
		return () => {
			try {
				if (typeof dispose === 'function') dispose()
			} catch {}
		}
	})
}