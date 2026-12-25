// Checks on the control room: node tests/control-room.mjs
// Alarms, the flood count, the emergency stop, trends, speed, and the rule that colour only means something is wrong.
import fs from 'node:fs';
import { createPlant } from '../engine/plant.js';
import { createAlarms } from '../engine/alarms.js';
import { createRecorder } from '../screens/trends.js';
const T = f => fs.readFileSync(new URL(f, import.meta.url), 'utf8'), J = f => JSON.parse(T(f));
const basis = J('../data/design-basis.json'), tags = J('../data/tags.json'), AL = J('../data/alarms.json'), ROOM = J('../data/control-room.json'), H = 3600;
const make = () => createPlant(basis, tags), settled = () => { const p = make(); p.step(6 * H); return p; };
const watch = p => createAlarms(t => p.read(t), AL), run = (p, a, s) => { for (let i = 0; i < s; i++) { p.step(1); a.check(); } };
let bad = 0; const out = [];
const test = (n, f) => { let e; try { e = f(); } catch (x) { e = 'Stopped: ' + x.message; } const ok = typeof e === 'string' && e.startsWith('ok'); if (!ok) bad++; out.push({ name: n, ok, note: ok ? e.slice(4) : e }); console.log(ok ? 'PASS' : 'FAIL', '', n, ' | ', ok ? e.slice(4) : e); };
const none = (a, y) => a.length ? a.join('; ') : 'ok, ' + y;

// ---------- the alarm list itself ----------
test('Every alarm reads a real tag and says what to do', () => { const p = make(); return none(AL.alarms.flatMap(a => { const e = []; try { if (!Number.isFinite(p.read(a.tag))) e.push(a.tag + ' is not a number'); } catch { e.push(a.tag + ' does not exist'); } if (!AL.kinds[a.kind]) e.push(`${a.tag}: no kind ${a.kind}`); if (!['ON', 'OFF'].includes(a.kind) && !Number.isFinite(a.limit)) e.push(a.tag + ' has no limit'); if (![1, 2, 3].includes(a.pri)) e.push(a.tag + ' priority'); if (!(a.text?.length > 8 && a.act?.length > 8)) e.push(a.tag + ' needs text and an action'); return e; }), `${AL.alarms.length} alarms: ${[1, 2, 3].map(p => `${AL.alarms.filter(a => a.pri === p).length} ${AL.priorities[p].name.toLowerCase()}`).join(', ')}`); });
test('High limits sit above low limits, and normal running is inside them all', () => { const p = settled(), e = []; for (const t of new Set(AL.alarms.map(a => a.tag))) { const l = AL.alarms.filter(a => a.tag === t), v = p.read(t), hi = l.filter(a => a.kind[0] === 'H'), lo = l.filter(a => a.kind[0] === 'L'); for (const a of hi) if (v >= a.limit) e.push(`${t} ${a.kind} ${a.limit} not above ${v.toFixed(2)}`); for (const a of lo) if (v <= a.limit) e.push(`${t} ${a.kind} ${a.limit} not below ${v.toFixed(2)}`); const h = l.find(a => a.kind === 'H'), hh = l.find(a => a.kind === 'HH'), L = l.find(a => a.kind === 'L'), LL = l.find(a => a.kind === 'LL'); if (h && hh && hh.limit <= h.limit) e.push(t + ' HH below H'); if (L && LL && LL.limit >= L.limit) e.push(t + ' LL above L'); } return none(e, 'every limit has room either side of normal'); });
test('A day of normal running raises no alarm', () => { const p = settled(), a = watch(p); run(p, a, 24 * H); return a.journal().length ? a.journal().map(e => e.id).join(', ') : 'ok, 24 simulated hours, none raised'; });

// ---------- how one alarm behaves, on a made-up reading ----------
test('Delay, deadband and acknowledgement work as written', () => {
  let t = 0, v = 50; const read = g => g === 'TIME' ? t / 3600 : v, a = createAlarms(read, { flood: AL.flood, alarms: [{ tag: 'X', kind: 'H', limit: 80, db: 2, delay: 10, pri: 2, text: 'test', act: 'test' }] }), at = s => { t = s; a.check(); }, e = [];
  v = 85; for (let s = 1; s <= 8; s++) at(s); v = 50; at(9); if (a.list().length) e.push('raised before its delay');
  v = 85; for (let s = 10; s <= 21; s++) at(s); if (a.list()[0]?.state !== 'new') e.push('not raised after its delay');
  v = 79; at(22); if (!a.state('X H').active) e.push('cleared inside the deadband'); v = 77.9; at(23); if (a.state('X H').active) e.push('did not clear below the deadband');
  if (a.list()[0]?.state !== 'cleared, not acknowledged') e.push('vanished before acknowledgement'); a.ack('X H'); if (a.list().length) e.push('still listed after acknowledgement');
  v = 85; for (let s = 24; s <= 40; s++) at(s); a.ack('X H'); if (a.list()[0]?.state !== 'acknowledged') e.push('acknowledged alarm not kept while active');
  return none(e, 'raised after 10 s, cleared 2 below the limit, kept until acknowledged');
});
test('Ten alarms in ten minutes is not a flood; eleven is', () => {
  let t = 0; const on = new Set(), read = g => g === 'TIME' ? t / 3600 : on.has(g) ? 1 : 0;
  const a = createAlarms(read, { flood: AL.flood, alarms: Array.from({ length: 12 }, (_, i) => ({ tag: 'S' + i, kind: 'ON', pri: 3, text: 'test ' + i, act: 'test' })) }), e = [];
  for (let i = 0; i < 10; i++) { t = 50 * i; on.add('S' + i); a.check(); } if (a.flood()) e.push('flood at 10');
  t = 560; on.add('S10'); a.check(); if (!a.flood()) e.push('no flood at 11'); if (a.rate() !== 11) e.push('rate ' + a.rate());
  t = 601; a.check(); if (a.flood()) e.push('flood did not end when the first alarm aged past 10 minutes');
  return none(e, `flood starts at the 11th alarm inside ${AL.flood.window / 60} minutes and ends when the count falls back to 10`);
});

