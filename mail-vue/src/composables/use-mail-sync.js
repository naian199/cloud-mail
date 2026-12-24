import { ref, onMounted, onBeforeUnmount, onActivated, onDeactivated, getCurrentInstance } from 'vue';
import { openChatSocket } from '@/request/chat';

// One live socket per tab, shared by every view that wants change events.
// Before, each subscriber (alerts, each kept-alive chat view, settings) opened
// its own socket, so one incoming message triggered several full refreshes.
const connected = ref(false);
const subscribers = new Set();
let socket,
  reconnect,
  heartbeat,
  delay = 1000,
  pong = 0;

function notify() {
  for (const subscriber of subscribers) subscriber.changed();
}

function connect() {
  if (!subscribers.size || socket || !localStorage.getItem('token')) return;
  let current;
  try {
    current = socket = openChatSocket();
  } catch {
    socket = null;
    retry();
    return;
  }
  current.onopen = () => {
    if (socket !== current) return;
    connected.value = true;
    delay = 1000;
    pong = Date.now();
    notify();
    clearInterval(heartbeat);
    heartbeat = setInterval(() => {
      if (Date.now() - pong > 60000) current.close();
      else if (current.readyState === WebSocket.OPEN) current.send('ping');
    }, 25000);
  };
  current.onmessage = (event) => {
    pong = Date.now();
    if (event.data !== 'pong') notify();
  };
  current.onerror = () => current.close();
  current.onclose = () => {
    if (socket !== current) return;
    socket = null;
    connected.value = false;
    clearInterval(heartbeat);
    retry();
  };
}

function retry() {
  clearTimeout(reconnect);
  if (!subscribers.size || !localStorage.getItem('token')) return;
  reconnect = setTimeout(connect, delay);
  delay = Math.min(delay * 2, 30000);
}

function disconnect() {
  clearTimeout(reconnect);
  clearInterval(heartbeat);
  const current = socket;
  socket = null;
  connected.value = false;
  delay = 1000;
  current?.close();
}

// Calls `refresh` when the server reports a change, every 15 s as a safety net,
// and when the tab becomes visible. Views inside <keep-alive> stop refreshing
// while hidden and catch up once when shown again.
export function useMailSync(refresh, { background = false } = {}) {
  let stopped = false,
    active = true,
    stale = false,
    queued,
    reconcile,
    last = Date.now();
  const run = () => {
    queued = null;
    if (stopped) return;
    if (!active || (!background && document.hidden)) {
      stale = true;
      return;
    }
    stale = false;
    last = Date.now();
    Promise.resolve(refresh()).catch(() => {});
  };
  // Several change events often arrive together (send, delivery, read); one refresh covers them.
  const schedule = () => {
    if (!queued) queued = setTimeout(run, 120);
  };
  const subscriber = { changed: schedule };
  const visible = () => {
    if (!document.hidden) schedule();
  };
  onMounted(() => {
    subscribers.add(subscriber);
    if (socket && connected.value) schedule();
    else connect();
    // Every refresh reads the database, which has a daily allowance. The live socket reports changes,
    // so ask on a timer only as a safety net: often without the socket, rarely with it.
    reconcile = setInterval(() => {
      if (!connected.value || (!document.hidden && Date.now() - last >= 180000)) schedule();
    }, 30000);
    document.addEventListener('visibilitychange', visible);
  });
  if (getCurrentInstance()) {
    onDeactivated(() => {
      active = false;
    });
    onActivated(() => {
      if (active) return;
      active = true;
      if (stale) schedule();
    });
  }
  onBeforeUnmount(() => {
    stopped = true;
    clearTimeout(queued);
    clearInterval(reconcile);
    document.removeEventListener('visibilitychange', visible);
    subscribers.delete(subscriber);
    if (!subscribers.size) disconnect();
  });
  return { connected };
}

// Logging out or switching accounts in another tab changes the token; reconnect with the new one.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== 'token' || event.newValue === event.oldValue) return;
    disconnect();
    if (event.newValue) connect();
  });
}
