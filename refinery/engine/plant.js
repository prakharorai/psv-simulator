// The crude unit: joins the equipment into one flowsheet and steps it through time.
// Knows nothing about drawing. Screens use start, step, set and read only.
import { K0, N, makeOil, flash, below, findCut } from './crude.js';
import { clamp, lag, hxDuty, hxUA, hxFactor, pumpHead, pumpEff, pumpFlow, pump, hSteam, hWater, psWater } from './units.js';
import { makeLoop, runLoop, furnaceTrip } from './controls.js';
import { FAULTS, FACTS, runFaults } from './faults.js';
import { SIZED, AS_BUILT, TANK, MOTOR, effects, rate, swallow, pipeDrop, reliefArea, breathe, coldRain, CRUDE, DIRT } from './sizes.js';
import { createTreating } from './treating.js';

const MW = 3.6e6;                       // kJ/h in one MW
const ATM = 1.01325, GASV = 1069;       // bara; m3 of vapour space in the column
const BLUR = 8;                         // C, how blurred the product cuts are
const FUEL_LHV = 47000;                 // kJ/kg
const GASMW = 30;                         // dissolved light gas (methane and ethane) that never condenses
const FIRE = 75, NAPMAX = 125000;           // MW of fuel the burners can take; kg/h the naphtha pump can move
const COKE = 492;                         // C of tube metal above which coke forms
const HX = ['E101', 'E102', 'E103', 'E104', 'E105', 'E106'];

