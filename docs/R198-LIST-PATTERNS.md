# R198 — 对话列表对标（第 198 轮，先生）

> 来源：先生转来「插件管理对话」对 dsh-pitwall 的差评——「会话看板列表功能简陋，对比其它 harness
> 的对话列表，像原始社会」。审计口径（原话）：
> 「客户端 6.0MB，34 rAF、22 个定时器、22 个观察器、1169 个动画，并且 immediately:true 开机即挂」

## 对标到的东西

| 来源 | 对话列表做法 |
|---|---|
| OpenAI Codex CLI / `codex resume` | 会话 picker 输入即搜；上下键 + Enter；会话行带更新时间；Esc 返回 |
| OpenCode | 日期分段 Today / Yesterday / …；搜索 150ms debounce、limit 30；Ctrl+E 展开预览；排序 Created/Updated；PageUp/PageDown/Home/End |
| Claude Code（docs/en/sessions） | session picker 支持 ↑↓/Enter/Space 预览/Ctrl+R rename；输入即搜；行标签 名字>AI标题>summary>first prompt |

## 本轮采纳（低风险、不做大改版）

1. **多词 AND 搜索** — 搜索词按空白分词，每个词都要命中（标题/目录/会话ID/分支/工作树任一字段），
   单词行为不变。`buildRows`（client.js 6152 起）的搜索块与 `highlightTitle` 同口径。
2. **多词命中高亮** — `highlightTitle` 改为对每个词分别标 `<mark class="dsh-pitwall-hit">`，
   重叠区间合并后再切段；标题之外的字段提示（hlKey）同口径。
3. **PageUp / PageDown 整屏翻页** — `onListKeyDown` 新增：按 `bodyEl.current.clientHeight / 行高`
   算当前视口能显示的行数（减一行重叠）整屏移动 `focusId`，并 `scrollIntoView({block:'nearest'})`；
   KEYS 速查浮层新增「PgUp PgDn 整屏翻页（PageUp / PageDown）」。

## 未采纳（留给下一轮）

- 日期小标（date group）——需要按 createdAt 分组，样本里没有 createdAt 的可靠来源
- Ctrl+E 行内事件预览——需要 Row 加 peekId 与 layout，改动面大
- 排序切换 sortMode（recent）——与 R197「自动排序」冲突，需另评

## 验证

`node test/list-r198.mjs`：7 项全过（单词 2 条 → 多词 AND 1 条、两词各一个 mark、
Tab 首行、PageDown 跨行+滚动、PageUp 回第一行）。

`docs/SKIN-BIOTECH.md` 的测试清单由 `tools/gen-test-table.mjs` 自动生成（本轮加 `list-r198` 一行）。
