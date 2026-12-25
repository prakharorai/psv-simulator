// Setpoint step tests for every control loop. Used by tests/loops.mjs and shown on the control room's loop test page.
// Each loop gets a small and a large step up. A loop passes when it reaches its new setpoint, has stopped moving,
// and its valve is not stuck at an end stop.
export const STEPS = {
  //          small  large   unit of the step is the loop's own unit
  'FC-101': [10, 40], 'TC-120': [2, 10], 'PC-130': [0.05, 0.3], 'TC-130': [1, 6],
  'LC-140': [5, 25], 'LC-134': [5, 25], 'FC-131': [1.5, 8], 'FC-132': [3, 15],
  'FC-133': [10, 60], 'FC-135': [15, 90], 'FC-136': [0.2, 1.5], 'FC-137': [0.1, 0.8],
  'FC-110': [1.5, 10], 'LC-110': [5, 25],
};
export const BEFORE = 300, AFTER = 3 * 3600, EVERY = 5;   // seconds
export const RULES = { offset: 5, swing: 5, settle: 2 * 3600 };   // % of the step, % of the step, seconds

// plant: a settled plant. Returns trend samples and judgement.
export function stepTest(plant, loop, size, delta) {
  const t = [], pv = [], sp = [], out = [], sp0 = plant.read(loop + '.SP'), target = sp0 + delta;
  const sample = s => { t.push(s); pv.push(plant.read(loop)); sp.push(plant.read(loop + '.SP')); out.push(plant.read(loop + '.POS')); };
  for (let s = -BEFORE; s < 0; s += EVERY) { sample(s); plant.step(EVERY); }
  const err = plant.set(loop + '.SP', target); if (err) throw new Error(loop + ': ' + err);
  for (let s = 0; s <= AFTER; s += EVERY) { sample(s); plant.step(EVERY); }
  return { loop, size, delta, sp0, target, t, pv, sp, out, ...judge(t, pv, out, sp0, target) };
}
export function judge(t, pv, out, sp0, target) {
  const d = target - sp0, a = Math.abs(d), i0 = t.findIndex(x => x >= 0), end = t.length - 1, last = t[end];
  const tail = i => t[i] >= last - 1800;                          // last 30 minutes
  let lo = Infinity, hi = -Infinity, sum = 0, n = 0, peak = 0, rise = null, settle = 0, vlo = Infinity, vhi = -Infinity;
  for (let i = i0; i <= end; i++) {
    const e = (pv[i] - sp0) / d;                                  // 0 before the step, 1 at the new setpoint
    if (rise === null && e >= 0.9) rise = t[i];
    peak = Math.max(peak, e - 1);
    if (Math.abs(pv[i] - target) > RULES.offset / 100 * a) settle = t[i];
    if (tail(i)) { lo = Math.min(lo, pv[i]); hi = Math.max(hi, pv[i]); sum += pv[i]; n++; vlo = Math.min(vlo, out[i]); vhi = Math.max(vhi, out[i]); }
  }
  const final = sum / n, offset = Math.abs(final - target) / a * 100, swing = (hi - lo) / a * 100, overshoot = peak * 100;
  const stuck = vhi >= 99.9 ? 'wide open' : vlo <= 0.1 ? 'shut' : '';
  const ok = offset <= RULES.offset && swing <= RULES.swing && settle <= RULES.settle && !stuck;
  return { final, offset, swing, overshoot, rise, settle, stuck, ok };
}
