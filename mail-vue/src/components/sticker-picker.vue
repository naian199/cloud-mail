<template>
  <el-popover
    v-if="!compact"
    v-model:visible="opened"
    trigger="click"
    placement="top-start"
    :width="340"
    popper-class="sticker-picker-popover"
  >
    <template #reference
      ><el-button class="sticker-trigger" :disabled="disabled" text :aria-label="t('stickersTitle')"
        >☺</el-button
      ></template
    >
    <div ref="desktopHost"></div>
  </el-popover>
  <el-button
    v-else
    class="sticker-trigger"
    :disabled="disabled"
    text
    :aria-label="t('stickersTitle')"
    :aria-expanded="opened"
    @click="opened = !opened"
    >☺</el-button
  >
  <Teleport v-if="opened && panelTarget" :to="panelTarget">
    <div
      class="sticker-picker"
      :class="{ 'sticker-picker-docked': compact }"
      @pointerdown.capture="beginDrag"
      @pointermove.capture="moveDrag"
      @pointercancel.capture="dragged = true"
      @touchstart.passive="beginTouch"
      @touchmove.passive="moveTouch"
      @click.capture="guardClick"
    >
      <!-- One strip of sources: recent, emoji, the built-in pack, imported packs, then "add". -->
      <div class="picker-strip">
        <div class="strip-sources" role="tablist" :aria-label="t('stickersTitle')">
          <button
            v-for="item in sources"
            :key="item.id"
            type="button"
            role="tab"
            class="strip-item"
            :class="{ active: view === item.id }"
            :aria-selected="view === item.id"
            :aria-label="item.label"
            :title="item.label"
            :data-source="item.id"
            @click="select(item.id)"
          >
            <Icon v-if="item.icon" :icon="item.icon" width="20" aria-hidden="true" />
            <StickerThumb v-else-if="item.pack" :name="item.pack" :version="ownVersion" />
            <span v-else aria-hidden="true">{{ item.glyph }}</span>
          </button>
          <button
            type="button"
            role="tab"
            class="strip-item"
            :class="{ active: view === 'manage' }"
            :aria-selected="view === 'manage'"
            :aria-label="t('stickersAdd')"
            :title="t('stickersAdd')"
            data-source="manage"
            @click="select('manage')"
          >
            <Icon icon="cloud-mail:plus" width="20" aria-hidden="true" />
          </button>
        </div>
        <el-button text class="picker-close" :aria-label="t('chatBack')" @click="close">×</el-button>
      </div>

      <el-input
        v-if="view === 'emoji' || view === 'recent'"
        v-model="query"
        class="picker-search"
        clearable
        :placeholder="t('emojiSearch')"
        :aria-label="t('emojiSearch')"
        @keydown.enter.prevent
      />

      <div class="picker-results" ref="results" @scroll.passive="onResultsScroll">
        <!-- Search: one flat list across every emoji. -->
        <template v-if="searching">
          <div class="emoji-grid">
            <button v-for="item in searchResults" :key="item.native" type="button" :title="item.title" @click="chooseEmoji(item.native)">
              {{ item.native }}
            </button>
          </div>
        </template>

        <template v-else-if="view === 'recent'">
          <section v-if="recentStickers.length">
            <h3>{{ t('stickersTitle') }}</h3>
            <div class="sticker-grid">
              <button
                v-for="sticker in recentStickers"
                :key="`${sticker.pack}:${sticker.id}`"
                type="button"
                :aria-label="sticker.emoji"
                :disabled="sending || disabled"
                @click="choose(sticker, sticker)"
              >
                <StickerMedia :format="sticker.source === 'public' ? 'image' : mediaFormat(sticker.format)" :max-bytes="sticker.source === 'favorite' ? FAVORITE_MAX_BYTES : undefined" :label="sticker.emoji" :load="() => loadFile(sticker, sticker)" />
              </button>
            </div>
          </section>
          <section v-if="recentEmoji.length">
            <h3>{{ t('stickersEmoji') }}</h3>
            <div class="emoji-grid">
              <button v-for="native in recentEmoji" :key="native" type="button" @click="chooseEmoji(native)">{{ native }}</button>
            </div>
          </section>
        </template>

        <template v-else-if="view === 'emoji'">
          <section v-for="group in emojiGroups" :key="group.id" class="emoji-section">
            <h3>{{ t(group.label) }}</h3>
            <div class="emoji-grid">
              <button v-for="item in group.items" :key="item.native" type="button" :title="item.title" @click="chooseEmoji(item.native)">
                {{ item.native }}
              </button>
            </div>
          </section>
        </template>

        <template v-else-if="view === 'manage'">
          <div class="sticker-import" @keydown.enter.prevent.stop="importPack">
            <el-input
              v-model="packInput"
              maxlength="300"
              :placeholder="t('stickersLink')"
              :aria-label="t('stickersLink')"
              :disabled="loading || sending"
            /><el-button :loading="loading" :disabled="!packInput.trim() || sending" @click="importPack">{{
              t('stickersImport')
            }}</el-button
            ><el-button
              class="sticker-upload"
              :disabled="sending"
              :aria-label="t('stickersUploadAction') + ' (WebP · TGS · WebM)'"
              :title="t('stickersUploadAction') + ' (WebP · TGS · WebM)'"
              :loading="uploading"
              @click="uploadInput?.click()"
              ><Icon icon="cloud-mail:upload" width="17" aria-hidden="true"
            /></el-button>
            <input ref="uploadInput" type="file" hidden accept=".webp,.tgs,.webm,image/webp,video/webm,application/x-tgsticker" multiple @change="upload" />
          </div>
          <p class="sticker-hint">{{ t('stickersImportHint') }}</p>
          <p v-if="error" class="sticker-error" role="alert">{{ t(error) }}</p>
        </template>

        <template v-else-if="view === FAVORITES_ID">
          <div class="favorites-head">
            <h3>{{ t('stickersFavorites') }}</h3>
            <el-button v-if="favorites.length" text size="small" class="favorites-edit" @click="editing = !editing">{{ editing ? t('stickersDone') : t('stickersManage') }}</el-button>
          </div>
          <p v-if="error" class="sticker-error" role="alert">{{ t(error) }}</p>
          <p v-if="!favorites.length" class="sticker-hint">{{ t('stickersFavoritesEmpty') }}</p>
          <div class="sticker-grid">
            <div v-for="sticker in favoriteStickers" :key="sticker.id" class="favorite-item">
              <button
                type="button"
                :aria-label="t('stickersFavorites')"
                :disabled="sending || disabled || editing"
                @click="choose(sticker, favoritesPack)"
              >
                <StickerMedia :format="mediaFormat(sticker.format)" :max-bytes="FAVORITE_MAX_BYTES" label="❤" :load="() => loadFile(sticker, favoritesPack)" />
              </button>
              <button v-if="editing" type="button" class="favorite-remove" :aria-label="t('delete')" @click="removeFavorite(sticker)">×</button>
            </div>
          </div>
        </template>

        <template v-else>
          <p v-if="pack?.partial" class="sticker-preview-note" role="status">{{ t('stickersPublicPreview') }}</p>
          <p v-if="error" class="sticker-error" role="alert">{{ t(error) }}</p>
          <!-- The chosen pack, then the following ones as the reader scrolls on. -->
          <section v-for="section in sections" :key="section.name" :data-pack="section.name" class="pack-section">
            <div class="favorites-head">
              <h3>{{ packTitle(section) }}</h3>
              <label v-if="section.mine" class="pack-share">{{ t('stickersShare') }}<el-switch :model-value="section.shared" size="small" @change="setShared" /></label>
              <el-button v-if="section.mine && section.stickers.length" text size="small" class="own-edit" @click="editing = !editing">{{ editing ? t('stickersDone') : t('stickersManage') }}</el-button>
            </div>
            <p v-if="section.mine && !section.stickers.length" class="sticker-hint">{{ t('stickersOwnEmpty') }}</p>
            <div class="sticker-grid">
              <div v-for="sticker in section.stickers" :key="`${section.name}:${sticker.id}`" class="favorite-item">
                <button
                  type="button"
                  :aria-label="sticker.emoji"
                  :disabled="sending || loading || disabled || (editing && section.mine)"
                  @click="choose(sticker, section)"
                >
                  <StickerMedia
                    :format="section.source === 'public' ? 'image' : mediaFormat(sticker.format)"
                    :label="sticker.emoji"
                    :load="() => loadFile(sticker, section)"
                  />
                </button>
                <button v-if="editing && section.mine" type="button" class="favorite-remove" :aria-label="t('delete')" @click="removeOwn(sticker)">×</button>
              </div>
            </div>
          </section>
          <a v-if="pack?.source === 'builtin'" class="sticker-credit" href="https://googlefonts.github.io/noto-emoji-animation/" target="_blank" rel="noopener noreferrer">{{ t('stickersNotoCredit') }}</a>
        </template>
      </div>
    </div>
  </Teleport>
