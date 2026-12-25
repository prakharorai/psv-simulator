// Equipment that can be given another size: what sizes there are, and what a size does to the plant.
// The seven sums below are the same ones your simulators use, so a size means the same thing in both. Knows nothing about drawing.
const lim = (x, a, b) => (x < a ? a : x > b ? b : x);

// ---------- pipes: outside diameter less two walls, standard schedule, mm. Colebrook friction, Crane fittings ----------
export const NPS = [4, 6, 8, 10, 12, 14, 16, 18, 20, 24, 30, 36, 42, 48], BORE = { 4: 102.26, 6: 154.08, 8: 202.74, 10: 254.46, 12: 304.74, 14: 336.54, 16: 387.34, 18: 437.94, 20: 488.94, 24: 590.94, 30: 742.94, 36: 894.94, 42: 1047.94, 48: 1199.94 };
export const ROUTE = { 'S-02': { L: 320, elb: 14, gate: 3, chk: 1 }, 'S-11': { L: 60, elb: 4, gate: 0, chk: 0 } };            // straight metres, long elbows, gate valves, check valves
const colebrook = (Re, e) => { let x = 8; for (let i = 0; i < 30; i++) x = -2 * Math.log10(e / 3.7 + 2.51 * x / Re); return 1 / (x * x); };
export function pipeDrop(line, nps, kgh, rho, mu) {              // bar and m/s
  const r = ROUTE[line], D = BORE[nps] / 1000, g = kgh / 3600 / (Math.PI / 4 * D * D), v = g / rho; if (g < 1e-6) return { dp: 0, v: 0 }; const Re = g * D / (mu / 1000), f = Re < 2100 ? 64 / Re : colebrook(Re, 0.046 / BORE[nps]), fT = 0.25 / Math.log10(0.0457 / BORE[nps] / 3.7) ** 2;
  return { dp: (f * r.L / D + fT * (14 * r.elb + 8 * r.gate + 100 * r.chk)) * rho * v * v / 2e5, v };
}

// ---------- E-101: Gnielinski inside 3/4 inch tubes, Kern outside, 25.4 mm triangular pitch, one counter-current shell ----------
const DO = 0.01905, DI = 0.01483, PT = 0.0254, DE = 0.01829, KW = 50;
const fall = (a, b, ta, tb) => { const k = Math.log(a / b) / (1 / (ta + 273.15) - 1 / (tb + 273.15)); return t => a * Math.exp(k * (1 / (t + 273.15) - 1 / (ta + 273.15))); };
export const CRUDE = { rho: t => 885 - 0.7 * t, mu: fall(7, 0.5, 30, 250), k: t => 0.137 - 0.0001 * t }, DIESEL = { rho: t => 870 - 0.7 * t, mu: fall(4, 0.25, 40, 268), k: t => 0.135 - 0.0001 * t };
export const DIRT = { crude: 3, hot: 2 };                          // dirt allowed for in the design, m2K/W x 0.0001
export function rate(z, d, dirt = 0) {                             // z: tubes N, length L in m, baffles B in mm. d: Thi, Fh, Tci, Fc in t/h, cph, cpc
  const wh = d.Fh / 3.6, wc = d.Fc / 3.6, A = z.N * Math.PI * DO * z.L, Ds = 0.0308 * Math.sqrt(z.N), rat = DO / DI, rfi = DIRT.crude * 1e-4, rfo = DIRT.hot * 1e-4 + dirt, di = DI - 2 * Math.min(rfi * 1.5, 0.003), at = z.N * Math.PI / 4 * di * di;
  let Tho = (d.Thi + d.Tci) / 2, Tco = d.Tci + 0.2 * (d.Thi - d.Tci), Tw = (d.Thi + d.Tci) / 2, o;
  for (let i = 0; i < 40; i++) {
    const Th = (d.Thi + Tho) / 2, Tc = (d.Tci + Tco) / 2; let h, dpt, vt, hs, dps;
    { const mu = CRUDE.mu(Tc) / 1000, rho = CRUDE.rho(Tc), k = CRUDE.k(Tc), Re = wc / at * di / mu, Pr = d.cpc * 1000 * mu / k, phi = lim((mu / (CRUDE.mu(Tw) / 1000)) ** 0.14, 0.5, 1.5), lam = Math.max(3.66, 1.86 * (Re * Pr * di / z.L) ** (1 / 3)) * phi, turb = R => { const F = (0.79 * Math.log(R) - 1.64) ** -2 / 8; return F * (R - 1000) * Pr / (1 + 12.7 * Math.sqrt(F) * (Pr ** (2 / 3) - 1)) * phi; };
      const Nu = Re < 2300 ? lam : Re > 4000 ? turb(Re) : lam + (turb(4000) - lam) * (Re - 2300) / 1700, a = (2.457 * Math.log(1 / ((7 / Re) ** 0.9 + 0.27 * 4.6e-5 / di))) ** 16, b = (37530 / Re) ** 16, f = 8 * ((8 / Re) ** 12 + 1 / (a + b) ** 1.5) ** (1 / 12); vt = wc / (rho * at); h = Nu * k / di; dpt = (f * z.L / di / phi + 2.5) * rho * vt * vt / 2e5; }
    { const mu = DIESEL.mu(Th) / 1000, rho = DIESEL.rho(Th), k = DIESEL.k(Th), B = z.B / 1000, Gs = wh / (Ds * B * (PT - DO) / PT), Re = Gs * DE / mu, Pr = d.cph * 1000 * mu / k, phi = lim((mu / (DIESEL.mu(Tw) / 1000)) ** 0.14, 0.5, 1.5), f = Re > 400 ? Math.exp(0.576 - 0.19 * Math.log(Re)) : Math.exp(0.576 - 0.19 * Math.log(400)) * (400 / Re) ** 0.8; hs = 0.36 * Re ** 0.55 * Pr ** (1 / 3) * phi * k / DE; dps = f * Gs * Gs * Ds * (z.L / B) / (2 * rho * DE * phi) / 1e5; }
    const R = 1 / hs + rfo + DO * Math.log(DO / DI) / (2 * KW) + rfi * rat + rat / h, U = 1 / R, Cc = wc * d.cpc, Ch = wh * d.cph, lo = Math.min(Cc, Ch), r = lo / Math.max(Cc, Ch), n = U * A / 1000 / lo, e = Math.abs(1 - r) < 1e-4 ? n / (1 + n) : (1 - Math.exp(-n * (1 - r))) / (1 - r * Math.exp(-n * (1 - r))), Q = e * lo * (d.Thi - d.Tci), a = d.Thi - Q / Ch, b = d.Tci + Q / Cc, done = Math.abs(a - Tho) + Math.abs(b - Tco) < 1e-4;
    Tho += (a - Tho) * 0.7; Tco += (b - Tco) * 0.7; Tw += (Th - 1 / hs / R * (Th - Tc) - Tw) * 0.7; o = { U, A, UA: U * A / 1e6, Q: Q / 1000, Tho, Tco, dpt, dps, vt, Ds }; if (done && i > 4) break;
  }
  return o;
}

