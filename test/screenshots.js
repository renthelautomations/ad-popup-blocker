// Captures store/website screenshots of the extension with a throwaway headless Chrome.
// Usage: node test/screenshots.js   → dist/screenshots/screenshot-{1..4}.png  (needs Google Chrome + python3)
const { spawn } = require('child_process');
const path = require('path'), os = require('os'), fs = require('fs');
const SRC = path.join(__dirname, '..');
const OUT = path.join(SRC, 'dist', 'screenshots');
// Load a temporary copy with `declarativeNetRequestFeedback`, so the popup (opened as a page, without
// the activeTab grant a real toolbar click gives) can read the real blocked-request count.
const EXT = fs.mkdtempSync(path.join(os.tmpdir(), 'adblock-shots-ext-'));
for (const f of fs.readdirSync(SRC)) if (!['test', 'dist', '_metadata', '.git'].includes(f)) fs.cpSync(path.join(SRC, f), path.join(EXT, f), { recursive: true });
const manifest = JSON.parse(fs.readFileSync(path.join(EXT, 'manifest.json'), 'utf8'));
manifest.permissions.push('declarativeNetRequestFeedback');
fs.writeFileSync(path.join(EXT, 'manifest.json'), JSON.stringify(manifest));
const PROFILE = fs.mkdtempSync(path.join(os.tmpdir(), 'adblock-shots-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync(OUT, { recursive: true });

const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
  '--headless=new', '--remote-debugging-pipe', '--enable-unsafe-extension-debugging', `--user-data-dir=${PROFILE}`,
  '--host-resolver-rules=MAP *.test 127.0.0.1', '--hide-scrollbars', '--no-first-run', 'about:blank'],
  { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
const http = spawn('python3', ['-m', 'http.server', '8765', '-d', path.join(__dirname, 'site')], { stdio: 'ignore' });
const out = chrome.stdio[3], inp = chrome.stdio[4];
let id = 0, buf = ''; const pend = {};
inp.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\0')) >= 0) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); if (pend[m.id]) { pend[m.id](m); delete pend[m.id]; } } });
const send = (method, params = {}, sessionId) => new Promise((r) => { pend[++id] = r; out.write(JSON.stringify({ id, method, params, sessionId }) + '\0'); });
const evalIn = async (sid, expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sid)).result?.result?.value;
const attach = async (targetId) => (await send('Target.attachToTarget', { targetId, flatten: true })).result.sessionId;
const open = async (url) => { const { targetId } = (await send('Target.createTarget', { url: 'about:blank' })).result; const s = await attach(targetId); return { s, targetId, go: (u) => send('Page.navigate', { url: u }, s) }; };
const size = (s, width, height, scale = 2) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false }, s);
const shot = async (s, file, clip) => {
  const { data } = (await send('Page.captureScreenshot', { format: 'png', ...(clip && { clip: { ...clip, scale: 1 }, captureBeyondViewport: true }) }, s)).result;
  fs.writeFileSync(path.join(OUT, file), Buffer.from(data, 'base64'));
  console.log('saved', file);
};

(async () => {
  try {
    const { result: { id: extId } } = await send('Extensions.loadUnpacked', { path: EXT });
    await sleep(2500);

    // 1+2. Popup (light, dark) while a demo "movie site" tab is open.
    const site = await open('about:blank');
    await site.go('http://moviesite.test:8765/demo.html'); await sleep(2500);
    const sw = (await send('Target.getTargets')).result.targetInfos.find((t) => t.type === 'service_worker' && t.url.includes(extId));
    const bg = await attach(sw.targetId);
    const tabId = await evalIn(bg, 'chrome.tabs.query({url:"http://moviesite.test/*"}).then(t=>t[0].id)');
    // Pretend 7 pop-ups were blocked, the same way background.js counts them (session + badge).
    await evalIn(bg, `chrome.storage.session.set({"popups:${tabId}": 7}).then(() => chrome.declarativeNetRequest.setExtensionActionOptions({ tabUpdate: { tabId: ${tabId}, increment: 7 } }))`);
    const pop = await open('about:blank');
    await size(pop.s, 320, 640);
    for (const [scheme, file] of [['light', 'screenshot-1.png'], ['dark', 'screenshot-2.png']]) {
      await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] }, pop.s);
      await pop.go(`chrome-extension://${extId}/popup.html?tab=${tabId}`); await sleep(1200);
      const h = await evalIn(pop.s, 'document.body.scrollHeight');
      await shot(pop.s, file, { x: 0, y: 0, width: 320, height: h });
    }

    // 3. Scam warning on a fake CAPTCHA page.
    const scam = await open('about:blank');
    await size(scam.s, 1280, 800, 1);
    await scam.go('http://verify-human.test:8765/fake-captcha.html'); await sleep(4500);
    await shot(scam.s, 'screenshot-3.png');

    // 4. Element picker hovering the banner ad.
    await size(site.s, 1280, 800, 1);
    await evalIn(bg, `chrome.scripting.executeScript({target:{tabId:${tabId}},files:["picker.js"]})`);
    const r = await evalIn(site.s, 'JSON.stringify(document.querySelector(".banner-ad").getBoundingClientRect())');
    const { x, y, width, height } = JSON.parse(r);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x + width / 2, y: y + height / 2 }, site.s); await sleep(400);
    await shot(site.s, 'screenshot-4.png');
  } catch (e) { console.error('SCREENSHOT ERROR', e); }
  chrome.kill(); http.kill();
  fs.rmSync(EXT, { recursive: true, force: true });
  try { fs.rmSync(PROFILE, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch {} // Chrome may still be closing
  process.exit(0);
})();
