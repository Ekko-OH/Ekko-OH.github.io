#!/usr/bin/env node
/**
 * 把 Obsidian 里的 关于.md 同步成首页的 About 内容。
 *
 * 首页布局在 src/pages/index.astro，正文只来自这里生成的
 * src/content/pages/about.md。不要在 src/content/pages 里直接改，
 * 下次同步会覆盖。
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const VAULT_DIR = path.resolve(
	process.env.OBSIDIAN_DIR || path.join(os.homedir(), 'i/Obsidian-Cloud/卡片盒'),
);
const SOURCE = path.join(VAULT_DIR, '关于.md');
const TARGET = path.join(ROOT, 'src/content/pages/about.md');

function unquote(value) {
	const text = String(value).trim();
	if (
		(text.startsWith('"') && text.endsWith('"')) ||
		(text.startsWith("'") && text.endsWith("'"))
	) {
		return text.slice(1, -1);
	}
	return text;
}

function parseFrontmatter(source) {
	const match = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(source);
	if (!match) return { data: {}, body: source };

	const data = {};
	for (const rawLine of match[1].split(/\r?\n/)) {
		const pair = /^([^:#][^:]*?):\s*(.*)$/.exec(rawLine);
		if (!pair) continue;
		data[pair[1].trim()] = unquote(pair[2].trim());
	}

	return { data, body: source.slice(match[0].length) };
}

function stripTitleHeading(body) {
	const trimmed = body.trimStart();
	return trimmed.replace(/^#\s+.+?(?:\r?\n|$)/, '').replace(/^\s+/, '');
}

function yamlString(value) {
	return JSON.stringify(String(value));
}

async function main() {
	if (!existsSync(SOURCE)) {
		console.warn(`\n! 找不到 ${path.relative(VAULT_DIR, SOURCE)}，保留现有 About 内容。`);
		return;
	}

	const source = await readFile(SOURCE, 'utf8');
	const { data, body } = parseFrontmatter(source);

	if (String(data.publish).toLowerCase() !== 'true') {
		console.warn('\n! 关于.md 没有 publish: true，跳过同步。');
		return;
	}

	const title = String(data.title || '关于').trim();
	const description = String(data.description || '').trim();
	const content = stripTitleHeading(body);
	const frontmatter = [
		'---',
		`title: ${yamlString(title)}`,
		...(description ? [`description: ${yamlString(description)}`] : []),
		'---',
		'',
		'<!-- synced:obsidian source="关于.md" -->',
		'',
		content,
		'',
	].join('\n');

	await mkdir(path.dirname(TARGET), { recursive: true });
	await writeFile(TARGET, frontmatter, 'utf8');
	console.log(`✓ 关于.md  →  ${path.relative(ROOT, TARGET)}`);
}

await main();
