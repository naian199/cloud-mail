import { reactive, computed, watch, onBeforeUnmount } from 'vue';

// Messages the sender already sees while they travel to the server. One queue per conversation keeps
// their order; a failure holds the queue until that message is retried or taken back.
export function useOutbox() {
  const queues = reactive({});
  const running = new Set();
  const finishing = {};
  let stopped = false, serial = 0;
  const DELAYS = [5000, 20000];
  const timers = [];
  function again(key, id) {
    const item = queues[key]?.find((row) => row.id === id);
    if (!item?.failed || stopped) return;
    item.failed = false;
    run(key);
  }
  // Back online: everything that is waiting on the network goes again.
  function reconnect() {
    for (const key of Object.keys(queues)) {
      const item = queues[key].find((row) => !row.delivered);
      if (item?.failed && item.auto) again(key, item.id);
    }
  }
  window.addEventListener('online', reconnect);
  async function run(key) {
    if (running.has(key)) return;
    running.add(key);
    try {
      while (!stopped) {
        const item = queues[key]?.find((row) => !row.delivered);
        if (!item || item.failed) break;
        let result;
        try {
          result = await item.send();
        } catch (error) {
          item.failed = true;
          // A lost connection (not a refusal by the server) is tried again by itself. The request
          // keeps its ID, so the server never creates a second copy.
          if (typeof error?.code === 'string' && item.auto < DELAYS.length) {
            const id = item.id;
            timers.push(setTimeout(() => again(key, id), DELAYS[item.auto++]));
          }
          break;
        }
        item.sentId = result?.emailId ?? result?.id;
        item.delivered = true;
        // The message is sent; a failed refresh afterwards must not offer to send it again.
        // The next message does not wait for the screen to catch up with this one.
        finishing[key] = (finishing[key] || Promise.resolve())
          .then(() => item.done?.(result))
          .catch(() => { /* The next sync shows it. */ })
          .then(() => drop(key, item.id));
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
  onBeforeUnmount(() => { stopped = true; timers.forEach(clearTimeout); window.removeEventListener('online', reconnect); window.removeEventListener('beforeunload', warn); });
  return {
    items: (key) => queues[key] || [],
    add(key, item) {
      (queues[key] ||= []).push({ ...item, id: ++serial, failed: false, auto: 0 });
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