export function createPlant(basis, tagList) {
  const o = makeOil(basis.crude), D = { ...basis.design }, mfr = o.base.map(m => m / o.total);
  const rhoFeed = o.total / D.feedM3h, sum = a => { let s = 0; for (let i = 0; i < N; i++) s += a[i]; return s; };
  const mol = m => { let s = 0; for (let i = 0; i < N; i++) s += m[i] / o.MW[i]; return s; };
  const vec = () => new Float64Array(N);
  D.feedKgh = o.total;
  let s, L, k, err = '';                   // state, loops, last refused command

  // ---------- helpers used by both the design sums and the time step ----------
  const vap = vec(), zc = vec();
  const mixH = (T, P) => {              // kJ/kg of crude at T (K), P; leaves vapour kmol per kg in vap
    flash(o, o.crudeMol, T, P, 0, vap); let h = 0;
    for (let i = 0; i < N; i++) { const v = vap[i] * o.MW[i]; h += v * o.hV(i, T) + (o.base[i] - v) * o.hL(i, T); }
    return h / o.total;
  };
  const massFrac = v => { let m = 0; for (let i = 0; i < N; i++) m += v[i] * o.MW[i]; return m / o.total; };
  const volFrac = v => { let m = 0; for (let i = 0; i < N; i++) m += v[i] * o.MW[i] / o.base[i] * o.vol[i]; return m; };
  function stripped(TK, P, steam, k) {  // kg/kg crude lifted out of the flash liquid by bottom steam
    let l = 0, m = 0; for (let i = 0; i < N; i++) l += o.crudeMol[i] - vap[i];
    for (let i = 0; i < N; i++) { const S = k * o.ps(i, TK) / P * steam / 18.02 / l; m += (o.crudeMol[i] - vap[i]) * S / (1 + S) * o.MW[i]; }
    return m / o.total;
  }
  function dewK(m, steam, P, T) {       // dew point of a vapour, K
    let n = 0; for (let i = 0; i < N; i++) n += m[i] / o.MW[i]; if (n < 1e-6) return T;
    for (let k = 0; k < 40; k++) {
      let a = 0, b = 0; for (let i = 0; i < N; i++) { const x = m[i] / o.MW[i]; a += x / o.ps(i, T); b += x / o.ps(i, T + 1); }
      const c = P / (n + steam), f = Math.log(a * c), g = Math.log(b * c) - f, dT = clamp(-f / g, -25, 25); T = clamp(T + dT, 230, 800);
      if (Math.abs(dT) < 1e-4) break;
    } return T;
  }
  const drawK = (Tb, p) => (Tb + K0) / (1 - Math.log(Math.max(p, 0.02) / ATM) / 10.6);

  // ---------- size the equipment so the design point is met ----------
  const C = {};
  (function design() {
    const m = o.total, a = vec(), b = vec(), c = vec(), base = o.base;
    const h1 = mixH(D.furnaceOutC + K0, D.furnaceOutBara), h0 = o.hCrude(D.furnaceInC + K0);
    C.Q0 = m * (h1 - h0) / MW;
    let T = D.furnaceOutC + K0; for (let k = 0; k < 50; k++) T += (h1 - mixH(T, D.flashBara)) / 4.5;
    C.flashK = T; mixH(T, D.flashBara); const vm = massFrac(vap) * m;
    let lo = 0.01, hi = 50; const want = 0.045;                      // about 4 vol% of crude
    for (let k = 0; k < 60; k++) { const x = (lo + hi) / 2; if (stripped(T, D.flashBara, D.bottomSteamKgh, x) > want) hi = x; else lo = x; }
    C.kStrip = lo; C.strip0 = want; C.over0 = vm + want * m - D.overheadKgh - D.keroseneKgh - D.dieselKgh;
    C.cut1 = findCut(o, base, D.overheadKgh, BLUR, 165, a);
    C.cut2 = findCut(o, base, D.overheadKgh + D.keroseneKgh, BLUR, 230, b);
    C.cut3 = findCut(o, base, D.overheadKgh + D.keroseneKgh + D.dieselKgh, BLUR, 360, c);
    const d = a.map((f, i) => f * base[i]), k = b.map((f, i) => (f - a[i]) * base[i]), g = c.map((f, i) => (f - b[i]) * base[i]), r = c.map((f, i) => (1 - f) * base[i]);
    const top = D.topC + K0, dr = D.drumC + K0, st = (D.bottomSteamKgh + D.dieselSteamKgh);
    const Ein = m * h1 + st * hSteam(300) - st * hSteam(D.topC) - o.HV(d, top) - o.HL(k, D.keroseneC + K0) - o.HL(g, D.dieselC + K0) - o.HL(r, D.bottomC + K0);
    C.Qcol = Ein / MW; C.pa = [D.dutiesMW.E102, D.dutiesMW.E105]; C.Qref = C.Qcol - C.pa[0] - C.pa[1];
    // overhead drum: reflux has the composition of the drum liquid, so go round until it settles
    let x = d.slice(), R = 1e5, u = vec(), nw = 0; const Pd = D.topBara - 0.3;
    for (let j = 0; j < 400; j++) {
      const sx = sum(x), rx = x.map(q => q / sx); R = C.Qref * MW / (o.HV(rx, top) - o.HL(rx, dr));
      const f = d.map((q, i) => q + R * rx[i]); for (let i = 0; i < N; i++) zc[i] = f[i] / o.MW[i];
      const nv = u.reduce((p, q) => p + q, 0) + nw + D.lightGasKmolh; nw = Math.min(st / 18.02, psWater(D.drumC) / Pd * nv);
      flash(o, zc, dr, Pd, nw + D.lightGasKmolh, u); x = f.map((q, i) => q - u[i] * o.MW[i]);
    }
    C.R0 = R; C.xD = x.map(q => q / sum(x)); C.unc = u.slice(); C.nw0 = nw; C.nOff = sum(u) + nw + D.lightGasKmolh; C.offKg = u.reduce((p, q, i) => p + q * o.MW[i], 0);
    const full = d.map((q, i) => q + R * C.xD[i]);
    C.dewShift = top - dewK(full, st / 18.02 + D.lightGasKmolh, D.topBara, top);
    const liqH = o.HL(x, dr), Qc = o.HV(full, top) - liqH - u.reduce((p, q, i) => p + q * o.MW[i] * o.hV(i, dr), 0) + st * hSteam(D.topC) - nw * 18.02 * hSteam(D.drumC) - (st - nw * 18.02) * hWater(D.drumC);
    C.Qc = Qc / MW; C.UAc = C.Qc / Math.sqrt((D.topC - D.ambientC) * (D.drumC - D.ambientC));
    C.cvOff = C.nOff / 0.55 / (D.topBara - 1.05); C.offMax = C.nOff * 1.15;
    // draw temperatures: product boiling point at its partial pressure, one constant each to meet the design
    const nd = mol(d), nk = mol(k), ng = mol(g), sw = st / 18.02;
    C.pk = (1.9 / 1.6) * D.topBara * 2 * nk / (2 * nk + nd + sw); C.pg = (2.1 / 1.6) * D.topBara * 2 * ng / (2 * ng + nd + nk + sw);
    const inv = (Tb, Tk) => ATM * Math.exp(10.6 * (1 - (Tb + K0) / (Tk + K0)));
    C.ck = inv((C.cut1 + C.cut2) / 2, D.keroseneC) / C.pk; C.cg = inv((C.cut2 + C.cut3) / 2, D.dieselC) / C.pg;
    // heat exchangers, cold end to hot end
    const cp = (v, t1, t2) => (o.HL(v, t1 + K0) - o.HL(v, t2 + K0)) / sum(v) / (t1 - t2);
    C.cpK = cp(k, 177, 110); C.cpG = cp(g, 268, 160); C.cpR = cp(r, 345, 120);
    C.paK = C.pa[0] * MW / C.cpK / (D.keroseneC - 110); C.paG = C.pa[1] * MW / C.cpG / (D.dieselC - 200);
    const cold = m * (o.hCrude(D.desalterC + K0) - o.hCrude(D.tankC + K0)) / MW, hot = m * (h0 - o.hCrude(D.desalterC + K0)) / MW;
    const q = D.dutiesMW, Q = [q.E101, q.E102, cold - q.E101 - q.E102, q.E104, q.E105, hot - q.E104 - q.E105];
    const cw = [D.dieselKgh * C.cpG, C.paK * C.cpK, sum(r) * C.cpR, sum(r) * C.cpR, C.paG * C.cpG, sum(r) * C.cpR].map(v => v / MW);
    C.t = [D.tankC]; let h = o.hCrude(D.tankC + K0); for (const v of Q) { h += v * MW / m; C.t.push(o.tCrude(h) - K0); }
    const res1 = D.bottomC - Q[5] / cw[5], res2 = res1 - Q[3] / cw[3], th = [D.dieselC, D.keroseneC, res2, res1, D.dieselC, D.bottomC];
    C.ua = Q.map((v, i) => hxUA(v, cw[i], v / (C.t[i + 1] - C.t[i]), th[i], C.t[i])); C.hxQ = Q; C.cw = cw; C.hotOut = th.map((t, i) => t - Q[i] / cw[i]); C.res = sum(r); C.d = d; C.n0 = D.topBara * 100 * GASV / (8.314 * top);
    C.cv = 662.4 / Math.sqrt(pump.shut - 6 - 17 - (D.furnaceOutBara - 1.4)) / 0.6; C.fr = 17 / 662.4 ** 2;
    C.fuel0 = C.Q0 * MW / D.furnaceEff / FUEL_LHV;                   // kg/h
  })();

  // the design point, as the size sums want it
  const topMol = D => mol(C.d) + mol(Float64Array.from(C.xD, x => x * C.R0)) + (D.bottomSteamKgh + D.dieselSteamKgh) / 18.02 + D.lightGasKmolh, topKgh = D => D.overheadKgh + C.R0 + D.bottomSteamKgh + D.dieselSteamKgh + D.lightGasKmolh * GASMW;
  const SIZING = { feed: D.feedM3h, crude: { kgh: o.total, rho: rhoFeed, mu: CRUDE.mu(D.tankC) }, top: { kgh: topKgh(D), rho: D.topBara * 100 * topKgh(D) / topMol(D) / 8.314 / (D.topC + K0), mu: 0.0105 },
    E101: { Thi: D.dieselC, Fh: D.dieselKgh / 1000, Tci: D.tankC, Fc: o.total / 1000, cph: C.cpG, cpc: C.hxQ[0] * MW / o.total / (C.t[1] - C.t[0]) } };

  // ---------- control loops ----------
  const loopDefs = () => {
    const f = (id, sp, hi, kp, ti, act, out, x = {}) => makeLoop({ id, sp, lo: 0, hi, kp, ti, act, out, stroke: 12, fail: 'closed', ...x });
    return [
      f('FC-101', D.feedM3h, 900, 2, 8, -1, 60, { fail: 'open' }),
      f('TC-120', D.furnaceOutC, 500, 3, 240, -1, 60),
      f('PC-130', D.topBara - ATM, 4, 4, 240, 1, 55, { fail: 'open' }),
      f('TC-130', D.topC, 200, 3, 600, 1, 50, { fail: 'open' }),
      f('LC-140', 50, 100, 1.5, 900, 1, 50),
      f('LC-134', 50, 100, 1.5, 600, 1, 50),
      f('FC-131', D.keroseneKgh / 1000, 63.2 * 2, 0.4, 12, -1, 50),
      f('FC-132', D.dieselKgh / 1000, 133.3 * 2, 0.4, 12, -1, 50),
      f('FC-133', C.paK / 1000, C.paK / 500, 0.4, 12, -1, 50, { fail: 'open' }),
      f('FC-135', C.paG / 1000, C.paG / 500, 0.4, 12, -1, 50, { fail: 'open' }),
      f('FC-136', D.bottomSteamKgh / 1000, 8, 0.4, 12, -1, 50),
      f('FC-137', D.dieselSteamKgh / 1000, 4, 0.4, 12, -1, 50),
      f('FC-110', 33, 66, 0.4, 12, -1, 50),
      f('LC-110', 50, 100, 8, 1500, 1, 50),
    ];
  };
  const PUMPS = ['P-101', 'P-102', 'P-103', 'P-104', 'P-105', 'P-106', 'P-107', 'P-108'], SPARE = ['P-101B', 'P-102B'];
  const either = p => Math.max(s.speed[p], s.speed[p + 'B']), lead = () => either('P-101') * k.pump, chargeKW = () => s.feedVol / 3600 * pumpHead(s.feedVol, lead()) * 100 / (pumpEff(s.feedVol / k.pump) * (1 - 0.35 * (1 - k.pump)));          // a duty pump and its standby share one pipe

  function start() {
    err = ''; L = {}; for (const l of loopDefs()) L[l.id] = l; const size = AS_BUILT(); k = effects(size, SIZING);
    s = {
      time: 0, stop: false, trip: '', tripT: 0, air: 1, cool: 1, offRun: 1, run: {}, speed: {}, foul: HX.map(() => 0),
      feed: o.total, feedVol: D.feedM3h, tank: 60000 * 0.85, amb: D.ambientC,
      t: C.t.slice(), des: D.desalterC, iface: 50, hxQ: C.hxQ.slice(), hotC: C.hotOut.slice(), wash: 33, brine: 33,
      outK: D.furnaceOutC + K0, Qf: C.Q0, fuel: C.fuel0, flashK: C.flashK, boiled: 57, hOut: 0,
      cut1: C.cut1, cut2: C.cut2, cut3: C.cut3, topK: D.topC + K0, kerK: D.keroseneC + K0, dieK: D.dieselC + K0, botK: D.bottomC + K0, sumpK: D.bottomC + K0,
      sump: 0.5 * 40 * 780, drum: Array.from(C.xD, x => x * 0.5 * 50 * 690), drumK: D.drumC + K0, nw: C.nw0,
      gas: Array.from(C.unc, (u, i) => u * o.MW[i] * C.n0 / C.nOff), gasW: C.nw0 * C.n0 / C.nOff, inert: D.lightGasKmolh * C.n0 / C.nOff, P: D.topBara,
      reflux: C.R0, over: C.over0, paK: C.pa[0], paG: C.pa[1], refQ: C.Qref, Qc: C.Qc, psv: 0, psvLifts: 0,
      flow: { over: D.overheadKgh, ker: D.keroseneKgh, die: D.dieselKgh, res: C.res, off: C.offKg, nap: D.overheadKgh - C.offKg, sour: 0, flare: 0, st1: D.bottomSteamKgh, st2: D.dieselSteamKgh },
      cuts: { lpg: C.d[0], ln: C.d[1], hn: D.overheadKgh - C.d[0] - C.d[1] },
      tanks: { nap: 4000, ker: 5000, die: 8000, res: 8000 }, acc: { in: 0, out: 0 }, inv0: 0, tripAt: -1,
      fx: {}, lock: {}, failed: [], events: [], fact: {}, harm: {}, bad: { nap: 0, ker: 0, die: 0, res: 0 }, slop: 0, lost: 0,
      steam: 1, gasOn: 1, water: 1, flareOn: 1, circ: 0, toTank: 1, byp: 0, clean: HX.map(() => 0), grid: 1,
      skin: D.furnaceOutC + 120, soak: 1, coke: 0, cokeRate: 0, carry: 0, surge: 0, wet: 0, wetMax: 0, air2: 0, liq: 0, freeze: -50, flash: 115,
      size, hot: 0, push: 0, rain: 0, vent: { p: 0, out: 0, inn: 0, rain: 0, qIn: 0, qOut: 0 },
    };
    s.flow.ent = 0; for (const p of PUMPS) { s.run[p] = 1; s.speed[p] = 1; } for (const p of SPARE) s.run[p] = s.speed[p] = 0;
    s.inv0 = inventory(); measure(); for (const k in L) L[k].pv = pvOf[k](); units.start();
    for (const [id, f] of FACTS) s.fact[id] = { on: !!f(eye), t: 0 };
    return read('TIME');
  }
  // Cold and empty: 30 C everywhere, air in the column, every pump stopped, nothing lit. 3 t of water lies in the low points.
  function startCold() {
    start(); units.park(); const T = D.tankC, K = T + K0; for (const p of PUMPS) s.run[p] = s.speed[p] = 0;
    Object.assign(s, { trip: 'Not lit yet', air: 0, cool: 0, offRun: 0, steam: 0, gasOn: 0, water: 0, flareOn: 0, circ: 1, toTank: 0, wet: 3000, wetMax: 3000, feed: 0, feedVol: 0, t: C.t.map(() => T), des: T, iface: 20, hxQ: HX.map(() => 0), hotC: HX.map(() => T), wash: 0, brine: 0, outK: K, Qf: 0, fuel: 0, flashK: K, boiled: 0,
      topK: K, kerK: K, dieK: K, botK: K, sumpK: K, sump: 0, drum: Array.from(C.xD, () => 0), drumK: K, nw: 0, gas: Array.from(C.xD, () => 0), gasW: 0, inert: 0, air2: ATM * 100 * GASV / (8.314 * K), P: ATM, reflux: 0, over: 0, paK: 0, paG: 0, paKf: 0, paGf: 0, refQ: 0, Qc: 0, skin: T, soak: 0, resOutC: T, inv0: 0 });
    for (const k in s.flow) s.flow[k] = 0; for (const k in s.cuts) s.cuts[k] = 0;
    for (const k of ['FC-131', 'FC-132', 'FC-133', 'FC-135', 'FC-136', 'FC-137', 'FC-110']) Object.assign(L[k], { sp: 0, goal: 0 });
    Object.assign(L['FC-101'], { sp: 340, goal: 340 }); Object.assign(L['TC-120'], { sp: T, goal: T });
    for (const k in L) { const l = L[k]; l.pv = pvOf[k](); l.out = l.int = 0; l.pos = l.fail === 'open' ? 100 : 0; } s.inv0 = inventory();
    for (const [id, f] of FACTS) s.fact[id] = { on: !!f(eye), t: 0 };
    return read('TIME');
  }
  const eye = { get s() { return s; }, C, D, FUELMAX: FIRE * MW / FUEL_LHV, drum: () => s.drum.reduce((a, b) => a + b, 0) / 34500, level: () => s.sump / 31200 };
  // What the off-gas compressor can move, as a share of the design point. It takes more when its suction pressure rises.
  // Below design pressure the built one is held at its design rate: an allowance for speed control, which is not modelled
  const moves = P => k.comp * Math.max(swallow(P), k.comp >= 1 ? 1 : 0);
  const say = (type, text, tag) => { s.events.push({ t: s.time, type, text, ...(tag ? { tag } : {}) }); if (s.events.length > 500) s.events.shift(); };
  const hurt = id => { if (!s.harm[id]) { s.harm[id] = s.time; say('harm', id); } };
  const inventory = () => s.sump + s.inert * GASMW + s.drum.reduce((a, b) => a + b, 0) + s.gas.reduce((a, b) => a + b, 0);
  const pvOf = {
    'FC-101': () => s.feedVol, 'TC-120': () => s.outK - K0, 'PC-130': () => s.P - ATM, 'TC-130': () => s.topK - K0,
    'LC-140': () => Math.min(100, s.drum.reduce((a, b) => a + b, 0) / 690 / 50 * 100), 'LC-134': () => s.fx.stuck ?? Math.min(100, s.sump / 780 / 40 * 100),
    'FC-131': () => s.flow.ker / 1000 * (s.fx.meter ?? 1), 'FC-132': () => (s.flow.die + s.flow.ent) / 1000, 'FC-133': () => s.paKf / 1000, 'FC-135': () => s.paGf / 1000,
    'FC-136': () => s.flow.st1 / 1000, 'FC-137': () => s.flow.st2 / 1000, 'FC-110': () => s.wash, 'LC-110': () => s.iface,
  };
  const measure = () => { s.paKf ??= C.paK; s.paGf ??= C.paG; };

  // the treating units downstream: another file, one plant. They get whatever is going to tank this second, t/h, and never push back on the crude unit
  const feeds = () => { units.air(s.air); const y = s.toTank / 1000; return { lpg: s.cuts.lpg * y, ln: s.cuts.ln * y, nap: s.cuts.hn * y, ker: s.flow.ker * y, die: (s.flow.die + s.flow.ent) * y, cut3: s.cut3 }; }, units = createTreating(() => ({ lpg: s.cuts.lpg / 1000, ln: s.cuts.ln / 1000, nap: s.cuts.hn / 1000, ker: s.flow.ker / 1000, die: s.flow.die / 1000, cut3: s.cut3 }));

  // ---------- one time step, dt in seconds ----------
  const f1 = vec(), f2 = vec(), f3 = vec(), over = vec(), ker = vec(), die = vec(), full = vec(), xr = vec(), unc = vec();
  function tick(dt) {
    const h = dt / 3600, F = s.flow, V = {}; s.time += dt; runFaults(s, L, dt);
    for (const k in L) { const l = L[k]; if (l.sp !== l.goal) l.sp = l.ramp > 0 ? l.sp + clamp(l.goal - l.sp, -l.ramp * h, l.ramp * h) : l.goal; }
    for (const k in L) { L[k].pv = pvOf[k](); }
    // trips and emergency stop
    s.tripT = furnaceTrip({ stop: s.stop, feedFrac: s.feedVol / D.feedM3h, outC: s.outK - K0 }) ? s.tripT + dt : 0;
    if (!s.trip && s.tripT >= 5) { s.trip = furnaceTrip({ stop: s.stop, feedFrac: s.feedVol / D.feedM3h, outC: s.outK - K0 }); s.tripAt = s.time; say('trip', s.stop ? 'Furnace tripped by the emergency stop' : `Furnace tripped by itself: ${s.trip.toLowerCase()}`, 'F-120'); }
    if (s.trip) { const l = L['TC-120']; l.out = l.int = 0; }
    for (const k in L) if (!(s.trip && k === 'TC-120')) { runLoop(L[k], dt, s.air); }
    if (s.trip) L['TC-120'].pos = 0;
    for (const k in L) V[k] = L[k].pos / 100;
    for (const p of [...PUMPS, ...SPARE]) { const on = s.run[p] && !(s.stop && p.startsWith('P-101')); s.speed[p] = clamp(s.speed[p] + (on ? dt / 5 : -dt / 8), 0, 1); }
    const n = { ...s.speed, 'P-101': either('P-101'), 'P-102': either('P-102') };
    if (s.fx.noSteam) V['FC-136'] = 0;

    // crude feed, exchangers and desalter
    const suction = clamp(s.tank / 60000 / 0.03, 0, 1);
    const q = suction < 1 ? 0 : pumpFlow(n['P-101'] * k.pump, V['FC-101'], s.P + 1.2 - 1.4, C.fr * (1 + 0.08 * s.coke) + k.fr, C.cv);
    s.feedVol = lag(s.feedVol, q, dt, 4); if (s.feedVol < 0.5) s.feedVol = 0;
    const m = s.feed = s.feedVol * rhoFeed, mr = m / o.total;
    s.hot = k.pump > 1 && chargeKW() > 1.1 * MOTOR ? s.hot + dt : 0; if (s.hot > 30) { s.hot = 0; s.run['P-101'] = s.run['P-101B'] = 0; say('trip', 'Charge pump motor tripped on overload', 'P-101'); }
    const resOut = Math.min(n['P-107'] * V['LC-134'] * C.res / 0.5, s.sump / h * 0.5), back = s.circ ? resOut : 0;     // while circulating, the bottoms go back to the pump suction
    s.tank -= (s.feedVol - back / rhoFeed) * h; const suck = m > 1 ? D.tankC + (Math.min(90, s.resOutC ?? D.tankC) - D.tankC) * Math.min(1, back / m) : D.tankC;
    const gOut = F.die, cc = i => m * o.cpCrude(s.t[i] + K0) / MW, ch = [gOut * C.cpG, s.paKf * C.cpK, resOut * C.cpR, resOut * C.cpR, s.paGf * C.cpG, resOut * C.cpR].map(x => x / MW);
    const wx = i => (i > 2 ? s.carry * 4.4 / MW : 0), tin = [suck, s.t[1], s.t[2], s.des, s.t[4], s.t[5]], E = s.hxQ;
    const du = (i, th) => { E[i] = s.clean[i] > 0 ? 0 : hxDuty(C.ua[i] * (i ? 1 : k.ua) * hxFactor(ch[i] / C.cw[i], mr, s.foul[i]), ch[i], cc(i) + wx(i), th, tin[i]); return s.hotC[i] = ch[i] > 1e-6 ? th - E[i] / ch[i] : th; };
    const r1 = du(5, s.sumpK - K0), r2 = du(3, r1); s.resOutC = du(2, r2); du(0, s.dieK - K0); du(1, s.kerK - K0); du(4, s.dieK - K0);
    if (m > 1) for (let i = 0; i < 6; i++) s.t[i + 1] = lag(s.t[i + 1], o.tCrude(o.hCrude(tin[i] + K0) + E[i] * MW / m * cc(i) / (cc(i) + wx(i))) - K0, dt, 40 / Math.max(mr, 0.05));
    s.des += (s.t[3] - s.des) * (1 - Math.exp(-s.feedVol * h / 300));
    s.wash = lag(s.wash, 66 * V['FC-110'], dt, 4); s.brine = Math.min(66 * V['LC-110'] * (s.fx.plug ?? 1), s.iface > 1 ? 99 : 0); s.iface = clamp(s.iface + (s.wash - s.brine) * h / 60 * 100, 0, 100);
    s.grid = s.iface > 97 ? 0 : s.iface < 80 ? 1 : s.grid;                                   // water up at the plates shorts them out
    // water going forward with the crude: over the top of the desalter, or boiling out of a wet unit as it warms up
    if (s.outK < 373) s.wetMax = Math.max(s.wetMax, s.wet);
    const boilOut = m > 1 ? Math.max(0, s.wet - s.wetMax * clamp(1 - (s.outK - 373) / 40, 0, 1)) / 120 : 0; s.wet -= boilOut * dt;
    s.carry = lag(s.carry, m > 1 ? 1000 * s.wash * clamp((s.iface - 88) / 10, 0, 1) : 0, dt, 60); const wv = (s.outK > 373 ? s.carry : 0) + boilOut * 3600;
    s.surge = wv > 10000 ? s.surge + dt : 0; if (s.surge > 45) hurt('water');
    const thin = wv > 1 ? 1 - wv / 18 / (wv / 18 + 1900 * mr) : 1;                             // steam shares the pressure, so more oil boils

    // furnace
    s.fuel = lag(s.fuel, s.gasOn * Math.min(C.fuel0 * V['TC-120'] / 0.6, eye.FUELMAX), dt, 5); s.Qf = lag(s.Qf, s.fuel * FUEL_LHV * D.furnaceEff / MW, dt, 45);
    const flood = clamp((s.sump / 31200 - 1.15) / 0.55, 0, 1), Pf = s.P + 0.8 + 0.4 * mr * mr + 0.3 * flood, hf = mixH(s.outK, Pf * thin); s.boiled = volFrac(vap);
    const soak = m < 0.05 * o.total ? 0.3 * Math.max(s.outK - K0 - 50, 0) / 300 : 0;        // slow heat loss when nothing flows
    s.outK = clamp(s.outK + ((s.Qf - soak) * MW - m * (hf - o.hCrude(s.t[6] + K0)) - wv * Math.max(0, hSteam(s.outK - K0) - hWater(Math.min(s.t[6], 180)))) * h / 1.1e5, 290, 1100);

    // tube metal: hotter than the oil by the heat pushed through the film inside, and by any coke on the wall. Brickwork stays hot after a trip
    const heatIn = s.Qf / C.Q0; s.soak = heatIn > s.soak ? lag(s.soak, heatIn, dt, 900) : lag(s.soak, heatIn, dt, s.stop ? 240 : 1500);      // the emergency stop also blows the tubes clear with steam
    s.skin = lag(s.skin, Math.min(900, s.outK - K0 + Math.max(heatIn, 0.25 * s.soak) * (120 / Math.max(mr, 0.08) ** 0.8 + 15 * s.coke)), dt, 40);
    s.cokeRate = s.outK > 573 ? 0.02 * Math.max(0, s.skin - COKE) * (s.stop ? 0.2 : 1 + 2 * clamp(1 - mr / 0.4, 0, 1)) : 0; s.coke = Math.min(4, s.coke + s.cokeRate * h); if (s.coke > 1) hurt('coke');      // mm an hour; oil that stands still cokes faster

    // flash zone and stripping
    const Pz = (s.P + 0.8 + 0.3 * flood) * thin; s.flashK = clamp(s.flashK + (hf - mixH(s.flashK, Pz)) / 4.5 * Math.min(1, dt), 290, 1100);
    const vf = massFrac(vap), sf = m > 1 ? stripped(s.flashK, Pz, F.st1 / Math.max(mr, 0.05), C.kStrip) : 0, up = (vf + sf) * m;

    // products by cut point. Draws come from the valves, the overhead cut from the column's heat
    F.st1 = lag(F.st1, s.steam * 8000 * Math.min(1, V['FC-136'] + s.byp / 100), dt, 3); F.st2 = lag(F.st2, s.steam * 4000 * V['FC-137'], dt, 3);
    if (s.sumpK < 373) s.wet += 0.5 * F.st1 * h;                                              // steam into a cold column just makes water
    const blur = s.harm.water || s.harm.flood ? 22 : BLUR;                                     // broken trays separate badly
    for (let i = 0; i < N; i++) zc[i] = mfr[i] * m;
    const Z = zc.slice(); below(o, s.cut1, blur, f1); let mD = 0; for (let i = 0; i < N; i++) mD += Z[i] * f1[i];
    if (mD > up * 0.99) { if (m > 1 && up > 1) s.cut1 = findCut(o, Z, up * 0.99, blur, s.cut1, f1); else f1.fill(0); mD = 0; for (let i = 0; i < N; i++) mD += Z[i] * f1[i]; }
    const wantK = 2 * D.keroseneKgh * V['FC-131'] * n['P-105'], wantG = 2 * D.dieselKgh * V['FC-132'] * n['P-106'];
    const gotK = clamp(wantK, 0, Math.max(0, up - mD)), gotG = clamp(wantG, 0, Math.max(0, up - mD - gotK - 19000 * Math.min(1, mr)));      // the last 19 t/h keeps the trays below wet
    if (m > 1) { s.cut2 = findCut(o, Z, mD + gotK, blur, s.cut2, f2); s.cut3 = findCut(o, Z, mD + gotK + gotG, blur, s.cut3, f3); } else { f2.set(f1); f3.set(f1); }
    let mK = 0, mG = 0; for (let i = 0; i < N; i++) { over[i] = Z[i] * f1[i]; ker[i] = Z[i] * Math.max(0, f2[i] - f1[i]); die[i] = Z[i] * Math.max(0, f3[i] - Math.max(f2[i], f1[i])); mK += ker[i]; mG += die[i]; }
    const mR = m - mD - mK - mG; s.over = Math.max(0, up - mD - mK - mG);
    F.over = mD; F.ker = mK; F.die = mG; F.ent = Math.min(0.5 * flood * wantG, Math.max(0, s.sump - 31200) / h * 0.3); s.cuts.lpg = over[0]; s.cuts.ln = over[1]; s.cuts.hn = mD - over[0] - over[1];

    // reflux, column temperatures
    const dm = s.drum.reduce((a, b) => a + b, 0); for (let i = 0; i < N; i++) xr[i] = dm > 1e-9 ? s.drum[i] / dm : C.xD[i];
    s.reflux = Math.min(lag(s.reflux, n['P-102'] * V['TC-130'] * C.R0 / 0.5, dt, 3), dm / h * 0.3); const R = s.reflux;
    const boil = clamp(up / (0.2 * o.total), 0, 1), Rv = R * boil;
    for (let i = 0; i < N; i++) full[i] = over[i] + Rv * xr[i];
    const lg = D.lightGasKmolh * mr * clamp((s.outK - 323) / 100, 0, 1), st = F.st1 + F.st2 + wv, nD = mol(over), nK = mol(ker), nG = mol(die), sw = st / 18.02;
    if (boil > 0.05) s.topK = lag(s.topK, Math.max(dewK(full, sw + lg, s.P, s.topK - C.dewShift) + C.dewShift, s.amb + K0), dt, 20 / boil); else if (sw > 20 && s.topK < 372) s.topK = lag(s.topK, 373, dt, 900 * 222 / sw); else s.topK = lag(s.topK, s.amb + K0, dt, 20000);   // an idle column just cools
    const pk = C.ck * 1.9 / 1.6 * s.P * 2 * nK / (2 * nK + nD + sw + 1e-6), pg = C.cg * 2.1 / 1.6 * s.P * 2 * nG / (2 * nG + nD + nK + sw + 1e-6);
    if (nK > 1) s.kerK = lag(s.kerK, Math.max(drawK((s.cut1 + s.cut2) / 2, pk), s.amb + K0), dt, 60);
    if (nG > 1) s.dieK = lag(s.dieK, Math.max(drawK((s.cut2 + s.cut3) / 2, pg), s.amb + K0), dt, 60);
    s.botK = s.flashK - (C.flashK - D.bottomC - K0) * (0.3 + 0.7 * Math.min(2, sf / C.strip0));
    s.paKf = lag(s.paKf, 2 * C.paK * V['FC-133'] * n['P-103'] * (nK > 1 ? 1 : 0), dt, 4); s.paGf = lag(s.paGf, 2 * C.paG * V['FC-135'] * n['P-104'] * (nG > 1 ? 1 : 0), dt, 4);
    s.paK = E[1]; s.paG = E[4];
    s.refQ = Rv * (o.HV(xr, s.topK) - o.HL(xr, s.drumK)) / MW;
    const top = s.topK - K0, res = vec(); for (let i = 0; i < N; i++) res[i] = Z[i] - over[i] - ker[i] - die[i];
    const net = m * hf + st * (hSteam(300) - hSteam(top)) - o.HV(over, s.topK) - o.HL(ker, s.kerK) - o.HL(die, s.dieK) - o.HL(res, s.botK) - (s.paK + s.paG + s.refQ) * MW;
    if (mr > 0.05) s.cut1 = clamp(s.cut1 + net * h / 1.9e5, -20, 330); s.Qcol = s.paK + s.paG + s.refQ;

    // condenser and overhead drum
    const Pd = Math.max(s.P - 0.3 - k.top * ((mD + Rv) / (D.overheadKgh + C.R0)) ** 2, 0.9), Td = s.drumK - K0; for (let i = 0; i < N; i++) zc[i] = full[i] / o.MW[i];
    flash(o, zc, s.drumK, Pd, s.nw + lg, unc); let nu = 0; for (let i = 0; i < N; i++) nu += unc[i];
    s.nw = lag(s.nw, Math.min(sw, Math.min(psWater(Td) / Pd, 0.98) * (nu + s.nw + lg)), dt, 3);
    let Hd = 0; for (let i = 0; i < N; i++) { const v = unc[i] * o.MW[i]; Hd += v * o.hV(i, s.drumK) + (full[i] - v) * o.hL(i, s.drumK); }
    const Qin = (o.HV(full, s.topK) - Hd + st * hSteam(top) - s.nw * 18.02 * hSteam(Td) - (st - s.nw * 18.02) * hWater(Td)) / MW;
    s.Qc = C.UAc * s.cool * Math.sqrt(Math.max(0, top - s.amb) * Math.max(0, Td - s.amb)); s.drumK = clamp(s.drumK + (Qin - s.Qc) * h * MW / 8e3, 280, Math.max(s.topK, 281)); F.sour = st - s.nw * 18.02;
    const nap = Math.min(n['P-108'] * V['LC-140'] * 2 * (D.overheadKgh - C.offKg), n['P-108'] * NAPMAX, dm / h * 0.3); F.nap = nap; if (dm > 34500) s.liq += dt; else s.liq = 0; if (s.liq > 30 && s.offRun) { hurt('liquid'); s.offRun = 0; s.lock['C-101.RUN'] = 'C-101 will not start: it has swallowed liquid'; say('trip', 'Off-gas compressor stopped itself', 'C-101'); }
    for (let i = 0; i < N; i++) s.drum[i] = Math.max(0, s.drum[i] + (full[i] - unc[i] * o.MW[i] - (R + nap) * xr[i]) * h);

    // vapour space: off-gas, relief valves, pressure. While circulating, a small vent takes gas to the flare
    let ng = s.gasW + s.inert + s.air2; for (let i = 0; i < N; i++) ng += s.gas[i] / o.MW[i];
    const barg = s.P - ATM; if (s.psv ? barg < 3.5 * 0.93 : barg >= 3.5) { s.psv = s.psv ? 0 : 1; if (s.psv) { s.psvLifts++; say('trip', 'Relief valves PSV-130 opened', 'PSV-130'); hurt('relief'); } else say('fact', 'Relief valves PSV-130 shut again', 'PSV-130'); }
    const off = Math.min(C.cvOff * V['PC-130'] * Math.max(0, s.P - 1.05), C.offMax * Math.max(s.offRun * moves(Pd), s.circ && s.flareOn ? 0.4 : 0)), rel = s.psv * 780 * k.psv * s.P;
    s.push = barg > 4.55 ? s.push + dt : 0; if (s.push > 5) hurt('burst');                       // past the hydrotest, 1.3 times design
    const fo = Math.min(off * h / ng, 0.4), fr = Math.min(rel * h / ng, 0.4); F.off = 0; F.flare = 0;
    for (let i = 0; i < N; i++) { const g = s.gas[i]; F.off += g * fo / h; F.flare += g * fr / h; s.gas[i] = g * (1 - fo - fr) + unc[i] * o.MW[i] * h; }
    s.gasW = s.gasW * (1 - fo - fr) + s.nw * h; const makeup = s.P < 1.15 && s.gasOn ? 600 : 0; F.off += s.inert * fo * GASMW / h; F.flare += s.inert * fr * GASMW / h; s.inert = s.inert * (1 - fo - fr) + (lg + makeup) * h;   // fuel gas keeps air out at low pressure
    const swept = s.air2 * clamp(st / 18.02 * h / ng, 0, 0.4); s.air2 = Math.max(0, s.air2 * (1 - fo - fr) - swept); s.gasW += swept;      // steam sweeps the air out of the open vent
    if (s.air2 / ng > 0.24 && (s.gasOn || s.feedVol > 5)) hurt('mixture'); if (s.air2 < 1e-3) s.air2 = 0;
    ng = s.gasW + s.inert + s.air2; for (let i = 0; i < N; i++) ng += s.gas[i] / o.MW[i]; s.P = ng * 8.314 * s.topK / GASV / 100;

    // column bottom and product tanks
    const inn = mR * h; s.sumpK += (s.botK - s.sumpK) * clamp(inn / (s.sump + inn + 1e-9), 0, 1); s.sump += inn + (R - Rv) * h - (resOut + F.ent) * h; F.res = resOut; if (flood >= 1) hurt('flood');
    // quality: rough training correlations, slowed down like a real analyser
    if (mK > 1000 && mr > 0.3) s.freeze = lag(s.freeze, clamp(-50 + 0.55 * (s.cut2 - 229.6) + (blur - BLUR), -70, 10), dt, 300);
    if (mr > 0.3) s.flash = lag(s.flash, clamp(115 - 50 * (1 - Math.min(1.1, sf / C.strip0)), 20, 125), dt, 300);
    const spoilt = { nap: s.cut1 > 178 || s.cut1 < 120, ker: s.freeze > -47 || s.cut1 < 145, die: F.ent > 0.01 * mG || s.cut3 > 385, res: s.flash < 85 }, prod = { nap, ker: mK, die: mG + F.ent, res: resOut - back }, vol = { nap: 730, ker: 796, die: 853, res: 969 };
    for (const k in prod) { const q = prod[k] * h; if (!s.toTank) s.slop += q; else { s.tanks[k] += q / vol[k]; if (spoilt[k] && prod[k] > 1000) s.bad[k] += q; } }
    // the diesel tank breathes: diesel coming in pushes vapour out, cold rain shrinks the vapour and pulls air in
    if (s.rain > 0) s.rain = Math.max(0, s.rain - dt); if (!s.harm.roof) { const went = breathe(s.vent, s.size['BV-163'], s.toTank ? prod.die / vol.die : 0, Math.max(400, TANK.V - s.tanks.die) + TANK.roofV, s.rain > 0, dt); if (went) { hurt('roof'); Object.assign(s.vent, { p: 0, out: 0, inn: 0, qIn: 0, qOut: 0 }); } }
    s.lost += Math.max(0, D.dieselKgh - (spoilt.die ? 0 : mG)) * h;                              // diesel not made
    s.acc.in += (m - back + (lg + makeup) * GASMW) * h; s.acc.out += (nap + F.off + F.flare + mK + mG + F.ent + resOut - back) * h;
    for (const [id, f, yes, no, hold] of FACTS) { const q = s.fact[id], now = !!f(eye); if (now === q.on) q.t = 0; else if ((q.t += dt) >= hold) { q.on = now; q.t = 0; say('fact', now ? yes : no); } }
  }
  function step(dt) { let n = Math.max(1, Math.ceil(dt - 1e-9)); if (!(dt > 0)) return s.time; const d = dt / n; while (n--) { tick(d); units.tick(d, feeds()); } return s.time; }

  // ---------- tags ----------
  const live = {
    'TIME': () => s.time / 3600, 'LI-001': () => s.tank / 600, 'TI-001': () => D.tankC, 'PI-101': () => either('P-101') ? Math.max(0, 1.4 - ATM + pumpHead(s.feedVol, lead())) : 0.39,
    'PI-102': () => either('P-101') ? Math.max(0, pumpHead(s.feedVol, lead())) : 0,
    'JI-101': () => s.feedVol > 1 ? chargeKW() : 0, 'PI-163': () => s.vent.p, 'FI-101': () => s.feed / 1000,
    'QI-100': () => s.hxQ.reduce((a, b) => a + b, 0), 'QI-108': () => s.hxQ[0] + s.hxQ[1] + s.hxQ[2], 'QI-109': () => s.hxQ[3] + s.hxQ[4] + s.hxQ[5],
    'TI-110': () => s.des, 'AI-110': () => 60 * Math.max(0.05, 1 - 0.95 * (s.grid ? 1 : 0.4) * Math.min(1, s.wash / 33 * 662.4 / Math.max(s.feedVol, 1)) ** 0.3), 'FI-110': () => s.brine,
    'TI-120': () => s.t[6], 'QI-120': () => s.feed * (mixH(s.outK, s.P + 0.8 + 0.4 * (s.feed / o.total) ** 2) - o.hCrude(s.t[6] + K0)) / MW, 'QI-121': () => s.fuel * FUEL_LHV / MW, 'FI-120': () => s.fuel / 1000, 'VI-120': () => s.boiled, 'PI-120': () => s.P + 0.8 + 0.4 * (s.feed / o.total) ** 2, 'XA-120': () => s.trip ? 1 : 0,
    'TI-131': () => s.kerK - K0, 'TI-132': () => s.dieK - K0, 'TI-133': () => s.flashK - K0, 'TI-134': () => s.sumpK - K0, 'PI-133': () => s.P + 0.8, 'FI-130': () => s.reflux / 1000, 'FI-138': () => s.over / 1000, 'QI-130': () => s.paK + s.paG + s.refQ,
    'AI-131': () => s.cut1, 'AI-132': () => s.cut2, 'AI-133': () => s.cut3,
    'TI-121': () => s.skin, 'II-110': () => s.grid ? 40 + 160 * clamp((s.iface - 60) / 37, 0, 1) ** 2 : 0, 'LG-134': () => Math.min(250, s.sump / 312), 'AI-130': () => { let k = s.gasW + s.inert + s.air2; for (let i = 0; i < N; i++) k += s.gas[i] / o.MW[i]; return 21 * s.air2 / k; },
    'AI-162': () => s.freeze, 'AI-163': () => s.flow.ent / Math.max(1, s.flow.ent + s.flow.die) * 100, 'AI-164': () => s.flash,
    'TI-140': () => s.drumK - K0, 'QI-140': () => s.Qc, 'QI-141': () => s.Qc - s.refQ, 'FI-141': () => s.flow.off / 1000, 'FI-142': () => s.flow.nap / 1000, 'FI-143': () => s.flow.sour / 1000, 'PSV-130': () => s.psv, 'FI-145': () => s.flow.flare / 1000,
    'FI-150': () => s.flow.over / 1000, 'FI-151': () => s.cuts.lpg / 1000, 'FI-152': () => s.cuts.ln / 1000, 'FI-153': () => s.cuts.hn / 1000, 'FI-154': () => s.flow.res / 1000,
    'LI-161': () => s.tanks.nap / 200, 'LI-162': () => s.tanks.ker / 200, 'LI-163': () => s.tanks.die / 200, 'LI-164': () => s.tanks.res / 200,
    'MB-100': () => s.acc.in > 0 ? (s.acc.in - s.acc.out - (inventory() - s.inv0)) / s.acc.in * 100 : 0,
  };
  for (let i = 0; i < 6; i++) { live['TI-10' + (i + 1)] = () => s.t[i + 1]; live['QI-10' + (i + 1)] = () => s.hxQ[i]; live['TI-11' + (i + 1)] = () => s.hotC[i]; }   // TI-111 to 116: hot stream leaving each exchanger
  // things a person can change. [read, write, lowest, highest]
  const cmd = {
    'HS-100': [() => +s.stop, v => { s.stop = v > 0; }, 0, 1], 'HS-120': [() => 0, v => { if (v) { if (furnaceTrip({ stop: s.stop, feedFrac: s.feedVol / D.feedM3h, outC: s.outK - K0 })) throw new Error('The cause of the trip is still there: ' + (s.stop ? 'the emergency stop is pressed' : s.feedVol < 0.4 * D.feedM3h ? 'too little crude is moving through the tubes' : 'the furnace outlet is too hot')); if (!s.gasOn) throw new Error('There is no fuel gas to light'); if (!s.air) throw new Error('No instrument air: the fuel valve cannot open'); s.trip = ''; s.tripT = 0; } }, 0, 1],
    'E-107.AVAIL': [() => s.cool * 100, v => { s.cool = v / 100; }, 0, 100], 'C-101.RUN': [() => s.offRun, v => { s.offRun = v > 0 ? 1 : 0; }, 0, 1], 'IA-100.AVAIL': [() => s.air, v => { s.air = v > 0 ? 1 : 0; }, 0, 1], 'TI-100': [() => s.amb, v => { s.amb = v; }, 0, 50],
  };
  const onOff = (tag, key) => { cmd[tag] = [() => s[key], v => { s[key] = v > 0 ? 1 : 0; }, 0, 1]; };
  onOff('SM-100.AVAIL', 'steam'); onOff('FG-100.AVAIL', 'gasOn'); onOff('CW-100.AVAIL', 'water'); onOff('X-145.AVAIL', 'flareOn'); onOff('HS-150', 'circ');
  cmd['HS-160'] = [() => s.toTank, v => { if (v && !s.water) throw new Error('No cooling water: the products are too hot for the tanks'); s.toTank = v > 0 ? 1 : 0; }, 0, 1]; cmd['FC-136.BYP'] = [() => s.byp, v => { s.byp = v; }, 0, 100];
  HX.forEach((e, i) => { cmd[`E-${e.slice(1)}.CLEAN`] = [() => +(s.clean[i] > 0), v => { s.clean[i] = v > 0 ? s.clean[i] || 6 * 3600 : 0; }, 0, 1]; });       // six hours bypassed, then clean
  [...PUMPS, ...SPARE].forEach(p => { cmd[p + '.RUN'] = [() => s.run[p], v => { s.run[p] = v > 0 ? 1 : 0; }, 0, 1]; });
  HX.forEach((e, i) => { cmd[`E-${e.slice(1)}.FOUL`] = [() => s.foul[i], v => { s.foul[i] = v; }, 0, 5]; });
  function find(tag) {
    if (live[tag]) return [live[tag]]; if (cmd[tag]) return cmd[tag];
    const k = tag.lastIndexOf('.'), id = k < 0 ? tag : tag.slice(0, k), part = k < 0 ? 'PV' : tag.slice(k + 1), l = L[id]; if (!l) return units.find(tag);
    return { PV: [() => pvOf[id]()], SP: [() => l.sp, v => { l.goal = v; if (!l.ramp) l.sp = v; }, l.lo, l.hi], GOAL: [() => l.goal], RAMP: [() => l.ramp, id === 'TC-120' ? v => { l.ramp = v; } : null, 0, 600], OUT: [() => l.out, v => { if (l.mode !== 'manual') throw new Error(id + ' is in auto. Put it in manual first'); l.out = v; }, 0, 100], MODE: [() => l.mode === 'auto' ? 1 : 0, v => { l.mode = v > 0 ? 'auto' : 'manual'; }, 0, 1], POS: [() => l.pos] }[part] || null;
  }
  function read(tag) { const f = find(tag); if (!f) throw new Error('No such tag: ' + tag); return f[0](); }
  // Returns '' if done, or a plain reason why not
  function set(tag, value) {
    const f = find(tag), v = value === 'auto' ? 1 : value === 'manual' ? 0 : Number(value);
    if (!f) return 'No such tag: ' + tag; if (!f[1]) return tag + ' is a reading, not something you can set';
    if (value === '' || value === null || !Number.isFinite(v)) return 'That is not a number'; if (v < f[2] || v > f[3]) return `${tag} must be between ${+f[2].toFixed(1)} and ${+f[3].toFixed(1)}`;
    { const no = s.lock[tag] || units.lock(tag); if (no && v > 0) return no; }
    try { f[1](v); return ''; } catch (e) { return e.message; }
  }
  // ---------- equipment sizes ----------
  // Fits another size there and then. A real plant would shut down first. Returns '' or a plain reason why not
  function fit(tag, size) {
    const d = SIZED[tag]; if (!d || d.area) return `${tag} cannot be resized`; const z = Object.fromEntries(Object.keys(d.base).map(q => [q, size?.[q]])), e = d.check(z); if (e) return e;
    s.size[tag] = z; k = effects(s.size, SIZING); say('size', `${tag} now has a new size: ${d.say(z)}`, tag); return '';
  }
  // Everything a simulator needs to open one item at what the plant is doing now
  function machine(tag) {
    const d = SIZED[tag], z = d && s.size[tag]; if (!z) return null; const base = { tag, machine: d.machine, size: { ...z }, built: { ...d.base }, says: d.say(z), time: s.time }, x = {};
    if (tag === 'P-101') Object.assign(x, { flow: s.feedVol, suction: 1.4 - ATM, outlet: live['PI-101'](), rise: live['PI-102'](), power: live['JI-101'](), on: either('P-101') > 0.5, valve: L['FC-101'].pos, back: s.P + 1.2 - ATM, friction: C.fr * (1 + 0.08 * s.coke) + k.fr, cv: C.cv, rho: rhoFeed, T: D.tankC, motor: MOTOR, curve: { ...pump } });
    if (tag === 'C-101') { let n = s.gasW + s.inert + s.air2, m = s.gasW * 18.02 + s.inert * GASMW + s.air2 * 29; for (let i = 0; i < N; i++) { n += s.gas[i] / o.MW[i]; m += s.gas[i]; } const mw = m / n; Object.assign(x, { kgh: s.flow.off, mw, suction: Math.max(s.P - 0.3, 0.9), T: s.drumK - K0, rated: C.offMax * mw, most: C.offMax * moves(Math.max(s.P - 0.3, 0.9)) * mw, on: s.offRun > 0, header: 6 }); }
    if (tag === 'E-101') Object.assign(x, SIZING.E101, { Thi: s.dieK - K0, Fh: s.flow.die / 1000, Tci: D.tankC, Fc: s.feed / 1000, Q: s.hxQ[0], Tho: s.hotC[0], Tco: s.t[1], dirt: DIRT, extra: s.foul[0] / rate(d.base, SIZING.E101).U, furnaceIn: s.t[6] });
    if (tag === 'PSV-130') { const most = 2 * C.R0, kg = s.flow.over + most, st = s.flow.st1 + s.flow.st2, n = s.flow.over / 98 + most / 98 + st / 18.02; Object.assign(x, { set: 3.5, op: s.P - ATM, duty: s.Qc, load: kg + st, mw: (kg + st) / n, T: 166, k: 1.05, Z: 0.9, area: reliefArea(z), open: s.psv, reflux: s.reflux }); }
    if (tag === 'BV-163') Object.assign(x, { level: s.tanks.die / TANK.V, fill: s.toTank ? (s.flow.die + s.flow.ent) / 853 : 0, p: s.vent.p, inn: s.vent.qIn, out: s.vent.qOut, rain: s.rain > 0, coldRain, tank: TANK });
    if (tag === 'S-02') Object.assign(x, { kgh: s.feed, flow: s.feedVol, rho: rhoFeed, mu: SIZING.crude.mu, T: D.tankC, P: live['PI-101'](), ...pipeDrop(tag, z.nps, s.feed, rhoFeed, SIZING.crude.mu) });
    if (tag === 'S-11') { const kg = s.flow.over + s.reflux + s.flow.st1 + s.flow.st2 + D.lightGasKmolh * GASMW, mw = topKgh(D) / topMol(D), rho = s.P * 100 * mw / 8.314 / s.topK; Object.assign(x, { kgh: kg, mw, rho, mu: 0.0105, T: s.topK - K0, P: s.P - ATM, ...pipeDrop(tag, z.nps, kg, rho, 0.0105) }); }
    return { ...base, live: x };
  }
  start();
  // read-only facts about one loop, for faceplates
  const loop = id => { const l = L[id]; return l && { lo: l.lo, hi: l.hi, kp: l.kp, ti: l.ti, act: l.act, fail: l.fail, stroke: l.stroke }; };
  // break or mend something. Nothing here decides what happens next
  function fail(id) { const f = FAULTS[id]; if (!f) throw new Error('No such fault: ' + id); if (s.failed.includes(id)) return; f.on(s, L); s.failed.push(id); say('fault', f.says, f.tag); }
  function mend(id) { const i = s.failed.indexOf(id); if (i < 0) return; FAULTS[id].off(s, L); s.failed.splice(i, 1); }
  return { start, startCold, fail, mend, failed: () => s.failed.slice(), events: () => s.events, harm: () => ({ ...s.harm }), tally: () => ({ bad: { ...s.bad }, slop: s.slop, lost: s.lost, coke: s.coke, lifts: s.psvLifts, wet: s.wet }), standbys: () => SPARE.slice(), step, set, read, loop, fit, machine, sized: () => Object.keys(SIZED).filter(t => !SIZED[t].area), coldRain(minutes = 30) { s.rain = minutes * 60; say('fact', 'Cold rain on the tank farm', 'TK-163'); }, tags: () => tagList, loops: () => Object.keys(L),pumps: () => PUMPS.slice(), commands: () => Object.keys(cmd), readings: () => Object.keys(live), tripReason: () => s.trip, design: C, treating: { ...units, read, set, step } };
}
