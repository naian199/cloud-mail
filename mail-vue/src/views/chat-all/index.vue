<template>
  <section class="workspace-welcome">
    <div>
      <span class="welcome-icon"><Icon icon="cloud-mail:chat" width="32" /></span>
      <h2>{{ t('mailChatChoose') }}</h2>
      <p>{{ t('omniHint') }}</p>
    </div>
  </section>
</template>
<script setup>
import { Icon } from '@iconify/vue';
import { useI18n } from 'vue-i18n';
defineOptions({name:'chat-all'});
const {t}=useI18n();
</script>
<style scoped>
.workspace-welcome{display:grid;place-items:center;text-align:center;padding:22px;background:var(--el-bg-color);border:1px solid var(--el-border-color);border-radius:20px;}
.workspace-welcome>div{max-width:30rem;}
.welcome-icon{width:64px;height:64px;display:grid;place-items:center;margin:0 auto 14px;border-radius:17px;background:var(--el-color-primary-light-9);color:var(--el-color-primary);}
h2{font-size:20px;margin-bottom:8px;} p{color:var(--el-text-color-secondary);}
</style>
