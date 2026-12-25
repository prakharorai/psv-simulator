// After a run: what happened, why it scored what it scored, and a timeline in three voices (the plant, the alarms, you).
// Also shows the test runs from tests/faults.mjs, so that the right response and no response can be compared. Draws only; it is handed finished results.
import { PRODUCT, span } from './drills.js';

export const GRADE = r => (r.grade === 'saved' ? 'Saved' : r.grade === 'lost' ? 'Lost' : r.stopped ? 'Shut down safely' : 'Not lost, not saved');
const WHO = { plant: 'What failed', alarm: 'What the alarms said', you: 'What you did' };
// time as an operator would say it, counted from the fault
export const mark = s => { const a = Math.abs(Math.round(s)), h = Math.floor(a / 3600), m = Math.floor(a / 60) % 60, q = String(a % 60).padStart(2, '0'); return (s < -0.5 ? '−' : '') + (h ? `${h}:${String(m).padStart(2, '0')}:${q}` : `${m}:${q}`); };
// neighbours in the same voice at the same moment share a row
export function groupRows(rows) { const out = []; for (const r of rows) { const l = out[out.length - 1]; if (l && l.who === r.who && r.t - l.t <= 5 && r.kind !== 'harm' && l.items[0].kind !== 'harm') l.items.push(r); else out.push({ t: r.t, who: r.who, items: [r] }); } return out; }

