// The treating units: gas plant, naphtha treater, reformer, kerosene treater, diesel treater, hydrogen and sulphur recovery.
// They run on what the crude unit is making this second, and on each other: the reformer makes the hydrogen that the treaters use.
// Simpler than the crude unit on purpose: yields that shift with temperature, with time lags. Knows nothing about drawing.
import { clamp, lag } from './units.js';
import { makeLoop, runLoop } from './controls.js';
import { FAULTS_B, FACTS_B } from './treating-faults.js';
import { SIZED, reliefArea } from './sizes.js';

const K0 = 273.15, H2SCF = 2.016 * 0.45359237 / 379.5 / 1000, BBL = 0.158987;         // tonnes of hydrogen in a standard cubic foot; m3 in a barrel
const LOSS = 1.18;                                    // hydrogen taken for every tonne that reacts: the rest dissolves in the oil or is purged
const SG = { nap: 0.745, ker: 0.796, die: 0.853 }, SULPHUR = { nap: 300, ker: 1500, die: 9000 };            // ppm by weight
const DIRTY = 1 / Math.sqrt(9000), X500 = 1 / Math.sqrt(500) - DIRTY, WABT = 345 + K0;                       // the diesel reactor makes 500 ppm at this average temperature
const HEAT = [0.45, 0.32, 0.23];                      // where in the three beds the diesel reactions give off their heat
const RATED = { ln: 27.9, lpg: 7.4, nap: 69, ker: 63.2, die: 133.3 };                                        // t/h, from the build plan
const PSVK = 348 * 0.975 / 13160 / Math.sqrt(323 / 6);                                                      // API 520 gas flow, kg/h per mm2 and kPa: hydrogen-rich gas, molar mass 6, 50 C
const MID = 40, packs = p => 1 - 0.12 * ((MID / p) ** (1 / 1.4) - 1);                                     // bara between C-250's two cylinders, and how well the first one fills at a suction pressure
const need = (t, sg, scf) => t / sg / BBL * scf * H2SCF;                                                     // t/h of hydrogen for t/h of oil

const DEFS = () => {
  const f = (id, sp, hi, kp, ti, act, out, x = {}) => makeLoop({ id, sp, lo: 0, hi, kp, ti, act, out, stroke: 12, fail: 'closed', ...x });
  return [
    f('TC-201', 105, 150, 3, 400, -1, 50), f('FC-210', 100, 100, 0.5, 15, -1, 70), f('TC-210', 320, 400, 2, 150, -1, 50), f('TC-220', 500, 600, 3, 120, -1, 50),
    f('FC-230', 100, 100, 0.5, 15, -1, 70), f('TC-230', 300, 400, 2, 150, -1, 50), f('FC-240', 100, 100, 0.5, 15, -1, 70), f('TC-240', 325, 450, 4, 300, -1, 26),
    f('TC-243', 40, 100, 2, 200, 1, 17, { fail: 'open' }), f('PC-240', 60, 80, 6, 400, -1, 40), f('LC-240', 50, 100, 1.5, 200, 1, 50), f('PC-242', 6, 16, 3, 60, 1, 33, { fail: 'open' }), f('PC-250', 20, 40, 4, 200, 1, 19, { fail: 'open' }),
  ];
};
const WALK = 60;                                      // C an hour: the fastest the control system lets the diesel reactor's setpoint move, because a jump can start a runaway
const PUMPS = ['P-210', 'P-230', 'P-240', 'P-201', 'C-220', 'C-250', 'C-260'], SPARE = ['P-201B'];
let ready = null;                                     // the settled normal state, worked out once

