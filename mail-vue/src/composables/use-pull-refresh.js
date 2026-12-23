import { ref, onMounted, onBeforeUnmount, onActivated, onDeactivated } from 'vue';

const LIMIT = 76, TRIGGER = 48, MINIMUM = 900, DONE = 900, AWAY = 30000;

// Pull a list down from its top to reload it. The stages stay visible long enough to be read, and
// the same stages play for a reload button and on coming back to the app after a while.
// `refresh` may resolve to false when the reload did not succeed.
export function usePullRefresh(container, refresh) {
  const pull = ref(0), stage = ref('');
  let start = null, element, timer, hiddenAt = 0, active = true;
  const busy = () => stage.value === 'refreshing';
  const atTop = (node) => {
    for (; node && node !== element.parentElement; node = node.parentElement) if (node.scrollTop > 0) return false;
    return true;
  };
  async function run() {
    if (busy()) return;
    clearTimeout(timer);
    stage.value = 'refreshing';
    pull.value = TRIGGER;
    let ok = false;
    try {
      const [result] = await Promise.all([refresh(), new Promise((resolve) => setTimeout(resolve, MINIMUM))]);
      ok = result !== false;
    } catch { /* The list shows its own error. */ }
    stage.value = ok ? 'done' : 'failed';
    timer = setTimeout(() => { stage.value = ''; pull.value = 0; }, DONE);
  }
  function down(event) {
    const touch = event.touches[0];
    start = !busy() && event.touches.length === 1 && atTop(event.target) ? { x: touch.clientX, y: touch.clientY } : null;
  }
  function move(event) {
    if (!start) return;
    const dy = event.touches[0].clientY - start.y, dx = Math.abs(event.touches[0].clientX - start.x);
    if (dy <= 0 || (!pull.value && dx > dy)) { cancel(); return; }
    if (event.cancelable) event.preventDefault();
    clearTimeout(timer);
    pull.value = Math.min(LIMIT, dy / 2);
    stage.value = pull.value < TRIGGER ? 'pulling' : 'ready';
  }
  function up() {
    if (!start) return;
    if (stage.value === 'ready') { start = null; run(); }
    else cancel();
  }
  function cancel() {
    start = null;
    if (stage.value === 'pulling' || stage.value === 'ready') { stage.value = ''; pull.value = 0; }
  }
  function visibility() {
    if (document.hidden) hiddenAt = Date.now();
    else if (active && hiddenAt && Date.now() - hiddenAt > AWAY && element?.offsetParent) run();
  }
  onMounted(() => {
    element = container.value;
    element?.addEventListener('touchstart', down, { passive: true });
    element?.addEventListener('touchmove', move, { passive: false });
    element?.addEventListener('touchend', up);
    element?.addEventListener('touchcancel', cancel);
    document.addEventListener('visibilitychange', visibility);
  });
  onActivated(() => { active = true; });
  onDeactivated(() => { active = false; });
  onBeforeUnmount(() => {
    clearTimeout(timer);
    element?.removeEventListener('touchstart', down);
    element?.removeEventListener('touchmove', move);
    element?.removeEventListener('touchend', up);
    element?.removeEventListener('touchcancel', cancel);
    document.removeEventListener('visibilitychange', visibility);
  });
  return { pull, stage, run };
}
