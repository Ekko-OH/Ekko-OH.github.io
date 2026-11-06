#!/usr/bin/env node
/**
 * blog.mjs —— 写博客 / 整理知识 → 发布到 ekko-oh.github.io 的唯一入口。
 *
 * 设计原则：
 *   - 用户只管写。位置、frontmatter、标签、摘要、双链、图片、同步、构建、推送都由这里处理
 *   - Obsidian vault 是唯一写作现场；src/content/notes 只是同步产物，不在这里改
 *   - 每个动作都能单独跑：new → check → link → publish → ship
 *   - 默认克制：publish 只同步，ship 才提交推送；用户没说发布就不 ship
 *
 * 命令见文末的 help，或 SKILL.md。
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fs.realpathSync(fileURLToPath(import.meta.url)));
const SKILL_DIR = path.dirname(HERE);

const INTERNAL_TAGS = new Set(['卡片盒', '永久', '闪念', '文献', '结构', '模板', '待整理']);
const ROLES = new Set(['overview', 'topic', 'model']);
const ROLE_LABELS = { overview: '总览', topic: '专题', model: '模型' };
const IMAGE_EXT = /\.(png|jpe?g|gif|webp|svg|avif)$/i;
const SYNC_MARKER = '<!-- synced:obsidian';

class BlogError extends Error {}

/* ------------------------------------------------------------------ */
/* 配置                                                                */
/* ------------------------------------------------------------------ */

function expand(file) {
	if (!file) return '';
	if (file === '~') return os.homedir();
	if (file.startsWith('~/')) return path.join(os.homedir(), file.slice(2));
	return path.resolve(file);
}

function readConfig() {
	const file = path.join(SKILL_DIR, 'config.json');
	if (!fs.existsSync(file)) return {};
	try {
		return JSON.parse(fs.readFileSync(file, 'utf8'));
	} catch (error) {
		throw new BlogError(`config.json 解析失败：${error.message}`);
	}
}

function looksLikeBlogRoot(dir) {
	return (
		!!dir &&
		fs.existsSync(path.join(dir, 'scripts/sync-obsidian.mjs')) &&
		fs.existsSync(path.join(dir, 'src/content/notes'))
	);
}

function discoverBlogRoot() {
	let dir = SKILL_DIR;
	while (true) {
		if (looksLikeBlogRoot(dir)) return dir;
		const up = path.dirname(dir);
		if (up === dir) return null;
		dir = up;
	}
}

const CONFIG = readConfig();

const BLOG_ROOT = (() => {
	const fromEnv = process.env.BLOG_ROOT ? expand(process.env.BLOG_ROOT) : '';
	if (looksLikeBlogRoot(fromEnv)) return fromEnv;
	const fromConfig = CONFIG.blogRoot ? expand(CONFIG.blogRoot) : '';
	if (looksLikeBlogRoot(fromConfig)) return fromConfig;
	const discovered = discoverBlogRoot();
	if (discovered) return discovered;
	throw new BlogError(
		'找不到博客仓库。请在 config.json 里写 blogRoot，或设置环境变量 BLOG_ROOT。',
	);
})();

const VAULT = (() => {
	const fromEnv = process.env.OBSIDIAN_DIR ? expand(process.env.OBSIDIAN_DIR) : '';
	if (fromEnv) return fromEnv;
	if (CONFIG.vaultDir) return expand(CONFIG.vaultDir);
	return expand('~/i/Obsidian-Cloud/卡片盒');
})();

const DRAFT_DIR = CONFIG.draftDir || '0 草稿';
const AGENT_DIR = CONFIG.agentDir || '5 Agent';
const PERMANENT_DIR = CONFIG.permanentDir || '3 永久';
const STRUCTURE_DIR = CONFIG.structureDir || '4 结构';
const SITE_URL = (CONFIG.siteUrl || 'https://ekko-oh.github.io').replace(/\/+$/, '');

const NOTES_DIR = path.join(BLOG_ROOT, 'src/content/notes');
const MANIFEST_FILE = path.join(BLOG_ROOT, '.obsidian-sync.json');
const STATE_FILE = path.join(BLOG_ROOT, '.blog-publish.json');

/* ------------------------------------------------------------------ */
/* 小工具                                                              */
/* ------------------------------------------------------------------ */

function fail(message) {
	throw new BlogError(message);
}

function tail(text, lines = 18) {
	const list = String(text ?? '')
		.trim()
		.split('\n')
		.filter((line) => line.trim() !== '');
	return list.slice(-lines).join('\n');
}

function walkMarkdown(dir, out = []) {
	if (!fs.existsSync(dir)) return out;
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		if (entry.name.startsWith('.')) continue;
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) {
			if (['node_modules', 'Tmp', '_模板', 'assets'].includes(entry.name)) continue;
			walkMarkdown(full, out);
		} else if (entry.isFile() && entry.name.endsWith('.md')) {
			out.push(full);
		}
	}
	return out;
}

function walkImages(dir, map = new Map()) {
	if (!fs.existsSync(dir)) return map;
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) {
			walkImages(full, map);
		} else if (entry.isFile() && IMAGE_EXT.test(entry.name)) {
			if (!map.has(entry.name)) map.set(entry.name, []);
			map.get(entry.name).push(full);
		}
	}
	return map;
}

function unquote(value) {
	const text = String(value).trim();
	if (text.startsWith('"') && text.endsWith('"') && text.length >= 2) {
		try {
			return JSON.parse(text);
		} catch {
			return text.slice(1, -1);
		}
	}
	if (text.startsWith("'") && text.endsWith("'") && text.length >= 2) {
		return text.slice(1, -1).replace(/''/g, "'");
	}
	return text;
}

function isTruthy(value) {
	return value === true || ['true', 'yes', '1', '是'].includes(String(value).trim().toLowerCase());
}

function asList(value) {
	if (Array.isArray(value)) return value.map((item) => String(item).trim()).filter(Boolean);
	if (typeof value === 'string' && value.trim()) {
		return value
			.split(/[,，]/)
			.map((item) => item.trim())
			.filter(Boolean);
	}
	return [];
}

