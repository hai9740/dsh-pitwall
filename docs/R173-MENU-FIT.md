# R173 右键菜单完整显示

## 先生看到的现象

2026-12-11 截图：在会话行上右键，菜单从行中间弹出，到「管理」就被窗口底边截断，下面的「移入回收站 / 归档」点不到。原话：**「修复右键不能显示全的问题。」**

## 根因

`.dsh-pitwall-menu` 只有 `min-width:132px`，没有高度约束；定位直接用 `event.clientX/clientY`。菜单随功能增长到 17 项（周期标签 6 格 + 复制 4 条 + 管理 + 归档），从靠下的行弹出时必然越过窗口底边。表头菜单同样，只是项少一点。

## 修法（两道保险）

1. **CSS 兜底**：`max-height: calc(100vh - 16px)` + `overflow-y:auto` + `overscroll-behavior:contain`。
2. **打开前量一次**：`useLayoutEffect([menu])` 读 `offsetHeight/offsetWidth`，把 `top` 夹在 `8 .. vh-h-8`、`left` 夹在 `8 .. vw-w-8`，并设 `style.maxHeight = max(180, vh-16)`。行菜单与表头菜单挂同一个 `menuRef`。

窗口矮到实在放不下时菜单自己滚动 —— 宁可滚，不丢项。

## 判据（`test/menu-fit.mjs`，9 条）

- 760×420 矮视口，右键第 4 行：菜单 `top=8 bottom=412`（视口 420），左右也在视口内。
- 内容 479px > 框 402px → 菜单可滚；滚到底最后一项「移入回收站」完整落在框内，`scrollTop=77`。
- 表头菜单同样 `top=8 bottom=412`，21 项。
- 变异验证：把 `menuRef.current` 改成 `null`（等价于没修）→ A2/B1 红，`top=120 bottom=524`，有判别力。

## 教训

「菜单超出屏幕」不能靠读 CSS 判断，必须真开一次量矩形；且要覆盖**行菜单**与**表头菜单**两个渲染分支，只修一个等于没修。
