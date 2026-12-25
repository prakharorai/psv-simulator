// The finished page in a real browser: node build.mjs && node tests/page.mjs
// Opens every tag on every screen, follows the links both ways, and plays all the missions by clicking. Needs Playwright with Chromium; says so and stops if it is missing.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
let chromium; try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { try { chromium = createRequire(execSync('npm root -g').toString().trim() + '/x.js')('playwright').chromium; } catch { console.log('SKIPPED: Playwright is not installed, so the page was not tested in a browser.'); process.exit(0); } }
const file = new URL('../training.html', import.meta.url), out = []; if (!fs.existsSync(file)) { console.log('Run npm run build first'); process.exit(1); }
const test = (n, bad, yes) => { const ok = !bad.length; out.push(ok); console.log(ok ? 'PASS' : 'FAIL', '', n, ' | ', ok ? yes : bad.slice(0, 10).join('; ') + (bad.length > 10 ? ` and ${bad.length - 10} more` : '')); };
const browser = await chromium.launch(), errors = [];
async function open(width, height, touch = false) { const c = await browser.newContext({ viewport: { width, height }, hasTouch: touch, reducedMotion: 'reduce' }), p = await c.newPage(); p.on('pageerror', e => errors.push(e.message)); await p.route('**/*', r => (r.request().url().startsWith('file') ? r.continue() : r.abort())); await p.goto(file.href); await p.waitForFunction(() => window.training); await p.waitForTimeout(400); return p; }
const p = await open(1440, 900);

// ---------- every tag, every screen ----------
const got = await p.evaluate(async () => {
  const T = window.training, R = { map: [], draw: [], room: [], back: [], names: [] }, wait = () => new Promise(r => requestAnimationFrame(() => r())), sh = id => document.getElementById('s-' + id).shadowRoot, all = T.reg.all('crude').map(e => e.tag); R.n = all.length;
  for (const t of all) {
    T.go('map', t); await wait(); const pop = sh('map').getElementById('pop'), want = T.reg.place(t); if (pop.hidden || pop.querySelector('.id')?.textContent !== want) R.map.push(t); else { const m = [...pop.querySelectorAll('button')].find(b => b.textContent === 'On the P&ID'); if (!m) R.back.push(t + ' has no way to the drawings'); else { m.click(); await wait(); const id = T.draw.selected(); if (T.screen() !== 'drawings' || T.reg.base(id || '') !== T.reg.base(want === T.reg.get(t).loop ? want : T.reg.get(t).at === want ? T.reg.base(T.reg.value(t) || t) : t)) R.back.push(`${t}: map led to ${id}`); } }
    T.go('drawings', t, 'pid'); await wait(); const d = sh('drawings').getElementById('dpop'), lit = sh('drawings').querySelectorAll('.dwg .sel').length; if (d.hidden || d.querySelector('.id').textContent !== t || !lit) R.draw.push(t); else { const b = [...d.querySelectorAll('button')].find(x => x.textContent === 'On the map'); b.click(); await wait(); if (T.screen() !== 'map' || sh('map').getElementById('pop').querySelector('.id')?.textContent !== want) R.back.push(`${t}: drawing did not open ${want}`); }
    T.go('control', t); await wait(); const f = sh('control').getElementById('fp'), id = f.querySelector('.id')?.textContent, live = [...f.querySelectorAll('.val b, dd')].some(x => /\d|Running|Stopped|Open|Shut|Off|Healthy|Available|Ready/.test(x.textContent)) || f.querySelector('.pvrow'); if (f.hidden || id !== (T.reg.get(t).loop || t) || !live || /undefined|NaN/.test(f.textContent)) R.room.push(`${t} (${id})`);
    if (/undefined|NaN/.test(d.textContent + pop.textContent)) R.names.push(t);
  }
  R.find = all.filter(t => !sh('control').querySelector(`#tagfind option[value="${t}"]`)); return R;
});
test('MAP: every crude unit tag opens its item', got.map, `${got.n} of ${got.n}`); test('P&ID: every crude unit tag opens and lights up', got.draw, `${got.n} of ${got.n}`); test('CONTROL ROOM: every crude unit tag opens a plate with a live value', got.room, `${got.n} of ${got.n}`);
test('CONTROL ROOM: every tag can be found by name', got.find, `${got.n} in the list`); test('Drawing to map, and map to drawing, land on the same thing', got.back, `${got.n} tags both ways`); test('No panel shows an empty figure', got.names, 'none');

// ---------- real clicks on the drawings ----------
{ const bad = []; await p.click('#t-drawings'); for (const [sheet, tag] of [['P&ID 1', 'FV-101'], ['P&ID 2', 'E-105'], ['P&ID 3', 'LC-134'], ['P&ID 4', 'PSV-130'], ['P&ID 5', 'TK-163'], ['PFD', 'T-130']]) { await p.locator('#sheets button', { hasText: sheet }).click(); await p.locator('#dfit').click(); await p.locator(`#paper .it[data-tag="${tag}"]:not(.li)`).first().locator('.hit, circle').first().click(); const id = await p.evaluate(() => window.training.draw.selected()); if (id !== tag) bad.push(`${sheet}: tapped ${tag}, got ${id}`); }
  await p.locator('#sheets button', { hasText: 'P&ID 3' }).click(); await p.locator('#dfit').click(); await p.locator('#paper .off.go[data-line="S-29"]').click(); const s = await p.evaluate(() => [window.training.draw.current(), window.training.draw.selected()]); if (s.join() !== 'pid-2,S-29') bad.push('off-page arrow led to ' + s); test('Tapping the drawings picks what was tapped, and off-page arrows change sheet', bad, '6 items and 1 arrow'); }

