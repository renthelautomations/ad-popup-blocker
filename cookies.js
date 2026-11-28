// Cookie banners: click "Reject all" when the site offers it, then unlock scrolling.
// cookies.css hides the common banners right away so they never flash on screen.
(() => {
  // Reject buttons of the big consent platforms.
  const KNOWN = [
    '#onetrust-reject-all-handler',                       // OneTrust
    '#CybotCookiebotDialogBodyButtonDecline',             // Cookiebot
    '#didomi-notice-disagree-button',                     // Didomi
    '.qc-cmp2-summary-buttons button[mode="secondary"]',  // Quantcast
    '.fc-cta-do-not-consent',                             // Google Funding Choices
    '[data-testid="uc-deny-all-button"]',                 // Usercentrics
    '.cky-btn-reject',                                    // CookieYes
    '#cookie_action_close_header_reject',                 // CookieLawInfo
    '.osano-cm-denyAll',                                  // Osano
    '.cmplz-deny',                                        // Complianz
    '#truste-consent-required',                           // TrustArc
    '.sp_choice_type_REJECT_ALL',                         // Sourcepoint
    'button[data-cookiefirst-action="reject"]',           // CookieFirst
  ].join(',');
  const REJECT_TEXT = /^\s*(reject|decline|refuse|deny)( all)?( cookies)?\s*$|^\s*(only|use) (strictly )?necessary( cookies)?( only)?\s*$|^\s*necessary only\s*$/i;
  const BANNER_TEXT = /cookie|consent|privacy/i;

  const findReject = () => {
    const known = document.querySelector(KNOWN);
    if (known) return known;
    // Generic: a short "Reject all"-style button inside something that talks about cookies.
    for (const b of document.querySelectorAll('button, [role="button"], a[href="#"], input[type="button"]')) {
      const label = b.innerText || b.value || '';
      if (label.length < 40 && REJECT_TEXT.test(label)) {
        const box = b.closest('div, section, aside, dialog, form');
        if (box && BANNER_TEXT.test((box.innerText || '').slice(0, 3000))) return b;
      }
    }
    return null;
  };

  let done = false;
  const tryReject = () => {
    if (done) return;
    const btn = findReject();
    if (!btn) return;
    done = true;
    btn.click();
    for (const el of [document.documentElement, document.body]) {
      if (el && getComputedStyle(el).overflow === 'hidden') el.style.setProperty('overflow', 'auto', 'important');
    }
    console.info('[Popup Blocker] rejected cookies via', btn);
  };

  // Banners load late; keep looking for 15s.
  let pending = 0;
  const obs = new MutationObserver(() => { clearTimeout(pending); pending = setTimeout(tryReject, 300); });
  const start = () => {
    tryReject();
    obs.observe(document.documentElement, { childList: true, subtree: true });
    setTimeout(() => obs.disconnect(), 15000);
  };
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', start, { once: true }) : start();
})();
