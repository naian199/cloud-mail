<template>
  <el-dialog :model-value="!!name" :title="title" width="min(420px, calc(100% - 24px))" append-to-body @update:model-value="!$event && $emit('close')">
    <p v-if="error" class="pack-error" role="alert">{{ t(error) }}</p>
    <div v-loading="loading" class="pack-grid">
      <StickerMedia v-for="sticker in pack?.stickers || []" :key="`${pack.name}:${sticker.id}`" :format="pack.source === 'public' ? 'image' : mediaFormat(sticker.format)" :label="sticker.emoji" :load="() => stickerBlob(pack, sticker)" />
    </div>
    <template #footer>
      <el-button v-if="pack && !pack.mine" :type="added ? 'default' : 'primary'" :loading="saving" @click="toggle">
        {{ t(added ? 'stickersPackRemove' : 'stickersPackAdd') }}
      </el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import StickerMedia from './sticker-media.vue';
import { getPack, getLibrary, addPack, removePack, stickerBlob } from '@/utils/sticker-api';

const props = defineProps({ name: { type: String, default: '' } });
defineEmits(['close']);
const { t } = useI18n();
const pack = ref(null), added = ref(false), loading = ref(false), saving = ref(false), error = ref('');
const title = computed(() => pack.value?.title || (props.name.startsWith('own-') ? t('stickersSharedPack') : props.name));
const mediaFormat = (format) => (['png', 'jpg', 'gif'].includes(format) ? 'image' : format);
watch(() => props.name, async (name) => {
  pack.value = null; error.value = ''; added.value = false;
  if (!name) return;
  loading.value = true;
  try {
    const [data, library] = await Promise.all([getPack(name), getLibrary()]);
    if (name !== props.name) return;
    pack.value = data;
    added.value = library.packs.some((item) => item.toLowerCase() === name.toLowerCase());
  } catch (failure) {
    if (name === props.name) error.value = failure?.message === 'stickersErrorNotFound' && name.startsWith('own-') ? 'stickersPackPrivate' : 'stickersErrorNetwork';
  } finally {
    if (name === props.name) loading.value = false;
  }
});
async function toggle() {
  saving.value = true;
  try {
    await (added.value ? removePack : addPack)(props.name);
    added.value = !added.value;
  } finally {
    saving.value = false;
  }
}
</script>

<style scoped>
.pack-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; min-height: 120px; max-height: 55vh; overflow: auto; }
.pack-grid :deep(.sticker-media) { width: 100%; height: auto; aspect-ratio: 1; }
.pack-error { margin: 0; }
</style>
