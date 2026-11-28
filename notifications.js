// Answers every "Allow notifications?" request with "denied" without showing the prompt.
// Runs in the page (MAIN world). Sites you already allowed keep working: their permission is untouched.
(() => {
  if (!window.Notification || Notification.permission === 'granted') return;
  const denied = () => Promise.resolve('denied');
  Notification.requestPermission = function requestPermission(cb) {
    if (typeof cb === 'function') setTimeout(() => cb('denied'));
    window.dispatchEvent(new Event('popup-blocker:blocked'));
    return denied();
  };
  if (window.PushManager) {
    PushManager.prototype.subscribe = function subscribe() {
      return Promise.reject(new DOMException('Blocked by Ad & Popup Blocker', 'NotAllowedError'));
    };
  }
})();
