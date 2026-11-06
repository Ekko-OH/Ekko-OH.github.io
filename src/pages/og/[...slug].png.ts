import type { APIRoute, GetStaticPaths } from 'astro';
import { SITE } from '../../site.config';
import { getNotes, notePath } from '../../lib/notes';
import { cardText, renderOgPng, type OgCard } from '../../lib/og';

/** 每篇笔记一张分享图：/og/<笔记路径>.png；站点本身一张：/og/index.png */
export const getStaticPaths = (async () => {
	const notes = await getNotes();
	const cards: { slug: string; card: OgCard }[] = [
		{ slug: 'index', card: { title: SITE.title, description: SITE.tagline } },
		...notes.map((note) => ({
			slug: notePath(note),
			card: {
				title: note.data.title,
				description: note.data.description,
				role: note.data.role,
				tags: note.data.tags,
			},
		})),
	];
	const text = cardText(cards.map(({ card }) => card));
	return cards.map(({ slug, card }) => ({ params: { slug }, props: { card, text } }));
}) satisfies GetStaticPaths;

export const GET: APIRoute = async ({ props }) => {
	const png = await renderOgPng(props.card as OgCard, props.text as string);
	return new Response(new Uint8Array(png), { headers: { 'Content-Type': 'image/png' } });
};