</template>
<script setup>
import { computed, ref, watch, nextTick, onBeforeUnmount, provide } from 'vue';
import { useI18n } from 'vue-i18n';
import http from '@/axios';
import StickerMedia from './sticker-media.vue';
import { fileToBase64 } from '@/utils/file-utils';
import { Icon } from '@iconify/vue';
import { DEFAULT_PACK_ID, defaultPack } from './default-stickers.js';
import {packName as normalizePackName} from '../../../shared/telegram-pack-name.mjs';
import { OWN_PACK, stickerFilename } from '../../../shared/sticker-ref.mjs';
import StickerThumb from './sticker-thumb.vue';
import { getMyPack, shareMyPack, addMySticker, removeMySticker, getPack, stickerBlob } from '@/utils/sticker-api';
const props = defineProps({ disabled: Boolean, compact: Boolean, dock: Object, context: String });
const emit = defineEmits(['emoji', 'attachment', 'visibility']);
const myPack = ref(null), following = ref([]), uploading = ref(false), ownVersion = ref(0), scrolling = ref(false);
provide('stickersPaused', scrolling);
const { t } = useI18n();
const desktopHost = ref(null),
  results = ref(null);
const panelTarget = computed(() => (props.compact ? props.dock : desktopHost.value));
let dragStart = null,
  dragged = false;
