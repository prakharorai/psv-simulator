// The heat exchanger simulator as E-101: diesel on its way to the tank warms the cold crude. Crude is inside the tubes.
{
  Object.assign(FLUIDS.water, { name: 'Crude', rho: PLANTSIZES.CRUDE.rho, mu: PLANTSIZES.CRUDE.mu, k: PLANTSIZES.CRUDE.k, cp: () => LIVE.cpc }); Object.assign(FLUIDS.kero, { name: 'Diesel', rho: PLANTSIZES.DIESEL.rho, mu: PLANTSIZES.DIESEL.mu, k: PLANTSIZES.DIESEL.k, cp: () => LIVE.cph });
  Object.assign(START, { arr: 'counter', side: 'tubes', hot: 'kero', Thi: +LIVE.Thi.toFixed(1), Fh: +Math.max(LIVE.Fh, 1).toFixed(1), Tci: LIVE.Tci, Fc: +Math.max(LIVE.Fc, 20).toFixed(1), ctrl: 'man', valves: 'open', N: SIZE.N, L: SIZE.L, B: SIZE.B, plug: 0, Rc: LIVE.dirt.crude, Rh: +(LIVE.dirt.hot + LIVE.extra * 1e4).toFixed(1) });
  const step = Exchanger.prototype.step; Exchanger.prototype.step = function (d) { Bridge.hx = this; return step.call(this, d); };
  plantHost.hot.data = { set: { ...START }, chart: 'temp', ex: 0, stage: 'ask', choice: -1 };
  const o = () => Bridge.hx.v;
  Bridge.size = () => { const s = Bridge.hx.set; return { N: s.N, L: +s.L.toFixed(1), B: s.B }; };
  Bridge.rows = L => [['Heat moved', 'MW', 1, L.Q, o().Q / 1000], ['Diesel out', '°C', 0, L.Tho, o().Tho], ['Crude out', '°C', 0, L.Tco, o().Tco], ['Crude flow', 't/h', 0, L.Fc, Bridge.hx.cur.Fc]];
}