function safeName(value) {
	const name = String(value)
		.replace(/[\\/:*?"<>|]/g, '-')
		.replace(/\s+/g, ' ')
		.trim()
		.slice(0, 100);
	return name || 'note';
}

function safePath(value) {
	return String(value)
		.replaceAll('\\', '/')
		.split('/')
		.map((segment) => safeName(segment))
		.filter(Boolean)
		.join('/');
}

function sameKey(a, b) {
	return (
		String(a ?? '')
			.replace(/\.md$/i, '')
			.replace(/\s+/g, ' ')
			.trim()
			.toLowerCase() ===
		String(b ?? '')
			.replace(/\.md$/i, '')
			.replace(/\s+/g, ' ')
			.trim()
			.toLowerCase()
	);
}

/**
 * UUIDv7：前 48 位是毫秒时间戳，后面随机。
 * 选 v7 而不是 v4，是因为它天然按创建时间排序，列出来能看出先后。
 * 只在笔记第一次发布时生成，之后永不改写。
 */
function newUuid() {
	const bytes = crypto.randomBytes(16);
	bytes.writeUIntBE(Date.now(), 0, 6);
	bytes[6] = (bytes[6] & 0x0f) | 0x70;
	bytes[8] = (bytes[8] & 0x3f) | 0x80;
	const hex = bytes.toString('hex');
	return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function today() {
	const d = new Date();
	const pad = (n) => String(n).padStart(2, '0');
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function formatDate(value) {
	const date = value instanceof Date ? value : new Date(value);
	if (Number.isNaN(date.valueOf())) return '';
	const pad = (n) => String(n).padStart(2, '0');
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function relativeToVault(file) {
	return path.relative(VAULT, file).split(path.sep).join('/');
}

function relativeToBlog(file) {
	return path.relative(BLOG_ROOT, file).split(path.sep).join('/');
}

function prettyUrl(url) {
	try {
		return decodeURI(url);
	} catch {
		return url;
	}
}

function countWords(markdown) {
	const text = String(markdown ?? '');
	const cjk = text.match(/[\u3400-\u9fff]/g)?.length ?? 0;
	const latin = text.match(/[A-Za-z0-9][A-Za-z0-9_+#.-]*/g)?.length ?? 0;
	return cjk + latin;
}

function readText(file) {
	return fs.readFileSync(file, 'utf8');
}

function writeText(file, text) {
	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(file, text, 'utf8');
}

/* ------------------------------------------------------------------ */
/* frontmatter                                                          */
/* ------------------------------------------------------------------ */

const FIXED_KEYS = [
	'tags',
	'type',
	'title',
	'role',
	'创建',
	'date',
	'更新',
	'updated',
	'publish',
	'blog_slug',
	'blog_tags',
	'blog_description',
	'blog_order',
	'aliases',
	'agent',
];

function parseDoc(source) {
	const match = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(String(source));
	if (!match) return { data: {}, keys: [], body: String(source), hasFrontmatter: false };

	const data = {};
	const keys = [];
	let listKey = null;

	for (const rawLine of match[1].split(/\r?\n/)) {
		if (!rawLine.trim() || rawLine.trim().startsWith('#')) continue;

		const item = /^\s*-\s+(.*)$/.exec(rawLine);
		if (item && listKey) {
			data[listKey].push(unquote(item[1]));
			continue;
		}

		const pair = /^([^:\n]+?):\s*(.*)$/.exec(rawLine);
		if (!pair) continue;

		const key = pair[1].trim();
		const value = pair[2].trim();
		listKey = null;
		if (!(key in data)) keys.push(key);

		if (!value) {
			data[key] = [];
			listKey = key;
			continue;
		}

		if (value.startsWith('[') && value.endsWith(']')) {
			data[key] = value
				.slice(1, -1)
				.split(',')
				.map((part) => unquote(part))
				.filter(Boolean);
			continue;
		}

		if (/^(true|yes)$/i.test(value)) {
			data[key] = true;
		} else if (/^(false|no)$/i.test(value)) {
			data[key] = false;
		} else if (/^-?\d+(?:\.\d+)?$/.test(value)) {
			data[key] = Number(value);
		} else {
			data[key] = unquote(value);
		}
	}

	return { data, keys, body: String(source).slice(match[0].length), hasFrontmatter: true };
}

function formatScalar(value) {
	if (typeof value === 'boolean') return value ? 'true' : 'false';
	if (typeof value === 'number') return String(value);
	const text = String(value ?? '')
		.replace(/\r?\n/g, ' ')
		.trim();
	if (!text) return '""';
	const plain = /^[\p{L}\p{N}][\p{L}\p{N} _\-·+.，。、（）()]*$/u.test(text);
	const booleanLike = /^(true|false|yes|no|null)$/i.test(text);
	if (plain && !booleanLike) return text;
	if (text.includes('"') && !text.includes("'")) return `'${text}'`;
	return JSON.stringify(text);
}

function formatKey(key, value) {
	if (Array.isArray(value)) {
		if (value.length === 0) return `${key}: []`;
		return `${key}:\n${value.map((item) => `  - ${formatScalar(item)}`).join('\n')}`;
	}
	return `${key}: ${formatScalar(value)}`;
}

function serializeDoc(doc) {
	const { data, keys } = doc;
	const ordered = [
		...FIXED_KEYS.filter((key) => key in data),
		...keys.filter((key) => !FIXED_KEYS.includes(key) && key in data),
		...Object.keys(data).filter((key) => !FIXED_KEYS.includes(key) && !keys.includes(key)),
	];
	const lines = ordered.map((key) => formatKey(key, data[key]));
	const body = String(doc.body).replace(/^\n+/, '').replace(/\s+$/, '');
	return `---\n${lines.join('\n')}\n---\n\n${body}\n`;
}

function firstH1(body) {
	const match = /^#\s+(.+?)\s*$/m.exec(String(body ?? ''));
	return match ? match[1].trim() : '';
}

function noteTitle(doc, file) {
	const data = doc.data ?? {};
	const title = data.title ?? data.标题;
	if (typeof title === 'string' && title.trim()) return title.trim();
	const heading = firstH1(doc.body);
	if (heading) return heading;
	return path.basename(file, '.md');
}

/* ------------------------------------------------------------------ */
/* Obsidian vault                                                       */
/* ------------------------------------------------------------------ */

let vaultCache = null;

function scanVault() {
	if (vaultCache) return vaultCache;
	if (!fs.existsSync(VAULT)) {
		fail(`找不到 Obsidian vault：${VAULT}\n在 config.json 里改 vaultDir，或设置 OBSIDIAN_DIR。`);
	}
	vaultCache = walkMarkdown(VAULT).map((file) => {
		const source = readText(file);
		const doc = parseDoc(source);
		const rel = relativeToVault(file);
		return {
			file,
			rel,
			dir: path.dirname(rel),
			base: path.basename(file, '.md'),
			doc,
			body: doc.body,
			title: noteTitle(doc, file),
			publish: isTruthy(doc.data.publish),
			words: countWords(doc.body),
		};
	});
	return vaultCache;
}

let imageIndexCache = null;

function imageIndex() {
	if (!imageIndexCache) imageIndexCache = walkImages(VAULT);
	return imageIndexCache;
}

function resolveImage(reference, noteDir) {
	const clean = decodeURI(String(reference).split(/[?#]/)[0]);
	if (!clean || /^(https?:|data:|\/)/i.test(clean)) return null;
	const candidates = [
		path.resolve(noteDir, clean),
		path.resolve(noteDir, 'assets', clean),
		path.resolve(VAULT, clean),
	];
	const exact = candidates.find((candidate) => fs.existsSync(candidate));
	if (exact) return exact;
	const byName = imageIndex().get(path.basename(clean));
	return byName && byName.length === 1 ? byName[0] : null;
}

function collectImageRefs(body) {
	const refs = [];
	for (const match of String(body).matchAll(/!\[\[([^[\]|]+?)(?:\|([^\]]+))?\]\]/g)) {
		refs.push(match[1].trim());
	}
	for (const match of String(body).matchAll(/!\[[^\]]*\]\(\s*(<[^>]+>|[^)\s]+)[^)]*\)/g)) {
		refs.push(match[1].replace(/^<|>$/g, ''));
	}
	for (const match of String(body).matchAll(/<img\b[^>]*\bsrc=["']([^"']+)["']/gi)) {
		refs.push(match[1]);
	}
	return [...new Set(refs.filter((ref) => IMAGE_EXT.test(ref)))];
}

// 笔记换目录时，引用到的图片跟着走，否则 Obsidian 里的相对链接会断
function moveNoteImages(note, target, analysis) {
	const fromDir = path.dirname(note.file);
	const toDir = path.dirname(target);
	if (path.resolve(fromDir) === path.resolve(toDir)) return { moved: 0, conflicts: 0 };

	let moved = 0;
	let conflicts = 0;
	for (const image of analysis.images) {
		if (!image.found) continue;
		const rel = path.relative(fromDir, image.found);
		if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) continue;

		const dest = path.join(toDir, rel);
		if (fs.existsSync(dest)) {
			try {
				const same = fs.readFileSync(image.found).equals(fs.readFileSync(dest));
				if (same) {
					fs.rmSync(image.found);
					moved += 1;
				} else {
					conflicts += 1;
				}
			} catch {
				conflicts += 1;
			}
			continue;
		}

		fs.mkdirSync(path.dirname(dest), { recursive: true });
		try {
			fs.renameSync(image.found, dest);
			moved += 1;
		} catch {
			conflicts += 1;
		}
	}
	return { moved, conflicts };
}

function findVaultNote(query) {
	const notes = scanVault();
	const raw = String(query ?? '').trim();
	if (!raw) fail('没有给笔记标题或路径。');

	const absolute = path.resolve(process.cwd(), raw);
	if (fs.existsSync(absolute) && fs.statSync(absolute).isFile()) {
		const real = fs.realpathSync(absolute);
		const hit = notes.find((note) => fs.realpathSync(note.file) === real);
		if (!hit) fail(`${raw} 不在 Obsidian vault 里：${VAULT}`);
		return hit;
	}

	const key = raw.replace(/\.md$/i, '').replace(/\s+/g, ' ').trim().toLowerCase();
	const matches = notes.filter(
		(note) =>
			sameKey(note.base, key) ||
			sameKey(note.title, key) ||
			sameKey(note.rel, key) ||
			sameKey(note.rel.replace(/\.md$/i, ''), key) ||
			sameKey(note.dir + '/' + note.base, key),
	);

	if (matches.length === 1) return matches[0];
	if (matches.length === 0) fail(`vault 里找不到「${raw}」。用 blog.mjs list 看草稿。`);
	fail(
		`「${raw}」匹配到多篇笔记，请写得更具体：\n` +
			matches.map((note) => `  · ${note.rel}`).join('\n'),
	);
}

/* ------------------------------------------------------------------ */
/* 已发布的博客笔记                                                    */
/* ------------------------------------------------------------------ */

let libCache = null;

async function wikilinks() {
	if (libCache) return libCache;
	const file = path.join(BLOG_ROOT, 'src/lib/wikilinks.mjs');
	if (!fs.existsSync(file)) {
		fail(`博客仓库缺少 ${relativeToBlog(file)}，无法解析双链。`);
	}
	libCache = await import(pathToFileURL(file).href);
	return libCache;
}

function loadPublished(lib) {
	const records = lib.loadNoteIndex(NOTES_DIR);
	const parsed = walkMarkdown(NOTES_DIR).map((file) => {
		const source = readText(file);
		const doc = parseDoc(source);
		return {
			file,
			rel: path.relative(NOTES_DIR, file).split(path.sep).join('/'),
			doc,
			title: noteTitle(doc, file),
			body: doc.body,
		};
	});

	const byTitle = new Map();
	for (const item of parsed) if (!byTitle.has(item.title)) byTitle.set(item.title, item);

	return records.map((record) => {
		const hit =
			byTitle.get(record.title) ??
			parsed.find((item) => item.rel.replace(/\.md$/i, '') === record.id);
		const data = hit?.doc.data ?? {};
		const slug = typeof record.slug === 'string' ? record.slug : undefined;
		return {
			id: record.id,
			title: record.title,
			slug,
			aliases: record.aliases ?? [],
			source: record.source,
			url: lib.noteUrl(slug ?? record.id),
			file: hit?.file,
			rel: hit?.rel,
			body: hit?.body ?? '',
			tags: asList(data.tags),
			description: typeof data.description === 'string' ? data.description : '',
			role: typeof data.role === 'string' ? data.role : 'topic',
			date: String(data.date ?? ''),
		};
	});
}

function makeResolver(lib, notes) {
	return lib.createResolver(
		notes.map((note) => ({
			id: note.id,
			title: note.title,
			slug: note.slug,
			aliases: note.aliases,
			source: note.source,
		})),
	);
}

function resolveTarget(lib, resolver, target) {
	const link = typeof target === 'string' ? { kind: 'wiki', target } : target;
	return link.kind === 'wiki' ? resolver(link.target) : lib.resolveNotePath(resolver, link.target);
}

/* ------------------------------------------------------------------ */
/* 摘要 / 标签 / 相关性                                                */
/* ------------------------------------------------------------------ */

const STOP_BIGRAMS = new Set([
	'一个',
	'我们',
	'你们',
	'他们',
	'可以',
	'这个',
	'那个',
	'就是',
	'不是',
	'什么',
	'因为',
	'所以',
	'但是',
	'如果',
	'已经',
	'需要',
	'进行',
	'通过',
	'使用',
	'以及',
	'或者',
	'对于',
	'这些',
	'那些',
	'时候',
	'问题',
	'方法',
	'内容',
	'数据',
	'部分',
	'这样',
	'那样',
	'没有',
	'还有',
	'然后',
	'现在',
	'开始',
	'完成',
	'这是',
	'那是',
]);

const STOP_WORDS = new Set([
	'the',
	'and',
	'for',
	'with',
	'that',
	'this',
	'from',
	'into',
	'your',
	'you',
	'are',
	'was',
	'were',
	'not',
	'but',
	'can',
	'how',
	'why',
	'what',
	'when',
	'where',
	'which',
	'will',
	'would',
	'should',
	'could',
	'have',
	'has',
	'had',
	'its',
	'it',
	'is',
	'to',
	'of',
	'in',
	'on',
	'at',
	'by',
	'as',
	'or',
	'an',
	'a',
]);

function tokens(text) {
	const out = new Set();
	const raw = String(text ?? '');

	for (const word of raw.toLowerCase().match(/[a-z0-9][a-z0-9_+#.-]*/g) ?? []) {
		if (word.length > 1 && !STOP_WORDS.has(word)) out.add(word);
	}

	for (const run of raw.match(/[\u3400-\u9fff]+/g) ?? []) {
		if (run.length === 1) {
			out.add(run);
			continue;
		}
		for (let i = 0; i < run.length - 1; i += 1) {
			const bigram = run.slice(i, i + 2);
			if (!STOP_BIGRAMS.has(bigram)) out.add(bigram);
		}
	}

	return out;
}

function stripMarkdown(text) {
	return String(text ?? '')
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/%%[\s\S]*?%%/g, '')
		.replace(/```[\s\S]*?```/g, '')
		.replace(/~~~[\s\S]*?~~~/g, '')
		.replace(/\$\$[\s\S]*?\$\$/g, '')
		.replace(/!\[\[[^\]]*\]\]/g, '')
		.replace(/!\[[^\]]*\]\([^)]*\)/g, '')
		.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
		.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
		.replace(/\[\[([^\]]+)\]\]/g, '$1')
		.replace(/<img\b[^>]*>/gi, '')
		.replace(/<[^>]+>/g, '')
		.replace(/`([^`]*)`/g, '$1')
		.replace(/[*_~]{1,3}([^*_~]+)[*_~]{1,3}/g, '$1')
		.replace(/^[ \t]*>[ \t]?/gm, '')
		.replace(/\[![A-Za-z]+\][+-]?/g, '')
		.replace(/\|/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();
}

function deriveDescription(body) {
	const text = String(body)
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/%%[\s\S]*?%%/g, '')
		.replace(/```[\s\S]*?```/g, '')
		.replace(/~~~[\s\S]*?~~~/g, '');

	for (const block of text.split(/\n\s*\n/)) {
		const trimmed = block.trim();
		if (!trimmed) continue;
		if (/^#{1,6}\s/.test(trimmed)) continue;
		if (/^\$\$/.test(trimmed)) continue;
		if (/^\|/.test(trimmed)) continue;
		if (/^!\[/.test(trimmed) || /^<img/i.test(trimmed)) continue;

		const plain = stripMarkdown(trimmed);
		if (plain.length < 18) continue;
		if (plain.length <= 96) return plain.replace(/[。；;]$/, '') + '。';
		const head = plain.slice(0, 110);
		const cut = Math.max(head.lastIndexOf('。'), head.lastIndexOf('；'), head.lastIndexOf('！'), head.lastIndexOf('？'));
		return cut > 40 ? head.slice(0, cut + 1) : head.slice(0, 100) + '…';
	}

	return '';
}

function existingTags(lib) {
	const counts = new Map();
	for (const note of loadPublished(lib)) {
		for (const tag of note.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
	}
	return counts;
}

function deriveTags(title, body, counts) {
	const picked = [];
	const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-CN'));
	for (const [tag] of sorted) {
		if (picked.length >= 3) break;
		if (title.includes(tag)) picked.push(tag);
	}
	if (picked.length === 0) {
		const text = `${title}\n${stripMarkdown(body)}`;
		for (const [tag] of sorted) {
			if (picked.length >= 2) break;
			if (text.includes(tag)) picked.push(tag);
		}
	}
	return picked;
}

function scoreCandidate(noteTitleText, noteBody, noteTags, candidate) {
	let score = 0;
	const reasons = [];

	const sharedTags = noteTags.filter((tag) => candidate.tags.includes(tag));
	if (sharedTags.length) {
		score += Math.min(15, 5 * sharedTags.length);
		reasons.push(`共同标签 ${sharedTags.slice(0, 3).join('、')}`);
	}

	const selfTokens = tokens(noteTitleText);
	const candTokens = tokens(candidate.title);
	const sharedTokens = [...selfTokens].filter((token) => candTokens.has(token));
	if (sharedTokens.length) {
		score += Math.min(12, 3 * sharedTokens.length);
		reasons.push(`标题相近 ${sharedTokens.slice(0, 3).join('、')}`);
	}

	const aliases = candidate.aliases ?? [];
	const mentioned = [candidate.title, ...aliases].find((name) => name && noteBody.includes(name));
	if (mentioned) {
		score += 8;
		reasons.push(`正文提到「${mentioned}」`);
	}

	if (candidate.body.includes(noteTitleText)) {
		score += 6;
		reasons.push('对方正文提到过本篇');
	}

	if (candidate.role === 'overview' && (sharedTags.length || sharedTokens.length)) score += 2;

	return { score, reasons };
}

function suggestRelated(lib, note, { limit = 6 } = {}) {
	const published = loadPublished(lib);
	const resolver = makeResolver(lib, published);
	const already = new Set();

	const data = note.doc?.data ?? {};
	const tags =
		note.tags ??
		asList(data.blog_tags ?? data.tags).filter((tag) => !INTERNAL_TAGS.has(tag));

	for (const link of lib.extractLinkTargets(note.body)) {
		const hit = resolveTarget(lib, resolver, link);
		if (hit) already.add(hit.id);
	}

	return published
		.filter((candidate) => !sameKey(candidate.title, note.title) && !already.has(candidate.id))
		.map((candidate) => ({
			...candidate,
			...scoreCandidate(note.title, note.body, tags, candidate),
		}))
		.filter((candidate) => candidate.score > 0)
		.sort((a, b) => b.score - a.score || String(b.date).localeCompare(String(a.date)))
		.slice(0, limit);
}

/* ------------------------------------------------------------------ */
/* 检查                                                                */
/* ------------------------------------------------------------------ */

async function analyzeNote(note, lib) {
	const published = loadPublished(lib);
	const resolver = makeResolver(lib, published);

	const links = [];
	for (const link of lib.extractLinkTargets(note.body)) {
		const hit = resolveTarget(lib, resolver, link);
		if (hit) {
			links.push({ raw: link.target, title: hit.title, url: lib.noteUrl(hit.slug ?? hit.id), ok: true });
			continue;
		}
		const raw = link.target.replace(/^\.?\//, '');
		const inVault = scanVault().find(
			(item) => sameKey(item.title, raw) || sameKey(item.base, raw) || sameKey(item.rel, raw),
		);
		links.push({
			raw,
			ok: false,
			reason: inVault ? (inVault.publish ? '已发布但还没同步' : 'vault 里还没发布') : '找不到目标',
			vaultRel: inVault?.rel,
		});
	}

	const images = collectImageRefs(note.body).map((ref) => {
		const found = resolveImage(ref, path.dirname(note.file));
		const byName = imageIndex().get(path.basename(ref)) ?? [];
		return { ref, found, ambiguous: !found && byName.length > 1 ? byName : null };
	});

	const h1 = firstH1(note.body);
	const data = note.doc.data;
	const collisions = scanVault().filter(
		(item) => item.file !== note.file && (sameKey(item.title, note.title) || sameKey(item.base, note.title)),
	);
	const aliasCollisions = [];
	for (const alias of asList(data.aliases ?? data.别名)) {
		const hit = resolver(alias);
		if (hit && !sameKey(hit.title, note.title)) aliasCollisions.push({ alias, title: hit.title });
	}

	return { published, links, images, h1, collisions, aliasCollisions };
}

function printAnalysis(note, analysis, computed) {
	const tags = computed?.tags ?? asList(note.doc.data.blog_tags ?? note.doc.data.tags);
	const published = analysis.links.filter((link) => link.ok);
	const missing = analysis.links.filter((link) => !link.ok);
	const badImages = analysis.images.filter((image) => !image.found);

	console.log(`检查  ${note.title}`);
	console.log(`  文件    ${note.file}`);
	console.log(`  字数    ${note.words}`);
	console.log(`  状态    ${note.publish ? '已发布' : '草稿（publish: false）'}`);
	console.log(`  角色    ${computed?.role ?? note.doc.data.role ?? '（未设置）'}`);
	console.log(`  标签    ${tags.length ? tags.join('、') : '（未设置）'}`);
	console.log(`  摘要    ${computed?.description || note.doc.data.blog_description || '（发布时自动提取）'}`);
	console.log(`  双链    ${published.length} 条可解析${missing.length ? `，${missing.length} 条有问题` : ''}`);
	console.log(`  图片    ${analysis.images.length} 张${badImages.length ? `，${badImages.length} 张找不到` : '（都能找到）'}`);

	const warnings = [];
	if (analysis.h1 && !sameKey(analysis.h1, note.title)) {
		warnings.push(`正文 H1「${analysis.h1}」和标题「${note.title}」不一致，博客页会出现两个标题`);
	}
	if (!analysis.h1) warnings.push('正文没有 H1，publish 会自动补一个');
	if (analysis.collisions.length) {
		warnings.push(
			`vault 里有同名笔记：${analysis.collisions.map((item) => item.rel).join('、')}（双链会歧义）`,
		);
	}
	if (analysis.aliasCollisions.length) {
		warnings.push(
			`别名和已发布笔记冲突：${analysis.aliasCollisions
				.map((item) => `${item.alias} → ${item.title}`)
				.join('、')}`,
		);
	}
	for (const link of missing) {
		warnings.push(`双链「${link.raw}」${link.reason}${link.vaultRel ? `（${link.vaultRel}）` : ''}`);
	}
	for (const image of badImages) {
		warnings.push(
			image.ambiguous
				? `图片「${image.ref}」有 ${image.ambiguous.length} 个同名文件，同步时无法确定用哪张`
				: `图片「${image.ref}」找不到`,
		);
	}
	if (analysis.links.length === 0) warnings.push('还没有任何双链，发布前建议跑 link --write');
	if (note.words < 200) warnings.push(`正文只有 ${note.words} 字，确认不是半成品`);

	if (warnings.length) {
		console.log('\n提示');
		for (const warning of warnings) console.log(`  ! ${warning}`);
	} else {
		console.log('\n没有发现问题。');
	}
}

/* ------------------------------------------------------------------ */
/* 双链写入                                                            */
/* ------------------------------------------------------------------ */

function insertRelated(body, titles) {
	const normalise = (value) => String(value).replace(/\.md$/i, '').trim().toLowerCase();
	const existing = new Set(
		[...String(body).matchAll(/!?\[\[([^[\]\n]+)\]\]/g)].map((match) =>
			normalise(match[1].split('|')[0].split('#')[0]),
		),
	);
	const missing = titles.filter((title) => !existing.has(normalise(title)));
	if (missing.length === 0) return { body, added: [] };

	const block = missing.map((title) => `- [[${title}]]`).join('\n');
	const heading = /^##[ \t]+相关[ \t]*$/m.exec(body);

	if (!heading) {
		return { body: `${body.replace(/\s+$/, '')}\n\n## 相关\n\n${block}\n`, added: missing };
	}

	const sectionStart = heading.index + heading[0].length;
	const rest = body.slice(sectionStart);
	const nextHeading = /\n##[ \t]/.exec(rest);
	const sectionEnd = nextHeading ? sectionStart + nextHeading.index : body.length;
	const head = body.slice(0, sectionEnd).replace(/\s+$/, '');
	const after = body.slice(sectionEnd).replace(/^\n+/, '');

	return {
		body: `${head}\n${block}${after ? `\n\n${after}` : '\n'}`,
		added: missing,
	};
}