function beginDrag(event) {
  dragStart = { x: event.clientX, y: event.clientY };
  dragged = false;
}
function moveDrag(event) {
  if (dragStart && Math.hypot(event.clientX - dragStart.x, event.clientY - dragStart.y) > 8)
    dragged = true;
}
function beginTouch(event) {
  const touch = event.touches[0];
  if (touch) beginDrag(touch);
}
function moveTouch(event) {
  const touch = event.touches[0];
  if (touch) moveDrag(touch);
}
function guardClick(event) {
  if (dragged) {
    event.preventDefault();
    event.stopPropagation();
  }
}
function close() {
  opened.value = false;
}
defineExpose({ close });
onBeforeUnmount(() => {if(saveTimer)flushLibrary();disposed=true;invalidate();emit('visibility', false);});

const FAVORITES_ID = '@favorites';
const FAVORITE_MAX_BYTES = 2 * 1024 * 1024;
const FORMATS = { webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webm: 'video/webm', tgs: 'application/x-tgsticker' };
const mediaFormat = (format) => (['png', 'jpg', 'gif'].includes(format) ? 'image' : format);
const RECENT_EMOJI_KEY = 'cloud-mail:recent-emoji';
const RECENT_STICKERS_KEY = 'cloud-mail:recent-stickers';
const FAVORITES_KEY = 'cloud-mail:sticker-favorites';
const EMOJI_GROUPS = {
  people: 'emojiCatPeople', nature: 'emojiCatNature', foods: 'emojiCatFoods', activity: 'emojiCatActivity',
  places: 'emojiCatPlaces', objects: 'emojiCatObjects', symbols: 'emojiCatSymbols', flags: 'emojiCatFlags'
};

