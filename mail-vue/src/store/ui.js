import { defineStore } from 'pinia'

export const useUiStore = defineStore('ui', {
    state: () => ({
        mobileChatFocused: false,
        asideShow: false,
        conversationWidth: 300,
        conversationCollapsed: false,
        conversationOrders: {},
        accountShow: false,
        backgroundLoading: true,
        changeNotice: 0,
        accountReload: 0,
        writerRef: null,
        changePreview: 0,
        previewData: {},
        key: 0,
        dark: false,
        asideCount: {
            email: 0,
            send: 0,
            sysEmail: 0
        }
    }),
    actions: {
        showNotice() {
            this.changeNotice ++
        },
        previewNotice(data) {
            this.previewData = data
            this.changePreview ++
        }
    },
    persist: {
        pick: ['accountShow','dark','conversationWidth','conversationCollapsed','conversationOrders'],
    },
})
