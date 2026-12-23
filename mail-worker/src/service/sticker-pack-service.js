import BizError from '../error/biz-error';
import r2Service from './r2-service';
import userContext from '../security/user-context';
import {sniffSticker,FAVORITE_TYPES} from '../lib/sticker-library.mjs';
import {OWN_PACK} from '../../../shared/sticker-ref.mjs';

// Packs made from the user's own uploads. Private until the owner shares them; sent stickers are
// copies, so removing a sticker or unsharing never changes a message.
export const OWN_LIMIT = 120;
const MAX_BYTES = 1024 * 1024;
const fileKey = (pack, id) => `sticker-own/${pack}/${id}`;
const hex = (bytes) => Array.from(bytes, b => b.toString(16).padStart(2,'0')).join('');
const missing = () => { throw new BizError('stickersErrorNotFound', 404); };

const items = async (c, pack) => (await c.env.db.prepare('SELECT id,format FROM mail_sticker_item WHERE pack_id=? ORDER BY position,id').bind(pack).all()).results;
const shape = (row, stickers, userId) => ({ name: row.id, title: '', source: 'own', shared: !!row.shared, mine: row.ownerId === userId,
  stickers: stickers.map(s => ({ id: s.id, format: s.format, emoji: '🙂' })) });
const ownRow = (c) => c.env.db.prepare('SELECT id,owner_id AS ownerId,shared FROM mail_sticker_pack WHERE owner_id=?').bind(userContext.getUserId(c)).first();

async function readable(c, id) {
  if (!OWN_PACK.test(id || '')) missing();
  const row = await c.env.db.prepare(`SELECT p.id,p.owner_id AS ownerId,p.shared FROM mail_sticker_pack p JOIN user u ON u.user_id=p.owner_id
    WHERE p.id=? AND u.status=0 AND u.is_del=0`).bind(id).first();
  if (!row || (!row.shared && row.ownerId !== userContext.getUserId(c))) missing();
  return row;
}

export default {
  async pack(c, id) {
    const row = await readable(c, id);
    return shape(row, await items(c, row.id), userContext.getUserId(c));
  },
  async file(c, id, item) {
    const row = await readable(c, id);
    const sticker = await c.env.db.prepare('SELECT format FROM mail_sticker_item WHERE pack_id=? AND id=?').bind(row.id, item || '').first();
    if (!sticker) missing();
    const object = await r2Service.getObj(c, fileKey(row.id, item));
    if (!object || (object.status !== undefined && !object.ok)) missing();
    return new Response(await object.arrayBuffer(), { headers: { 'Content-Type': FAVORITE_TYPES[sticker.format], 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' } });
  },
  async mine(c) {
    const row = await ownRow(c);
    return row ? shape(row, await items(c, row.id), row.ownerId) : null;
  },
  async add(c, params) {
    const content = params?.content;
    if (typeof content !== 'string' || !content || !/^[A-Za-z0-9+/]*={0,2}$/.test(content)) throw new BizError('stickersFavoriteUnsupported', 415);
    if (content.length > MAX_BYTES * 4 / 3 + 4) throw new BizError('stickersUploadTooLarge', 413);
    let binary;
    try { binary = atob(content); } catch { throw new BizError('stickersFavoriteUnsupported', 415); }
    const bytes = Uint8Array.from(binary, ch => ch.charCodeAt(0));
    if (bytes.length > MAX_BYTES) throw new BizError('stickersUploadTooLarge', 413);
    const format = sniffSticker(bytes);
    if (!format) throw new BizError('stickersFavoriteUnsupported', 415);
    const userId = userContext.getUserId(c);
    await c.env.db.prepare('INSERT INTO mail_sticker_pack(id,owner_id) VALUES(?,?) ON CONFLICT(owner_id) DO NOTHING')
      .bind(`own-${hex(crypto.getRandomValues(new Uint8Array(12)))}`, userId).run();
    const row = await ownRow(c);
    const id = hex(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))).slice(0, 32);
    const existing = await items(c, row.id);
    if (!existing.some(s => s.id === id)) {
      if (existing.length >= OWN_LIMIT) throw new BizError('stickersUploadFull', 409);
      await r2Service.putObj(c, fileKey(row.id, id), bytes, { contentType: FAVORITE_TYPES[format] });
      await c.env.db.prepare('INSERT OR IGNORE INTO mail_sticker_item(pack_id,id,format,position) VALUES(?,?,?,?)').bind(row.id, id, format, Date.now()).run();
    }
    return this.mine(c);
  },
  async remove(c, item) {
    const row = await ownRow(c);
    if (row) {
      const result = await c.env.db.prepare('DELETE FROM mail_sticker_item WHERE pack_id=? AND id=?').bind(row.id, item).run();
      if (result.meta.changes) { try { await r2Service.delete(c, fileKey(row.id, item)); } catch {} }
    }
    return this.mine(c);
  },
  async share(c, params) {
    await c.env.db.prepare('UPDATE mail_sticker_pack SET shared=? WHERE owner_id=?').bind(params?.shared === true ? 1 : 0, userContext.getUserId(c)).run();
    return this.mine(c);
  }
};