const opened = ref(false),
  view = ref('emoji'),
  query = ref(''),
  emoji = ref([]),
  emojiGroups = ref([]),
  packInput = ref(''),
  activeName = ref(''),
  names = ref([]),
  pack = ref(null),
  loading = ref(false),
  sending = ref(false),
  error = ref(''),
  recentEmoji = ref(readList(RECENT_EMOJI_KEY).filter((e) => typeof e === 'string' && e.length <= 16).slice(0, 32)),
  favorites = ref(readList(FAVORITES_KEY).filter((f) => f && /^[a-f0-9]{32}$/.test(f.id) && FORMATS[f.format]).slice(0, 100)),
  recentStickers = ref(readList(RECENT_STICKERS_KEY).filter(validRecent).slice(0, 12)),
  editing = ref(false);
const favoritesPack = { name: FAVORITES_ID, source: 'favorite' };
const favoriteStickers = computed(() => favorites.value.map((f) => ({ ...f, emoji: '❤' })));
const uploadInput=ref();

function readList(key) {
  try { const list = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(list) ? list : []; } catch { return []; }
}
function writeList(key, list) {
  try { localStorage.setItem(key, JSON.stringify(list)); } catch {}
}
function validRecent(s) {
  return s && typeof s === 'object' && typeof s.id === 'string' && typeof s.pack === 'string'
    && (s.pack === DEFAULT_PACK_ID || s.pack === FAVORITES_ID || /^[A-Za-z0-9_]{1,64}$/.test(s.pack))
    && FORMATS[s.format] && ['builtin', 'public', 'telegram', 'favorite', undefined].includes(s.source)
    && (s.source !== 'favorite' || favorites.value.some((f) => f.id === s.id));
}

const sources = computed(() => [
  ...(recentEmoji.value.length || recentStickers.value.length ? [{ id: 'recent', icon: 'cloud-mail:clock', label: t('stickersRecent') }] : []),
  { id: 'emoji', icon: 'cloud-mail:smile', label: t('stickersEmoji') },
  { id: FAVORITES_ID, icon: 'cloud-mail:heart', label: t('stickersFavorites') },
  { id: DEFAULT_PACK_ID, glyph: '✨', label: t('stickersDefaultPack') },
  ...(myPack.value ? [{ id: myPack.value.name, pack: myPack.value.name, label: t('stickersMine') }] : []),
  ...names.value.filter((name) => name !== myPack.value?.name).map((name) => ({ id: name, pack: name, label: OWN_PACK.test(name) ? t('stickersSharedPack') : name }))
]);
const sections = computed(() => (pack.value ? [pack.value, ...following.value] : []));
function packTitle(section) {
  if (section.source === 'builtin') return t('stickersDefaultPack');
  if (section.source === 'own') return t(section.mine ? 'stickersMine' : 'stickersSharedPack');
  return section.name;
}
async function loadMine() {
  try { myPack.value = await getMyPack(); } catch { /* The other packs still work. */ }
}
function applyMine(data) {
  myPack.value = data;
  ownVersion.value++;
  if (pack.value && pack.value.name === data?.name) pack.value = data;
  following.value = following.value.map((section) => (section.name === data?.name ? data : section));
}
async function setShared(shared) {
  try { applyMine(await shareMyPack(shared)); } catch { /* The request reports its own error. */ }
}
async function removeOwn(sticker) {
  try { applyMine(await removeMySticker(sticker.id)); blobCache.clear(); } catch { /* The request reports its own error. */ }
}
let scrollTimer, appending = false;
function onResultsScroll() {
  scrolling.value = true;
  clearTimeout(scrollTimer);
  scrollTimer = setTimeout(() => { scrolling.value = false; }, 160);
  const element = results.value;
  if (element && element.scrollHeight - element.scrollTop - element.clientHeight < 120) appendNext();
}
async function appendNext() {
  const order = sources.value.filter((item) => item.id === DEFAULT_PACK_ID || item.pack).map((item) => item.id);
  const last = sections.value.at(-1)?.name, next = order[order.indexOf(last) + 1];
  if (appending || !last || order.indexOf(last) < 0 || !next) return;
  appending = true;
  const shown = view.value;
  try {
    const data = next === DEFAULT_PACK_ID ? defaultPack : await getPack(next);
    if (view.value === shown && !sections.value.some((section) => section.name === data.name)) following.value.push(data);
  } catch { /* A pack that cannot load is opened from its own tab. */ } finally {
    appending = false;
  }
}
const searching = computed(() => (view.value === 'emoji' || view.value === 'recent') && !!query.value.trim());
const searchResults = computed(() => {
  const q = query.value.trim().toLowerCase();
  return emoji.value.filter((e) => e.name.includes(q) || e.native.includes(q)).slice(0, 240);
});

