<template>
  <div v-if="ready" class="update-notice" role="status">
    <span>{{ t('updateReady') }}</span>
    <el-button type="primary" size="small" @click="reload">{{ t('updateReload') }}</el-button>
  </div>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';

// A window left open keeps running the old page after a deployment. The page's entry script has a
// new name in each build, so compare the one running here with the one the site now serves.
const ENTRY = /\/assets\/index-[\w-]+\.js/;
const { t } = useI18n();
const ready = ref(false);
const running = document.querySelector('script[type="module"][src*="/assets/index-"]')?.getAttribute('src')?.match(ENTRY)?.[0];
let timer, last = 0;

async function check() {
  if (ready.value || !running || document.hidden || Date.now() - last < 60000) return;
  last = Date.now();
  try {
    const response = await fetch('/', { cache: 'no-store', headers: { Accept: 'text/html' } });
    if (!response.ok) return;
    const served = (await response.text()).match(ENTRY)?.[0];
    ready.value = !!served && served !== running;
  } catch { /* Offline: ask again later. */ }
}
const reload = () => window.location.reload();

onMounted(() => {
  timer = setInterval(check, 5 * 60000);
  window.addEventListener('focus', check);
  document.addEventListener('visibilitychange', check);
  check();
});
onBeforeUnmount(() => {
  clearInterval(timer);
  window.removeEventListener('focus', check);
  document.removeEventListener('visibilitychange', check);
});
</script>

<style scoped>
.update-notice { position: fixed; z-index: 4000; left: 50%; top: calc(env(safe-area-inset-top) + 10px); transform: translateX(-50%); display: flex; align-items: center; gap: 12px; padding: 8px 10px 8px 16px; white-space: nowrap; border-radius: 22px; font-size: 13px; background: var(--el-bg-color-overlay); color: var(--el-text-color-primary); border: 1px solid var(--el-color-primary); box-shadow: var(--el-box-shadow); }
</style>
