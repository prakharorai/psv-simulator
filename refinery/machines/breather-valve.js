// The breather valve simulator as the valves on the diesel tank, TK-163.
{
  const T = LIVE.tank; Object.assign(TANK, { D: T.D, H: T.H, V: T.V, area: T.V / T.H, roofV: T.roofV, pDes: T.pDes, vDes: T.vDes, burst: T.burst, collapse: T.collapse, Lmin: 0.5, Lmax: T.H * 0.98 }); Object.assign(SIZES, { 250: 0.25, 300: 0.3 });
  ERV.cda = 1.2; VALVES.n = SIZE.n; Object.assign(DEFAULTS, { pump: Math.round(LIVE.fill), liquid: 'diesel', weather: LIVE.rain ? 'rain' : 'calm', size: SIZE.dn, count: SIZE.n, setP: T.setP, setV: T.setV, erv: true, pad: false });
  const step = Tank.prototype.step; Tank.prototype.step = function (d) { Bridge.t = this; VALVES.n = this.set.count; return step.call(this, d); }; const reset = Tank.prototype.reset; Tank.prototype.reset = function (l) { Bridge.t = this; reset.call(this, l ?? LIVE.level * T.H); this.p = LIVE.p; };
  plantHost.hot.data = { exp: 0, guess: {}, said: { [EXPERIMENTS[0].id]: ' ' }, time: 10, set: { ...DEFAULTS }, level: LIVE.level * T.H };
  Bridge.size = () => ({ n: Bridge.t.set.count, dn: Bridge.t.set.size });
  Bridge.rows = L => [['Tank pressure', 'mbar', 1, L.p, Bridge.t.p], ['Diesel coming in', 'm³/h', 0, L.fill, Math.max(0, Bridge.t.pumping)], ['Tank level', '%', 0, L.level * 100, Bridge.t.level / T.H * 100], ['Air in', 'm³/h', 0, L.inn, Bridge.t.inn]];
  Bridge.note = () => `Cold rain would make the tank ask for ${Math.round(LIVE.coldRain / 10) * 10} m³/h of air.`;
}
