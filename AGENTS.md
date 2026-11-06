## Development

When starting the dev server, use background mode:

```
astro dev --background
```

Manage the background server with `astro dev stop`, `astro dev status`, and `astro dev logs`.

## Documentation

Full documentation: https://docs.astro.build

Consult these guides before working on related tasks:

- [Adding pages, dynamic routes, or middleware](https://docs.astro.build/en/guides/routing/)
- [Working with Astro components](https://docs.astro.build/en/basics/astro-components/)
- [Using React, Vue, Svelte, or other framework components](https://docs.astro.build/en/guides/framework-components/)
- [Adding or managing content](https://docs.astro.build/en/guides/content-collections/)
- [Adding styles or using Tailwind](https://docs.astro.build/en/guides/styling/)
- [Supporting multiple languages](https://docs.astro.build/en/guides/internationalization/)

## 写博客 / 发布

用户要写博客、整理笔记或发布到站点时，用 `blog` skill（`.agents/skills/blog/`）：
建草稿、补标签、同步、建双链、构建、推送都由它处理，不要手改 `src/content/notes/`（同步产物）。

写作现场是 Obsidian vault `~/i/Obsidian-Cloud/卡片盒`，草稿放 `0 草稿/`，Agent 整理放 `5 Agent/`。