/* ------------------------------------------------------------------ */
/* 发布元数据                                                          */
/* ------------------------------------------------------------------ */

function inferRole(note) {
	if (note.rel.startsWith(`${STRUCTURE_DIR}/`)) return 'overview';
	const type = String(note.doc.data.type ?? '').trim();
	if (['总览', '结构', 'overview'].includes(type)) return 'overview';
	if (['模型', 'model'].includes(type)) return 'model';
	if (/总览|索引|地图|导航/.test(note.title)) return 'overview';
	return 'topic';
}

function listFlag(flags, name) {
	const value = flags[name];
	if (value === undefined || value === true) return [];
	return [].concat(value).flatMap((item) =>
		String(item)
			.split(/[,，]/)
			.map((part) => part.trim())
			.filter(Boolean),
	);
}

function computeMeta(note, flags, lib) {
	const data = note.doc.data;
	const warnings = [];

	if (flags.as !== undefined && flags.as !== true && !['agent', 'human'].includes(flags.as)) {
		fail(`--as 只能是 agent / human，收到「${flags.as}」`);
	}

	const title = note.title;
	let role = typeof flags.role === 'string' ? flags.role : '';
	if (role && !ROLES.has(role)) fail(`--role 只能是 overview / topic / model，收到「${role}」`);
	if (!role) role = typeof data.role === 'string' && ROLES.has(data.role) ? data.role : '';
	if (!role) role = inferRole(note);

	let tags = listFlag(flags, 'tags');
	if (!tags.length) tags = asList(data.blog_tags);
	if (!tags.length) tags = asList(data.tags).filter((tag) => !INTERNAL_TAGS.has(tag));
	if (!tags.length) tags = deriveTags(title, note.body, existingTags(lib));
	tags = [...new Set(tags)].slice(0, 6);

	let description = typeof flags.desc === 'string' ? flags.desc.trim() : '';
	if (!description) description = String(data.blog_description ?? '').trim();
	if (!description) description = deriveDescription(note.body);

	let aliases = listFlag(flags, 'aliases');
	if (!aliases.length) aliases = asList(data.aliases ?? data.别名);
	aliases = [...new Set(aliases)].slice(0, 8);

	const slug = typeof flags.slug === 'string' ? safePath(flags.slug) : String(data.blog_slug ?? '');

	let order;
	const rawOrder =
		typeof flags.order === 'string' || typeof flags.order === 'number'
			? flags.order
			: (data.blog_order ?? data.order);
	if (rawOrder !== undefined && rawOrder !== '' && !Number.isNaN(Number(rawOrder))) {
		order = Number(rawOrder);
	}

	let agent;
	if (flags.as === 'agent') agent = true;
	else if (flags.as === 'human') agent = false;
	else agent = isTruthy(data.agent) || note.rel.startsWith(`${AGENT_DIR}/`);

	if (!tags.length) warnings.push('没有合适的标签；用 --tags a,b 指定 2–4 个');
	if (tags.length > 5) warnings.push(`标签有 ${tags.length} 个，偏多，建议 2–4 个`);
	if (role === 'overview') warnings.push('总览类文章：记得在正文里给出主线与阅读顺序');
	if (!description) warnings.push('没能自动提取摘要；用 --desc 写一句');
	if (agent) warnings.push('这篇会归到「Agent 整理」，不进个人笔记列表（要算个人文章用 --as human）');

	const heading = firstH1(note.body);
	if (heading && !sameKey(heading, title)) {
		warnings.push(`正文 H1「${heading}」和标题「${title}」不一致，页面会出现两个标题`);
	}
	if (asList(data.tags).some((tag) => !INTERNAL_TAGS.has(tag)) && tags.length === 0) {
		warnings.push('frontmatter 的 tags 全是内部标签，博客标签会为空');
	}

	return { title, role, tags, description, aliases, slug, order, agent, warnings };
}