// ---------- real upsets ----------
const upset = (name, cmds, secs) => { const p = settled(), a = watch(p); for (const [k, v] of cmds) p.set(k, v); run(p, a, secs); return [p, a]; };
test('A single pump trip is not a flood', () => { const [, a] = upset('reflux', [['P-102.RUN', 0]], 900); return a.peak() <= AL.flood.count ? `ok, reflux pump trip: ${a.peak()} alarms in 10 minutes at most, first "${a.journal()[0].text}"` : `${a.peak()} alarms`; });
test('Emergency stop raises a flood, with its own alarm first', () => { const [p, a] = upset('esd', [['HS-100', 1]], 1200), j = a.journal(), f = j.find(e => e.type === 'flood'); return j[0]?.id === 'HS-100 ON' && f && p.read('FC-101') < 1 && p.tripReason() ? `ok, ${a.peak()} alarms within 10 minutes; flood declared after ${Math.round(f.t - 6 * H)} s; feed stopped and furnace tripped` : `first ${j[0]?.id}, flood ${!!f}, feed ${p.read('FC-101')}`; });
test('Instrument air failure is a flood', () => { const [, a] = upset('air', [['IA-100.AVAIL', 0]], 900); return a.journal().some(e => e.type === 'flood') ? `ok, ${a.peak()} alarms within 10 minutes` : `${a.peak()} alarms, no flood`; });
test('After an emergency stop the unit restarts and every alarm clears', () => {
  const p = settled(), a = watch(p), ref = ['TC-120', 'TC-130', 'FC-132', 'FI-154', 'PC-130', 'LC-134', 'LC-140'].map(t => [t, p.read(t)]);
  p.set('HS-100', 1); run(p, a, 900); if (!p.set('HS-120', 1)) return 'trip reset allowed while stopped';
  p.set('HS-100', 0); run(p, a, 120); const r = p.set('HS-120', 1); if (r) return 'reset refused: ' + r;
  run(p, a, 24 * H); const worst = Math.max(...ref.map(([t, v]) => Math.abs(p.read(t) / v - 1) * 100)), left = a.list().filter(x => x.active).map(x => x.id);
  return worst < 0.5 && !left.length ? `ok, back within ${worst.toFixed(2)}% of normal a day later, no alarm still active` : `off by ${worst.toFixed(2)}%, still active: ${left.join(', ')}`;
});

// ---------- trends ----------
test('Trends keep two hours by the second and two days by the minute', () => {
  const p = make(), rec = createRecorder(t => p.read(t), ['TC-120', 'FC-101']), e = []; for (let i = 0; i < 3 * H; i++) { p.step(1); rec.record(); }
  const now = p.read('TIME') * H, f = rec.get('TC-120', now - 600, now), c = rec.get('TC-120', now - 3 * H, now);
  if (f.t.length < 590 || f.t[1] - f.t[0] > 1.01) e.push(`10 minutes gave ${f.t.length} samples`); if (c.t.length < 170 || c.t[1] - c.t[0] < 59) e.push(`3 hours gave ${c.t.length} samples`); if (Math.abs(f.v.at(-1) - p.read('TC-120')) > 1e-3) e.push('last sample is not the latest value');
  return none(e, `10 minutes: ${f.t.length} samples a second apart; 3 hours: ${c.t.length} samples a minute apart`);
});
test('Fast enough for 600 times real time with alarms and trends', () => {
  const p = settled(), a = watch(p), rt = [...p.readings().filter(t => t !== 'TIME'), ...p.loops().flatMap(l => [l, l + '.SP', l + '.POS'])], rec = createRecorder(t => p.read(t), rt), n = 3600, t0 = process.hrtime.bigint();
  for (let i = 0; i < n; i++) { p.step(1); a.check(); rec.record(); } const ms = Number(process.hrtime.bigint() - t0) / 1e6 / n, load = ms * 600 / 10;
  return load < 25 ? `ok, ${ms.toFixed(3)} ms a simulated second with ${AL.alarms.length} alarms and ${rt.length} trended values: ${load.toFixed(1)}% of one core at 600×` : `${load.toFixed(1)}% of a core`;
});

