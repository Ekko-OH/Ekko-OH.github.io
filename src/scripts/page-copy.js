/**
 * 笔记页「复制全文」：把 /notes/<笔记>.md 复制到剪贴板，方便粘贴给模型。
 * 内容是构建期生成的标准 Markdown（图片、双链都是完整网址），见 src/lib/ai.ts。
 *
 * 先等 fetch 再写剪贴板，Safari 会认为已经不在点击里而拒绝；
 * 所以优先用 ClipboardItem 直接交给它一个 Promise，不支持时再走普通写入。
 */
import { writeClipboard } from './code-copy.js';

async function copyFrom(url) {
	const text = () =>
		fetch(url).then((res) => {
			if (!res.ok) throw new Error(res.statusText);
			return res.text();
		});

	if (window.ClipboardItem && navigator.clipboard?.write) {
		try {
			const blob = text().then((value) => new Blob([value], { type: 'text/plain' }));
			await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })]);
			return true;
		} catch (error) {
			// 往下走普通写入
		}
	}
	try {
		return await writeClipboard(await text());
	} catch (error) {
		console.warn('[page-copy] 复制失败', error);
		return false;
	}
}

export function initPageCopy() {
	const button = document.querySelector('.page-copy');
	if (!button) return;
	let timer = 0;

	button.addEventListener('click', async () => {
		const ok = await copyFrom(button.dataset.src);
		window.clearTimeout(timer);
		button.dataset.state = ok ? 'done' : 'error';
		timer = window.setTimeout(() => delete button.dataset.state, 1600);
	});
}
