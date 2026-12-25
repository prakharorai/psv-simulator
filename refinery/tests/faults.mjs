// The nine faults: node tests/faults.mjs
// Each is played with no response, with the right response, with the same right moves ten minutes late, and with a believable wrong move.
// Nothing is scripted: the test only sets tags, like a learner, and reads what the plant did. Writes fault-results.json, which the page shows.
import fs from 'node:fs';
import { createPlant } from '../engine/plant.js';
import { createAlarms } from '../engine/alarms.js';
import { createTags } from '../engine/tags.js';
import { FAULTS, HARM } from '../engine/faults.js';
import { createDrill, createPlayer, PRODUCT, span } from '../screens/drills.js';
const T = f => fs.readFileSync(new URL(f, import.meta.url), 'utf8'), J = f => JSON.parse(T(f)), TAGS = J('../data/tags.json'), basis = J('../data/design-basis.json'), AL = J('../data/alarms.json'), D = J('../data/faults.json'), reg = createTags(TAGS);
let bad = 0; const out = [], test = (n, f) => { let e; try { e = f(); } catch (x) { e = 'Stopped: ' + x.message; } const ok = e.startsWith('ok'); if (!ok) bad++; out.push({ name: n, ok, note: ok ? e.slice(4) : e }); console.log(ok ? 'PASS' : 'FAIL', '', n, ' | ', ok ? e.slice(4) : e); }, none = (a, y) => a.length ? a.join('; ') : 'ok, ' + y;
const make = () => { const p = createPlant(basis, TAGS); p.step(1800); return p; };
export function play(def, steps, { delay = 0, name = false, at = 120 } = {}) {
  const p = make(), a = createAlarms(t => p.read(t), AL), q = createDrill(def, p, a, reg, at), act = createPlayer(steps, p, a, q, delay), log = []; let i = 0, worstMB = 0;
  while (q.s.phase !== 'over') { p.step(1); a.check(); act(); if (name && q.s.phase === 'fault' && !q.s.named.length && a.journal().some(e => e.type === 'raised' && q.now() - e.t >= 20)) q.name(def.id); q.tick(); if (i++ % 5 === 0) log.push([Math.round(q.now()), ...def.show.map(t => p.read(t))]); worstMB = Math.max(worstMB, Math.abs(p.read('MB-100'))); if (i > 2e5) throw new Error('never ended'); }
  return { r: q.result(), log, p, a, q, worstMB };
}
const MOVES = d => ({ none: [[], {}], right: [d.right, { name: true }], late: [d.right, { delay: 600, name: true }], wrong: [d.wrong.steps, {}] }), all = {};
for (const d of D.drills) { all[d.id] = {}; for (const [k, [s, o]] of Object.entries(MOVES(d))) all[d.id][k] = play(d, s, o); }
const sum = r => Object.keys(r.harm).map(k => HARM[k].name.toLowerCase()).join(', ') || (r.spoil ? `${Math.round(r.spoil[1])} t of off-spec ${PRODUCT[r.spoil[0]]} in the tank` : 'no damage');

