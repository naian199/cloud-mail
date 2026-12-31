// One viewport source also serves dialogs teleported outside the app layout.
export function installVisualViewport(win = window) {
  const doc = win.document, root = doc.documentElement;
  let frame = 0, settling = [];
  function update() {
    frame = 0;
    const viewport = win.visualViewport;
    if (viewport && Math.abs(viewport.scale - 1) > 0.01) return;
    const editing = doc.activeElement?.matches('input,textarea,[contenteditable="true"]');
    let height = viewport?.height || win.innerHeight;
    // Seen on an 844pt iPhone with a third-party keyboard: Safari reported 169pt visible when about
    // twice that was, squeezing the chat to the top. No keyboard leaves less than 38% in portrait.
    if (editing && /iPhone/.test(win.navigator?.userAgent) && win.innerWidth <= win.screen.width) {
      height = Math.max(height, Math.round(win.screen.height * 0.38));
    }
    root.style.setProperty('--app-viewport-height', `${height}px`);
    root.style.setProperty('--app-viewport-top', `${viewport?.offsetTop || 0}px`);
    root.classList.toggle('mobile-keyboard-open', !!editing && win.matchMedia('(any-pointer: coarse)').matches &&
      win.innerHeight - (viewport?.height || win.innerHeight) > 120);
  }
  // iOS, above all with third-party keyboards, can report a height while the keyboard is still
  // moving and send no event for the final one, so measure again until it has settled.
  const schedule = () => {
    if (!frame) frame = win.requestAnimationFrame(update);
    settling.forEach(win.clearTimeout);
    settling = [150, 400, 800, 1500].map(delay => win.setTimeout(update, delay));
  };
  win.addEventListener('resize', schedule);
  win.visualViewport?.addEventListener('resize', schedule);
  win.visualViewport?.addEventListener('scroll', schedule);
  doc.addEventListener('focusin', schedule);
  doc.addEventListener('focusout', schedule);
  update();
  return () => {
    win.cancelAnimationFrame(frame);
    settling.forEach(win.clearTimeout);
    win.removeEventListener('resize', schedule);
    win.visualViewport?.removeEventListener('resize', schedule);
    win.visualViewport?.removeEventListener('scroll', schedule);
    doc.removeEventListener('focusin', schedule);
    doc.removeEventListener('focusout', schedule);
    for (const key of ['--app-viewport-height','--app-viewport-top']) root.style.removeProperty(key);
    root.classList.remove('mobile-keyboard-open');
  };
}
