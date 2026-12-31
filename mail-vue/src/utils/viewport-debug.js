// Temporary: typing "vvdebug" into any text box shows the sizes this device reports, so a keyboard
// layout problem can be read off a screenshot. Typing it again hides the panel.
export function installViewportDebug(win = window) {
  const doc = win.document;
  let panel, timer;
  function show() {
    const vv = win.visualViewport;
    const box = (selector) => {
      const rect = doc.querySelector(selector)?.getBoundingClientRect();
      return rect ? `${Math.round(rect.top)}-${Math.round(rect.bottom)}` : '-';
    };
    panel.textContent = [
      `inner ${win.innerWidth}x${win.innerHeight}  screen ${win.screen.height}`,
      `visual ${Math.round(vv?.height)} top ${Math.round(vv?.offsetTop)} page ${Math.round(vv?.pageTop)} scale ${vv?.scale}`,
      `scrollY ${Math.round(win.scrollY)}  css ${doc.documentElement.style.getPropertyValue('--app-viewport-height')}`,
      `layout ${box('.layout')}  composer ${box('.composer')}`,
      `app ${win.matchMedia('(display-mode: standalone)').matches ? 'home-screen' : 'browser'}  ${win.navigator.userAgent.match(/(?:Version|CriOS|OS)[ /][\d._]+/g)?.join(' ') || ''}`
    ].join('\n');
  }
  function toggle(event) {
    const field = event.target;
    if (field?.value?.trim().toLowerCase() !== 'vvdebug') return;
    field.value = '';
    field.dispatchEvent(new win.Event('input', { bubbles: true }));
    if (panel) {
      win.clearInterval(timer);
      panel.remove();
      panel = null;
      return;
    }
    panel = doc.body.appendChild(doc.createElement('pre'));
    panel.id = 'viewport-debug';
    panel.style.cssText = 'position:fixed;left:4px;right:4px;top:calc(var(--app-viewport-top,0px) + 100px);z-index:99999;margin:0;padding:6px;font:11px/1.5 monospace;white-space:pre-wrap;background:#000c;color:#fff;border-radius:6px;pointer-events:none';
    show();
    timer = win.setInterval(show, 500);
  }
  doc.addEventListener('input', toggle);
}
