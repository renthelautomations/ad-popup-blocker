// Element picker: injected by the popup's "Hide an element" button.
// Hover to highlight, click to hide it on this site for good, Esc to cancel.
(() => {
  if (window.__adPicker) return;
  window.__adPicker = true;

  const host = location.hostname.replace(/^www\./, '');
  const ui = document.createElement('adblock-picker'); // custom tag: overlay-guard leaves it alone
  const root = ui.attachShadow({ mode: 'closed' });
  root.innerHTML = `
    <style>
      .box { position: fixed; pointer-events: none; z-index: 2147483647; background: rgba(62,99,221,.25);
             outline: 2px solid #3E63DD; border-radius: 3px; transition: all .05s; }
      .tip { position: fixed; top: 12px; left: 50%; transform: translateX(-50%); z-index: 2147483647;
             background: #1b1c1f; color: #fff; font: 13px system-ui, sans-serif; padding: 8px 14px;
             border-radius: 8px; box-shadow: 0 4px 12px rgba(0,0,0,.3); pointer-events: none; }
    </style>
    <div class="box"></div>
    <div class="tip">Click an element to hide it on ${host} · Esc to cancel</div>`;
  const box = root.querySelector('.box');
  document.documentElement.appendChild(ui);

  let target = null;
  const onMove = (e) => {
    const el = document.elementFromPoint(e.clientX, e.clientY);
    if (!el || el === ui || el === document.documentElement || el === document.body) return;
    target = el;
    const r = el.getBoundingClientRect();
    Object.assign(box.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
  };

  const unique = (sel) => { try { return document.querySelectorAll(sel).length === 1; } catch { return false; } };
  const selectorFor = (el) => {
    if (el.id && !/\d{3,}/.test(el.id) && unique(`#${CSS.escape(el.id)}`)) return `#${CSS.escape(el.id)}`;
    const parts = [];
    for (let n = el; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
      let part = n.tagName.toLowerCase();
      const classes = [...n.classList].filter((c) => /^[a-z][\w-]*$/i.test(c) && !/\d{3,}/.test(c)).slice(0, 2);
      if (classes.length) part += '.' + classes.map((c) => CSS.escape(c)).join('.');
      const same = n.parentElement ? [...n.parentElement.children].filter((s) => s.tagName === n.tagName) : [];
      if (same.length > 1) part += `:nth-of-type(${same.indexOf(n) + 1})`;
      parts.unshift(part);
      const sel = parts.join(' > ');
      if (unique(sel)) return sel;
    }
    return parts.join(' > ');
  };

  // Keep the page from reacting to the pick (links, ad click handlers).
  const swallow = (e) => { e.preventDefault(); e.stopImmediatePropagation(); };
  const PRESS = ['pointerdown', 'mousedown', 'pointerup', 'mouseup'];
  const stop = () => {
    PRESS.forEach((t) => removeEventListener(t, swallow, true));
    removeEventListener('mousemove', onMove, true);
    removeEventListener('click', onClick, true);
    removeEventListener('keydown', onKey, true);
    ui.remove();
    window.__adPicker = false;
  };
  const onClick = async (e) => {
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!target) return;
    const sel = selectorFor(target);
    target.style.setProperty('display', 'none', 'important');
    stop();
    const { hidden = {} } = await chrome.storage.local.get('hidden');
    hidden[host] = [...new Set([...(hidden[host] || []), sel])];
    await chrome.storage.local.set({ hidden });
  };
  const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); stop(); } };

  PRESS.forEach((t) => addEventListener(t, swallow, true));
  addEventListener('mousemove', onMove, true);
  addEventListener('click', onClick, true);
  addEventListener('keydown', onKey, true);
})();
