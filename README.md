# me

个人小站：学习笔记 + 项目记录。
线上地址：<https://ekko-oh.github.io>

用 [Astro](https://astro.build) 构建，纯静态，托管在 GitHub Pages。
写笔记就是往 `src/content/notes/` 里丢 Markdown 文件，`git push` 之后大约一分钟自动上线。

## 本地开发

```sh
npm install
npm run dev     # http://localhost:4321
```

Astro 自带后台模式，适合挂着预览：

```sh
astro dev --background   # 后台启动
astro dev status         # 看状态
astro dev logs           # 看日志
astro dev stop           # 停止
```

其他命令：

```sh
npm run build    # 构建到 dist/
npm run preview  # 预览构建产物
```

## 加一篇笔记

正式流程：**写在 Obsidian，再同步到博客**。`src/content/notes/` 是发布副本，不建议长期在两处同时改。

> 懒人流程：对 Agent 说「我要写篇博客」，它用 `.agents/skills/blog/` 里的 `blog` skill 建草稿、补标签、同步、建双链并发布。
> 下面的手动步骤仍然有效，只是不用自己记。

### 从 Obsidian 同步

在笔记 frontmatter 里加发布属性：

```yaml
---
publish: true
blog_slug: 语言模型问题定义和架构   # 选填：博客文件名/网址；不写就用标题
blog_tags: [语言模型, 架构]        # 选填：博客标签
blog_description: 一句话摘要        # 选填
blog_order: 0                    # 选填：同组阅读顺序，总览一般 0
agent: false                     # 选填：true 表示 Agent 整理，会放进单独的 Agent 区
---
```

然后运行：

```sh
npm run sync
```

默认读取 `~/i/Obsidian-Cloud/卡片盒`；换路径用环境变量：

```sh
OBSIDIAN_DIR="/path/to/卡片盒" npm run sync
```

脚本会：

| 层级 | vault 里放哪 |
| --- | --- |
| 总览 / 地图 | `4 结构`（一个系列一篇，负责阅读顺序和链接） |
| 专题 | `3 永久`（一个概念一篇） |
| 模型 | `3 永久`（具体架构的实例和比较） |

> `LLM 总览` 已挪到 `4 结构`，和专题在 `3 永久` 分开。

- `创建` → `date`，`更新` → `updated`
- 标题 / `type` → `role`（`overview` / `topic` / `model`）
- `blog_order` → `order`，决定同组里的阅读顺序（不写就按日期倒序）
- `agent: true` → `source: agent`，放进「Agent 整理」区，不混入个人笔记
  Agent 材料不进入个人笔记的反向链接和标签页；图谱页默认把全部文章画在一起，Agent 用琥珀色虚线标出，也可以勾选「只看我的笔记」隐藏。
- 把 `assets/` 里的图片复制到 `public/images/obsidian/<笔记>/`，并改写正文路径
- `[[#小节]]` → 同页锚点，`[[其他笔记]]` 保留给双链插件
- 去掉正文里与标题重复的 H1
- 给生成文件加 `<!-- synced:obsidian ... -->` 标记；取消 `publish` 后下次同步会删除副本

`src/content/notes/` 里带这个 marker 的文件不要手改，下次同步会覆盖。同步状态记在 `.obsidian-sync.json`（已忽略，可重新生成）。

同步后把 `src/content/notes/` 和 `public/images/obsidian/` 一起提交；GitHub Actions 上不需要 vault。

> 仓库里已有的 7 篇演示文章已标记为 `source: agent`，归到「Agent 整理」区；vault 里同名的个人笔记发布后会覆盖它们，并回到总览 / 专题 / 模型。

> 目前只处理 `assets/` 里的普通图片（PNG/JPG/SVG 等）；Excalidraw、Canvas 这类画布先导出成图片再嵌入笔记。

### Mermaid 架构图

笔记里的 mermaid 代码块会由客户端按需加载 Mermaid 渲染，支持深浅色切换重绘；没有 Mermaid 的页面不会加载 mermaid 本体。

### 直接写 `src/content/notes`（临时/演示）

也可以直接放 `.md` 文件，适合临时页面或还没进 Obsidian 的草稿。**文件名去掉扩展名就是网址**：

| 文件名 | 网址 |
| --- | --- |
| `git-basics.md` | `/notes/git-basics/` |
| `数学归纳法.md` | `/notes/数学归纳法/` |
| `os/memory.md` | `/notes/os/memory/` |

中文和子目录都可以。想让网址和文件名不一致，写 `slug: 自定义地址`。

### frontmatter

```yaml
---
title: 标题                      # 必填
description: 一句话摘要            # 选填，显示在列表页
date: 2026-09-25                 # 必填，列表按它倒序排
updated: 2026-10-01              # 选填
tags: [操作系统, 内存]             # 选填，会生成 /tags/ 页面
draft: true                      # 选填，草稿只在本地可见
role: topic                      # 选填：overview 总览 / topic 专题 / model 模型
source: human                    # 选填：human 自己写 / agent 整理
order: 1                         # 选填：同组阅读顺序
aliases: [别名一, 别名二]          # 选填，[[别名]] 也能链过来
---
```

字段缺失或类型写错会**在构建时报错**，不会静默漏掉一篇笔记。

### 双链、反向链接和知识图谱

`src/plugins/remark-obsidian.mjs` 处理两种语法：

- `[[某篇笔记]]`、`[[某篇笔记|显示文字]]`、`[[某篇笔记#小节]]` → 指向那篇笔记的链接
- `> [!note] 标题` callout → 带配色的提示块，见 `src/styles/prose.css` 里的 `[data-callout=...]`

双链的解析规则在 `src/lib/wikilinks.mjs`，按这个顺序找目标：

1. 完整路径（`os/memory`，可带子目录）
2. 文件名
3. `title`（所以 `[[Softmax 与采样]]` 能找到 `Softmax与采样.md`）
4. `slug`
5. `aliases`

找不到时链接仍然会生成，但加 `.wikilink-missing`（虚线下划线 + 悬停提示），不会静默变成一个死链。裸 HTML 块（比如总览里的 `.book-map`）里的 `[[双链]]` 也会被处理。

每篇笔记页脚会自动出现两块内容：

- **链接到这里**：所有链到这篇的笔记（反向链接）
- **从这里出发**：这篇链到的笔记

数据来自 `src/lib/notes.ts` 的 `getNoteGraph()`，它读 Markdown 原文（跳过代码块），所以 `[[双链]]` 和 `/notes/...` 两种写法都算。同一份数据也喂给 `/graph/` 的力导向图：节点大小按连接数（工具栏滑杆可调），悬停高亮邻居，点击选中并列出所有相连节点（双击或面板按钮打开笔记），支持拖动、滚轮缩放和搜索。实心圆点是个人笔记，空心圆点是 Agent 材料，可勾选「只看我的笔记」隐藏 Agent。图谱的客户端逻辑在 `src/scripts/note-graph.js`，不依赖第三方库。

`role` 只影响展示（徽标和图谱配色），不参与链接解析：

| role | 含义 | 图谱颜色 |
| --- | --- | --- |
| `overview` | 主线 | 蓝（accent） |
| `topic` | 专题 | 灰 |
| `model` | 具体模型 | 青 |

直接写 `src/content/notes` 时需要手动处理的两处：

1. **图片**：把图片放进 `public/images/`，正文写 `![说明](/images/图片.png)`。从 Obsidian 同步时不用管这一步，脚本会自动复制 `assets/` 并改写路径。
   - **独占一段的图片会自动居中**，`![]()` 和裸 `<img>` 两种写法都覆盖；夹在句子中间的图仍保持行内，不会把段落切断
   - **Obsidian 的缩放必须保留**：markdown 的图片语法表达不了缩放，所以带 `style="zoom:67%;"` 的图片
     要保持 `<img src="/images/x.png" alt="…" style="zoom:67%;" />` 这种裸 HTML 写法，
     **别顺手改成 `![]()`** —— 那样缩放就丢了（这个坑踩过一次）
2. **嵌入**：`![[另一篇笔记]]` 不会真的嵌入内容，只会变成指向那篇笔记的链接；`![[图片.png]]` 在同步时会被转成真正的图片，直接写博客时则会显示成一行附件提示。

## 深浅色主题

页头右上角的按钮手动切换，选择记在 `localStorage.theme` 里。

| 情况 | 行为 |
| --- | --- |
| 没手动选过 | 跟随系统，系统切换时页面实时跟着变 |
| 手动选过 | 一直用你选的，不再受系统影响 |

实现上有两处要注意，改的时候别踩：

1. 主题写在 `<html data-theme="light|dark">` 上，CSS 用的是 `:root[data-theme='dark']`，
   **不是** `@media (prefers-color-scheme: dark)`。代码高亮的双主题切换也在那套选择器里。
2. 决定主题的内联脚本必须留在 `<head>` 里、并且放在 `<meta name="theme-color">` 之后，
   否则首屏会闪一下颜色（脚本找不到那个 meta 就没法更新浏览器地址栏配色）。

按钮本身在 `src/components/ThemeToggle.astro`，只有图标和 DOM，逻辑都在 `BaseLayout.astro` 的内联脚本里。

## 图标（astro-icon）

图标用 [astro-icon](https://github.com/natemoo-re/astro-icon)，图标集是 [Remix Icon](https://remixicon.com)，全站只用 `*-line` 线性款（和 antfu.me 同一套），保持粗细一致。

```astro
---
import { Icon } from 'astro-icon/components';
---

<Icon name="ri:moon-line" class="icon-moon" />
<Icon name="ri:sun-line" size={20} />
```

- 图标在**构建期内联成 `<svg>`**（同一页重复出现时用 `<symbol>` + `<use>` 复用），不是图标字体、也不是 CSS 背景图。
- Remix 的图标是 `fill="currentColor"`，所以颜色自动跟着文字颜色走，**主题切换不用为图标做任何额外处理**。
- 图标名去 <https://icones.js.org> 查（选 Remix Icon 集合，名字以 `-line` 结尾）。
- 尺寸默认 `1em`（跟字号走），也可以传 `size={20}` 或用 CSS 定宽高 —— 主题按钮里就是用 CSS 固定成 16px 的。
- 换/加图标集：装对应的 `@iconify-json/<集合名>`（如 `@iconify-json/tabler`），用法变成 `<Icon name="tabler:xxx" />`。

### 放自己的 SVG

把 `.svg` 丢进 `src/icons/`，用 `<Icon name="local:文件名" />` 引用（不带扩展名，支持子目录）。
astro-icon 会用 svgo 自动优化；单色图标会被改写成 `currentColor` 以跟随主题，多色图标保留原样。

> `src/icons/` 这个目录要存在 —— astro-icon 启动时会去扫描它，目录不存在会在日志里报一条 `Failed to load icons from "src/icons"` 的警告。里面目前只有一个 `.gitkeep`。

`astro.config.mjs` 里就是裸的 `icon()`，不需要配 `include`：那个选项是给 `output: 'server'` / `'hybrid'` 控制服务端打包体积用的，本站是静态输出。

## 站点配置

| 想改什么 | 改哪里 |
| --- | --- |
| 站名、作者、简介、导航 | `src/site.config.ts` |
| 配色（浅色 + 深色） | `src/styles/tokens.css` 的 CSS 变量（`:root` 和 `:root[data-theme='dark']` 两块） |
| 正文列宽 / 左右留白 | 同上，改 `--maxw`（默认 46rem）和 `--gutter`（默认 1.25rem） |
| 域名 | `astro.config.mjs` 的 `site` |
| 关于页 | `src/pages/about.astro` |
| 图标 | `public/favicon.svg` |
| 主题切换按钮 | `src/components/ThemeToggle.astro` |

## 目录结构

```text
src/
├── content.config.ts        # 笔记集合的 schema（frontmatter 字段定义）
├── content/notes/           # ← 发布副本（同步生成 + 手写草稿）
├── icons/                   # 自己的 SVG 放这里，用 <Icon name="local:xxx" />
├── layouts/BaseLayout.astro # 全站骨架：head、页头、侧栏+正文网格、页脚
├── components/              # 笔记卡片、日期、主题切换按钮、侧栏目录树、反向链接、回到顶部
├── lib/
│   ├── notes.ts             # 取笔记、排序（含阅读顺序）、标签、分组、链接图 / 反向链接
│   ├── og.ts                # 分享图：satori 排版 → resvg 转 PNG
│   └── wikilinks.mjs        # [[双链]] 索引与解析（插件和构建期共用）
├── scripts/
│   ├── art-plum.js          # 梅枝背景（canvas，无依赖）
│   ├── note-graph.js        # 知识图谱的力导向图（无依赖）
│   └── mermaid.js           # 笔记里的 Mermaid，按需加载
├── plugins/
│   ├── remark-obsidian.mjs  # Obsidian 语法适配（双链 + callout）
│   └── remark-mermaid.mjs   # ```mermaid → 客户端渲染容器
├── pages/
│   ├── index.astro          # 首页
│   ├── about.astro          # 关于
│   ├── 404.astro
│   ├── graph.astro          # 知识图谱
│   ├── notes/index.astro    # 笔记列表：按主题（总览/专题/模型）或按时间切换，底部是 Agent 整理；/blog/ 跳转到这里
│   ├── notes/[...slug].astro# 笔记详情（含目录、反向链接、上一篇 / 下一篇）
│   ├── notes/[...slug].md.ts# 单篇 Markdown 原文 /notes/<笔记>.md（给 AI 读）
│   ├── api/notes.json.ts    # 全站笔记结构化数据（元数据 + 双链）
│   ├── og/[...slug].png.ts  # 每篇笔记的分享图 /og/<笔记>.png，站点默认图 /og/index.png
│   ├── rss.xml.ts           # 订阅源，只收自己写的笔记
│   ├── tags/index.astro     # 全部标签
│   └── tags/[...tag].astro  # 单个标签
└── styles/
    ├── global.css           # 入口，只按顺序 @import 下面五层
    ├── tokens.css           # 配色变量（浅色 / 深色）       ┐
    ├── layout.css           # 骨架、页头页脚、按钮、进场动效 ├ 与站点无关，可带进起手模板
    ├── prose.css            # 正文排版、代码、表格、公式     ┘
    ├── pages.css            # 首页、列表、标签
    └── site.css             # 本站专属：技术书、图谱、反链、Agent 区等

public/images/obsidian/      # 同步时从 Obsidian 复制过来的图片
scripts/sync-obsidian.mjs    # Obsidian → 博客同步脚本
```

## 版式

外层骨架是「左边本页目录 + 右边正文」，由 `BaseLayout.astro` 里的 `.shell` 控制：

| 类名 | 用途 | 行为 |
| --- | --- | --- |
| `.bar` | 页头、页脚 | 铺满整个浏览器宽度，只留左右 `--gutter` 的内边距 |
| `.shell` | 目录 + 正文的容器 | 默认单列；有目录时加 `.shell-with-toc`，见下面的三档断点 |
| `.wrap` | `main` 正文列 | 限制在 `--maxw`（46rem），**不随浏览器拉宽** |
| `.wrap-wide` | 知识图谱页的正文列 | 放宽到 60rem，给力导向图更多空间 |

### 左侧栏是「当前页面的目录」，不是全站导航

| 要点 | 说明 |
| --- | --- |
| 内容 | 当前页面的 `##` / `###` 小标题，`###` 缩进一级；只列两层，再多就太长 |
| 来源 | 笔记页用 `render()` 返回的 `headings`；静态页（`about.astro`）自己写一个数组传进来 |
| 什么时候有 | 页面有小标题才渲染。没有小标题的页面（首页、列表页、标签页，以及没有分节的笔记）**整个侧栏都不出现**，`.shell` 退回单列 |
| 正文里的目录 | 已删除。原来正文顶部还有一份目录，和左侧重复 |

> `#` 锚点是**用 CSS `::before` 生成的，不是文本节点**。因为 Astro 的 `rehypeHeadingIds`
> 会收集整段标题文字作为 `headings[].text`（左侧目录直接用这个值），
> 写成文本节点的话每个目录项前面都会多出一个 `#`。

### 正文相对整个页面居中

侧栏**不参与**正文的水平定位，所以正文的中心始终等于视口中心
（1792px 下实测：正文 `548→1244`，中心 896 = 视口中心 896）。

按视口宽度分三档：

| 视口 | 布局 |
| --- | --- |
| **≥1280px** | 正文按整页居中；目录索引 `position: fixed` 贴在左侧，脱离布局流 |
| **900–1280px** | 空间不够放浮动侧栏，退回网格布局（13rem 侧栏 + 正文列），正文在右列内居中，会比视口中心**右偏约 128px** |
| **<900px** | 目录索引整棵收起，正文按整页居中 |

1280 这个阈值是算出来的：正文半宽 368px + 侧栏右缘 228px + 一点间隙 ≈ 1280，窄于它两者会重叠。

> 改宽屏那段媒体查询要留意**书写顺序**：它必须排在基础 `.sidebar` 规则之后，
> 否则 `position: fixed` 会被前面的 `sticky` 覆盖。这个坑踩过一次。

- 笔记正文实际行宽 = `--maxw` 减两侧 `--gutter`，默认 **696px**。想调阅读宽度就改 `--maxw`。
- 背景是纯色（`--bg` 变量）。之前试过点阵底纹，觉得吵就去掉了。
- **页脚贴底 + 文字居中**：贴底靠 `body` 是 flex 列 + `.shell { flex: 1 0 auto }`，
  居中靠 `.site-footer { text-align: center }`。
  注意 `flex: 1 0 auto` 必须加在 `.shell` 上：`main` 现在被 `.shell` 包着，不再是 `body` 的直接子项，
  写在 `main` 上不生效，短页面时页脚会浮在半空。

### 自动隐藏

只有**左侧的本页目录**会隐藏，页头那排图标（首页/笔记/标签/关于 + 主题切换）**常驻显示**。

| 元素 | 显示条件 |
| --- | --- |
| 导航图标（含主题按钮） | 常驻，不隐藏 |
| 本页目录 | 鼠标在正文里（`body:has(main:hover)`）、鼠标在目录上、键盘聚焦 |

- 「鼠标在正文里就显示目录」是为了读文章时能随时跳章节，同时平时又不占着左侧的空间。
- 目录索引平时是 `opacity: 0`，但**位置和点击热区都保留**，所以鼠标移过去就能显示、不会误点，也不会引起布局跳动。
- 淡出用 0.35s（比显示的 0.12s 慢），这样鼠标从正文移向侧栏、经过中间那段间隙时不会闪一下。
- `:has()` 在旧浏览器上会被整条忽略，退化成「目录索引只在鼠标进侧栏时显示」，不会报错。
- 触屏没有 hover，`@media (hover: none)` 里改成常显，否则目录就点不到了。
- 想关掉：删掉 `layout.css` 里「自动隐藏」那一节，或把 `.sidebar` 的 `opacity: 0` 改成 `1`。
- 侧栏只在 `≥900px` 显示；更窄时整块藏起来（正文仍然按整页居中）。

### 左侧目录树

`src/components/Sidebar.astro` + `NoteTree.astro`（递归组件），内容全部由笔记自动生成：

- **笔记**：按笔记 id 里的 `/` 分层。现在笔记都是平铺的所以只有一层；
  以后写 `os/memory.md` 这种子目录，侧栏会自动多出一级 `os`。
- **标签**：所有标签加篇数。
- 当前页会在树里高亮（`aria-current="page"` + 强调色）。

不用手动维护任何导航清单，加笔记它自己就出现。

## 梅枝背景

每个页面背后有一层慢慢"长出来"的梅枝，照 [antfu.me](https://antfu.me/talks) 的 `ArtPlum` 用原生 JS 重写，
代码在 `src/scripts/art-plum.js`，零依赖。

- **不是图片**：一个铺满视口的 `<canvas>`（`position: fixed; inset: 0; z-index: -1; pointer-events: none`）。
- **径向遮罩**：`.art-plum` 上有 `mask-image: radial-gradient(circle, transparent, black)`
  —— 正中擦成透明、越靠边越实。所以枝条只在四周出现，正文区域保持干净，可读性不受影响。
- **算法**：从视口四条边各起一条，每段 0~6px、方向抖动 ±15°，按概率分成两枝；
  每帧只推进待办队列里随机的一半，于是枝条一帧一帧"抽"出来，画完就停、不空转。

两个最容易踩的点（文件头注释里有完整说明）：

| 坑 | 说明 |
| --- | --- |
| 分叉计数器的作用域 | 那个"段数"是**沿一整棵子树共享**的计数器，不是每条路径各自的深度。前 30 段按 80% 分叉、之后一律 50%。如果按"每层深度"判，前 30 层 80% 分叉会让数量涨到 `1.6³⁰`，直接卡死 |
| 四个起点各有各的计数器 | 参考站是每个种子新建一个（默认参数），全树共用一个的话枝条会明显偏稀 |

跟参考站有两处**主动差异**：

1. **有段数上限**（`MAX_SEGMENTS = 9000`）。参考站没有上限，实测 50 秒时仍在生长（193k 像素）。
   这里画到上限就停，得到一个稳定、中等密度的背景（实测收敛在 22k~29k 像素）。
2. **太稀就往边上补种**（`MIN_SEGMENTS = 4500`）。这是个"临界分支过程"，会**提前灭绝**。
   坑在于第一版写成了"清空重画"，用户看到的是**长到一半突然重来**；现在改成不动画面、
   只往边上补两个新起点接着长，视觉上是连续的。

### 生长速度

由两个常量控制：

| 常量 | 含义 |
| --- | --- |
| `FRAME_INTERVAL` | 两帧至少间隔多少毫秒（帧率上限） |
| `DEFER_FRACTION` | 每帧把**多大比例**的待办推迟到下一帧 —— **越大越慢** |

参考站是 25ms / 0.5，实测约 6~8 秒就长满。这里用 40ms / 0.88：帧率还有 25fps（不至于一顿一顿），
但每帧只推进 12%，实测 33~51 秒收敛，节奏接近参考站。

> 注意别把语义写反：`Math.random() < DEFER_FRACTION` 为真时是**推迟**，
> 所以这个数**调小反而变快**。我第一版就是这么写反的，调了半天发现越调越快。

其他细节：

- 描边色是 CSS 变量 `--art-stroke`，明暗两套各自定义；切换主题会重画（形状重新随机）。
- **故意不遵守 `prefers-reduced-motion`**：站主要求背景始终播放生长动画，即使系统开了「减弱动态效果」
  （这是明确要求，不是漏写；文件头注释里也标了，免得以后被当成 bug 修回去）。
  想恢复尊重：在 `start()` 里判断该系统偏好，命中就一次画完、不排 rAF。
- 窗口 resize 后防抖重画；打印时整层隐藏。
- **想去掉**：删掉 `BaseLayout.astro` 里的 `.art-plum` 那个 div 和末尾的 `<script>` 即可，其余不用动。

## 文字与链接

**全站链接不用颜色区分**：继承正文颜色，用「下划线 + 加粗」表示；悬停时下划线加粗到 2px，也不变色。

```css
a {
	color: inherit;
	font-weight: 600;
	text-decoration: underline;
	text-decoration-thickness: 1px;
	text-underline-offset: 3px;
}
```

只有这几类结构性 / 装饰性链接例外，它们不加下划线：

| 选择器 | 原因 |
| --- | --- |
| `.note-item` | 整块可点的卡片，下划线会外溢到里面的日期和摘要（下划线改加在 `.note-title` 上） |
| `.nav-link` | 纯图标的顶部导航 |
| `.brand` | 站名 |
| `.tag` | 标签胶囊 |
| `.tree-link` | 侧栏导航列表；当前页改用**加粗 + 2px 下划线**标识，不再用颜色 |
| `.header-anchor` | 标题旁的 `#` 锚点，属于符号而不是文字 |

- 目前**唯一还带颜色的文字**是 callout 的标题（按类型配色：warning 橙、tip 青、danger 红）和代码高亮。前者要改成单色的话，把 `.callout::before` 的 `color` 改成 `var(--fg)` 即可。
- 想恢复彩色链接：把 `a` 里的 `color: inherit` 换成颜色变量，并在 `:root` 里补一个。

## 字体与标题

正文字体是 **[Inter](https://rsms.me/inter/)（自托管，不走 CDN）** —— 用 `@fontsource-variable/inter` 装进来，
在 `BaseLayout.astro` 顶部 `import '@fontsource-variable/inter'` 引入，构建时打包进 `dist/_astro/`。
Inter 只覆盖拉丁字符，中文会继续往 `--font-sans` 后面的 PingFang SC / 微软雅黑 等系统字体落。

字号和字重是照着参考站 [antfu.me](https://antfu.me/use) 量的（实测数据，不是估的）：

| 元素 | 值 |
| --- | --- |
| h1 | `2.25rem` (36px) / weight **500** |
| h2 | `1.5rem` (24px) / weight **500**，间距 48px / 24px |
| 正文 | 16px，行高 28px |

> **字重为什么是 500 而不是 800**：参考站的 CSS 里 h1 写的是 `font-weight: 800`，
> 但它**只装了 Inter 的 400 面**（`document.fonts` 里 7 个 unicode-range 子集全是 w400），
> 所以那个 800 是浏览器**合成的伪粗体**。实测它的 h1 渲染宽度 66.78px，
> 正好等于真 Inter 400 的宽度；按墨量算，它的观感约等于真 **500~600**。
> 另外标题常是中英混排，600 会让中文落到 PingFang Semibold、笔画明显比同行的拉丁字母重，
> 500（Inter Medium + PingFang Medium）两边才一致。

### 字重只用两档：400 / 500

| 字重 | 用在哪 |
| --- | --- |
| **400** | 正文 |
| **500** | 标题（h1~h4）、正文加粗 `strong`/`b`、链接、表格表头、callout 标题、目录标题、笔记卡片标题、年份标签 |

正文加粗也是同一套理由：参考站文章里的 `<strong>` 写着 600，但实测渲染宽度同样等于真 400
（也是合成的），所以对齐到 500。

还留在 500 以上的只有 UI 外壳和符号，需要的话可以一起统一：

| 元素 | 字重 |
| --- | --- |
| `.brand`（站名）、`.sidebar-head`（侧栏分组标题） | 650 |
| `.tree-folder`（目录名） | 600 |
| `.tree-link.active`（侧栏当前页）、`.header-anchor`（`#` 符号） | 700 |

换字体：改 `--font-sans` 的第一项，并替换 BaseLayout 里那行 import。

## 标题的 # 锚点

`h2`/`h3`/`h4` 悬浮时左侧浮现一个 `#`（透明度 0 → 0.5），点击跳到该小节并把 hash 写进地址栏，方便复制链接。

实现见 `src/plugins/rehype-heading-anchor.mjs`，注册在 `astro.config.mjs` 的 `rehypePlugins`。

锚点的定位有两个要点，改样式时别把其中任何一个去掉：

- `position: absolute; left: -1.15em` —— 让它待在标题左侧的空白里，**不挤动标题文字**（悬浮前后标题的 x 坐标不变）。
- `top: 50%; transform: translateY(-50%); line-height: 1` —— 和标题**垂直居中**。
  只给 `left` 不给 `top` 的话，绝对定位元素会贴在行盒顶部，看起来比标题高半截。

> 已知取舍：标题如果换行，`#` 会相对**整个标题块**居中，而不是贴着第一行。标题都很短，暂时不为这个特殊处理。

> **写这个插件时必须知道的一件事**：Astro 的 `rehypeHeadingIds` 注册在**用户 rehype 插件之后**，
> 所以插件跑的时候标题还没有 id，不能直接读 `node.properties.id`。
> 好在它的逻辑是「已有 string 类型的 id 就不动」，所以插件自己用 `github-slugger`
> （和它同一套算法、同一个实例）先把 id 算出来，它后面会原样沿用，TOC 用的也是这个 id。
> 另外插件会给 **h1–h6 全部**算 id 而不只是加了锚点的 h2–h4，否则重复标题可能出现 id 撞车。

## 数学公式

行内 `$…$` 和行间 `$$…$$` 都用 [KaTeX](https://katex.org) 渲染。三个依赖各管一段：
`remark-math` 把公式解析成节点、`rehype-katex` 渲染、`katex` 本体与样式；
样式在 `BaseLayout.astro` 里 `import 'katex/dist/katex.min.css'` 引入。

### 只许有一个 katex 版本

`package.json` 里那条 `overrides: { "katex": "$katex" }` 不是多余的配置，删了公式会坏。

`rehype-katex@7` 自己声明的是 `katex@^0.16`，和根目录的 `katex@0.18` 不兼容同一个大版本，
npm 会因此装**两份**：渲染用嵌套的 0.16，而 `import 'katex/dist/katex.min.css'` 取的是根目录 0.18。
0.18 把内部 class 加了 `katex-` 前缀（`katex-base` / `katex-strut` / `katex-sizing`），
0.16 输出的是 `base` / `strut` / `sizing`——HTML 和 CSS 的名字对不上，尺寸类规则全部落空，
表现就是**下标不下沉、和正文一样大**：

```text
X = (x1, x2, ..., xT)      ← 坏掉时，x_1 被渲染成和正文同号的 x1
Pθ(x1, x2, ..., xT)        ← P_\theta 也一样，θ 没缩成下标
```

`overrides` 把两份合成 0.18 后，`npm ls katex` 只剩一条 `deduped`，公式恢复正常。
如果哪天这里报了 `invalid: katex@...`，说明 override 被删或被 npm 忽略了，照着补回去即可。

改完依赖后还要清 **两个** 缓存目录：`.astro/` 和 `node_modules/.astro/`。
Astro 把编译好的 HTML 存进 `data-store.json`，公式在构建期就已经渲染成字符串了；
只清 `.astro/` 的话，`node_modules/.astro/` 里那份旧渲染结果还会被继续用，
症状是「明明升级了依赖，页面却一点没变」。

`astro.config.mjs` 里有两个刻意的选项：

| 选项 | 为什么 |
| --- | --- |
| `strict: false` | 公式里出现中文（如 `$$好 = F(今天, 天气, 真)$$`）KaTeX 默认会报错，关掉才照常渲染 |
| `throwOnError: false` | 公式写错时只标红那一处，不炸掉整个构建 |

`remarkMath` 必须排在 `remarkObsidian` **前面**：先把 `$…$` 变成 math 节点，
后面那个改写文本节点的插件就不会去动公式里的内容。

`prose.css` 里还有一条 KaTeX 字体覆盖：KaTeX 自带的 `KaTeX_Main` 没有汉字，默认会让公式里的中文
掉到衬线字体上、和正文的黑体对不上。把正文字体追加在它后面即可——拉丁字符走 KaTeX，汉字走 PingFang。

> **别在标题里写公式**。标题的 id 由插件读标题文本算出来，而 KaTeX 渲染后的标题里混着给读屏用的
> 隐藏 MathML（内容是 LaTeX 源码），会一起被算进 slug。实测 `## 当 $x^2$ 出现在标题里`
> 生成的 id 是 `当-x2x2x2-出现在标题里`。

## 代码块复制

每个代码块右上角有个「复制」按钮：脚本在 `src/scripts/code-copy.js`，
样式在 `prose.css` 的「代码块复制按钮」一段，由笔记页的 `<script>` 调用 `initCodeCopy()`。

它是在浏览器里给 `<pre>` 包一层 `.code-block` 再加按钮的，不是构建期的组件——
正文由 markdown 渲染，构建期没有地方能拿到「每个 `<pre>` 的插槽」。

| 做法 | 为什么 |
| --- | --- |
| 按钮放在 `<pre>` 外面 | `<pre>` 有 `overflow-x: auto`，按钮在里面会跟着横向滚动跑掉；更要紧的是 `<pre>` 的 `textContent` 会把按钮上的「复制」一起算进复制内容 |
| 包过的 `pre` 多留 `padding-right: 3.2rem` | 长行换行后不会从按钮底下钻过去。只给被脚本包过的块加，没有 JS 时不白丢这块宽度 |
| 按钮常驻 0.7 不透明度，悬停 / 键盘聚焦提到 1 | 只在 hover 时才出现的话，没人发现得了这个功能；触屏没有 hover，`@media (hover: none)` 里提到 0.9 |
| 复制的是 `code.textContent` 去掉**末尾**空行 | 中间的空行是代码的一部分，不能动；末尾那个换行是 markdown 结尾带出来的，留着粘出去会多一空行 |

复制成功按钮变青（`--c-teal`）显示「已复制」，1.6 秒后复原；失败变琥珀色（`--c-amber`）显示「复制失败」。
写剪贴板优先用 `navigator.clipboard`，在非安全上下文（比如局域网用 `http://` 打开）里它不存在，
会降级到 `textarea + execCommand`。

## 部署

推送到 `main` 就自动部署，流程写在 `.github/workflows/deploy.yml`：

```text
push to main → [build] astro build → 上传 dist/ → [deploy] 发布到 GitHub Pages
```

仓库 **Settings → Pages** 的 Source 必须是 **GitHub Actions**（不是某个分支）。

为什么仓库叫 `Ekko-OH.github.io`：GitHub Pages 只在 `<用户名>.github.io` 这个仓库名上把站点发布到根路径，
其他名字会挂在 `/<仓库名>/` 子路径下，站内那些 `/notes/xxx/` 绝对链接就会全部 404。

## 两个已知的坑

1. **换了 Markdown 插件但页面没变**：Astro 的内容层把渲染结果缓存成 `data-store.json`，
   键是 `.md` 文件内容的摘要 —— 只改插件、不改笔记时不会失效。**这样的缓存目录有两个**：

   | 目录 | 谁在用 |
   | --- | --- |
   | `node_modules/.astro/` | `npm run build` |
   | `.astro/`（项目根） | dev server |

   改完插件先清掉两个再重启：
   ```sh
   rm -rf .astro node_modules/.astro && npm run build
   ```
   实测 dev server 更顽固：清缓存 + 重启之后，**之前渲染过的旧页面有时仍然是旧 HTML**
   （新增的页面则一定是新的）。遇到这种情况改动一下对应 `.md` 的内容（哪怕只加一行）
   就会强制重新渲染。构建不会遇到这个问题，所以**以 `npm run build` 的结果为准**。
2. **为什么多装了 `@astrojs/markdown-remark`**：Astro 7 默认的 Sätteri 处理器不跑 remark 插件，
   而上面的 Obsidian 语法适配是 remark 插件。所以 `astro.config.mjs` 里显式选了 `unified()` 管线。
   如果哪天不需要这个适配，可以删掉插件和这个依赖，回到默认处理器。