// ---------- play the missions as a learner would: wrong answer first time on every third one ----------
async function play(p, id, wrong) {
  const M = await p.evaluate(i => { const T = window.training; T.missions.start(i); return null; }, id), Q = JSON.parse(fs.readFileSync(new URL('../data/missions.json', import.meta.url))).missions.find(m => m.id === id);
  if (await p.locator('#mission .go').isEnabled()) return 'could be started without a prediction'; const pick = wrong ? (Q.ask.answer + 1) % Q.ask.options.length : Q.ask.answer; await p.locator('.opts button').nth(pick).click(); await p.locator('#mission .go').click();
  for (let i = 0; i < Q.steps.length; i++) {
    const q = Q.steps[i]; if (await p.locator('.stepn').textContent() !== `Step ${i + 1} of ${Q.steps.length}`) return `stuck before step ${i + 1}`;
    if (q.do === 'tap' || q.do === 'taps') for (const w of [].concat(q.want)) await p.evaluate(([s, t, sh]) => window.training.go(s, t, sh), [q.screen, w, q.sheet]);
    else if (q.do === 'set') { await p.evaluate(t => window.training.go('control', t), q.tag); await p.locator('#fp .entry input').first().fill(String(q.to)); await p.locator('#fp .entry .set').first().click(); await p.waitForFunction(n => document.querySelector('.stepn')?.textContent !== n || document.querySelector('.verdict'), `Step ${i + 1} of ${Q.steps.length}`, { timeout: 4000 }).catch(() => {}); }
    else { await p.evaluate(() => window.training.setSpeed(600)); await p.waitForFunction(n => document.querySelector('.stepn')?.textContent !== n, `Step ${i + 1} of ${Q.steps.length}`, { timeout: 120000 }); }
  }
  const v = await p.locator('.verdict b').textContent().catch(() => ''); if (v !== (wrong ? 'Not what you predicted.' : 'Your prediction was right.')) return 'ended with “' + v + '”'; const txt = await p.locator('#mission').textContent(); if (/\{|undefined|NaN/.test(txt)) return 'has a gap in its text'; if (Q.watch && await p.locator('.ba tbody tr').count() !== Q.watch.length) return 'has no before and after'; return '';
}
{ const ids = JSON.parse(fs.readFileSync(new URL('../data/missions.json', import.meta.url))).missions.map(m => m.id), bad = []; for (const [i, id] of ids.entries()) { const e = await play(p, id, i % 3 === 2); if (e) bad.push(`${id} ${e}`); } test('All missions can be played on the page from prediction to explanation', bad, `${ids.length} played, 6 of them with a wrong prediction`);
  await p.reload(); await p.waitForFunction(() => window.training); const s = await p.locator('.sum').textContent(); test('Progress is still there after a reload', /^30 of 36/.test(s) ? [] : [s], s.split('.')[0]); }

// ---------- sizes ----------
for (const [w, h, n] of [[390, 844, 'phone'], [360, 640, 'small phone'], [768, 1024, 'tablet'], [1280, 720, 'laptop']]) {
  const q = await open(w, h, w < 800), bad = []; if (w <= 820) for (const t of ['map', 'drawings', 'control', 'missions']) { await q.click('#t-' + t); if (t !== 'missions' && !(await q.locator('#s-' + t).isVisible())) bad.push(t + ' does not open'); }
  for (const t of ['map', 'drawings', 'control']) { await q.click('#t-' + t); await q.waitForTimeout(250); const r = await q.evaluate(id => { const h = document.getElementById('s-' + id), b = h.getBoundingClientRect(), s = h.shadowRoot, wide = [...s.querySelectorAll('button,select')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.left < innerWidth && r.right > innerWidth + 2 && !e.closest('.ovwrap,.tbl,#sheets,.scroll,#tags,.tabs'); }).map(e => e.id || e.textContent.slice(0, 20)); return [document.documentElement.scrollWidth > innerWidth, b.height, wide]; }, t); if (r[0]) bad.push(t + ' scrolls sideways'); if (r[1] < 250) bad.push(t + ` is only ${r[1]} px tall`); if (r[2].length) bad.push(`${t}: cut off: ${r[2]}`); }
  await q.evaluate(() => window.training.go('control', 'TC-120')); await q.waitForTimeout(200); const o = await q.evaluate(() => { const s = document.getElementById('s-control'), b = s.getBoundingClientRect(), r = s.shadowRoot, f = r.getElementById('fp').getBoundingClientRect(), e = r.getElementById('esd').getBoundingClientRect(), x = r.querySelector('.fp .x').getBoundingClientRect(); return [f.top >= b.top && x.top >= b.top, !(f.left < e.right && f.right > e.left && f.top < e.bottom && f.bottom > e.top)]; }); if (!o[0]) bad.push('the faceplate runs off the top'); if (!o[1]) bad.push('the faceplate covers the emergency stop');
  test(`Fits a ${n}, ${w} × ${h}`, bad, 'no sideways scroll, nothing cut off'); await q.context().close();
}
test('No script errors', [...new Set(errors)], 'none'); await browser.close(); const f = out.filter(x => !x).length; console.log(f ? `\n${f} failed` : '\nAll page checks passed'); process.exit(f ? 1 : 0);
