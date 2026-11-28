// YouTube serves ads from its own servers, so domain blocking can't touch them.
// Instead: strip ad data from the player's JSON before the player reads it,
// and skip any ad that still gets through. Runs in the page (MAIN world) at document_start.
(() => {
  const AD_KEYS = ['adPlacements', 'playerAds', 'adSlots', 'adBreakHeartbeatParams'];

  const strip = (r) => {
    if (!r || typeof r !== 'object') return;
    for (const k of AD_KEYS) delete r[k];
    // "Ad blockers are not allowed" popup
    delete r.auxiliaryUi?.messageRenderers?.enforcementMessageViewModel;
  };
  // Player data arrives either as the player response itself or wrapped in { playerResponse }.
  const prune = (o) => {
    if (o && typeof o === 'object') {
      if (AD_KEYS.some((k) => k in o)) strip(o);
      if (o.playerResponse) strip(o.playerResponse);
    }
    return o;
  };

  // 1. First page load: inline `var ytInitialPlayerResponse = {...}`
  let initial;
  Object.defineProperty(window, 'ytInitialPlayerResponse', {
    configurable: true,
    get: () => initial,
    set: (v) => { initial = prune(v); },
  });

  // 2. Clicking to another video: /youtubei/v1/player and /next responses.
  const realParse = JSON.parse;
  JSON.parse = function parse(...args) { return prune(realParse.apply(this, args)); };
  const realJson = Response.prototype.json;
  Response.prototype.json = async function json() { return prune(await realJson.call(this)); };

  // 3. Fallback: an ad slipped through (server-stitched ads etc.) — mute, jump to end, skip.
  let mutedByUs = false;
  setInterval(() => {
    const player = document.querySelector('#movie_player');
    const video = player?.querySelector('video');
    if (!video) return;

    if (player.classList.contains('ad-showing')) {
      if (!video.muted) { video.muted = true; mutedByUs = true; }
      if (Number.isFinite(video.duration)) video.currentTime = video.duration;
      document.querySelector('.ytp-skip-ad-button, .ytp-ad-skip-button, .ytp-ad-skip-button-modern')?.click();
    } else if (mutedByUs) {
      video.muted = false;
      mutedByUs = false;
    }

    // Anti-adblock dialog that pauses the video.
    const wall = document.querySelector('ytd-enforcement-message-view-model');
    if (wall) {
      (wall.closest('tp-yt-paper-dialog') || wall).remove();
      document.querySelector('tp-yt-iron-overlay-backdrop')?.remove();
      video.play().catch(() => {});
    }
  }, 300);
})();