function destinationFor(note, meta, flags, lib) {
	if (flags['no-move'] === true) return note.file;

	if (meta.agent) {
		let series = typeof flags.series === 'string' ? safePath(flags.series) : '';
		if (!series && note.rel.startsWith(`${AGENT_DIR}/`)) {
			const rest = note.rel.slice(AGENT_DIR.length + 1).split('/');
			series = rest.slice(0, -1).join('/');
		}
		return path.join(VAULT, AGENT_DIR, series, `${safeName(meta.title)}.md`);
	}

	if (meta.role === 'overview') {
		return path.join(VAULT, STRUCTURE_DIR, `${safeName(meta.title)}.md`);
	}
	return path.join(VAULT, PERMANENT_DIR, `${safeName(meta.title)}.md`);
}

function readManifest() {
	try {
		const data = JSON.parse(readText(MANIFEST_FILE));
		return data && typeof data === 'object' ? data : { generated: {} };
	} catch {
		return { generated: {} };
	}
}

/* ------------------------------------------------------------------ */
/* 同步 / 状态                                                         */
/* ------------------------------------------------------------------ */

function runSync() {
	const script = path.join(BLOG_ROOT, 'scripts/sync-obsidian.mjs');
	if (!fs.existsSync(script)) fail(`找不到同步脚本：${relativeToBlog(script)}`);

	const result = spawnSync(process.execPath, [script], {
		cwd: BLOG_ROOT,
		env: { ...process.env, OBSIDIAN_DIR: VAULT },
		encoding: 'utf8',
		timeout: 120000,
		maxBuffer: 10 * 1024 * 1024,
	});

	if (result.error) fail(`同步脚本执行失败：${result.error.message}`);
	if (result.status !== 0) {
		fail(`同步失败：\n${tail(result.stdout)}\n${tail(result.stderr)}`);
	}
	return result.stdout;
}

