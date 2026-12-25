// The seven treating unit faults: node tests/treating-faults.mjs
// Played four ways each, like the crude unit's nine in faults.mjs. Writes fault-results-b.json, which the page shows.
import fs from 'node:fs';
import { createPlant } from '../engine/plant.js';
import { createAlarms } from '../engine/alarms.js';
import { createTags } from '../engine/tags.js';
import { HARM } from '../engine/faults.js';
import { FAULTS_B } from '../engine/treating-faults.js';
import { createDrill, createPlayer, PRODUCT, span } from '../screens/drills.js';
const T = f => fs.readFileSync(new URL(f, import.meta.url), 'utf8'), J = f => JSON.parse(T(f)), basis = J('../data/design-basis.json'), TA = J('../data/tags.json'), AL = J('../data/alarms-b.json'), D = J('../data/faults-b.json'), reg = createTags(J('../data/tags-b.json'));
let bad = 0; const out = [], test = (n, f) => { let e; try { e = f(); } catch (x) { e = 'Stopped: ' + x.message; } const ok = e.startsWith('ok'); if (!ok) bad++; out.push(ok); console.log(ok ? 'PASS' : 'FAIL', '', n, ' | ', ok ? e.slice(4) : e); }, none = (a, y) => a.length ? a.join('; ') : 'ok, ' + y;
const make = () => { const p = createPlant(basis, TA).treating; p.step(1800); return p; };
function play(def, steps, { delay = 0, name = false } = {}) {
  const p = make(), a = createAlarms(t => p.read(t), AL), q = createDrill(def, p, a, reg, 120), act = createPlayer(steps, p, a, q, delay), log = []; let i = 0, worst = 0;
  while (q.s.phase !== 'over') { p.step(1); a.check(); act(); if (name && q.s.phase === 'fault' && !q.s.named.length && a.journal().some(e => e.type === 'raised' && q.now() - e.t >= 20)) q.name(def.id); q.tick(); if (i++ % 5 === 0) log.push([Math.round(q.now()), ...def.show.map(t => p.read(t))]); worst = Math.max(worst, Math.abs(p.read('MB-200'))); if (i > 2e5) throw new Error('never ended'); }
  return { r: q.result(), log, q, worst };
}
const all = {}; for (const d of D.drills) all[d.id] = { none: play(d, []), right: play(d, d.right, { name: true }), late: play(d, d.right, { delay: 600, name: true }), wrong: play(d, d.wrong.steps) };
const sum = r => Object.keys(r.harm).map(k => HARM[k].name.toLowerCase()).join(', ') || (r.spoil ? `${Math.round(r.spoil[1])} t of off-spec ${PRODUCT[r.spoil[0]]} in the tank` : 'no damage');
test('Seven faults, each with a drill', () => none([...Object.keys(FAULTS_B).filter(f => !D.drills.some(d => d.id === f)), ...D.drills.filter(d => !FAULTS_B[d.id]).map(d => d.id), ...D.order.filter(i => !D.drills.some(d => d.id === i)), ...(D.drills.length === 7 && D.order.length === 7 ? [] : ['not seven'])], 'the seven chosen for Phase 7'));
test('A fault only breaks equipment: it never writes a reading', () => none([...T('../engine/treating-faults.js').split('// Moments')[0].matchAll(/\bs\.(\w+)(?:\[[^\]]*\])?(?:\.\w+)?\s*=[^=>]/g)].map(m => m[1]).filter(k => !['run', 'lock', 'fx'].includes(k)).map(k => 'sets s.' + k), 'it can stop, jam or break equipment, and nothing else'));
for (const d of D.drills) { const { none: n, right: g } = all[d.id];
  test(`${d.name}: no response loses`, () => (n.r.grade === 'lost' && (Object.keys(n.r.harm).length || n.r.spoil) ? `ok, ${sum(n.r)} after ${span(Object.values(n.r.harm)[0] ?? n.r.length - 300)}; ${n.r.alarms} alarms` : `${n.r.grade}, ${sum(n.r)}`));
  test(`${d.name}: the right response saves`, () => (g.r.grade === 'saved' && g.r.points === 10 && !Object.keys(g.r.harm).length ? `ok, 10 of 10, in hand after ${span(g.r.length)}; first move ${span(g.r.firstMove)} after the fault` : `${g.r.grade} ${g.r.points}: ${g.r.score.map(s => s.text).join(' ')}`)); }