test('Nine faults, each with a drill', () => none([...Object.keys(FAULTS).filter(f => !D.drills.some(d => d.id === f)), ...D.drills.filter(d => !FAULTS[d.id]).map(d => d.id), ...(D.drills.length === 9 ? [] : [`${D.drills.length} drills`])], 'the same nine as the build plan'));
test('A fault only breaks equipment: it never writes a reading', () => { const src = T('../engine/faults.js').split('// Damage.')[0], hit = [...src.matchAll(/\bs\.(\w+)(?:\[[^\]]*\])?\s*=[^=>]/g)].map(m => m[1]).filter(k => !['run', 'lock', 'cool', 'air', 'fx', 'foul', 'clean'].includes(k)); return none(hit.map(k => 'sets s.' + k), 'it can stop, block, foul or drift equipment, and nothing else'); });
test('The drill rules never command the plant', () => { const src = T('../screens/drills.js').split('// Plays a list of steps')[0]; return none([.../plant\.(\w+)/g[Symbol.matchAll](src)].map(m => m[1]).filter(m => !['read', 'tally', 'fail', 'events', 'harm'].includes(m)).map(m => 'calls plant.' + m), 'they start the fault, then only read'); });
for (const d of D.drills) {
  const { none: n, right: g, late, wrong } = all[d.id];
  test(`${d.name}: no response loses`, () => n.r.grade === 'lost' && (Object.keys(n.r.harm).length || n.r.spoil) ? `ok, ${sum(n.r)} after ${span(Object.values(n.r.harm)[0] ?? n.r.length - 300)}; ${n.r.alarms} alarms` : `${n.r.grade}, ${sum(n.r)}`);
  test(`${d.name}: the right response saves`, () => g.r.grade === 'saved' && g.r.points === 10 && !Object.keys(g.r.harm).length ? `ok, 10 of 10, in hand after ${span(g.r.length)}; first move ${span(g.r.firstMove)} after the fault` : `${g.r.grade} ${g.r.points}: ${g.r.score.map(s => s.text).join(' ')}`);
}
test('The same moves ten minutes late: the fast faults are lost, the slow ones saved', () => { const l = D.drills.filter(d => all[d.id].late.r.grade === 'lost').map(d => d.id), s = D.drills.filter(d => all[d.id].late.r.grade === 'saved').map(d => d.id); return l.join() === 'charge-pump,condenser,instrument-air' && s.length === 6 ? `ok, lost: ${l.join(', ')}; saved: ${s.join(', ')}` : `lost ${l}; saved ${s}`; });
test('A wrong move loses all nine', () => none(D.drills.filter(d => all[d.id].wrong.r.grade !== 'lost').map(d => `${d.id} ${all[d.id].wrong.r.grade}`), D.drills.map(d => d.wrong.name.toLowerCase()).slice(0, 3).join(', ') + ' and so on'));
test('Stopping the unit safely is neither saved nor lost', () => { const d = D.drills[0], x = play(d, [{ at: 40, set: ['HS-100', 1], say: 'Pressed the emergency stop' }]); return x.r.grade === 'down' && x.r.points > 4 && x.r.points < 8 ? `ok, emergency stop after the charge pump trip: “shut down safely”, ${x.r.points} of 10` : `${x.r.grade} ${x.r.points}`; });
test('Every score line gives a reason with a measurement in it', () => none(D.drills.flatMap(d => Object.entries(all[d.id]).flatMap(([k, x]) => x.r.score.filter(s => !(s.text?.length > 15) || /undefined|NaN|null/.test(s.text)).map(s => `${d.id} ${k}: ${s.name}`))), `${D.drills.length * 16} lines read`));
test('Every timeline holds the fault, an alarm and every move', () => none(D.drills.flatMap(d => Object.entries(all[d.id]).flatMap(([k, x]) => { const w = x.r.rows, e = []; if (!w.some(r => r.kind === 'fault' && Math.abs(r.t) < 0.01)) e.push('no fault'); if (!w.some(r => r.who === 'alarm')) e.push('no alarm'); if (!w.some(r => r.clue)) e.push('no clue marked'); if (w.some((r, i) => i && r.t < w[i - 1].t)) e.push('out of order'); if ((k === 'right') && w.filter(r => r.kind === 'operator').length !== d.right.length) e.push('moves missing'); return e.map(m => `${d.id} ${k}: ${m}`); })), '36 timelines, in order'));
test('A failed machine refuses to restart and says why', () => { const p = make(), e = []; for (const [id, t] of [['charge-pump', 'P-101.RUN'], ['reflux-pump', 'P-102.RUN'], ['condenser', 'E-107.AVAIL'], ['instrument-air', 'IA-100.AVAIL']]) { p.fail(id); if (!(p.set(t, t === 'E-107.AVAIL' ? 100 : 1).length > 20)) e.push(t); p.mend(id); if (p.set(t, t === 'E-107.AVAIL' ? 100 : 1)) e.push(t + ' still locked once mended'); } return none(e, '4 machines'); });
test('Mended, the plant comes back to normal by itself', () => { const e = [], ref = make(), W = ['TC-120', 'TC-130', 'LG-134', 'FC-131', 'FI-154', 'AI-162']; for (const id of ['desalter-water', 'stripping-steam', 'stuck-level', 'kerosene-meter', 'fouling']) { const p = make(); p.fail(id); p.step(600); p.mend(id); p.step(12 * 3600); for (const t of W) if (Math.abs(p.read(t) - ref.read(t)) > Math.abs(ref.read(t)) * 0.02 + 0.2) e.push(`${id}: ${t} ${p.read(t).toFixed(1)}`); } return none(e, '5 faults, back within 2% twelve hours later'); });
test('Oil still balances in every run', () => { const w = Math.max(...Object.values(all).flatMap(o => Object.values(o).map(x => x.worstMB))); return w < 0.1 ? `ok, worst error ${w.toExponential(1)}% in 36 runs` : w + '%'; });

// ---------- what the page shows ----------
const r2 = v => +v.toPrecision(4), pack = x => { const L = x.log, end = L.length - 1, step = Math.max(1, Math.ceil(L.length / 170)), pick = L.filter((_, i) => i % step === 0 || i === end), z = x.r.failedAt; return { t: pick.map(q => Math.round(q[0] - z)), v: x.q.def.show.map((_, j) => pick.map(q => r2(q[j + 1]))) }; };
const strip = r => ({ ...r, rows: r.rows.map(q => ({ ...q, t: Math.round(q.t) || 0 })) });
fs.writeFileSync(new URL('./fault-results.json', import.meta.url), JSON.stringify({ date: '2026-12-25', passed: out.length - bad, total: out.length, drills: Object.fromEntries(D.drills.map(d => [d.id, { none: { ...strip(all[d.id].none.r), trend: pack(all[d.id].none) }, right: { ...strip(all[d.id].right.r), trend: pack(all[d.id].right) }, ...Object.fromEntries(['late', 'wrong'].map(k => [k, { grade: all[d.id][k].r.grade, points: all[d.id][k].r.points, sum: sum(all[d.id][k].r) }])) }])) }));
if (process.argv[2]) for (const d of D.drills) for (const k of ['none', 'right']) { console.log(`\n== ${d.name}, ${k}`); for (const r of all[d.id][k].r.rows) console.log(span(Math.abs(r.t)).padStart(8), r.who.padEnd(6), r.text, r.clue ? '<- clue' : ''); }
console.log(bad ? `\n${bad} failed` : '\nAll fault checks passed'); process.exit(bad ? 1 : 0);
