// The guided path: one next step at a time, and only the parts of the page that the step needs.
// It adds no lessons and changes no rules. It decides what is shown, in which order, and explains the words first.
// E: el, data, areas {A, B} (missions and drills are read when needed), hosts(name, area), busy(), open(area), list(), sync()
export function startGuide(E) {
  const { el, data } = E, KEY = 'training-guide', body = document.body, box = document.getElementById('mission');
  let on = document.documentElement.dataset.guide === 'on'; try { const s = localStorage.getItem(KEY); if (s) on = s === 'on'; } catch { /* private window */ }
  const keep = () => { try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* lasts until the page closes */ } };
  const btn = (textContent, onclick, className = '') => el('button', { textContent, onclick, className });
  // ---------- the path, as one flat list ----------
  const chapters = data.chapters.map(c => { const a = E.areas[c.area]; return { ...c, a, lessons: () => c.drills === 'startup' ? [{ id: 'startup', name: 'Start up from cold', learn: 'Take the crude unit from cold to good products, in eight stages.', drill: true }] : c.drills ? a.drills.ORDER.map((d, i) => ({ id: d.id, name: `Drill ${i + 1}`, learn: 'One thing will break. Find it and put the plant right.', drill: true, d })) : a.data.missions.filter(m => !c.level || m.level === c.level).map(m => ({ id: m.id, name: m.name, m, ...data.lessons[m.id] })) }; });
  const done = (c, q) => (q.drill ? c.a.drills.done(q.id) : c.a.missions.done(q.id)), left = c => c.lessons().filter(q => !done(c, q)).length;
  const next = () => { for (const c of chapters) { const q = c.lessons().find(x => !done(c, x)); if (q) return { c, q }; } return null; };
  const after = id => { const all = chapters.flatMap(c => c.lessons().map(q => ({ c, q }))), i = all.findIndex(x => x.q.id === id); return all.slice(i + 1).find(x => !done(x.c, x.q)) || next(); };
  const started = () => chapters.some(c => c.lessons().some(q => done(c, q)));
  function begin({ c, q }) { E.open(c.a); if (!q.drill) c.a.missions.start(q.id); else if (q.id === 'startup') c.a.drills.introStart(); else c.a.drills.intro(q.d); }

  // ---------- what is on show. home: nothing but the path. lesson: the panel and one screen. full: a drill, which needs the whole control room ----------
  function show(g) { if (on) body.dataset.g = g; else delete body.dataset.g; E.hosts(h => h.classList.toggle('calm', on && g !== 'full')); }
  const CALM = { map: '.top,.kpi,.links,.hint{display:none!important}', drawings: '#dfind,.links{display:none!important}', control: '.tabs,.kpis,.below,#esd,#ackall,#rate,.links,.asum,.mode,.entry:nth-child(n+2),.fp .note{display:none!important}', machines: '' };
  const style = (root, name) => { const s = document.createElement('style'); s.textContent = (CALM[name] || '').replace(/([^{},]+)(?=[,{])/g, ':host(.calm) $1'); root.append(s); };
  function home() {
    if (!on) return false; const n = next(), basics = chapters.filter(c => c.basic), rest = chapters.filter(c => !c.basic), all = basics.flatMap(c => c.lessons().map(q => done(c, q))), got = all.filter(Boolean).length; E.scene(null); show('home'); body.dataset.m = 'list';
    const row = c => { const ls = c.lessons(), k = ls.length - left(c), here = n?.c === c; return el('details', { className: 'ch' + (here ? ' here' : k === ls.length ? ' all' : '') }, el('summary', {}, el('i', { textContent: k === ls.length ? '✓' : chapters.indexOf(c) + 1 }), el('span', {}, el('b', { textContent: c.name }), el('small', { textContent: c.aim })), el('em', { textContent: `${k} of ${ls.length}` })),
      el('ul', {}, ...ls.map(q => el('li', {}, el('button', { onclick: () => begin({ c, q }) }, el('span', { textContent: q.name }), el('span', { textContent: done(c, q) ? '✓' : '', ariaLabel: done(c, q) ? 'Done' : 'Not done yet' })))))); };
    box.replaceChildren(el('div', { className: 'ghead' }, el('h2', { textContent: !n ? 'You have finished the path' : started() ? 'Welcome back' : 'Start here' }), el('p', { textContent: started() ? `${got} of ${all.length} basic lessons done.` : 'Learn how a crude unit works, one small lesson at a time. You cannot break anything.' })),
      n ? el('section', { className: 'nextup' }, el('p', { textContent: `${n.c.name}, about ${n.c.min} minutes` }), el('h3', { textContent: n.q.name }), el('p', { textContent: n.q.learn }), btn(started() ? 'Continue' : 'Start the first lesson', () => begin(n), 'go')) : '',
      started() ? '' : el('ol', { className: 'how' }, ...[['Guess', 'Answer one question. A wrong guess is fine.'], ['Try', 'Do it on the plant, one step at a time.'], ['Read why', 'Find out what happened, and what to remember.']].map(([a, b]) => el('li', {}, el('b', { textContent: a }), el('span', { textContent: b })))),
      el('div', { className: 'path' }, el('h3', { textContent: 'The basics' }), ...basics.map(row)), el('details', { className: 'path more', open: !basics.includes(n?.c) }, el('summary', { textContent: 'After the basics' }), ...rest.map(row)),
      el('p', { className: 'note' }, 'One or two lessons a day is plenty. ', btn('Show everything instead', () => set(false), 'plainb')));
    box.scrollTop = 0; E.sync(); return true;
  }
  function set(v) { on = v; keep(); const s = E.busy(); if (!on) { E.scene(null); show(''); if (!s) E.list(); } else if (!s) home(); E.sync(); }

  // ---------- inside a lesson: called by the mission panel ----------
  let seen = null;
  const L = m => data.lessons[m.id] || {};
  return {
    on: () => on, set, home, style, next, chapters,
    lesson(m) { seen = null; if (!on) return; show('lesson'); E.scene(L(m).focus || null, m); },
    drill() { if (on) { E.scene(null); show('full'); } },
    words: m => (on && L(m).words ? el('dl', { className: 'words' }, ...L(m).words.map(([a, b]) => el('div', {}, el('dt', { textContent: a }), el('dd', { textContent: b })))) : null),
    // what the learner has just clicked on the map: its name, what it does, and up to three live readings
    found(a, tag) { seen = tag ? [a, tag] : null; },
    card() { if (!on || !seen) return null; const [a, tag] = seen, o = a.mapPage.map.get(tag), r = (o.read || []).filter(t => !t.includes('.') && a.reg.reading(t)?.unit).slice(0, 3); return el('section', { className: 'found' }, el('h3', { textContent: `${o.name} (${tag})` }), el('p', { textContent: o.what }), r.length ? el('dl', {}, ...r.map(t => { const q = a.reg.reading(t); return el('div', {}, el('dt', { textContent: q.name }), el('dd', { textContent: `${a.plant.read(t).toFixed(q.digits ?? 1)} ${q.unit}` })); })) : ''); },
    // how to do this kind of step, said plainly
    tip: q => !on ? null : el('p', { className: 'note tip', textContent: q.do === 'tap' && q.screen === 'map' ? 'Click it on the picture. Not sure? Press “Show me”.' : q.do === 'tap' && q.screen === 'drawings' ? 'Click it on the drawing. Not sure? Press “Show me”.' : q.do === 'set' ? `Click ${q.tag} on the diagram. In the panel that opens, type ${q.to} under Setpoint and press Set.` : q.do === 'wait' ? 'The clock is running fast for you. Watch the numbers move.' : '' }),
    remember: m => (on && L(m).keep ? el('p', { className: 'keep' }, el('b', { textContent: 'Remember' }), L(m).keep) : null),
    onward(m) { if (!on) return null; const n = after(m.id); return [n ? btn(`Next: ${n.q.name}`, () => begin(n), 'go') : btn('Back to my path', home, 'go'), n ? btn('Stop here for today', home) : null]; },
    invite: () => (on ? null : el('button', { className: 'invite', onclick: () => set(true) }, el('b', { textContent: 'Too much at once?' }), el('span', { textContent: 'Follow the guided path' }))),
  };
}
