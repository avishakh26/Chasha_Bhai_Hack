// Page behaviour: runs the real scripts of index.html and assets/ against a small fake browser.
// Run: node eval/test_page.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = f => readFileSync(join(ROOT, f), 'utf8');
let pass = 0, fail = 0;
const check = (name, ok, info = '') => { ok ? pass++ : fail++; console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  ' + info}`); };
const SPEED = 40; // page timers run this many times faster
const wait = ms => new Promise(r => setTimeout(r, ms));
const json = (o, status = 200, headers = {}) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json', ...headers } });
const later = () => { let done; const p = new Promise(r => { done = r; }); return Object.assign(p, { done }); };

class El {
  constructor(id = '') {
    Object.assign(this, { id, own: '', kids: [], on: {}, style: {}, dataset: {}, value: '', hidden: false, disabled: false, files: [], parts: {}, isConnected: true });
    const set = new Set();
    this.classList = { add: c => set.add(c), remove: c => set.delete(c), contains: c => set.has(c), toggle: (c, on = !set.has(c)) => (on ? set.add(c) : set.delete(c), on) };
    this.children = new Proxy(this.kids, { get: (t, k) => { if (/^\d+$/.test(String(k)) && !t[k]) t[k] = new El(); return t[k]; } });
  }
  get textContent() { return this.own + this.kids.map(k => k.textContent ?? String(k)).join(' '); }
  set textContent(v) { this.own = String(v); this.kids.length = 0; }
  get innerHTML() { return this.own; }
  set innerHTML(v) { this.own = String(v).replace(/<[^>]*>/g, ' '); this.kids.length = 0; }
  get parentElement() { return this.parts.parent ??= new El(); }
  get parentNode() { return this.parentElement; }
  append(...k) { this.kids.push(...k); }
  appendChild(k) { this.kids.push(k); return k; }
  insertBefore(k) { this.kids.push(k); return k; }
  insertAdjacentElement() {} remove() {} setAttribute() {} scrollIntoView() {} focus() {} play() { return Promise.resolve(); }
  querySelector(s) { return this.parts[s] ??= new El(); }
  querySelectorAll() { return []; }
  addEventListener(t, f) { (this.on[t] ??= []).push(f); }
  fire(t, e = {}) { (this.on[t] || []).forEach(f => f({ preventDefault() {}, stopPropagation() {}, target: this, ...e })); if (this['on' + t]) return this['on' + t](e); }
  getContext() { return new Proxy({}, { get: () => () => {} }); }
  toDataURL() { return 'data:image/jpeg;base64,REDRAWN'; }
}

function open({ store = {}, api = () => json({ error: 'none' }, 404), camera, badImage = false } = {}) {
  const els = {}, saved = new Map(Object.entries(store).map(([k, v]) => [k, JSON.stringify(v)])), requests = [], docOn = {};
  const chain = new Proxy(function () {}, { get: (t, k) => k === Symbol.toPrimitive ? () => '' : chain, apply: () => chain });
  const map = { click: null };
  const get = id => els[id] ??= new El(id);
  get('satBody').hidden = true; get('satLoading').hidden = true; get('useLoc').checked = true; get('satEmpty').textContent = 'EMPTY';
  const ctx = {
    console: { log() {}, error() {}, warn() {} }, Response, Headers, TextDecoder, TextEncoder, ReadableStream, AbortController, URL, Blob, Date, Intl, performance,
    setTimeout: (f, ms = 0) => setTimeout(f, ms / SPEED), clearTimeout, setInterval: (f, ms) => setInterval(f, ms / SPEED), clearInterval,
    localStorage: { getItem: k => saved.get(k) ?? null, setItem: (k, v) => saved.set(k, String(v)), removeItem: k => saved.delete(k) },
    location: { href: 'http://x.test/', origin: 'http://x.test', protocol: 'http:' },
    navigator: { onLine: true, mediaDevices: { getUserMedia: () => camera() } },
    CustomEvent: class { constructor(type, init) { Object.assign(this, { type }, init); } },
    IntersectionObserver: class { constructor(f) { this.f = f; } observe(t) { setTimeout(() => this.f([{ isIntersecting: true, target: t }], this)); } unobserve() {} },
    Image: class { set src(v) { this.naturalWidth = 800; this.naturalHeight = 600; setTimeout(() => badImage ? this.onerror() : this.onload()); } },
    FileReader: class { readAsDataURL(f) { setTimeout(() => this.onload({ target: { result: f.data } })); } },
    L: { map: () => new Proxy({}, { get: (t, k) => k === 'on' ? (_, f) => { map.click = f; return chain; } : k === 'then' ? undefined : (...a) => k === 'setView' ? ctx.lastMap : chain }),
      tileLayer: chain, circle: chain, circleMarker: chain, polygon: chain, layerGroup: chain, control: chain, imageOverlay: chain },
    fetch: (u, i = {}) => {
      const q = { url: String(u), method: (i.method || 'GET').toUpperCase(), body: i.body ? JSON.parse(i.body) : null };
      requests.push(q);
      return new Promise((ok, no) => {
        i.signal?.addEventListener('abort', () => no(Object.assign(new Error('aborted'), { name: 'AbortError' })));
        Promise.resolve().then(() => api(q)).then(ok, no);
      });
    },
    addEventListener() {}, alert() {}, getComputedStyle: () => ({ getPropertyValue: () => '' }),
  };
  ctx.lastMap = new Proxy({}, { get: (t, k) => k === 'on' ? (_, f) => { map.click = f; return chain; } : k === 'then' ? undefined : chain });
  ctx.document = {
    readyState: 'complete', body: new El(), head: new El(), documentElement: new El(), getElementById: get, createElement: () => new El(),
    createTextNode: t => ({ textContent: t }), querySelector: () => new El(), querySelectorAll: () => [],
    addEventListener: (t, f) => { (docOn[t] ??= []).push(f); }, dispatchEvent: e => (docOn[e.type] || []).forEach(f => f(e)),
  };
  ctx.window = ctx; ctx.self = ctx;
  vm.createContext(ctx);
  const run = code => vm.runInContext(code, ctx);
  const inline = [...read('index.html').matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).find(s => s.includes('API ENDPOINTS'));
  run(read('assets/chasha-core.js')); run(inline);
  for (const f of ['chasha-v2', 'sat-enhance', 'data-enhance']) run(read(`assets/${f}.js`));
  const toasts = () => get('toastContainer').textContent;
  const last = k => JSON.parse(saved.get('chasha_v2_last_' + k) ?? 'null');
  return { run, get, requests, toasts, last, map, CB: ctx.CB, sent: s => requests.filter(r => r.url.includes(s)) };
}

const HOUR = 36e5, local = ms => new Date(ms + 6 * HOUR).toISOString().slice(0, 16);
const hour = Math.floor(Date.now() / HOUR) * HOUR;
const weather = (place, windows = []) => ({ location: place, current_weather: { temperature: 20, observed_at: '2026-01-02T09:00' }, risk_outlook: [], daily: [],
  data_source: { fetched_at: '2026-01-02T09:05:00+06:00' }, spray_windows: windows, irrigation: {}, advisory: { advisory_bn: ['জমি দেখুন', 'স্প্রে করার উপযুক্ত সময়: ১০:০০ থেকে ১২:০০'] } });
const slot = (a, b) => ({ start: local(hour + a * HOUR), end: local(hour + (b - 1) * HOUR), hours: b - a });

console.log('\n== Weather ==');
{
  const p = open({ api: q => json(weather('ঢাকা', [slot(-9, -5), slot(-2, 3), slot(20, 23)])) });
  await p.run(`loadWeather('Dhaka', 'ঢাকা')`);
  const t = p.get('wSpray').kids.map(k => k.textContent);
  check('a spray time that has passed is hidden', t.length === 2, JSON.stringify(t));
  check('a running spray time shows only what is left', t[0]?.includes('3 ঘণ্টা') || t[0]?.includes('৩ ঘণ্টা'), t[0]);
  check('fresh weather is saved and not called offline', p.last('weather')?.data.location === 'ঢাকা' && !p.get('wSource').textContent.includes('অফলাইন'));
}
{
  const p = open({ api: q => json(weather('ঢাকা', [slot(-9, -5)]), 200, { 'X-Chasha-Cached': '1' }) });
  await p.run(`loadWeather('Dhaka', 'ঢাকা')`);
  check('a cached reply carries the offline label', p.get('wSource').textContent.includes('অফলাইন'), p.get('wSource').textContent);
  check('and is not saved again as new', p.last('weather') === null);
  check('and does not repeat a spray time that is over', !p.get('wAdvice').textContent.includes('স্প্রে') && p.get('wAdvice').textContent.includes('জমি দেখুন'), p.get('wAdvice').textContent);
  check('the page says the spray time is over', p.get('wSpray').textContent.includes('পার হয়ে গেছে'), p.get('wSpray').textContent);
}
{
  const slow = later();
  const p = open({ api: async q => { if (q.url.includes('Dhaka')) { await slow; return json(weather('ঢাকা')); } return json(weather('সিলেট')); } });
  const first = p.run(`loadWeather('Dhaka', 'ঢাকা')`);
  await p.run(`loadWeather('Sylhet', 'সিলেট')`);
  slow.done(); await first;
  check('a late reply for the previous place is ignored', p.get('wLocation').textContent === 'সিলেট' && p.last('weather').data.location === 'সিলেট', p.get('wLocation').textContent);
}
{
  const p = open({ api: q => json(weather('x')) });
  await p.run(`loadWeather(null, 'আমার অবস্থান', { lat: 24.12345, lon: 89.56789, name: 'My location', source: 'gps' })`);
  const u = new URL(p.sent('/weather')[0].url, 'http://x.test');
  check('GPS place has a Bangla name, also when saved by an older version', u.searchParams.get('name') === 'আমার অবস্থান', u.search);
  check('weather gets a rounded location', u.searchParams.get('lat') === '24.12' && u.searchParams.get('lon') === '89.57', u.search);
  await p.CB.loadOutbreak();
  const o = p.sent('/outbreak').at(-1).url;
  check('outbreak map gets a rounded location', o.includes('lat=24.12&lon=89.57'), o);
}

console.log('\n== Field scan ==');
const scan = level => ({ interpretation: { status: 'ok', level, latest_ndvi: 0.5, latest_date: '2026-01-01', canopy_class_bn: 'ভালো', flags_bn: [] }, series: [], field_area_ha: 1, scenes_checked: 2, generated_at: '2026-01-01' });
{
  let reply = async () => json(scan('HIGH'));
  const p = open({ api: q => q.url.includes('/ndvi') ? reply() : json({}, 500) });
  await wait(20);
  p.map.click({ latlng: { lat: 24.41234, lng: 88.61234 } });
  await p.get('satRun').onclick();
  const r = p.sent('/ndvi')[0];
  check('a single point goes by POST, not in the address', r.method === 'POST' && !r.url.includes('24.4') && r.body?.lat === 24.41234, r.method + ' ' + r.url);
  check('the greenness text has no index name', p.get('satScore').textContent.includes('/১০০') && !/ND[VWM]I/.test(p.get('satScore').textContent), p.get('satScore').textContent);
  check('a result is shown', p.CB.field?.level === 'HIGH' && p.get('satBody').hidden === false);
  p.map.click({ latlng: { lat: 24.413, lng: 88.613 } });
  check('changing the shape clears the result', p.CB.field === null && p.get('satBody').hidden === true && p.get('satEmpty').hidden === false);
  p.get('satUndo').onclick(); await p.get('satRun').onclick();
  p.get('satClear').onclick();
  check('clearing the map clears the result', p.CB.field === null && p.get('satBody').hidden === true);

  p.map.click({ latlng: { lat: 24.4, lng: 88.6 } });
  await p.get('satRun').onclick();
  const slow = later(); reply = async () => { await slow; return json(scan('MEDIUM')); };
  const running = p.get('satRun').onclick();
  check('a new scan drops the old result at once', p.CB.field === null);
  p.get('satClear').onclick(); slow.done(); await running; await wait(5);
  check('a scan of a cleared field is ignored', p.CB.field === null && p.get('satBody').hidden === true && p.get('satLoading').hidden === true && !p.toasts().includes('ব্যর্থ'), p.toasts());
  reply = async () => json({ error: 'সেবা বন্ধ' }, 502);
  p.map.click({ latlng: { lat: 24.4, lng: 88.6 } }); await p.get('satRun').onclick();
  check('a failed scan is reported', p.get('satEmpty').textContent.includes('সেবা বন্ধ') && p.get('satRun').disabled === false);
}

{
  const day = (d, v) => ({ date: d, usable: true, ndvi: v, neighbour_ndvi: null });
  const p = open({ api: q => json({ ...scan('LOW'), series: [day('2026-01-02', 0.5), day('2026-01-01', 0.62)] }) });
  p.run('window.Chart = class { constructor(c, o) { window.drawn = o; } destroy() {} }; Chart.defaults = {}');
  await wait(20);
  p.map.click({ latlng: { lat: 24.4, lng: 88.6 } }); await p.get('satRun').onclick(); await wait(20);
  const c = p.run('window.drawn') || {};
  check('the chart shows a 0-100 score without index names', !!c.data && !/ND[VWM]I/.test(JSON.stringify(c)) && c.options.scales.y.max === 100 && JSON.stringify(c.data.datasets.map(d => [...d.data])) === '[[62,50],[null,null]]', JSON.stringify(c.data));
}

console.log('\n== Camera and photo scan ==');
const stream = () => { const s = { stopped: false, getTracks: () => [{ stop() { s.stopped = true; } }] }; return s; };
{
  const permission = later(), s = stream();
  const p = open({ camera: () => permission });
  const opening = p.run('openCamera()'); p.run('closeCamera()'); permission.done(s); await opening;
  check('the camera stops if the window was closed before permission', s.stopped && p.run('camStream') === null);
}
{
  const s = stream(), p = open({ camera: async () => s });
  await p.run('openCamera()'); p.run('capturePhoto()'); await wait(40);
  check('no photo is taken before the video is ready', p.run('currentImageData') === null && p.sent('/disease').length === 0);
  Object.assign(p.get('camVideo'), { videoWidth: 1280, videoHeight: 720 });
  p.run('capturePhoto()'); p.run('capturePhoto()'); await wait(60);
  check('a double tap makes one scan', p.sent('/disease').length === 1, String(p.sent('/disease').length));
}
const diag = name => ({ disease_detection: { disease: name, disease_bn: name }, community_report: { shared: false } });
{
  const slow = later();
  let n = 0;
  const p = open({ api: async q => { if (!q.url.includes('/disease')) return json({}, 500); if (n++ === 0) { await slow; return json(diag('OLD')); } return json(diag('NEW')); } });
  p.run(`currentImageData = 'data:1'; startScan()`); await wait(20);
  p.get('resetBtn').fire('click');
  p.run(`currentImageData = 'data:2'`); const second = p.run('startScan()');
  await second; await wait(60); slow.done(); await wait(120);
  check('the result of a scan that was reset is ignored', p.get('diseaseName').textContent === 'NEW' && p.last('diagnosis')?.data.disease_detection.disease === 'NEW', p.get('diseaseName').textContent);
  check('scanning works again afterwards', p.get('scanBtn').disabled === false && p.run('scanning') === false);
}
{
  const p = open({ api: q => q.url.includes('/disease') ? json({ ...diag('A'), community_report: { shared: false, already_shared: true } }) : json({}, 500) });
  p.get('shareAnon').checked = true; p.CB.setLoc({ lat: 24.12345, lon: 89.56789, source: 'gps', name_bn: 'x' });
  p.run(`currentImageData = 'data:1'`); await p.run('startScan()'); await wait(40);
  check('a second report for the same area and day is explained', p.toasts().includes('আগেই'), p.toasts());
}
{
  const p = open({ api: q => q.url.includes('/disease') ? json({ ...diag('A'), fusion: { final_confidence: 0.75, confidence_band_bn: 'মাঝারি', weather: {}, satellite: {}, escalate: true, escalate_bn: 'এটি “নাবি ধসা রোগ”-ও হতে পারে' } }) : json({}, 500) });
  p.run(`currentImageData = 'data:1'`); await p.run('startScan()'); await wait(40);
  check('the confidence colour follows its label', p.get('fBand').className === 'pill amber' && p.get('fBand').textContent.includes('মাঝারি'), p.get('fBand').className);
  check('the look-alike warning is shown', p.get('fEscalate').hidden === false && p.get('fEscalate').textContent.includes('নাবি ধসা'), p.get('fEscalate').textContent);
}
{
  const slow = later(), p = open({ api: async q => { if (!q.url.includes('/disease')) return json({}, 500); await slow; return json(diag('A')); } });
  p.run(`currentImageData = 'data:1'`); const running = p.run('startScan()'); await wait(150);
  const list = p.get('scanSteps').kids[0].kids, ok = () => list.filter(li => li.classList.contains('ok')).length;
  check('while a scan runs no step is ticked and no percentage is made up', list.length === 3 && ok() === 0 && !p.get('scanPercent').textContent.includes('%'), `${list.length} steps, ${ok()} ticked, ${p.get('scanPercent').textContent}`);
  check('the scan button shows that it is busy', p.get('scanBtn').classList.contains('is-busy'));
  slow.done(); await running; await wait(5);
  check('all steps are ticked when the result arrives', ok() === 3 && !p.get('scanBtn').classList.contains('is-busy') && p.get('scanBtn').classList.contains('is-done'));
}
{
  const p = open({ api: () => json({ error: 'সেবা বন্ধ' }, 502) });
  p.CB.setLoc({ lat: 24.1, lon: 89.5, source: 'gps', name_bn: 'x' }); p.CB.field = { level: 'LOW' };
  p.run(`currentImageData = 'data:1'`); await p.run('startScan()'); await wait(5);
  const list = p.get('scanSteps').kids[0].kids;
  check('weather and satellite steps are listed only when they are used', list.length === 5, String(list.length));
  check('a failed scan ticks nothing', !list.some(li => li.classList.contains('ok')) && !p.get('scanBtn').classList.contains('is-done'));
}
const pick = async p => { p.get('fileInput').files = [{ type: 'image/jpeg', name: 'a.jpg', size: 10, data: 'data:image/jpeg;base64,GPSINSIDE' }]; p.get('fileInput').fire('change'); await wait(20); };
{
  const p = open(); await pick(p);
  check('a small JPEG is redrawn, which drops its GPS tag', p.run('currentImageData') === 'data:image/jpeg;base64,REDRAWN', p.run('currentImageData'));
  const q = open({ badImage: true }); await pick(q);
  check('a photo that cannot be redrawn is refused, not sent as it is', q.run('currentImageData') === null && q.toasts().includes('খোলা যায়নি'), String(q.run('currentImageData')));
}

console.log('\n== Chat ==');
const sse = (...ev) => new Response(ev.map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join(''), { headers: { 'Content-Type': 'text/event-stream' } });
const answer = { answer: 'উত্তর', citations: [], routing: { model: 'm', reason: 'r' } };
async function chat(reply, ...questions) {
  const p = open({ api: q => q.url.includes('/copilot') ? reply(q) : json({}, 500) });
  for (const q of questions) { p.get('chatInput').value = q; p.get('chatForm').fire('submit'); }
  await wait(40);
  return { p, n: p.sent('/copilot').length, text: p.get('chat').textContent };
}
{
  let r = await chat(() => sse(['status', {}], ['final', answer]), 'এক', 'দুই');
  check('a second question waits for the first answer', r.n === 1 && r.p.get('chatInput').value === 'দুই' && r.text.includes('উত্তর'), `${r.n} requests`);
  r.p.get('chatForm').fire('submit'); await wait(30);
  check('and can be sent afterwards', r.p.sent('/copilot').length === 2);
  for (const code of [400, 429]) {
    r = await chat(() => json({ error: 'সীমা শেষ' }, code), 'এক');
    check(`HTTP ${code} is shown and not sent again`, r.n === 1 && r.text.includes('সীমা শেষ'), `${r.n} requests`);
  }
  r = await chat(() => sse(['status', {}], ['partial', { text: 'আধা' }]), 'এক');
  check('a broken stream is not sent again', r.n === 1 && r.text.includes('দুঃখিত'), `${r.n} requests`);
  r = await chat(() => new Response('<html>Bad gateway', { status: 502 }), 'এক');
  check('a proxy error is one request with a readable message', r.n === 1 && r.text.includes('HTTP 502'), `${r.n} requests ${r.text}`);
  r = await chat(q => q.url.includes('stream') ? json({}, 404) : json(answer), 'এক');
  check('a server without streaming still answers', r.n === 2 && r.text.includes('উত্তর'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
