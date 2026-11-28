---
title: "UI-UX 设计 Tips"
uuid: "01a22228-a33c-7d41-8c56-1f73b572eabc"
description: "做界面时定下的规则，一条一条记：每条是一句可以直接照做的指令，配并排的对比图说明为什么这样做。"
date: 2026-11-28
role: topic
tags: ["设计", "前端"]
aliases: ["UI UX Notes", "UIUX 笔记", "界面设计笔记"]
---

<!-- synced:obsidian source="3 永久/UI-UX 设计 Tips.md" -->

## 深色和浅色模式要分别调整字重

同一个字体、同一个字重，在深色和浅色模式下看起来粗细不一样。两种模式的字重要分别调整，让文字在视觉上一样粗。

理由：

1. 亮的形状在暗背景上会向外晕开，看起来比实际大；暗的形状在亮背景上则被周围的亮光吃掉一点。所以深色底上的浅色笔画显得粗，浅色底上的深色笔画显得细。
2. 屏幕上字的边缘是一圈半透明的过渡像素。这圈像素在深色底上是发亮的，会被算进笔画里；在浅色底上是发灰的，容易被忽略。

调多少没有固定的值，取决于字体、字号和屏幕，要把两种模式并排放着调。

例子：Better-Me 里浅色用 300，深色用 260。

相同字重：深色那张的字更粗。

| 浅色 300 | 深色 300 |
| --- | --- |
| ![浅色模式，字重 300](/images/obsidian/UI-UX%20%E8%AE%BE%E8%AE%A1%20Tips/uiux-weight-light-300-fb3896.png) | ![深色模式，字重 300](/images/obsidian/UI-UX%20%E8%AE%BE%E8%AE%A1%20Tips/uiux-weight-dark-300-637c9d.png) |

调整之后：两边粗细接近。

| 浅色 300 | 深色 260 |
| --- | --- |
| ![浅色模式，字重 300](/images/obsidian/UI-UX%20%E8%AE%BE%E8%AE%A1%20Tips/uiux-weight-light-300-fb3896.png) | ![深色模式，字重 260](/images/obsidian/UI-UX%20%E8%AE%BE%E8%AE%A1%20Tips/uiux-weight-dark-260-8487b8.png) |
