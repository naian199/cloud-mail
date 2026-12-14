import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanLibrary, cleanFavorites, sniffSticker, LIMITS } from '../src/lib/sticker-library.mjs';

test('sticker library keeps valid packs and recents, drops junk and duplicates', () => {
	const library = cleanLibrary({
		packs: ['Animals', 'animals', 'bad name', 7, 'https://t.me/x', 'Cats_2'],
		recentEmoji: ['😀', '😀', '', '<b>', 'x'.repeat(40), '👍'],
		recentStickers: [
			{ pack: '@noto', id: '1f600', format: 'tgs', emoji: '😀', source: 'builtin' },
			{ pack: '@noto', id: '1f600', format: 'tgs', emoji: '😀', source: 'builtin' },
			{ pack: 'Animals', id: 'CAAC-x_1', format: 'webp', emoji: '🐱', source: 'telegram', extra: 'dropped' },
			{ pack: '../etc', id: 'a', format: 'webp' },
			{ pack: 'Animals', id: 'a', format: 'bmp' },
			null
		]
	});
	assert.deepEqual(library.packs, ['Animals', 'Cats_2']);
	assert.deepEqual(library.recentEmoji, ['😀', '👍']);
	assert.deepEqual(library.recentStickers, [
		{ pack: '@noto', id: '1f600', format: 'tgs', emoji: '😀', source: 'builtin' },
		{ pack: 'Animals', id: 'CAAC-x_1', format: 'webp', emoji: '🐱', source: 'telegram' }
	]);
});

test('sticker library caps every list and tolerates missing input', () => {
	assert.deepEqual(cleanLibrary(), { packs: [], recentEmoji: [], recentStickers: [] });
	assert.deepEqual(cleanLibrary({ packs: 'Animals', recentEmoji: {}, recentStickers: 3 }), { packs: [], recentEmoji: [], recentStickers: [] });
	const many = cleanLibrary({ packs: Array.from({ length: 50 }, (_, i) => `p${i}`) });
	assert.equal(many.packs.length, LIMITS.packs);
});

test('favourites are recognised by their bytes, never by the claimed name', () => {
	const bytes = (...values) => new Uint8Array(values);
	const ascii = (text, pad = 0) => new Uint8Array([...text].map((ch) => ch.charCodeAt(0)).concat(Array(pad).fill(0)));
	const webp = ascii('RIFF\0\0\0\0WEBP');
	assert.equal(sniffSticker(webp), 'webp');
	assert.equal(sniffSticker(bytes(0x89, 0x50, 0x4e, 0x47)), 'png');
	assert.equal(sniffSticker(bytes(0xff, 0xd8, 0xff, 0xe0)), 'jpg');
	assert.equal(sniffSticker(ascii('GIF89a')), 'gif');
	assert.equal(sniffSticker(bytes(0x1a, 0x45, 0xdf, 0xa3)), 'webm');
	assert.equal(sniffSticker(bytes(0x1f, 0x8b, 8)), 'tgs');
	assert.equal(sniffSticker(ascii('<svg onload=alert(1)>')), null);
	assert.equal(sniffSticker(new Uint8Array()), null);
	const id = 'a'.repeat(32);
	assert.deepEqual(cleanFavorites([{ id, format: 'png', extra: 1 }, { id, format: 'png' }, { id: '../x', format: 'png' }, { id: 'b'.repeat(32), format: 'svg' }]), [{ id, format: 'png' }]);
});

test('favourite stickers can appear in recents', () => {
	const id = 'c'.repeat(32);
	assert.deepEqual(cleanLibrary({ recentStickers: [{ pack: '@favorites', id, format: 'jpg', emoji: '❤', source: 'favorite' }] }).recentStickers, [
		{ pack: '@favorites', id, format: 'jpg', emoji: '❤', source: 'favorite' }
	]);
});
