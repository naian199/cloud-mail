<template>
  <div class="pull-indicator" :class="[stage, { settling: stage !== 'pulling' && stage !== 'ready' }]" :style="{ height: pull + 'px' }" role="status">
    <template v-if="pull">
      <span v-if="stage === 'refreshing'" class="pull-dots" aria-hidden="true"><i /><i /><i /></span>
      <span v-else-if="stage === 'done'" class="pull-mark" aria-hidden="true">✓</span>
      <span v-else-if="stage === 'failed'" class="pull-mark" aria-hidden="true">!</span>
      <span v-else class="pull-mark arrow" aria-hidden="true">↓</span>
      <span>{{ t(labels[stage]) }}</span>
      <span v-if="stage === 'refreshing'" class="pull-bar" aria-hidden="true" />
    </template>
  </div>
</template>

<script setup>
import { useI18n } from 'vue-i18n';
defineProps({ pull: { type: Number, default: 0 }, stage: { type: String, default: '' } });
const { t } = useI18n();
const labels = { pulling: 'pullHint', ready: 'pullRelease', refreshing: 'pullRefreshing', done: 'pullDone', failed: 'pullFailed' };
</script>

<style scoped>
.pull-indicator { position: relative; display: flex; align-items: center; justify-content: center; gap: 8px; overflow: hidden; flex-shrink: 0;
  font-size: 13px; color: var(--el-color-primary); background: var(--el-color-primary-light-9); }
.pull-indicator.settling { transition: height .2s; }
.pull-indicator.done { color: var(--el-color-success); background: var(--el-color-success-light-9); }
.pull-indicator.failed { color: var(--el-color-danger); background: var(--el-color-danger-light-9); }
.pull-mark { font-size: 17px; font-weight: 700; line-height: 1; }
.arrow { transition: transform .2s; }
.ready .arrow { transform: rotate(180deg); }
.done .pull-mark { animation: pull-pop .3s cubic-bezier(.2, .9, .3, 1.6); }
.pull-dots { display: flex; gap: 4px; }
.pull-dots i { width: 7px; height: 7px; border-radius: 50%; background: currentColor; animation: pull-bounce .9s infinite ease-in-out; }
.pull-dots i:nth-child(2) { animation-delay: .15s; }
.pull-dots i:nth-child(3) { animation-delay: .3s; }
.pull-bar { position: absolute; left: 0; bottom: 0; width: 35%; height: 3px; background: currentColor; animation: pull-slide 1s infinite ease-in-out; }
@keyframes pull-bounce { 0%, 80%, 100% { transform: translateY(0); opacity: .4; } 40% { transform: translateY(-6px); opacity: 1; } }
@keyframes pull-slide { from { transform: translateX(-100%); } to { transform: translateX(290%); } }
@keyframes pull-pop { from { transform: scale(.3); } }
/* The words still say what is happening when motion is off. */
@media (prefers-reduced-motion: reduce) { .pull-dots i, .pull-bar, .done .pull-mark { animation: none; } .pull-indicator.settling, .arrow { transition: none; } }
</style>
