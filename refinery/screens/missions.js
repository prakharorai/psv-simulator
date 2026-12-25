// The missions: predict first, then try, then read why.
// createRun is the rules and has no drawing in it, so the tests can play every mission. startMissions is the panel around it.
import { createTags } from '../engine/tags.js';

// One go at one mission. read: tag to number. The run never changes the plant; it only watches.
export function createRun(m, reg, read, loops) {
  const s = { id: m.id, phase: 'predict', picked: null, step: 0, helped: false, found: [], wrong: '', since: null, shots: [], foul: [] };
  const base = {}, seconds = () => read('TIME') * 3600, step = () => m.steps[s.step];
  // everything a learner could change, so that one change at a time can be checked
  const knobs = () => { const k = {}; for (const l of loops) { k[l + '.SP'] = read(l + '.SP'); k[l + '.MODE'] = read(l + '.MODE'); } for (const p of ['P-101', 'P-102', 'P-103', 'P-104', 'P-105', 'P-106', 'P-107', 'P-108', 'C-101']) k[p + '.RUN'] = read(p + '.RUN'); for (const t of ['HS-100', 'E-107.AVAIL', 'IA-100.AVAIL', 'E-106.FOUL']) k[t] = read(t); return k; };
  const shot = () => s.shots.push(Object.fromEntries((m.watch || []).map(t => [t, read(t)])));
  const near = (a, b) => Math.abs(a - b) <= Math.max(0.02, Math.abs(b) * 0.0015);
  function predict(i) { if (s.phase !== 'predict') return; s.picked = i; }
  function begin() { if (s.phase !== 'predict' || s.picked === null) return false; s.phase = 'try'; s.step = 0; Object.assign(base, knobs()); if (m.watch) shot(); return true; }
  function next() { s.wrong = ''; s.found = []; s.since = null; s.step++; if (s.step >= m.steps.length) s.phase = 'explain'; }
  // the learner opened a tag on a screen. Returns right, wrong or nothing
  function tap(screen, tag, sheet) {
    const q = step(); if (s.phase !== 'try' || !q || !/^tap/.test(q.do) || q.screen !== screen) return '';
    if (q.sheet && screen === 'drawings' && sheet !== q.sheet && !(q.sheet === 'pid' && /^pid/.test(sheet))) return '';
    const same = w => screen === 'map' ? reg.place(w) === tag : w === tag;
    if (q.do === 'tap') { if (same(q.want)) { next(); return 'right'; } s.wrong = tag; return 'wrong'; }
    const hit = q.want.find(same); if (!hit) { s.wrong = tag; return 'wrong'; } s.wrong = ''; if (!s.found.includes(hit)) s.found.push(hit); if (s.found.length === q.want.length) next(); return 'right';
  }
  // called a few times a second: has the setpoint been changed, has the plant had time to settle, has anything else been touched
  function tick() {
    if (s.phase !== 'try' || !m.watch) return false; const q = step(), want = {}; for (let i = 0; i <= s.step; i++) { const p = m.steps[i]; if (p.do === 'set') want[p.tag + '.SP'] = p.to; }
    const now = knobs(), at = q.do === 'set' ? q.tag + '.SP' : null, was = s.foul.join() + s.step;
    s.foul = Object.keys(now).filter(k => k !== at && !near(now[k], want[k] ?? base[k]));
    if (at && !s.foul.length && near(now[at], q.to)) next();
    else if (q.do === 'wait') { if (s.foul.length) s.since = null; else { s.since ??= seconds(); if (seconds() - s.since >= q.hours * 3600) { shot(); next(); } } }
    return was !== s.foul.join() + s.step;
  }
  const waited = () => (s.since === null ? 0 : seconds() - s.since);
  return { m, s, predict, begin, tap, tick, step, waited, help() { s.helped = true; }, skip: next, right: () => s.picked === m.ask.answer, score: () => ({ p: s.picked === m.ask.answer ? 1 : 0, t: s.helped ? 0 : 1 }) };
}

