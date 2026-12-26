// Which location the app sends: only one the farmer chose (GPS or place search), never a division
// that was opened to look at its weather. Runs the real assets/chasha-core.js with a tiny fake page.
// Run: node eval/test_location.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = f => readFileSync(join(ROOT, f), 'utf8');
let pass = 0, fail = 0;
const check = (name, ok, info = '') => { ok ? pass++ : fail++; console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  ' + info}`); };

const DIVISION = { lat: 23.8103, lon: 90.4125, name_bn: 'ঢাকা', source: 'division', key: 'Dhaka' };
const SEARCH = { lat: 24.85, lon: 89.37, name_bn: 'বগুড়া', source: 'search' };
const GPS = { lat: 24.12345, lon: 89.56789, name_bn: 'আমার অবস্থান', source: 'gps' };

function page(saved) {
  const store = new Map(saved ? [['chasha_v2_loc', JSON.stringify(saved)]] : []);
  const els = { useLoc: { checked: true }, shareAnon: { checked: true }, cropHint: { value: '' }, locChip: { textContent: '' }, locSetBtn: { hidden: false } };
  const ctx = {
    localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) },
    document: { getElementById: id => els[id] || null, dispatchEvent() {} },
    CustomEvent: class { constructor(type, init) { Object.assign(this, { type }, init); } },
  };
  ctx.window = ctx;
  vm.runInNewContext(read('assets/chasha-core.js'), ctx);
  ctx.CB.updateLocChip();
  return { CB: ctx.CB, els, send: () => ctx.CB.diseasePayload('data:x') };
}
const none = p => !('lat' in p) && !('lon' in p) && !('loc_source' in p);

{
  const { CB, els, send } = page();
  check('first visit sends no location', none(send()), JSON.stringify(send()));
  CB.setLoc(DIVISION);
  check('opening a division sends no location', none(send()), JSON.stringify(send()));
  check('label does not claim the division is the farm', !els.locChip.textContent.includes('ঢাকা') && els.locSetBtn.hidden === false, els.locChip.textContent);
  CB.setLoc(GPS);
  check('GPS location is sent with its source', send().lat === 24.12 && send().lon === 89.57 && send().loc_source === 'gps', JSON.stringify(send()));
  check('label shows the farm and hides the button', els.locChip.textContent === GPS.name_bn && els.locSetBtn.hidden === true, els.locChip.textContent);
  CB.setLoc(DIVISION);
  check('opening a division later keeps the farm location', send().lat === 24.12 && send().loc_source === 'gps', JSON.stringify(send()));
  check('the viewed place is still remembered for the weather card', CB.getLoc().key === 'Dhaka');
  CB.setLoc(SEARCH);
  check('a searched place becomes the farm location', send().lat === SEARCH.lat && send().loc_source === 'search', JSON.stringify(send()));
  els.useLoc.checked = false;
  check('nothing is sent when the farmer turns it off', none(send()), JSON.stringify(send()));
}
check('a division saved by an older version is ignored', none(page(DIVISION).send()));
check('a GPS location saved by an older version is kept', page(GPS).send().lat === 24.12);

const v2 = read('assets/chasha-v2.js'), ask = v2.slice(v2.indexOf('async function ask('), v2.indexOf("form.addEventListener('submit'"));
check('chat uses the farm location', ask.includes('CB.getFarm()') && !ask.includes('CB.getLoc()'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
