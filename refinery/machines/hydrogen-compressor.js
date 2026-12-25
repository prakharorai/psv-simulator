// The compressor simulator as the hydrogen compressor, C-250. It has two cylinders in a row; this is the first, from the header at 20 barg to 40 bara.
{
  const b0 = PLANT.built.bore / 1000; delete GAS.n2; Object.assign(GAS.h2, { name: 'Hydrogen', MW: LIVE.mw, k: 1.4, Z: 1.01 });
  Object.assign(RC, { bore: SIZE.bore / 1000, stroke: 0.3, rod: 0.08, N0: 300, cda: 0.012, Vd: 0.12, psv: 50 * BAR, reseat: 46.5 * BAR, driver: 1200, rodMax: 420 });
  const fitBore = b => { RC.bore = b / 1000; RC.area = Math.PI / 4 * RC.bore ** 2; RC.Vs = RC.area * RC.stroke; RC.cda = 0.012 * (RC.bore / b0) ** 2; };
  const at = { speed: 300, header: LIVE.mid, clear: 12, gas: 'h2', p1: 21, t1: 40, block: true, bore: PLANT.built.bore }, want = LIVE.rated / 3600;
  for (let i = 0; i < 6; i++) { fitBore(at.bore); const t = new Reciprocating(at); RC.stroke *= want / t.kgs; } fitBore(SIZE.bore);
  Object.assign(RC_DEFAULT, at, { bore: SIZE.bore, p1: +LIVE.suction.toFixed(1), t1: Math.round(LIVE.T) });
  const step = Reciprocating.prototype.step; Reciprocating.prototype.step = function (d) { Bridge.comp = this; if (this.fitted !== this.set.bore) { this.fitted = this.set.bore; const v = RC.Vs; fitBore(this.set.bore); if (this.V) { this.V *= RC.Vs / v; this.m *= RC.Vs / v; } } return step.call(this, d); };
  plantHost.hot.data = { kind: 'rc', exp: { cf: 0, rc: 0 }, guess: {}, said: { 'rc:loop': ' ' }, set: { cf: {}, rc: { ...RC_DEFAULT } } }; plantHost.hot.data.said['rc:' + EXPERIMENTS.rc[0].id] = ' ';
  Bridge.size = () => ({ bore: Bridge.comp.set.bore });
  Bridge.rows = L => [['Suction pressure', 'bara', 1, L.suction, Bridge.comp.P1 / BAR], ['Suction temperature', '°C', 0, L.T, Bridge.comp.T1 - C0], ['Gas it can move', 't/h', 2, L.most / 1000, Bridge.comp.set.gas === 'h2' ? Bridge.comp.kgs * 3.6 : NaN]].filter(r => r[4] === r[4]);
  Bridge.note = L => `The plant is taking ${(L.kgh / 1000).toFixed(2)} t/h of hydrogen through it now.`;
}