// ---------- the page ----------
const js = T('../screens/control-room.js').replace(/\/\/.*$/gm, ''), html = T('../screens/control-room.html'), tr = T('../screens/trends.js');
test('The control room changes the plant only through logged commands', () => {
  const calls = [...js.matchAll(/plant\.(\w+)\(/g)].map(m => m[1]), extra = [...new Set(calls)].filter(c => !['read', 'set', 'step', 'loops', 'pumps', 'standbys', 'loop', 'tripReason', 'fail', 'mend', 'failed'].includes(c));
  const sets = [...js.matchAll(/plant\.set\([^;]*;([^\n]{0,160})/g)], unlogged = sets.filter(m => !/alarms\.log|return e/.test(m[0] + m[1]));
  const steps = [...js.matchAll(/plant\.step\(/g)].length;
  return none([...extra.map(c => 'calls plant.' + c), ...(sets.length !== 1 ? [`${sets.length} places set tags`] : []), ...((js.match(/plant\.(fail|mend)\(/g) || []).length !== 2 || !/plant\.fail\(f\.id\); alarms\.log/.test(js) ? ['a trainer fault is not logged'] : []), ...unlogged.map(() => 'a change is not logged'), ...(steps !== 1 ? ['steps the plant in more than one place'] : [])], 'operator commands go through one place and trainer faults through another, both logged');
});
test('Grey screens: colour only for alarms, trips, floods and failed tests', () => {
  const css = html.split('<script>')[0] + js + tr, alarmLines = css.split('\n').filter(l => /--p[123]:/.test(l)).join('\n');
  const lit = [...css.matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})\b/gi)].map(m => m[0]).filter(c => !alarmLines.includes(c));
  const rgb = h => h.length === 4 ? [1, 2, 3].map(i => parseInt(h[i] + h[i], 16)) : [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const coloured = [...new Set(lit)].filter(c => { const [r, g, b] = rgb(c); return Math.max(r, g, b) - Math.min(r, g, b) > 6; });
  const named = [...css.matchAll(/:\s*(red|green|blue|orange|yellow|lime|teal|navy|purple)\b/g)].map(m => m[1]);
  const uses = [...(html.split('<script>')[0]).matchAll(/([^{}]+)\{[^}]*var\(--p[123]\)/g)].map(m => m[1].trim().split('\n').pop());
  const ok = /pri|ptr|flood|stopband|esd\.held|trip|fail/; const strays = uses.filter(s => !ok.test(s));
  return none([...coloured.map(c => 'colour ' + c), ...named.map(c => 'named colour ' + c), ...strays.map(s => 'alarm colour used by ' + s)], `${new Set(lit).size} colours in the page, all grey; alarm colours used only by ${new Set(uses.map(u => u.match(ok)?.[0])).size} alarm, trip and flood elements`);
});
test('Every loop is on the overview and has a faceplate', () => { const p = make(), miss = p.loops().filter(l => !new RegExp(`vbox\\('${l}'|\\['${l}', \\d+\\]`).test(js) || !new RegExp(`valve\\('${l}'`).test(js)); return none(miss.map(l => l + ' missing from the overview'), `${p.loops().length} loops, each with a value box and a valve`); });
test('Every trend and indicator tag exists', () => { const p = make(), all = [...ROOM.kpis, ...ROOM.trends.flatMap(g => g.tags), ...Object.keys(ROOM.ranges)], miss = all.filter(t => { try { return !Number.isFinite(p.read(t)); } catch { return true; } }); return none(miss, `${new Set(all).size} tags`); });

// ---------- Phase 3 finish test ----------
test('Finish: a 5 °C hotter furnace boils more crude and loads the condenser', () => { const p = settled(), a = [p.read('VI-120'), p.read('QI-140')]; p.set('TC-120.SP', 365); p.step(6 * H); const b = [p.read('VI-120'), p.read('QI-140')]; return b[0] > a[0] + 0.5 && b[1] > a[1] + 0.5 ? `ok, boiled ${a[0].toFixed(1)} to ${b[0].toFixed(1)} vol%, condenser ${a[1].toFixed(1)} to ${b[1].toFixed(1)} MW` : 'no change'; });
test('Finish: no loop swings endlessly after a small or large setpoint change', () => { const r = J('./loop-results.json'), f = r.tests.filter(t => !t.ok); return f.length ? f.map(t => `${t.loop} ${t.size}: ${t.why}`).join('; ') : `ok, ${r.passed} of ${r.total} step tests passed (npm run test:loops reruns them); worst overshoot ${Math.max(...r.tests.map(t => t.overshoot))}%, slowest ${Math.round(Math.max(...r.tests.map(t => t.settle)) / 60)} min`; });

fs.writeFileSync(new URL('./control-room-results.json', import.meta.url), JSON.stringify({ date: '2026-12-25', passed: out.length - bad, total: out.length, tests: out }, null, 1));
console.log(bad ? `\n${bad} failed` : '\nAll control room checks passed'); process.exit(bad ? 1 : 0);
