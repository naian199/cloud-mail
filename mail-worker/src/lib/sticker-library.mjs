// The account's sticker library: imported Telegram packs and recently used emoji and stickers,
// kept server-side so every signed-in device shows the same panel.
// A Telegram pack name, or the id of a pack someone uploaded here.
const PACK = /^(?:[A-Za-z0-9_]{1,64}|own-[a-f0-9]{24})$/;
const STICKER_ID = /^[A-Za-z0-9_-]{1,512}$/;
const BUILTIN_PACK = '@noto';
const FAVORITES_PACK = '@favorites';
export const LIMITS = { packs: 20, recentEmoji: 32, recentStickers: 12 };

function list(value) {
	return Array.isArray(value) ? value : [];
}
function unique(items, key) {
	const seen = new Set();
	return items.filter((item) => {
		const k = key(item);
		if (seen.has(k)) return false;
		seen.add(k);
		return true;
	});
}
export function cleanLibrary(input = {}) {
	const packs = unique(list(input.packs).filter((name) => typeof name === 'string' && PACK.test(name)), (name) => name.toLowerCase()).slice(0, LIMITS.packs);
	const recentEmoji = unique(
		list(input.recentEmoji).filter((e) => typeof e === 'string' && e.length > 0 && e.length <= 16 && !/[<>"'&\s]/.test(e)),
		(e) => e
	).slice(0, LIMITS.recentEmoji);
	const recentStickers = unique(
		list(input.recentStickers)
			.filter(
				(s) =>
					s && typeof s === 'object' &&
					typeof s.pack === 'string' && (s.pack === BUILTIN_PACK || s.pack === FAVORITES_PACK || PACK.test(s.pack)) &&
					typeof s.id === 'string' && STICKER_ID.test(s.id) &&
					['tgs', 'webp', 'webm', 'png', 'jpg', 'gif'].includes(s.format) &&
					['builtin', 'public', 'telegram', 'favorite', 'own', undefined].includes(s.source)
			)
			.map((s) => ({
				pack: s.pack,
				id: s.id,
				format: s.format,
				emoji: typeof s.emoji === 'string' ? s.emoji.slice(0, 32) : '🙂',
				...(s.source ? { source: s.source } : {})
			})),
		(s) => `${s.pack}:${s.id}`
	).slice(0, LIMITS.recentStickers);
	return { packs, recentEmoji, recentStickers };
}

// Favourites are files the user saved from a chat; the server keeps the list, clients only read it.
export const FAVORITE_MAX_BYTES = 2 * 1024 * 1024;
export const FAVORITE_LIMIT = 100;
const FAVORITE_ID = /^[a-f0-9]{32}$/;
export const FAVORITE_TYPES = {
	webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webm: 'video/webm', tgs: 'application/x-tgsticker'
};
export function sniffSticker(bytes) {
	const b = bytes || new Uint8Array();
	const ascii = (from, to) => String.fromCharCode(...b.slice(from, to));
	if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp';
	if (b[0] === 0x89 && ascii(1, 4) === 'PNG') return 'png';
	if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
	if (ascii(0, 4) === 'GIF8') return 'gif';
	if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'webm';
	if (b[0] === 0x1f && b[1] === 0x8b) return 'tgs';
	return null;
}
export function cleanFavorites(value) {
	return unique(
		list(value).filter((f) => f && FAVORITE_ID.test(f.id) && FAVORITE_TYPES[f.format]).map((f) => ({ id: f.id, format: f.format })),
		(f) => f.id
	).slice(0, FAVORITE_LIMIT);
}
