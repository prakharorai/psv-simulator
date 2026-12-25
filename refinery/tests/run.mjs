// Run with: node tests/run.mjs     Writes tests/results.json, which the page shows.
import fs from 'node:fs';
import { createPlant } from '../engine/plant.js';
import { makeOil, flash, K0 } from '../engine/crude.js';
import { dayTest, LIMIT, BALANCE, DRIFT } from './checks.js';
const J = f => JSON.parse(fs.readFileSync(new URL(f, import.meta.url)));
const basis = J('../data/design-basis.json'), tags = J('../data/tags.json');
const make = () => createPlant(basis, tags), out = [], H = 3600;
const settled = () => { const p = make(); p.step(8 * H); return p; };
const must = e => { if (e) throw new Error(e); };
function test(group, name, fn) {
  let r; try { r = fn(); } catch (e) { r = [false, 'Stopped: ' + e.message]; }
  out.push({ group, name, ok: !!r[0], note: r[1] }); console.log((r[0] ? 'PASS  ' : 'FAIL  ') + name + '  |  ' + r[1]);
}
const f = (x, d = 1) => x.toFixed(d);

// 1. the finish test
let day; { const p = make(), next = dayTest(p); while (!(day = next())); }
test('Finish test', 'Every value within ' + LIMIT + '% of the design basis after 24 hours', () => { const w = day.rows.reduce((a, b) => Math.abs(b.off) > Math.abs(a.off) ? b : a); return [day.rows.every(r => Math.abs(r.off) <= LIMIT), `${day.rows.filter(r => Math.abs(r.off) <= LIMIT).length} of ${day.rows.length}. Furthest: ${w.what}, ${f(w.off, 2)}%`]; });
test('Finish test', 'Holds steady over the last 12 hours', () => { const w = Math.max(...day.rows.map(r => r.drift)); return [w <= DRIFT, `Largest movement ${w.toExponential(1)}% (limit ${DRIFT}%)`]; });
test('Finish test', 'Mass balances to ' + BALANCE + '%', () => [day.balanceOk, `${day.balance.toExponential(1)}% after 24 hours`]);

// 2. parts
test('Oil', 'Boiled-off volume matches the 50-fraction model', () => {
  const o = makeOil(basis.crude), w = [[320, 49.2], [340, 54.3], [360, 59.1]].map(([T, t]) => { const v = flash(o, o.crudeMol, T + K0, 2.4); let s = 0; for (let i = 0; i < 12; i++) s += v[i] * o.MW[i] / o.base[i] * o.vol[i]; return [T, s, t]; });
  return [w.every(x => Math.abs(x[1] - x[2]) < 0.5), w.map(x => `${x[0]} °C: ${f(x[1])} against ${x[2]} vol%`).join(', ')];
});
test('Tags', 'Every listed tag reads a number, and none is missing from the list', () => {
  const p = settled(), listed = tags.groups.flatMap(g => g.tags.map(t => t.tag)), all = [...p.readings(), ...p.loops()];
  const bad = listed.filter(t => !Number.isFinite(p.read(t))), miss = all.filter(t => !listed.includes(t)), cm = p.commands().filter(c => !tags.commands.some(t => t.tag === c));
  return [!bad.length && !miss.length && !cm.length && new Set(listed).size === listed.length, `${listed.length} readings, ${tags.commands.length} switches` + (miss.length || cm.length || bad.length ? '; problem: ' + [...bad, ...miss, ...cm] : '')];
});
test('Commands', 'Bad commands are refused with a reason', () => { const p = make(), b = [['XX-1', 1], ['TI-120', 5], ['FC-101.SP', 'abc'], ['FC-101.SP', 5000], ['FC-101.OUT', 40], ['FC-101.SP', ''], ['P-101.RUN', NaN]]; const e = b.map(x => p.set(...x)); return [e.every(x => x.length > 5), `${e.filter(x => x).length} of ${b.length} refused`]; });
test('Commands', 'Auto to manual and back gives no bump', () => { const p = settled(); const a = p.read('TC-120'); must(p.set('TC-120.MODE', 'manual')); p.step(300); must(p.set('TC-120.MODE', 'auto')); p.step(300); const d = Math.abs(p.read('TC-120') - a); return [d < 0.2, `Furnace outlet moved ${f(d, 3)} °C`]; });
test('Commands', 'The answer does not depend on simulation speed', () => { const run = d => { const p = make(), v = []; p.set('TC-120.SP', 365); p.set('FC-131.SP', 68); for (const end of [600, 1200, 3600]) { while (p.read('TIME') * H < end - 1e-6) p.step(d); v.push(...['TC-120', 'TC-130', 'FI-130', 'LC-140', 'AI-131', 'AI-132'].map(t => p.read(t))); } return v; }; const a = run(0.5), b = run(600), w = Math.max(...a.map((x, i) => Math.abs(x - b[i]) / Math.abs(x) * 100)); return [w < 0.5, `Half-second and ten-minute steps differ by at most ${f(w, 3)}% while the plant is moving`]; });

