<template>
  <!-- No way to close it: an outdated page must not go on being used. -->
  <el-dialog :model-value="ready" class="update-notice" width="min(320px, 86vw)" align-center append-to-body :z-index="4000"
             :show-close="false" :close-on-press-escape="false" :close-on-click-modal="false" :aria-label="t('updateReady')">
    <p class="update-text">{{ t('updateReady') }}</p>
    <el-button type="primary" size="large" class="update-button" :loading="reloading" @click="reload">{{ t('updateReload') }}</el-button>
  </el-dialog>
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
const reloading = ref(false);
async function reload() {
  reloading.value = true;
  // Bring the service worker up to date too; never let that hold up the reload.
  try { await Promise.race([navigator.serviceWorker?.getRegistration('/').then((r) => r?.update()), new Promise((r) => setTimeout(r, 2000))]); } catch { /* Reload anyway. */ }
  window.location.reload();
}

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

<style>
.update-notice { text-align: center; }
.update-notice .update-text { margin: 0 0 18px; font-size: 16px; font-weight: 600; }
.update-notice .update-button { width: 100%; }
</style>
