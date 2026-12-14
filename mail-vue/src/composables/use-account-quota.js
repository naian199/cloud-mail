import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useUserStore } from '@/store/user';
import { useSettingStore } from '@/store/setting';
import { hasPerm } from '@/perm/perm.js';

// The signed-in user's sending and address quotas, as shown on the "Me" page.
export function useAccountQuota() {
  const { t } = useI18n();
  const user = useUserStore();
  const settings = useSettingStore();
  const role = computed(() => user.user.role || {});

  const send = computed(() => {
    if (settings.settings.send === 1) return t('disabled');
    if (!hasPerm('email:send')) return t('unauthorized');
    if (role.value.sendType === 'ban') return t('sendBanned');
    if (role.value.sendType === 'internal') return t('sendInternal');
    if (!role.value.sendCount) return t('unlimited');
    const used = `${user.user.sendCount}/${role.value.sendCount}`;
    if (role.value.sendType === 'day') return `${used} ${t('daily')}`;
    if (role.value.sendType === 'count') return `${used} ${t('total')}`;
    return used;
  });

  const addresses = computed(() => {
    if (settings.settings.manyEmail || settings.settings.addEmail) return t('disabled');
    if (!hasPerm('account:add')) return t('unauthorized');
    return role.value.accountCount ? t('totalUserAccount', { msg: role.value.accountCount }) : t('unlimited');
  });

  return { send, addresses };
}
