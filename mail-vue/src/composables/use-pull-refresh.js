import { ref, onMounted, onBeforeUnmount } from 'vue';

const LIMIT = 76, TRIGGER = 48, MINIMUM = 500;

// Pull a list down from its top to reload it. Nothing inside may be scrolled, and a sideways or
// upward drag is left to the list.
export function usePullRefresh(container, refresh) {
  const pull = ref(0), refreshing = ref(false);
  let start = null, element;
  const atTop = (node) => {
    for (; node && node !== element.parentElement; node = node.parentElement) if (node.scrollTop > 0) return false;
    return true;
  };
  function down(event) {
    const touch = event.touches[0];
    start = !refreshing.value && event.touches.length === 1 && atTop(event.target) ? { x: touch.clientX, y: touch.clientY } : null;
  }
  function move(event) {
    if (!start) return;
    const dy = event.touches[0].clientY - start.y, dx = Math.abs(event.touches[0].clientX - start.x);
    if (dy <= 0 || (!pull.value && dx > dy)) { start = null; pull.value = 0; return; }
    if (event.cancelable) event.preventDefault();
    pull.value = Math.min(LIMIT, dy / 2);
  }
  async function up() {
    if (!start) return;
    start = null;
    if (pull.value < TRIGGER) { pull.value = 0; return; }
    refreshing.value = true;
    pull.value = TRIGGER;
    try {
      // Long enough to be seen even when the answer is instant.
      await Promise.all([refresh(), new Promise((resolve) => setTimeout(resolve, MINIMUM))]);
    } catch { /* The list shows its own error. */ } finally {
      refreshing.value = false;
      pull.value = 0;
    }
  }
  const cancel = () => { start = null; if (!refreshing.value) pull.value = 0; };
  onMounted(() => {
    element = container.value;
    element?.addEventListener('touchstart', down, { passive: true });
    element?.addEventListener('touchmove', move, { passive: false });
    element?.addEventListener('touchend', up);
    element?.addEventListener('touchcancel', cancel);
  });
  onBeforeUnmount(() => {
    element?.removeEventListener('touchstart', down);
    element?.removeEventListener('touchmove', move);
    element?.removeEventListener('touchend', up);
    element?.removeEventListener('touchcancel', cancel);
  });
  return { pull, refreshing };
}
