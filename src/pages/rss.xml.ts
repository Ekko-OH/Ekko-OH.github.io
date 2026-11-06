import rss from '@astrojs/rss';
import type { APIContext } from 'astro';
import { SITE } from '../site.config';
import { getHumanNotes, noteHref } from '../lib/notes';

/** 订阅源：只放自己写的笔记，Agent 整理不进 */
export async function GET(context: APIContext) {
	const notes = await getHumanNotes();
	return rss({
		title: SITE.title,
		description: SITE.description,
		site: context.site ?? SITE.url,
		items: notes.map((note) => ({
			title: note.data.title,
			description: note.data.description,
			pubDate: note.data.date,
			link: noteHref(note),
			categories: note.data.tags,
		})),
		customData: '<language>zh-CN</language>',
	});
}
