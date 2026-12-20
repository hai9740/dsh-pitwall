# R223 — 「一键已完成」按钮归位到组头同一行（第 223 轮，先生）

来源：先生「一键已完成的按钮放的位置不对，重新调整到合理的地方。」

## 原来哪里不对

R222 把 `gack` 作为 grouped 的独立项放在 group 后面 → 它按普通 block 流排成 **组头下方单独一行**
（344 宽下：group y=140..159 高 19，gack y=164..181 高 17）——像多出一条按钮，看着和「✦ 已达成」组不是一家。

## 改成什么

**同一颗 button，同一行，靠右。** 只改 CSS，不动 DOM 结构、不包 wrapper、不加节点：

```
.${PREFIX}-gack{all:unset;box-sizing:border-box;display:block;width:max-content;margin:-19px 8px 1px auto;...}
```

- `display:block; width:max-content; margin-left:auto` → 块级但只占内容宽、贴右（距右 8px，与组头 padding 对齐）。
- `margin-top:-19px` → 正好提回组头那一行（组头高度 19px）。
- 实测（760×700，biotech/full）：group 140..159，gack 140..157（垂直中心 148.5 vs 149.5）；
  gack 右缘 391 = 组头右缘 399 − 8；gack.left 332 > glabel.right 148（不压文字）；group 仍 19px 高，下一行不变。
- skin none / deepseek 下同样 19px，几何一致。

## 验证

新增 `test/gack-pos-r223.mjs` 8 条（PORT 9175）：负 margin 源码形状、同一行（垂直中心在 19px 带内）、靠右、
不压「已达成」文字、组头没变高、下一行没多空一行、移位后点击仍能清空已达成组。
