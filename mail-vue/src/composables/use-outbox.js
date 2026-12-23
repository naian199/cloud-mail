import { reactive, computed, watch, onBeforeUnmount } from 'vue';

// Messages the sender already sees while they travel to the server. One queue per conversation keeps
// their order; a failure holds the queue until that message is retried or taken back.
export function useOutbox() {
  const queues = reactive({});
  const running = new Set();
  let stopped = false, serial = 0;
  async function run(key) {
    if (running.has(key)) return;
    running.add(key);
    try {
      while (!stopped) {
        const item = queues[key]?.[0];
        if (!item || item.failed) break;
        let result;
        try {
          result = await item.send();
        } catch {
          item.failed = true;
          break;
        }
        item.sentId = result?.emailId ?? result?.id;
        // The message is sent; a failed refresh afterwards must not offer to send it again.
        try { await item.done?.(result); } catch { /* The next sync shows it. */ }
        drop(key, item.id);
      }
    } finally {
      running.delete(key);
    }
  }
  function drop(key, id) {
    const rest = (queues[key] || []).filter((item) => item.id !== id);
    if (rest.length) queues[key] = rest;
    else delete queues[key];
  }
  const pending = computed(() => Object.keys(queues).length > 0);
  const warn = (event) => { event.preventDefault(); event.returnValue = ''; };
  watch(pending, (value) => window[value ? 'addEventListener' : 'removeEventListener']('beforeunload', warn));
  onBeforeUnmount(() => { stopped = true; window.removeEventListener('beforeunload', warn); });
  return {
    items: (key) => queues[key] || [],
    add(key, item) {
      (queues[key] ||= []).push({ ...item, id: ++serial, failed: false });
      run(key);
    },
    retry(key, id) {
      const item = queues[key]?.find((row) => row.id === id);
      if (item) item.failed = false;
      run(key);
    },
    take(key, id) {
      const item = queues[key]?.find((row) => row.id === id);
      drop(key, id);
      run(key);
      return item;
    }
  };
}
