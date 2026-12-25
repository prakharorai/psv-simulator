// Plays every mission without a screen and proves every right answer in the engine: node tests/missions.mjs
import fs from 'node:fs';
import { createPlant } from '../engine/plant.js';
import { createTags, joinMap } from '../engine/tags.js';
import { drawSheet, sheetIds, tagsOn } from '../screens/drawings.js';
import { createRun } from '../screens/missions.js';
const J = f => JSON.parse(fs.readFileSync(new URL(f, import.meta.url))), TAGS = J('../data/tags.json'), basis = J('../data/design-basis.json'), M = joinMap(J('../data/plant-map.json'), TAGS), D = J('../data/drawings.json'), Q = J('../data/missions.json'), reg = createTags(TAGS);
const make = () => { const p = createPlant(basis, TAGS); p.step(1800); return p; }, P0 = make(), fails = Object.fromEntries(P0.loops().map(l => [l, P0.loop(l).fail])), on = Object.fromEntries(sheetIds(D).map(id => [id, tagsOn(drawSheet(id, D, M, TAGS, fails))])); on.table = M.lines.map(l => l.tag);
const onMap = new Set([...M.items, ...M.lines, ...M.blocks, M.unit, M.shared].map(o => o.tag));
let bad = 0; const test = (n, f) => { let e; try { e = f(); } catch (x) { e = 'Stopped: ' + x.message; } const ok = e.startsWith('ok'); if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', '', n, ' | ', ok ? e.slice(4) : e); }, none = (a, y) => a.length ? a.join('; ') : 'ok, ' + y;
const sheetOf = q => (q.sheet === 'pid' ? D.pid.map(s => s.id).find(s => on[s].includes([].concat(q.want)[0])) : q.sheet);
// a learner who does each step as asked
function play(m, plant, pick, upto = 99) {
  const run = createRun(m, reg, t => plant.read(t), plant.loops()); run.predict(pick); run.begin(); let guard = 0;
  while (run.s.phase === 'try' && run.s.step < upto && guard++ < 1e5) { const q = run.step(); if (q.do === 'tap') run.tap(q.screen, q.screen === 'map' ? reg.place(q.want) : q.want, sheetOf(q)); else if (q.do === 'taps') for (const w of q.want) run.tap(q.screen, w, D.pid.map(s => s.id).find(s => on[s].includes(w))); else { if (q.do === 'set') { const e = plant.set(q.tag + '.SP', q.to); if (e) throw new Error(e); } plant.step(60); run.tick(); } }
  return run;
}
const levels = [1, 2, 3].map(l => Q.missions.filter(m => m.level === l).length);
test('Every mission predicts, then tries, then explains', () => none(Q.missions.flatMap(m => { const e = []; if (!(m.ask?.q && m.ask.options.length >= 3 && m.ask.options[m.ask.answer])) e.push(m.id + ' has no prediction'); if (!m.steps?.length) e.push(m.id + ' has nothing to try'); if (!(m.explain?.length >= 2)) e.push(m.id + ' explains nothing'); m.ask.options.forEach((o, i) => { if (i !== m.ask.answer && !(o.why?.length > 20)) e.push(`${m.id} does not say why “${o.text}” is wrong`); }); return e; }), `${Q.missions.length} missions: ${levels.join(', ')} in levels 1, 2 and 3`));
test('Nothing can be tried before a prediction is locked in', () => none(Q.missions.filter(m => { const p = make(), r = createRun(m, reg, t => p.read(t), p.loops()); return r.begin() || r.s.phase !== 'predict' || r.tap(m.steps[0].screen, m.steps[0].want, m.steps[0].sheet); }).map(m => m.id), 'the try step stays shut until then'));
test('Everything a mission asks for is on the screen it names', () => none(Q.missions.flatMap(m => m.steps.flatMap(q => (/^tap/.test(q.do) ? [].concat(q.want).filter(w => q.screen === 'map' ? !onMap.has(reg.place(w)) : !(q.sheet === 'pid' ? D.pid.some(s => on[s.id].includes(w)) : on[q.sheet]?.includes(w))).map(w => `${m.id}: ${w} is not on ${q.sheet || q.screen}`) : q.do === 'set' && !P0.loops().includes(q.tag) ? [`${m.id}: ${q.tag} is not a loop`] : []))), `${Q.missions.reduce((a, m) => a + m.steps.length, 0)} steps`));
test('Every tag in an explanation reads a number', () => none(Q.missions.flatMap(m => [...m.explain.join(' ').matchAll(/\{([^}]+)\}/g)].map(x => x[1]).concat(m.watch || []).filter(t => { try { return !Number.isFinite(P0.read(t)); } catch { return true; } }).map(t => `${m.id}: ${t}`)), 'no empty figures'));
test('Every mission can be finished, right or wrong, and scored', () => none(Q.missions.flatMap(m => [0, 1, 2].flatMap(i => { const r = play(m, make(), i), s = r.score(); return r.s.phase === 'explain' && s.p === (i === m.ask.answer ? 1 : 0) && s.t === 1 ? [] : [`${m.id} with answer ${i + 1} ended in ${r.s.phase}`]; })), `${Q.missions.length * 3} plays`));
test('A wrong tap is noticed and does not move the mission on', () => { const m = Q.missions[0], p = make(), r = createRun(m, reg, t => p.read(t), p.loops()); r.predict(0); r.begin(); const a = r.tap('map', 'X-145'), b = r.s.step; return a === 'wrong' && b === 0 && r.tap('map', 'TK-001') === 'right' && r.s.step === 1 ? 'ok, told what was tapped, still on the same step' : `${a}, step ${b}`; });
test('Changing a second thing stops a level 3 mission until it is put back', () => { const m = Q.missions.find(x => x.id === '3-1'), p = make(), r = createRun(m, reg, t => p.read(t), p.loops()); r.predict(0); r.begin(); p.set('TC-120.SP', 365); p.set('FC-132.SP', 140); r.tick(); const a = r.s.foul.join(), stuck = r.s.step; p.set('FC-132.SP', 133.3); r.tick(); return a === 'FC-132.SP' && stuck === 0 && r.s.step === 1 ? 'ok, the change is named and the mission waits' : `foul ${a}, step ${r.s.step}`; });

