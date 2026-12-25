// The finish test for Phase 1. Used by the command-line tests and by the page.
// [what, tag, target from the build plan]
export const TARGETS = [
  ['Crude feed, m³/h', 'FC-101', 662], ['Crude feed, t/h', 'FI-101', 572],
  ['LPG, t/h', 'FI-151', 7.4], ['Light naphtha, t/h', 'FI-152', 27.9], ['Heavy naphtha, t/h', 'FI-153', 69.0],
  ['Kerosene, t/h', 'FC-131', 63.2], ['Diesel, t/h', 'FC-132', 133.3], ['Residue, t/h', 'FI-154', 271.8],
  ['Naphtha and kerosene cut, °C', 'AI-131', 165], ['Kerosene and diesel cut, °C', 'AI-132', 230], ['Diesel and residue cut, °C', 'AI-133', 360],
  ['Heat recovered into the crude, MW', 'QI-100', 92], ['Cold preheat, MW', 'QI-108', 34], ['Hot preheat, MW', 'QI-109', 58],
  ['Heat added by the furnace, MW', 'QI-120', 57.5], ['Fuel fired, MW', 'QI-121', 65], ['Crude boiled at the furnace outlet, vol%', 'VI-120', 57],
  ['Heat removed in the column, MW', 'QI-130', 51],
  ['Desalter, °C', 'TI-110', 130], ['Furnace inlet, °C', 'TI-120', 270], ['Furnace outlet, °C', 'TC-120', 360], ['Furnace outlet, bara', 'PI-120', 2.8],
  ['Flash zone, °C', 'TI-133', 359], ['Flash zone, bara', 'PI-133', 2.4], ['Column top, °C', 'TC-130', 124], ['Column top, barg', 'PC-130', 0.6],
  ['Kerosene draw, °C', 'TI-131', 177], ['Diesel draw, °C', 'TI-132', 268], ['Column bottom, °C', 'TI-134', 345],
  ['Stripping steam to the column, t/h', 'FC-136', 4], ['Stripping steam for diesel, t/h', 'FC-137', 2],
  ['Condensing the naphtha and steam, MW', 'QI-141', 19], ['Charge pump rise, bar', 'PI-102', 25], ['Charge pump power, kW', 'JI-101', 610],
];
export const LIMIT = 3, BALANCE = 0.1, DRIFT = 0.1;   // percent
// low and high are the extremes of each target tag over the last 12 hours
export function judge(plant, low, high) {
  const rows = TARGETS.map(([what, tag, target]) => {
    const value = plant.read(tag), off = (value - target) / target * 100, drift = (high[tag] - low[tag]) / Math.abs(target) * 100;
    return { what, tag, target, value, off, drift, ok: Math.abs(off) <= LIMIT && drift <= DRIFT };
  });
  const balance = plant.read('MB-100');
  return { rows, balance, balanceOk: Math.abs(balance) <= BALANCE, hours: plant.read('TIME'), ok: rows.every(r => r.ok) && Math.abs(balance) <= BALANCE };
}
// Runs a day in slices so a page can stay responsive. Call next() until it returns a result.
export function dayTest(plant) {
  plant.start(); const low = {}, high = {}; for (const [, t] of TARGETS) { low[t] = Infinity; high[t] = -Infinity; }
  return function next(seconds = 600) {
    plant.step(seconds); const h = plant.read('TIME');
    if (h >= 12) for (const [, t] of TARGETS) { const v = plant.read(t); low[t] = Math.min(low[t], v); high[t] = Math.max(high[t], v); }
    return h >= 24 - 1e-6 ? judge(plant, low, high) : null;
  };
}
