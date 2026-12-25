// The compressor simulator as the off-gas compressor, C-101: a slow one-cylinder machine that lifts gas from the overhead drum to the fuel gas system.
{
  const b0 = PLANT.built.bore / 1000; delete GAS.h2; delete GAS.n2; Object.assign(GAS.ng, { name: 'Off-gas', MW: +LIVE.mw.toFixed(1), k: 1.12, Z: 0.98 });
  Object.assign(RC, { bore: SIZE.bore / 1000, stroke: 0.4, rod: 0.09, N0: 300, cda: 0.045, Vd: 0.6, psv: 9 * BAR, reseat: 8.4 * BAR, driver: 200, rodMax: 320 });
  const fitBore = b => { RC.bore = b / 1000; RC.area = Math.PI / 4 * RC.bore ** 2; RC.Vs = RC.area * RC.stroke; RC.cda = 0.045 * (RC.bore / b0) ** 2; };
  // the stroke is set so that the machine as built moves what the plant's does at normal suction
  const at = { speed: 300, header: LIVE.header, clear: 12, gas: 'ng', p1: 1.3, t1: 40, block: true, bore: PLANT.built.bore }, want = LIVE.rated / 3600;
  for (let i = 0; i < 6; i++) { fitBore(at.bore); const t = new Reciprocating(at); RC.stroke *= want / t.kgs; } fitBore(SIZE.bore);
  Object.assign(RC_DEFAULT, at, { bore: SIZE.bore, p1: +LIVE.suction.toFixed(2), t1: Math.round(LIVE.T) });
  const step = Reciprocating.prototype.step; Reciprocating.prototype.step = function (d) { Bridge.comp = this; if (this.fitted !== this.set.bore) { this.fitted = this.set.bore; const v = RC.Vs; fitBore(this.set.bore); if (this.V) { this.V *= RC.Vs / v; this.m *= RC.Vs / v; } } return step.call(this, d); };
  plantHost.hot.data = { kind: 'rc', exp: { cf: 0, rc: 0 }, guess: {}, said: { 'rc:loop': ' ' }, set: { cf: {}, rc: { ...RC_DEFAULT } } }; plantHost.hot.data.said['rc:' + EXPERIMENTS.rc[0].id] = ' ';
  Bridge.size = () => ({ bore: Bridge.comp.set.bore });
  Bridge.rows = L => [['Suction pressure', 'bara', 2, L.suction, Bridge.comp.P1 / BAR], ['Suction temperature', '°C', 0, L.T, Bridge.comp.T1 - C0], ['Gas it can move', 't/h', 1, L.most / 1000, Bridge.comp.kgs * 3.6]];
  Bridge.note = L => `The plant is sending it ${(L.kgh / 1000).toFixed(1)} t/h of off-gas now.`;
}
