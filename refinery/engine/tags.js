// The one tag list, made searchable. The map, the drawings, the control room and the missions all look tags up here.
// Knows nothing about drawing. A tag belongs to its area, "crude" or "treating" (and must be on all three screens there), "refinery" (outside the crude unit) or "sim" (the simulator's own).
const VAR = { F: 'flow', T: 'temperature', P: 'pressure', L: 'level', A: 'analysis', I: 'electric current', Q: 'heat', J: 'power', V: 'vapour share', H: 'hand', X: 'trip' };
const JOB = { C: 'controller', T: 'transmitter', V: 'control valve', I: 'indicator', S: 'switch', A: 'alarm', G: 'gauge on the vessel' };
const KIT = { TK: 'tank', RX: 'reactor', P: 'pump', E: 'heat exchanger or cooler', D: 'desalter', F: 'furnace', T: 'tower', V: 'vessel', C: 'compressor', X: 'flare', S: 'stream (a pipe and what flows in it)', U: 'unit', PSV: 'pressure safety valve', BV: 'breather valve', R: 'refinery stream', PR: 'product', IA: 'instrument air', SM: 'steam supply', FG: 'fuel gas supply', CW: 'cooling water' };

export function createTags(T) {
  const home = T.area || 'crude', by = new Map(), add = e => { if (by.has(e.tag)) Object.assign(by.get(e.tag), { ...e, ...by.get(e.tag) }); else by.set(e.tag, e); };
  for (const e of T.equipment) add({ ...e, type: 'equipment', area: home });
  for (const e of T.lines) add({ ...e, type: 'line', area: home });
  for (const e of T.systems) add({ ...e, type: 'unit', area: home });
  for (const e of T.refinery) add({ ...e, type: e.tag.startsWith('R-') ? 'stream' : e.tag.startsWith('PR-') ? 'product' : 'unit', area: 'refinery' });
  const reading = {}; for (const g of T.groups) for (const t of g.tags) reading[t.tag] = { ...t, group: g.name };
  for (const l of T.loops) {
    const r = reading[l.tag];
    add({ ...r, what: l.what, read: l.read, on: l.on, type: 'controller', loop: l.tag, sensor: l.sensor.tag, valve: l.valve.tag, area: home });
    add({ ...l.sensor, type: 'transmitter', loop: l.tag, at: r.at, unit: r.unit, digits: r.digits, area: home });
    add({ ...l.valve, type: 'valve', loop: l.tag, at: l.on, area: home });
  }
  for (const r of Object.values(reading)) if (!by.has(r.tag)) add({ ...r, type: r.sim ? 'simulator' : r.calc ? 'calculated' : 'indicator', area: r.sim ? 'sim' : home });
  // switches. P-101.RUN and the like belong to P-101, which is already here
  const part = {}; for (const c of T.commands) { part[c.tag] = c; const id = c.tag.split('.')[0]; if (!by.has(id)) add({ ...c, tag: id, reads: c.tag, type: /^HS/.test(id) ? 'switch' : c.kind || 'indicator', area: home }); }
  const base = t => t.split('.')[0], get = t => by.get(base(t)) || null;
  // the item on the map that a tag opens: itself, its loop's valve, or the pipe or equipment where it is measured
  const place = t => { const e = get(t); if (!e) return null; return e.type === 'controller' || e.type === 'valve' ? e.loop : e.type === 'transmitter' ? e.at : e.at && !e.read ? e.at : e.tag; };
  // the tag that reads this one's live value, if it has one
  const value = t => { const e = get(t); return !e ? null : e.loop || (reading[e.tag] || part[e.tag] ? e.tag : e.reads || null); };
  // what each part of a tag means, in words
  function decode(t) {
    const [l, n] = base(t).split('-'), e = get(t); if (!e) return [];
    if (KIT[l] && (['equipment', 'line', 'unit', 'stream', 'product', 'standby'].includes(e.type) || /^(IA|SM|FG|CW)$/.test(l))) return [[l, KIT[l]], [n, 'its number']];
    return [[l[0], VAR[l[0]] || ''], [l[1], JOB[l[1]] || ''], [n, e.loop ? 'the loop it belongs to' : 'its number']];
  }
  const all = area => [...by.values()].filter(e => !area || e.area === area);
  return { get, all, place, value, decode, home, reading: t => reading[t] || part[t] || null, base, has: t => by.has(base(t)) };
}
// the map's places joined to the list's names, so that nothing is named twice
export function joinMap(M, T) {
  const reg = createTags(T), valve = Object.fromEntries(T.loops.map(l => [l.tag, l.valve.name])), j = o => { const e = reg.get(o.tag); if (!e) throw new Error('Not in the tag list: ' + o.tag); return { ...o, name: valve[o.tag] || e.name, what: e.what, ...(e.read ? { read: e.read } : {}) }; };
  return { ...M, ...(M.unit ? { unit: j(M.unit), shared: j(M.shared) } : {}), items: M.items.map(j), lines: M.lines.map(j), blocks: M.blocks.map(j), streams: M.streams.map(j) };
}
