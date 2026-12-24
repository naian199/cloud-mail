<template>
  <el-dialog :model-value="visible" class="notify-guide" fullscreen :show-close="false" :close-on-press-escape="false" :close-on-click-modal="false" :aria-label="t('notifyPromptTitle')">
    <div class="guide">
      <ol class="guide-dots" aria-hidden="true"><li v-for="n in 4" :key="n" :class="{ on: n <= step }" /></ol>
      <Icon icon="cloud-mail:bell" width="56" class="guide-bell" aria-hidden="true" />

      <template v-if="step === 1">
        <h2>{{ t('notifyPromptTitle') }}</h2>
        <p>{{ t('notifyPromptText') }}</p>
        <el-button class="guide-next" type="primary" size="large" @click="step = 2">{{ t('guideStart') }}</el-button>
      </template>

      <template v-else-if="step === 2">
        <h2>{{ t('guideDeviceTitle') }}</h2>
        <p role="status">{{ t(problem || 'guideReady') }}</p>
        <el-button v-if="problem === 'pushIosInstall'" class="guide-next" type="primary" size="large" @click="install">{{ t('appInstallMobileTitle') }}</el-button>
        <el-button v-else-if="problem" class="guide-next" type="primary" size="large" @click="recheck">{{ t('guideRecheck') }}</el-button>
        <el-button v-else class="guide-next" type="primary" size="large" @click="step = 3">{{ t('guideNext') }}</el-button>
      </template>

      <template v-else-if="step === 3">
        <h2>{{ t('pushEnable') }}</h2>
        <p>{{ t('guideAllow') }}</p>
        <p v-if="error" role="alert">{{ t(error) }}</p>
        <el-button class="guide-next" type="primary" size="large" :loading="pushBusy" @click="enable">{{ t('pushEnable') }}</el-button>
      </template>

      <template v-else>
        <h2>{{ t('pushTest') }}</h2>
        <p>{{ t('guideTestHint') }}</p>
        <p v-if="error" role="alert">{{ t(error) }}</p>
        <el-button size="large" @click="test">{{ t('pushTest') }}</el-button>
        <el-button class="guide-next" type="primary" size="large" @click="done">{{ t('guideReceived') }}</el-button>
      </template>

      <!-- Never a locked door: someone whose device cannot allow it can still get in. -->
      <el-button v-if="step > 1" class="guide-skip" text @click="skip">{{ t('guideSkip') }}</el-button>
    </div>
  </el-dialog>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Icon } from '@iconify/vue';
import { enablePush, pushActive, pushBusy, pushLoaded, pushPermission } from '@/composables/use-push-notifications';
import { installPlatform, standaloneApp } from '@/utils/app-install.mjs';
import { useAppInstall } from '@/composables/use-app-install';
import { chime } from '@/utils/chime';

const KEY = 'cloud-mail:notify-guide-skip';
const { t, locale } = useI18n(), { install } = useAppInstall();
const step = ref(1), error = ref(''), visible = ref(false), checked = ref(0);

// What stops this device from being asked, as the key of the instructions to show.
const problem = computed(() => {
  checked.value;
  if (/MicroMessenger|QQ\/|Weibo|AlipayClient/i.test(navigator.userAgent)) return 'guideInApp';
  if (installPlatform(navigator) === 'ios' && !standaloneApp(window, navigator)) return 'pushIosInstall';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || pushPermission.value === 'unsupported') return 'pushUnsupported';
  if (pushPermission.value === 'denied') return 'guideDenied';
  return '';
});

// Decided once, when the settings for this device are known. Turning notifications off later in
// the settings does not bring the guide back.
watch(pushLoaded, (loaded) => {
  if (!loaded || pushActive.value) return;
  if (localStorage.getItem('cloud-mail:push-device-enabled') === 'off') return;
  visible.value = Date.now() - Number(localStorage.getItem(KEY) || 0) >= 3 * 86400000;
}, { immediate: true });

function recheck() {
  if ('Notification' in window) pushPermission.value = Notification.permission;
  checked.value++;
}
async function enable() {
  error.value = '';
  try {
    await enablePush(locale.value);
    step.value = 4;
  } catch (reason) {
    error.value = ['pushUnsupported', 'pushDenied', 'pushDeviceLimit'].includes(reason.message) ? reason.message : 'pushError';
    if (reason.message === 'pushDenied') step.value = 2;
  }
}
async function test() {
  error.value = '';
  try {
    const registration = await navigator.serviceWorker.ready;
    chime();
    await registration.showNotification('Cloud Mail', { body: t('pushTestBody'), icon: '/mail-brand-192.png', badge: '/mail-brand-192.png', tag: 'cloud-mail:test', renotify: true, vibrate: [120, 60, 120] });
  } catch { error.value = 'pushError'; }
}
function done() { localStorage.removeItem(KEY); visible.value = false; }
function skip() { localStorage.setItem(KEY, String(Date.now())); visible.value = false; }
</script>

<style>
.notify-guide .guide { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; min-height: 80dvh; max-width: 360px; margin: 0 auto; text-align: center; }
.notify-guide h2, .notify-guide p { margin: 0; line-height: 1.6; }
.notify-guide [role=alert] { color: var(--el-color-danger); }
.notify-guide .guide-bell { color: var(--el-color-primary); }
.notify-guide .guide .el-button { margin: 0; }
.notify-guide .guide-next { width: 100%; }
.notify-guide .guide-skip { color: var(--el-text-color-secondary); font-size: 12px; }
.notify-guide .guide-dots { display: flex; gap: 8px; margin: 0; padding: 0; list-style: none; }
.notify-guide .guide-dots li { width: 28px; height: 4px; border-radius: 2px; background: var(--el-border-color); }
.notify-guide .guide-dots li.on { background: var(--el-color-primary); }
</style>