export function startMissions(E) {
  const { data, tags, plant, el, go } = E, reg = createTags(tags), $ = i => document.getElementById(i), box = $('mission'), num = (v, d = 1) => { const t = (+v).toFixed(d); return Number(t) === 0 ? t.replace('-', '') : t; };
  const read = t => plant.read(t), say = t => { const r = reg.reading(t) || {}; return `${num(read(t), r.digits ?? 1)} ${r.unit || ''}`.trim(); }, fill = t => t.replace(/\{([A-Z]+-\d+)\}/g, (_, k) => say(k).replace(' ', '\u00a0'));
  let done = {}; try { done = JSON.parse(localStorage.getItem('crude-unit-missions') || '{}') || {}; } catch { done = {}; }
  const keep = () => { try { localStorage.setItem('crude-unit-missions', JSON.stringify(done)); } catch { /* private window: progress lasts until the page closes */ } };
  let run = null, live = [];
  const pts = id => (done[id] ? done[id].p + done[id].t : 0), total = () => data.missions.reduce((a, m) => a + pts(m.id), 0), nextUp = () => data.missions.find(m => !done[m.id]);
  const show = (...k) => { box.replaceChildren(...k.flat().filter(Boolean)); box.scrollTop = 0; E.shape(); };
  const btn = (textContent, onclick, className = '') => el('button', { textContent, onclick, className });
  const PH = [['predict', 'Predict'], ['try', 'Try'], ['explain', 'Explain']];
  const head = m => el('div', { className: 'mhead' }, el('button', { className: 'back', textContent: '‹ All missions', onclick: list }), el('h2', { textContent: m.name }), el('ol', { className: 'phases' }, ...PH.map(([k, n]) => el('li', { className: run.s.phase === k ? 'now' : PH.findIndex(p => p[0] === k) < PH.findIndex(p => p[0] === run.s.phase) ? 'past' : '', textContent: n }))));

  function list() {
    run = null; E.mode('list'); const up = nextUp();
    show(el('div', { className: 'mhead' }, el('h2', { textContent: 'Missions' }), el('p', { className: 'sum', textContent: `${total()} of ${data.missions.length * 2} points. One for a right prediction, one for finding your own way. Levels 5 and 6 are scored out of 10 each.` })),
      ...data.levels.map(l => el('section', { className: 'lvl' }, el('h3', { textContent: `Level ${l.level}: ${l.name.toLowerCase()}` }), el('p', { textContent: l.aim }), el('ul', {}, ...data.missions.filter(m => m.level === l.level).map(m => el('li', {}, el('button', { className: 'mbtn' + (m === up ? ' up' : ''), onclick: () => start(m.id) }, el('span', { textContent: m.name }), el('span', { className: 'pt', ariaLabel: done[m.id] ? `${pts(m.id)} of 2 points` : 'Not done yet' }, el('i', { className: done[m.id]?.p ? 'on' : done[m.id] ? 'off' : '' }), el('i', { className: done[m.id]?.t ? 'on' : done[m.id] ? 'off' : '' })))))))), ...(E.more?.() || []));
  }
  function start(id) { const m = data.missions.find(x => x.id === id); run = createRun(m, reg, read, plant.loops()); predict(); }
  function predict() {
    const m = run.m, s = run.s; E.mode('full');
    const go1 = btn('Lock in my prediction', () => { if (m.watch) E.normal(); run.begin(); E.arrive(m); attempt(); }, 'go'); go1.disabled = s.picked === null;
    show(head(m), el('p', { textContent: m.intro }), el('p', { className: 'q', id: 'mq', textContent: m.ask.q }),
      el('div', { className: 'opts', role: 'radiogroup', 'aria-labelledby': 'mq' }, ...m.ask.options.map((o, i) => el('button', { role: 'radio', ariaChecked: 'false', textContent: o.text, onclick: e => { run.predict(i); for (const b of e.currentTarget.parentNode.children) b.setAttribute('aria-checked', String(b === e.currentTarget)); go1.disabled = false; } }))),
      go1, m.watch ? el('p', { className: 'note', textContent: 'Locking in puts the plant back to normal running, so that only your change shows.' }) : el('p', { className: 'note', textContent: 'A wrong guess costs nothing but the point. It is how you find out what to look at.' }));
  }
  function attempt() {
    const m = run.m, s = run.s; live = []; if (s.phase === 'explain') return explain(); E.mode('try');
    const q = run.step(), n = m.steps.length, fb = el('p', { className: 'fb', role: 'status' }), kids = [head(m), el('p', { className: 'stepn', textContent: `Step ${s.step + 1} of ${n}` }), el('p', { className: 'task', textContent: q.text.replace(/(\d) (°C|t\/h|m³\/h)/g, '$1\u00a0$2') }), fb];
    if (E.screen() !== q.screen) kids.push(btn({ map: 'Open the map', drawings: 'Open the drawings', control: 'Open the control room' }[q.screen], () => { E.toScreen(q.screen); attempt(); }, 'go'));
    const watch = m.watch ? table(false) : null;
    kids.push(q.do === 'wait' ? el('div', { className: 'wait' }, el('div', { className: 'pbar' }, el('i')), el('span')) : null, watch, el('div', { className: 'acts' }, q.do === 'wait' ? null : btn('Show me', () => { run.help(); if (q.do === 'set') go('control', q.tag); else if (q.do === 'taps') go(q.screen, q.want.find(w => !s.found.includes(w)), 'pid'); else go(q.screen, q.want, q.sheet); }), m.watch ? btn('Start again', () => { E.normal(); start(m.id); }) : null));
    show(...kids); refreshTry();
  }
  function refreshTry() {
    if (!run || run.s.phase !== 'try') return; const q = run.step(), s = run.s, fb = box.querySelector('.fb'); if (!fb) return; let t = '', bad = false;
    if (s.foul.length) { bad = true; const k = s.foul[0], [id, part] = k.split('.'), l = reg.get(id); t = part === 'SP' ? `You also changed ${id}, ${l.name.toLowerCase()}. One change at a time: put it back, or start again.` : part === 'MODE' ? `${id} is in manual. Put it back in auto, or start again.` : `${id} has been changed. Put it back, or start again.`; }
    else if (s.wrong) { bad = true; const e = reg.get(s.wrong); t = `That is ${s.wrong}, ${e ? e.name.replace(/^[A-Z](?=[a-z])/, c => c.toLowerCase()) : ''}. Look again.`; }
    else if (q.do === 'taps') t = s.found.length ? `Found ${s.found.length} of ${q.want.length}: ${s.found.join(', ')}` : '';
    else if (q.do === 'wait') { const w = run.waited(), full = q.hours * 3600; box.querySelector('.pbar i').style.width = Math.min(100, w / full * 100) + '%'; box.querySelector('.wait span').textContent = `${Math.floor(w / 3600)} h ${String(Math.floor(w / 60) % 60).padStart(2, '0')} min of ${q.hours} h${E.speed() < 100 ? '. Speed up to 600× at the top.' : ''}`; }
    if (fb.textContent !== t) fb.textContent = t; fb.classList.toggle('bad', bad); for (const f of live) f();
  }
  // before and after. While trying, the last column is live
  function table(end) {
    const m = run.m, s = run.s, cols = end ? s.shots.slice(1) : [null], two = cols.length > 1;
    const row = t => { const r = reg.reading(t), a = s.shots[0][t], cells = cols.map(() => el('td')), put = (c, v) => { const d = v - a, same = Math.abs(d) < Math.max(Math.abs(a) * .004, .5 * 10 ** -(r.digits ?? 1)); c.replaceChildren(el('span', { className: 'dir', textContent: same ? '' : d > 0 ? '▲' : '▼' }), num(v, r.digits)); c.setAttribute('aria-label', `${num(v, r.digits)} ${r.unit}, ${same ? 'about the same' : d > 0 ? 'up' : 'down'}`); };
      const f = () => cells.forEach((c, i) => put(c, end ? cols[i][t] : read(t))); f(); if (!end) live.push(f);
      return el('tr', {}, el('th', { scope: 'row' }, el('button', { className: 'tl', textContent: t, title: 'Open in the control room', onclick: () => go('control', t) }), el('span', { textContent: r.name }), el('small', { textContent: r.unit })), el('td', { textContent: num(a, r.digits) }), ...cells); };
    return el('table', { className: 'ba' + (two ? ' two' : '') }, el('thead', {}, el('tr', {}, el('th', { textContent: end ? 'What changed' : 'Watch' }), el('th', { textContent: 'Before' }), ...cols.map((_, i) => el('th', { textContent: !end ? 'Now' : two ? ['Feed only', 'Draws too'][i] : 'After' })))), el('tbody', {}, ...m.watch.map(row)));
  }
  function explain() {
    const m = run.m, ok = run.right(), sc = run.score(), was = done[m.id]; E.mode('full'); if (!was || sc.p + sc.t > was.p + was.t) { done[m.id] = sc; keep(); }
    const i = data.missions.indexOf(m), nx = data.missions[i + 1], opt = m.ask.options[run.s.picked];
    show(head(m), el('div', { className: 'verdict' + (ok ? ' ok' : '') }, el('b', { textContent: ok ? 'Your prediction was right.' : 'Not what you predicted.' }), el('p', {}, `You said: “${opt.text}”. `, ok ? '' : opt.why), ok ? '' : el('p', { textContent: `The answer: “${m.ask.options[m.ask.answer].text}”.` })),
      m.watch ? table(true) : null, el('h3', { textContent: 'Why' }), ...m.explain.map(t => el('p', { textContent: fill(t) })),
      el('p', { className: 'note', textContent: `${sc.p + sc.t} of 2 points: ${sc.p ? 'prediction right' : 'prediction missed'}, ${sc.t ? 'found without help' : 'used “Show me”'}.` }),
      el('div', { className: 'acts' }, nx ? btn(nx.level > m.level ? `On to level ${nx.level}` : 'Next mission', () => start(nx.id), 'go') : btn('All missions', list, 'go'), btn('Do it again', () => start(m.id))));
  }
  return {
    list, start, current: () => run, tap(screen, tag, sheet) { if (!run) return; const n = run.s.step, r = run.tap(screen, tag, sheet); if (!r) return; if (run.s.step !== n || run.s.phase !== 'try') attempt(); else refreshTry(); },
    tick() { if (!run || run.s.phase !== 'try') return; const n = run.s.step; run.tick(); if (run.s.step !== n || run.s.phase !== 'try') attempt(); else refreshTry(); }, moved() { if (run?.s.phase === 'try') attempt(); },
    state: () => (run ? { id: run.m.id, phase: run.s.phase } : null),
  };
}
