import { SITE } from '../../site.config';
import { getAiGraph, noteRecord } from '../../lib/ai';
import { collectTags } from '../../lib/notes';

/** 全站笔记的结构化数据：元数据 + 双链关系，不含正文（正文看各篇的 markdown 地址） */
export async function GET() {
	const graph = await getAiGraph();
	return Response.json({
		site: { title: SITE.title, description: SITE.description, url: SITE.url },
		tags: collectTags(graph.notes),
		notes: graph.notes.map((note) => noteRecord(note, graph)),
	});
}