export function createTreating(feed) {
  let s, L; const say = (type, text, tag) => { s.events.push({ t: s.time, type, text, ...(tag ? { tag } : {}) }); if (s.events.length > 500) s.events.shift(); };
  const hurt = id => { if (!s.harm[id]) { s.harm[id] = s.time; say('harm', id); } };
  const fresh = () => {
    L = Object.fromEntries(DEFS().map(l => [l.id, l])); L['TC-240'].ramp = WALK;
    s = { time: 0, idle: false, stop: false, air: 1, trip: '', tripT: 0, run: Object.fromEntries([...PUMPS.map(p => [p, 1]), ...SPARE.map(p => [p, 0])]), speed: Object.fromEntries([...PUMPS.map(p => [p, 1]), ...SPARE.map(p => [p, 0])]),
      f: { lpg: 7.4, ln: 27.9, nap: 69, ker: 63.2, die: 133.3 }, wet: 1.6, T201: 105, lpg: 7.4, ln: 27.9, rvp: 68, toGas: 1,
      Tn: 320, nHold: 69 / 60, Sn: 0.3, sample: 0.3, sampleT: 0, guard: 0, rf: 69, nUse: 0.16,
      Tr: 500, ron: 98, made: 2.07, rfm: 59.3, rlpg: 4.1, rfg: 3.5, coke: 5, cokeRate: 0, poison: 0, fire: 40,
      Tk: 300, Sk: 100, jet: 63.2, kUse: 0.2, Tin: 325, bed: [343, 352, 365], Tx: 304, P: 60, scf: 400, Srx: 500, Sd: 500, dUse: 1.1, want: 1.5, mk: 1.1, out240: 0, dheat: 3, off: 0, vent: 0, leak: 0, spare: 0, toTank: 1, die: 133.3,
      V: 15, iso: 0, byp: 0, blow: 0, Ps: 7.013, psv: 0, lifts: 0, relief: 0, push: 0, hotT: 0, Ph: 20, spill: 0.57, sg: 1.3, sHold: 1.3 / 30, sul: 1.25, so2: 0.1, day: 2.5, Tc: 1150,
      size: { 'C-250': { ...SIZED['C-250'].base }, 'PSV-240': { ...SIZED['PSV-240'].base } }, fx: {}, lock: {}, failed: [], events: [], harm: {}, fact: {}, bad: { lnp: 0, dsl: 0 }, slop: 0, acc: { in: 0, out: 0 }, inv0: 0 };
  };
  const eye = { get s() { return s; } };
  const mark = () => { for (const [id, f] of FACTS_B) s.fact[id] = { on: !!f(eye), t: 0 }; s.acc = { in: 0, out: 0 }; s.inv0 = inventory(); s.time = 0; s.events = []; s.harm = {}; s.bad = { lnp: 0, dsl: 0 }; s.slop = 0; s.lifts = 0; };
  function start() {
    if (!ready) { fresh(); mark(); s.f = feed(); for (let i = 0; i < 43200; i++) tick(1, s.f); s.coke = 5; s.poison = 0; ready = JSON.stringify([s, L]); }
    [s, L] = JSON.parse(ready); mark();
  }
  // While the crude unit starts from cold there is nothing to treat, so these units stand parked and nothing in them moves
  function park() {
    start(); Object.assign(s, { idle: true, f: { lpg: 0, ln: 0, nap: 0, ker: 0, die: 0 }, T201: 30, lpg: 0, ln: 0, nHold: 0, rf: 0, nUse: 0, Tn: 30, Tr: 30, made: 0, rfm: 0, rlpg: 0, rfg: 0, fire: 0, Tk: 30, jet: 0, kUse: 0, Tin: 30, bed: [30, 30, 30], Tx: 30, dUse: 0, want: 0, mk: 0, dheat: 0, die: 0, sg: 0, sHold: 0, sul: 0, so2: 0, Tc: 30, spill: 0, trip: 'Parked while the crude unit starts up' });
    for (const p in s.run) s.run[p] = s.speed[p] = 0; for (const k in L) { L[k].out = L[k].int = L[k].pos = 0; L[k].pv = pvOf[k](); } mark();
  }
  // everything held inside, in tonnes: oil on its way through, liquid in the separator, hydrogen in the header and the diesel loop
  const inventory = () => s.nHold + s.V * 0.8 + s.P / 60 + s.Ph / 120 + s.sHold;
  const pvOf = {
    'TC-201': () => s.T201, 'FC-210': () => s.shN ?? 100, 'TC-210': () => s.Tn, 'TC-220': () => s.Tr, 'FC-230': () => s.shK ?? 100, 'TC-230': () => s.Tk, 'FC-240': () => s.shD ?? 100, 'TC-240': () => s.Tin,
    'TC-243': () => s.bed[2] - s.Tin, 'PC-240': () => s.P, 'LC-240': () => s.V / 0.3, 'PC-242': () => s.Ps - 1.013, 'PC-250': () => s.Ph,
  };
  const heaterTrip = () => (s.stop ? 'Emergency stop' : s.speed['C-220'] < 0.4 ? 'Low recycle gas flow in the reformer' : s.Tr > 545 ? 'Reformer reactors too hot' : '');

  // ---------- one time step, dt in seconds. f: what the crude unit sends, t/h ----------
  function tick(dt, f) {
    if (s.idle) { s.time += dt; return; } const h = dt / 3600; s.time += dt; s.f = f;
    for (const k in L) { const l = L[k]; l.pv = pvOf[k](); if (l.sp !== l.goal) l.sp = l.ramp > 0 ? l.sp + clamp(l.goal - l.sp, -l.ramp * h, l.ramp * h) : l.goal; }
    const why = heaterTrip(); s.tripT = why ? s.tripT + dt : 0; if (!s.trip && s.tripT >= 5) { s.trip = why; say('trip', s.stop ? 'Heaters tripped by the emergency stop' : `Reformer heaters tripped by themselves: ${why.toLowerCase()}`, 'F-220'); }
    if (s.trip) L['TC-220'].out = L['TC-220'].int = 0; if (s.off || s.stop) L['TC-240'].out = L['TC-240'].int = 0; if (s.stop) for (const k of ['TC-210', 'TC-230']) L[k].out = L[k].int = 0;
    for (const k in L) runLoop(L[k], dt, s.air); const fx = s.fx; if (s.trip) L['TC-220'].pos = 0; if (s.off || s.stop) L['TC-240'].pos = 0; else if (fx.fuelStuck) L['TC-240'].pos = fx.fuelStuck; if (fx.levelStuck) L['LC-240'].pos = 100;
    const V = k => L[k].pos / 100; for (const p in s.speed) s.speed[p] = clamp(s.speed[p] + (s.run[p] && !(s.stop && /^P-2[134]0$/.test(p)) ? dt / 5 : -dt / 8), 0, 1); const n = s.speed;

    // what each treater takes: a share of the crude unit's make, up to 1.25 times what its pump was bought for. The rest goes to storage
    const share = (k, p) => Math.min(1, V(k) / 0.7) * n[p]; s.shN = share('FC-210', 'P-210') * 100; s.shK = share('FC-230', 'P-230') * 100; s.shD = share('FC-240', 'P-240') * 100;
    const take = (q, share, most) => Math.min(q * share / 100, 1.25 * most), fN = take(f.nap, s.shN, RATED.nap), fK = take(f.ker, s.shK, RATED.ker), fD = take(f.die, s.shD, RATED.die), ffD = fD / RATED.die;

    // gas plant: heat at the bottom of the column drives LPG up and out of the light naphtha
    const gas = f.lpg + f.ln, wet = Math.max(n['P-201'], n['P-201B']) > 0.5 ? 1.6 : 0.25; s.wet = lag(s.wet, wet, dt, wet < 1 ? 240 : 120);          // condensate that is not pumped away drowns the reboiler tubes
    s.T201 = lag(s.T201, 45 + 60 * Math.min(V('TC-201') / 0.5, s.wet) / (0.15 + 0.85 * Math.max(0.1, gas / 35.3)), dt, 300); if (s.T201 > 140) s.T201 = 140;
    const left = clamp((103 - s.T201) / 40, 0, 1); s.lpg = f.lpg * (1 - left); s.ln = f.ln + f.lpg * left; if (gas > 1) s.rvp = lag(s.rvp, 68 + 110 * left * Math.min(1.5, f.lpg / Math.max(f.ln, 1) / 0.265) - 0.5 * Math.max(0, s.T201 - 105), dt, 120);

    // naphtha treater. The sample of its product is taken once an hour
    s.Tn = lag(s.Tn, 240 + 160 * V('TC-210') / (0.3 + 0.7 * Math.max(0.1, fN / RATED.nap)), dt, 150); const out = s.nHold * 60, kN = 6.9 * Math.exp((s.Tn - 320) / 30) / Math.max(0.2, fN / RATED.nap) ** 0.8, okH = clamp(s.Ph / 10, 0, 1);
    const slip = fx.slip && !s.guard ? fx.slip : 0, napS = SULPHUR.nap * (Math.exp(-kN * okH) * (1 - slip) + slip); s.Sn = lag(s.Sn, s.guard ? Math.min(napS, 0.2) : napS, dt, 60); s.sampleT += dt; if (s.sampleT >= 3600) { s.sampleT = 0; s.sample = s.Sn; }
    const chN = need(fN, SG.nap, 100) * okH, sN = fN * SULPHUR.nap / 1e6; s.nUse = chN * LOSS; s.nHold += (fN + chN - sN * 1.063 - out) * h; s.rf = out;

    // reformer: hotter means more octane and hydrogen, less gasoline, and coke on the catalyst sooner
    const rec = n['C-220'], ffR = out / RATED.nap, q = 0.01 + 0.2 * (0.35 * ffR + 0.65 * rec); s.fire = lag(s.fire, 80 * V('TC-220'), dt, 20); s.Tr = Math.max(30, lag(s.Tr, 309.5 + s.fire / q, dt, s.trip ? 1800 : 12 / q));
    s.cokeRate = 10 / 7200 * Math.exp((s.Tr - 500) / 18) * Math.max(0.2, ffR) + (s.Tr > 400 ? 60 * ffR * (1 - rec) * Math.exp((s.Tr - 500) / 60) : 0); s.coke = Math.min(40, s.coke + s.cokeRate * h); if (s.coke > 15) hurt('rcoke');
    s.poison = clamp(s.poison + (0.06 * Math.max(0, s.Sn - 0.6) * ffR - (s.Sn < 1 && rec > 0.5 ? s.poison / 4 : 0)) * h, 0, 1); if (s.poison > 0.6) hurt('poison');
    const best = 98 + 0.35 * (s.Tr - 500) - 4 * Math.log(Math.max(0.3, ffR)) - 30 * s.poison - 1.2 * Math.max(0, s.coke - 5), conv = clamp((s.Tr - 430) / 40, 0, 1) * rec, ron = clamp(55 + (best - 55) * conv, 50, 106); s.ron = lag(s.ron, ron, dt, 200);
    const x = clamp((ron - 55) / 43, 0, 1), d = Math.max(0, ron - 98), yH = 0.03 * x + 0.0008 * d, yL = 0.06 * x + 0.0035 * d, yR = 1 - 0.14 * x - 0.007 * d; s.made = out * yH; s.rlpg = out * yL; s.rfm = out * yR; s.rfg = out - s.made - s.rlpg - s.rfm;

    // kerosene treater
    s.Tk = lag(s.Tk, 220 + 160 * V('TC-230') / (0.3 + 0.7 * Math.max(0.1, fK / RATED.ker)), dt, 150); const kK = 2.708 * Math.exp((s.Tk - 300) / 35) / Math.max(0.2, fK / RATED.ker) * okH; if (fK > 1) s.Sk = lag(s.Sk, SULPHUR.ker * Math.exp(-kK), dt, 120);
    const chK = need(fK, SG.ker, 150) * okH, sK = fK * Math.max(0, SULPHUR.ker - s.Sk) / 1e6; s.kUse = chK * LOSS; s.jet = fK + chK - sK * 1.063;

    // diesel treater. Three beds in a row, each hotter than the one before; cold hydrogen between them holds the rise
    const hc = 0.27 + 0.73 * ffD, avg = s.Tin + 0.5 * (s.bed[2] - s.Tin) + K0, ph = clamp(s.P / 60, 0.001, 1.2), dirty = SULPHUR.die * (1 + 0.004 * clamp(f.cut3 - 360, -40, 60)), fast = Math.exp(26000 * (1 / WABT - 1 / avg)) / Math.max(0.15, ffD), sour = p => 1 / (X500 * fast * p + 1 / Math.sqrt(dirty)) ** 2;
    const full = clamp(400 + 400 * Math.log(500 / sour(1)) / Math.log(50), 60, 1100); s.scf = full * ph ** 0.8; const chD = need(fD, SG.die, s.scf); s.dUse = chD * LOSS; const Srx = sour(ph ** 0.9);
    const heat = 0.13 * s.scf * ffD / hc, quench = T => 45 * V('TC-243') * Math.min(1, ph) / Math.max(0.6, hc) * clamp((T - 60) / 290, 0, 1.2); let into = s.Tin; s.dheat = lag(s.dheat, 12 * V('TC-240'), dt, 20);
    for (let i = 0; i < 3; i++) { const wild = Math.min(70, 3 * Math.exp((s.bed[i] - 428) / 10)) * Math.min(1, ph) * (ffD > 0.02 ? 1 : 0.3); s.bed[i] = lag(s.bed[i], into + heat * HEAT[i] + wild - (i ? quench(into) : 0), dt, 90); into = s.bed[i]; }
    s.hotT = Math.max(...s.bed) > 470 ? s.hotT + dt : 0; if (s.hotT > 30) hurt('metal');
    s.Tx = 60 + 0.8 * (s.bed[2] - 60) * (s.spare ? 0.985 : 1); s.Tin = lag(s.Tin, s.Tx + s.dheat / 0.15 / hc, dt, 200);
    const leak = s.spare ? 0 : fx.leak || 0; s.Srx = lag(s.Srx, Srx, dt, 120); s.Sd = lag(s.Sd, fD > 1 ? s.Srx * (1 - leak) + dirty * leak : s.Sd, dt, 120);
    const sD = fD * Math.max(0, dirty - (s.Srx * (1 - leak) + dirty * leak)) / 1e6, liquid = fD + chD - sD * 1.063;

    // hydrogen: made by the reformer, taken by three treaters. What is left over is let down to fuel gas
    if (s.Ph < 6 && s.run['C-250']) { s.run['C-250'] = 0; say('trip', 'Hydrogen compressor C-250 stopped itself on low suction pressure', 'C-250'); }
    const most = 2.5 * (s.size['C-250'].bore / SIZED['C-250'].base.bore) ** 2 * clamp((s.Ph + 1.013) / 21.013 * packs(s.Ph + 1.013) / packs(21.013), 0, 1.15) * n['C-250']; s.most = most; s.mk = Math.min(most, 2.8 * V('PC-240'));
    s.spill = 3 * V('PC-250') * clamp(s.Ph / 20, 0, 2); s.Ph = clamp(s.Ph + 120 * (s.made - s.nUse - s.kUse - s.mk - s.spill) * h, 0, 60); s.want = (chN + chK) / Math.max(okH, 0.05) * LOSS + need(fD, SG.die, full) * LOSS;
    const dump = s.vent ? s.P / 60 * 12 : 0, P1 = s.P;

    // high-pressure separator: hold a level, or the high-pressure gas behind it goes where only liquid should
    const push = Math.sqrt(clamp(s.P / 60, 0, 2)), open = (s.iso ? 0 : V('LC-240')) + s.byp / 100, inn = liquid / 0.8 * h, lets = 2 * 166.6 * open * push * h, gone = Math.min(lets, s.V + inn); s.V = s.V + inn - gone; let over = 0; if (s.V > 30) { over = s.V - 30; s.V = 30; } s.die = gone * 0.8 / h + over * 0.8 / h; 
    const dry = clamp(1 - s.V / 0.6, 0, 1) * (lets > inn ? 1 : 0); s.blow = lag(s.blow, 20 * open * dry * s.P / 60, dt, 3); const bleed = s.blow * 0.1;
    s.P = clamp(s.P + 60 * (s.mk - s.dUse - dump - bleed) * h, 0, 80);

    // stripper: a low-pressure column downstream. 0.1 s steps, because gas breaking through fills it in seconds
    const m = Math.max(1, Math.ceil(dt / 0.1)), hh = h / m, area = reliefArea(s.size['PSV-240']); s.relief = 0;
    for (let i = 0; i < m; i++) { const g = s.Ps - 1.013; if (s.psv ? g < 9.3 : g >= 10) { s.psv = s.psv ? 0 : 1; if (s.psv) { s.lifts++; say('trip', 'Stripper relief valve PSV-240 opened', 'PSV-240'); hurt('srelief'); } else say('fact', 'Stripper relief valve PSV-240 shut again', 'PSV-240'); }
      const w = s.psv ? area * PSVK * s.Ps * 100 * clamp((g - 9.3) / 0.7, 0.05, 1) : 0; s.relief += w / 1000 / m; s.Ps = Math.max(1.013, s.Ps + (60 * ffD + s.blow * 1000 / 6 - 180 * V('PC-242') * s.Ps / 7 - w / 6) * 8.314 * 323 / 40 / 100 * hh); }
    s.push = s.Ps - 1.013 > 13 ? s.push + dt : 0; if (s.push > 3) hurt('sburst');

    // sulphur: washed out of the gas with amine, then burned to liquid sulphur. With the plant down, all of it burns at the flare
    const acid = s.sHold * 30; s.sHold += (sN + sK + sD - acid) * h; s.sg = acid; const on = n['C-260'] > 0.5; s.Tc = lag(s.Tc, on ? 1150 : 200, dt, on ? 300 : 1800); const got = on && s.Tc > 900 ? 0.96 : 0; s.sul = acid * got; s.so2 = 2 * acid * (1 - got); s.day += (s.so2 - s.day / 24) * h; if (s.day > 6) hurt('permit');

    const kg = 1000 * h; if (s.toGas) { if (s.rvp > 78 && s.ln > 1) s.bad.lnp += s.ln * kg; } else s.slop += s.ln * kg; if (s.toTank) { if (s.Sd > 600 && s.die > 1) s.bad.dsl += s.die * kg; } else s.slop += s.die * kg;
    // mass balance: every tonne in and out, sulphur counted as hydrogen sulphide where it leaves the oil
    const h2s = (sN + sK + sD) * 0.063;
    s.acc.in += (gas + fN + fK + fD) * h; s.acc.out += (s.lpg + s.ln + s.rfm + s.rlpg + s.rfg + s.jet + s.die + acid + h2s + s.spill + (chN + chK + chD) * (LOSS - 1)) * h + (s.mk - s.dUse) * h - (s.P - P1) / 60;
    if (fx.leakMax) fx.leak = Math.min(fx.leakMax, (fx.leak || 0) + fx.leakMax * dt / 900); if (fx.slipMax) fx.slip = Math.min(fx.slipMax, (fx.slip || 0) + fx.slipMax * dt / 300);
    for (const [id, g, yes, no, hold] of FACTS_B) { const z = s.fact[id], now = !!g(eye); if (now === z.on) z.t = 0; else if ((z.t += dt) >= hold) { z.on = now; z.t = 0; say('fact', now ? yes : no); } }
  }

  // ---------- tags ----------
  const live = {
    'FI-200': () => s.f.lpg + s.f.ln, 'FI-201': () => s.lpg, 'FI-202': () => s.ln, 'AI-201': () => s.rvp,
    'FI-210': () => s.rf, 'AI-210': () => s.sample, 'FI-211': () => s.nUse,
    'FI-220': () => s.rfm, 'AI-220': () => s.ron, 'FI-221': () => s.made, 'FI-222': () => s.rlpg, 'FI-223': () => s.rfg, 'FI-224': () => 60 * s.speed['C-220'], 'QI-220': () => s.fire / 0.88, 'XA-220': () => (s.trip ? 1 : 0),
    'AI-223': () => clamp((15 - s.coke) / Math.max(s.cokeRate, 1e-5) / 24, 0, 999), 'AI-224': () => s.coke, 'AI-225': () => Math.min(166, s.poison / 0.006),
    'FI-230': () => s.jet, 'AI-230': () => s.Sk, 'FI-231': () => s.kUse, 'FI-240': () => s.die, 'AI-240': () => s.Sd, 'AI-241': () => s.Srx, 'TI-240': () => s.Tx, 'TI-241': () => s.bed[0], 'TI-242': () => s.bed[1], 'TI-243': () => s.bed[2], 'QI-240': () => s.dheat / 0.88, 'FI-241': () => s.mk, 'PSV-240': () => s.psv, 'FI-245': () => s.relief + (s.vent ? s.P / 60 * 30 : 0),
    'FI-250': () => s.nUse + s.kUse + s.mk, 'FI-252': () => s.spill, 'FI-253': () => s.made - s.want, 'FI-260': () => s.sul, 'FI-264': () => s.sg, 'FI-265': () => s.so2, 'FI-266': () => s.day, 'TI-260': () => s.Tc,
    'MB-200': () => (s.acc.in > 0 ? (s.acc.in - s.acc.out - (inventory() - s.inv0)) / s.acc.in * 100 : 0),
  };
  // how hard the reactors bend the light: outlet of each reformer reactor. The first one drops most
  [['TI-221', 60], ['TI-222', 30], ['TI-223', 15]].forEach(([t, d]) => { live[t] = () => s.Tr - (s.idle ? 0 : d * clamp((s.ron - 55) / 43, 0, 1.2) * clamp(s.rf / 20, 0, 1)); });
  const flag = (k, a = 1) => [() => s[k], v => { s[k] = v > 0 ? a : 0; }, 0, 1], cmd = {
    'HS-200': [() => +s.stop, v => { s.stop = v > 0; }, 0, 1],
    'HS-220': [() => 0, v => { if (!v) return; if (s.idle) throw new Error('These units are parked while the crude unit starts up'); const w = heaterTrip(); if (w) throw new Error('The cause of the trip is still there: ' + w.toLowerCase()); if (!s.air) throw new Error('No instrument air: the fuel valves cannot open'); s.trip = ''; s.tripT = 0; }, 0, 1],
    'HS-205': flag('toGas'), 'HS-245': flag('toTank'), 'HS-240': flag('off'), 'HS-241': flag('iso'), 'HS-246': flag('vent'),
    'HS-215': [() => s.guard, v => { if (v > 0 && s.rf > 5) throw new Error('The guard bed can only be swung in with the naphtha stopped: less than 5 t/h moving'); s.guard = v > 0 ? 1 : 0; }, 0, 1],
    'HS-247': [() => s.spare, v => { if (v > 0 && s.shD > 60) throw new Error('The spare exchanger is smaller. Cut the diesel feed to 60% or less first'); s.spare = v > 0 ? 1 : 0; }, 0, 1],
    'LC-240.BYP': [() => s.byp, v => { s.byp = v; }, 0, 100],
  };
  for (const p of [...PUMPS, ...SPARE]) cmd[p + '.RUN'] = [() => s.run[p], v => { if (v > 0 && p === 'C-250' && s.Ph < 8) throw new Error('C-250 will not start: the hydrogen header is below 8 barg'); s.run[p] = v > 0 ? 1 : 0; }, 0, 1];
  function find(tag) {
    if (live[tag]) return [live[tag]]; if (cmd[tag]) return cmd[tag]; const k = tag.lastIndexOf('.'), id = k < 0 ? tag : tag.slice(0, k), part = k < 0 ? 'PV' : tag.slice(k + 1), l = L[id]; if (!l) return null;
    return { PV: [() => pvOf[id]()], SP: [() => l.sp, v => { l.goal = v; if (!l.ramp) l.sp = v; }, l.lo, l.hi], GOAL: [() => l.goal], OUT: [() => l.out, v => { if (l.mode !== 'manual') throw new Error(id + ' is in auto. Put it in manual first'); l.out = v; }, 0, 100], MODE: [() => (l.mode === 'auto' ? 1 : 0), v => { l.mode = v > 0 ? 'auto' : 'manual'; }, 0, 1], POS: [() => l.pos] }[part] || null;
  }
  function fit(tag, size) { const d = SIZED[tag]; if (d?.area !== 'B') return `${tag} cannot be resized`; const z = Object.fromEntries(Object.keys(d.base).map(q => [q, size?.[q]])), e = d.check(z); if (e) return e; s.size[tag] = z; say('size', `${tag} now has a new size: ${d.say(z)}`, tag); return ''; }
  function machine(tag) {
    const d = SIZED[tag], z = s.size[tag]; if (!z) return null; const x = {};
    if (tag === 'C-250') Object.assign(x, { kgh: s.mk * 1000, most: s.most * 1000, rated: 2500, mw: 2.4, suction: s.Ph + 1.013, mid: MID, header: 76, T: 40, on: s.speed[tag] > 0.5 });
    if (tag === 'PSV-240') Object.assign(x, { set: 10, op: s.Ps - 1.013, load: 20000 * Math.max(0.05, s.P / 60), up: s.P, mw: 6, k: 1.38, Z: 1, T: 50, area: reliefArea(z), open: s.psv });
    return { tag, machine: d.machine, size: { ...z }, built: { ...d.base }, says: d.say(z), time: s.time, live: x };
  }
  function fail(id) { const f = FAULTS_B[id]; if (!f) throw new Error('No such fault: ' + id); if (s.failed.includes(id)) return; f.on(s, L); s.failed.push(id); say('fault', f.says, f.tag); }
  function mend(id) { const i = s.failed.indexOf(id); if (i < 0) return; FAULTS_B[id].off(s, L); s.failed.splice(i, 1); }
  return {
    start, park, tick, find, fail, mend, fit, machine, lock: t => s.lock[t], air: v => { s.air = v; }, idle: () => s.idle, failed: () => s.failed.slice(), events: () => s.events, harm: () => ({ ...s.harm }), tally: () => ({ bad: { ...s.bad }, slop: s.slop, lifts: s.lifts }),
    loops: () => Object.keys(L), loop: id => { const l = L[id]; return l && { lo: l.lo, hi: l.hi, kp: l.kp, ti: l.ti, act: l.act, fail: l.fail, stroke: l.stroke }; }, pumps: () => PUMPS.slice(), standbys: () => SPARE.slice(), readings: () => Object.keys(live), commands: () => Object.keys(cmd), tripReason: () => s.trip, sized: () => Object.keys(SIZED).filter(t => SIZED[t].area === 'B'),
  };
}
