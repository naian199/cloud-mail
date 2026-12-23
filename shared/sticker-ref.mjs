// A sent sticker names its pack in the file name (`sticker.<pack>.<ext>`), so whoever receives it
// can open the whole pack. The name is only a pointer: the server decides who may read a pack.
export const OWN_PACK = /^own-[a-f0-9]{24}$/;
const REF = /^sticker\.(own-[a-f0-9]{24}|[A-Za-z0-9_]{1,64})\.(?:tgs|webp|webm|png|jpg|gif)$/;
export const stickerFilename = (pack, format) => (pack ? `sticker.${pack}.${format}` : `sticker.${format}`);
export const stickerPackOf = (filename) => REF.exec(filename || '')?.[1] || '';
