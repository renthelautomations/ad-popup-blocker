// Runs inside the page itself, before the site's own scripts.
(() => {
  // Sign-in popups that must keep working.
  const AUTH = /(^|\.)(accounts\.google\.com|appleid\.apple\.com|facebook\.com|login\.microsoftonline\.com|login\.live\.com|github\.com|paypal\.com)$/;

  const allowed = (url) => {
    if (!url || url === 'about:blank') return false; // open('') then set location = popunder trick
    try {
      const u = new URL(url, location.href);
      return u.origin === location.origin || AUTH.test(u.hostname);
    } catch {
      return false;
    }
  };
  const newTabTarget = (t) => !!t && !['_self', '_parent', '_top'].includes(t.toLowerCase());
  const log = (how, url) => {
    console.info(`[Popup Blocker] blocked ${how}:`, url);
    window.dispatchEvent(new Event('popup-blocker:blocked'));
  };

  // Ad scripts check `open.toString()` for "[native code]" and switch tricks if patched.
  // Make our replacements look native.
  const fakes = new WeakMap();
  const realToString = Function.prototype.toString;
  const toString = function toString() {
    return fakes.has(this) ? `function ${fakes.get(this)}() { [native code] }` : realToString.call(this);
  };
  fakes.set(toString, 'toString');
  Function.prototype.toString = toString;
  const disguise = (fn, name) => (fakes.set(fn, name), fn);

  // 1. window.open('https://ad-site') — patched in this window and every iframe window,
  //    because ad scripts grab a clean `open` from a fresh hidden iframe.
  const guard = (win) => {
    try {
      if (!win || fakes.has(win.open)) return;
      const realOpen = win.open;
      win.open = disguise(function open(url, ...rest) {
        if (allowed(String(url ?? ''))) return realOpen.call(this, url, ...rest);
        log('window.open', url);
        return null;
      }, 'open');
    } catch { /* cross-origin frame: its own content script guards it */ }
  };
  guard(window);

  for (const prop of ['contentWindow', 'contentDocument']) {
    for (const proto of [HTMLIFrameElement.prototype, HTMLFrameElement.prototype, HTMLObjectElement.prototype]) {
      const desc = Object.getOwnPropertyDescriptor(proto, prop);
      if (!desc?.get) continue;
      const get = desc.get;
      Object.defineProperty(proto, prop, {
        ...desc,
        get: disguise(function () {
          const v = get.call(this);
          guard(prop === 'contentWindow' ? v : v?.defaultView);
          return v;
        }, `get ${prop}`),
      });
    }
  }

  // 2. Hidden <form target="_blank"> submitted by script.
  for (const name of ['submit', 'requestSubmit']) {
    const real = HTMLFormElement.prototype[name];
    HTMLFormElement.prototype[name] = disguise(function (...args) {
      if (newTabTarget(this.target) && !allowed(this.action)) return log('form submit', this.action);
      return real.apply(this, args);
    }, name);
  }

  // 3. Click-jacked redirects: you click the video/page and the *current* tab jumps to an ad.
  //    Armed for 2s after a click on something that isn't a link/button/form control
  //    (or after focus moves into an iframe, e.g. a video player). Real link clicks are
  //    `userInitiated` and never blocked.
  if (window === top && window.navigation) {
    let armedUntil = 0;
    const arm = () => { armedUntil = Date.now() + 2000; };
    window.addEventListener('pointerdown', (e) => {
      if (e.isTrusted && !e.target?.closest?.('a, button, input, select, textarea, label, form, [role="button"], [role="link"], [contenteditable]')) arm();
    }, true);
    window.addEventListener('blur', () => { if (document.activeElement?.tagName === 'IFRAME') arm(); });
    navigation.addEventListener('navigate', (e) => {
      if (e.userInitiated || !e.cancelable || Date.now() > armedUntil) return;
      const dest = e.destination.url;
      if (allowed(dest) || new URL(dest).protocol === 'javascript:') return;
      e.preventDefault();
      log('redirect', dest);
    });
  }

  // 4. Scripts faking a click on a hidden <a target="_blank"> link.
  //    Real clicks (isTrusted) on real links still work.
  window.addEventListener('click', (e) => {
    if (e.isTrusted) return;
    const a = e.target?.closest?.('a[target]');
    if (a && newTabTarget(a.target) && !allowed(a.href)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      log('fake click', a.href);
    }
  }, true);
})();
