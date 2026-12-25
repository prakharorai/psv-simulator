// Small and large setpoint steps on every control loop: node tests/loops.mjs
// Writes tests/loop-results.json, which the control room's loop test page draws as trends.
import fs from 'node:fs';
import { createPlant } from '../engine/plant.js';
import { STEPS, stepTest, RULES } from './steps.js';
const J = f => JSON.parse(fs.readFileSync(new URL(f, import.meta.url)));
const basis = J('../data/design-basis.json'), tags = J('../data/tags.json'), info = {};
for (const g of tags.groups) for (const x of g.tags) info[x.tag] = x;
const settled = () => { const p = createPlant(basis, tags); p.step(6 * 3600); return p; };
const r = (x, d) => +x.toFixed(d), out = [];
let bad = 0;
for (const loop of Object.keys(STEPS)) STEPS[loop].forEach((delta, k) => {
  const res = stepTest(settled(), loop, k ? 'large' : 'small', delta), u = info[loop].unit, dg = info[loop].digits ?? 1;
  if (!res.ok) bad++;
  const why = res.ok ? '' : [res.offset > RULES.offset && `misses setpoint by ${r(res.offset, 1)}%`, res.swing > RULES.swing && `still swinging ${r(res.swing, 1)}%`, res.settle > RULES.settle && `settles late`, res.stuck && `valve ${res.stuck}`].filter(Boolean).join(', ');
  console.log(`${res.ok ? 'PASS' : 'FAIL'}  ${loop.padEnd(7)} ${res.size.padEnd(5)} ${(delta > 0 ? '+' : '') + delta} ${u}`.padEnd(36),
    `overshoot ${r(res.overshoot, 1)}%, settled in ${r(res.settle / 60, 1)} min, offset ${r(res.offset, 2)}%, swing ${r(res.swing, 2)}%, valve ${r(res.out[res.out.length - 1], 1)}%`, why);
  // keep every 5 s for ten minutes after the step, every 10 s to half an hour, then every minute: enough for the page to draw
  const keep = res.t.map((t, i) => t <= 600 ? true : t <= 1800 ? t % 10 === 0 : t % 60 === 0).map((k, i) => k || i === res.t.length - 1), pick = a => a.filter((_, i) => keep[i]), sig = v => +v.toPrecision(6);
  out.push({ loop, name: info[loop].name, unit: u, digits: dg, size: res.size, delta, sp0: r(res.sp0, 4), target: r(res.target, 4),
    t: pick(res.t), pv: pick(res.pv).map(sig), sp: pick(res.sp).map(sig), out: pick(res.out).map(v => r(v, 2)),
    overshoot: r(res.overshoot, 1), rise: res.rise, settle: res.settle, offset: r(res.offset, 2), swing: r(res.swing, 2), stuck: res.stuck, ok: res.ok, why });
});
fs.writeFileSync(new URL('./loop-results.json', import.meta.url), JSON.stringify({ date: '2026-12-25', rules: RULES, passed: out.length - bad, total: out.length, tests: out }));
console.log(`\n${out.length - bad} of ${out.length} step tests passed`); process.exit(bad ? 1 : 0);
