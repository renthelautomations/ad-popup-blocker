// Pruning self-check: node test/youtube-prune.js youtube.js
const fs = require('fs'), vm = require('vm');
const ctx = { JSON: { parse: JSON.parse }, Response: function () {}, setInterval() {}, document: {}, Number, Object, console };
ctx.Response.prototype.json = async () => ({ adPlacements: [1], videoDetails: {} });
ctx.window = ctx; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(process.argv[2], 'utf8'), ctx);
const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exitCode = 1; } };
const a = ctx.JSON.parse('{"adPlacements":[1],"playerAds":[1],"adSlots":[1],"streamingData":{}}');
ok(!a.adPlacements && !a.playerAds && !a.adSlots && a.streamingData, 'player response pruned');
const b = ctx.JSON.parse('{"playerResponse":{"adPlacements":[1],"auxiliaryUi":{"messageRenderers":{"enforcementMessageViewModel":{}}}}}');
ok(!b.playerResponse.adPlacements && !b.playerResponse.auxiliaryUi.messageRenderers.enforcementMessageViewModel, 'wrapped pruned');
ctx.ytInitialPlayerResponse = { adPlacements: [1], videoDetails: {} };
ok(!ctx.ytInitialPlayerResponse.adPlacements && ctx.ytInitialPlayerResponse.videoDetails, 'initial pruned');
new ctx.Response().json().then((r) => { ok(!r.adPlacements, 'fetch json pruned'); console.log(process.exitCode ? 'yt-test FAILED' : 'yt-test OK'); });
