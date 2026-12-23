// The built-in sticker pack: Animated Noto Emoji by Google, CC BY 4.0
// (https://googlefonts.github.io/noto-emoji-animation/). The Lottie files are stored as
// gzipped .tgs under public/stickers/noto, so they render and send like Telegram stickers.
export const DEFAULT_PACK_ID = '@noto';

const ITEMS = [
  ['1f600', '😀'], ['1f602', '😂'], ['1f923', '🤣'], ['1f60a', '😊'], ['1f609', '😉'], ['1f60d', '😍'],
  ['1f618', '😘'], ['1f60e', '😎'], ['1f914', '🤔'], ['1f644', '🙄'], ['1f605', '😅'], ['1f62d', '😭'],
  ['1f621', '😡'], ['1f631', '😱'], ['1f973', '🥳'], ['1f97a', '🥺'], ['1f634', '😴'], ['1f917', '🤗'],
  ['1f92f', '🤯'], ['1f44d', '👍'], ['1f44f', '👏'], ['1f64f', '🙏'], ['1f44b', '👋'], ['2764_fe0f', '❤️'],
  ['1f525', '🔥'], ['1f389', '🎉'], ['1f4af', '💯'], ['2728', '✨'], ['1f440', '👀']
];

export const defaultPack = Object.freeze({
  name: DEFAULT_PACK_ID,
  source: 'builtin',
  stickers: ITEMS.map(([id, emoji]) => ({ id, emoji, format: 'tgs' }))
});

export function defaultStickerUrl(id) {
  return `${import.meta.env.BASE_URL}stickers/noto/${id}.tgs`;
}
