---
name: blog
description: 写博客、整理知识并发布到 ekko-oh.github.io。用户说「我要写篇博客」「写文章」「写完了」「发布」「同步到博客」「帮我整理一篇」「整理成文章」「建双链」「撤下文章」时使用。自动建草稿、选目录、补 frontmatter / 标签 / 摘要、同步 Astro、建双链、构建并推送上线。
metadata:
  version: 1
---

# 写博客 / 整理知识并发布

用户只管写。位置、frontmatter、标签、摘要、图片、双链、同步、构建、推送，都由这个 skill 的 `blog.mjs` 处理。
脚本用绝对路径找博客仓库和 vault，**在任何目录下都能跑**。

## 真相来源

| 层 | 位置 | 说明 |
| --- | --- | --- |
| 写作现场 | `~/i/Obsidian-Cloud/卡片盒` | 唯一要手改的地方 |
| 草稿 | `0 草稿/` | `new` 默认建在这里 |
| 专题 / 模型 | `3 永久/` | `publish` 自动移入 |
| 总览 | `4 结构/` | 一个系列一篇 |
| Agent 整理 | `5 Agent/<系列>/` | 默认放这里，站点归到 Notes 的「Agent 整理」 |
| 发布副本 | `~/i/me/src/content/notes/` | sync 产物，**绝对不要手改** |
| 图片 | `~/i/me/public/images/obsidian/<笔记>/` | sync 自动复制并改写路径 |

命令入口：

```sh
node ~/.agents/skills/blog/scripts/blog.mjs help
```

在博客仓库里也可以写成 `node .agents/skills/blog/scripts/blog.mjs`（同一个地方）。

## 命令

| 命令 | 作用 |
| --- | --- |
| `new "标题" [--tags a,b] [--aliases a,b] [--role topic] [--desc "…"] [--agent] [--series "…"] [--order N]` | 建草稿，返回绝对路径 |
| `list` | 草稿、最近发布、待 ship |
| `check "标题"` | 检查标题 / 双链 / 图片 / 标签 |
| `link "标题" [--write] [--pick "A,B"]` | 找相关笔记，写入 `## 相关` |
| `publish "标题" [--dry-run] [--tags a,b] [--desc "…"] [--role …] [--as agent\|human] [--series "…"] [--slug …] [--no-move] [--no-sync] [--ship]` | 补元数据、移动、同步到博客 |
| `ship [--no-push] [--skip-build] [--also 路径] [--message "…"]` | 构建 + 只提交这篇相关文件 + push |
| `unpublish "标题" [--ship]` | 撤下（publish: false） |
| `tags` | 已有标签和数量，优先复用 |
| `status` | 仓库 / vault / 未提交 / 待 ship |

标题可以用文件名、H1 或 frontmatter 标题，带不带 `.md` 都行；匹配到多篇时会要求写具体路径。

## 场景 A：用户要写一篇新博客

1. 用户没给标题时，一句话确认主题并拟标题，不要连问五个问题。
2. 建草稿：

   ```sh
   node ~/.agents/skills/blog/scripts/blog.mjs new "标题" --tags "标签1,标签2" --aliases "English Name"
   ```

   能判断就先给 2–4 个标签；不确定就留空，`publish` 会再推断。

3. 回答用户时只给三样：
   - 文件绝对路径（单独一行，方便点开）
   - 一句「直接写，不用管 frontmatter / 标签 / 目录」
   - 「写完说一声『发布』」
4. **不要**替用户把正文写完（除非用户明确要求）。**不要**提前 publish / ship。

## 场景 B：用户写完，说「发布」

按顺序跑，别跳：

1. `check "标题"`：看双链、图片、标题问题。
2. `publish "标题" --dry-run`：看自动选的标签 / 摘要 / 角色；不对就用 `--tags` / `--desc` / `--role` 覆盖。
3. 建双链（用户说「建好双链」时必做）：

   ```sh
   node ~/.agents/skills/blog/scripts/blog.mjs link "标题"            # 先看建议
   node ~/.agents/skills/blog/scripts/blog.mjs link "标题" --write    # 自动取最相关的 2–3 条
   ```

   也可以 `--pick "笔记A,笔记B"` 指定。标准：共同标签、标题相近、正文提到过，至少占一个；不要硬连。

4. `publish "标题"`：真正同步，输出线上地址和本地预览地址。
5. `ship`：构建、只提交这篇相关文件、push main。GitHub Actions 约 1 分钟上线。
6. 回报用户：线上地址、改了哪些文件、大概多久生效。`ship` 的警告（其他未提交内容、构建失败）要原样说。

