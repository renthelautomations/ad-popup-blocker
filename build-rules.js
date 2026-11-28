// Converts EasyList / EasyPrivacy network filters into Chrome declarativeNetRequest rulesets.
// Usage: node build-rules.js          (downloads the lists)
//        node build-rules.js <dir>    (uses <dir>/easylist.txt and <dir>/easyprivacy.txt)
// Re-run every few weeks to pick up new ad domains, then reload the extension.
// ponytail: network filters only; EasyList cosmetic (##) filters skipped — too heavy to inject on every page.
const fs = require('fs');
const path = require('path');

const LISTS = {
  easylist: 'https://easylist.to/easylist/easylist.txt',
  easyprivacy: 'https://easylist.to/easylist/easyprivacy.txt',
};

const TYPES = {
  script: 'script', image: 'image', stylesheet: 'stylesheet', xmlhttprequest: 'xmlhttprequest',
  subdocument: 'sub_frame', media: 'media', font: 'font', object: 'object', ping: 'ping',
  websocket: 'websocket', other: 'other',
};
const IGNORED_OPTS = new Set(['important', 'all']); // harmless to drop
const ASCII = /^[\x20-\x7e]+$/;

function parse(line) {
  line = line.trim();
  if (!line || line.startsWith('!') || line.startsWith('[') || /#[@?$%]?#/.test(line)) return null;
  const allow = line.startsWith('@@');
  if (allow) line = line.slice(2);
  const [filter, opts = ''] = line.split(/\$(?=[^$]*$)/);
  if (!filter || (filter.startsWith('/') && filter.endsWith('/')) || !ASCII.test(filter)) return null; // regex

  const cond = {};
  const types = [], notTypes = [];
  for (const raw of opts ? opts.split(',') : []) {
    const neg = raw.startsWith('~');
    const opt = neg ? raw.slice(1) : raw;
    const [key, val] = opt.split('=');
    if (TYPES[key]) (neg ? notTypes : types).push(TYPES[key]);
    else if (key === 'third-party' || key === '3p') cond.domainType = neg ? 'firstParty' : 'thirdParty';
    else if (key === 'first-party' || key === '1p') cond.domainType = neg ? 'thirdParty' : 'firstParty';
    else if (key === 'match-case') cond.isUrlFilterCaseSensitive = true;
    else if (key === 'domain' && val) {
      const ds = val.split('|');
      const inc = ds.filter((d) => !d.startsWith('~') && !d.includes('*'));
      const exc = ds.filter((d) => d.startsWith('~')).map((d) => d.slice(1)).filter((d) => !d.includes('*'));
      if (!inc.length && !exc.length) return null;
      if ([...inc, ...exc].some((d) => !/^[a-z0-9.-]+$/i.test(d))) return null; // IPv6 etc. not allowed
      if (inc.length) cond.initiatorDomains = inc;
      if (exc.length) cond.excludedInitiatorDomains = exc;
    } else if (!IGNORED_OPTS.has(key)) return null; // popup, csp, redirect, removeparam, document, ...
  }
  if (types.length) cond.resourceTypes = types;
  else if (notTypes.length) cond.excludedResourceTypes = [...notTypes, 'main_frame'];

  // Pure "||domain^" rules get grouped into requestDomains (far fewer rules).
  const m = filter.match(/^\|\|([a-z0-9.-]+)\^?\|?$/i);
  if (m && !allow && Object.keys(cond).length === 0) return { domain: m[1].toLowerCase() };

  if (filter.length < 4 && !filter.startsWith('||')) return null; // too generic
  cond.urlFilter = filter;
  return { allow, cond };
}

function convert(text) {
  const domains = new Set();
  const rules = [];
  for (const line of text.split('\n')) {
    const r = parse(line);
    if (!r) continue;
    if (r.domain) { domains.add(r.domain); continue; }
    rules.push({ action: { type: r.allow ? 'allow' : 'block' }, priority: r.allow ? 2 : 1, condition: r.cond });
  }
  const sorted = [...domains].sort();
  for (let i = 0; i < sorted.length; i += 1000) {
    rules.push({ action: { type: 'block' }, priority: 1, condition: { requestDomains: sorted.slice(i, i + 1000) } });
  }
  return rules.map((r, i) => ({ id: i + 1, ...r }));
}

(async () => {
  const dir = process.argv[2];
  fs.mkdirSync(path.join(__dirname, 'rules'), { recursive: true });
  for (const [name, url] of Object.entries(LISTS)) {
    const text = dir ? fs.readFileSync(path.join(dir, `${name}.txt`), 'utf8') : await (await fetch(url)).text();
    const rules = convert(text);
    fs.writeFileSync(path.join(__dirname, 'rules', `${name}.json`), JSON.stringify(rules));
    console.log(`${name}: ${rules.length} rules`);
  }
})();
