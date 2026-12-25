// The crude unit: joins the equipment into one flowsheet and steps it through time.
// Knows nothing about drawing. Screens use start, step, set and read only.
import { K0, N, makeOil, flash, below, findCut } from './crude.js';
import { clamp, lag, hxDuty, hxUA, hxFactor, pumpHead, pumpEff, pumpFlow, pump, hSteam, hWater, psWater } from './units.js';
import { makeLoop, runLoop, furnaceTrip } from './controls.js';

const MW = 3.6e6;                       // kJ/h in one MW
const ATM = 1.01325, GASV = 1069;       // bara; m3 of vapour space in the column
const BLUR = 8;                         // C, how blurred the product cuts are
const FUEL_LHV = 47000;                 // kJ/kg
const GASMW = 30;                         // dissolved light gas (methane and ethane) that never condenses
const HX = ['E101', 'E102', 'E103', 'E104', 'E105', 'E106'];

export function createPlant(basis, tagList) {
  const o = makeOil(basis.crude), D = basis.design, mfr = o.base.map(m => m / o.total);
  const rhoFeed = o.total / D.feedM3h, sum = a => { let s = 0; for (let i = 0; i < N; i++) s += a[i]; return s; };
  const mol = m => { let s = 0; for (let i = 0; i < N; i++) s += m[i] / o.MW[i]; return s; };
  const vec = () => new Float64Array(N);
  let s, L, err = '';                   // state, loops, last refused command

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
  const PUMPS = ['P-101', 'P-102', 'P-103', 'P-104', 'P-105', 'P-106', 'P-107', 'P-108'];

  function start() {
    err = ''; L = {}; for (const l of loopDefs()) L[l.id] = l;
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
    };
    for (const p of PUMPS) { s.run[p] = 1; s.speed[p] = 1; }
    s.inv0 = inventory(); measure(); for (const k in L) L[k].pv = pvOf[k]();
    return read('TIME');
  }
  const inventory = () => s.sump + s.inert * GASMW + s.drum.reduce((a, b) => a + b, 0) + s.gas.reduce((a, b) => a + b, 0);
  const pvOf = {
    'FC-101': () => s.feedVol, 'TC-120': () => s.outK - K0, 'PC-130': () => s.P - ATM, 'TC-130': () => s.topK - K0,
    'LC-140': () => Math.min(100, s.drum.reduce((a, b) => a + b, 0) / 690 / 50 * 100), 'LC-134': () => Math.min(100, s.sump / 780 / 40 * 100),
    'FC-131': () => s.flow.ker / 1000, 'FC-132': () => s.flow.die / 1000, 'FC-133': () => s.paKf / 1000, 'FC-135': () => s.paGf / 1000,
    'FC-136': () => s.flow.st1 / 1000, 'FC-137': () => s.flow.st2 / 1000, 'FC-110': () => s.wash, 'LC-110': () => s.iface,
  };
  const measure = () => { s.paKf ??= C.paK; s.paGf ??= C.paG; };

  // ---------- one time step, dt in seconds ----------
  const f1 = vec(), f2 = vec(), f3 = vec(), over = vec(), ker = vec(), die = vec(), full = vec(), xr = vec(), unc = vec();
  function tick(dt) {
    const h = dt / 3600, F = s.flow, V = {}; s.time += dt;
    for (const k in L) { L[k].pv = pvOf[k](); }
    // trips and emergency stop
    s.tripT = furnaceTrip({ stop: s.stop, feedFrac: s.feedVol / D.feedM3h, outC: s.outK - K0 }) ? s.tripT + dt : 0;
    if (!s.trip && s.tripT >= 5) { s.trip = furnaceTrip({ stop: s.stop, feedFrac: s.feedVol / D.feedM3h, outC: s.outK - K0 }); s.tripAt = s.time; }
    if (s.trip) { const l = L['TC-120']; l.out = l.int = 0; }
    for (const k in L) if (!(s.trip && k === 'TC-120')) { runLoop(L[k], dt, s.air); }
    if (s.trip) L['TC-120'].pos = 0;
    for (const k in L) V[k] = L[k].pos / 100;
    for (const p of PUMPS) { const on = s.run[p] && !(s.stop && p === 'P-101'); s.speed[p] = clamp(s.speed[p] + (on ? dt / 5 : -dt / 8), 0, 1); }
    const n = s.speed;

    // crude feed, exchangers and desalter
    const suction = clamp(s.tank / 60000 / 0.03, 0, 1);
    const q = suction < 1 ? 0 : pumpFlow(n['P-101'], V['FC-101'], s.P + 1.2 - 1.4, C.fr, C.cv);
    s.feedVol = lag(s.feedVol, q, dt, 4); if (s.feedVol < 0.5) s.feedVol = 0;
    const m = s.feed = s.feedVol * rhoFeed, mr = m / o.total; s.tank -= s.feedVol * h;
    const resOut = Math.min(n['P-107'] * V['LC-134'] * C.res / 0.5, s.sump / h * 0.5);
    const gOut = F.die, cc = i => m * o.cpCrude(s.t[i] + K0) / MW, ch = [gOut * C.cpG, s.paKf * C.cpK, resOut * C.cpR, resOut * C.cpR, s.paGf * C.cpG, resOut * C.cpR].map(x => x / MW);
    const tin = [D.tankC, s.t[1], s.t[2], s.des, s.t[4], s.t[5]], E = s.hxQ;
    const du = (i, th) => { E[i] = hxDuty(C.ua[i] * hxFactor(ch[i] / C.cw[i], mr, s.foul[i]), ch[i], cc(i), th, tin[i]); return s.hotC[i] = ch[i] > 1e-6 ? th - E[i] / ch[i] : th; };
    const r1 = du(5, s.sumpK - K0), r2 = du(3, r1); s.resOutC = du(2, r2); du(0, s.dieK - K0); du(1, s.kerK - K0); du(4, s.dieK - K0);
    if (m > 1) for (let i = 0; i < 6; i++) s.t[i + 1] = lag(s.t[i + 1], o.tCrude(o.hCrude(tin[i] + K0) + E[i] * MW / m) - K0, dt, 40 / Math.max(mr, 0.05));
    s.des += (s.t[3] - s.des) * (1 - Math.exp(-s.feedVol * h / 300));
    s.wash = lag(s.wash, 66 * V['FC-110'], dt, 4); s.brine = Math.min(66 * V['LC-110'], s.iface > 1 ? 99 : 0); s.iface = clamp(s.iface + (s.wash - s.brine) * h / 60 * 100, 0, 100);

    // furnace
    s.fuel = lag(s.fuel, C.fuel0 * V['TC-120'] / 0.6, dt, 5); s.Qf = lag(s.Qf, s.fuel * FUEL_LHV * D.furnaceEff / MW, dt, 45);
    const Pf = s.P + 0.8 + 0.4 * mr * mr, hf = mixH(s.outK, Pf); s.boiled = volFrac(vap);
    const soak = m < 0.05 * o.total ? 0.3 * Math.max(s.outK - K0 - 50, 0) / 300 : 0;        // slow heat loss when nothing flows
    s.outK = clamp(s.outK + ((s.Qf - soak) * MW - m * (hf - o.hCrude(s.t[6] + K0))) * h / 1.1e5, 290, 1100);

    // flash zone and stripping
    const Pz = s.P + 0.8; s.flashK = clamp(s.flashK + (hf - mixH(s.flashK, Pz)) / 4.5 * Math.min(1, dt), 290, 1100);
    const vf = massFrac(vap), sf = m > 1 ? stripped(s.flashK, Pz, F.st1 / Math.max(mr, 0.05), C.kStrip) : 0, up = (vf + sf) * m;

    // products by cut point. Draws come from the valves, the overhead cut from the column's heat
    F.st1 = lag(F.st1, 8000 * V['FC-136'], dt, 3); F.st2 = lag(F.st2, 4000 * V['FC-137'], dt, 3);
    for (let i = 0; i < N; i++) zc[i] = mfr[i] * m;
    const Z = zc.slice(); below(o, s.cut1, BLUR, f1); let mD = 0; for (let i = 0; i < N; i++) mD += Z[i] * f1[i];
    if (mD > up * 0.99) { if (m > 1 && up > 1) s.cut1 = findCut(o, Z, up * 0.99, BLUR, s.cut1, f1); else f1.fill(0); mD = 0; for (let i = 0; i < N; i++) mD += Z[i] * f1[i]; }
    const wantK = 2 * D.keroseneKgh * V['FC-131'] * n['P-105'], wantG = 2 * D.dieselKgh * V['FC-132'] * n['P-106'];
    const gotK = clamp(wantK, 0, Math.max(0, up - mD)), gotG = clamp(wantG, 0, Math.max(0, up - mD - gotK));
    if (m > 1) { s.cut2 = findCut(o, Z, mD + gotK, BLUR, s.cut2, f2); s.cut3 = findCut(o, Z, mD + gotK + gotG, BLUR, s.cut3, f3); } else { f2.set(f1); f3.set(f1); }
    let mK = 0, mG = 0; for (let i = 0; i < N; i++) { over[i] = Z[i] * f1[i]; ker[i] = Z[i] * Math.max(0, f2[i] - f1[i]); die[i] = Z[i] * Math.max(0, f3[i] - Math.max(f2[i], f1[i])); mK += ker[i]; mG += die[i]; }
    const mR = m - mD - mK - mG; s.over = Math.max(0, up - mD - mK - mG);
    F.over = mD; F.ker = mK; F.die = mG; s.cuts.lpg = over[0]; s.cuts.ln = over[1]; s.cuts.hn = mD - over[0] - over[1];

    // reflux, column temperatures
    const dm = s.drum.reduce((a, b) => a + b, 0); for (let i = 0; i < N; i++) xr[i] = dm > 1e-9 ? s.drum[i] / dm : C.xD[i];
    s.reflux = Math.min(lag(s.reflux, n['P-102'] * V['TC-130'] * C.R0 / 0.5, dt, 3), dm / h * 0.3); const R = s.reflux;
    const boil = clamp(up / (0.2 * o.total), 0, 1), Rv = R * boil;
    for (let i = 0; i < N; i++) full[i] = over[i] + Rv * xr[i];
    const lg = D.lightGasKmolh * mr, st = F.st1 + F.st2, nD = mol(over), nK = mol(ker), nG = mol(die), sw = st / 18.02;
    if (boil > 0.05) s.topK = lag(s.topK, Math.max(dewK(full, sw + lg, s.P, s.topK - C.dewShift) + C.dewShift, s.amb + K0), dt, 20 / boil); else s.topK = lag(s.topK, s.amb + K0, dt, 20000);   // an idle column just cools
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
    const Pd = Math.max(s.P - 0.3, 0.9), Td = s.drumK - K0; for (let i = 0; i < N; i++) zc[i] = full[i] / o.MW[i];
    flash(o, zc, s.drumK, Pd, s.nw + lg, unc); let nu = 0; for (let i = 0; i < N; i++) nu += unc[i];
    s.nw = lag(s.nw, Math.min(sw, Math.min(psWater(Td) / Pd, 0.98) * (nu + s.nw + lg)), dt, 3);
    let Hd = 0; for (let i = 0; i < N; i++) { const v = unc[i] * o.MW[i]; Hd += v * o.hV(i, s.drumK) + (full[i] - v) * o.hL(i, s.drumK); }
    const Qin = (o.HV(full, s.topK) - Hd + st * hSteam(top) - s.nw * 18.02 * hSteam(Td) - (st - s.nw * 18.02) * hWater(Td)) / MW;
    s.Qc = C.UAc * s.cool * Math.sqrt(Math.max(0, top - s.amb) * Math.max(0, Td - s.amb)); s.drumK = clamp(s.drumK + (Qin - s.Qc) * h * MW / 8e3, 280, Math.max(s.topK, 281)); F.sour = st - s.nw * 18.02;
    const nap = Math.min(n['P-108'] * V['LC-140'] * 2 * (D.overheadKgh - C.offKg), dm / h * 0.3); F.nap = nap;
    for (let i = 0; i < N; i++) s.drum[i] = Math.max(0, s.drum[i] + (full[i] - unc[i] * o.MW[i] - (R + nap) * xr[i]) * h);

    // vapour space: off-gas, relief valves, pressure
    let ng = s.gasW + s.inert; for (let i = 0; i < N; i++) ng += s.gas[i] / o.MW[i];
    const barg = s.P - ATM; if (s.psv ? barg < 3.5 * 0.93 : barg >= 3.5) { s.psv = s.psv ? 0 : 1; if (s.psv) s.psvLifts++; }
    const off = Math.min(C.cvOff * V['PC-130'] * Math.max(0, s.P - 1.05), C.offMax * s.offRun), rel = s.psv * 780 * s.P;
    const fo = Math.min(off * h / ng, 0.4), fr = Math.min(rel * h / ng, 0.4); F.off = 0; F.flare = 0;
    for (let i = 0; i < N; i++) { const g = s.gas[i]; F.off += g * fo / h; F.flare += g * fr / h; s.gas[i] = g * (1 - fo - fr) + unc[i] * o.MW[i] * h; }
    s.gasW = s.gasW * (1 - fo - fr) + s.nw * h; const makeup = s.P < 1.15 ? 600 : 0; F.off += s.inert * fo * GASMW / h; F.flare += s.inert * fr * GASMW / h; s.inert = s.inert * (1 - fo - fr) + (lg + makeup) * h;   // fuel gas keeps air out at low pressure
    ng = s.gasW + s.inert; for (let i = 0; i < N; i++) ng += s.gas[i] / o.MW[i]; s.P = ng * 8.314 * s.topK / GASV / 100;

    // column bottom and product tanks
    const inn = mR * h; s.sumpK += (s.botK - s.sumpK) * clamp(inn / (s.sump + inn), 0, 1); s.sump += inn + (R - Rv) * h - resOut * h; F.res = resOut;
    s.tanks.nap += nap * h / 730; s.tanks.ker += mK * h / 796; s.tanks.die += mG * h / 853; s.tanks.res += resOut * h / 969;
    s.acc.in += (m + (lg + makeup) * GASMW) * h; s.acc.out += (nap + F.off + F.flare + mK + mG + resOut) * h;
  }
  function step(dt) { let n = Math.max(1, Math.ceil(dt - 1e-9)); if (!(dt > 0)) return s.time; const d = dt / n; while (n--) tick(d); return s.time; }

  // ---------- tags ----------
  const live = {
    'TIME': () => s.time / 3600, 'LI-001': () => s.tank / 600, 'TI-001': () => D.tankC, 'PI-101': () => s.speed['P-101'] ? Math.max(0, 1.4 - ATM + pumpHead(s.feedVol, s.speed['P-101'])) : 0.39,
    'PI-102': () => s.speed['P-101'] ? Math.max(0, pumpHead(s.feedVol, s.speed['P-101'])) : 0,
    'JI-101': () => s.feedVol > 1 ? s.feedVol / 3600 * pumpHead(s.feedVol, s.speed['P-101']) * 100 / pumpEff(s.feedVol) : 0, 'FI-101': () => s.feed / 1000,
    'QI-100': () => s.hxQ.reduce((a, b) => a + b, 0), 'QI-108': () => s.hxQ[0] + s.hxQ[1] + s.hxQ[2], 'QI-109': () => s.hxQ[3] + s.hxQ[4] + s.hxQ[5],
    'TI-110': () => s.des, 'AI-110': () => 60 * Math.max(0.05, 1 - 0.95 * Math.min(1, s.wash / 33 * 662.4 / Math.max(s.feedVol, 1)) ** 0.3), 'FI-110': () => s.brine,
    'TI-120': () => s.t[6], 'QI-120': () => s.feed * (mixH(s.outK, s.P + 0.8 + 0.4 * (s.feed / o.total) ** 2) - o.hCrude(s.t[6] + K0)) / MW, 'QI-121': () => s.fuel * FUEL_LHV / MW, 'FI-120': () => s.fuel / 1000, 'VI-120': () => s.boiled, 'PI-120': () => s.P + 0.8 + 0.4 * (s.feed / o.total) ** 2, 'XA-120': () => s.trip ? 1 : 0,
    'TI-131': () => s.kerK - K0, 'TI-132': () => s.dieK - K0, 'TI-133': () => s.flashK - K0, 'TI-134': () => s.sumpK - K0, 'PI-133': () => s.P + 0.8, 'FI-130': () => s.reflux / 1000, 'FI-138': () => s.over / 1000, 'QI-130': () => s.paK + s.paG + s.refQ,
    'AI-131': () => s.cut1, 'AI-132': () => s.cut2, 'AI-133': () => s.cut3,
    'TI-140': () => s.drumK - K0, 'QI-140': () => s.Qc, 'QI-141': () => s.Qc - s.refQ, 'FI-141': () => s.flow.off / 1000, 'FI-142': () => s.flow.nap / 1000, 'FI-143': () => s.flow.sour / 1000, 'PSV-130': () => s.psv, 'FI-145': () => s.flow.flare / 1000,
    'FI-150': () => s.flow.over / 1000, 'FI-151': () => s.cuts.lpg / 1000, 'FI-152': () => s.cuts.ln / 1000, 'FI-153': () => s.cuts.hn / 1000, 'FI-154': () => s.flow.res / 1000,
    'LI-161': () => s.tanks.nap / 200, 'LI-162': () => s.tanks.ker / 200, 'LI-163': () => s.tanks.die / 200, 'LI-164': () => s.tanks.res / 200,
    'MB-100': () => s.acc.in > 0 ? (s.acc.in - s.acc.out - (inventory() - s.inv0)) / s.acc.in * 100 : 0,
  };
  for (let i = 0; i < 6; i++) { live['TI-10' + (i + 1)] = () => s.t[i + 1]; live['QI-10' + (i + 1)] = () => s.hxQ[i]; live['TI-11' + (i + 1)] = () => s.hotC[i]; }   // TI-111 to 116: hot stream leaving each exchanger
  // things a person can change. [read, write, lowest, highest]
  const cmd = {
    'HS-100': [() => +s.stop, v => { s.stop = v > 0; }, 0, 1], 'HS-120': [() => 0, v => { if (v) { if (furnaceTrip({ stop: s.stop, feedFrac: s.feedVol / D.feedM3h, outC: s.outK - K0 })) throw new Error('The cause of the trip is still there'); s.trip = ''; s.tripT = 0; } }, 0, 1],
    'E-107.AVAIL': [() => s.cool * 100, v => { s.cool = v / 100; }, 0, 100], 'C-101.RUN': [() => s.offRun, v => { s.offRun = v > 0 ? 1 : 0; }, 0, 1], 'IA-100.AVAIL': [() => s.air, v => { s.air = v > 0 ? 1 : 0; }, 0, 1], 'TI-100': [() => s.amb, v => { s.amb = v; }, 0, 50],
  };
  PUMPS.forEach(p => { cmd[p + '.RUN'] = [() => s.run[p], v => { s.run[p] = v > 0 ? 1 : 0; }, 0, 1]; });
  HX.forEach((e, i) => { cmd[`E-${e.slice(1)}.FOUL`] = [() => s.foul[i], v => { s.foul[i] = v; }, 0, 5]; });
  function find(tag) {
    if (live[tag]) return [live[tag]]; if (cmd[tag]) return cmd[tag];
    const k = tag.lastIndexOf('.'), id = k < 0 ? tag : tag.slice(0, k), part = k < 0 ? 'PV' : tag.slice(k + 1), l = L[id]; if (!l) return null;
    return { PV: [() => pvOf[id]()], SP: [() => l.sp, v => { l.sp = v; }, l.lo, l.hi], OUT: [() => l.out, v => { if (l.mode !== 'manual') throw new Error(id + ' is in auto. Put it in manual first'); l.out = v; }, 0, 100], MODE: [() => l.mode === 'auto' ? 1 : 0, v => { l.mode = v > 0 ? 'auto' : 'manual'; }, 0, 1], POS: [() => l.pos] }[part] || null;
  }
  function read(tag) { const f = find(tag); if (!f) throw new Error('No such tag: ' + tag); return f[0](); }
  // Returns '' if done, or a plain reason why not
  function set(tag, value) {
    const f = find(tag), v = value === 'auto' ? 1 : value === 'manual' ? 0 : Number(value);
    if (!f) return 'No such tag: ' + tag; if (!f[1]) return tag + ' is a reading, not something you can set';
    if (value === '' || value === null || !Number.isFinite(v)) return 'That is not a number'; if (v < f[2] || v > f[3]) return `${tag} must be between ${+f[2].toFixed(1)} and ${+f[3].toFixed(1)}`;
    try { f[1](v); return ''; } catch (e) { return e.message; }
  }
  start();
  // read-only facts about one loop, for faceplates
  const loop = id => { const l = L[id]; return l && { lo: l.lo, hi: l.hi, kp: l.kp, ti: l.ti, act: l.act, fail: l.fail, stroke: l.stroke }; };
  return { start, step, set, read, loop, tags: () => tagList, loops: () => Object.keys(L),pumps: () => PUMPS.slice(), commands: () => Object.keys(cmd), readings: () => Object.keys(live), tripReason: () => s.trip, design: C };
}
