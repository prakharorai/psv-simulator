// Control loops, control valves and trips.
import { clamp } from './units.js';

// One loop with its valve. Gain is % of valve per % of range; ti in seconds; act +1 = open on high reading.
export function makeLoop(c) {
  return { ...c, goal: c.sp, ramp: 0, mode: 'auto', out: c.out, pos: c.out, int: c.out, pv: c.sp };
}
export function runLoop(L, dt, air) {
  const err = (L.pv - L.sp) / (L.hi - L.lo) * 100 * L.act;
  if (L.mode === 'auto') {
    const raw = L.int + L.kp * err, out = clamp(raw, L.min || 0, 100);
    if (raw === out || (raw - out) * err < 0) L.int += L.kp * err * dt / L.ti;   // stop winding up at the end stops
    L.out = clamp(L.int + L.kp * err, L.min || 0, 100);
  } else L.int = L.out - L.kp * err;                                             // so auto takes over without a bump
  const want = air ? L.out : L.fail === 'open' ? 100 : 0, travel = 100 * dt / L.stroke;
  L.pos += clamp(want - L.pos, -travel, travel);
}
// Furnace trip. Returns a reason, or '' when all is well.
export function furnaceTrip(s) {
  if (s.stop) return 'Emergency stop';
  if (s.feedFrac < 0.4) return 'Low crude flow';
  if (s.outC > 390) return 'High outlet temperature';
  return '';
}
