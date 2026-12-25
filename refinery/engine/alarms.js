// The alarm system. Like a real one, it only watches: it reads tags and never changes the plant.
// Each alarm is raised after its condition has held for `delay` seconds, and clears once the value
// is back past the limit by the deadband. An alarm stays in the list until it has cleared and been acknowledged.
// More than flood.count alarms raised in flood.window seconds is an alarm flood.
const TEST = {
  H: (v, a) => v > a.limit, HH: (v, a) => v > a.limit, L: (v, a) => v < a.limit, LL: (v, a) => v < a.limit,
  DEV: (v, a) => v > a.limit, ON: v => v >= 0.5, OFF: v => v < 0.5,
};
const CLEAR = {
  H: (v, a) => v < a.limit - a.db, HH: (v, a) => v < a.limit - a.db, L: (v, a) => v > a.limit + a.db, LL: (v, a) => v > a.limit + a.db,
  DEV: (v, a) => v < a.limit - a.db, ON: v => v < 0.5, OFF: v => v >= 0.5,
};

export function createAlarms(read, data) {
  const flood = data.flood, defs = data.alarms.map((d, i) => ({ db: 0, delay: 0, ...d, id: `${d.tag} ${d.kind}`, n: i }));
  const ids = new Set(defs.map(a => a.id)); if (ids.size !== defs.length) throw new Error('Two alarms share a tag and kind');
  let st, raised, journal, flooding, floodAt, peak;
  function reset() {
    st = {}; for (const a of defs) st[a.id] = { active: false, acked: true, since: null, at: null, cleared: null, value: null, times: 0 };
    raised = []; journal = []; flooding = false; floodAt = null; peak = 0;
  }
  const now = () => read('TIME') * 3600;
  const value = a => a.kind === 'DEV' ? (read(a.tag + '.MODE') ? Math.abs(read(a.tag) - read(a.tag + '.SP')) : 0) : read(a.tag);
  const note = e => { journal.push(e); if (journal.length > 4000) journal.splice(0, 1000); };

  // call after every simulated second (or after a longer step; delays are counted in simulated time)
  function check() {
    const t = now();
    for (const a of defs) {
      const s = st[a.id], v = value(a); s.value = v;
      if (s.off) { if (TEST[a.kind](v, a)) continue; s.off = false; }                        // not armed until it has been normal once
      if (!s.active) {
        if (TEST[a.kind](v, a)) { s.since ??= t; if (t - s.since >= a.delay) { s.active = true; s.acked = false; s.at = t; s.cleared = null; s.times++; raised.push(t); note({ t, type: 'raised', id: a.id, tag: a.tag, pri: a.pri, text: a.text, value: v }); } }
        else s.since = null;
      } else if (CLEAR[a.kind](v, a)) { s.active = false; s.since = null; s.cleared = t; note({ t, type: 'cleared', id: a.id, tag: a.tag, pri: a.pri, text: a.text, value: v }); }
    }
    while (raised.length && raised[0] <= t - flood.window) raised.shift();
    peak = Math.max(peak, raised.length);
    const f = raised.length > flood.count;
    if (f !== flooding) { flooding = f; if (f) floodAt = t; note({ t, type: f ? 'flood' : 'flood over', text: f ? `Alarm flood: ${raised.length} alarms in ${flood.window / 60} minutes` : 'Alarm flood over', count: raised.length }); }
  }
  function ack(id) { const s = st[id]; if (!s || s.acked) return false; s.acked = true; const a = defs.find(d => d.id === id); note({ t: now(), type: 'acknowledged', id, tag: a.tag, pri: a.pri, text: a.text }); return true; }
  // what an operator sees: alarms that are active, or have cleared but not been acknowledged. Newest first.
  function list() {
    return defs.filter(a => st[a.id].active || !st[a.id].acked).map(a => { const s = st[a.id]; return { ...a, ...s, state: s.active ? (s.acked ? 'acknowledged' : 'new') : 'cleared, not acknowledged' }; })
      .sort((x, y) => (y.cleared ?? y.at) - (x.cleared ?? x.at) || x.pri - y.pri);
  }
  function counts() { const c = { 1: 0, 2: 0, 3: 0, new: 0, shown: 0 }; for (const a of defs) { const s = st[a.id]; if (s.active) c[a.pri]++; if (!s.acked) c.new++; if (s.active || !s.acked) c.shown++; } return c; }
  // for a cold unit: an alarm that would already be on waits until its reading has been normal once
  const armLater = () => { for (const a of defs) st[a.id].off = TEST[a.kind](value(a), a); };
  reset();
  return {
    check, armLater, ack, list, counts, reset, defs: () => defs, state: id => st[id],
    ackAll: () => defs.filter(a => !st[a.id].acked).forEach(a => ack(a.id)),
    rate: () => raised.length, flood: () => flooding, floodSince: () => floodAt, peak: () => peak,
    log: e => note({ t: now(), ...e }), journal: () => journal,
  };
}
// 0:00:00 style time for a number of simulated seconds; days shown once past 24 hours
export function clock(sec) {
  sec = Math.max(0, Math.floor(sec)); const d = Math.floor(sec / 86400), h = Math.floor(sec / 3600) % 24, m = Math.floor(sec / 60) % 60, s = sec % 60, p = n => String(n).padStart(2, '0');
  return (d ? `Day ${d + 1} ` : '') + `${p(h)}:${p(m)}:${p(s)}`;
}
