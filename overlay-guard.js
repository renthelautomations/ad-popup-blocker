// Removes ad overlays: fixed boxes at the max z-index that ad scripts inject over the page,
// usually as a direct child of <html> or holding a blank <iframe> that draws the ad.
(() => {
  const MAX_Z = 2147483000; // near 2^31-1; real site UI almost never goes this high

  const isAdOverlay = (el) => {
    if (!(el instanceof HTMLElement) || el.tagName.includes('-') || el.shadowRoot) return false; // other extensions' UI
    if (el.tagName === 'HEAD' || el.tagName === 'BODY') return false;
    const s = getComputedStyle(el);
    if (s.position !== 'fixed' || !(Number(s.zIndex) >= MAX_Z)) return false;
    return el.parentElement === document.documentElement ||
      !!el.querySelector('iframe:not([src]), iframe[src=""], iframe[src="about:blank"]');
  };

  // "Please disable your ad blocker" walls: a fixed/absolute box covering most of the screen
  // that talks about ad blockers. Removing it usually leaves scrolling locked, so unlock it.
  const WALL_TEXT = /(ad ?-?block|adblocker|disable your ad|whitelist (us|this site)|allowlist (us|this site)|turn off your ad)/i;
  const isAdblockWall = (el) => {
    if (!(el instanceof HTMLElement) || el.tagName.includes('-')) return false;
    const s = getComputedStyle(el);
    if (s.position !== 'fixed' && s.position !== 'absolute') return false;
    if (!(Number(s.zIndex) >= 100)) return false; // must sit on top of the page
    const r = el.getBoundingClientRect();
    if (r.width < innerWidth * 0.5 || r.height < innerHeight * 0.3) return false;
    const text = el.innerText || '';
    return text.length < 1500 && WALL_TEXT.test(text); // short dialog, not an article about ad blockers
  };
  const unlockScroll = () => {
    for (const el of [document.documentElement, document.body]) {
      if (el && getComputedStyle(el).overflow === 'hidden') el.style.setProperty('overflow', 'auto', 'important');
    }
  };

  const removed = (el) => {
    el.remove();
    console.info('[Popup Blocker] removed overlay', el);
    chrome.runtime.sendMessage('popup-blocked').catch(() => {});
  };

  const sweep = () => {
    for (const root of [document.documentElement, document.body].filter(Boolean)) {
      for (const el of [...root.children]) {
        if (isAdOverlay(el)) removed(el);
      }
    }
    // Walls sit on <body> or one level down. ponytail: deeper walls missed; use the element picker for those.
    const body = document.body;
    if (!body) return;
    for (const el of [...body.children, ...[...body.children].flatMap((c) => [...c.children])]) {
      if (el.isConnected && isAdblockWall(el)) { removed(el); unlockScroll(); }
    }
  };

  // Ads append first, style a moment later: check on insert, then once styles settle.
  new MutationObserver(() => { sweep(); setTimeout(sweep, 50); })
    .observe(document.documentElement, { childList: true });
  const watchBody = () => document.body &&
    new MutationObserver(() => { sweep(); setTimeout(sweep, 50); }).observe(document.body, { childList: true });
  document.body ? watchBody() : document.addEventListener('DOMContentLoaded', watchBody, { once: true });
  // ponytail: periodic sweep catches overlays restyled after insert; drop if it ever costs perf.
  setInterval(sweep, 2000);
})();
