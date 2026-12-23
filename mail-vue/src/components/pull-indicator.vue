<template>
  <div class="pull-indicator" :class="{ settling: !pull || refreshing }" :style="{ height: pull + 'px' }" :role="refreshing ? 'status' : undefined" :aria-label="refreshing ? t('pullRefreshing') : undefined">
    <span v-if="pull" class="pull-ring" :class="{ spinning: refreshing }" :style="refreshing ? {} : { transform: `rotate(${pull * 5}deg)` }" />
  </div>
</template>

<script setup>
import { useI18n } from 'vue-i18n';
defineProps({ pull: { type: Number, default: 0 }, refreshing: Boolean });
const { t } = useI18n();
</script>

<style scoped>
.pull-indicator { display: flex; align-items: center; justify-content: center; overflow: hidden; flex-shrink: 0; }
.pull-indicator.settling { transition: height .2s; }
.pull-ring { width: 22px; height: 22px; border-radius: 50%; border: 3px solid var(--el-color-primary-light-7); border-top-color: var(--el-color-primary); }
.spinning { animation: pull-spin .7s linear infinite; }
@keyframes pull-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .spinning { animation: none; } .pull-indicator.settling { transition: none; } }
</style>
