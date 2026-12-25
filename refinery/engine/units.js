// Equipment models. Each one only knows its own inputs.
export const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
export const lag = (x, to, dt, tau) => x + (to - x) * (1 - Math.exp(-dt / tau));

// Counter-current heat exchanger by effectiveness-NTU. C in MW/K. Returns MW.
export function hxDuty(UA, Ch, Cc, Th, Tc) {
  if (Ch < 1e-6 || Cc < 1e-6 || Th <= Tc) return 0;
  const lo = Math.min(Ch, Cc), r = lo / Math.max(Ch, Cc), ntu = UA / lo;
  const e = Math.abs(1 - r) < 1e-6 ? ntu / (1 + ntu) : (1 - Math.exp(-ntu * (1 - r))) / (1 - r * Math.exp(-ntu * (1 - r)));
  return e * lo * (Th - Tc);
}
// UA needed for a design duty
export function hxUA(Q, Ch, Cc, Th, Tc) {
  const lo = Math.min(Ch, Cc), r = lo / Math.max(Ch, Cc), e = Q / (lo * (Th - Tc));
  if (!(e > 0 && e < 1)) throw new Error('impossible exchanger design, effectiveness ' + e);
  return lo * (Math.abs(1 - r) < 1e-6 ? e / (1 - e) : Math.log((1 - e * r) / (1 - e)) / (1 - r));
}
// UA away from design: half the resistance on each side, both falling with flow^0.8, plus dirt
export const hxFactor = (hot, cold, foul) => 1 / (0.5 * Math.max(hot, 0.02) ** -0.8 + 0.5 * Math.max(cold, 0.02) ** -0.8 + foul);

// Crude charge pump: head curve in bar against m3/h, speed 0 to 1
export const pump = { shut: 31, bend: 6 / 662.4 ** 2, best: 690, effMax: 0.752 };
export const pumpHead = (q, n) => pump.shut * n * n - pump.bend * q * q;
export const pumpEff = q => { const x = q / pump.best; return Math.max(0.05, pump.effMax * x * (2 - x)); };
// Flow where the pump curve meets pipe friction + control valve + back pressure
export function pumpFlow(n, x, back, friction, cv) {
  const lift = pump.shut * n * n - back; if (lift <= 0 || x < 0.002) return 0;
  return Math.sqrt(lift / (pump.bend + friction + 1 / (cv * x) ** 2));
}
// Steam and water, kJ/kg, T in C
export const hSteam = t => 2501 + 1.9 * t, hWater = t => 4.2 * t;
export const psWater = t => 0.0061121 * Math.exp((18.678 - t / 234.5) * t / (257.14 + t));