// ---------- the off-gas compressor: how much more or less gas one cylinder takes at another suction pressure, bara. 1 at the design point ----------
// Denser gas fills it with more, and a lower pressure ratio leaves less gas behind in the 12% clearance. At 1.6 times design the motor gives no more
const HEADER = 6, SUCTION = 1.3, fills = p => 1 - 0.12 * ((HEADER / p) ** (1 / 1.1) - 1);
export const swallow = p => Math.min(1.6, Math.max(0, p / SUCTION * fills(p) / fills(SUCTION)));

// ---------- relief valves: API 526 letters, effective area in mm2 ----------
export const ORIFICE = { D: 71, E: 126, F: 198, G: 325, H: 506, J: 830, K: 1186, L: 1841, M: 2323, N: 2800, P: 4116, Q: 7129, R: 10323, T: 16774 };
export const reliefArea = z => z.n * ORIFICE[z.letter];

// ---------- breather valve on the diesel tank. Pressures in mbar gauge, flows in m3/h of air ----------
export const TANK = { V: 20000, D: 40, H: 15.9, roofV: 520, pDes: 20, vDes: 6, burst: 35, collapse: 10, setP: 10, setV: 3 };
export const SEATS = [100, 150, 200, 250, 300];
export const coldRain = 6.5 * TANK.V ** 0.7;                        // API 2000 inbreathing when cold rain hits a hot tank, below 42 degrees latitude
const through = (cda, dp) => cda * Math.sqrt(2 * Math.max(dp, 0) * 100 / 1.2) * 3600, lift = (dp, set) => lim(0.06 + 0.94 * (dp - set) / (0.8 * set), 0.03, 1);
// t: p, out and inn (how far each pallet is lifted), rain (m3/h the shrinking vapour asks for). q: liquid coming in, m3/h. gas: m3 of vapour space
export function breathe(t, z, q, gas, raining, dt) {
  const cda = z.n * 0.6 * Math.PI / 4 * (z.dn / 1000) ** 2, n = Math.ceil(dt / 0.1), h = dt / n;
  for (let i = 0; i < n; i++) {
    t.rain += ((raining ? coldRain : 0) - t.rain) * Math.min(1, h / 4);
    t.openP = t.p >= TANK.setP || (t.openP && t.p >= 0.93 * TANK.setP); t.openV = -t.p >= TANK.setV || (t.openV && -t.p >= 0.93 * TANK.setV);
    t.out += ((t.openP ? lift(t.p, TANK.setP) : 0) - t.out) * Math.min(1, h / 0.4); t.inn += ((t.openV ? lift(-t.p, TANK.setV) : 0) - t.inn) * Math.min(1, h / 0.4);
    t.qOut = t.out * through(cda, t.p); t.qIn = t.inn * through(cda, -t.p); t.p += (1013.25 + t.p) / gas * (q - t.rain + t.qIn - t.qOut) / 3600 * h;
    if (t.p < -TANK.collapse || t.p > TANK.burst) return t.p < 0 ? 'in' : 'out';
  }
  return '';
}