// ---------- the right answers, proved in the engine ----------
const read = t => P0.read(t);
for (const m of Q.missions.filter(x => x.ask.check)) test(`${m.id} ${m.name}: the answer is what the plant does`, () => {
  const c = m.ask.check, ans = m.ask.options[m.ask.answer].text, say = (i, note) => (i === m.ask.answer ? `ok, “${ans}”: ${note}` : `the plant says “${m.ask.options[i]?.text}”: ${note}`), closest = (v, a) => a.reduce((b, x, i) => (Math.abs(x - v) < Math.abs(a[b] - v) ? i : b), 0);
  if (c.kind === 'near') return say(closest(read(c.tag), c.values), `${c.tag} reads ${read(c.tag).toFixed(1)}`);
  if (c.kind === 'share') { const v = read(c.part) / (read(c.part) + read(c.rest)); return say(closest(v, c.values), `${(v * 100).toFixed(0)}% goes back`); }
  if (c.kind === 'cooler') return say(read(c.tags[0]) < read(c.tags[1]) ? 0 : 1, c.tags.map(t => `${t} ${read(t).toFixed(0)} °C`).join(', '));
  if (c.kind === 'biggest') { const v = c.tags.map(read); return say(v.indexOf(Math.max(...v)), v.map((x, i) => `${c.tags[i]} ${x.toFixed(0)}`).join(', ')); }
  if (c.kind === 'on') return say(c.lines.indexOf(reg.get(c.tag).on), `${reg.get(c.tag).valve} is on ${reg.get(c.tag).on}`);
  if (c.kind === 'fail') return say(c.values.indexOf(fails[c.tag]), `${c.tag} fails ${fails[c.tag]}`);
  // level 3: make the change and see. Only the first change counts for the prediction
  const p = make(), stop = m.steps.findIndex(q => q.do === 'wait') + 1, tags = [...new Set([...(c.tags || [c.tag]), ...Object.keys(m.expect)])], a = Object.fromEntries(tags.map(t => [t, p.read(t)])); play(m, p, 0, stop); const d = Object.fromEntries(tags.map(t => [t, p.read(t) - a[t]]));
  const off = Object.entries(m.expect).filter(([t, w]) => Math.sign(d[t]) !== w || Math.abs(d[t]) < .5 * 10 ** -(reg.reading(t).digits ?? 1)); if (off.length) return off.map(([t]) => `${t} moved ${d[t].toFixed(2)}, against the explanation`).join('; ');
  const note = tags.map(t => `${t} ${d[t] > 0 ? '+' : ''}${d[t].toFixed(1)}`).join(', ');
  if (c.kind === 'moves') return say(Math.abs(d[c.tag]) < c.least ? 1 : d[c.tag] > 0 ? 0 : 2, note); const v = c.tags.map(t => d[t]); return say(v.indexOf(c.kind === 'falls most' ? Math.min(...v) : Math.max(...v)), note);
});
test('3-6: raising the draws with the feed puts the diesel cut back', () => { const m = Q.missions.find(x => x.id === '3-6'), p = make(), a = p.read('AI-133'), r = play(m, p, 2), [, one, two] = r.s.shots.map(s => s['AI-133']); return a - one > 10 && Math.abs(two - a) < 1 ? `ok, ${a.toFixed(0)} °C, then ${one.toFixed(0)}, then ${two.toFixed(0)}` : `${a} ${one} ${two}`; });
test('The figures quoted in words match the engine', () => { const e = [], near = (n, v, w, t) => { if (Math.abs(v - w) > t) e.push(`${n} is ${v.toFixed(1)}, text says ${w}`); }; const d = (cmds, tag) => { const p = make(), a = p.read(tag); for (const [k, v] of cmds) p.set(k, v); p.step(7200); return p.read(tag) - a; }; near('3-3 kerosene cut', d([['FC-131.SP', 73]], 'AI-132'), 10, 1); near('3-4 residue', d([['FC-132.SP', 143]], 'FI-154'), -10, 1); near('3-4 diesel cut', d([['FC-132.SP', 143]], 'AI-133'), 11, 1); near('3-6 diesel cut', d([['FC-101.SP', 700]], 'AI-133'), -13, 1); near('hottest oil', read('TI-134'), 345, 1); near('naphtha share', read('FI-150') / read('FI-101') * 100, 18, 2); near('diesel share', read('FC-132') / read('FI-101') * 100, 23, 2); near('residue share', read('FI-154') / read('FI-101') * 100, 47.5, 2); return none(e, '8 figures checked'); });
console.log(bad ? `\n${bad} failed` : '\nAll mission checks passed'); process.exit(bad ? 1 : 0);