function select(id) {
  picked = true;
  view.value = id;
  error.value = '';
  editing.value = false;
  if (id !== 'emoji' && id !== 'recent' && id !== 'manage' && id !== FAVORITES_ID) {
    activeName.value = id;
    loadPack(id);
  }
}
function chooseEmoji(value) {
  recentEmoji.value = [value, ...recentEmoji.value.filter((e) => e !== value)].slice(0, 32);
  writeList(RECENT_EMOJI_KEY, recentEmoji.value);
  saveLibrary();
  emit('emoji', value);
  if (!props.compact) close();
}
function rememberSticker(sticker, from) {
  const entry = { pack: from.name, source: from.source, id: sticker.id, emoji: sticker.emoji, format: sticker.format };
  recentStickers.value = [entry, ...recentStickers.value.filter((s) => !(s.pack === entry.pack && s.id === entry.id))].slice(0, 12);
  writeList(RECENT_STICKERS_KEY, recentStickers.value);
  saveLibrary();
}

// The library (imported packs and recents) belongs to the account and is kept on the server,
// so it follows the user to every device. localStorage only keeps a copy for a fast first paint.
const PACKS_KEY = 'cloud-mail:sticker-packs';
let saveTimer = null, libraryLoaded = false, libraryRequest = null;
function applyLibrary(data) {
  names.value = (data.packs || []).slice(0, 20);
  recentEmoji.value = (data.recentEmoji || []).slice(0, 32);
  favorites.value = (data.favorites || []).slice(0, 100);
  recentStickers.value = (data.recentStickers || []).filter(validRecent).slice(0, 12);
  writeList(FAVORITES_KEY, favorites.value);
  writeList(PACKS_KEY, names.value);
  writeList(RECENT_EMOJI_KEY, recentEmoji.value);
  writeList(RECENT_STICKERS_KEY, recentStickers.value);
}
function libraryBody() {
  return { packs: names.value, recentEmoji: recentEmoji.value, recentStickers: recentStickers.value };
}
function syncLibrary() {
  if (libraryRequest) return libraryRequest;
  libraryRequest = (async () => {
    try {
      const data = await http.get('/mail-chat/stickers/library', { noMsg: true });
      if (disposed) return;
      const local = libraryBody();
      // Nothing saved on the account yet: upload what this browser already had.
      if (!data.updatedAt && !data.favorites?.length && (local.packs.length || local.recentEmoji.length || local.recentStickers.length)) {
        libraryLoaded = true;
        flushLibrary();
        return;
      }
      if (!saveTimer) applyLibrary(data);
      libraryLoaded = true;
    } catch {
      // Offline or an older server: keep the local copy.
    } finally {
      libraryRequest = null;
    }
  })();
  return libraryRequest;
}
function flushLibrary() {
  clearTimeout(saveTimer);
  saveTimer = null;
  if (!libraryLoaded) return;
  http.put('/mail-chat/stickers/library', libraryBody(), { noMsg: true }).catch(() => {});
}
async function removeFavorite(sticker) {
  try {
    const data = await http.delete(`/mail-chat/stickers/favorites/${sticker.id}`, { noMsg: true });
    favorites.value = (data.favorites || []).slice(0, 100);
    writeList(FAVORITES_KEY, favorites.value);
    recentStickers.value = recentStickers.value.filter(validRecent);
    writeList(RECENT_STICKERS_KEY, recentStickers.value);
    if (!favorites.value.length) editing.value = false;
  } catch {
    error.value = 'stickersErrorNetwork';
  }
}
function saveLibrary() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushLibrary, 600);
}

