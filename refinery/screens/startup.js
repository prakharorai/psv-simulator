// Level 5: the rules of a start-up from cold. The learner may do anything in any order. The plant answers, and this keeps the list and the score.
import { HARM } from '../engine/faults.js';
import { PRODUCT, span } from './drills.js';

export function createStartup(def, plant, alarms, reg, guess = null) {
  const read = t => plant.read(t), now = () => read('TIME') * 3600, list = def.stages.flatMap((g, i) => g.tasks.map((t, j) => ({ ...t, stage: i, n: j }))), done = list.map(() => null), since = list.map(() => null);
  const s = { phase: 'run', helped: 0, stageAt: def.stages.map(() => null), end: null, endAt: null, steady: null, grade: null }, OP = { '>': (a, b) => a > b, '<': (a, b) => a < b };
  const right = guess ? guess.filter((id, i) => id === def.stages[i].id).length : 0;
  const stage = () => { const i = s.stageAt.findIndex(t => t === null); return i < 0 ? def.stages.length : i; };
  const bad = () => plant.tally().bad, worst = () => Object.entries(bad()).sort((a, b) => b[1] - a[1])[0];
  function tick() {
    if (s.phase === 'over') return false; const t = now();
    // a task counts once its readings are right. A wait only counts after everything before it in its own stage and all earlier stages
    list.forEach((q, i) => { if (done[i] !== null) return; if (q.wait && list.slice(0, i).some((_, k) => done[k] === null) || q.after && done[i - 1] === null) return; if (q.check.every(([a, o, b]) => OP[o](read(a), b))) { since[i] ??= t; if (t - since[i] >= (q.hold || 0)) done[i] = t; } else since[i] = null; });
    def.stages.forEach((g, i) => { if (s.stageAt[i] === null && list.every((q, k) => q.stage !== i || done[k] !== null)) s.stageAt[i] = t; });
    const broke = Object.keys(plant.harm()).length || worst()[1] / 1000 > def.spoil; if (broke && !s.endAt) { s.brokeAt = t; s.endAt = t + 300; }
    if (s.endAt && t >= s.endAt) return finish('lost'); if (!broke && stage() === def.stages.length) { s.steady ??= t; if (t - s.steady >= 3600) return finish('saved'); } if (t >= def.limit) return finish('down'); return false;
  }
  function finish(grade) { if (s.phase === 'over') return false; s.phase = 'over'; s.grade = grade; s.end = now(); s.result = report(); return true; }
  // "Do it for me"
  function help(i) { const q = list[i]; if (!q?.do) return; s.helped++; for (const [t, v] of q.do) { const no = plant.set(t, v); alarms.log({ type: 'operator', tag: t, value: v, text: `${nameOf(t)} set to ${v}, done for you`, ...(no ? { refused: no } : {}) }); } }
  const nameOf = t => { const id = t.split('.')[0], e = reg.get(id); return `${id} ${(e?.name || '').replace(/^[A-Z](?=[a-z])/, c => c.toLowerCase())}${/RAMP/.test(t) ? ' heating rate' : ''}`.trim(); };
  function timeline() {
    const out = [], add = (t, who, text, x = {}) => out.push({ t, who, text, ...x });
    for (const e of plant.events()) add(e.t, 'plant', e.type === 'harm' ? HARM[e.text].name : e.text, { kind: e.type, tag: e.tag }); s.stageAt.forEach((t, i) => { if (t !== null) add(t, 'plant', `Stage ${i + 1} done: ${def.stages[i].name.toLowerCase()}`, { kind: 'stage' }); });
    let acked = 0; for (const e of alarms.journal()) { if (e.type === 'raised') add(e.t, 'alarm', e.text, { pri: e.pri, tag: e.tag }); else if (e.type === 'flood') add(e.t, 'alarm', e.text, { kind: 'flood' }); else if (e.type === 'operator') add(e.t, 'you', e.text, { kind: 'operator', ...(e.refused ? { refused: e.refused } : {}) }); else if (e.type === 'acknowledged') acked++; }
    if (s.brokeAt && !Object.keys(plant.harm()).length) add(s.brokeAt, 'plant', `More than ${def.spoil} t of off-spec ${PRODUCT[worst()[0]]} in its tank`, { kind: 'harm' });
    out.sort((a, b) => a.t - b.t); return { rows: out, acked };
  }
  function report() {
    const harm = plant.harm(), broke = Object.keys(harm), sum = Object.values(bad()).reduce((a, b) => a + b, 0) / 1000, n = s.stageAt.filter(t => t !== null).length, line = timeline();
    const score = [
      { max: 4, got: broke.length ? 0 : 4, name: 'Nothing damaged', text: broke.length ? broke.map(k => `${HARM[k].name}, ${span(harm[k])} after you began. ${HARM[k].why}`).join(' ') : 'No explosion risk, no broken trays, no relief valve lifted.' },
      { max: 3, got: s.grade === 'saved' ? 3 : n >= 5 ? 1 : 0, name: 'On spec at full rate', text: s.grade === 'saved' ? `Running at ${Math.round(read('FC-101'))} m³/h on spec, ${span(s.end)} after a cold start.` : `${n} of ${def.stages.length} stages finished.` },
      { max: 2, got: right === def.stages.length ? 2 : right >= def.stages.length / 2 ? 1 : 0, name: 'Order predicted', text: `You put ${right} of ${def.stages.length} stages in the right place before starting.` },
      { max: 1, got: sum < def.spoil * 0.2 ? 1 : 0, name: 'Tanks kept clean', text: sum < 0.5 ? 'No off-spec product went to a tank.' : `${Math.round(sum)} t of off-spec product went to the tanks.` } ];
    return { id: 'startup', grade: s.grade, score, points: score.reduce((a, b) => a + b.got, 0), rows: line.rows, acked: line.acked, alarms: line.rows.filter(r => r.who === 'alarm' && !r.kind).length, helped: s.helped, failedAt: 0, start: 0, end: s.end, length: s.end, stages: s.stageAt.slice(), harm };
  }
  return { def, s, list, done, tick, stage, help, stop: () => finish(Object.keys(plant.harm()).length ? 'lost' : 'down'), timeline, result: () => s.result, now, next: () => { const g = stage(); return list.findIndex((q, i) => q.stage === g && done[i] === null); } };
}
