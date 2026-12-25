// Setpoint steps on every control loop of the treating units: node tests/treating-loops.mjs. The rules are the ones in steps.js.
import fs from 'node:fs';
import { createPlant } from '../engine/plant.js';
import { stepTest, RULES } from './steps.js';
// Steps down where the loop normally sits at its top, as the feed shares do, or where up would need hydrogen that is not there
const STEPS = { 'TC-201': [-2, -8], 'FC-210': [-5, -40], 'TC-210': [2, 10], 'TC-220': [2, 10], 'FC-230': [-5, -40], 'TC-230': [2, 10], 'FC-240': [-5, -40], 'TC-240': [3, 15], 'TC-243': [-2, -10], 'PC-240': [-1, -5], 'LC-240': [5, 20], 'PC-242': [0.2, 1.5], 'PC-250': [-0.5, -3] };
const J = f => JSON.parse(fs.readFileSync(new URL(f, import.meta.url))), basis = J('../data/design-basis.json'), tags = J('../data/tags.json'), B = J('../data/tags-b.json'), info = {}; for (const g of B.groups) for (const x of g.tags) info[x.tag] = x;
const r = (x, d) => +x.toFixed(d), out = []; let bad = 0;
const missed = createPlant(basis, tags).treating.loops().filter(l => !STEPS[l]); if (missed.length) { console.log('FAIL  no step test for', missed.join()); bad++; }
for (const loop of Object.keys(STEPS)) STEPS[loop].forEach((delta, k) => {
  const p = createPlant(basis, tags); p.step(6 * 3600); const res = stepTest(p, loop, k ? 'large' : 'small', delta), u = info[loop].unit, dg = info[loop].digits ?? 1; if (!res.ok) bad++;
  const why = res.ok ? '' : [res.offset > RULES.offset && `misses setpoint by ${r(res.offset, 1)}%`, res.swing > RULES.swing && `still swinging ${r(res.swing, 1)}%`, res.settle > RULES.settle && 'settles late', res.stuck && `valve ${res.stuck}`].filter(Boolean).join(', ');
  console.log(`${res.ok ? 'PASS' : 'FAIL'}  ${loop.padEnd(7)} ${res.size.padEnd(5)} ${(delta > 0 ? '+' : '') + delta} ${u}`.padEnd(36), `overshoot ${r(res.overshoot, 1)}%, settled in ${r(res.settle / 60, 1)} min, offset ${r(res.offset, 2)}%, swing ${r(res.swing, 2)}%, valve ${r(res.out.at(-1), 1)}%`, why);
  const keep = res.t.map((t, i) => (t <= 600 ? true : t <= 1800 ? t % 10 === 0 : t % 60 === 0) || i === res.t.length - 1), pick = a => a.filter((_, i) => keep[i]), sig = v => +v.toPrecision(6);
  out.push({ loop, name: info[loop].name, unit: u, digits: dg, size: res.size, delta, sp0: r(res.sp0, 4), target: r(res.target, 4), t: pick(res.t), pv: pick(res.pv).map(sig), sp: pick(res.sp).map(sig), out: pick(res.out).map(v => r(v, 2)), overshoot: r(res.overshoot, 1), rise: res.rise, settle: res.settle, offset: r(res.offset, 2), swing: r(res.swing, 2), stuck: res.stuck, ok: res.ok, why });
});
fs.writeFileSync(new URL('./loop-results-b.json', import.meta.url), JSON.stringify({ date: '2026-12-25', rules: RULES, passed: out.length - bad, total: out.length, tests: out }));
console.log(`\n${out.length - bad} of ${out.length} step tests passed`); process.exit(bad ? 1 : 0);
