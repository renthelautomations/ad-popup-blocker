// Ad + popunder networks. Subdomains match too.
// ponytail: hand list, swap for EasyList conversion if coverage falls short.
const AD_DOMAINS = [
  'doubleclick.net', 'googlesyndication.com', 'googleadservices.com', 'adservice.google.com',
  'amazon-adsystem.com', 'adnxs.com', 'taboola.com', 'outbrain.com', 'criteo.com', 'criteo.net',
  'pubmatic.com', 'rubiconproject.com', 'openx.net', 'adsrvr.org', 'moatads.com', 'media.net',
  'mgid.com', 'revcontent.com', 'yieldmo.com', 'zedo.com',
  // popup / popunder networks
  'popads.net', 'popcash.net', 'propellerads.com', 'adsterra.com', 'onclickads.net',
  'exoclick.com', 'juicyads.com', 'hilltopads.net', 'clickadu.com', 'adcash.com', 'galaksion.com',
  // seen on popcornmovies.st (rotating .cfd hosts — popup-guard.js is the real defense)
  'f8uwo9ikbk2coh.cfd', 'vinnyvower.cfd',
  // seen on 9anime.me.uk (fake-CAPTCHA / gift overlays; also rotating — overlay-guard.js is the real defense)
  'emeroidcaufle.com', 'virelaytuck.com', 'whorishcropped.rest', 'excuditcycle.cfd',
  'zamiaboort.com', 'funnelsteemcoerce.cfd',
];

// Feature switches shown in the popup. All on by default.
const DEFAULTS = {
  enabled: true, allowlist: [],
  trackers: true, cookies: true, notifications: true, scam: true, sponsors: true,
};
const getSettings = () => chrome.storage.local.get(DEFAULTS);

// Push settings into Chrome: network rules + page scripts, minus allowlisted sites.
async function apply() {
  const s = await getSettings();
  const { enabled, allowlist } = s;

  // EasyList (ads) and EasyPrivacy (trackers) rulesets built by build-rules.js.
  await chrome.declarativeNetRequest.updateEnabledRulesets({
    enableRulesetIds: [enabled && 'easylist', enabled && s.trackers && 'easyprivacy'].filter(Boolean),
    disableRulesetIds: [!enabled && 'easylist', !(enabled && s.trackers) && 'easyprivacy'].filter(Boolean),
  });
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: [1, 2],
    addRules: !enabled ? [] : [
      { id: 1, priority: 1, action: { type: 'block' }, condition: { requestDomains: AD_DOMAINS } },
      // Allowlisted sites: let everything through (beats every block rule above).
      ...(allowlist.length ? [{
        id: 2, priority: 1000, action: { type: 'allowAllRequests' },
        condition: { requestDomains: allowlist, resourceTypes: ['main_frame', 'sub_frame'] },
      }] : []),
    ],
  });
  chrome.declarativeNetRequest.setExtensionActionOptions({ displayActionCountAsBadgeText: enabled });

  await chrome.scripting.unregisterContentScripts().catch(() => {});
  const base = { runAt: 'document_start', allFrames: true, matchOriginAsFallback: true };
  const all = { ...base, matches: ['<all_urls>'] };
  const scripts = [];

  // Scam warning stays on even for allowlisted sites — it's safety, not ad blocking.
  if (s.scam) scripts.push({ ...all, id: 'scam', js: ['scam-guard.js'], world: 'MAIN' });

  if (enabled) {
    const site = { ...all, excludeMatches: allowlist.flatMap((h) => [`*://${h}/*`, `*://*.${h}/*`]) };
    scripts.push(
      { ...site, id: 'guard', js: ['popup-guard.js'], world: 'MAIN' },
      { ...site, id: 'relay', js: ['relay.js', 'overlay-guard.js', 'custom-hide.js'], css: ['cosmetic.css'] },
    );
    if (s.notifications) scripts.push({ ...site, id: 'notifications', js: ['notifications.js'], world: 'MAIN' });
    if (s.cookies) scripts.push({ ...site, id: 'cookies', js: ['cookies.js'], css: ['cookies.css'] });

    if (!allowlist.includes('youtube.com')) {
      const yt = { ...base, matches: ['*://*.youtube.com/*'] };
      scripts.push(
        { ...yt, id: 'youtube', js: ['youtube.js'], world: 'MAIN' },
        { ...yt, id: 'youtube-css', css: ['youtube.css'] },
      );
      if (s.sponsors) scripts.push({ ...yt, id: 'sponsors', js: ['sponsorblock.js'], allFrames: false });
    }
  }
  if (scripts.length) await chrome.scripting.registerContentScripts(scripts);
}

chrome.runtime.onInstalled.addListener(apply);
chrome.runtime.onStartup.addListener(apply);
chrome.storage.onChanged.addListener((changes, area) => {
  // Picker selectors are read by custom-hide.js directly; no need to re-register for them.
  if (area === 'local' && Object.keys(changes).some((k) => k !== 'hidden')) apply();
});

// SponsorBlock lookup. Only the first 4 hex chars of the video ID's SHA-256 are sent,
// so the server can't tell which video you're watching.
async function sponsorSegments(id) {
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(id)))]
    .map((b) => b.toString(16).padStart(2, '0')).join('');
  const cats = encodeURIComponent(JSON.stringify(['sponsor', 'selfpromo', 'interaction']));
  const res = await fetch(`https://sponsor.ajay.app/api/skipSegments/${hash.slice(0, 4)}?categories=${cats}`);
  if (!res.ok) return []; // 404 = no segments
  const match = (await res.json()).find((v) => v.videoID === id);
  return match ? match.segments.map((x) => x.segment) : [];
}

const isAd = (url) => {
  try {
    const host = new URL(url).hostname;
    return AD_DOMAINS.some((d) => host === d || host.endsWith('.' + d));
  } catch {
    return false;
  }
};

// Popup counter per tab, kept in session storage (service worker can sleep).
const key = (tabId) => `popups:${tabId}`;
async function countPopup(tabId) {
  if (tabId === undefined || tabId < 0) return;
  const k = key(tabId);
  const { [k]: n = 0 } = await chrome.storage.session.get(k);
  await chrome.storage.session.set({ [k]: n + 1 });
  chrome.declarativeNetRequest.setExtensionActionOptions({ tabUpdate: { tabId, increment: 1 } });
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg === 'popup-blocked') countPopup(sender.tab?.id);
  if (msg?.type === 'sponsors') {
    sponsorSegments(msg.id).then(reply, () => reply([]));
    return true; // async reply
  }
});

chrome.webNavigation.onCommitted.addListener(({ tabId, frameId }) => {
  if (frameId === 0) chrome.storage.session.remove(key(tabId));
});

// A tab opened by another page that lands on an ad domain = popup ad. Close it.
chrome.webNavigation.onBeforeNavigate.addListener(async ({ tabId, frameId, url }) => {
  if (frameId !== 0 || !isAd(url) || !(await getSettings()).enabled) return;
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (tab?.openerTabId === undefined) return;
  chrome.tabs.remove(tabId).catch(() => {});
  countPopup(tab.openerTabId);
});
