import { readdir, readFile, stat, mkdir, rename, rm, writeFile, open } from 'node:fs/promises'
import { readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { zstdDecompressSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
export const name = 'dsh-pitwall'
export const inject = ['webServer']
const HOST_BUILD = '2026-12-29.02'
const SELF_HASH = (() => { try { const selfPath = fileURLToPath(import.meta.url)
    return createHash('sha256').update(readFileSync(selfPath)).digest('hex').toUpperCase()
  } catch (_) { return null
  }
})()
const CLIENT_HASH = (() => { try { const p = fileURLToPath(new URL('./client.js', import.meta.url))
    return createHash('sha256').update(readFileSync(p)).digest('hex').toUpperCase()
  } catch (_) { return null }
})()
const ROUTES = ['/plugin/dsh-pitwall/state', '/plugin/dsh-pitwall/tokens', '/plugin/dsh-pitwall/trash', '/plugin/dsh-pitwall/archive']
const CANCEL_ROUTE = '/plugin/dsh-pitwall/cancel'
const TRASH_ROUTE = '/plugin/dsh-pitwall/trash'
const TRASH_DIR_NAME = '_pitwall_trash'
const ARCHIVE_ROUTE = '/plugin/dsh-pitwall/archive'
function trashRoot() { return join(home(), TRASH_DIR_NAME)
}
function projRoot() { return join(home(), 'storages', 'session_projcache', 'sessions')
}
function idVariants(id) { const prefix = 'session-'
	const bare = id.startsWith(prefix) ? id.slice(prefix.length) : id
	return bare === id ? [id, prefix + bare] : [id, bare]
}
function isSafeSegment(value) { if (typeof value !== 'string' || value === '' || value === '.' || value === '..') return false
	if (/[\/\\\0<>:"|?*]/.test(value)) return false
	return true
}
async function findLogDir(id) { const root = join(home(), 'sessions')
	let groups
	try { groups = await readdir(root, { withFileTypes: true })
	} catch { return null
	}
	const names = idVariants(id)
	for (const group of groups) { if (group.isDirectory() !== true) continue
		for (const name of names) { const dir = join(root, group.name, name)
			try { await stat(join(dir, 'session.v4.jsonl.zstd'))
			} catch { continue
			}
			return { group: group.name, name, dir }
		}
	}
	return null
}
async function titleOfProjection(id) { for (const name of idVariants(id)) { try { const doc = JSON.parse(await readFile(join(projRoot(), name + '.json'), 'utf8'))
			const row = doc?.record?.rows?.title
			if (row !== null && row !== undefined && typeof row.val === 'string' && row.val.trim() !== '') { return row.val.trim()
			}
		} catch {  }
	}
	return ''
}
async function turnOpenOfProjection(id, ctx) { for (const name of idVariants(id)) { try { const doc = JSON.parse(await readFile(join(projRoot(), name + '.json'), 'utf8'))
			const row = doc?.record?.rows?.turnBoundary
			const value = row !== null && row !== undefined ? row.val : null
			if (value !== null && value !== undefined && typeof value === 'object') { const seq = value.openTurnStartSeq
				if (typeof seq === 'number' && Number.isFinite(seq)) return true
			}
			return false
		} catch {  }
	}
	try { const sessions = ctx !== null && ctx !== undefined && typeof ctx.get === 'function' ? ctx.get('sessions') : undefined
		if (sessions !== null && sessions !== undefined && typeof sessions.get === 'function') { const live = sessions.get(id)
			if (live !== null && live !== undefined) return 'unknown'
		}
	} catch {  }
	return false
}
async function trashList() { let entries
	try { entries = await readdir(trashRoot(), { withFileTypes: true })
	} catch { return []
	}
	const items = []
	for (const entry of entries) { if (entry.isDirectory() !== true) continue
		let meta = null
		try { meta = JSON.parse(await readFile(join(trashRoot(), entry.name, 'meta.json'), 'utf8'))
		} catch {  }
		items.push({ id: entry.name, at: meta !== null && typeof meta.at === 'number' ? meta.at : 0, title: meta !== null && typeof meta.title === 'string' ? meta.title : '', group: meta !== null && typeof meta.group === 'string' ? meta.group : '', metaOk: meta !== null && typeof meta.group === 'string' && meta.group !== '', })
	}
	items.sort((a, b) => b.at - a.at)
	return items
}
async function trashOne(id, ctx) { if (isSafeSegment(id) !== true) return { ok: false, error: 'invalid-id' }
	const found = await findLogDir(id)
	if (found === null) return { ok: false, error: 'session-not-found' }
	const turnOpen = await turnOpenOfProjection(id, ctx)
	if (turnOpen === true) return { ok: false, error: 'session-active' }
	if (turnOpen === 'unknown') return { ok: false, error: 'session-unverified' }
	const dest = join(trashRoot(), found.name)
	try { await stat(dest)
		return { ok: false, error: 'already-trashed' }
	} catch {  }
	const title = await titleOfProjection(id)
	const projMoved = []
	let sessionMoved = false
	try { await mkdir(dest, { recursive: true })
		await writeFile(join(dest, 'meta.json'), JSON.stringify({ id: found.name, group: found.group, name: found.name, proj: projMoved, title, at: Date.now() }), 'utf8', )
		await rename(found.dir, join(dest, 'session'))
		sessionMoved = true
		for (const name of idVariants(id)) { try { await rename(join(projRoot(), name + '.json'), join(dest, 'proj-' + name + '.json'))
				projMoved.push(name)
			} catch {  }
		}
		await writeFile(join(dest, 'meta.json'), JSON.stringify({ id: found.name, group: found.group, name: found.name, proj: projMoved, title, at: Date.now() }), 'utf8', )
		return { ok: true, title, group: found.group }
	} catch (error) { let rollbackFailed = false
		for (const name of [...projMoved].reverse()) { try { await rename(join(dest, 'proj-' + name + '.json'), join(projRoot(), name + '.json')) } catch { rollbackFailed = true }
		}
		if (sessionMoved === true) { try { await rename(join(dest, 'session'), found.dir) } catch { rollbackFailed = true }
		}
		if (rollbackFailed === true) { return { ok: false, error: 'trash-rollback-failed', trashId: found.name, message: String(error && error.message ? error.message : error), }
		}
		try { await rm(dest, { recursive: true, force: true }) } catch {  }
		return { ok: false, error: 'trash-failed', message: String(error && error.message ? error.message : error) }
	}
}
async function restoreOne(id) { if (isSafeSegment(id) !== true) return { ok: false, error: 'invalid-id' }
	const src = join(trashRoot(), id)
	let meta
	try { meta = JSON.parse(await readFile(join(src, 'meta.json'), 'utf8'))
	} catch { return { ok: false, error: 'meta-missing' }
	}
	if (meta === null || typeof meta !== 'object'
		|| isSafeSegment(meta.group) !== true
		|| isSafeSegment(meta.name) !== true) { return { ok: false, error: 'meta-incomplete' }
	}
	const groupDir = join(home(), 'sessions', meta.group)
	const target = join(groupDir, meta.name)
	const srcSession = join(src, 'session')
	const exists = async (p) => { try { await stat(p); return true } catch { return false }
	}
	const targetExists = await exists(target)
	const srcExists = await exists(srcSession)
	if (targetExists === true && srcExists === true) return { ok: false, error: 'target-exists' }
	if (targetExists === false && srcExists === false) return { ok: false, error: 'session-missing' }
	if (srcExists === true) { await mkdir(groupDir, { recursive: true })
		try { await rename(srcSession, target)
		} catch (error) { return { ok: false, error: 'restore-failed', message: String(error && error.message ? error.message : error) }
		}
	}
	const proj = Array.isArray(meta.proj) ? meta.proj.filter((name) => isSafeSegment(name) === true) : []
	let projFailed = false
	for (const name of proj) { const from = join(src, 'proj-' + name + '.json')
		const to = join(projRoot(), name + '.json')
		const fromExists = await exists(from)
		if (fromExists === false) continue
		if (await exists(to)) { projFailed = true; continue }
		try { await rename(from, to)
		} catch (error) { if (error === null || error === undefined || error.code !== 'ENOENT') projFailed = true
		}
	}
	if (projFailed !== true) { await rm(src, { recursive: true, force: true })
	}
	if (projFailed === true) { return { ok: false, error: 'restore-partial', partial: true, title: typeof meta.title === 'string' ? meta.title : '' }
	}
	return { ok: true, title: typeof meta.title === 'string' ? meta.title : '', partial: false }
}
function sameOriginOk(req) { const originHdr = typeof req.headers.origin === 'string' ? req.headers.origin : ''
	if (originHdr === '') return true
	const hostHdr = typeof req.headers.host === 'string' ? req.headers.host : ''
	try { return new URL(originHdr).host === hostHdr
	} catch { return false
	}
}
const CACHE_TTL_MS = 21000
const LOG_SCAN_HEAP_GUARD_MB = 1600
const KEYS = ['tokenUsage', 'contextPressure', 'conversationContinuation', 'plan', 'goal', 'todos', 'modelSelection', 'sessionListMetadata', 'turnBoundary', 'sessionStats', 'workingDirectory', 'title', 'timeline', ]
function home() { const fromEnv = process.env.DSH_HOME
	if (typeof fromEnv === 'string' && fromEnv !== '') return fromEnv
	return join(homedir(), '.dsh')
}
function bucketNum(value) { return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0
}
function bucketsOf(usage) { if (usage === null || typeof usage !== 'object') return null
	const t = usage.totals !== undefined && usage.totals !== null ? usage.totals : usage
	return { uncachedInputTokens: bucketNum(t.uncachedInputTokens) || bucketNum(t.inputTokens), outputTokens: bucketNum(t.outputTokens), cacheReadTokens: bucketNum(t.cacheReadTokens), cacheWriteTokens: bucketNum(t.cacheWriteTokens), }
}
function totalOf(usage) { if (usage === null || typeof usage !== 'object') return 0
	const t = usage.totals !== undefined && usage.totals !== null ? usage.totals : usage
	const buckets = bucketsOf(usage)
	const sum = buckets === null ? 0
		: buckets.uncachedInputTokens + buckets.outputTokens + buckets.cacheReadTokens + buckets.cacheWriteTokens
	if (sum > 0) return sum
	return bucketNum(t.totalTokens)
}
// 每会话行的 2px 底边进度：从 timeline 投影的 view.trees 派生 { pct, blocked }。
// 口径：按 task.timeShare 加权；status==="done" 计满 1；其它按 task.done=[d,n] 的 d/n；
// status==="retired"（被撤掉的步骤）既不计分子也不计分母；weighted 分母<=0（全 retired / 无任务）→ 返回 null（该行不画条）。
// 复杂度：只看 activeTree（缺则最后一棵）的任务，最多 TL_TASKS_CAP 个 → O(TL_TASKS_CAP)，不递归、不遍历整棵树、不读盘。
const TL_TASKS_CAP = 64
function timelineBarOf(val) { if (val === null || typeof val !== 'object') return null
  const view = val.view !== null && typeof val.view === 'object' ? val.view : (Array.isArray(val.trees) ? val : null)
  if (view === null) return null
  const trees = Array.isArray(view.trees) ? view.trees : []
  if (trees.length === 0) return null
  let tree = null
  const activeId = typeof view.activeTreeId === 'string' ? view.activeTreeId : ''
  if (activeId !== '') { for (let i = 0; i < trees.length; i += 1) { const t = trees[i]
      if (t !== null && typeof t === 'object' && t.id === activeId) { tree = t; break }
    }
  }
  if (tree === null) tree = trees[trees.length - 1]
  if (tree === null || typeof tree !== 'object') return null
  const tasks = Array.isArray(tree.tasks) ? tree.tasks : []
  let weighted = 0; let weight = 0; let blocked = false; let seen = 0
  for (let i = 0; i < tasks.length && seen < TL_TASKS_CAP; i += 1) { const task = tasks[i]
    if (task === null || typeof task !== 'object') continue
    seen += 1
    const status = typeof task.status === 'string' ? task.status : ''
    if (status === 'retired') continue
    const share = typeof task.timeShare === 'number' && Number.isFinite(task.timeShare) && task.timeShare > 0 ? task.timeShare : 1
    let progress = 0
    if (status === 'done') progress = 1
    else if (Array.isArray(task.done) && task.done.length >= 2 && typeof task.done[0] === 'number' && typeof task.done[1] === 'number' && task.done[1] > 0) {
      progress = task.done[0] / task.done[1]
      if (progress < 0) progress = 0
      if (progress > 1) progress = 1
    }
    if (status === 'blocked') blocked = true
    weighted += share * progress
    weight += share
  }
  if (!(weight > 0)) return null
  const pct = weighted / weight * 100
  if (!(pct > 0)) return null
  return { pct: Math.min(100, Math.round(pct * 10) / 10), blocked }
}
function entryOf(values) { const entry = {}
	if (values === null || typeof values !== 'object') return entry
	const usage = values.tokenUsage
	const total = totalOf(usage)
	if (total > 0) { entry.total = total
		entry.buckets = bucketsOf(usage)
		const last = usage !== null && typeof usage === 'object' ? usage.last : null
		if (last !== null && typeof last === 'object') { const lastBuckets = bucketsOf(last.buckets)
			if (lastBuckets !== null) entry.last = { turn: last.turn, step: last.step, buckets: lastBuckets }
		}
	}
	const pressure = values.contextPressure
	if (pressure !== null && typeof pressure === 'object') { const window = bucketNum(pressure.contextWindow)
		if (window > 0) { entry.ctx = { window, pressure: bucketNum(pressure.pressureTokens), surface: bucketNum(pressure.surfaceTokens), }
		}
	}
	const continuation = values.conversationContinuation
	if (continuation !== null && typeof continuation === 'object' && continuation.failedAttempt === true) { entry.failed = true
		if (typeof continuation.ending === 'number' && Number.isFinite(continuation.ending)) { entry.endedAtSeq = continuation.ending
		}
	}
	const boundary = values.turnBoundary
	if (boundary !== null && typeof boundary === 'object') { const openTurn = boundary.openTurnStartSeq
		if (typeof openTurn === 'number' && Number.isFinite(openTurn)) { entry.turnOpen = true
		}
		const stepBoundary = boundary.lastStepBoundary
		if (stepBoundary !== null && typeof stepBoundary === 'object' && typeof stepBoundary.kind === 'string') { entry.lastStepKind = stepBoundary.kind
		}
	}
	const stats = values.sessionStats
	if (stats !== null && typeof stats === 'object') { const open = stats.openStep
		if (open !== null && typeof open === 'object') { entry.step = { turn: typeof open.turn === 'number' ? open.turn : 0, step: typeof open.step === 'number' ? open.step : 0, startedAt: typeof open.startTime === 'number' ? open.startTime : 0, firstTokenAt: typeof open.firstTokenTime === 'number' ? open.firstTokenTime : 0, }
		}
		// R254：真实解码速度（只算输出 token ÷ 解码耗时，不含缓存读）。宿主 projection 自带这两个累计值，
		// 用于替代「两次轮询 total 差」的虚高速度；数据缺失（0/非数）时客户端回退旧算法。
		const decMs = typeof stats.decodeMs === 'number' && stats.decodeMs > 0 ? stats.decodeMs : 0
		const decTok = typeof stats.decodeTokens === 'number' && stats.decodeTokens > 0 ? stats.decodeTokens : 0
		if (decMs > 0 && decTok > 0) entry.decode = { tokens: decTok, ms: decMs }
		// R254：sessionStats 的 ttftMs/ttftSteps 是历史已完成步骤的累计均值。DSH 0.4 的
		// openStep.firstTokenTime 实测恒为 null（不再写回），所以首字耗尽时用这份均值兜底。
		const ttftMs = typeof stats.ttftMs === 'number' && stats.ttftMs > 0 ? stats.ttftMs : 0
		const ttftSteps = typeof stats.ttftSteps === 'number' && stats.ttftSteps > 0 ? stats.ttftSteps : 0
		if (ttftMs > 0 && ttftSteps > 0) entry.ttft = { ms: ttftMs, steps: ttftSteps }
		const pending = stats.pendingCalls
		if (pending !== null && typeof pending === 'object') { let count = 0
			let earliest = 0
			for (const id of Object.keys(pending)) { const at = pending[id]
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
	if (goal !== null && typeof goal === 'object' && goal.current !== null && typeof goal.current === 'object') { const inner = goal.current.goal
		if (inner !== null && typeof inner === 'object') { entry.goal = { objective: typeof inner.objective === 'string' ? inner.objective : '', phase: typeof inner.phase === 'string' ? inner.phase : '', }
		}
	}
	const todos = values.todos
	if (Array.isArray(todos) && todos.length > 0) { let done = 0
		let current = ''
		for (const item of todos) { if (item === null || typeof item !== 'object') continue
			if (item.status === 'completed') done += 1
			else if (current === '' && typeof item.content === 'string') current = item.content.slice(0, 80)
		}
		entry.todos = { done, total: todos.length }
		if (current !== '') entry.todos.current = current
	}
	const model = values.modelSelection
	if (model !== null && typeof model === 'object') { const lastUsed = model.lastUsed
		if (lastUsed !== null && typeof lastUsed === 'object' && typeof lastUsed.model === 'string') { entry.model = { provider: typeof lastUsed.provider === 'string' ? lastUsed.provider : '', model: lastUsed.model, }
		}
	}
	const meta = values.sessionListMetadata
	if (meta !== null && typeof meta === 'object' && meta.blank === true) entry.blank = true
	const rawTitle = values.title
	if (typeof rawTitle === 'string') { const trimmed = rawTitle.trim()
		if (trimmed !== '') entry.title = trimmed
	}
	const wd = values.workingDirectory
	if (typeof wd === 'string' && wd !== '') entry.cwd = wd
	// 行底进度：只带两个数，绝不把整棵树塞进帧
	const timelineVal = values.timeline
	const tl = timelineBarOf(timelineVal)
	if (tl !== null) entry.tl = tl
	return entry
}
const LOG_MAGIC = Buffer.from([0x28, 0xB5, 0x2F, 0xFD])
const LOG_FRESH_MS = 2 * 60 * 60 * 1000
const LOG_SCAN_MIN_MS = 30000
const STREAM_BUDGET_MS = 1500
const SCAN_FILES_READ_BUDGET = 80
const GIT_TTL_MS = 60000
const LOG_TAIL_FRAMES = 20
const LOG_TAIL_TIERS = [LOG_TAIL_FRAMES, 400, 800, 1600, 3200]
function frameStarts(buf) { const starts = []
  let off = 0
  while (off < buf.length) { const idx = buf.indexOf(LOG_MAGIC, off)
    if (idx < 0) break
    starts.push(idx)
    off = idx + 4
  }
  return starts
}
function decodeFrames(buf, starts, from, to) { const lo = Math.max(0, from)
  const hi = Math.min(starts.length, to)
  let text = ''
  for (let i = lo; i < hi; i += 1) { const begin = starts[i]
    const end = i + 1 < starts.length ? starts[i + 1] : buf.length
    try { text += zstdDecompressSync(buf.subarray(begin, end)).toString('utf8')
    } catch {}
  }
  return text
}
function decodeLog(buf, tailFrames) { const starts = frameStarts(buf)
  if (starts.length === 0) return ''
  if (tailFrames <= 0) return decodeFrames(buf, starts, 0, starts.length)
  return decodeFrames(buf, starts, starts.length - tailFrames, starts.length)
}
function verifyFromLog(buf) { const starts = frameStarts(buf)
  if (starts.length === 0) { return { verify: verifyOf(''), frames: 0, scope: 'whole', text: '', events: [], period: null }
  }
  let text = ''
  let verify = verifyOf('')
  let frames = 0
  for (const tier of LOG_TAIL_TIERS) { frames = Math.min(tier, starts.length)
    text = decodeFrames(buf, starts, starts.length - frames, starts.length)
    verify = verifyOf(text)
    if (verify.lastEnd !== '') break
    if (frames >= starts.length) break
  }
  if (verify.lastEnd === '' && frames < starts.length) { text = decodeFrames(buf, starts, 0, starts.length)
    verify = verifyOf(text)
    frames = starts.length
  }
  const scope = frames >= starts.length ? 'whole' : 'tail'
  return { verify, frames, scope, text, events: eventsOf(text, 3), period: periodOf(text) }
}
const TAIL_PROBE = 64 * 1024
const TAIL_READ_CHUNK = 256 * 1024
const STREAM_CHUNK = 1024 * 1024
function countStarts(buf) { let n = 0
  let off = 0
  for (;;) { const idx = buf.indexOf(LOG_MAGIC, off)
    if (idx < 0) return n
    n += 1
    off = idx + LOG_MAGIC.length
  }
}
function startsIn(buf) { const starts = []
  let off = 0
  for (;;) { const idx = buf.indexOf(LOG_MAGIC, off)
    if (idx < 0) return starts
    starts.push(idx)
    off = idx + LOG_MAGIC.length
  }
}
async function readTail(fh, size, wantFrames) { if (size <= 0) return { buf: Buffer.alloc(0), starts: [], atStart: true }
  const want = wantFrames + 1
  const probeLen = Math.min(size, TAIL_PROBE)
  const probe = Buffer.allocUnsafe(probeLen)
  const pr = await fh.read(probe, 0, probeLen, size - probeLen)
  const probeView = probe.subarray(0, pr.bytesRead)
  const probeStarts = countStarts(probeView)
  if (probeStarts >= want) { return { buf: probeView, starts: startsIn(probeView), atStart: probeLen >= size }
  }
  let window
  if (probeStarts > 0) { const perFrame = probeView.length / probeStarts
    window = Math.ceil(want * perFrame * 1.15) + TAIL_READ_CHUNK
  } else { window = Math.max(TAIL_READ_CHUNK, Math.ceil(size / 8))
  }
  window = Math.min(size, Math.max(window, probeLen))
  for (;;) { if (window >= size) { const whole = Buffer.allocUnsafe(size)
      const r = await fh.read(whole, 0, size, 0)
      const view = whole.subarray(0, r.bytesRead)
      return { buf: view, starts: startsIn(view), atStart: true }
    }
    const buf = Buffer.allocUnsafe(window)
    const { bytesRead } = await fh.read(buf, 0, window, size - window)
    const view = buf.subarray(0, bytesRead)
    const starts = startsIn(view)
    if (starts.length >= want) return { buf: view, starts, atStart: false }
    if (starts.length === 0) { const whole = Buffer.allocUnsafe(size)
      const r = await fh.read(whole, 0, size, 0)
      const v = whole.subarray(0, r.bytesRead)
      return { buf: v, starts: startsIn(v), atStart: true }
    }
    window = Math.min(size, window * 2)
  }
}
async function readHead(fh, size) { const n = Math.min(size, TAIL_PROBE)
  if (n <= 0) return { buf: Buffer.alloc(0), starts: [] }
  const buf = Buffer.allocUnsafe(n)
  const { bytesRead } = await fh.read(buf, 0, n, 0)
  const view = buf.subarray(0, bytesRead)
  return { buf: view, starts: startsIn(view) }
}
async function streamWhole(fh, size, tailText, headText) { const state = { lastEnd: '', toolErrors: 0, toolTotal: 0, lastToolError: '' }
  let frames = 0
  let aborted = false
  const startedAt = Date.now()
  let carryLine = ''
  const periodic = []
  const feed = (text) => { if (text === '') return
    const s = carryLine + text
    const nl = s.lastIndexOf('\n')
    if (nl < 0) { carryLine = s; return }
    const body = s.slice(0, nl)
    verifyInto(state, body)
    if (periodic.length < 160) { for (const line of body.split('\n')) { if (line.indexOf('"user/message"') >= 0 || line.indexOf('"assistant/message"') >= 0) { periodic.push(line.slice(0, 3000))
          if (periodic.length >= 160) break
        }
      }
    }
    carryLine = s.slice(nl + 1)
  }
  let pos = 0
  let overlap = Buffer.alloc(0)
  let frameStart = null
  let parts = []
  let partsLen = 0
  const flushFrame = () => { if (frameStart === null) return
    const frameBuf = partsLen === 1 ? parts[0] : Buffer.concat(parts, partsLen)
    parts = []
    partsLen = 0
    frames += 1
    try { feed(zstdDecompressSync(frameBuf).toString('utf8')) } catch {}
  }
  while (pos < size) { const len = Math.min(STREAM_CHUNK, size - pos)
    const chunk = Buffer.allocUnsafe(len)
    const { bytesRead } = await fh.read(chunk, 0, len, pos)
    if (bytesRead <= 0) break
    const body = chunk.subarray(0, bytesRead)
    const window = overlap.length > 0 ? Buffer.concat([overlap, body]) : body
    const base = pos - overlap.length
    const marks = []
    let scan = 0
    for (;;) { const idx = window.indexOf(LOG_MAGIC, scan)
      if (idx < 0) break
      marks.push(base + idx)
      scan = idx + LOG_MAGIC.length
    }
    let cursor = pos
    for (const mark of marks) { if (mark < pos) continue
      if (frameStart === null) { frameStart = mark; cursor = mark; continue }
      const takeFrom = cursor - pos
      const takeTo = mark - pos
      if (takeTo > takeFrom) { const sl = body.subarray(takeFrom, takeTo)
        parts.push(sl)
        partsLen += sl.length
      }
      flushFrame()
      frameStart = mark
      cursor = mark
    }
    if (frameStart !== null && cursor < pos + bytesRead) { const sl = body.subarray(cursor - pos)
      parts.push(sl)
      partsLen += sl.length
    }
    overlap = body.length >= LOG_MAGIC.length - 1
      ? Buffer.from(body.subarray(body.length - (LOG_MAGIC.length - 1)))
      : Buffer.from(body)
    pos += bytesRead
    if (Date.now() - startedAt > STREAM_BUDGET_MS) { aborted = true; break }
  }
  if (aborted) { return { verify: verifyOf(tailText), frames, scope: 'tail', text: tailText, events: eventsOf(tailText, 3), period: periodOf(headText || '') }
  }
  flushFrame()
  if (carryLine !== '') { verifyInto(state, carryLine)
    if (periodic.length < 160 && (carryLine.indexOf('"user/message"') >= 0 || carryLine.indexOf('"assistant/message"') >= 0)) periodic.push(carryLine.slice(0, 3000))
  }
  return { verify: state, frames, scope: 'whole', text: tailText, events: eventsOf(tailText, 3), period: periodOf((headText || '') + '\n' + periodic.join('\n')) }
}
async function verifyFromLogFile(fh, size) { const wanted = LOG_TAIL_TIERS[LOG_TAIL_TIERS.length - 1]
  const tail = await readTail(fh, size, wanted)
  const head = await readHead(fh, size)
  const headText = head.starts.length > 0
    ? decodeFrames(head.buf, head.starts, 0, Math.min(head.starts.length, 40))
    : ''
  const starts = tail.starts
  if (starts.length === 0) { return { verify: verifyOf(''), frames: 0, scope: tail.atStart ? 'whole' : 'tail', text: '', events: [], period: periodOf(headText) }
  }
  let text = ''
  let verify = verifyOf('')
  let frames = 0
  for (const tier of LOG_TAIL_TIERS) { frames = Math.min(tier, starts.length)
    text = decodeFrames(tail.buf, starts, starts.length - frames, starts.length)
    verify = verifyOf(text)
    if (verify.lastEnd !== '') break
    if (tail.atStart && frames >= starts.length) break
  }
  if (verify.lastEnd === '' && !tail.atStart) { return streamWhole(fh, size, text, headText)
  }
  if (verify.lastEnd === '' && tail.atStart && frames < starts.length) { text = decodeFrames(tail.buf, starts, 0, starts.length)
    verify = verifyOf(text)
    frames = starts.length
  }
  const scope = tail.atStart && frames >= starts.length ? 'whole' : 'tail'
  return { verify, frames, scope, text, events: eventsOf(text, 3), period: periodOf(headText + '\n' + text) }
}
export function verifyOf(text) { return verifyInto({ lastEnd: '', toolErrors: 0, toolTotal: 0, lastToolError: '' }, text)
}
function verifyInto(state, text) { let lastEnd = state.lastEnd
  let toolErrors = state.toolErrors
  let toolTotal = state.toolTotal
  let lastToolError = state.lastToolError
  for (const line of text.split('\n')) { if (line === '') continue
    if (line.includes('"turn/end"')) { try { const o = JSON.parse(line)
        const kind = o?.data?.reason?.kind
        if (typeof kind === 'string') lastEnd = kind
      } catch {}
    } else if (line.includes('"tool/result"')) { toolTotal += 1
      try { const o = JSON.parse(line)
        const err = o?.data?.error
        if (err !== null && err !== undefined) { toolErrors += 1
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
export function eventsOf(text, max) { const limit = typeof max === 'number' && max > 0 ? max : 3
	const out = []
	for (const line of text.split('\n')) { if (line === '') continue
		if (line.indexOf('"tool/call"') < 0 && line.indexOf('"tool/result"') < 0 && line.indexOf('"turn/end"') < 0) continue
		let o
		try { o = JSON.parse(line) } catch { continue }
		if (o === null || typeof o !== 'object') continue
		const t = typeof o.time === 'number' ? o.time : 0
		if (t === 0) continue
		const type = typeof o.type === 'string' ? o.type : ''
		const d = o.data !== null && typeof o.data === 'object' ? o.data : {}
		if (type === 'tool/call') { const name = typeof d.name === 'string' ? d.name : ''
			out.push({ t, kind: 'tool', text: name === '' ? '跑工具' : '跑 ' + name })
		} else if (type === 'tool/result') { const err = d.error
			if (err !== null && err !== undefined) { const code = typeof err.code === 'string' ? err.code : (typeof err.name === 'string' ? err.name : '出错')
				out.push({ t, kind: 'error', text: '工具报错 ' + code })
			}
		} else if (type === 'turn/end') { const kind = d.reason !== null && typeof d.reason === 'object' && typeof d.reason.kind === 'string' ? d.reason.kind : ''
			if (kind !== '') out.push({ t, kind: 'end', text: '这轮 ' + kind })
		}
	}
	return out.slice(-limit)
}
const PERIOD_RULES = [{ key: 'custom', re: /(每(?:两|二|半)(?:个)?(?:周|星期|月)|双周|每(?:隔)?\s*\d+\s*(?:天|日|小时|周|个?月)|每隔[一二三]?[天周月])/ }, { key: 'day', re: /(每天|每日|天天|按日|日更|日报|每日一[次更]|daily|every\s*day)/i }, { key: 'week', re: /(每周|每星期|每礼拜|周报|按周|weekly|every\s*week)/i }, { key: 'month', re: /(每月|每个月|月度|月报|按月|monthly|every\s*month)/i }, { key: 'quarter', re: /(每季|每季度|季报|按季|quarterly)/i }, { key: 'year', re: /(每年|年度|年报|按年|yearly|annually)/i }, ]
function messageTextOf(text) { const out = { user: '', assistant: '' }
  for (const line of text.split('\n')) { if (line === '') continue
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
    else if (Array.isArray(content)) { for (const part of content) { if (part === null || part === undefined || typeof part !== 'object') continue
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
function matchInfo(str, re) { if (str === '') return { n: 0, idx: -1, hit: '' }
  const flags = re.flags.indexOf('g') < 0 ? re.flags + 'g' : re.flags
  const g = new RegExp(re.source, flags)
  let n = 0
  let idx = -1
  let hit = ''
  let m
  while ((m = g.exec(str)) !== null) { if (idx < 0) { idx = m.index; hit = m[0] }
    n += 1
    if (n >= 3) break
    if (m[0] === '') g.lastIndex += 1
  }
  return { n, idx, hit }
}
export function periodOf(text) { if (typeof text !== 'string' || text === '') return null
  const parts = messageTextOf(text)
  let best = null
  for (const rule of PERIOD_RULES) { const u = matchInfo(parts.user, rule.re)
    const a = matchInfo(parts.assistant, rule.re)
    const score = u.n * 2 + a.n
    if (u.n === 0) continue
    if (score < 2) continue
    const idx = u.idx >= 0 ? u.idx : a.idx
    if (best === null || score > best.score || (score === best.score && idx >= 0 && idx < best.idx)) { const src = u.idx >= 0 ? parts.user : parts.assistant
      const at = u.idx >= 0 ? u.idx : a.idx
      const len = u.idx >= 0 ? u.hit.length : a.hit.length
      let s0 = at
      while (s0 > 0 && !/[。！？!?\n；;]/.test(src.charAt(s0 - 1))) s0 -= 1
      let s1 = at + len
      while (s1 < src.length && !/[。！？!?\n；;]/.test(src.charAt(s1))) s1 += 1
      if (s1 - s0 > 48) { s0 = Math.max(s0, at - 12)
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
export function gitInfoOf(cwd, fsSync) { if (typeof cwd !== 'string' || cwd === '') return null
  const fsx = fsSync ?? { statSync, readFileSync }
  const joinPath = (...parts) => parts.join('/').replace(/\/+/g, '/')
  const dotGit = joinPath(cwd, '.git')
  let kind
  try { const st = fsx.statSync(dotGit)
    kind = st.isDirectory() ? 'repo' : 'file'
  } catch { return null
  }
  if (kind === 'repo') { try { const head = fsx.readFileSync(joinPath(dotGit, 'HEAD'), 'utf8').trim()
      const m = /^ref:\s*refs\/heads\/(.+)$/.exec(head)
      if (m !== null) return { branch: m[1] }
      if (/^[0-9a-f]{40}$/.test(head)) return { branch: head.slice(0, 7) }
    } catch {}
    return null
  }
  try { const text = fsx.readFileSync(dotGit, 'utf8')
    const m = /gitdir:\s*(.+)/.exec(text)
    if (m === null) return null
    const gitdir = m[1].trim().replace(/\\/g, '/')
    const nameMatch = /worktrees\/([^/]+)$/.exec(gitdir)
    const out = {}
    if (nameMatch !== null) out.worktree = nameMatch[1]
    try { const head = fsx.readFileSync(joinPath(gitdir, 'HEAD'), 'utf8').trim()
      const hm = /^ref:\s*refs\/heads\/(.+)$/.exec(head)
      if (hm !== null) out.branch = hm[1]
      else if (/^[0-9a-f]{40}$/.test(head)) out.branch = head.slice(0, 7)
    } catch {}
    return Object.keys(out).length > 0 ? out : null
  } catch { return null
  }
}
async function scanLogs(homeDir, logMemo, only) { const root = join(homeDir, 'sessions')
  const result = {}
  const now = Date.now()
  let groups
  try { groups = await readdir(root, { withFileTypes: true })
  } catch { return result
  }
  const seen = new Set()
  const onlySet = only === undefined || only === null ? null : new Set()
  const dirToId = new Map()
  if (onlySet !== null) { for (const key of Object.keys(only)) { if (isSafeSegment(key) !== true) continue
      for (const name of idVariants(key)) { onlySet.add(name)
        if (dirToId.has(name) !== true) dirToId.set(name, key)
      }
    }
  }
  for (const group of groups) { if (!group.isDirectory()) continue
    const groupPath = join(root, group.name)
    let sessions
    try { sessions = await readdir(groupPath, { withFileTypes: true })
    } catch { continue
    }
    for (const s of sessions) { if (!s.isDirectory()) continue
      if (onlySet !== null && onlySet.has(s.name) !== true) continue
      const file = join(groupPath, s.name, 'session.v4.jsonl.zstd')
      let info
      try { info = await stat(file)
      } catch { continue
      }
      if (now - info.mtimeMs > LOG_FRESH_MS) continue
      seen.add(file)
      const publicId = dirToId.has(s.name) ? dirToId.get(s.name) : s.name
      const known = logMemo.get(file)
      if (known !== undefined && known.mtimeMs === info.mtimeMs && known.size === info.size) { result[publicId] = { verify: known.verify, events: known.events, period: known.period !== undefined ? known.period : null }
        continue
      }
      let verify
      let events = []
      let period = null
      let fh = null
      try { fh = await open(file, 'r')
        const got = await verifyFromLogFile(fh, info.size)
        verify = got.verify
        events = got.events !== undefined ? got.events : []
        period = got.period !== undefined ? got.period : null
      } catch { continue
      } finally { if (fh !== null) { try { await fh.close() } catch {} }
      }
      logMemo.set(file, { mtimeMs: info.mtimeMs, size: info.size, verify, events, period })
      result[publicId] = { verify, events, period }
    }
  }
  for (const key of [...logMemo.keys()]) if (!seen.has(key)) logMemo.delete(key)
  return result
}
async function collectFromServices(ctx) { const query = ctx.get('sessionQuery')
	const projections = ctx.get('sessionProjections')
	const cache = ctx.get('sessionProjectionCache')
	const sessions = ctx.get('sessions')
	if (query === undefined || projections === undefined ) return null
	if (typeof query.listSessions !== 'function') return null
	const records = await query.listSessions()
	if (!Array.isArray(records)) return null
	const result = {}
	for (const record of records) { const id = record?.header?.id
		if (typeof id !== 'string' || id === '') continue
		let block
		try { const live = typeof sessions?.get === 'function' ? sessions.get(id) : undefined
			block = live !== undefined && live !== null
				? projections.snapshot(live, KEYS)
				: projections.getProjectionsFromCache(record.header, KEYS)
		} catch { continue
		}
		const entry = entryOf(block?.values)
		if (Object.keys(entry).length > 0) result[id] = entry
	}
	return result
}
export const __internals = { bucketsOf, totalOf, entryOf, timelineBarOf, TL_TASKS_CAP, collectFromServices, verifyOf, verifyInto, gitInfoOf, KEYS, verifyFromLog, verifyFromLogFile, streamWhole, readTail, frameStarts, eventsOf, LOG_TAIL_TIERS, scanLogs, idVariants, isSafeSegment }
export async function scanCacheDir(dir, memo, budget = SCAN_FILES_READ_BUDGET) { let names
	try { names = await readdir(dir)
	} catch { return {}
	}
	const seen = new Set()
	const result = {}
	const rowsBuf = []
	for (const fileName of names) { if (!fileName.endsWith('.json')) continue
		const path = join(dir, fileName)
		let info
		try { info = await stat(path)
		} catch { continue
		}
		rowsBuf.push({ fileName, path, info })
	}
	rowsBuf.sort((a, b) => b.info.mtimeMs - a.info.mtimeMs)
	let reads = 0
	for (const it of rowsBuf) { const fileName = it.fileName
		const info = it.info
		seen.add(fileName)
		const known = memo.get(fileName)
		let entry = known !== undefined && known.mtimeMs === info.mtimeMs && known.size === info.size
			? known.entry
			: null
		if (entry === null && reads < budget) { reads += 1
			try { const doc = JSON.parse(await readFile(it.path, 'utf8'))
				const rows = doc?.record?.rows
				const values = {}
				if (rows !== null && typeof rows === 'object') { for (const key of KEYS) { const row = rows[key]
						if (row !== null && typeof row === 'object' && 'val' in row) values[key] = row.val
					}
				}
				entry = entryOf(values)
			} catch { entry = known?.entry ?? {}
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
export function apply(ctx) { const dir = join(home(), 'storages', 'session_projcache', 'sessions')
	const memo = new Map()
	const logMemo = new Map()
	const gitMemo = new Map()
	let running = null
	let cachedAt = 0
	let cachedBody = null
	let logScanAt = 0
	let logScanResult = {}
	async function scanFiles() { return scanCacheDir(dir, memo, SCAN_FILES_READ_BUDGET)
	}
	async function collect(forceFresh) { if (!forceFresh && cachedBody !== null && Date.now() - cachedAt < CACHE_TTL_MS) return cachedBody
		if (running !== null) return running
		running = (async () => { const heapMB = Math.round(process.memoryUsage().heapUsed / 1048576)
			const underPressure = heapMB >= LOG_SCAN_HEAP_GUARD_MB
			let sessions = null
			let source = 'services'
			try { sessions = await collectFromServices(ctx)
			} catch { sessions = null
			}
			if (sessions === null) { source = 'files'
				sessions = await scanFiles()
			} else { const ids = Object.keys(sessions)
				let missing = 0
				for (const id of ids) { const e = sessions[id]
					if (e.turnOpen === undefined && e.step === undefined && e.lastStepKind === undefined) missing += 1
				}
				if (missing > 0 && missing * 3 >= ids.length) { try { const fromFiles = await scanFiles()
						let patched = 0
						for (const [id, fileEntry] of Object.entries(fromFiles)) { const live = sessions[id]
							if (live === undefined) continue
							for (const [k, v] of Object.entries(fileEntry)) { if (live[k] === undefined) { live[k] = v
									patched += 1
								}
							}
						}
						if (patched > 0) source = 'services+files'
					} catch {}
				}
			}
			try { const scanNow = Date.now()
				const verified = underPressure
					? logScanResult
					: (scanNow - logScanAt >= LOG_SCAN_MIN_MS
						? await scanLogs(home(), logMemo, sessions)
						: logScanResult)
				if (!underPressure && scanNow - logScanAt >= LOG_SCAN_MIN_MS) { logScanAt = scanNow
					logScanResult = verified
				}
				let hit = 0
				for (const [id, v] of Object.entries(verified)) { const entry = sessions[id]
					if (entry === undefined) continue
					entry.verify = v.verify
					if (v.period !== undefined && v.period !== null) entry.period = v.period
					if (v.events !== undefined && v.events.length > 0) entry.events = v.events
					hit += 1
				}
				if (hit > 0) source = source + '+logs'
			} catch {}
			try { if (gitMemo.size > 200) gitMemo.clear()
				const nowGit = Date.now()
				let gitHit = 0
				for (const entry of Object.values(sessions)) { const cwd = entry.cwd
					if (typeof cwd !== 'string' || cwd === '') continue
					const cached = gitMemo.get(cwd)
					if (cached !== undefined && nowGit - cached.at < GIT_TTL_MS) { if (cached.info !== null) entry.git = cached.info
						continue
					}
					const info = gitInfoOf(cwd)
					gitMemo.set(cwd, { at: nowGit, info })
					if (info !== null) { entry.git = info
						gitHit += 1
					}
				}
				if (gitHit > 0) source = source + '+git'
			} catch {}
			cachedBody = { at: Date.now(), source, sessions }
			cachedAt = Date.now()
			return cachedBody
		})().finally(() => { running = null
		})
		return running
	}
	const handler = async (req, res) => { try { if (typeof req.url === 'string' && req.url.indexOf(ARCHIVE_ROUTE) === 0) { if (!sameOriginOk(req)) { res.writeHead(403, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
				res.end(JSON.stringify({ ok: false, error: 'cross-origin-forbidden' }))
				return
			}
			let registry
			try { registry = typeof ctx.get === 'function' ? ctx.get('workspaceRegistry') : undefined
			} catch (_) { registry = undefined
			}
			const hasArchive = registry !== undefined && registry !== null && typeof registry.archiveSession === 'function'
			const idsOf = () => { if (!hasArchive) return null
				try { const ids = registry.archivedSessionIds
					return Array.isArray(ids) ? ids.slice() : null
				} catch (_) { return null
				}
			}
			const itemsOf = async () => { const ids = idsOf()
				if (ids === null) return null
				return Promise.all(ids.map(async (id) => ({ id, title: await titleOfProjection(id) })))
			}
			let out
			if (req.method === 'GET') { out = hasArchive
					? { ok: true, available: true, ids: idsOf(), items: await itemsOf() }
					: { ok: true, available: false, ids: [], items: [], error: 'workspaceRegistry-unavailable' }
			} else if (req.method === 'POST') { let raw = ''
				await new Promise((resolve) => { req.on('data', (chunk) => { raw += chunk
						if (raw.length > 4096) raw = raw.slice(0, 4096)
					})
					req.on('end', resolve)
					req.on('error', resolve)
					req.on('close', resolve)
				})
				let action = ''
				let sessionId = ''
				try { const parsed = JSON.parse(raw === '' ? '{}' : raw)
					if (parsed !== null && typeof parsed === 'object') { if (typeof parsed.action === 'string') action = parsed.action
						if (typeof parsed.sessionId === 'string') sessionId = parsed.sessionId
					}
				} catch {  }
				if (!hasArchive) { out = { ok: false, error: 'workspaceRegistry-unavailable' }
				} else if (sessionId === '') { out = { ok: false, error: 'sessionId-required' }
				} else if (action === 'archive' || action === 'unarchive') { try { if (action === 'archive') await registry.archiveSession(sessionId)
						else await registry.unarchiveSession(sessionId)
						out = { ok: true, ids: idsOf(), items: await itemsOf() }
					} catch (error) { const code = error !== null && error !== undefined && typeof error.code === 'string' ? error.code : ''
						const rpc = error !== null && error !== undefined && error.rpcError !== null && typeof error.rpcError === 'object'
							? error.rpcError : null
						const code2 = rpc !== null && typeof rpc.code === 'string' ? rpc.code : ''
						out = { ok: false, error: code !== '' ? code : (code2 !== '' ? code2 : 'archive-failed'), message: String(error && error.message ? error.message : error), }
					}
				} else { out = { ok: false, error: 'action-unknown' }
				}
				cachedBody = null
				cachedAt = 0
			} else { res.writeHead(405, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
				res.end(JSON.stringify({ ok: false, error: 'method-not-allowed' }))
				return
			}
			const body = JSON.stringify(out)
			res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'content-length': Buffer.byteLength(body), })
			res.end(body)
			return
		}
		if (typeof req.url === 'string' && req.url.indexOf(TRASH_ROUTE) === 0) { if (!sameOriginOk(req)) { res.writeHead(403, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
				res.end(JSON.stringify({ ok: false, error: 'cross-origin-forbidden' }))
				return
			}
			let out
			if (req.method === 'GET') { out = { ok: true, items: await trashList(), dir: trashRoot() }
			} else if (req.method === 'POST') { let raw = ''
				await new Promise((resolve) => { req.on('data', (chunk) => { raw += chunk
						if (raw.length > 4096) raw = raw.slice(0, 4096)
					})
					req.on('end', resolve)
					req.on('error', resolve)
					req.on('close', resolve)
				})
				let action = ''
				let sessionId = ''
				try { const parsed = JSON.parse(raw === '' ? '{}' : raw)
					if (parsed !== null && typeof parsed === 'object') { if (typeof parsed.action === 'string') action = parsed.action
						if (typeof parsed.sessionId === 'string') sessionId = parsed.sessionId
					}
				} catch {  }
				if (sessionId === '') { out = { ok: false, error: 'sessionId-required' }
				} else if (action === 'trash') { try { out = await trashOne(sessionId, ctx)
					} catch (error) { out = { ok: false, error: 'trash-failed', message: String(error && error.message ? error.message : error) }
					}
				} else if (action === 'restore') { try { out = await restoreOne(sessionId)
					} catch (error) { out = { ok: false, error: 'restore-failed', message: String(error && error.message ? error.message : error) }
					}
				} else { out = { ok: false, error: 'action-unknown' }
				}
				cachedBody = null
				cachedAt = 0
				if (out.ok === true) out.items = await trashList()
			} else { res.writeHead(405, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
				res.end(JSON.stringify({ ok: false, error: 'method-not-allowed' }))
				return
			}
			const body = JSON.stringify(out)
			res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'content-length': Buffer.byteLength(body), })
			res.end(body)
			return
		}
		if (typeof req.url === 'string' && req.url.indexOf('/plugin/dsh-pitwall/cancel') === 0) { if (req.method !== 'POST') { res.writeHead(405, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
				res.end(JSON.stringify({ ok: false, error: 'method-not-allowed' }))
				return
			}
			const originHdr = typeof req.headers.origin === 'string' ? req.headers.origin : ''
			const hostHdr = typeof req.headers.host === 'string' ? req.headers.host : ''
			if (originHdr !== '') { let sameOrigin = false
				try { sameOrigin = new URL(originHdr).host === hostHdr
				} catch (_) { sameOrigin = false
				}
				if (!sameOrigin) { res.writeHead(403, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
					res.end(JSON.stringify({ ok: false, error: 'cross-origin-forbidden' }))
					return
				}
			}
			let raw = ''
			await new Promise((resolve) => { req.on('data', (chunk) => { raw += chunk
					if (raw.length > 4096) raw = raw.slice(0, 4096)
				})
				req.on('end', resolve)
				req.on('error', resolve)
				req.on('close', resolve)
			})
			let sessionId = ''
			try { const parsed = JSON.parse(raw === '' ? '{}' : raw)
				if (parsed !== null && typeof parsed === 'object' && typeof parsed.sessionId === 'string') sessionId = parsed.sessionId
			} catch (_) {  }
			let out
			if (sessionId === '') { out = { ok: false, error: 'sessionId-required' }
			} else { let sc
				try { sc = typeof ctx.get === 'function' ? ctx.get('sessionController') : undefined
				} catch (_) { sc = undefined
				}
				if (sc === undefined || sc === null || typeof sc.cancel !== 'function') { out = { ok: false, error: 'sessionController-unavailable' }
				} else { try { const r = await sc.cancel({ sessionId })
						out = { ok: true, accepted: r !== null && r !== undefined && r.accepted === true }
					} catch (error) { const code = error !== null && error !== undefined && typeof error.code === 'string' ? error.code : ''
						out = { ok: false, error: code === '' ? 'cancel-failed' : code, message: String(error && error.message ? error.message : error) }
					}
				}
			}
			const body = JSON.stringify(out)
			res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'content-length': Buffer.byteLength(body), })
			res.end(body)
			return
		}
			const fresh = typeof req.url === 'string' && /[?&]fresh=1(&|$)/.test(req.url)
			const payload = await collect(fresh)
			const totals = {}
			for (const [id, entry] of Object.entries(payload.sessions)) { if (typeof entry.total === 'number') totals[id] = entry.total
			}
			let canCancel = false
			try { const scProbe = typeof ctx.get === 'function' ? ctx.get('sessionController') : undefined
				canCancel = scProbe !== undefined && scProbe !== null && typeof scProbe.cancel === 'function'
			} catch (_) { canCancel = false
			}
			let canArchive = false
			let archivedList = []
			try { const wsProbe = typeof ctx.get === 'function' ? ctx.get('workspaceRegistry') : undefined
				canArchive = wsProbe !== undefined && wsProbe !== null && typeof wsProbe.archiveSession === 'function'
				if (canArchive) { const ids = wsProbe.archivedSessionIds
					if (Array.isArray(ids)) archivedList = ids.slice()
				}
			} catch (_) { canArchive = false
				archivedList = []
			}
			const body = JSON.stringify({ at: payload.at, source: payload.source, build: HOST_BUILD, codeHash: SELF_HASH, clientHash: CLIENT_HASH, codeHashError: SELF_HASH === null ? 'self-hash-unavailable' : null, features: { cancel: canCancel, archive: canArchive }, archived: archivedList, sessions: payload.sessions, totals, })
			res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'content-length': Buffer.byteLength(body), })
			res.end(body)
		} catch (error) { res.writeHead(500, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
			res.end(JSON.stringify({ at: Date.now(), source: 'error', sessions: {}, totals: {}, error: String(error?.message ?? error), }))
		}
	}
	ctx.effect(() => { const disposers = ROUTES.map((path) => ctx.webServer.register({ kind: 'exact', path, handler }))
			return () => { for (const dispose of disposers) { try { if (typeof dispose === 'function') dispose()
					} catch {}
				}
			}
		}, 'dsh-pitwall: session state routes', )
	ctx.inject(['sessionController'], (c) => { const dispose = c.webServer.register({ kind: 'exact', path: CANCEL_ROUTE, handler })
		return () => { try { if (typeof dispose === 'function') dispose()
			} catch {}
		}
	})
}