import { ref, computed, watch, onBeforeUnmount } from 'vue';

// Counts what arrived while the reader is looking further up, and reports a connection that has
// stayed down long enough to matter.
export function useThreadStatus({ thread, lastId, atBottom, incomingSince, connected }) {
  const seen = ref(0), offline = ref(false);
  let timer;
  watch([thread, lastId, atBottom], ([key, last, bottom], [before]) => {
    if (key !== before || bottom || !seen.value) seen.value = last || 0;
  }, { immediate: true });
  watch(connected, (value) => {
    clearTimeout(timer);
    if (value) offline.value = false;
    else timer = setTimeout(() => { offline.value = true; }, 4000);
  }, { immediate: true });
  onBeforeUnmount(() => clearTimeout(timer));
  return { newCount: computed(() => atBottom.value ? 0 : incomingSince(seen.value)), offline };
}
