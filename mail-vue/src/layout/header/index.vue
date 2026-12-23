<template>
  <!-- Page title plus the app-wide actions that live nowhere else (install, notices). Account,
       theme, language and sign-out live on the "Me" page, reached from the rail or the tab bar. -->
  <div class="header">
    <div class="header-btn">
      <h1 v-if="title" class="breadcrumb-item">{{ $t(route.meta.title) }}</h1>
    </div>
    <div v-if="toolbar" class="toolbar">
      <el-button v-if="!appInstalled" text :aria-label="t('appInstallTitle')" :title="t('appInstallTitle')" @click="installApp"><Icon icon="cloud-mail:install" width="21" /></el-button>
      <button type="button" class="notice icon-item" :aria-label="t('noticeTitle')" :title="t('noticeTitle')" @click="uiStore.showNotice()">
        <Icon icon="streamline-plump:announcement-megaphone"/>
      </button>
    </div>
  </div>
</template>

<script setup>
import {useAppInstall} from '@/composables/use-app-install';
import {Icon} from "@iconify/vue";
import {useUiStore} from "@/store/ui.js";
import {useRoute} from "vue-router";
import {useI18n} from "vue-i18n";

defineProps({ title: { type:Boolean, default:true }, toolbar: { type:Boolean, default:true } });
const {t} = useI18n();
const {installed:appInstalled,install:installApp}=useAppInstall();
const route = useRoute();
const uiStore = useUiStore();
</script>
<style scoped>
.header {
  font-size: 12px;
  display: grid;
  height: 100%;
  gap: 10px;
  grid-template-columns: minmax(0, 1fr) auto;
}

.header-btn {
  padding-inline: 14px;
  display: inline-flex;
  align-items: center;
  height: 100%;
  min-width: 0;
}

.breadcrumb-item {
  margin: 0;
  font-weight: bold;
  font-size: 14px;
  color: var(--el-text-color-primary);
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.toolbar {
  display: flex;
  align-items: center;
  justify-content: end;
  gap: 6px;
  padding-inline-end: 12px;
}

.icon-item {
  width: 36px;
  height: 36px;
  padding: 0;
  border: 0;
  border-radius: 8px;
  background: none;
  color: var(--el-text-color-primary);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  font-size: 22px;
}

.icon-item:hover { background: var(--base-fill); }
.icon-item:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: -2px; }
.toolbar .el-button { margin: 0; width: 36px; height: 36px; padding: 0; }
</style>