export function startDebrief(E) {
  const { box, el, reg } = E, NS = 'http://www.w3.org/2000/svg', sv = (t, p = {}, ...k) => { const e = document.createElementNS(NS, t); for (const [a, b] of Object.entries(p)) e.setAttribute(a, b); e.append(...k.flat().filter(x => x !== null && x !== undefined)); return e; };
  let redraw = null; const show = (...k) => { const d = redraw; box.replaceChildren(el('div', { className: 'db' }, ...k)); box.scrollTop = 0; d?.(); };
  new ResizeObserver(() => { if (box.clientWidth) redraw?.(); }).observe(box);

  // ---------- trends of a few telling readings, every run on the same axes, with the events of the chosen run underneath ----------
  // runs: [{ key, name, trend: { t, v }, rows }]
  function chart(tags, runs, chosen, zero) {
    const wrap = el('figure', { className: 'dbchart' }), tip = el('div', { className: 'dbtip', hidden: true }), hold = el('div', { className: 'dbsvg' }), pick = runs.find(r => r.key === chosen);
    if (runs.length > 1) wrap.append(el('div', { className: 'dbkey' }, ...runs.map(r => el('span', { className: 'k ' + r.key + (r.key === chosen ? ' on' : '') }, el('i'), r.name))));
    wrap.append(hold, tip);
    const draw = () => {
      const W = Math.max(280, hold.clientWidth), L = 8, R = 54, ph = 78, gap = 30, lane = 22, x0 = Math.min(...runs.map(r => r.trend.t[0])), x1 = Math.max(...runs.map(r => r.trend.t.at(-1))), X = t => L + (t - x0) / (x1 - x0) * (W - L - R), H = tags.length * (ph + gap) + 3 * lane + 40, s = sv('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Trends of ${tags.join(', ')} with the events of the run. The same events are listed in the table below.` });
      const Ys = tags.map((tag, i) => {
        const top = i * (ph + gap) + 22, r = reg.reading(tag) || {}, all = runs.flatMap(q => q.trend.v[i]); let lo = Math.min(...all), hi = Math.max(...all); const pad = Math.max((hi - lo) * .08, Math.abs(hi) * .01, .5); lo -= pad; hi += pad; const Y = v => top + ph - (v - lo) / (hi - lo) * ph;
        s.append(sv('rect', { x: L, y: top, width: W - L - R, height: ph, class: 'plot' }), sv('text', { x: L, y: top - 7, class: 'ct' }, sv('tspan', { class: 'cb' }, tag), ` ${r.name || ''}${r.unit ? ', ' + r.unit : ''}`), sv('text', { x: W - R + 6, y: top + 12, class: 'cx' }, (hi - pad).toFixed(r.digits ? Math.min(1, r.digits) : 0)), sv('text', { x: W - R + 6, y: top + ph - 2, class: 'cx' }, (lo + pad).toFixed(r.digits ? Math.min(1, r.digits) : 0)));
        for (const q of [...runs].sort((a, b) => (a.key === chosen) - (b.key === chosen))) s.append(sv('path', { d: 'M' + q.trend.t.map((t, k) => `${X(t).toFixed(1)} ${Y(q.trend.v[i][k]).toFixed(1)}`).join('L'), class: `ln ${q.key}${q.key === chosen ? ' on' : ''}` })); return Y;
      });
      const bot = tags.length * (ph + gap) + 8, xz = X(0); if (zero) { s.append(sv('path', { d: `M${xz} 22V${bot + 3 * lane}`, class: 'zero' })); }
      ['plant', 'alarm', 'you'].forEach((w, j) => { const y = bot + j * lane + lane / 2; s.append(sv('path', { d: `M${L} ${y}H${W - R}`, class: 'rail' })); for (const e of pick.rows.filter(r => r.who === w)) { const x = X(e.t), cl = `ev ${w}${e.kind === 'harm' ? ' harm' : ''}${e.clue ? ' clue' : ''}`; s.append(w === 'plant' ? sv('rect', { x: x - 4, y: y - 6, width: 8, height: 12, class: cl }) : w === 'alarm' ? sv('path', { d: `M${x} ${y - 6}L${x + 6} ${y + 5}H${x - 6}Z`, class: cl }) : sv('circle', { cx: x, cy: y, r: 5.5, class: cl })); } s.append(sv('text', { x: L + 2, y: y - 7, class: 'cl' }, { plant: 'Plant', alarm: 'Alarms', you: pick.key === 'you' ? 'You' : 'Operator' }[w])); });
      const step = [60, 120, 300, 600, 1200, 1800, 3600, 7200, 14400, 28800].find(q => (x1 - x0) / q <= (W < 500 ? 4 : 8)) || 28800; for (let t = Math.ceil(x0 / step) * step; t <= x1; t += step) s.append(sv('text', { x: Math.min(W - 18, Math.max(16, X(t))), y: H - 8, class: 'cx', 'text-anchor': 'middle' }, !t && zero ? 'fault' : step >= 3600 ? `${t / 3600} h` : `${t / 60} min`));
      const cross = sv('path', { class: 'cross', d: '' }); s.append(cross); hold.replaceChildren(s);
      const move = e => { const b = s.getBoundingClientRect(), x = Math.max(L, Math.min(W - R, e.clientX - b.left)), t = x0 + (x - L) / (W - L - R) * (x1 - x0); cross.setAttribute('d', `M${x} 22V${bot + 3 * lane}`); const at = q => { const T = q.trend.t; if (t < T[0] || t > T.at(-1)) return null; let k = 0; while (k < T.length - 1 && Math.abs(T[k + 1] - t) <= Math.abs(T[k] - t)) k++; return k; };
        const near = pick.rows.filter(r => Math.abs(X(r.t) - x) < 7).slice(0, 4); tip.replaceChildren(el('b', { textContent: mark(t) }), ...tags.map((tag, i) => el('div', {}, `${tag}: `, runs.map(q => { const k = at(q); return k === null ? null : `${runs.length > 1 ? q.name.toLowerCase() + ' ' : ''}${q.trend.v[i][k]}`; }).filter(Boolean).join(', '))), ...near.map(r => el('div', { className: 'e', textContent: r.text }))); tip.hidden = false; const fw = wrap.clientWidth; tip.style.left = Math.min(Math.max(0, x + 14), Math.max(0, fw - tip.offsetWidth - 4)) + 'px'; if (x > fw / 2) tip.style.left = Math.max(0, x - tip.offsetWidth - 12) + 'px'; };
      s.addEventListener('pointermove', move); s.addEventListener('pointerdown', move); s.addEventListener('pointerleave', () => { tip.hidden = true; cross.setAttribute('d', ''); });
    };
    redraw = draw; return wrap;
  }

  // ---------- the timeline ----------
  function table(rows, mine) {
    const L = { ...WHO, you: mine ? WHO.you : 'What the operator did' }, cell = g => el('td', { className: 'c ' + g.who, 'data-l': L[g.who] }, ...g.items.map(r => el('p', { className: [r.kind === 'harm' ? 'harm' : '', r.kind === 'fault' ? 'fault' : '', r.clue ? 'clue' : '', r.kind === 'flood' ? 'fl' : ''].join(' ').trim() }, r.pri ? el('span', { className: 'p p' + r.pri, textContent: r.pri, title: ['', 'High', 'Medium', 'Low'][r.pri] + ' priority' }) : '', r.tag && r.who === 'alarm' ? el('b', { textContent: r.tag + ' ' }) : '', r.text, r.refused ? el('small', { textContent: ` Refused: ${r.refused}` }) : '', r.clue ? el('small', { textContent: ' Points at the cause' }) : '')));
    return el('table', { className: 'dbt' }, el('thead', {}, el('tr', {}, el('th', { textContent: 'Time' }), ...['plant', 'alarm', 'you'].map(w => el('th', { textContent: L[w] })))), el('tbody', {}, ...groupRows(rows).map(g => el('tr', { className: g.items[0].kind === 'fault' ? 'zero' : '' }, el('td', { className: 'tm', textContent: mark(g.t) }), ...['plant', 'alarm', 'you'].map(w => (w === g.who ? cell(g) : el('td', { className: 'no' })))))));
  }
  const scoreList = (r, me) => el('ol', { className: 'dbs' }, ...r.score.map(s => el('li', {}, el('span', { className: 'pts' + (s.got === s.max ? ' full' : s.got ? '' : ' nil'), textContent: `${s.got} of ${s.max}` }), el('div', {}, el('b', { textContent: s.name }), el('p', { textContent: me ? s.text : s.text.replace(/^You did/, 'The operator did').replace(/^You named/, 'The operator named') })))));
  const btn = (textContent, onclick, className = '') => el('button', { textContent, onclick, className });
  const sums = (r, mine) => { const you = mine ? 'you' : 'the operator', bits = [`${r.alarms} alarm${r.alarms === 1 ? '' : 's'}`]; if (r.firstAlarm !== null && r.firstAlarm !== undefined) bits.push(`the first ${span(Math.max(1, r.firstAlarm))} after the fault`); bits.push(r.firstMove === undefined ? `${span(r.length)} of plant time` : r.firstMove === null ? `${you} changed nothing` : `${you} first acted after ${span(Math.max(1, r.firstMove))}`); return bits.join(', ') + '.'; };

  // def: the drill. mine: the learner's result and trend, or null when only the tests are shown
  function drill(def, tests, mine, nav = []) {
    const runs = [...(mine ? [{ key: 'you', name: 'Your run', ...mine }] : []), { key: 'right', name: 'Right response', r: tests.right, trend: tests.right.trend }, { key: 'none', name: 'No response', r: tests.none, trend: tests.none.trend }].map(q => ({ ...q, rows: q.r.rows })); let cur = runs[0].key;
    const paint = keep => {
      const q = runs.find(x => x.key === cur), r = q.r, me = cur === 'you', top = keep ? box.scrollTop : 0;
      show(el('header', { className: 'dbh ' + r.grade }, el('div', {}, el('p', { className: 'dbg', textContent: GRADE(r) }), el('h2', { textContent: def.name }), el('p', { textContent: sums(r, me) })), el('p', { className: 'dbp' }, el('b', { textContent: r.points }), ' of 10')),
        el('div', { className: 'dbseg', role: 'group', 'aria-label': 'Which run' }, ...runs.map(x => { const b = btn(x.name, () => { cur = x.key; paint(true); }); b.setAttribute('aria-pressed', String(x.key === cur)); return b; })),
        el('h3', { textContent: 'Why this score' }), scoreList(r, me), chart(def.show, runs, cur, true), el('h3', { textContent: 'Timeline, counted from the fault' }), table(r.rows, me),
        r.acked ? el('p', { className: 'note', textContent: `${r.acked} alarms acknowledged. Acknowledging says “I have seen it”. It changes nothing in the plant.` }) : '',
        el('h3', { textContent: 'What was going on' }), ...def.why.map(t => el('p', { className: 'pr', textContent: t })), def.slow ? el('p', { className: 'note', textContent: def.slow }) : '',
        el('h3', { textContent: 'A good response' }), el('ol', { className: 'dbr' }, ...def.right.map(s => el('li', { textContent: s.say }))), el('p', { className: 'pr', textContent: `The same moves ten minutes late: ${tests.late.grade === 'saved' ? 'still saved' : tests.late.grade === 'down' ? 'nothing broken, but not put right either' : `lost, ${tests.late.sum}`}. A wrong move, “${def.wrong.name.replace(/^[A-Z](?=[a-z])/, c => c.toLowerCase())}”: ${tests.wrong.grade}, ${tests.wrong.sum}.` }),
        nav.length ? el('div', { className: 'acts' }, ...nav.map(([t, f], i) => btn(t, f, i ? '' : 'go'))) : ''); if (keep) box.scrollTop = top;
    }; paint(false);
  }
  function startup(def, tests, mine, nav = []) {
    const runs = [...(mine ? [{ key: 'you', name: 'Your run', ...mine }] : []), { key: 'right', name: 'In the right order', r: tests.right, trend: tests.right.trend }].map(q => ({ ...q, rows: q.r.rows })); let cur = runs[0].key;
    const paint = keep => { const q = runs.find(x => x.key === cur), r = q.r, me = cur === 'you', top = keep ? box.scrollTop : 0;
      show(el('header', { className: 'dbh ' + r.grade }, el('div', {}, el('p', { className: 'dbg', textContent: r.grade === 'saved' ? 'Up and running' : r.grade === 'lost' ? 'Lost' : 'Not finished' }), el('h2', { textContent: 'Start-up from cold' }), el('p', { textContent: `${span(r.length)} of plant time, ${r.alarms} alarms${me && r.helped ? `, ${r.helped} tasks done for you` : ''}.` })), el('p', { className: 'dbp' }, el('b', { textContent: r.points }), ' of 10')),
        runs.length > 1 ? el('div', { className: 'dbseg', role: 'group', 'aria-label': 'Which run' }, ...runs.map(x => { const b = btn(x.name, () => { cur = x.key; paint(true); }); b.setAttribute('aria-pressed', String(x.key === cur)); return b; })) : '',
        el('h3', { textContent: 'Why this score' }), scoreList(r, me), chart(tests.show, runs, cur, false), el('h3', { textContent: 'Timeline, counted from the cold start' }), table(r.rows, me),
        el('h3', { textContent: 'Why the order matters' }), el('ol', { className: 'dbr' }, ...def.stages.map(s => el('li', {}, el('b', { textContent: s.name + '. ' }), s.why))), el('h3', { textContent: 'Seven wrong ways, tried in the plant' }), el('ul', { className: 'dbr' }, ...tests.wrong.map(w => el('li', {}, el('b', { textContent: w.name + ': ' }), w.note + '.'))),
        nav.length ? el('div', { className: 'acts' }, ...nav.map(([t, f], i) => btn(t, f, i ? '' : 'go'))) : ''); if (keep) box.scrollTop = top; }; paint(false);
  }
  // all nine, saved and lost
  function all(drills, tests, open) {
    redraw = null;
    const word = r => el('b', { className: 'gr ' + r.grade, textContent: r.grade === 'saved' ? 'Saved' : r.grade === 'down' ? 'Shut down' : 'Lost' }), what = r => (r.grade === 'down' ? 'nothing broken, but not put right' : r.grade === 'saved' ? `in hand after ${span(r.length)}` : r.sum || (Object.keys(r.harm).length ? `${r.score[0].text.split(',')[0].toLowerCase()} after ${span(Object.values(r.harm)[0])}` : `${Math.round(r.spoil[1])} t of off-spec ${PRODUCT[r.spoil[0]]} in its tank`));
    show(el('header', { className: 'dbh' }, el('div', {}, el('h2', { textContent: 'Every fault, saved and lost' }), el('p', { textContent: 'Each fault was played four times against the engine: nobody acts, the right moves, the same moves ten minutes late, and a believable wrong move. Tap one to see its trends and timeline.' }))),
      el('table', { className: 'dba' }, el('thead', {}, el('tr', {}, ...['Fault', 'No response', 'Right response', 'Ten minutes late', 'A wrong move'].map(t => el('th', { textContent: t })))), el('tbody', {}, ...drills.map(d => { const t = tests.drills[d.id]; return el('tr', {}, el('td', {}, btn(d.name, () => open(d))), ...[['No response', t.none], ['Right response', t.right], ['Ten minutes late', { ...t.late, length: null }], ['A wrong move', t.wrong]].map(([l, r], i) => el('td', { 'data-l': l }, word(r), i === 3 ? `: ${d.wrong.name.replace(/^[A-Z](?=[a-z])/, c => c.toLowerCase())}` : i === 2 && r.grade === 'saved' ? '' : `, ${what(r)}`))); }))),
      el('p', { className: 'note', textContent: `${tests.passed} of ${tests.total} fault checks passed. Nothing is scripted: a fault only breaks equipment, and the engine works out the rest.` }));
  }
  return { drill, startup, all };
}