watch(
  opened,
  (value) => {
    emit('visibility', value);
    if (value) init();
    else if (saveTimer) flushLibrary();
    else invalidate();
  },
  { flush: 'sync' }
);
watch([() => props.compact, () => props.context], close);
watch([view, query, activeName], () =>
  nextTick(() => {
    following.value = [];
    editing.value = false;
    if (results.value) results.value.scrollTop = 0;
  })
);
let picked = false,
  initialized = false,
  version = 0, pending, disposed=false;
const blobCache=new Map();
function invalidate(){version++;pending?.abort();pending=null;loading.value=false;sending.value=false;blobCache.clear();}
function errorKey(error){return ['stickersErrorLink','stickersErrorConfig','stickersErrorAuth','stickersErrorNotFound','stickersErrorNetwork','stickersErrorEmpty','stickersErrorPublic'].includes(error?.message)?error.message:'stickersErrorNetwork';}
async function init() {
  const synced = syncLibrary();
  loadMine();
  if (initialized) {
    if (![ 'emoji', 'recent', 'manage', FAVORITES_ID ].includes(view.value)) loadPack(view.value);
    return;
  }
  if (disposed) return;
  initialized = true;
  try {
    const data = (await import('@emoji-mart/data')).default;
    if(disposed)return;
    if(!opened.value){initialized=false;return;}
    const entry = (e) => ({
      native: e.skins[0].native,
      title: e.name,
      name: [e.name, e.id, ...(e.keywords || [])].join(' ').toLowerCase()
    });
    emojiGroups.value = data.categories
      .filter((c) => EMOJI_GROUPS[c.id])
      .map((c) => ({ id: c.id, label: EMOJI_GROUPS[c.id], items: c.emojis.map((id) => data.emojis[id]).filter(Boolean).map(entry) }));
    emoji.value = emojiGroups.value.flatMap((g) => g.items);
    const saved = readList(PACKS_KEY);
    names.value = saved.filter((s) => typeof s === 'string' && (/^[A-Za-z0-9_]{1,64}$/.test(s) || OWN_PACK.test(s))).slice(0, 20);
    await synced;
    if(disposed)return;
    // Open on what was used last; with no history yet, the emoji list.
    // Never over a tab the user picked while this was loading.
    if (!picked && (recentEmoji.value.length || recentStickers.value.length)) view.value = 'recent';
  } catch {
    error.value = 'stickersError';
  }
}
async function loadPack(value=activeName.value) {
  if(value===DEFAULT_PACK_ID){++version;pending?.abort();pending=null;loading.value=false;error.value='';pack.value=defaultPack;activeName.value=DEFAULT_PACK_ID;blobCache.clear();return defaultPack;}
  let name;try{name=OWN_PACK.test(value)?value:normalizePackName(value);}catch{error.value='stickersErrorLink';return null;}
  if(pack.value?.name===name&&!error.value&&!OWN_PACK.test(name))return pack.value;
  const current=++version;pending?.abort();pending=new AbortController();
  loading.value=true;error.value='';pack.value=null;
  try{
    const data=await http.get('/mail-chat/stickers/pack',{params:{name},signal:pending.signal,noMsg:true,timeout:35000});
    if(current!==version)return null;
    pack.value=data;activeName.value=data.name;blobCache.clear();return data;
  }catch(failure){if(current===version)error.value=errorKey(failure);return null;}
  finally{if(current===version){loading.value=false;pending=null;}}
}
async function importPack(){
  if(loading.value||sending.value)return;
  const data=await loadPack(packInput.value);if(!data)return;
  names.value=[data.name,...names.value.filter(name=>name.toLowerCase()!==data.name.toLowerCase())].slice(0,20);
  writeList(PACKS_KEY,names.value);
  saveLibrary();
  packInput.value='';
  view.value=data.name;
}
// `from` names the sticker's pack; recent stickers carry their own, the open pack is the default.
async function loadFile(sticker, from = pack.value) {
  const name=from?.name||from?.pack;if(!name)throw Error('stickersErrorNetwork');
  const key=`${name}:${sticker.id}`;if(blobCache.has(key))return blobCache.get(key);
  const current=version;
  let blob;
  try{blob=await stickerBlob({name,source:from.source},sticker);}catch(failure){throw Error(errorKey(failure));}
  if(current===version){blobCache.set(key,blob);if(blobCache.size>24)blobCache.delete(blobCache.keys().next().value);}
  return blob;
}
async function choose(sticker, recent) {
  if (sending.value || props.disabled) return;
  const from = recent ? { name: recent.pack ?? recent.name, source: recent.source } : pack.value;
  if (!from) return;
  sending.value = true;
  const current=version,context=props.context,source=from.source;
  error.value = '';
  try {
    const blob = await loadFile(sticker, from);
    if(current!==version||context!==props.context||props.disabled)return;
    const content=await fileToBase64(blob);
    if(current!==version||context!==props.context||props.disabled)return;
    const format=source==='public'?({'image/webp':'webp','image/png':'png','image/jpeg':'jpg'}[blob.type]||'webp'):sticker.format;
    emit('attachment', {
      // A private pack of one's own is not named: nobody else could open it.
      filename: stickerFilename(['builtin','favorite'].includes(source) || (from.name === myPack.value?.name && !myPack.value.shared) ? '' : from.name, format),
      size: blob.size,
      contentType: source==='public' ? blob.type : FORMATS[sticker.format] || 'application/x-tgsticker',
      content
    });
    rememberSticker(sticker, from);
    opened.value = false;
  } catch(failure) {
    if(current===version)error.value=errorKey(failure);
  } finally {
    if(current===version)sending.value = false;
  }
}
// Uploaded files become stickers in the user's own pack; nothing is sent.
async function upload(event) {
  const files=[...event.target.files||[]];
  event.target.value='';
  if(!files.length||uploading.value)return;
  uploading.value=true;error.value='';
  let data=null;
  for(const file of files.slice(0,20)){
    try{data=await addMySticker(await fileToBase64(file));}
    catch(failure){error.value=['stickersUploadTooLarge','stickersUploadFull','stickersFavoriteUnsupported'].includes(failure?.message)?failure.message:'stickersErrorNetwork';}
  }
  uploading.value=false;
  if(data){
    applyMine(data);
    if(!error.value){await loadPack(data.name);view.value=data.name;}
  }
}
</script>
<style scoped>
.sticker-trigger {
  font-size: 26px;
  padding: 0 7px;
  min-height: 36px;
}
.sticker-picker {
  height: min(420px, 55dvh);
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
}
.sticker-picker-docked {
  height: min(340px, calc(var(--chat-viewport-height, 100dvh) * 0.42));
  padding-top: 8px;
  border-top: 1px solid var(--el-border-color-light);
  margin-top: 6px;
}
.picker-strip {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 4px;
  padding-bottom: 6px;
  border-bottom: 1px solid var(--el-border-color-lighter);
}
.strip-sources {
  display: flex;
  flex: 1;
  min-width: 0;
  gap: 2px;
  overflow-x: auto;
  scrollbar-width: none;
}
.strip-sources::-webkit-scrollbar { display: none; }
.favorites-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.favorites-head .favorites-edit { min-height: 26px; height: 26px; padding: 0 8px; font-size: 12px; line-height: 1; }
.favorites-head h3 { margin: 0; }
.favorite-item { position: relative; display: grid; }
.favorite-item > button:first-child { width: 100%; }
.favorite-remove {
  position: absolute;
  top: 2px;
  right: 2px;
  width: 22px;
  height: 22px;
  min-height: 22px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-size: 15px;
  line-height: 1;
  cursor: pointer;
  color: #fff;
  background: var(--el-color-danger);
  box-shadow: 0 1px 3px rgb(0 0 0 / 25%);
}
.strip-item {
  flex: none;
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  min-height: 36px;
  padding: 0;
  border-radius: 10px;
  color: var(--el-text-color-secondary);
  font-size: 19px;
  font-weight: 600;
}
.strip-item span { font-size: 17px; line-height: 1; }
.strip-item.active {
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
}
.strip-item:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: -2px; }
.picker-close {
  flex: none;
  font-size: 22px;
  padding: 8px;
}
.picker-search {
  flex-shrink: 0;
  margin: 8px 0 2px;
}
.picker-results {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  overflow-anchor: none;
  touch-action: pan-y;
  -webkit-overflow-scrolling: touch;
}
.emoji-section { content-visibility: auto; contain-intrinsic-size: auto 400px; }
h3 {
  margin: 10px 2px 4px;
  font-size: 12px;
  font-weight: 600;
  color: var(--el-text-color-secondary);
}
.emoji-grid {
  display: grid;
  grid-template-columns: repeat(8, minmax(0, 1fr));
}
button {
  border: 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
  min-height: 38px;
  font-size: 24px;
  padding: 2px;
  -webkit-user-select: none;
  user-select: none;
  -webkit-touch-callout: none;
  touch-action: pan-y;
}
button:hover {
  background: var(--el-fill-color);
  border-radius: 6px;
}
.sticker-import {
  display: flex;
  gap: 5px;
  margin-top: 10px;
}
.sticker-import>.el-button{font-size:13px;padding:8px 12px;flex-shrink:0;min-height:32px;margin:0;background:var(--el-color-primary);color:var(--el-color-white);border-radius:6px;}
.sticker-import>.el-button.sticker-upload{width:32px;padding:0;color:var(--el-text-color-regular);background:var(--el-fill-color-light);border:1px solid var(--el-border-color);}
.sticker-import>.el-button.sticker-upload:hover{color:var(--el-color-primary);}
.sticker-hint{color:var(--el-text-color-secondary);font-size:11px;margin:8px 0 0;}
.sticker-preview-note{color:var(--el-color-warning);}
.sticker-error{color:var(--el-color-danger);}
.sticker-credit{display:block;margin:6px 2px 2px;font-size:11px;color:var(--el-text-color-secondary);text-decoration:none;}
.sticker-credit:hover{color:var(--el-color-primary);text-decoration:underline;}
.sticker-import .el-input {
  min-width: 0;
}
.sticker-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
}
.sticker-grid>button,.favorite-item>button:first-child{display:grid;place-items:center;min-width:0;min-height:74px;padding:3px;}
.sticker-grid :deep(.sticker-media) {
  width: 66px;
  height: 66px;
  overflow:hidden;
}
p {
  font-size: 12px;
  overflow-wrap: anywhere;
}
</style>
<style>
.sticker-picker-popover {
  max-width: calc(100vw - 24px);
}
.pack-share { display: flex; align-items: center; gap: 4px; font-size: 12px; margin-left: auto; }
.pack-section + .pack-section { margin-top: 8px; }
</style>
