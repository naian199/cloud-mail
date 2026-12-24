<template>
  <article v-for="(item, index) in items" :key="item.id" class="outbox-message" :class="{ failed: item.failed }">
    <p v-if="item.text" class="outbox-text" dir="auto">{{ item.text }}</p>
    <p v-for="(name, i) in item.names" :key="i" class="outbox-file">📎 {{ name }}</p>
    <div class="outbox-status" role="status">
      <template v-if="item.failed">
        <span>{{ t('outboxFailed') }}</span>
        <button type="button" @click="$emit('retry', item.id)">{{ t('outboxRetry') }}</button>
        <button type="button" @click="$emit('edit', item.id)">{{ t('outboxEdit') }}</button>
      </template>
      <span v-else-if="item.delivered">✓</span>
      <span v-else>{{ t(items.slice(0, index).some((row) => row.failed) ? 'outboxQueued' : 'outboxSending') }}</span>
    </div>
  </article>
</template>

<script setup>
import { useI18n } from 'vue-i18n';
defineProps({ items: { type: Array, required: true } });
defineEmits(['retry', 'edit']);
const { t } = useI18n();
</script>

<style scoped>
.outbox-message { margin: 8px 0 8px auto; width: fit-content; max-width: min(78%, 560px); padding: 9px 13px;
  border-radius: 14px; background: var(--el-color-primary-light-8); color: var(--el-text-color-primary); flex-shrink: 0; }
.outbox-message.failed { background: var(--el-color-danger-light-9); }
.outbox-text, .outbox-file { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.outbox-status { display: flex; justify-content: flex-end; gap: 10px; font-size: 12px; color: var(--el-text-color-secondary); }
.failed .outbox-status span { color: var(--el-color-danger); }
.outbox-status button { border: 0; background: none; padding: 4px 2px; color: var(--el-color-primary); cursor: pointer; font-size: 13px; }
</style>
