# R225 — 鲸鱼标可以保留（第 225 轮，先生）

来源：先生 18:03「鲸鱼标可以保留」。

R224 把深海皮肤旧 `::before` 里的鲸鱼水印（`data:image/svg+xml;base64,...` 24×24 鲸鱼 path）连同亮面一起删了。按先生的话恢复：

- 原鲸鱼 data SVG 原样放回 `data-skin="deepseek"` 卡面/rail 的 `::before`：`right -10px bottom -6px/120px 120px no-repeat`（原尺寸位置）。
- 配色跟新主题：fill `#8FA3FF`→`#7AAAFF`（--dsw-alias-link），fill-opacity `.10`→`.18`（外层 opacity .55，等效约 .10）。
- 与 1px link 蓝顶边水线并存（同一 background 多图层：`url(...), linear-gradient(...) top/100% 1px`）。
- 浅色同样保留：968 行也带 whale，删掉上一轮 985 的 display:none。

验证：`test/whale-back-r225.mjs` 5 条（源有 whale/无旧声呐环、fill 新蓝 .18、深色同时有 whale+水线、浅色有 whale）；`dsh-official-r224` 17 条更新后仍全过。
- 窄条（rail）不画 whale（44px 窄条会把 120px 鲸鱼裁成一团 → skin-contrast「窄条不再裁 210px 鲸鱼」）：rail ::before 保持 display:none，但 background 留同名 gradient-only（`linear-gradient(90deg,...var(--dsw-alias-link,#7AAAFF)...)`），保住「窄条仍有蓝色渐变底」。
