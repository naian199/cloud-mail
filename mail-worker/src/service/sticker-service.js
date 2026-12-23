import setting from './setting-service';
import BizError from '../error/biz-error';
import r2Service from './r2-service';
import userContext from '../security/user-context';
import {cleanLibrary,cleanFavorites,sniffSticker,FAVORITE_TYPES,FAVORITE_MAX_BYTES,FAVORITE_LIMIT} from '../lib/sticker-library.mjs';
import mail from './mail-chat-service';
import own from './sticker-pack-service';
import {OWN_PACK} from '../../../shared/sticker-ref.mjs';
import {packName,fetchPack,fetchSticker,fetchPublicPack,fetchPublicSticker} from '../lib/telegram-stickers.mjs';
const errors=new Set(['stickersErrorConfig','stickersErrorAuth','stickersErrorNotFound','stickersErrorNetwork','stickersErrorEmpty','stickersErrorPublic']);
const digest=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('');
// Imported packs are copied into the deployment's object storage, so a sticker that was
// shown once keeps loading even when Telegram is slow, the bot token changes or the pack goes away.
const storeKey=async(name,id)=>`sticker-store/${await digest(`${name.toLowerCase()}:${id}`)}`;
const packKey=name=>`sticker-store/packs/${name.toLowerCase()}.json`;
async function readStored(c,key){
  try{const object=await r2Service.getObj(c,key);if(!object)return null;
    if(object.status!==undefined&&!object.ok)return null;
    return new Uint8Array(await object.arrayBuffer());}catch{return null;}
}
async function writeStored(c,key,bytes,contentType){
  try{await r2Service.putObj(c,key,bytes,{contentType});}catch(error){console.warn('sticker store',error?.message);}
}
const favoriteKey=(c,id)=>`sticker-favorites/${userContext.getUserId(c)}/${id}`;
const fail=error=>{throw new BizError(errors.has(error?.message)?error.message:'stickersErrorNetwork',503);};
export default {
  async pack(c,value){
    if(OWN_PACK.test(value||''))return own.pack(c,value);
    let name;try{name=packName(value);}catch{throw new BizError('stickersErrorLink',400);}
    const {tgBotToken}=await setting.query(c);
    const fingerprint=tgBotToken?Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(tgBotToken))),b=>b.toString(16).padStart(2,'0')).join('').slice(0,24):'public';
    const key=`stickers:v2:${fingerprint}:${name.toLowerCase()}`;
    const cached=await c.env.kv.get(key,{type:'json'});if(cached)return cached;
    let botError;
    try{
      const pack=await fetchPack(tgBotToken,name);
      await c.env.kv.put(key,JSON.stringify(pack),{expirationTtl:86400});
      c.executionCtx?.waitUntil?.(writeStored(c,packKey(name),new TextEncoder().encode(JSON.stringify(pack)),'application/json'));
      return pack;
    }catch(error){botError=error;}
    const stored=await readStored(c,packKey(name));
    if(stored){try{const pack=JSON.parse(new TextDecoder().decode(stored));if(Array.isArray(pack?.stickers))return {...pack,stored:true};}catch{}}
    try{
      const pack=await fetchPublicPack(name);
      await c.env.kv.put(key,JSON.stringify(pack),{expirationTtl:900});return pack;
    // Telegram's public pages no longer list a pack's stickers, so without a bot the preview
    // fallback fails too; say that the bot is missing rather than that the preview is empty.
    }catch(error){fail(['stickersErrorAuth','stickersErrorNotFound','stickersErrorConfig'].includes(botError?.message)?botError:error);}
  },
  async library(c){
    const row=await c.env.db.prepare('SELECT library,updated_at AS updatedAt FROM mail_sticker_library WHERE user_id=?').bind(userContext.getUserId(c)).first();
    let value={};try{value=JSON.parse(row?.library||'{}');}catch{}
    return {...cleanLibrary(value),favorites:cleanFavorites(value.favorites),updatedAt:row?.updatedAt||0};
  },
  async write(c,library){
    const updatedAt=Date.now();
    await c.env.db.prepare(`INSERT INTO mail_sticker_library(user_id,library,updated_at) VALUES(?,?,?)
      ON CONFLICT(user_id) DO UPDATE SET library=excluded.library,updated_at=excluded.updated_at`)
      .bind(userContext.getUserId(c),JSON.stringify(library),updatedAt).run();
    return {...library,updatedAt};
  },
  // Adding or removing one pack on the server cannot undo changes made on another device.
  async setPack(c,name,added){
    const {favorites,updatedAt,...rest}=await this.library(c);
    const others=rest.packs.filter(pack=>pack.toLowerCase()!==String(name).toLowerCase());
    const packs=added?cleanLibrary({packs:[name,...others]}).packs:others;
    return this.write(c,{...rest,packs,favorites});
  },
  // Clients send packs and recents; favourites only change through addFavorite/removeFavorite.
  async saveLibrary(c,params){
    const {favorites}=await this.library(c);
    return this.write(c,{...cleanLibrary(params),favorites});
  },
  async addFavorite(c,params){
    const att=await mail.attachment(c,params?.attId);
    const object=await r2Service.getObj(c,att.key);
    if(!object||(object.status!==undefined&&!object.ok))throw new BizError('stickersFavoriteUnavailable',404);
    const bytes=new Uint8Array(await object.arrayBuffer());
    if(bytes.length>FAVORITE_MAX_BYTES)throw new BizError('stickersFavoriteTooLarge',413);
    const format=sniffSticker(bytes);
    if(!format)throw new BizError('stickersFavoriteUnsupported',415);
    const id=(await digest(`${userContext.getUserId(c)}:`+Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join(''))).slice(0,32);
    const library=await this.library(c);
    if(!library.favorites.some(f=>f.id===id)){
      if(library.favorites.length>=FAVORITE_LIMIT)throw new BizError('stickersFavoriteFull',409);
      await r2Service.putObj(c,favoriteKey(c,id),bytes,{contentType:FAVORITE_TYPES[format]});
    }
    const {updatedAt,...rest}=library;
    return this.write(c,{...rest,favorites:[{id,format},...library.favorites.filter(f=>f.id!==id)]});
  },
  async removeFavorite(c,id){
    const library=await this.library(c);
    if(!library.favorites.some(f=>f.id===id))return library;
    try{await r2Service.delete(c,favoriteKey(c,id));}catch{}
    const {updatedAt,...rest}=library;
    return this.write(c,{...rest,favorites:library.favorites.filter(f=>f.id!==id)});
  },
  async favorite(c,id){
    const {favorites}=await this.library(c),item=favorites.find(f=>f.id===id);
    if(!item)throw new BizError('stickersErrorNotFound',404);
    const bytes=await readStored(c,favoriteKey(c,id));
    if(!bytes)throw new BizError('stickersFavoriteUnavailable',404);
    return new Response(bytes,{headers:{'Content-Type':FAVORITE_TYPES[item.format],'Cache-Control':'private, max-age=31536000, immutable','X-Content-Type-Options':'nosniff'}});
  },
  async file(c,name,id){
    if(OWN_PACK.test(name||''))return own.file(c,name,id);
    const pack=await this.pack(c,name),sticker=pack.stickers.find(item=>item.id===id);
    if(!sticker)throw new BizError('stickersErrorNotFound',404);
    try{
      let bytes,mime;
      const mimeOf=format=>format==='webp'?'image/webp':format==='webm'?'video/webm':'application/x-tgsticker';
      const key=pack.source==='telegram'&&await storeKey(pack.name,id);
      const stored=key&&await readStored(c,key);
      if(stored)return new Response(stored,{headers:{'Content-Type':mimeOf(sticker.format),'Cache-Control':'private, max-age=86400','X-Content-Type-Options':'nosniff'}});
      if(pack.source==='public')({bytes,mime}=await fetchPublicSticker(sticker.url));
      else{
        const {tgBotToken}=await setting.query(c);bytes=await fetchSticker(tgBotToken,id);
        mime=mimeOf(sticker.format);
        c.executionCtx?.waitUntil?.(writeStored(c,key,bytes,mime));
      }
      return new Response(bytes,{headers:{'Content-Type':mime,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
    }catch(error){fail(error);}
  }
};
