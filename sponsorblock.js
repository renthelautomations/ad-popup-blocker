// Skips sponsor reads, self-promo and "like & subscribe" segments in YouTube videos,
// using the community SponsorBlock database (looked up by the background script).
(() => {
  let videoId = null;
  let segments = [];

  const currentId = () =>
    new URL(location.href).searchParams.get('v') || location.pathname.match(/\/shorts\/([\w-]{11})/)?.[1] || null;

  // YouTube is a single-page app: watch for the video changing.
  setInterval(async () => {
    const id = currentId();
    if (id === videoId) return;
    videoId = id;
    segments = [];
    if (id) segments = (await chrome.runtime.sendMessage({ type: 'sponsors', id }).catch(() => null)) || [];
  }, 1000);

  let toastTimer;
  const toast = () => {
    let t = document.getElementById('adblock-sponsor-toast');
    if (!t) {
      t = Object.assign(document.createElement('div'), { id: 'adblock-sponsor-toast', textContent: 'Skipped sponsor segment' });
      t.style.cssText = 'position:fixed;bottom:80px;left:50%;transform:translateX(-50%);z-index:9999;background:#3E63DD;color:#fff;padding:8px 14px;border-radius:8px;font:13px system-ui,sans-serif;';
      document.body.appendChild(t);
    }
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 2000);
  };

  // `timeupdate` doesn't bubble, but capture-phase listeners on document still see it.
  document.addEventListener('timeupdate', (e) => {
    const v = e.target;
    if (!(v instanceof HTMLVideoElement) || !segments.length) return;
    if (document.querySelector('#movie_player.ad-showing')) return; // ad times aren't video times
    for (const [start, end] of segments) {
      if (v.currentTime >= start && v.currentTime < end - 0.3) {
        v.currentTime = end;
        toast();
        return;
      }
    }
  }, true);
})();
