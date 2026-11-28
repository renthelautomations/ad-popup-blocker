// Fake-CAPTCHA ("ClickFix") protection. These pages copy a hidden command to your clipboard,
// then tell you to press Win+R / open Terminal and paste it — which installs malware.
// Runs in the page (MAIN world): blocks command-looking clipboard writes and shows a warning.
(() => {
  const DANGER = /(powershell|pwsh|mshta|cmd(\.exe)?\s+\/[ck]|rundll32|regsvr32|certutil|bitsadmin|[wc]script|iex\s*\(|invoke-(expression|webrequest)|start-process|msiexec|(curl|wget)\s[^|]*\|\s*(ba|z)?sh|osascript|base64\s+(-d|-D|--decode)|bash\s+-c)/i;
  const LURE_STEP = /(win(dows)?\s*(key)?\s*\+\s*r\b|⊞|press\s+(ctrl|cmd|command)\s*\+\s*v|(ctrl|cmd|command)\s*\+\s*space|paste\s+(it\s+)?(in|into)\s+(the\s+)?(run|terminal)|open\s+(the\s+)?terminal)/i;
  const LURE_CTX = /(verif|human|captcha|robot|cloudflare)/i;

  let shown = false;
  const warn = (why) => {
    window.dispatchEvent(new Event('popup-blocker:blocked'));
    if (shown || !document.documentElement) return;
    shown = true;
    const host = document.createElement('adblock-scam-warning'); // custom tag: overlay-guard leaves it alone
    const root = host.attachShadow({ mode: 'closed' });
    root.innerHTML = `
      <style>
        .b { position: fixed; inset: 0 0 auto 0; z-index: 2147483647; background: #b42318; color: #fff;
             font: 15px/1.5 system-ui, sans-serif; padding: 16px 20px; display: flex; gap: 16px; align-items: center;
             box-shadow: 0 4px 16px rgba(0,0,0,.3); }
        .t { flex: 1 } b { font-size: 17px; display: block; margin-bottom: 2px }
        button { background: #fff; color: #b42318; border: 0; border-radius: 6px; padding: 8px 14px; font: inherit; font-weight: 600; cursor: pointer }
      </style>
      <div class="b" role="alert">
        <div class="t"><b>⚠️ Scam warning: this is a fake "verify you are human" page</b>
          ${why} Do <u>not</u> press Win+R, open Terminal, or paste anything it asks you to. Close this tab.</div>
        <button>Dismiss</button>
      </div>`;
    root.querySelector('button').onclick = () => host.remove();
    document.documentElement.appendChild(host);
  };

  // 1. Clipboard writes that look like shell commands.
  const blockedMsg = 'It tried to copy a hidden command to your clipboard (blocked).';
  if (navigator.clipboard) {
    const realWriteText = navigator.clipboard.writeText.bind(navigator.clipboard);
    navigator.clipboard.writeText = (text) => {
      if (DANGER.test(String(text))) { warn(blockedMsg); return Promise.resolve(); }
      return realWriteText(text);
    };
    const realWrite = navigator.clipboard.write.bind(navigator.clipboard);
    navigator.clipboard.write = async (items) => {
      for (const item of items || []) {
        if (item.types?.includes('text/plain') && DANGER.test(await (await item.getType('text/plain')).text())) {
          warn(blockedMsg);
          return;
        }
      }
      return realWrite(items);
    };
  }
  const realSetData = DataTransfer.prototype.setData;
  DataTransfer.prototype.setData = function setData(type, data) {
    if (/text/i.test(type) && DANGER.test(String(data))) return warn(blockedMsg);
    return realSetData.call(this, type, data);
  };
  const realExec = Document.prototype.execCommand;
  Document.prototype.execCommand = function execCommand(cmd, ...rest) {
    if (/^(copy|cut)$/i.test(cmd)) {
      const el = document.activeElement;
      const text = el && 'value' in el ? el.value.slice(el.selectionStart ?? 0, el.selectionEnd ?? undefined) : String(getSelection());
      if (DANGER.test(text)) { warn(blockedMsg); return false; }
    }
    return realExec.call(this, cmd, ...rest);
  };

  // 2. Page text with the classic lure instructions.
  const scan = () => {
    const text = document.body?.innerText || '';
    if (LURE_STEP.test(text) && LURE_CTX.test(text)) warn('Its instructions match a known malware trick.');
  };
  document.addEventListener('DOMContentLoaded', () => { scan(); setTimeout(scan, 3000); }, { once: true });
})();
