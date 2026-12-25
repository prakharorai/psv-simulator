// The pump simulator as the crude charge pump, P-101. Its curve, its pipework and its valve become the plant's.
{
  const c = LIVE.curve, G0 = 9.81, metre = LIVE.rho * G0 / 1e5, top = c.shut - c.bend * c.best ** 2, d0 = PLANT.built.dia;     // bar for each metre of crude; bar at best efficiency
  LIQ.crude = { name: 'Crude oil', rho: t => LIVE.rho - 0.7 * (t - LIVE.T), nu: t => 8 * Math.exp(-0.022 * (t - LIVE.T)), pv: t => 0.05 * Math.exp(0.03 * (t - LIVE.T)), cp: 2 }; BOIL.crude = 400; FLUID.crude = ['#5b3a1c', '#3a2410'];
  Object.assign(CP, { Q0: c.best, H0: top / metre, D0: d0, eta0: c.effMax, motor: LIVE.motor, minFlow: 200, heatC: 1500, fricK: LIVE.friction / metre }); CP.suct.D = 0.489; CP.suct.L = 40; CP.Kv = LIVE.cv * Math.sqrt(LIVE.rho / 1000);
  headShape = q => (q < 0 ? c.shut : c.shut - c.bend * (q * c.best) ** 2) / top; etaShape = q => (q <= 0 ? 0 : Math.max(0.05, q * (2 - q))); valveTrim = x => Math.max(0, x); npshReq = (Q, n) => n * n * (2.2 + 1.6 * (Q / (c.best * Math.max(n, 0.05))) ** 2);
  const nu = LIQ.crude.nu(LIVE.T), loss = pipeLoss(LIVE.flow, CP.suct.D, CP.suct.L, nu, CP.suct.k), z = LIVE.suction / metre + loss, climb = (LIVE.back - LIVE.suction) / metre;
  Object.assign(CP_DEFAULT, { dia: SIZE.dia, valve: +LIVE.valve.toFixed(1), lift: +(climb + z).toFixed(2), level: +z.toFixed(2), liquid: 'crude', temp: LIVE.T, recycle: true });
  const run = CentrifugalPump.prototype.run; CentrifugalPump.prototype.run = function (...a) { Bridge.pump = this; return run.apply(this, a); };
  plantHost.hot.data = { kind: 'cf', exp: { cf: 0, pd: 0 }, guess: {}, said: { 'cf:throttle': ' ' }, set: { cf: { ...CP_DEFAULT }, pd: {} } };
  const m = () => Bridge.pump.avg;
  Bridge.size = () => ({ dia: Math.round(Bridge.pump.set.dia) });
  Bridge.rows = L => [['Flow', 'm³/h', 0, L.flow, m().Qp], ['Outlet pressure', 'barg', 1, L.outlet, m().pD - ATM], ['Shaft power', 'kW', 0, L.power, m().P], ['Valve open', '%', 0, L.valve, Bridge.pump.xv * 100]];
  Bridge.ready = () => { if (!LIVE.on) document.getElementById('row-trip')?.click(); };
}
