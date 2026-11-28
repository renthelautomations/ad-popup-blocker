// popup-guard.js runs in the page and can't reach the extension; this forwards its "blocked" signal.
window.addEventListener('popup-blocker:blocked', () => {
  chrome.runtime.sendMessage('popup-blocked').catch(() => {});
});