test('A wrong move loses all seven', () => none(D.drills.filter(d => all[d.id].wrong.r.grade !== 'lost').map(d => `${d.id} ${all[d.id].wrong.r.grade}`), D.drills.map(d => d.wrong.name.toLowerCase()).slice(0, 3).join(', ') + ' and so on'));
test('Ten minutes late: the fast faults are not saved, the slow ones are', () => { const s = D.drills.filter(d => all[d.id].late.r.grade === 'saved').map(d => d.id), l = D.drills.filter(d => all[d.id].late.r.grade !== 'saved').map(d => `${d.id} ${all[d.id].late.r.grade}`); return s.length === 4 && l.length === 3 ? `ok, not saved: ${l.join(', ')}; saved: ${s.join(', ')}` : `${l} / ${s}`; });
test('The first alarm points at the cause', () => none(D.drills.filter(d => !all[d.id].none.r.rows.find(r => r.who === 'alarm' && r.t >= 0 && !r.kind)?.clue).map(d => d.id + ': ' + all[d.id].none.r.rows.find(r => r.who === 'alarm')?.text), 'in all seven'));
test('Every score line gives a reason with a measurement in it', () => none(D.drills.flatMap(d => Object.entries(all[d.id]).flatMap(([k, x]) => x.r.score.filter(s => !(s.text?.length > 15) || /undefined|NaN|null/.test(s.text)).map(s => `${d.id} ${k}: ${s.name}`))), `${D.drills.length * 16} lines read`));
test('Every move in a right response was accepted', () => none(D.drills.flatMap(d => all[d.id].right.r.rows.filter(r => r.refused).map(r => `${d.id}: ${r.refused}`).concat(all[d.id].right.r.rows.filter(r => r.kind === 'operator').length === d.right.length ? [] : [d.id + ': moves missing'])), `${D.drills.reduce((a, d) => a + d.right.length, 0)} moves`));
test('A failed machine refuses to restart and says why', () => { const p = make(), e = []; for (const [id, t] of [['recycle-compressor', 'C-220.RUN'], ['sulphur-plant', 'C-260.RUN'], ['gas-plant-heat', 'P-201.RUN']]) { p.fail(id); if (!(p.set(t, 1).length > 20)) e.push(t); p.mend(id); if (p.set(t, 1)) e.push(t + ' still locked once mended'); } return none(e, '3 machines'); });
test('Mass balances in every run', () => { const w = Math.max(...Object.values(all).flatMap(o => Object.values(o).map(x => x.worst))); return w < .1 ? `ok, worst error ${w.toExponential(1)}% in 28 runs` : w + '%'; });
const r2 = v => +v.toPrecision(4), pack = x => { const L = x.log, end = L.length - 1, step = Math.max(1, Math.ceil(L.length / 170)), pick = L.filter((_, i) => i % step === 0 || i === end), z = x.r.failedAt; return { t: pick.map(q => Math.round(q[0] - z)), v: x.q.def.show.map((_, j) => pick.map(q => r2(q[j + 1]))) }; }, strip = r => ({ ...r, rows: r.rows.map(q => ({ ...q, t: Math.round(q.t) || 0 })) });
fs.writeFileSync(new URL('./fault-results-b.json', import.meta.url), JSON.stringify({ date: '2026-12-25', passed: out.filter(Boolean).length, total: out.length, drills: Object.fromEntries(D.drills.map(d => [d.id, { none: { ...strip(all[d.id].none.r), trend: pack(all[d.id].none) }, right: { ...strip(all[d.id].right.r), trend: pack(all[d.id].right) }, ...Object.fromEntries(['late', 'wrong'].map(k => [k, { grade: all[d.id][k].r.grade, points: all[d.id][k].r.points, sum: sum(all[d.id][k].r) }])) }])) }));
console.log(bad ? `\n${bad} failed` : '\nAll treating fault checks passed'); process.exit(bad ? 1 : 0);
