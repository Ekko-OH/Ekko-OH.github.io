/**
 * 分享图（og:image）：构建时用 satori 把卡片排成 SVG，再用 resvg 转成 1200×630 的 PNG。
 *
 * 字体：satori 只吃 ttf / otf / woff，而且要自带中文字形。这里构建时向 Google Fonts
 * 按需请求 Noto Sans SC 的子集（只含卡片上出现的字），一次构建只请求一次。
 * 所以构建需要联网；请求失败会直接让构建失败，而不是生成缺字的图。
 */
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';
import { SITE } from '../site.config';
import { ROLE_LABELS, type NoteRole } from './notes';

export interface OgCard {
	title: string;
	description?: string;
	role?: NoteRole;
	tags?: string[];
}

// 与 tokens.css 深色主题一致
const COLORS = {
	bg: '#0e1013',
	fg: '#e7e9ee',
	subtle: '#9aa3b2',
	border: '#272b33',
	overview: '#8ab4ff',
	topic: '#9aa3b2',
	model: '#2dd4bf',
};

const HOST = new URL(SITE.url).host;

/** 卡片上会出现的全部文字，用来裁剪字体子集 */
export function cardText(cards: OgCard[]) {
	// '…' 是 lineClamp 截断时补的省略号
	const fixed = [SITE.title, HOST, ...Object.values(ROLE_LABELS), '#…'];
	const all = cards.flatMap((card) => [card.title, card.description ?? '', ...(card.tags ?? [])]);
	return [...new Set([...fixed, ...all].join(''))].join('');
}

async function loadFont(text: string, weight: 400 | 500) {
	const cssUrl = `https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@${weight}&text=${encodeURIComponent(text)}`;
	const css = await (await fetch(cssUrl)).text();
	const fontUrl = css.match(/src: url\((.+?)\) format\('(?:truetype|opentype)'\)/)?.[1];
	if (!fontUrl) throw new Error(`分享图字体加载失败：${cssUrl}`);
	return (await fetch(fontUrl)).arrayBuffer();
}

let fontsPromise: Promise<{ name: string; data: ArrayBuffer; weight: 400 | 500 }[]> | undefined;

/** 第一次调用时按全部卡片的文字取字体，之后复用 */
export function loadFonts(text: string) {
	fontsPromise ??= Promise.all([
		loadFont(text, 400).then((data) => ({ name: 'Noto Sans SC', data, weight: 400 as const })),
		loadFont(text, 500).then((data) => ({ name: 'Noto Sans SC', data, weight: 500 as const })),
	]);
	return fontsPromise;
}

const h = (type: string, style: Record<string, unknown>, children?: unknown) => ({
	type,
	props: { style, children },
});

export async function renderOgPng(card: OgCard, text: string) {
	const fonts = await loadFonts(text);
	const roleColor = card.role ? COLORS[card.role] : COLORS.subtle;

	const tree = h(
		'div',
		{
			// satori 默认 content-box，不写 border-box 的话内边距会把内容挤出画布
			width: 1200,
			height: 630,
			boxSizing: 'border-box',
			display: 'flex',
			flexDirection: 'column',
			justifyContent: 'space-between',
			padding: '72px 80px',
			background: COLORS.bg,
			color: COLORS.fg,
			fontFamily: 'Noto Sans SC',
			borderTop: `8px solid ${roleColor}`,
		},
		[
			h('div', { display: 'flex', flexDirection: 'column', gap: 28 }, [
				card.role &&
					h('div', { display: 'flex', fontSize: 28, fontWeight: 500, color: roleColor }, ROLE_LABELS[card.role]),
				h(
					'div',
					{ display: 'block', fontSize: 68, fontWeight: 500, lineHeight: 1.25, lineClamp: 3 },
					card.title,
				),
				card.description &&
					h(
						'div',
						{ display: 'block', fontSize: 30, lineHeight: 1.55, color: COLORS.subtle, lineClamp: 2 },
						card.description,
					),
			].filter(Boolean)),
			h(
				'div',
				{
					display: 'flex',
					justifyContent: 'space-between',
					alignItems: 'center',
					paddingTop: 28,
					borderTop: `1px solid ${COLORS.border}`,
					fontSize: 26,
					color: COLORS.subtle,
				},
				[
					h('div', { display: 'flex', gap: 20 }, (card.tags ?? []).slice(0, 4).map((tag) => h('span', {}, `#${tag}`))),
					h('div', { display: 'flex', gap: 16, alignItems: 'center' }, [
						h('span', { color: COLORS.fg, fontWeight: 500 }, SITE.title),
						h('span', {}, HOST),
					]),
				],
			),
		],
	);

	// satori 的类型要求 ReactNode，这里用的是等价的纯对象
	const svg = await satori(tree as never, { width: 1200, height: 630, fonts });
	return new Resvg(svg).render().asPng();
}