function runAboutSync() {
	const file = path.join(BLOG_ROOT, 'src/content/pages/about.md');
	const before = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';

	const script = path.join(BLOG_ROOT, 'scripts/sync-about.mjs');
	if (!fs.existsSync(script)) return false;

	const result = spawnSync(process.execPath, [script], {
		cwd: BLOG_ROOT,
		env: { ...process.env, OBSIDIAN_DIR: VAULT },
		encoding: 'utf8',
		timeout: 60000,
		maxBuffer: 10 * 1024 * 1024,
	});

	if (result.error || result.status !== 0) {
		console.warn(`  ! About 同步跳过：${tail(result.stderr || result.stdout, 4)}`);
		return false;
	}

	const after = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
	return before !== after;
}

function readState() {
	try {
		const data = JSON.parse(readText(STATE_FILE));
		return Array.isArray(data.pending) ? data : { pending: [] };
	} catch {
		return { pending: [] };
	}
}

function writeState(state) {
	writeText(STATE_FILE, `${JSON.stringify(state, null, 2)}\n`);
}

function upsertPending(entry) {
	const state = readState();
	state.pending = state.pending.filter((item) => item.target !== entry.target);
	state.pending.push(entry);
	state.updatedAt = new Date().toISOString();
	writeState(state);
}

