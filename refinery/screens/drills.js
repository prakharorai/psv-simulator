// Level 6: the rules of a fault drill, and what is written down afterwards. No drawing in here, so the tests can play every drill.
// A drill breaks one thing in the plant, watches, and measures. It never changes the plant in any other way.
import { HARM } from '../engine/faults.js';

export const PRODUCT = { nap: 'naphtha', ker: 'kerosene', die: 'diesel', res: 'residue', lnp: 'light naphtha', dsl: 'diesel' };
const HOLD_DOWN = 900;                                    // seconds a unit must stay safely stopped to count as "shut down safely"
export const span = s => (s < 90 ? `${Math.round(s)} s` : s < 5400 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1)} h`);
const put = (v, d) => { const t = v.toFixed(d); return Number(t) === 0 ? t.replace('-', '') : t; };

// what the plant looks like when it is stopped and safe
const DOWN = [['FC-101', -1, 50], ['QI-121', -1, 1], ['PC-130', -2, 2.5]];

export function createDrill(def, plant, alarms, reg, faultAt = 120) {
  const read = t => plant.read(t), isDown = r => (def.down || DOWN).every(([t, lo, hi]) => r(t) >= lo && r(t) < hi), now = () => read('TIME') * 3600, t0 = now(), first = plant.tally();
  const s = { id: def.id, phase: 'watch', failedAt: null, firstAlarm: null, firstMove: null, good: null, down: null, named: [], endAt: null, end: null, grade: null };
  const nBefore = plant.events().length;
  const spoiled = () => { const b = plant.tally().bad; return Object.fromEntries(Object.keys(b).map(k => [k, (b[k] - first.bad[k]) / 1000])); };
  const worst = () => Object.entries(spoiled()).sort((a, b) => b[1] - a[1])[0];
  const met = () => def.goal.map(([tag, lo, hi, say]) => { const v = read(tag); return { tag, say, v, ok: v >= lo && v <= hi }; });
  // call after every simulated second
  function tick() {
    if (s.phase === 'over') return false; const t = now();
    if (s.phase === 'watch') { if (t - t0 >= faultAt) { plant.fail(def.id); s.failedAt = t; s.phase = 'fault'; } return false; }
    const since = t - s.failedAt, broke = Object.keys(plant.harm()).length || worst()[1] > def.spoil;
    if (broke && !s.endAt) { s.brokeAt = t; s.endAt = t + 300; }                                     // five more minutes, to see what it does
    if (!broke) {
      if (met().every(g => g.ok)) s.good ??= t; else s.good = null; if (isDown(read)) s.down ??= t; else s.down = null;
      if (s.good !== null && since >= def.least && t - s.good >= def.hold) return finish('saved');
      if (s.down !== null && t - s.down >= HOLD_DOWN && since >= def.least && s.good === null) return finish('down');
    }
    if (s.endAt && t >= s.endAt) return finish('lost'); if (since >= def.limit) return finish('down'); return false;
  }
  function finish(grade) { if (s.phase === 'over') return false; s.phase = 'over'; s.end = now(); s.grade = grade; s.result = report(); return true; }
  const stop = () => finish(s.failedAt === null ? 'down' : Object.keys(plant.harm()).length || worst()[1] > def.spoil ? 'lost' : met().every(g => g.ok) ? 'saved' : 'down');
  function name(id) { if (s.phase === 'over' || s.named.includes(def.id)) return false; const ok = s.phase === 'fault' && id === def.id; s.named.push(id); alarms.log({ type: 'guess', ok, text: ok ? 'Named the fault correctly' : s.phase === 'watch' ? 'Named a fault before anything had failed' : 'Named the wrong fault' }); return ok; }

  // ---------- what happened, in one list with three voices: the plant, the alarms, the learner ----------
  function timeline() {
    const out = [], z = s.failedAt ?? t0, add = (t, who, text, x = {}) => out.push({ t: t - z, who, text, ...x });
    for (const e of plant.events()) if (e.t >= t0) add(e.t, 'plant', e.type === 'harm' ? HARM[e.text].name : e.text, { kind: e.type, tag: e.tag });
    let acked = 0; for (const e of alarms.journal()) {
      if (e.t < t0) continue; if (e.type === 'raised') add(e.t, 'alarm', e.text, { pri: e.pri, tag: e.tag, ...(def.clue.includes(e.id) ? { clue: true } : {}) });
      else if (e.type === 'flood') add(e.t, 'alarm', e.text, { kind: 'flood' }); else if (e.type === 'operator' || e.type === 'guess') add(e.t, 'you', e.text, { kind: e.type, ...(e.type === 'guess' ? { ok: e.ok } : {}), ...(e.refused ? { refused: e.refused } : {}) }); else if (e.type === 'acknowledged') acked++;
    }
    const w = worst(); if (w[1] > def.spoil && s.brokeAt && !Object.keys(plant.harm()).length) add(s.brokeAt, 'plant', `More than ${def.spoil} t of off-spec ${PRODUCT[w[0]]} in its tank`, { kind: 'harm' });
    out.sort((a, b) => a.t - b.t); return { rows: out, acked };
  }
  // ---------- the score. Every line says what was measured ----------
  function report() {
    const harm = plant.harm(), broke = Object.keys(harm), w = worst(), line = timeline(), goal = met(), rows = line.rows, a = rows.find(r => r.who === 'alarm' && r.t >= 0), m = rows.find(r => r.who === 'you' && r.kind === 'operator' && r.t >= 0), d = t => reg.reading(t)?.digits ?? 1, u = t => reg.reading(t)?.unit || '';
    const miss = goal.filter(g => !g.ok).map(g => `${g.tag} read ${put(g.v, d(g.tag))} ${u(g.tag)}`.trim()), sum = Object.values(spoiled()).reduce((x, y) => x + y, 0), gi = s.named.indexOf(def.id), damaged = broke.length > 0, spoilt = w[1] > def.spoil;
    const score = [
      { max: 4, got: damaged ? 0 : 4, name: 'Nothing damaged', text: damaged ? broke.map(k => `${HARM[k].name}, ${span(harm[k] - s.failedAt)} after the fault. ${HARM[k].why}`).join(' ') : def.intact || 'No tubes coked, no relief valve lifted, no trays broken.' },
      { max: 3, got: s.grade === 'saved' ? 3 : s.grade === 'down' ? 1 : 0, name: 'Plant back in hand', text: s.grade === 'saved' ? `Held for ${span(def.hold)}: ${goal.map(g => g.say).join(', ')}.` : s.grade === 'down' ? `${isDown(read) ? 'The unit is stopped and safe, but it is not making anything' : 'Nothing broke, but the fault was not put right'}. Still off: ${miss.join(', ') || 'not steady for long enough'}.` : miss.length ? `Not reached. At the end ${miss.join(', ')}.` : 'The readings looked right at the end, but only after the damage was done.' },
      { max: 2, got: gi === 0 ? 2 : gi > 0 ? 1 : 0, name: 'Fault named', text: gi === 0 ? 'Right the first time.' : gi > 0 ? `Right on try ${gi + 1}.` : s.named.length ? 'You named something else.' : 'You did not say what had failed.' },
      { max: 1, got: sum < def.spoil * 0.4 ? 1 : 0, name: 'Tanks kept clean', text: sum < 0.5 ? 'No off-spec product went to a tank.' : `${Math.round(sum)} t of off-spec product went to the tanks, mostly ${PRODUCT[w[0]]}.` },
    ];
    const n = rows.filter(r => r.who === 'alarm' && r.t >= 0 && !r.kind).length;
    return { id: def.id, grade: s.grade, score, points: score.reduce((x, y) => x + y.got, 0), rows, acked: line.acked, alarms: n, clues: rows.filter(r => r.clue && r.t >= 0).length, firstAlarm: a?.t ?? null, firstMove: m?.t ?? null, length: s.end - (s.failedAt ?? t0), stopped: isDown(read), failedAt: s.failedAt, end: s.end, start: t0, harm: Object.fromEntries(broke.map(k => [k, harm[k] - s.failedAt])), spoil: spoilt ? w : null };
  }
  return { def, s, tick, stop, name, met, timeline, spoiled, now, since: () => (s.failedAt === null ? 0 : now() - s.failedAt), result: () => s.result };
}

// Plays a list of steps against a drill: `at` counts from the first alarm after the fault. Used by the tests and by nothing on the page
export function createPlayer(steps, plant, alarms, drill, delay = 0) {
  let i = 0, base = null, seen = alarms.journal().length; const said = [];
  return function tick() {
    if (drill.s.phase !== 'fault') return; if (base === null) { const j = alarms.journal(); for (; seen < j.length; seen++) if (j[seen].type === 'raised' && j[seen].t >= drill.s.failedAt) { base = j[seen].t; break; } if (base === null) return; }
    while (i < steps.length) { const q = steps[i]; if (drill.now() - base < q.at + delay) return; if (q.when) { const v = plant.read(q.when[0]); if (!(q.when[1] === '<' ? v < q.when[2] : v > q.when[2])) return; }
      const no = plant.set(...q.set); alarms.log({ type: 'operator', tag: q.set[0], text: q.say, value: q.set[1], ...(no ? { refused: no } : {}) }); said.push([q.say, no]); i++; }
  };
}
