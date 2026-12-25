// The start-up from cold: node tests/startup.mjs
// Played in the right order at four paces, then in seven wrong ways. Only tags are set; the plant decides what happens.
import fs from 'node:fs';
import { createPlant } from '../engine/plant.js';
import { createAlarms } from '../engine/alarms.js';
import { createTags } from '../engine/tags.js';
import { HARM } from '../engine/faults.js';
import { span } from '../screens/drills.js';
import { createStartup } from '../screens/startup.js';
import { dayTest, TARGETS, LIMIT } from './checks.js';
const J = f => JSON.parse(fs.readFileSync(new URL(f, import.meta.url))), TAGS = J('../data/tags.json'), basis = J('../data/design-basis.json'), AL = J('../data/alarms.json'), D = J('../data/startup.json'), reg = createTags(TAGS), IDS = D.stages.map(s => s.id), SHOW = ['TC-120', 'PC-130', 'FC-101'];
let bad = 0; const out = [], test = (n, f) => { let e; try { e = f(); } catch (x) { e = 'Stopped: ' + x.message; } const ok = e.startsWith('ok'); if (!ok) bad++; out.push({ name: n, ok, note: ok ? e.slice(4) : e }); console.log(ok ? 'PASS' : 'FAIL', '', n, ' | ', ok ? e.slice(4) : e); }, none = (a, y) => a.length ? a.join('; ') : 'ok, ' + y;
const cold = () => { const p = createPlant(basis, TAGS); p.startCold(); const a = createAlarms(t => p.read(t), AL); a.armLater(); return { p, a, q: createStartup(D, p, a, reg, IDS) }; };
// does each task as it comes up, `pace` seconds apart. `skip` leaves tasks out, `extra` does something else as well
function play({ pace = 120, skip = () => false, extra = () => {}, limit = 2e5 } = {}) {
  const c = cold(), log = []; let last = 0, n = 0, mb = 0; while (c.q.s.phase !== 'over' && n++ < limit) { c.p.step(1); c.a.check(); const t = c.q.now(); extra(c, t); c.q.tick(); const i = c.q.list.findIndex((q, k) => c.q.done[k] === null && !skip(q, k)); if (i >= 0 && c.q.list[i].do && t - last >= pace) { last = t; c.q.help(i); } if (n % 20 === 0) log.push([t, ...SHOW.map(x => c.p.read(x))]); mb = Math.max(mb, Math.abs(c.p.read('MB-100'))); }
  if (c.q.s.phase !== 'over') c.q.stop(); return { ...c, r: c.q.result(), log, mb };
}
const set = (c, t, v, say) => { const no = c.p.set(t, v); c.a.log({ type: 'operator', tag: t, text: say, value: v, ...(no ? { refused: no } : {}) }); return no; };
test('Cold means cold: nothing hot, nothing flowing, air in the column', () => { const { p } = cold(), e = []; for (const t of ['FC-101', 'QI-121', 'LG-134', 'LC-140', 'FI-130', 'FC-132', 'FI-145']) if (Math.abs(p.read(t)) > 1e-6) e.push(`${t} ${p.read(t)}`); for (const t of ['TC-120', 'TC-130', 'TI-120', 'TI-134', 'TI-140', 'TI-121']) if (Math.abs(p.read(t) - 30) > 0.1) e.push(`${t} ${p.read(t)}`); if (Math.abs(p.read('AI-130') - 21) > 0.1) e.push('oxygen'); p.step(6 * 3600); for (const t of p.readings()) if (!Number.isFinite(p.read(t))) e.push(t); if (Object.keys(p.harm()).length) e.push('damaged while standing'); return none(e, 'and it stays that way for 6 hours if left alone'); });
const runs = [30, 120, 900, 1800].map(pace => [pace, play({ pace })]);
test('The eight stages in order reach on-spec products, fast or slow', () => none(runs.filter(([, x]) => x.r.grade !== 'saved' || x.r.score[0].got !== 4 || x.r.score[3].got !== 1).map(([n, x]) => `${n} s a task: ${x.r.grade}, ${x.r.score.map(s => s.text).join(' ')}`), runs.map(([n, x]) => `${n < 60 ? n + ' s' : n / 60 + ' min'} a task: ${(x.r.end / 3600).toFixed(1)} h`).join(', ')));
test('A day later the unit is at the design basis', () => { const { p } = runs[1][1]; p.step(24 * 3600); const w = TARGETS.map(([n, t, v]) => [n, (p.read(t) / v - 1) * 100]).reduce((a, b) => (Math.abs(b[1]) > Math.abs(a[1]) ? b : a)); return Math.abs(w[1]) <= LIMIT ? `ok, all ${TARGETS.length} values within ${LIMIT}%. Furthest: ${w[0]}, ${w[1].toFixed(1)}%` : `${w[0]} ${w[1].toFixed(1)}%`; });
test('Oil balances from the first drop', () => { const w = Math.max(...runs.map(([, x]) => x.mb)); return w < 0.1 ? `ok, worst ${w.toExponential(1)}%` : w + '%'; });
// ---------- wrong ways ----------
const tag = (q, t) => q.do?.some(d => d[0] === t), W = {
  'gas-first': () => play({ extra: (c, t) => { if (t === 600) set(c, 'FG-100.AVAIL', 1, 'Let fuel gas in without clearing the air'); } }),
  'too-fast': () => play({ skip: q => tag(q, 'TC-120.RAMP') && true, extra: c => { if (c.p.read('E-107.AVAIL') && !c.p.read('TC-120.RAMP')) set(c, 'TC-120.RAMP', 200, 'Set the heating rate to 200 °C an hour'); } }),
  'steam-left-on': () => { let on = null; return play({ skip: q => q.after && (on === null || on < 3 * 3600), extra: (c, t) => { if (c.p.read('FC-136') > 1) on = (on ?? 0) + 1; }, pace: 120 }); },
  'no-condenser': () => play({ pace: 600, skip: q => tag(q, 'E-107.AVAIL') || q.stage > 1 && q.wait }),
  'no-residue-pump': () => play({ skip: q => tag(q, 'P-107.RUN') }),
  'no-flow': () => { const c = cold(); for (const t of ['IA-100.AVAIL', 'FG-100.AVAIL']) c.p.set(t, 1); c.p.step(60); return { refused: c.p.set('HS-120', 1) }; },
  'to-tank': () => play({ extra: (c, t) => { if (c.p.read('P-106.RUN') && !c.p.read('HS-160')) { set(c, 'HS-150', 0, 'Sent the residue out'); set(c, 'HS-160', 1, 'Sent products to their tanks before they were on spec'); } } }),
};
const res = {}; for (const w of D.wrong) test(`Wrong: ${w.name.toLowerCase()}`, () => { const x = res[w.id] = W[w.id](); if (w.expect === 'refused') return x.refused?.length > 10 ? `ok, refused: “${x.refused}”` : 'it lit'; if (w.expect === 'spoil') return x.r.grade === 'lost' && !Object.keys(x.r.harm).length ? `ok, lost: ${x.r.score[3].text.toLowerCase()}` : `${x.r.grade}: ${x.r.score[3].text}`; return x.r.grade === 'lost' && x.r.harm[w.expect] !== undefined ? `ok, lost: ${HARM[w.expect].name.toLowerCase()}, ${span(x.r.harm[w.expect])} after the start` : `${x.r.grade}, ${Object.keys(x.r.harm)}, stage ${x.q?.stage()}, ${x.p?.read('TC-120').toFixed(0)} °C`; });
test('“Do it for me” does the task and is counted', () => { const c = cold(); c.q.help(0); return c.q.s.helped === 1 && c.p.read('IA-100.AVAIL') === 1 ? 'ok, counted and done' : 'not counted'; });
const pack = x => { const s = Math.ceil(x.log.length / 170), k = x.log.filter((_, i) => i % s === 0); return { t: k.map(q => Math.round(q[0])), v: SHOW.map((_, j) => k.map(q => +q[j + 1].toPrecision(4))) }; }, best = runs[1][1];
fs.writeFileSync(new URL('./startup-results.json', import.meta.url), JSON.stringify({ date: '2026-12-25', passed: out.length - bad, total: out.length, show: SHOW, right: { ...best.r, rows: best.r.rows.map(q => ({ ...q, t: Math.round(q.t) })), trend: pack(best) }, wrong: D.wrong.map(w => ({ ...w, note: out.find(o => o.name === `Wrong: ${w.name.toLowerCase()}`).note })) }));
console.log(bad ? `\n${bad} failed` : '\nAll start-up checks passed'); process.exit(bad ? 1 : 0);
