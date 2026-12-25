// Things that can go wrong in the treating units. As in the crude unit, a fault only breaks equipment; treating.js works out what follows.
export const FAULTS_B = {
  'recycle-compressor': { tag: 'C-220', says: 'Recycle compressor C-220 tripped on high vibration', on(s) { s.run['C-220'] = 0; s.lock['C-220.RUN'] = 'C-220 will not start: its vibration trip has to be inspected first'; }, off(s) { delete s.lock['C-220.RUN']; } },
  'diesel-runaway': { tag: 'TC-240', says: 'Fuel valve TV-240 on the diesel heater stuck open', on(s) { s.fx.fuelStuck = 60; }, off(s) { delete s.fx.fuelStuck; } },
  'exchanger-leak': { tag: 'E-240', says: 'Tubes in exchanger E-240 began to leak raw diesel into the treated diesel', on(s) { s.fx.leakMax = 0.08; }, off(s) { delete s.fx.leakMax; delete s.fx.leak; } },
  'gas-blowby': { tag: 'LC-240', says: 'Level valve LV-240 stuck wide open', on(s) { s.fx.levelStuck = true; }, off(s) { delete s.fx.levelStuck; } },
  'sulphur-plant': { tag: 'C-260', says: 'Air blower C-260 failed, and the sulphur plant with it', on(s) { s.run['C-260'] = 0; s.lock['C-260.RUN'] = 'C-260 will not start: a bearing has seized'; }, off(s) { delete s.lock['C-260.RUN']; } },
  'naphtha-sulphur': { tag: 'RX-210', says: 'A gap opened in the catalyst of RX-210, and naphtha began to slip past untreated', on(s) { s.fx.slipMax = 0.03; }, off(s) { delete s.fx.slipMax; delete s.fx.slip; } },
  'gas-plant-heat': { tag: 'P-201', says: 'Condensate pump P-201 stopped, and water began to back up into the reboiler', on(s) { s.run['P-201'] = 0; s.lock['P-201.RUN'] = 'P-201 will not start: its coupling has sheared'; }, off(s) { delete s.lock['P-201.RUN']; } },
};
// Moments worth writing down. [id, is it true now, what to say when it starts, what to say when it ends, seconds it must last]
export const FACTS_B = [
  ['recycle', p => p.s.speed['C-220'] < 0.4, 'No recycle gas moving through the reformer', 'Recycle gas is flowing', 3],
  ['rcoke', p => p.s.cokeRate > 1, 'Coke building fast on the reformer catalyst', 'Coke has stopped building fast', 30],
  ['short', p => p.s.Ph < 16, 'Hydrogen header running down: more is taken than made', 'Hydrogen header recovering', 30],
  ['loop', p => p.s.P < 45, 'Diesel reactor short of hydrogen pressure', 'Diesel reactor back at pressure', 30],
  ['wild', p => Math.max(...p.s.bed) > 430, 'Diesel reactor feeding its own fire: beds above 430 °C', 'Diesel reactor beds back below 430 °C', 3],
  ['low', p => p.s.V < 1.5, 'Separator V-240 almost empty of liquid', 'Liquid back in separator V-240', 2],
  ['blow', p => p.s.blow > 1, 'High-pressure gas blowing through into the stripper', 'No more gas blowing through', 1],
  ['test', p => p.s.Ps - 1.013 > 11, 'Stripper above 11 barg, the most the code allows while relieving', 'Stripper back under the code limit', 2],
  ['octane', p => p.s.ron < 94 && p.s.rf > 5, 'Reformate octane too low for gasoline', 'Reformate octane good again', 60],
  ['heavy', p => p.s.rvp > 78, 'LPG going out with the light naphtha', 'Light naphtha free of LPG again', 30],
  ['sour', p => p.s.Sd > 600 && p.s.die > 5, 'Diesel above its sulphur limit', 'Diesel back inside its sulphur limit', 30],
  ['flare', p => p.s.so2 > 1, 'Hydrogen sulphide burning at the flare', 'Flare clear of hydrogen sulphide', 10],
];
