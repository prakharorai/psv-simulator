// Things that can go wrong. A fault only changes the equipment: a pump stops, a valve sticks, a meter drifts.
// What happens next is worked out by plant.js, so any response, right, wrong or late, gives a real result.
// s is the plant's state, L its control loops. s.fx holds what is broken; s.lock says why something will not restart.
export const FAULTS = {
  'charge-pump': { tag: 'P-101', says: 'Charge pump P-101 tripped on motor overload', on(s) { s.run['P-101'] = 0; s.lock['P-101.RUN'] = 'P-101 will not start: its motor overload has tripped and needs an electrician'; }, off(s) { delete s.lock['P-101.RUN']; } },
  'reflux-pump': { tag: 'P-102', says: 'Reflux pump P-102 stopped: its seal failed', on(s) { s.run['P-102'] = 0; s.lock['P-102.RUN'] = 'P-102 will not start: its seal has failed'; }, off(s) { delete s.lock['P-102.RUN']; } },
  'condenser': { tag: 'E-107', says: 'Power lost to the condenser fans, E-107', on(s) { s.cool = 0; s.lock['E-107.AVAIL'] = 'The fans have no power, and it will not be back for hours'; }, off(s) { delete s.lock['E-107.AVAIL']; s.cool = 1; } },
  'desalter-water': { tag: 'D-110', says: 'Brine line from desalter D-110 plugged with sludge', on(s) { s.fx.plug = 0.15; }, off(s) { delete s.fx.plug; } },
  'stripping-steam': { tag: 'FC-136', says: 'Steam valve FV-136 broke its stem and dropped shut', on(s) { s.fx.noSteam = true; }, off(s) { delete s.fx.noSteam; } },
  'stuck-level': { tag: 'LC-134', says: 'Level transmitter LT-134 plugged and stuck', on(s) { s.fx.stuck = Math.max(0, Math.min(100, s.sump / 312) - 4); }, off(s) { delete s.fx.stuck; } },
  'fouling': { tag: 'E-106', says: 'Exchanger E-106 began to foul', on(s) { s.fx.foul = { i: 5, rate: 1.2, max: 12 }; }, off(s) { delete s.fx.foul; s.foul[5] = 0; } },
  'kerosene-meter': { tag: 'FC-131', says: 'Kerosene flow transmitter FT-131 began to read low', on(s) { s.fx.meter = 1; }, off(s) { delete s.fx.meter; } },
  'instrument-air': { tag: 'IA-100', says: 'Instrument air lost: the air compressor stopped', on(s) { s.air = 0; s.lock['IA-100.AVAIL'] = 'The air compressor will not restart'; }, off(s) { delete s.lock['IA-100.AVAIL']; s.air = 1; } },
};
// faults that grow with time, and exchangers being cleaned. dt in seconds
export function runFaults(s, L, dt) {
  const f = s.fx; if (f.foul) s.foul[f.foul.i] = Math.min(f.foul.max, s.foul[f.foul.i] + f.foul.rate * dt / 3600);
  if (f.meter > 0.8) f.meter = Math.max(0.8, f.meter - 0.2 * dt / 900);
  if (f.noSteam) L['FC-136'].pos = 0;
  s.clean.forEach((t, i) => { if (t > 0 && (s.clean[i] = Math.max(0, t - dt)) === 0) { s.foul[i] = 0; if (f.foul?.i === i) delete f.foul; } });
}
// Damage. Each kind happens once and stays. The limits are plain training values, chosen for the invented unit.
export const HARM = {
  coke: { name: 'Furnace tubes coked', why: 'More than 1 mm of coke was baked onto the tube walls. The furnace must be shut down and cleaned.' },
  relief: { name: 'Relief valves lifted to flare', why: 'Column pressure reached 3.5 barg, the last defence of the column.' },
  flood: { name: 'Column flooded and its bottom trays damaged', why: 'Liquid rose from the column bottom past the feed inlet and the lower trays.' },
  water: { name: 'Water flashed in the column and lifted the trays', why: 'More than 10 t/h of water turned to steam in the hot oil. Water swells about 1,600 times when it boils.' },
  liquid: { name: 'Liquid reached the off-gas compressor', why: 'The overhead drum overfilled. A gas compressor cannot swallow liquid, so it was wrecked.' },
  burst: { name: 'Column pushed past its test pressure', why: 'Pressure went above 4.55 barg, 1.3 times what the column is built for. The open relief valves could not pass the vapour fast enough. Flanges leak here, and the shell may be stretched.' },
  roof: { name: 'Diesel tank sucked in', why: 'Vacuum in the tank passed 10 mbar. The breather valve could not let air in fast enough, and a tank roof is far weaker against vacuum than it looks.' },
  mixture: { name: 'Fuel met air inside the unit', why: 'Fuel gas or oil was let in while there was still more than 5% oxygen in the column. One spark is enough.' },
  // the treating units
  rcoke: { name: 'Reformer catalyst coked', why: 'Coke passed 15% of the catalyst weight. Naphtha was sent over hot catalyst with too little hydrogen to protect it. The reformer has to stop for weeks to burn it off.' },
  poison: { name: 'Reformer catalyst poisoned', why: 'Sulphur covered the platinum. The reformer cannot make octane or hydrogen until it is stopped and cleaned.' },
  metal: { name: 'Diesel reactor overheated', why: 'A bed stayed above 470 °C. The steel wall loses strength there while it still holds 60 bar of hydrogen.' },
  srelief: { name: 'Stripper relief valve lifted to flare', why: 'The stripper reached 10 barg, its last defence.' },
  sburst: { name: 'Stripper pushed past its test pressure', why: 'Pressure went above 13 barg, 1.3 times what the stripper is built for. The open relief valve could not pass the gas fast enough.' },
  permit: { name: 'Sulphur dioxide limit broken', why: 'More than 6 tonnes went to air in a day. That is a report to the authorities, and people downwind can smell it.' },
};
// Moments worth writing down. [id, is it true now, what to say when it starts, what to say when it ends, seconds it must last]
export const FACTS = [
  ['feed', p => p.s.feedVol < 0.4 * p.D.feedM3h, 'Crude flow through the furnace fell below 40%', 'Crude is flowing through the furnace', 1],
  ['hot', p => p.s.skin > 520, 'Furnace tubes overheating: metal above 520 °C', 'Furnace tubes back below 520 °C', 1],
  ['coke', p => p.s.cokeRate > 0.02, 'Coke forming inside the furnace tubes', 'Coke stopped forming', 60],
  ['reflux', p => p.s.reflux < 0.1 * p.C.R0, 'No reflux reaching the column', 'Reflux is flowing', 5],
  ['naphtha', p => p.s.cut1 > 178 && p.s.flow.over > 10000, 'Kerosene is going overhead into the naphtha', 'Naphtha is light enough again', 30],
  ['drum', p => p.drum() > 0.95, 'Overhead drum full', 'Overhead drum level coming down', 5],
  ['press', p => p.s.P - 1.01325 > 1.5, 'Column pressure more than double normal', 'Column pressure under control', 5],
  ['limit', p => p.s.P - 1.01325 > 4.06, 'Column above 4.06 barg, the most the code allows while relieving', 'Column back under the code limit', 5],
  ['vacuum', p => p.s.vent.p < -6, 'Diesel tank past its vacuum design of 6 mbar', 'Diesel tank vacuum back inside design', 5],
  ['bottom', p => p.level() > 1, 'Column bottom overfull: liquid above the steam inlet', 'Column bottom back within its range', 5],
  ['black', p => p.s.flow.ent > 1000, 'Residue carried up into the diesel', 'Diesel clean again', 5],
  ['carry', p => p.s.carry > 1000, 'Water leaving the desalter with the crude', 'No more water in the crude', 5],
  ['steam', p => p.s.flow.st1 < 400, 'No stripping steam reaching the column', 'Stripping steam is flowing', 5],
  ['dry', p => p.s.over < 14000 * Math.min(1, p.s.feed / p.D.feedKgh) && p.s.outK > 600, 'Trays below the diesel draw running dry', 'Trays below the diesel draw wet again', 60],
  ['fire', p => p.s.fuel > p.FUELMAX * 0.985, 'Furnace burners at their limit', 'Furnace has firing to spare', 60],
];
