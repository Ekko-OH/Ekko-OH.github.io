/**
 * 站点信息，改这里就能改全站显示。
 */
export const SITE = {
	/** 浏览器标题栏 / 页头显示的名字 */
	title: 'Ekko',
	/** 首页副标题 */
	tagline: '学习笔记与项目记录',
	author: 'Ekko',
	description: '个人的学习笔记与技术记录。',
	url: 'https://ekko-oh.github.io',
} as const;

/**
 * 顶部导航。主入口用文字，辅助入口用图标（label 作为悬停提示和读屏文字）。
 * 首页由左上角签名进入。
 */
export const NAV: { href: string; label: string; icon?: string }[] = [
	{ href: '/notes/', label: 'Notes' },
	{ href: '/tags/', label: 'Tags', icon: 'ri:price-tag-3-line' },
	{ href: '/graph/', label: 'Graph', icon: 'ri:mind-map' },
	{ href: '/rss.xml', label: 'RSS', icon: 'ri:rss-line' },
];
