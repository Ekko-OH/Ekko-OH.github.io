import type { APIRoute, GetStaticPaths } from 'astro';
import { getAiGraph, noteMarkdown, textResponse } from '../../lib/ai';
import { notePath } from '../../lib/notes';

/** 每篇笔记的 Markdown 原文：/notes/<路径>.md */
export const getStaticPaths = (async () => {
	const graph = await getAiGraph();
	return graph.notes.map((note) => ({
		params: { slug: notePath(note) },
		props: { markdown: noteMarkdown(note, graph) },
	}));
}) satisfies GetStaticPaths;

export const GET: APIRoute = ({ props }) => textResponse(props.markdown as string, 'text/markdown');
