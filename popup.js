const $ = (id) => document.getElementById(id);
const DEFAULTS = {
  enabled: true, allowlist: [], hidden: {},
  trackers: true, cookies: true, notifications: true, scam: true, sponsors: true,
};

(async () => {
  // `?tab=<id>` lets test/screenshots.js open the popup as a page for a given tab.
  const forced = Number(new URLSearchParams(location.search).get('tab'));
  const [tab] = forced ? [await chrome.tabs.get(forced)] : await chrome.tabs.query({ active: true, currentWindow: true });
  let host = '';
  try {
    const u = new URL(tab.url);
    if (u.protocol.startsWith('http')) host = u.hostname.replace(/^www\./, '');
  } catch {}

  const s = await chrome.storage.local.get(DEFAULTS);

  // Badge = ads + popups for this tab; popups tracked separately.
  const k = `popups:${tab.id}`;
  const { [k]: popups = 0 } = await chrome.storage.session.get(k);
  let ads;
  try {
    // Allowed via activeTab while the popup is open. Chrome limits it to 20 calls per 10 minutes,
    // and the badge text can't be read back (it's a placeholder), so show "—" if it fails.
    const { rulesMatchedInfo } = await chrome.declarativeNetRequest.getMatchedRules({ tabId: tab.id });
    ads = rulesMatchedInfo.length;
  } catch {
    ads = '—';
  }
  $('popups').textContent = popups;
  $('ads').textContent = ads;

  const render = () => {
    const siteOn = !s.allowlist.includes(host);
    $('enabled').checked = s.enabled;
    $('site').checked = siteOn;
    $('site').disabled = !s.enabled;
    document.body.classList.toggle('off', !s.enabled || !siteOn);
    $('state').textContent = !s.enabled ? 'Blocking paused' : siteOn ? 'Protected' : 'Allowed on this site';
    $('host').textContent = host;
    $('siteName').textContent = host;
    $('siteCard').classList.toggle('hidden', !host);
    $('pickRow').classList.toggle('hidden', !host);
    const n = (s.hidden[host] || []).length;
    $('hiddenCount').textContent = n;
    $('reset').disabled = !n;
    $('pick').disabled = !s.enabled || !siteOn;
    for (const input of document.querySelectorAll('[data-key]')) {
      input.checked = s[input.dataset.key];
      input.disabled = !s.enabled && input.dataset.key !== 'scam';
    }
  };
  render();

  const save = async (patch) => {
    Object.assign(s, patch);
    await chrome.storage.local.set(patch);
    render();
    if (host) {
      $('note').classList.remove('hidden');
      chrome.tabs.reload(tab.id);
    }
  };

  $('enabled').onchange = (e) => save({ enabled: e.target.checked });
  $('site').onchange = (e) => save({
    allowlist: e.target.checked ? s.allowlist.filter((h) => h !== host) : [...s.allowlist, host],
  });
  for (const input of document.querySelectorAll('[data-key]')) {
    input.onchange = () => save({ [input.dataset.key]: input.checked });
  }

  $('pick').onclick = async () => {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['picker.js'] });
    window.close(); // get out of the way so you can click the page
  };
  $('reset').onclick = async () => {
    const hidden = { ...s.hidden };
    delete hidden[host];
    s.hidden = hidden;
    await chrome.storage.local.set({ hidden }); // custom-hide.js updates the page live
    render();
  };
})();
