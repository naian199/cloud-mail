<template>
  <span class="sticker-thumb">
    <StickerMedia v-if="first" still :format="pack.source === 'public' ? 'image' : mediaFormat(first.format)" :label="name[0]" :load="() => stickerBlob(pack, first)" />
    <span v-else aria-hidden="true">{{ name.startsWith('own-') ? '★' : name[0].toUpperCase() }}</span>
  </span>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import StickerMedia from './sticker-media.vue';
import { getPack, stickerBlob } from '@/utils/sticker-api';

const props = defineProps({ name: { type: String, required: true }, version: { type: Number, default: 0 } });
const pack = ref(null), first = computed(() => pack.value?.stickers?.[0]);
const mediaFormat = (format) => (['png', 'jpg', 'gif'].includes(format) ? 'image' : format);
async function load() {
  try { pack.value = await getPack(props.name); } catch { pack.value = null; }
}
onMounted(load);
watch(() => [props.name, props.version], load);
</script>

<style scoped>
.sticker-thumb { display: grid; place-items: center; width: 26px; height: 26px; }
.sticker-thumb :deep(.sticker-media) { width: 26px; height: 26px; }
.sticker-thumb :deep(.sticker-fallback) { font-size: 16px; }
</style>
