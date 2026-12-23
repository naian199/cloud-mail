import http from '@/axios';
import { defaultStickerUrl } from '@/components/default-stickers.js';

const root = '/mail-chat/stickers';
export const getPack = (name, options = {}) => http.get(`${root}/pack`, { params: { name }, noMsg: true, timeout: 35000, ...options });
export const getMyPack = () => http.get(`${root}/mine`, { noMsg: true });
export const shareMyPack = (shared) => http.put(`${root}/mine`, { shared });
export const addMySticker = (content) => http.post(`${root}/mine/items`, { content }, { noMsg: true, timeout: 60000 });
export const removeMySticker = (id) => http.delete(`${root}/mine/items/${id}`);
export const addPack = (name) => http.post(`${root}/library/packs`, { name });
export const removePack = (name) => http.delete(`${root}/library/packs/${name}`);
export const getLibrary = () => http.get(`${root}/library`, { noMsg: true });

export async function stickerBlob(pack, sticker) {
  const builtin = pack.source === 'builtin', favorite = pack.source === 'favorite';
  const url = new URL(builtin ? defaultStickerUrl(sticker.id) : `${import.meta.env.VITE_BASE_URL}${root}/${favorite ? `favorites/${sticker.id}` : 'file'}`, location.origin);
  if (!builtin && !favorite) url.search = new URLSearchParams({ name: pack.name || pack.pack, id: sticker.id });
  const response = await fetch(url, builtin ? {} : { headers: { Authorization: localStorage.getItem('token') || '' } });
  if (response.headers.get('content-type')?.includes('application/json')) throw Error((await response.json()).message);
  if (!response.ok) throw Error('stickersErrorNetwork');
  return response.blob();
}
