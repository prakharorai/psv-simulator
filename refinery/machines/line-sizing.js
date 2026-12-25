// The line sizing simulator on one of the plant's pipes: S-02, cold crude, or S-11, overhead vapour.
{
  const gas = PLANT.tag === 'S-11', r = PLANTSIZES.ROUTE[PLANT.tag], i = NPS.indexOf(SIZE.nps), fit = { elb: r.elb, gate: r.gate, chk: r.chk };
  const line = gas ? { fl: 'gas', T: +LIVE.T.toFixed(0), P: +LIVE.P.toFixed(2), mw: +LIVE.mw.toFixed(1), z: 1, mu: LIVE.mu, flow: Math.round(LIVE.kgh / 100) * 100, fu: 'kg', mar: 10, svc: 'gas' } : { fl: 'liq', T: LIVE.T, P: +LIVE.P.toFixed(1), rho: +LIVE.rho.toFixed(1), mu: LIVE.mu, pv: 0.05, flow: +LIVE.flow.toFixed(1), fu: 'm3', mar: 10, svc: 'dis' };
  plantHost.hot.data = { tab: 'line', unit: 'bar', list: [], line: { lim: {}, i, sch: 'STD', mat: 'cs', eps: 0.046, L: r.L, dz: 0, kx: 0, dpEq: 0, ...line, fit } };
  const s = () => plantHost.hot.now().line, at = () => { const n = s(), rho = gas ? app.now.f.rho : n.rho; return PLANTSIZES.pipeDrop(PLANT.tag, NPS[n.i], gas ? n.flow : n.flow * rho, rho, n.mu); };
  Bridge.size = () => ({ nps: NPS[s().i] });
  Bridge.rows = L => [gas ? ['Flow', 't/h', 0, L.kgh / 1000, s().flow / 1000] : ['Flow', 'm³/h', 0, L.flow, s().flow], ['Pressure', 'barg', gas ? 2 : 1, L.P, s().P], ['Speed', 'm/s', 1, L.v, at().v], ['Pressure lost', 'bar', 2, L.dp, at().dp]];
  Bridge.note = () => 'The simulator sizes with a 10% margin on flow, as a line list would.';
}
