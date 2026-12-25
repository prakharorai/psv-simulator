// Levels 5 and 6 in the mission panel: the start-up checklist and the fault drills. The rules are in startup.js and drills.js.
import { createDrill, span } from './drills.js';
import { createStartup } from './startup.js';
import { GRADE } from './debrief.js';

export function startDrillPanel(E) {
  const { drills, startup, tests, startTests, plant, alarms, rec, reg, el, go } = E, box = document.getElementById('mission'), KEY = E.key || 'crude-unit-drills', COUNT = ['none', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'][drills.drills.length], ORDER = drills.order.map(id => drills.drills.find(d => d.id === id));
  let done = {}; try { done = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { done = {}; }
  const keep = (id, r) => { const w = done[id]; if (!w || r.points > w.p) done[id] = { p: r.points, g: r.grade }; try { localStorage.setItem(KEY, JSON.stringify(done)); } catch { /* private window */ } };
  let run = null, kind = '', def = null, order = [], sig = '', named = null, slowed = 0;
  const btn = (textContent, onclick, className = '') => el('button', { textContent, onclick, className }), show = (...k) => { box.replaceChildren(...k.flat().filter(Boolean)); E.shape(); }, low = s => s.replace(/^[A-Z](?=[a-z])/, c => c.toLowerCase());
  const back = () => el('button', { className: 'back', textContent: E.guide?.on() ? '‹ My path' : '‹ All missions', onclick: () => { leave(); E.list(); } });
  const leave = () => { if (run && run.s.phase !== 'over') { run = null; E.normal(); } run = null; kind = ''; E.trainer(true); };
  const pts = id => el('span', { className: 'best', textContent: done[id] ? `${done[id].p} of 10` : '' });

  // ---------- the two extra levels in the list ----------
  function sections() {
    return [!startup ? null : el('section', { className: 'lvl' }, el('h3', { textContent: 'Level 5: start-up' }), el('p', { textContent: 'Take the crude unit from cold to on-spec products, and see why the order matters.' }), el('ul', {}, el('li', {}, el('button', { className: 'mbtn', onclick: introStart }, el('span', { textContent: 'Start up from cold' }), pts('startup'))))),
      el('section', { className: 'lvl', id: 'lvl-6' }, el('h3', { textContent: 'Level 6: faults' }), el('p', { textContent: 'Something breaks and nobody tells you what. Find it, act, and read what your moves did.' }), el('ul', {}, ...ORDER.map((d, i) => el('li', {}, el('button', { className: 'mbtn', onclick: () => intro(d) }, el('span', { textContent: `Drill ${i + 1}${done[d.id] ? `: ${low(d.name)}` : ''}` }), pts(d.id)))),
        el('li', {}, el('button', { className: 'mbtn', onclick: surprise }, el('span', { textContent: 'Surprise me' }))), el('li', {}, el('button', { className: 'mbtn', onclick: () => showAll() }, el('span', { textContent: 'Every fault, saved and lost (gives the answers)' })))))];
  }
  const toList = () => { E.list(); box.querySelector('#lvl-6')?.scrollIntoView({ block: 'start' }); };
  const surprise = () => { const fresh = ORDER.filter(d => !done[d.id]), from = fresh.length ? fresh : ORDER; intro(from[Math.floor(Math.random() * from.length)], true); };
  function showAll() { leave(); toList(); E.debrief.all(drills.drills, tests, d => { E.debrief.drill(d, tests.drills[d.id], null, [[`Back to all ${COUNT}`, showAll]]); }); E.toDebrief(); }

  // ---------- a fault drill ----------
  function intro(d, hidden) {
    leave(); E.guide?.drill(); def = d; kind = ''; const n = ORDER.indexOf(d) + 1; E.mode('full');
    show(el('div', { className: 'mhead' }, back(), el('h2', { textContent: hidden ? 'Surprise drill' : `Drill ${n}` })), el('p', { textContent: `${E.units || 'The unit is'} running normally. Soon one thing will break. You are the operator on shift.` }),
      el('ul', { className: 'plain' }, ...['Watch the alarms and the trends. The first alarm usually says more than the next ten.', 'Act in the control room: setpoints, valves, pumps, or the emergency stop.', 'Name what failed as soon as you are sure.'].map(t => el('li', { textContent: t }))),
      el('p', { className: 'note', textContent: 'Speed the clock up while nothing is happening. It drops back to 1× by itself when an important alarm comes in.' }), btn('Start the shift', () => begin(d, hidden), 'go'));
  }
  function begin(d, hidden) {
    E.normal(); def = d; kind = 'drill'; named = null; slowed = 0; run = createDrill(d, plant, alarms, reg, 60 + Math.floor(Math.random() * 180)); run.hidden = hidden; E.trainer(false); E.mode('try'); E.toControl(); sig = ''; drillPanel();
  }
  function drillPanel() {
    const s = run.s, n = ORDER.indexOf(def) + 1, say = el('p', { className: 'task', id: 'dsay' }), sub = el('p', { className: 'fb', id: 'dsub', role: 'status' });
    show(el('div', { className: 'mhead' }, back(), el('h2', { textContent: run.hidden ? 'Surprise drill' : `Drill ${n}` })), say, sub, el('div', { className: 'wait', id: 'dhold', hidden: true }, el('div', { className: 'pbar' }, el('i')), el('span')),
      named?.ok ? el('p', { className: 'verdict ok', textContent: `Right: ${low(def.name)}.` }) : el('details', { className: 'nameit', open: !!named || undefined }, el('summary', { textContent: 'Name the fault' }), named ? el('p', { className: 'fb bad', textContent: `Not “${low(named.name)}”. Look at which reading moved first.` }) : '', el('div', { className: 'opts' }, ...drills.drills.filter(d => !s.named.includes(d.id)).map(d => btn(d.name, () => { const ok = run.name(d.id); named = { ok, name: d.name }; drillPanel(); })))),
      el('div', { className: 'acts' }, btn('End the run', () => { run.stop(); over(); }))); live();
  }
  function live() {
    if (!run || run.s.phase === 'over') return; if (kind === 'start') return startLive(); const s = run.s, c = alarms.counts(), $ = i => document.getElementById(i), a = s.failedAt === null ? null : alarms.journal().find(e => e.type === 'raised' && e.t >= s.failedAt); if (!$('dsay')) return;
    $('dsay').textContent = !a ? 'All normal. Keep watching.' : s.endAt ? 'Damage is done. Five more minutes on the clock, then the debrief.' : s.good !== null && run.since() > 120 ? 'Your readings are back inside their limits. Hold them there.' : s.down !== null ? 'The unit is stopped. Keep it safe.' : 'Something has failed.';
    $('dsub').textContent = a ? `First alarm ${span(Math.max(1, run.now() - a.t))} ago. ${c[1] + c[2] + c[3]} active now, ${alarms.rate()} raised in 10 minutes.` : '';
    const h = $('dhold'), g = s.good ?? s.down, need = s.good !== null ? def.hold : 900; h.hidden = !a || g === null || !!s.endAt; if (!h.hidden) { const w = Math.min(need, run.now() - g); h.querySelector('i').style.width = w / need * 100 + '%'; h.querySelector('span').textContent = `${span(w)} of ${span(need)}`; }
  }
  // the learner's own trend, thinned to about 170 points
  function mine(tags, t0, t1, zero) { const k = tags.map(t => rec.get(t, t0, t1)), n = k[0].t.length, st = Math.max(1, Math.ceil(n / 170)), idx = Array.from({ length: n }, (_, i) => i).filter(i => i % st === 0 || i === n - 1); return { t: idx.map(i => Math.round(k[0].t[i] - zero)), v: k.map(q => idx.map(i => +q.v[Math.min(i, q.v.length - 1)].toPrecision(4))) }; }
  function over() {
    const r = run.result(); E.setSpeed(0); E.trainer(true); E.trim?.();
    if (kind === 'start') { keep('startup', r); const m = { r, trend: mine(startTests.show, 0, r.end, 0) }; run = null; kind = ''; toList(); E.debrief.startup(startup, startTests, m, [['Try it again', introStart], ['On to the faults', () => intro(ORDER.find(d => !done[d.id]) || ORDER[0])]]); return E.toDebrief(); }
    const d = def, zero = r.failedAt ?? r.start; keep(d.id, r); const m = { r, trend: mine(d.show, r.start, r.end, zero) }, next = ORDER.find(q => !done[q.id]); run = null; kind = ''; toList();
    E.debrief.drill(d, tests.drills[d.id], m, [...(next ? [['Next drill', () => intro(next)]] : []), ['Same fault again', () => intro(d)], [`All ${COUNT}, saved and lost`, showAll]]); E.toDebrief();
  }

  // ---------- the start-up: put the stages in order, then do it ----------
  const mixed = !startup ? [] : [5, 2, 7, 0, 4, 1, 6, 3].map(i => startup.stages[i]);
  function introStart() {
    leave(); E.guide?.drill(); order = []; E.mode('full'); const paint = () => {
      const go1 = btn('Lock in my order and start cold', beginStart, 'go'); go1.disabled = order.length < startup.stages.length;
      show(el('div', { className: 'mhead' }, back(), el('h2', { textContent: 'Start up from cold' })), el('p', { textContent: 'The crude unit is empty and at 30 °C. The column is full of air and every pump is stopped. About nine hours of plant time from now it should be making on-spec products.' }), el('p', { className: 'q', textContent: 'First, a prediction. Tap the eight stages in the order you would do them.' }),
        el('div', { className: 'opts ord' }, ...mixed.map(g => { const k = order.indexOf(g.id), b = btn('', () => { if (k >= 0) order.splice(k); else order.push(g.id); paint(); }); b.append(el('i', { textContent: k < 0 ? '' : k + 1 }), el('span', {}, el('b', { textContent: g.name }), el('small', { textContent: g.short }))); b.setAttribute('aria-pressed', String(k >= 0)); return b; })), go1, el('p', { className: 'note', textContent: 'Tap a numbered stage to take it and the ones after it back.' }));
    }; paint();
  }
  function beginStart() { E.cold(); kind = 'start'; slowed = 0; run = createStartup(startup, plant, alarms, reg, order.slice()); E.trainer(false); E.mode('try'); E.toControl(); sig = ''; startPanel(); }
  function startPanel() {
    const i = Math.min(run.stage(), startup.stages.length - 1), g = startup.stages[i], tasks = run.list.map((q, k) => [q, k]).filter(([q]) => q.stage === i), up = run.next(), all = run.stage() === startup.stages.length;
    show(el('div', { className: 'mhead' }, back(), el('h2', { textContent: 'Start up from cold' }), el('ol', { className: 'phases', 'aria-label': `Stage ${i + 1} of 8` }, ...startup.stages.map((_, k) => el('li', { className: run.s.stageAt[k] !== null ? 'past' : k === i ? 'now' : '', textContent: k + 1 })))),
      el('p', { className: 'stepn', textContent: all ? 'All eight stages done' : `Stage ${i + 1} of 8` }), el('p', { className: 'task', textContent: all ? 'On spec, products going to their tanks. Hold it for an hour.' : g.name }), all ? null : el('p', { className: 'why', textContent: g.why }),
      all ? null : el('ul', { className: 'tasks' }, ...tasks.map(([q, k]) => { const ok = run.done[k] !== null, here = k === up; return el('li', { className: ok ? 'ok' : here ? 'here' : '' }, el('i', { textContent: ok ? '✓' : '', ariaLabel: ok ? 'Done' : 'To do' }), el('div', {}, el('p', { textContent: q.text }), here ? el('div', { className: 'acts' }, btn(q.wait ? `Watch ${q.tag}` : `Open ${q.tag}`, () => go('control', q.tag)), q.do ? btn('Do it for me', () => { run.help(k); sig = ''; live(); }) : '') : '')); })),
      el('p', { className: 'fb', id: 'dsub', role: 'status' }), el('div', { className: 'acts' }, btn('End the run', () => { run.stop(); over(); })));
  }
  function startLive() {
    const q = run.stage() + ':' + run.done.map(d => +(d !== null)).join(''); if (q !== sig) { sig = q; startPanel(); } const s = document.getElementById('dsub'), i = run.next(), w = i >= 0 && run.list[i].wait; if (!s) return;
    const t = run.s.endAt ? 'Damage is done. Five more minutes on the clock, then the debrief.' : w ? `${run.list[i].check.map(c => c[0]).filter((x, k, a) => a.indexOf(x) === k).slice(0, 3).map(x => `${x} ${plant.read(x).toFixed(reg.reading(x)?.digits ?? 0)}`).join(', ')}.${E.speed() < 100 ? ' Speed up at the top.' : ''}` : ''; if (s.textContent !== t) s.textContent = t; s.classList.toggle('bad', !!run.s.endAt);
  }
  return {
    done: id => !!done[id], sections, intro, introStart, showAll, begin, beginStart, setOrder: o => { order = o; }, ORDER, active: () => !!run, run: () => run, live,
    // after every simulated second. Returns true when the clock should stop for the learner
    second() {
      if (!run) return false; if (run.tick()) { over(); return true; }
      const j = alarms.journal(), t = run.now(); let stop = false; for (let i = j.length - 1; i >= 0 && j[i].t >= t - 0.5; i--) if (j[i].type === 'raised' && (j[i].pri === 1 || (kind === 'drill' && slowed === 0))) stop = true; if (stop) { slowed++; if (E.speed() > 1) { E.setSpeed(1); E.toast('Alarm: the clock is back at 1×'); return true; } } return false;
    },
  };
}
