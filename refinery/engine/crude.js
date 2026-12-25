// Oil properties for the 12 crude fractions. No plant knowledge in here.
// Units: K, bara, kg/h, kJ/kg. Enthalpy zero = liquid at 15 C.
export const K0 = 273.15, N = 12;
const T0 = 288.15, TAB0 = 200, TABN = 1100;

export function makeOil(d) {
  const o = { n: N, MW: d.MW, SG: d.SG, base: d.kgh, vol: d.volPct, edge: d.edgesC, Tb: d.Tb.map(t => t + K0) };
  o.total = d.kgh.reduce((a, b) => a + b, 0);
  const f0 = t => 5.92714 - 6.09648 / t - 1.28862 * Math.log(t) + 0.169347 * t ** 6;
  const f1 = t => 15.2518 - 15.6875 / t - 13.4721 * Math.log(t) + 0.43577 * t ** 6;
  // Lee-Kesler vapour pressure, shifted to pass through each normal boiling point, tabulated every 1 K
  o.tab = d.Tc.map((Tc, i) => {
    const w = d.omega[i], b = o.Tb[i] / Tc, a = new Float64Array(TABN);
    for (let k = 0; k < TABN; k++) { const t = Math.min((TAB0 + k) / Tc, 1.3); a[k] = Math.log(1.01325) + f0(t) - f0(b) + w * (f1(t) - f1(b)); }
    return a;
  });
  o.lnPs = (i, T) => { const x = Math.min(Math.max(T - TAB0, 0), TABN - 1.001), k = x | 0, a = o.tab[i]; return a[k] + (a[k + 1] - a[k]) * (x - k); };
  o.ps = (i, T) => Math.exp(o.lnPs(i, T));
  // Liquid heat capacity (Tsonopoulos), vapour heat capacity (Kesler-Lee), latent heat (Riazi)
  const c1 = [], c2 = [], v1 = [], v2 = [], v3 = [], vb = [];
  for (let i = 0; i < N; i++) {
    const Tb = o.Tb[i], sg = d.SG[i], kw = (1.8 * Tb) ** (1 / 3) / sg, a = 1.4651 + 0.2302 * kw;
    c1[i] = a * (0.306469 - 0.16734 * sg); c2[i] = a * (0.001467 - 0.000551 * sg) / 2;
    v1[i] = -1.41779 + 0.11828 * kw; v2[i] = -(6.99724 - 8.69326 * kw + 0.27715 * kw * kw) * 1e-4 / 2; v3[i] = -2.2582e-6 / 3;
    const lat = 37.32315 * Tb ** 1.14086 * sg ** 9.77089e-3 / d.MW[i];
    vb[i] = c1[i] * (Tb - T0) + c2[i] * (Tb * Tb - T0 * T0) + lat - (v1[i] * Tb + v2[i] * Tb ** 2 + v3[i] * Tb ** 3);
  }
  o.hL = (i, T) => c1[i] * (T - T0) + c2[i] * (T * T - T0 * T0);
  o.hV = (i, T) => vb[i] + v1[i] * T + v2[i] * T * T + v3[i] * T * T * T;
  // Enthalpy flow of a stream, kJ/h, from kg/h by fraction
  o.HL = (m, T) => { let s = 0; for (let i = 0; i < N; i++) s += m[i] * o.hL(i, T); return s; };
  o.HV = (m, T) => { let s = 0; for (let i = 0; i < N; i++) s += m[i] * o.hV(i, T); return s; };
  // Whole crude as a liquid, kJ/kg, and its inverse
  let A = 0, B = 0; for (let i = 0; i < N; i++) { A += d.kgh[i] * c1[i] / o.total; B += d.kgh[i] * c2[i] / o.total; }
  o.hCrude = T => A * (T - T0) + B * (T * T - T0 * T0);
  o.tCrude = h => (-A + Math.sqrt(A * A + 4 * B * (h + A * T0 + B * T0 * T0))) / (2 * B);
  o.cpCrude = T => A + 2 * B * T;
  o.crudeMol = d.kgh.map((m, i) => m / d.MW[i]);
  return o;
}

// Isothermal flash. z in kmol/h, inert = kmol/h that always stays vapour (steam). Returns kmol/h vapour by fraction.
export function flash(o, z, T, P, inert = 0, out = new Float64Array(N)) {
  let F = inert; const K = flash.K;
  for (let i = 0; i < N; i++) { F += z[i]; K[i] = Math.max(o.ps(i, T) / P, 1e-12); }   // floor stops 0/0 when cold
  if (F <= inert) { out.fill(0); return out; }
  const g = b => { let s = inert / F / b, d = -s / b; for (let i = 0; i < N; i++) { const q = K[i] - 1, r = q / (1 + b * q), y = z[i] / F * r; s += y; d -= y * r; } g.d = d; return s; };
  if (g(1) >= 0) { for (let i = 0; i < N; i++) out[i] = z[i]; return out; }
  if (!inert && g(1e-12) <= 0) { out.fill(0); return out; }
  let lo = 0, hi = 1, b = 0.5;
  for (let k = 0; k < 60; k++) {
    const v = g(b); if (v > 0) lo = b; else hi = b;
    let n = b - v / g.d; if (!(n > lo && n < hi)) n = (lo + hi) / 2;
    if (Math.abs(n - b) < 1e-11) { b = n; break; } b = n;
  }
  for (let i = 0; i < N; i++) out[i] = z[i] * K[i] * b / (1 + b * (K[i] - 1));
  return out;
}
flash.K = new Float64Array(N);

// Share of each fraction that boils below a cut temperature (C). s = how blurred the cut is, in C.
const soft = x => x > 30 ? x : x < -30 ? 0 : Math.log1p(Math.exp(x));
const sig = x => x > 30 ? 1 : x < -30 ? 0 : 1 / (1 + Math.exp(-x));
export function below(o, c, s, out = new Float64Array(N)) {
  for (let i = 0; i < N; i++) { const a = o.edge[i], b = o.edge[i + 1]; out[i] = Math.min(1, s / (b - a) * (soft((c - a) / s) - soft((c - b) / s))); }
  return out;
}
// Cut temperature that puts `want` kg/h below it, for a feed of m kg/h by fraction
export function findCut(o, m, want, s, guess, out) {
  let lo = -80, hi = 950, c = Math.min(Math.max(guess, lo), hi);
  for (let k = 0; k < 60; k++) {
    below(o, c, s, out); let v = -want, d = 1e-9;
    for (let i = 0; i < N; i++) { const a = o.edge[i], b = o.edge[i + 1]; v += m[i] * out[i]; d += m[i] * (sig((c - a) / s) - sig((c - b) / s)) / (b - a); }
    if (Math.abs(v) < 0.5) break;
    if (v > 0) hi = c; else lo = c;
    let n = c - v / d; if (!(n > lo && n < hi)) n = (lo + hi) / 2; c = n;
  }
  return c;
}
