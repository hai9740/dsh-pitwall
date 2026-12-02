// 零依赖 zip 读取器 —— 只做一件事：把包里的**真实字节**取出来。
//
// 为什么要自己写（第 140 轮，工程十二审遗留）：
//   `check-delivery.mjs` 第 5 项叫「回退包与当前一致」，但它读的是 sidecar
//   （`会话看板-源码备份-XXXX.sha256`），拿 sidecar 里的 hash 跟**树上的文件**比。
//   而 sidecar 正是打包时从树上算出来的 —— 它必然一致，这条断言永真。
//   工程十二审的原话：
//     「把包内 client.js 换成 BUILD = '2026-11-30.46' 的旧版，sidecar 不动 →
//       ✓ 包内有 client.js / 交付物功能自检：15 项全过 ✅ exit=0
//       回退包是坏掉时**唯一**能用的东西，而它可以整份是旧版、15 项全绿。」
//   根因：全仓没有一行代码读过 zip 里的字节。
//
// 为什么不复用 功能自检脚本.mjs 里那套 PowerShell ZipFile：
//   那套每次读一个条目就起一个 powershell 进程（约 300~800ms），
//   16 个文件 = 十几次进程启动；而且要拼字符串进 -Command，路径带中文/引号就炸。
//   纯 JS 解析中央目录是一次读盘 + 内存 inflate，几十毫秒，且没有注入面。
//
// 只用 Node 内置 zlib，不引第三方。

import fs from 'node:fs'
import zlib from 'node:zlib'

const SIG_EOCD = 0x06054b50
const SIG_CEN = 0x02014b50
const SIG_LOC = 0x04034b50

/** 统一成正斜杠：Compress-Archive 在部分 PowerShell 版本下写反斜杠。 */
const norm = (s) => s.replace(/\\/g, '/')

/**
 * 读 zip 的中央目录，返回条目索引（不解压）。
 * @returns {{name:string, method:number, compSize:number, size:number, localOffset:number}[]}
 */
export function listEntries(zipPath) {
  const buf = fs.readFileSync(zipPath)

  // EOCD 在文件尾，注释最长 65535 字节 → 从尾部往前扫 64KB + 22
  const maxBack = Math.min(buf.length, 0xffff + 22)
  let eocd = -1
  for (let i = buf.length - 22; i >= buf.length - maxBack && i >= 0; i -= 1) {
    if (buf.readUInt32LE(i) === SIG_EOCD) { eocd = i; break }
  }
  if (eocd < 0) throw new Error('不是合法 zip：找不到 EOCD 签名（文件可能被截断）')

  const total = buf.readUInt16LE(eocd + 10)
  const cenOff = buf.readUInt32LE(eocd + 16)
  if (cenOff === 0xffffffff) throw new Error('不支持 ZIP64 中央目录偏移')
  if (cenOff >= buf.length) throw new Error('中央目录偏移越界（' + cenOff + ' >= ' + buf.length + '）')

  const out = []
  let p = cenOff
  for (let k = 0; k < total; k += 1) {
    if (p + 46 > buf.length) throw new Error('中央目录第 ' + k + ' 条越界')
    if (buf.readUInt32LE(p) !== SIG_CEN) throw new Error('中央目录第 ' + k + ' 条签名错（' + buf.readUInt32LE(p).toString(16) + '）')
    const method = buf.readUInt16LE(p + 10)
    const compSize = buf.readUInt32LE(p + 20)
    const size = buf.readUInt32LE(p + 24)
    const nameLen = buf.readUInt16LE(p + 28)
    const extraLen = buf.readUInt16LE(p + 30)
    const cmtLen = buf.readUInt16LE(p + 32)
    const localOffset = buf.readUInt32LE(p + 42)
    const name = norm(buf.toString('utf8', p + 46, p + 46 + nameLen))
    out.push({ name, method, compSize, size, localOffset })
    p += 46 + nameLen + extraLen + cmtLen
  }
  return out
}

/**
 * 取单个条目的原始字节。目录条目（名字以 / 结尾）返回空 Buffer。
 * @returns {Buffer}
 */
export function readEntry(zipPath, entryName) {
  const buf = fs.readFileSync(zipPath)
  const want = norm(entryName)
  const entries = listEntries(zipPath)
  const e = entries.find((x) => x.name === want)
  if (e === undefined) throw new Error('包里没有条目：' + entryName)
  if (e.name.endsWith('/')) return Buffer.alloc(0)
  if (e.method !== 0 && e.method !== 8) throw new Error('不支持的压缩方式 ' + e.method + '（' + entryName + '）')

  // 本地头的文件名/扩展区长度可能与中央目录不同（历史上确实会），必须重读
  const lo = e.localOffset
  if (lo + 30 > buf.length) throw new Error('本地头越界：' + entryName)
  if (buf.readUInt32LE(lo) !== SIG_LOC) throw new Error('本地头签名错：' + entryName)
  const lNameLen = buf.readUInt16LE(lo + 26)
  const lExtraLen = buf.readUInt16LE(lo + 28)
  const dataStart = lo + 30 + lNameLen + lExtraLen
  const dataEnd = dataStart + e.compSize
  if (dataEnd > buf.length) throw new Error('条目数据越界：' + entryName)

  const raw = buf.subarray(dataStart, dataEnd)
  if (e.method === 0) return Buffer.from(raw)
  return zlib.inflateRawSync(raw)
}

/** 一次性把 zip 全解到内存：{ 名字 → Buffer }。包不大（<1MB）时最省事。 */
export function readAll(zipPath) {
  const map = new Map()
  const buf = fs.readFileSync(zipPath)
  for (const e of listEntries(zipPath)) {
    if (e.name.endsWith('/')) continue
    if (e.method !== 0 && e.method !== 8) continue
    const lo = e.localOffset
    if (lo + 30 > buf.length || buf.readUInt32LE(lo) !== SIG_LOC) continue
    const dataStart = lo + 30 + buf.readUInt16LE(lo + 26) + buf.readUInt16LE(lo + 28)
    const raw = buf.subarray(dataStart, dataStart + e.compSize)
    try {
      map.set(e.name, e.method === 0 ? Buffer.from(raw) : zlib.inflateRawSync(raw))
    } catch (err) { /* 单个条目坏了不该拖垮整次比对，交给调用方按缺失处理 */ }
  }
  return map
}
