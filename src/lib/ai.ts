import { SITE } from '../site.config';
import GithubSlugger from 'github-slugger';
import { getNoteGraph, noteHref, notePath, type Note, type NoteGraph } from './notes';
import { createResolver, noteUrl } from './wikilinks.mjs';

/**
 * 给 AI / 脚本读的数据（.md 原文、notes.json 共用）。
 * 包含 Agent 整理的笔记，用 source 字段区分；draft 规则和站点一致。
 */
export async function getAiGraph(): Promise<NoteGraph> {
	return getNoteGraph({ includeAgent: true });
}

const abs = (path: string) => new URL(path, SITE.url).href;

/** 单篇 Markdown 原文地址：/notes/<路径>.md */
export function noteMdHref(note: Note) {
	return noteUrl(notePath(note)).replace(/\/$/, '.md');
}

const day = (date?: Date) => date?.toISOString().slice(0, 10);

/** 一篇笔记的结构化信息 */
export function noteRecord(note: Note, graph: NoteGraph) {
	const ref = (id: string) => {
		const other = graph.byId.get(id)!;
		return { title: other.data.title, url: abs(noteHref(other)), markdown: abs(noteMdHref(other)) };
	};
	return {
		uuid: note.data.uuid,
		title: note.data.title,
		description: note.data.description,
		url: abs(noteHref(note)),
		markdown: abs(noteMdHref(note)),
		date: day(note.data.date),
		updated: day(note.data.updated),
		tags: note.data.tags,
		aliases: note.data.aliases,
		role: note.data.role,
		source: note.data.source,
		links: (graph.outgoing.get(note.id) ?? []).map(ref),
		backlinks: (graph.backlinks.get(note.id) ?? []).map(ref),
	};
}

const FENCE = /(^(```|~~~)[^\n]*\n[\s\S]*?^\2[^\n]*$)/m;
const WIKILINK = /!?\[\[([^[\]\n]+)\]\]/g;
const IMG = /<img\b[^>]*>/gi;
const attr = (tag: string, name: string) => tag.match(new RegExp(`\\b${name}=["']([^"']*)["']`, 'i'))?.[1] ?? '';

/**
 * 正文转成「粘贴给模型」用的标准 Markdown：
 *   - <img src="/images/…"> → ![alt](完整网址)，模型或 Agent 能直接打开图片
 *   - [[双链]] → [标题](完整网址)，找不到目标的只留文字
 *   - 代码块原样保留；公式、callout、mermaid 不动（模型都认识）
 */
function portableBody(note: Note, graph: NoteGraph) {
	const resolver = createResolver(
		graph.notes.map((n) => ({ id: n.id, title: n.data.title, slug: n.data.slug, aliases: n.data.aliases })),
	);
	const body = (note.body ?? '')
		// 同步脚本留下的来源注释（Obsidian 内部路径），对读者没用
		.replace(/^\s*<!-- synced:[^\n]*-->\s*/, '')
		.trim();

	// split 带捕获组：奇数段是代码块（外层 + 内层分组各占一段），只改正文段
	return body
		.split(FENCE)
		.map((part, i) => {
			if (i % 3 !== 0) return i % 3 === 1 ? part : '';
			return part
				.replace(IMG, (tag) => `![${attr(tag, 'alt')}](${abs(attr(tag, 'src'))})`)
				.replace(WIKILINK, (_, inner: string) => {
					const [targetPart, alias] = inner.split('|');
					const [target, heading] = targetPart.split('#').map((x) => x.trim());
					const label = alias?.trim() || (heading ? `${target} › ${heading}` : target);
					const hit = resolver(target);
					if (!hit) return label;
					return `[${label}](${abs(noteUrl(hit.path, heading ? new GithubSlugger().slug(heading) : ''))})`;
				});
		})
		.join('');
}

/** 单篇笔记的 Markdown：标题、摘要、来源一行 + 正文。页面上的「复制全文」复制的就是它 */
export function noteMarkdown(note: Note, graph: NoteGraph) {
	const r = noteRecord(note, graph);
	const meta = [r.url, r.updated ?? r.date, r.tags.map((tag) => `#${tag}`).join(' ')].filter(Boolean);
	return [
		`# ${r.title}`,
		r.description && `> ${r.description}`,
		`来源：${meta.join(' · ')}`,
		portableBody(note, graph),
	]
		.filter(Boolean)
		.join('\n\n') + '\n';
}

export function textResponse(body: string, type = 'text/plain') {
	return new Response(body, { headers: { 'Content-Type': `${type}; charset=utf-8` } });
}
