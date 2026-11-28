// Applies elements you hid with the picker on this site.
(() => {
  const host = location.hostname.replace(/^www\./, '');
  const style = document.createElement('style');
  const render = (hidden = {}) => {
    const sels = hidden[host] || [];
    style.textContent = sels.length ? `${sels.join(',\n')} { display: none !important; }` : '';
    if (sels.length && !style.isConnected) (document.head || document.documentElement).appendChild(style);
  };
  chrome.storage.local.get('hidden').then(({ hidden }) => render(hidden));
  chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && c.hidden) render(c.hidden.newValue); });
})();