只有用户说「发布 / 上线 / 同步到博客」才走 publish + ship；只说「写完了」可以先 publish 给预览，再问要不要上线。

## 场景 C：让 Agent 整理（任意目录、开源项目学习）

触发：「帮我整理一篇」「把刚才看的整理成文章」「从这些资料写一篇」。

1. 材料从当前目录实际读：README、docs、关键源码、git log、用户给的链接；不要凭记忆编。
2. 建 Agent 稿：

   ```sh
   node ~/.agents/skills/blog/scripts/blog.mjs new "标题" --agent --series "项目名" --tags "开源,架构" --aliases "Project Name"
   ```

3. 直接往这个文件里写正文（Agent 写，不用等用户）：
   - 开头一段说清「这是什么、读完能得到什么」
   - 主体按「在解决什么问题 → 怎么做的 → 关键取舍 / 边界 → 能借鉴什么」组织
   - 代码块标语言；外部资料放末尾 `## 来源`，用普通链接
   - 不要整段复制原文；用中文重写，保留必要术语
4. 写完 `check` → `link --write` → `publish` → `ship`。
5. Agent 稿默认 `source: agent`，站点放在 Notes 的「Agent 整理」区，不混进个人时间线。
   用户说「算我的文章 / 放进 Blog」时用 `publish "标题" --as human`：会移到 `3 永久/` 并进 Notes 的个人笔记（按主题 / 按时间）。

## 场景 D：改已发布文章

- 改 vault 里的源文件（`publish` 输出的「源文件」路径），**不要**改 `src/content/notes` 里的副本。
- 再跑 `publish "标题"` 重新同步，`ship` 提交。
- 改标题会让网址变化：`publish` 会警告，先跟用户确认。

## 场景 E：撤下

```sh
node ~/.agents/skills/blog/scripts/blog.mjs unpublish "标题" --ship
```

源文件留在 vault（`publish: false`），博客副本和图片删除，提交并推送。不加 `--ship` 只删本地副本。

## 元数据：你替用户决定

| 字段 | 规则 |
| --- | --- |
| `role` | `overview` 总览 / `topic` 专题 / `model` 具体架构。默认 topic；只有系列总览才用 overview |
| `tags` | 2–4 个。先 `tags` 看现成的，别造一次性标签；`卡片盒 / 永久 / 闪念 / 文献 / 结构` 是内部标签，不会上站 |
| `description` | 一句话 60–90 字，说「读完能得到什么」，不要复述标题；`publish` 会从首段自动提取，可 `--desc` 覆盖 |
| `aliases` | 2–5 个英文名 / 缩写，`[[ ]]` 能链过来 |
| `blog_slug` | 一般不用；想固定网址才设 |
| `order` | 只有用户在意系列顺序时才设 |

## 双链规则

- 每篇 2–5 条出链，目标必须是**已发布**笔记；`link` 会自动排除未发布和已链接的。
- 自然位置写「原理见 [[X]]」比末尾堆列表更好；`## 相关` 放 3 条左右。
- 站点自动渲染反向链接（「链接到这里」），**不需要**手工去对方笔记里加回来。
- 链接到未发布笔记会显示虚线下划线：要么发布它，要么删链接。

## 发布线

- `publish` = vault → `src/content/notes` + 图片，不提交。
- `ship` = `npm run build` + 只提交 `src/content/notes/<这篇>.md`、它的图片目录、`--also` 指定文件 + `git push`。
- 不会 `git add -A`，不会动其他未提交改动；`ship` 会警告仓库里其他未提交内容。
- 构建失败就不提交；把失败输出贴给用户，不要绕过。
- 推送后 GitHub Actions 约 1 分钟上线；别在推送后立刻断言线上已更新。

## 失败处理

| 现象 | 处理 |
| --- | --- |
| 找不到 vault | 检查 `config.json` 的 `vaultDir` 或 `OBSIDIAN_DIR` |
| 标题重复 | 换标题，或接着写已有那篇（`new` 会给出路径） |
| 双链目标不存在 | 发布目标笔记，或删掉这条链接 |
| 图片找不到 | 确认图片在 vault 内、文件名唯一；同名文件 sync 无法判断 |
| sync 失败 | 看输出，通常是 frontmatter 格式；改 vault 源文件后重试 |
| `ship` 说没有待发布 | 先 `publish`；或状态文件被清，重新 publish |
| 构建失败 | 修内容 / 组件后重跑 `ship`；不要 push 坏的构建 |

## 原则

用户说「写」→ 建草稿给路径；用户说「发布」→ 同步 + 双链 + 上线。中间所有需要填空的东西都不要让用户填。
