// Offline behaviour: runs the real sw.js against fake caches and a network that can be cut.
// Run: node eval/test_sw.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const check = (name, ok, info = '') => { ok ? pass++ : fail++; console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  ' + info}`); };
const BASE = 'http://x.test/';
const abs = r => new URL(typeof r === 'string' ? r : r.url, BASE).href;

const stores = new Map();
const find = (m, r, o) => { const k = abs(r), bare = u => u.split('?')[0]; for (const [u, v] of m) if (u === k || (o?.ignoreSearch && bare(u) === bare(k))) return v.clone(); };
const cacheOf = m => ({
  put: async (r, v) => { m.set(abs(r), v); }, match: async (r, o) => find(m, r, o), delete: async r => m.delete(abs(r)),
  keys: async () => [...m.keys()].map(url => ({ url })), addAll: async l => { for (const r of l) m.set(abs(r), new Response('file ' + abs(r))); },
});
let online = true;
const on = {};
const ctx = {
  URL, Response, Headers, Promise, setTimeout: (f, ms) => setTimeout(f, ms / 100), console, location: new URL(BASE),
  Request: class { constructor(url) { this.url = abs(url); } },
  fetch: async r => { if (!online) throw new TypeError('offline'); return new Response(JSON.stringify({ from: 'network' }), { headers: { 'Content-Type': 'application/json' } }); },
  caches: {
    open: async n => { if (!stores.has(n)) stores.set(n, new Map()); return cacheOf(stores.get(n)); }, keys: async () => [...stores.keys()], delete: async n => stores.delete(n),
    match: async (r, o) => { for (const m of stores.values()) { const v = find(m, r, o); if (v) return v; } },
  },
  addEventListener: (t, f) => { on[t] = f; }, skipWaiting() {}, clients: { claim() {} },
};
ctx.self = ctx;
vm.runInNewContext(readFileSync(join(ROOT, 'sw.js'), 'utf8'), ctx);
async function ask(url, mode = 'no-cors') {
  let reply, work = [];
  on.fetch({ request: { url: abs(url), mode, method: 'GET' }, respondWith: p => { reply = p; }, waitUntil: p => work.push(p) });
  const r = await reply; await Promise.all(work); await new Promise(f => setTimeout(f, 2));
  return r;
}
{ let p; on.install({ waitUntil: x => { p = x; } }); await p; }

online = false;
for (const f of ['sat-enhance.js?v=9', 'data-enhance.js', 'chasha-core.js']) check(`${f} works offline after one visit`, (await ask('assets/' + f)).ok);
check('a page visit offline opens the app', (await (await ask('some/page', 'navigate')).text()).endsWith('/index.html'));
for (const u of ['https://fonts.gstatic.com/a.woff2', 'https://unpkg.com/leaflet.js', 'assets/none.webp', 'assets/none.js']) check(`${u} fails as itself, not as the home page`, (await ask(u)).type === 'error');

online = true;
const url = 'api/weather?location=Dhaka';
check('an online reply is not marked', !(await ask(url)).headers.get('X-Chasha-Cached'));
online = false;
{
  const r = await ask(url);
  check('a saved reply is marked', r.headers.get('X-Chasha-Cached') === '1' && r.headers.get('Content-Type') === 'application/json' && (await r.json()).from === 'network');
  check('an unknown place offline is an error', (await ask('api/weather?location=Sylhet')).status === 503);
}
online = true;
for (let i = 0; i < 70; i++) { await ask('api/geocode?q=' + i); if (i % 10 === 0) await ask(url); }
{
  const saved = [...stores].filter(([n]) => n.endsWith('-api')).flatMap(([, m]) => [...m.keys()]);
  check('saved API replies are limited', saved.length <= 40, String(saved.length));
  check('the newest and the recently used stay', saved.some(u => u.endsWith('q=69')) && saved.some(u => u.includes('weather')) && !saved.some(u => u.endsWith('q=0')));
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