function publishedRecordFor(lib, title, targetRel) {
	const index = lib.loadNoteIndex(NOTES_DIR);
	const base = path.basename(targetRel, '.md');
	const byPath = index.find(
		(record) =>
			sameKey(String(record.id).split('/').pop(), base) ||
			sameKey(record.slug ?? '', base),
	);
	if (byPath) return byPath;

	const normalize = (value) => String(value ?? '').replace(/\\(["\\])/g, '$1');
	const candidates = index.filter((record) => sameKey(normalize(record.title), title));
	const record =
		candidates.find((item) => sameKey(item.id.split('/').pop(), base)) ?? candidates[0];
	if (!record) fail(`同步产物里找不到「${title}」，检查 sync 输出。`);
	return record;
}

async function verifyPublished(lib, title, targetRel) {
	const file = path.join(NOTES_DIR, targetRel);
	if (!fs.existsSync(file)) fail(`同步后没有生成 ${relativeToBlog(file)}。`);

	const doc = parseDoc(readText(file));
	if (!sameKey(noteTitle(doc, file), title)) {
		fail(`同步后的标题是「${noteTitle(doc, file)}」，和「${title}」不一致。`);
	}
	if (!readText(file).includes(SYNC_MARKER)) {
		fail(`${relativeToBlog(file)} 不是同步产物（缺少 synced 标记），拒绝覆盖。`);
	}

	const record = publishedRecordFor(lib, title, targetRel);
	return { file, record };
}

/* ------------------------------------------------------------------ */
/* 命令：new                                                           */
/* ------------------------------------------------------------------ */

async function cmdNew(positional, flags) {
	const title = String(flags.title ?? positional.join(' ')).trim();
	if (!title) fail('请给出标题：blog.mjs new "标题"');

	const lib = await wikilinks();
	const published = loadPublished(lib);
	const notes = scanVault();

	const conflicts = notes.filter(
		(note) => sameKey(note.title, title) || sameKey(note.base, title),
	);
	if (conflicts.length) {
		fail(
			`已经有同名笔记，不能重复创建：\n` +
				conflicts.map((note) => `  · ${note.rel}`).join('\n') +
				'\n换一个标题，或直接接着写上面这篇。',
		);
	}

	const publishedConflict = published.find((note) => sameKey(note.title, title));
	if (publishedConflict) {
		fail(`博客里已经有同名文章「${publishedConflict.title}」（${publishedConflict.url}），换一个标题。`);
	}
	const aliasConflict = published.find((note) =>
		note.aliases.some((alias) => sameKey(alias, title)),
	);
	if (aliasConflict) {
		fail(`「${title}」已经是「${aliasConflict.title}」的别名，双链会歧义。换一个标题。`);
	}

	const agent = flags.agent === true || flags.as === 'agent' || typeof flags.series === 'string';
	const role = typeof flags.role === 'string' ? flags.role : 'topic';
	if (!ROLES.has(role)) fail(`--role 只能是 overview / topic / model，收到「${role}」`);

	const series = typeof flags.series === 'string' ? safePath(flags.series) : '';
	const dir = agent
		? path.join(VAULT, AGENT_DIR, series)
		: path.join(VAULT, DRAFT_DIR);
	const file = path.join(dir, `${safeName(title)}.md`);

	if (fs.existsSync(file)) fail(`文件已存在：${file}`);

	const tags = listFlag(flags, 'tags');
	const aliases = listFlag(flags, 'aliases');
	const description = typeof flags.desc === 'string' ? flags.desc.trim() : '';

	const data = {
		tags: ['卡片盒', '永久'],
		type: '永久',
		role,
		创建: today(),
		更新: today(),
		publish: false,
	};
	if (tags.length) data.blog_tags = tags;
	if (description) data.blog_description = description;
	if (aliases.length) data.aliases = aliases;
	if (agent) data.agent = true;
	if (typeof flags.order === 'string' && !Number.isNaN(Number(flags.order))) {
		data.blog_order = Number(flags.order);
	}

	const hint = agent
		? '%% Agent 整理稿。写完后回到会话里说「发布」。%%'
		: '%% 写正文。不用管 frontmatter、标签、目录；写完回到会话里说「发布」即可。%%';
	const body = `# ${title}\n\n${hint}\n`;
	const doc = { data, keys: Object.keys(data), body, hasFrontmatter: true };

	writeText(file, serializeDoc(doc));
	vaultCache = null;

	const vaultName = path.basename(VAULT);
	const relNoExt = path.relative(VAULT, file).replace(/\.md$/i, '').split(path.sep).join('/');
	const uri = `obsidian://open?vault=${encodeURIComponent(vaultName)}&file=${encodeURIComponent(relNoExt)}`;

	console.log('✓ 草稿已创建');
	console.log(`  标题    ${title}`);
	console.log(`  文件    ${file}`);
	console.log(`  目录    ${path.relative(VAULT, path.dirname(file)) || '.'}/`);
	console.log(`  角色    ${role}（${ROLE_LABELS[role]}）`);
	if (agent) console.log(`  归类    Agent 整理${series ? ` · ${series}` : ''}`);
	console.log(`  Obsidian ${uri}`);
	console.log('\n直接写正文即可。写完回到会话里说「发布」，剩下的交给 Agent。');
}

/* ------------------------------------------------------------------ */
/* 命令：list / tags / status                                          */
/* ------------------------------------------------------------------ */

async function cmdList(positional, flags) {
	const lib = await wikilinks();
	const notes = scanVault();
	const draftDir = path.join(VAULT, DRAFT_DIR);
	const drafts = notes
		.filter((note) => note.file.startsWith(draftDir + path.sep))
		.sort((a, b) => fs.statSync(b.file).mtimeMs - fs.statSync(a.file).mtimeMs);
	const published = loadPublished(lib);

	console.log(`草稿（${DRAFT_DIR}）`);
	if (drafts.length === 0) {
		console.log('  还没有草稿。用 blog.mjs new "标题" 建一篇。');
	} else {
		for (const note of drafts) {
			const mtime = formatDate(fs.statSync(note.file).mtime);
			const state = note.publish ? '已发布，等待同步' : '未发布';
			console.log(`  · ${note.title}`);
			console.log(`    ${note.rel}  ·  ${note.words} 字  ·  ${mtime}  ·  ${state}`);
		}
	}

	const agentNotes = notes.filter((note) => note.publish && note.rel.startsWith(`${AGENT_DIR}/`));
	console.log(`\n已发布 ${published.length} 篇${agentNotes.length ? `（其中 Agent 整理 ${agentNotes.length} 篇）` : ''}`);
	const recent = [...published].sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 5);
	for (const note of recent) console.log(`  · ${note.title}  ${prettyUrl(note.url)}`);

	const pending = readState().pending;
	if (pending.length) {
		console.log(`\n等待 ship（已同步未提交）：${pending.length} 篇`);
		for (const item of pending) console.log(`  · ${item.title}  ${prettyUrl(item.url)}`);
	}
}

async function cmdTags() {
	const lib = await wikilinks();
	const counts = existingTags(lib);
	const signed = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-CN'));

	if (signed.length === 0) {
		console.log('还没有标签。');
		return;
	}
	console.log(`已有标签（${signed.length} 个）—— 新文章优先复用，别造一次性标签`);
	for (const [tag, count] of signed) console.log(`  ${String(count).padStart(2)}  ${tag}`);
}

async function cmdStatus() {
	const lib = await wikilinks();
	const notes = scanVault();
	const published = loadPublished(lib);
	const state = readState();
	const branch = spawnSync('git', ['-C', BLOG_ROOT, 'rev-parse', '--abbrev-ref', 'HEAD'], {
		encoding: 'utf8',
	}).stdout?.trim();

	const status = spawnSync('git', ['-C', BLOG_ROOT, 'status', '--porcelain'], { encoding: 'utf8' })
		.stdout ?? '';
	const dirty = status
		.split('\n')
		.filter(Boolean)
		.map((line) => line.slice(3).trim())
		.filter((file) => /^(src\/content\/|public\/images\/obsidian\/)/.test(file));

	console.log(`博客仓库  ${BLOG_ROOT}  (${branch || '?'})`);
	console.log(`Vault      ${VAULT}`);
	console.log(`草稿       ${notes.filter((note) => path.dirname(note.file) === path.join(VAULT, DRAFT_DIR)).length} 篇`);
	console.log(`已发布     ${published.length} 篇`);
	console.log(`未提交     ${dirty.length} 个内容文件${dirty.length ? '：' : ''}`);
	for (const file of dirty.slice(0, 8)) console.log(`  · ${file}`);
	if (dirty.length > 8) console.log(`  …还有 ${dirty.length - 8} 个`);

	if (state.pending.length) {
		console.log(`待 ship    ${state.pending.length} 篇`);
		for (const item of state.pending) console.log(`  · ${item.title}  ${prettyUrl(item.url)}`);
	} else {
		console.log('待 ship    无');
	}
}

/* ------------------------------------------------------------------ */
/* 命令：check                                                         */
/* ------------------------------------------------------------------ */

async function cmdCheck(positional, flags) {
	const lib = await wikilinks();
	const note = findVaultNote(flags.file ?? positional.join(' '));
	const analysis = await analyzeNote(note, lib);
	printAnalysis(note, analysis, null);
}

/* ------------------------------------------------------------------ */
/* 命令：link                                                          */
/* ------------------------------------------------------------------ */

async function cmdLink(positional, flags) {
	const lib = await wikilinks();
	const note = findVaultNote(flags.file ?? positional.join(' '));
	const suggestions = suggestRelated(lib, note, { limit: Number(flags.limit ?? 8) || 8 });

	const hasPick = flags.pick !== undefined && flags.pick !== true;

	if (suggestions.length === 0 && !hasPick) {
		console.log('没有找到足够相关的已发布笔记。');
		console.log('可以先把相邻的笔记发布，或在正文里直接写 [[标题]]。');
		return;
	}

	if (suggestions.length) {
		console.log(`相关笔记（${note.title}）`);
		for (const item of suggestions) {
			const reason = item.reasons.join(' · ') || '标签/标题相近';
			console.log(`  ${String(item.score).padStart(2)}  ${item.title}`);
			console.log(`      ${reason}  ${prettyUrl(item.url)}`);
		}
	}

	if (flags.write !== true) {
		console.log('\n加双链：blog.mjs link "标题" --write');
		console.log('自己挑：blog.mjs link "标题" --write --pick "标题A,标题B"');
		return;
	}

	let picks;
	if (hasPick) {
		const published = loadPublished(lib);
		const resolver = makeResolver(lib, published);
		picks = listFlag(flags, 'pick').map((query) => {
			const hit = resolver(query);
			if (!hit) fail(`--pick 里的「${query}」不是已发布笔记。`);
			return hit.title;
		});
	} else {
		picks = suggestions.filter((item) => item.score >= 8).slice(0, 3).map((item) => item.title);
		if (picks.length === 0) picks = suggestions.slice(0, 2).map((item) => item.title);
	}

	const result = insertRelated(note.body, picks);
	if (result.added.length === 0) {
		console.log('\n这些链接正文里已经有了，没有改动。');
		return;
	}

	const doc = { data: note.doc.data, keys: note.doc.keys, body: result.body };
	writeText(note.file, serializeDoc(doc));
	vaultCache = null;

	console.log(`\n✓ 已写入 ${note.file}`);
	console.log(`  新增：${result.added.map((title) => `[[${title}]]`).join('、')}`);
	if (note.publish) console.log('  这篇已发布，重新同步用 blog.mjs publish "标题"');
}

/* ------------------------------------------------------------------ */
/* 命令：publish                                                       */
/* ------------------------------------------------------------------ */

async function cmdPublish(positional, flags) {
	const lib = await wikilinks();
	const query = flags.file ?? positional.join(' ');
	const note = findVaultNote(query);

	if (note.file.startsWith(NOTES_DIR + path.sep) || note.file.startsWith(path.join(BLOG_ROOT, 'src/content') + path.sep)) {
		fail('这是博客里的同步副本，不要直接改。请改 vault 里的源文件，再 publish。');
	}

	const meta = computeMeta(note, flags, lib);
	const analysis = await analyzeNote(note, lib);

	if (!firstH1(note.body)) {
		note.body = `# ${meta.title}\n\n${note.body.replace(/^\n+/, '')}`;
	}

	const empty = stripMarkdown(
		note.body.replace(/<!--[\s\S]*?-->/g, '').replace(/%%[\s\S]*?%%/g, '').replace(/^\s*#\s+.*$/m, ''),
	);
	if (empty.length < 10) fail('正文还是空的，先写点内容再发布。');

	const target = destinationFor(note, meta, flags, lib);
	if (fs.existsSync(target) && fs.realpathSync(target) !== fs.realpathSync(note.file)) {
		fail(`目标文件已存在，不能覆盖：${target}`);
	}
	if (meta.agent && flags['no-move'] !== true && !target.startsWith(path.join(VAULT, AGENT_DIR))) {
		fail(`内部错误：Agent 稿的目标目录不在 ${AGENT_DIR}`);
	}

	// 博客目标文件名（sync 的规则：blog_slug 优先，否则标题）
	const blogTargetRel = meta.slug
		? `${safePath(meta.slug)}.md`
		: `${safeName(meta.title)}.md`;
	const blogTarget = path.join(NOTES_DIR, blogTargetRel);
	const oldManifest = readManifest();
	const oldEntry = Object.entries(oldManifest.generated ?? {}).find(
		([source]) => sameKey(source, note.rel),
	);
	if (oldEntry && oldEntry[1].target && !sameKey(oldEntry[1].target, blogTargetRel)) {
		meta.warnings.push(`标题/网址变了：旧地址 ${oldEntry[1].target} 会被替换，已有外链可能失效`);
	}
	if (fs.existsSync(blogTarget) && !readText(blogTarget).includes(SYNC_MARKER)) {
		const owns = oldEntry && sameKey(oldEntry[1].target, blogTargetRel);
		if (!owns) {
			fail(
				`${relativeToBlog(blogTarget)} 是手写文件，不是同步产物；同步会覆盖它。\n` +
					'先把它移进 vault，或改个标题。',
			);
		}
	}

	const descriptionShort = meta.description
		? `${meta.description.slice(0, 60)}${meta.description.length > 60 ? '…' : ''}`
		: '（空）';

	console.log(flags['dry-run'] === true ? '发布计划（dry-run，不写文件）' : '发布');
	console.log(`  标题    ${meta.title}`);
	console.log(`  角色    ${meta.role}（${ROLE_LABELS[meta.role]}）`);
	console.log(`  标签    ${meta.tags.length ? meta.tags.join('、') : '（空）'}`);
	console.log(`  摘要    ${descriptionShort}`);
	if (meta.aliases.length) console.log(`  别名    ${meta.aliases.join('、')}`);
	console.log(`  源文件  ${note.rel}`);
	console.log(`  移动到  ${relativeToVault(target)}`);
	console.log(`  博客    ${relativeToBlog(blogTarget)}`);
	console.log(`  网址    ${SITE_URL}${prettyUrl(lib.noteUrl(blogTargetRel.replace(/\.md$/i, '')))}`);
	if (meta.agent) console.log('  归属    Agent 整理（Notes → Agent 整理）');

	const warnings = [...meta.warnings, ...analysis.links.filter((link) => !link.ok).map((link) => `双链「${link.raw}」${link.reason}`)];
	if (analysis.images.some((image) => !image.found)) warnings.push('有图片找不到，同步时会被跳过');
	if (warnings.length) {
		console.log('\n提示');
		for (const warning of warnings) console.log(`  ! ${warning}`);
	}

	const suggestions = suggestRelated(lib, { ...note, tags: meta.tags }, { limit: 5 });
	if (suggestions.length) {
		console.log('\n相关笔记（建议加双链）');
		for (const item of suggestions) {
			console.log(`  ${String(item.score).padStart(2)}  ${item.title}  —  ${item.reasons.join(' · ') || '相近'}`);
		}
	}
	if (analysis.links.length === 0 && suggestions.length) {
		console.log('\n这篇还没有双链：blog.mjs link "标题" --write');
	}

	if (flags['dry-run'] === true) return;

	// 写 frontmatter + 正文
	const data = { ...note.doc.data };
	data.role = meta.role;
	data.publish = true;
	data.更新 = today();
	if (!data.创建) {
		const stat = fs.statSync(note.file);
		const created = formatDate(stat.birthtime);
		data.创建 = created && !created.startsWith('1970') ? created : today();
	}
	if (meta.tags.length) data.blog_tags = meta.tags;
	else delete data.blog_tags;
	if (meta.description) data.blog_description = meta.description;
	else delete data.blog_description;
	if (meta.aliases.length) data.aliases = meta.aliases;
	else if (data.别名) data.aliases = asList(data.别名);
	if (meta.slug) data.blog_slug = meta.slug;
	if (meta.order !== undefined) data.blog_order = meta.order;
	if (meta.agent) data.agent = true;
	else delete data.agent;
	if (!data.type) data.type = '永久';
	// 只补不改：已有 uuid 就原样保留，保证外部引用不会失效
	if (!data.uuid) data.uuid = newUuid();

	const serialized = serializeDoc({ data, keys: note.doc.keys, body: note.body });
	const moved = path.resolve(target) !== path.resolve(note.file);

	writeText(note.file, serialized);
	if (moved) {
		fs.mkdirSync(path.dirname(target), { recursive: true });
		try {
			fs.renameSync(note.file, target);
		} catch {
			fs.copyFileSync(note.file, target);
			fs.rmSync(note.file);
		}
	}
	const imageMove = moveNoteImages(note, target, analysis);
	if (imageMove.moved) {
		console.log(`  图片    ${imageMove.moved} 张随笔记移到 ${relativeToVault(path.dirname(target))}`);
	}
	if (imageMove.conflicts) {
		console.log(`  ! ${imageMove.conflicts} 张同名图片已在目标目录，保持原位；检查一下图片链接`);
	}
	vaultCache = null;

	const finalNote = {
		...note,
		file: target,
		rel: relativeToVault(target),
		doc: { data, keys: note.doc.keys, body: note.body },
		publish: true,
	};

	if (flags['no-sync'] === true) {
		console.log(`\n✓ 已写入 ${target}（--no-sync，没有同步）`);
		return;
	}

	console.log('\n同步中…');
	const syncLog = runSync();
	for (const line of syncLog.split('\n')) {
		if (/^\s*[!]/.test(line)) console.log(line);
	}
	const aboutChanged = runAboutSync();

	const manifest = readManifest();
	const entry = manifest.generated?.[finalNote.rel];
	if (!entry) {
		console.error(tail(syncLog));
		fail(`同步没有生成副本：${finalNote.rel}。检查 frontmatter 里的 publish: true。`);
	}

	const verified = await verifyPublished(lib, meta.title, entry.target);
	const noteKey = entry.target.replace(/\.md$/i, '').replace(/[\\/]/g, '-');
	const imagesRel = `public/images/obsidian/${noteKey}`;
	const imagesAbs = path.join(BLOG_ROOT, imagesRel);

	upsertPending({
		title: meta.title,
		source: finalNote.rel,
		target: relativeToBlog(verified.file),
		images: fs.existsSync(imagesAbs) ? imagesRel : null,
		id: verified.record.slug ?? verified.record.id,
		url: lib.noteUrl(verified.record.slug ?? verified.record.id).replace(/^\//, ''),
		about: aboutChanged,
		publishedAt: new Date().toISOString(),
	});

	console.log(`✓ 已同步  ${relativeToBlog(verified.file)}`);
	const publishedUrl = lib.noteUrl(verified.record.slug ?? verified.record.id);
	console.log(`  线上    ${SITE_URL}${prettyUrl(publishedUrl)}`);
	console.log(`  本地    http://localhost:4321${prettyUrl(publishedUrl)}`);
	console.log('\n下一步：blog.mjs ship（构建 + 提交 + 推送，约 1 分钟后上线）');

	if (flags.ship === true) {
		await cmdShip([], flags);
	}
}

/* ------------------------------------------------------------------ */
/* 命令：unpublish                                                     */
/* ------------------------------------------------------------------ */

async function cmdUnpublish(positional, flags) {
	const note = findVaultNote(flags.file ?? positional.join(' '));

	if (!note.publish) fail(`「${note.title}」本来就没有发布。`);

	const oldTarget = readManifest().generated?.[note.rel]?.target ?? '';
	const data = { ...note.doc.data, publish: false, 更新: today() };
	writeText(note.file, serializeDoc({ data, keys: note.doc.keys, body: note.body }));
	vaultCache = null;

	const syncLog = runSync();
	console.log(tail(syncLog, 6));

	const noteKey = oldTarget
		? oldTarget.replace(/\.md$/i, '').replace(/[\\/]/g, '-')
		: '';
	if (noteKey) {
		fs.rmSync(path.join(BLOG_ROOT, 'public/images/obsidian', noteKey), {
			recursive: true,
			force: true,
		});
	}

	const state = readState();
	state.pending = state.pending.filter(
		(item) =>
			!sameKey(item.title, note.title) &&
			!(oldTarget && sameKey(item.target, `src/content/notes/${oldTarget}`)),
	);
	state.updatedAt = new Date().toISOString();
	writeState(state);

	console.log(`\n✓ 已撤下「${note.title}」，博客副本已删除；vault 里的源文件保留（publish: false）。`);

	if (flags.ship !== true) {
		console.log('重新发布：blog.mjs publish "标题"');
		console.log('要从线上撤掉（提交并推送）：blog.mjs unpublish "标题" --ship');
		return;
	}

	const candidates = [];
	if (oldTarget) candidates.push(`src/content/notes/${oldTarget}`);
	if (noteKey) candidates.push(`public/images/obsidian/${noteKey}`);
	const paths = candidates.filter(
		(item) => fs.existsSync(path.join(BLOG_ROOT, item)) || isTracked(item),
	);
	if (paths.length === 0) {
		console.log('没有需要提交的删除。');
		return;
	}

	git(['add', '-A', '--', ...paths]);
	const staged = git(['diff', '--cached', '--name-only'])
		.split('\n')
		.map((line) => line.trim())
		.filter(Boolean);
	const outside = staged.filter((file) => !covered(file, paths));
	if (outside.length && flags.force !== true) {
		fail(
			'暂存区里有和撤下无关的文件，先处理掉（或加 --force）：\n' +
				outside.map((file) => `  · ${file}`).join('\n'),
		);
	}
	if (staged.length === 0) {
		console.log('没有需要提交的删除。');
		return;
	}

	git(['commit', '-m', `撤下：${note.title}`]);
	console.log(`✓ ${git(['log', '-1', '--oneline']).trim()}`);

	if (flags['no-push'] === true) {
		console.log('已提交，未推送（--no-push）。推送：git push');
		return;
	}
	git(['push']);
	console.log('✓ 已推送，约 1 分钟后线上删除。');
}

/* ------------------------------------------------------------------ */
/* 命令：ship                                                          */
/* ------------------------------------------------------------------ */

function git(args, options = {}) {
	const result = spawnSync('git', ['-C', BLOG_ROOT, ...args], {
		encoding: 'utf8',
		maxBuffer: 10 * 1024 * 1024,
		...options,
	});
	if (result.error) fail(`git 执行失败：${result.error.message}`);
	if (result.status !== 0) {
		fail(`git ${args.join(' ')} 失败：\n${tail(result.stderr || result.stdout)}`);
	}
	return result.stdout;
}

function covered(file, paths) {
	return paths.some((item) => file === item || file.startsWith(`${item}/`));
}

function isTracked(relativePath) {
	const result = spawnSync('git', ['-C', BLOG_ROOT, 'ls-files', '--', relativePath], {
		encoding: 'utf8',
	});
	return (result.stdout ?? '').trim() !== '';
}

async function cmdShip(positional, flags) {
	const state = readState();
	if (state.pending.length === 0) {
		fail('没有待发布的笔记。先跑 blog.mjs publish "标题"。');
	}

	const extras = listFlag(flags, 'also').map((item) => relativeToBlog(path.resolve(BLOG_ROOT, item)));
	const pending = state.pending;
	const paths = new Set(extras);

	for (const entry of pending) {
		if (!fs.existsSync(path.join(BLOG_ROOT, entry.target))) {
			fail(`找不到 ${entry.target}，重新 publish 一次。`);
		}
		paths.add(entry.target);
		if (entry.images && fs.existsSync(path.join(BLOG_ROOT, entry.images))) paths.add(entry.images);
		if (entry.about) paths.add('src/content/pages/about.md');
	}

	const pathList = [...paths].filter((item) => fs.existsSync(path.join(BLOG_ROOT, item)));
	const branch = git(['rev-parse', '--abbrev-ref', 'HEAD']).trim();
	if (branch !== 'main') fail(`当前分支是 ${branch}，部署只认 main。先切回 main。`);

	const otherDirty = git(['status', '--porcelain'])
		.split('\n')
		.filter(Boolean)
		.map((line) => line.slice(3).trim())
		.filter(
			(file) =>
				/^(src\/content\/|public\/images\/obsidian\/)/.test(file) &&
				!covered(file, pathList) &&
				!pathList.includes(file),
		);

	console.log(`准备上线 ${pending.length} 篇`);
	for (const entry of pending) console.log(`  · ${entry.title}  ${SITE_URL}/${prettyUrl(entry.url)}`);

	if (otherDirty.length) {
		console.log(`\n提示：仓库里还有 ${otherDirty.length} 个未提交的内容文件，这次不会一起上线：`);
		for (const file of otherDirty.slice(0, 6)) console.log(`  · ${file}`);
		if (otherDirty.length > 6) console.log(`  …还有 ${otherDirty.length - 6} 个`);
	}

	if (flags['skip-build'] !== true) {
		console.log('\n构建中…');
		for (const cache of ['.astro', 'node_modules/.astro']) {
			fs.rmSync(path.join(BLOG_ROOT, cache), { recursive: true, force: true });
		}
		const result = spawnSync('npm', ['run', 'build'], {
			cwd: BLOG_ROOT,
			encoding: 'utf8',
			timeout: 300000,
			maxBuffer: 20 * 1024 * 1024,
		});
		if (result.error) fail(`构建启动失败：${result.error.message}`);
		if (result.status !== 0) fail(`构建失败：\n${tail(result.stdout)}\n${tail(result.stderr)}`);

		for (const entry of pending) {
			const html = path.join(BLOG_ROOT, 'dist/notes', entry.id, 'index.html');
			if (!fs.existsSync(html)) fail(`构建产物里没有这篇：dist/notes/${entry.id}/index.html`);
		}
		console.log('✓ 构建通过');
	}

	const status = git(['status', '--porcelain', '--', ...pathList]).trim();
	if (!status) {
		console.log('\n没有新的改动，不需要提交。');
		removePendingMany(pending);
		return;
	}

	const preStaged = git(['diff', '--cached', '--name-only'])
		.split('\n')
		.map((line) => line.trim())
		.filter(Boolean);
	const outside = preStaged.filter((file) => !covered(file, pathList));
	if (outside.length && flags.force !== true) {
		fail(
			'暂存区里有和这次发布无关的文件，先处理掉（或加 --force）：\n' +
				outside.map((file) => `  · ${file}`).join('\n'),
		);
	}

	console.log('\n提交');
	for (const item of pathList) console.log(`  · ${item}`);

	git(['add', '--', ...pathList]);

	const message =
		typeof flags.message === 'string' && flags.message.trim()
			? flags.message.trim()
			: `发布：${pending.map((entry) => entry.title).join('、')}`;
	git(['commit', '-m', message]);
	const head = git(['log', '-1', '--oneline']).trim();
	console.log(`✓ ${head}`);

	removePendingMany(pending);

	if (flags['no-push'] === true) {
		console.log('\n已提交，未推送（--no-push）。推送：git push');
		return;
	}

	console.log('\n推送到 origin/main…');
	git(['push']);
	console.log('✓ 已推送。GitHub Actions 构建约 1 分钟后上线：');
	for (const entry of pending) console.log(`  ${SITE_URL}/${prettyUrl(entry.url)}`);

	const remaining = readState().pending.length;
	if (remaining) console.log(`\n还有 ${remaining} 篇待发布，继续 blog.mjs ship。`);
}

function removePendingMany(entries) {
	const targets = new Set(entries.map((entry) => entry.target));
	const state = readState();
	state.pending = state.pending.filter((item) => !targets.has(item.target));
	state.updatedAt = new Date().toISOString();
	writeState(state);
}

/* ------------------------------------------------------------------ */
/* CLI                                                                 */
/* ------------------------------------------------------------------ */

function parseArgs(argv) {
	const flags = {};
	const positional = [];

	for (let i = 0; i < argv.length; i += 1) {
		const arg = argv[i];
		if (!arg.startsWith('--')) {
			positional.push(arg);
			continue;
		}

		const equal = arg.indexOf('=');
		let key;
		let value;

		if (equal !== -1) {
			key = arg.slice(2, equal);
			value = arg.slice(equal + 1);
		} else {
			key = arg.slice(2);
			const next = argv[i + 1];
			if (next !== undefined && !next.startsWith('--')) {
				value = next;
				i += 1;
			} else {
				value = true;
			}
		}

		if (key in flags) {
			flags[key] = [].concat(flags[key], value);
		} else {
			flags[key] = value;
		}
	}

	return { flags, positional };
}

const HELP = `blog —— 写博客 / 整理知识 → 发布到 ${SITE_URL}

用法：
  blog.mjs new "标题" [--tags a,b] [--aliases a,b] [--role topic] [--desc "..."]
                    [--agent] [--series "开源项目"] [--order 3]
  blog.mjs list
  blog.mjs check "标题"
  blog.mjs link "标题" [--write] [--pick "标题A,标题B"]
  blog.mjs publish "标题" [--dry-run] [--tags a,b] [--desc "..."] [--role overview|topic|model]
                       [--as agent|human] [--series "..."] [--slug ...] [--no-move]
                       [--no-sync] [--ship]
  blog.mjs unpublish "标题"
  blog.mjs ship [--no-push] [--skip-build] [--also path] [--message "..."]
  blog.mjs tags
  blog.mjs status

约定：
  · 写作现场是 Obsidian vault：${VAULT}
  · 草稿放在 ${DRAFT_DIR}，Agent 整理放在 ${AGENT_DIR}
  · 发布副本在 ${relativeToBlog(NOTES_DIR)}，不要手改
  · publish = 同步；ship = 构建 + 提交 + 推送`;

async function main() {
	const [command, ...rest] = process.argv.slice(2);
	const { flags, positional } = parseArgs(rest);

	if (!command || command === 'help' || command === '--help' || command === '-h') {
		console.log(HELP);
		return;
	}

	switch (command) {
		case 'new':
			await cmdNew(positional, flags);
			return;
		case 'list':
			await cmdList(positional, flags);
			return;
		case 'check':
			await cmdCheck(positional, flags);
			return;
		case 'link':
			await cmdLink(positional, flags);
			return;
		case 'publish':
			await cmdPublish(positional, flags);
			return;
		case 'unpublish':
			await cmdUnpublish(positional, flags);
			return;
		case 'ship':
			await cmdShip(positional, flags);
			return;
		case 'tags':
			await cmdTags();
			return;
		case 'status':
			await cmdStatus();
			return;
		default:
			fail(`不认识命令「${command}」。blog.mjs help 看用法。`);
	}
}

main().catch((error) => {
	if (error instanceof BlogError) {
		console.error(`\n✗ ${error.message}`);
	} else {
		console.error(`\n✗ ${error.stack ?? error}`);
	}
	process.exitCode = 1;
});