// 3. behaviour
test('Behaviour', 'Losing 10 °C of preheat costs about 4.6 MW', () => { const p = settled(), a = [p.read('TI-120'), p.read('QI-120')]; must(p.set('E-106.FOUL', 1.5)); p.step(12 * H); const d = a[0] - p.read('TI-120'), q = (p.read('QI-120') - a[1]) / d * 10; return [Math.abs(q / 4.6 - 1) < 0.05, `${f(q, 2)} MW, measured by fouling E-106`]; });
test('Behaviour', 'Losing the condenser lifts the PSVs in about two minutes', () => { const p = settled(); p.set('E-107.AVAIL', 0); let t = 0, a = 0, ta = 0, b = 0, tb = 0; while (!p.read('PSV-130') && t < 900) { p.step(1); t++; const x = p.read('PC-130'); if (x < 1) { a = x; ta = t; } if (x < 3) { b = x; tb = t; } } const rate = (b - a) / (tb - ta) * 60; return [t > 90 && t < 180 && Math.abs(rate / 1.3 - 1) < 0.2, `${f(rate, 2)} bar a minute from 1 to 3 barg, PSVs open after ${f(t / 60)} minutes`]; });
test('Behaviour', 'A 5 °C hotter furnace boils more crude and loads the condenser', () => { const p = settled(), a = [p.read('VI-120'), p.read('QI-140')]; p.set('TC-120.SP', 365); p.step(6 * H); const b = [p.read('VI-120'), p.read('QI-140')]; return [b[0] > a[0] + 0.5 && b[1] > a[1] + 0.5, `Boiled ${f(a[0])} to ${f(b[0])} vol%, condenser ${f(a[1])} to ${f(b[1])} MW`]; });
test('Behaviour', 'Drawing more kerosene makes it heavier and its tray hotter', () => { const p = settled(), a = [p.read('AI-132'), p.read('TI-131')]; p.set('FC-131.SP', 73); p.step(6 * H); return [p.read('AI-132') > a[0] + 5 && p.read('TI-131') > a[1] + 4, `Cut ${f(a[0], 0)} to ${f(p.read('AI-132'), 0)} °C, draw ${f(a[1], 0)} to ${f(p.read('TI-131'), 0)} °C`]; });
test('Behaviour', 'Losing crude flow trips the furnace, and the trip cannot be reset early', () => { const p = settled(), a = p.read('TC-120'); p.set('P-101.RUN', 0); let t = 0, top = a; while (!p.tripReason() && t < 300) { p.step(1); t++; } p.step(300); top = p.read('TC-120'); const r = p.set('HS-120', 1); return [t < 60 && top > a + 10 && !!r, `Tripped after ${t} s on "${p.tripReason()}", outlet reached ${f(top, 0)} °C, reset refused`]; });
test('Behaviour', 'The unit can be restarted after that trip', () => { const p = settled(); p.set('P-101.RUN', 0); p.step(600); p.set('P-101.RUN', 1); p.step(120); must(p.set('HS-120', 1)); p.step(24 * H); const w = ['TC-120', 'TC-130', 'FC-132', 'FI-154', 'FI-150', 'PC-130'].map(t => [t, p.read(t), day.rows.find(r => r.tag === t)?.value ?? 104.23]).map(x => Math.abs(x[1] / x[2] - 1) * 100); return [Math.max(...w) < 0.5, `Back within ${f(Math.max(...w), 2)}% of normal a day later`]; });
test('Behaviour', 'Every control loop settles after a setpoint change', () => {
  const big = { 'FC-101': 30, 'TC-120': -5, 'PC-130': 0.1, 'TC-130': 3, 'LC-140': 10, 'LC-134': 10, 'FC-131': 3, 'FC-132': 5, 'FC-133': 20, 'FC-135': 30, 'FC-136': 0.5, 'FC-137': 0.3, 'FC-110': 5, 'LC-110': 10 }, bad = []; let n = 0;
  for (const k in big) for (const s of [1, -1]) { const p = settled(), sp = p.read(k + '.SP') + s * big[k]; must(p.set(k + '.SP', sp)); p.step(10 * H); let lo = 1e9, hi = -1e9; for (let i = 0; i < 60; i++) { p.step(60); const v = p.read(k); lo = Math.min(lo, v); hi = Math.max(hi, v); } n++; if (Math.max(Math.abs(hi - sp), Math.abs(lo - sp)) > 0.05 * Math.abs(big[k])) bad.push(`${k} ${s > 0 ? 'up' : 'down'} (${f(lo, 2)} to ${f(hi, 2)}, wanted ${f(sp, 2)})`); }
  return [!bad.length, bad.length ? 'Not settled: ' + bad.join('; ') : `${n} changes across ${n / 2} loops, none left swinging`];
});
test('Abuse', 'Random commands never break it or lose oil', () => {
  let z = 7; const rnd = () => (z = (z * 16807) % 2147483647) / 2147483647, p0 = make(), keys = [...p0.commands(), ...p0.loops().flatMap(l => [l + '.SP', l + '.MODE', l + '.OUT'])], all = tags.groups.flatMap(g => g.tags.map(t => t.tag)); let worst = 0, bad = '', cmds = 0;
  const top = { SP: { 'FC-101': 900, 'TC-120': 500, 'PC-130': 4, 'TC-130': 200 } };
  for (let r = 0; r < 60 && !bad; r++) { const p = make(); for (let c = 0; c < 12 && !bad; c++) { const k = keys[Math.floor(rnd() * keys.length)], hi = k.endsWith('.SP') ? top.SP[k.slice(0, -3)] || 100 : /FOUL/.test(k) ? 5 : /MODE|RUN|HS|IA/.test(k) ? 1 : 100; p.set(k, /MODE|RUN|HS|IA/.test(k) ? Math.round(rnd()) : rnd() * hi); cmds++; p.step(rnd() * 3 * H); for (const t of all) { const v = p.read(t); if (!Number.isFinite(v) || (/^(FC|FI|LC|LI)/.test(t) && v < -1e-6)) bad = `${t} = ${v} after ${k}`; } worst = Math.max(worst, Math.abs(p.read('MB-100'))); } }
  return [!bad && worst < BALANCE, bad || `${cmds} random commands in 60 runs. Worst mass balance error ${worst.toExponential(1)}%`];
});
test('Speed', 'Fast enough for 600 times real time', () => { const p = make(), t = process.hrtime.bigint(); p.step(6 * H); const ms = Number(process.hrtime.bigint() - t) / 1e6; return [ms / (6 * H) * 600 < 100, `${f(ms / 6 / H, 3)} ms for each simulated second, so 600 times speed uses ${f(ms / 6 / H * 60, 1)}% of one processor core`]; });

const passed = out.filter(t => t.ok).length; console.log(`\n${passed} of ${out.length} passed`);
fs.writeFileSync(new URL('./results.json', import.meta.url), JSON.stringify({ date: '2026-12-25', passed, total: out.length, tests: out }, null, 1));
if (process.argv[2]) for (const r of day.rows) console.log(r.what.padEnd(48), String(r.target).padStart(7), r.value.toFixed(2).padStart(9), r.off.toFixed(2).padStart(7) + '%');
process.exit(passed === out.length ? 0 : 1);