// ---------- the seven things that can be resized. bulk is how big a choice is in one number: mm, m2 or inches ----------
const whole = (x, a, b) => Number.isInteger(x) && x >= a && x <= b, num = (x, a, b) => Number.isFinite(x) && x >= a && x <= b, ok = (t, e) => (t ? '' : e);
export const MOTOR = 710;                                            // kW, the charge pump's motor
export const SIZED = {
  'P-101': { machine: 'pump', base: { dia: 480 }, check: z => ok(num(z.dia, 400, 520), 'The casing takes an impeller of 400 to 520 mm'), say: z => `${z.dia} mm impeller`, bulk: z => z.dia },
  'C-101': { machine: 'compressor', base: { bore: 650 }, check: z => ok(num(z.bore, 350, 900), 'The cylinder can be 350 to 900 mm'), say: z => `${z.bore} mm cylinder`, bulk: z => z.bore },
  'E-101': { machine: 'exchanger', base: { N: 540, L: 4.3, B: 300 }, check: z => ok(num(z.N, 200, 1200) && num(z.L, 2, 8) && num(z.B, 100, 800), 'E-101 can have 200 to 1,200 tubes, 2 to 8 m long, with baffles 100 to 800 mm apart'), say: z => `${z.N} tubes × ${+z.L.toFixed(1)} m, baffles ${z.B} mm`, bulk: z => z.N * Math.PI * DO * z.L },
  'PSV-130': { machine: 'psv', base: { n: 4, letter: 'T' }, check: z => ok(whole(z.n, 1, 6) && ORIFICE[z.letter], 'Choose one to six valves with an API letter from D to T'), say: z => `${z.n} × ${z.letter}, ${reliefArea(z).toLocaleString('en-US')} mm²`, bulk: reliefArea },
  'BV-163': { machine: 'breather-valve', base: { n: 2, dn: 300 }, check: z => ok(whole(z.n, 1, 6) && SEATS.includes(z.dn), 'Choose one to six valves, DN100 to DN300'), say: z => `${z.n} × DN${z.dn}`, bulk: z => z.n * z.dn ** 2 },
  'S-02': { machine: 'line-sizing', base: { nps: 14 }, check: z => ok(NPS.includes(z.nps) && z.nps >= 4 && z.nps <= 24, 'S-02 can be 4 to 24 inch'), say: z => `${z.nps} inch pipe`, bulk: z => z.nps },
  'C-250': { area: 'B', machine: 'hydrogen-compressor', base: { bore: 330 }, check: z => ok(num(z.bore, 200, 450), 'The cylinder can be 200 to 450 mm'), say: z => `${z.bore} mm cylinder`, bulk: z => z.bore },
  'PSV-240': { area: 'B', machine: 'blowby-psv', base: { n: 1, letter: 'Q' }, check: z => ok(whole(z.n, 1, 4) && ORIFICE[z.letter], 'Choose one to four valves with an API letter from D to T'), say: z => `${z.n} × ${z.letter}, ${reliefArea(z).toLocaleString('en-US')} mm²`, bulk: reliefArea },
  'S-11': { machine: 'line-sizing', base: { nps: 36 }, check: z => ok(NPS.includes(z.nps) && z.nps >= 12, 'S-11 can be 12 to 48 inch'), say: z => `${z.nps} inch pipe`, bulk: z => z.nps },
};
// area 'B' marks the ones in the treating units, which treating.js looks after
export const AS_BUILT = () => Object.fromEntries(Object.entries(SIZED).filter(([, d]) => !d.area).map(([t, d]) => [t, { ...d.base }]));
// What the sizes do to the plant. Every number here is 1 or 0 for the plant as built, so nothing changes until a size does.
// d holds the design point: E101 for rate(), crude and top as { kgh, rho, mu }, feed in m3/h
export function effects(z, d) {
  const b = AS_BUILT(), same = t => JSON.stringify(z[t]) === JSON.stringify(b[t]), e = { pump: z['P-101'].dia / b['P-101'].dia, comp: (z['C-101'].bore / b['C-101'].bore) ** 2, ua: 1, fr: 0, psv: reliefArea(z['PSV-130']) / reliefArea(b['PSV-130']), top: 0 };
  if (!same('E-101')) { const n = rate(z['E-101'], d.E101), o = rate(b['E-101'], d.E101); e.ua = n.UA / o.UA; e.fr += (n.dpt - o.dpt) / d.feed ** 2; }
  if (!same('S-02')) { const f = t => pipeDrop('S-02', t.nps, d.crude.kgh, d.crude.rho, d.crude.mu).dp; e.fr += (f(z['S-02']) - f(b['S-02'])) / d.feed ** 2; }
  if (!same('S-11')) { const f = t => pipeDrop('S-11', t.nps, d.top.kgh, d.top.rho, d.top.mu).dp; e.top = f(z['S-11']) - f(b['S-11']); }
  return e;
}
