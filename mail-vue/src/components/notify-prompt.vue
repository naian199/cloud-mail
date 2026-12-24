<template>
  <aside v-if="visible" class="notify-prompt">
    <Icon icon="cloud-mail:bell" width="22" aria-hidden="true" />
    <p><strong>{{ t('notifyPromptTitle') }}</strong><small>{{ needsInstall ? t('pushIosInstall') : t('notifyPromptText') }}</small></p>
    <el-button type="primary" size="small" :loading="pushBusy" @click="enable">{{ needsInstall ? t('appInstallMobileTitle') : t('pushEnable') }}</el-button>
    <el-button size="small" text @click="later">{{ t('notifyPromptLater') }}</el-button>
  </aside>
</template>
<script setup>
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { Icon } from '@iconify/vue';
import { ElMessage } from 'element-plus';
import { enablePush, pushActive, pushBusy, pushPermission } from '@/composables/use-push-notifications';
import { installPlatform, standaloneApp } from '@/utils/app-install.mjs';
import { useAppInstall } from '@/composables/use-app-install';

// Browsers only allow asking for permission after a tap, so offer the tap. "Later" waits a week.
const KEY = 'cloud-mail:notify-prompt-later';
const { t, locale } = useI18n(), { install } = useAppInstall();
const dismissed = ref(Date.now() - Number(localStorage.getItem(KEY) || 0) < 7 * 86400000);
const needsInstall = installPlatform(navigator) === 'ios' && !standaloneApp(window, navigator);
const visible = computed(() => !dismissed.value && !pushActive.value &&
    (needsInstall || (pushPermission.value === 'default' && 'PushManager' in window)));
function later() { localStorage.setItem(KEY, String(Date.now())); dismissed.value = true; }
async function enable() {
  if (needsInstall) return install();
  try {
    await enablePush(locale.value);
    ElMessage.success(t('pushDeviceEnabled'));
  } catch (reason) {
    ElMessage.error(t(['pushUnsupported', 'pushDenied', 'pushDeviceLimit'].includes(reason.message) ? reason.message : 'pushError'));
  }
}
</script>
<style scoped>
.notify-prompt { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 8px 12px; flex-shrink: 0; border-bottom: 1px solid var(--el-border-color); background: var(--el-color-primary-light-9); color: var(--el-color-primary); }
.notify-prompt p { flex: 1; min-width: 160px; margin: 0; display: grid; font-size: 13px; }
.notify-prompt small { color: var(--el-text-color-secondary); }
.notify-prompt .el-button { margin: 0; }
</style>
