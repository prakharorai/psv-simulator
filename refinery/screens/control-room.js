// The control room: unit overview, faceplates, trends, alarm list, event journal and the loop test page.
// It reads the plant, the alarm system and the trend recorder. Every change it makes goes through plant.set,
// and every change is written to the event journal, which the drills turn into their timeline.
// Grey everywhere. Colour appears only when something is wrong: an alarm, a trip, a flood, a failed test.

import { createTags } from '../engine/tags.js';
import { drawStrips } from './trends.js';
import { clock } from '../engine/alarms.js';

// E.root and E.host are given when it runs inside the training page, which then owns the clock.
export function startControlRoom(E) {
  const { plant, alarms, rec, room, tags, map, tests } = E, root = E.root || document, home = E.root || document.body, host = E.host || document.body, wide = () => E.host ? E.host.clientWidth : innerWidth, reg = createTags(tags);
  if (E.host) root.querySelector('.top').style.display = 'none';
  const $ = i => root.getElementById(i), NS = 'http://www.w3.org/2000/svg';
  const el = (t, p = {}, ...k) => { const e = document.createElement(t); for (const [a, b] of Object.entries(p)) a in e && a !== 'list' ? e[a] = b : e.setAttribute(a, b); e.append(...k.flat().filter(x => x !== null && x !== undefined && x !== false)); return e; };
  const sv = (t, p = {}, ...k) => { const e = document.createElementNS(NS, t); for (const [a, b] of Object.entries(p)) e.setAttribute(a, b); e.append(...k.flat().filter(Boolean)); return e; };
  const num = (v, d = 1) => { const s = (+v).toFixed(d); return Number(s) === 0 ? s.replace('-', '') : s; };
  const info = {}; for (const g of tags.groups) for (const t of g.tags) info[t.tag] = { ...t, group: g.name }; for (const t of tags.commands) info[t.tag] = t;
  const what = {}; for (const i of map.items) what[i.tag] = i;
  const LOOPS = plant.loops(), isLoop = t => LOOPS.includes(t), PUMPS = [...plant.pumps(), ...(E.machines ? [] : ['C-101']), ...plant.standbys()], STOP = E.stop || { on: 'HS-100', reset: 'HS-120', at: 'F-120', held: /^P-101/ };
  const read = t => plant.read(t), now = () => read('TIME') * 3600;
  const byTag = {}; for (const a of alarms.defs()) (byTag[a.tag] ??= []).push(a);
  const limitsOf = tag => (byTag[tag] || []).filter(a => ['H', 'HH', 'L', 'LL'].includes(a.kind)).map(a => ({ value: a.limit, kind: a.kind, pri: a.pri, id: a.id }));
  const worst = tag => { let p = 0, fresh = false, gone = false; for (const a of byTag[tag] || []) { const s = alarms.state(a.id); if (s.active || !s.acked) { if (!p || a.pri < p) { p = a.pri; fresh = !s.acked; gone = !s.active; } } } return p ? { pri: p, fresh, gone } : null; };
  const WORDS = { ...E.words, 'PSV-130': ['Shut', 'Open'], 'XA-120': ['Healthy', 'Tripped'], 'HS-100': ['Off', 'Pressed'], 'HS-120': ['Ready', 'Pressed'], 'C-101.RUN': ['Stopped', 'Running'] };
  for (const c of tags.commands) if (c.states) WORDS[c.tag] = c.states;
  const shown = t => WORDS[t] ? WORDS[t][+(read(t) > 0.5)] : /\.RUN$/.test(t) ? (read(t) > 0 ? 'Running' : 'Stopped') : num(read(t), digitsOf(t));
  const unitOf = t => WORDS[t] || /\.RUN$/.test(t) ? '' : info[t]?.unit ?? '', digitsOf = t => info[t]?.digits ?? 1, nameOf = t => info[t]?.name ?? what[t]?.name ?? t;
  const live = [];                                  // things to refresh a few times a second
  let selected = null, fpLive = [], speed = 1, paused = false, view = 'overview';

  // ---------- priority icons: shape and number as well as colour ----------
  function icon(pri, { fresh = false, gone = false } = {}) {
    const s = sv('svg', { viewBox: '0 0 20 20', width: 18, height: 18, class: `pri p${pri}${fresh ? ' fresh' : ''}${gone ? ' gone' : ''}`, 'aria-hidden': 'true' });
    s.append(pri === 1 ? sv('rect', { x: 2, y: 2, width: 16, height: 16, rx: 1.5 }) : pri === 2 ? sv('path', { d: 'M10 1.5 19 18H1z' }) : sv('path', { d: 'M10 1 19 10 10 19 1 10z' }), sv('text', { x: 10, y: pri === 2 ? 15.2 : 14.3, 'text-anchor': 'middle' }, String(pri)));
    return s;
  }
  const priName = p => alarmPri[p].name, alarmPri = E.alarmData.priorities;

  // ---------- commands. The only way anything here changes the plant ----------
  function command(tag, value, text) {
    const e = plant.set(tag, value); if (e) { toast(e); alarms.log({ type: 'operator', tag, text: text.replace(/^Started/, 'Tried to start'), value, refused: e }); refresh(); return e; }
    alarms.log({ type: 'operator', tag, text, value }); refresh(); E.onCommand?.(tag, value); return '';
  }
  function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.k); toast.k = setTimeout(() => { t.hidden = true; }, 4000); }

  // ---------- header: clock, speed, emergency stop ----------
  const SPEEDS = [0, 1, 10, 100, 600];
  if (!E.host) SPEEDS.forEach(s => $('speeds').append(el('button', { textContent: s ? `${s}×` : 'Pause', ariaPressed: String(s === 1), ariaLabel: s ? `Run at ${s} times real time` : 'Pause', onclick: e => { paused = !s; if (s) speed = s; for (const b of $('speeds').children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); } })));
  $('esd').onclick = () => { if (read(STOP.on)) return command(STOP.on, 0, 'Released the emergency stop'); $('esd-dlg').showModal(); };
  $('esd-go').onclick = () => { $('esd-dlg').close(); command(STOP.on, 1, 'Pressed the emergency stop'); };
  $('esd-no').onclick = () => $('esd-dlg').close();
  $('trip-reset').onclick = () => command(STOP.reset, 1, plant.tripReason() === 'Not lit yet' ? 'Lit the furnace' : 'Reset the furnace trip');

  // ---------- views ----------
  const VIEWS = ['overview', 'trends', 'alarms', 'tests'];
  function show(v) { view = v; if (!E.host && location.hash.slice(1) !== v && (location.hash || v !== 'overview')) history.replaceState(null, '', '#' + v); for (const x of VIEWS) { $('v-' + x).hidden = x !== v; root.querySelectorAll(`[data-view=${x}]`).forEach(b => b.setAttribute('aria-current', String(x === v))); } if (v === 'trends') drawTrend(); if (v === 'tests') drawTests(); if (v === 'alarms') drawAlarms(true); }
  root.querySelectorAll('[data-view]').forEach(b => { b.onclick = () => show(b.dataset.view); });

  // ---------- analog bar: normal band, alarm limits, setpoint and a pointer ----------
  function bar(tag, { sp = isLoop(tag) } = {}) {
    const [lo, hi] = room.ranges[tag] || [0, 100], f = v => Math.max(0, Math.min(100, (v - lo) / (hi - lo) * 100)), lim = limitsOf(tag);
    const low = Math.max(lo, ...lim.filter(l => l.kind[0] === 'L').map(l => l.value)), high = Math.min(hi, ...lim.filter(l => l.kind[0] === 'H').map(l => l.value));
    const b = el('div', { className: 'abar' }, el('i', { className: 'band', style: `left:${f(low)}%;width:${f(high) - f(low)}%` }), ...lim.map(l => el('i', { className: `lim ${l.kind}`, style: `left:${f(l.value)}%` })));
    const spm = sp ? el('i', { className: 'spm' }) : null, ptr = el('i', { className: 'ptr' }); if (spm) b.append(spm); b.append(ptr);
    const go = () => { ptr.style.left = f(read(tag)) + '%'; if (spm) spm.style.left = f(read(tag + '.SP')) + '%'; const w = worst(tag); ptr.className = 'ptr' + (w && !w.gone ? ' p' + w.pri : ''); };
    go(); return [b, go];
  }
  // a value with its alarm icon, refreshed live
  function value(tag, cls = '') {
    const v = el('b'), u = el('small', { textContent: unitOf(tag) }), ic = el('span', { className: 'ic' }), box = el('span', { className: 'val ' + cls }, ic, v, ' ', u);
    let key = '';
    const go = () => { v.textContent = shown(tag); const w = worst(tag), k = w ? `${w.pri}${w.fresh}${w.gone}` : ''; if (k !== key) { key = k; ic.replaceChildren(...(w ? [icon(w.pri, w)] : [])); box.classList.toggle('alarm', !!w && !w.gone); } };
    go(); return [box, go];
  }

  // ---------- overview: key indicators ----------
  for (const t of room.kpis) { const [b, g1] = bar(t), [v, g2] = value(t); const card = el('button', { className: 'kpi', onclick: () => open(t) }, el('span', { className: 'kname' }, el('span', { className: 'ktag', textContent: t }), ' ', nameOf(t)), v, b); $('kpis').append(card); live.push(g1, g2); }

  // ---------- overview: the unit, drawn in greys ----------
  const svg = $('ov'), G = { pipe: sv('g', { class: 'pipes' }), kit: sv('g'), vals: sv('g') }; svg.append(G.pipe, G.kit, G.vals);
  const line = (pts, cls = '') => G.pipe.append(sv('path', { d: 'M' + pts.map(p => p.join(' ')).join(' L'), class: 'pipe ' + cls, 'marker-end': cls.includes('noarrow') ? '' : 'url(#arr)' }));
  const label = (x, y, t, cls = 'lbl', anchor = 'start') => G.kit.append(sv('text', { x, y, class: cls, 'text-anchor': anchor }, t));
  const hit = (node, tag, name) => { node.classList.add('hit'); node.dataset.tag = tag; node.setAttribute('tabindex', '0'); node.setAttribute('role', 'button'); node.setAttribute('aria-label', name || nameOf(tag)); return node; };
  function vbox(tag, x, y, w = 104) {
    const g = hit(sv('g', { class: 'vb' }), tag, `${tag} ${nameOf(tag)}`), r = sv('rect', { x, y, width: w, height: 36, rx: 2 }), t1 = sv('text', { x: x + 6, y: y + 13, class: 'vtag' }, tag), t2 = sv('text', { x: x + 6, y: y + 30, class: 'vnum' }), mode = sv('text', { x: x + w - 5, y: y + 13, class: 'vmode', 'text-anchor': 'end' }), ic = sv('g', { transform: `translate(${x - 21} ${y + 8})` });
    g.append(r, t1, t2, mode, ic); G.vals.append(g); let key = '';
    live.push(() => {
      t2.textContent = ''; t2.append(num(read(tag), digitsOf(tag)), sv('tspan', { class: 'vunit', dx: 4 }, unitOf(tag)));
      if (isLoop(tag)) mode.textContent = read(tag + '.MODE') ? '' : 'MAN';
      const w = worst(tag), k = w ? `${w.pri}${w.fresh}${w.gone}` : ''; if (k !== key) { key = k; ic.replaceChildren(...(w ? [icon(w.pri, w)] : [])); g.classList.toggle('alarm', !!w && !w.gone); }
    });
  }
  function pump(tag, x, y) {
    const g = hit(sv('g', { class: 'pump' }), tag), c = sv('circle', { cx: x, cy: y, r: 13 }), tri = sv('path', { d: `M${x - 6} ${y - 7} L${x + 8} ${y} L${x - 6} ${y + 7}Z`, class: 'tri' });
    g.append(c, tri, sv('text', { x, y: y + 28, class: 'ptag', 'text-anchor': 'middle' }, tag)); G.kit.append(g);
    const ic = sv('g', { transform: `translate(${x + 12} ${y - 24})` }); G.kit.append(ic); let key = '';
    live.push(() => { const on = read(tag + '.RUN') > 0 && !(STOP.held.test(tag) && read(STOP.on) > 0); g.classList.toggle('off', !on); const w = worst(tag + '.RUN'), k = w ? `${w.pri}${w.fresh}${w.gone}` : ''; if (k !== key) { key = k; ic.replaceChildren(...(w ? [icon(w.pri, w)] : [])); } });
  }
  const valve = (tag, x, y, vert = false) => { const g = hit(sv('g', { class: 'valve', transform: `translate(${x} ${y})${vert ? ' rotate(90)' : ''}` }), tag, `${tag} ${what[tag]?.name || ''}`); g.append(sv('path', { d: 'M-9 -6 L9 6 L9 -6 L-9 6 Z' }), sv('path', { d: 'M0 0 V-10 M-5 -10 H5', class: 'stem' })); G.kit.append(g); };
  const box = (tag, x, y, w, h, title, sub, rx = 4) => { const g = hit(sv('g', { class: 'kit' }), tag, title); g.append(sv('rect', { x, y, width: w, height: h, rx })); G.kit.append(g); label(x + w / 2, y + h / 2 - (sub ? 2 : -5), title, 'klbl', 'middle'); if (sub) label(x + w / 2, y + h / 2 + 15, sub, 'ksub', 'middle'); return g; };

  // where a product leaves for its tank
  const prod = (tag, y, name) => { const g = hit(sv('g', { class: 'out' }), tag, `${tag} ${nameOf(tag)}`); g.append(sv('rect', { x: 1084, y: y - 17, width: 92, height: 38, rx: 2 }), sv('text', { x: 1090, y: y - 1, class: 'prod' }, name), sv('text', { x: 1090, y: y + 15, class: 'ksub' }, tag)); G.kit.append(g); };
  // another area brings its own overview
  if (E.overview) E.overview({ line, label, vbox, pump, valve, box, prod, hit, sv, G, read, live });
  else {
  // feed and preheat, left
  { const g = hit(sv('g', { class: 'kit' }), 'TK-001', 'Crude tank'); g.append(sv('path', { d: 'M24 40 Q66 18 108 40 V118 H24Z' })); G.kit.append(g); label(66, 70, 'TK-001', 'klbl', 'middle'); label(66, 88, 'Crude tank', 'ksub', 'middle'); }
  vbox('LI-001', 30, 128, 78);
  line([[108, 100], [150, 100]], 'noarrow'); pump('P-101', 164, 100); pump('P-101B', 164, 146); line([[132, 100], [132, 146], [150, 146]], 'noarrow'); line([[177, 146], [196, 146], [196, 100]], 'noarrow'); line([[177, 100], [262, 100], [262, 182]]); valve('FC-101', 222, 100);
  vbox('FC-101', 184, 40); vbox('PI-102', 296, 82, 86);
  // crude passes the cold exchangers right to left, then the hot ones right to left
  line([[214, 209], [128, 209]], 'noarrow'); box('E-101', 214, 186, 72, 46, 'E-101', 'Diesel'); box('E-102', 135, 186, 72, 46, 'E-102', 'Kerosene'); box('E-103', 56, 186, 72, 46, 'E-103', 'Residue'); vbox('QI-108', 296, 192, 86);
  line([[92, 232], [92, 280]]); line([[20, 262], [60, 262], [60, 280]]); valve('FC-110', 36, 262); label(14, 248, 'Wash water', 'ksub');
  { const g = hit(sv('g', { class: 'kit' }), 'D-110', 'Desalter'); g.append(sv('rect', { x: 56, y: 282, width: 230, height: 56, rx: 28 }), sv('path', { d: 'M76 320 H266', class: 'iface' })); G.kit.append(g); label(171, 307, 'D-110 Desalter', 'klbl', 'middle'); }
  vbox('LC-110', 296, 284, 86); vbox('FC-110', 296, 330, 86);
  line([[130, 338], [130, 364], [24, 364]]); valve('LC-110', 92, 364); label(22, 386, 'Brine', 'ksub');
  vbox('TI-110', 146, 352, 92); line([[250, 338], [250, 420]]);
  line([[214, 447], [128, 447]], 'noarrow'); box('E-104', 214, 424, 72, 46, 'E-104', 'Residue'); box('E-105', 135, 424, 72, 46, 'E-105', 'Diesel'); box('E-106', 56, 424, 72, 46, 'E-106', 'Residue'); vbox('QI-109', 296, 430, 86);
  line([[92, 470], [92, 560], [334, 560]]); vbox('TI-120', 184, 488, 92);
  // furnace
  { const g = hit(sv('g', { class: 'kit' }), 'F-120', 'Furnace'); g.append(sv('path', { d: 'M338 600 V420 L372 392 H446 L480 420 V600Z' }), sv('path', { d: 'M394 392 V350 H424 V392', class: 'stack' }), sv('path', { d: 'M360 590 Q370 570 380 590 M400 590 Q410 570 420 590 M440 590 Q450 570 460 590', class: 'flame' })); G.kit.append(g); label(409, 470, 'F-120', 'klbl', 'middle'); label(409, 488, 'Furnace', 'ksub', 'middle'); live.push(() => g.classList.toggle('out', !!plant.tripReason())); }
  const tripTxt = sv('text', { x: 409, y: 524, class: 'trip', 'text-anchor': 'middle' }); G.kit.append(tripTxt);
  live.push(() => { tripTxt.textContent = plant.tripReason() === 'Not lit yet' ? 'NOT LIT' : plant.tripReason() ? 'TRIPPED' : ''; });
  line([[370, 644], [370, 604]]); valve('TC-120', 370, 626, true); label(300, 660, 'Fuel gas', 'ksub'); vbox('QI-121', 392, 616, 92);
  line([[480, 440], [598, 440]]); vbox('TC-120', 486, 392, 104);
  // column, with its readings on the left
  { const g = hit(sv('g', { class: 'kit' }), 'T-130', 'Crude column'); g.append(sv('rect', { x: 600, y: 64, width: 78, height: 546, rx: 30 })); for (const y of [150, 200, 250, 300, 350, 400, 480]) g.append(sv('path', { d: `M606 ${y} H672`, class: 'tray' })); G.kit.append(g); label(639, 520, 'T-130', 'klbl', 'middle'); label(639, 538, 'Column', 'ksub', 'middle'); }
  for (const [t, y] of [['PC-130', 44], ['TC-130', 92], ['TI-131', 190], ['FC-133', 236], ['TI-132', 300], ['FC-135', 346], ['TI-133', 456], ['LC-134', 548], ['FC-136', 604]]) vbox(t, 486, y, 84);
  for (const y of [272, 382]) line([[600, y], [578, y], [578, y - 32], [598, y - 32]]);   // pumparounds: out low, back cooler and higher
  valve('FC-133', 578, 256, true); valve('FC-135', 578, 366, true);
  line([[540, 592], [598, 592]]); valve('FC-136', 562, 592); label(536, 598, 'Steam', 'ksub', 'end');
  // residue out of the bottom
  line([[639, 610], [639, 640], [700, 640]], 'noarrow'); pump('P-107', 712, 640); line([[725, 640], [1080, 640]]); valve('LC-134', 790, 640); prod('TK-164', 640, 'Residue'); vbox('FI-154', 840, 592, 92);
  // kerosene and diesel draws, right
  line([[678, 236], [736, 236], [736, 268]], 'noarrow'); pump('P-105', 736, 280); line([[749, 280], [1080, 280]]); valve('FC-131', 800, 280); prod('TK-162', 280, 'Kerosene'); vbox('FC-131', 840, 232, 92);
  line([[678, 340], [736, 340], [736, 378]], 'noarrow'); pump('P-106', 736, 390); line([[749, 390], [1080, 390]]); valve('FC-132', 800, 390); prod('TK-163', 390, 'Diesel'); vbox('FC-132', 840, 342, 92);
  line([[836, 440], [770, 440], [770, 404]]); valve('FC-137', 800, 440); vbox('FC-137', 840, 422, 92); label(946, 445, 'stripper steam', 'ksub');
  // overhead: condenser, drum, reflux, naphtha, off-gas, relief valves
  line([[639, 64], [639, 30], [736, 30]]);
  { const g = hit(sv('g', { class: 'kit' }), 'E-107', 'Overhead condenser'); g.append(sv('rect', { x: 738, y: 16, width: 120, height: 28, rx: 2 }), sv('circle', { cx: 770, cy: 30, r: 9, class: 'fan' }), sv('circle', { cx: 826, cy: 30, r: 9, class: 'fan' })); G.kit.append(g); label(798, 60, 'E-107 Condenser', 'ksub', 'middle'); }
  line([[858, 30], [880, 30], [880, 98]]); vbox('TI-140', 900, 40, 86);
  { const g = hit(sv('g', { class: 'kit' }), 'V-140', 'Overhead drum'); g.append(sv('rect', { x: 790, y: 100, width: 160, height: 44, rx: 22 })); G.kit.append(g); label(870, 127, 'V-140 Drum', 'klbl', 'middle'); }
  line([[690, 30], [690, 8]], 'noarrow'); { const g = hit(sv('g', { class: 'valve' }), 'PSV-130', 'Column relief valves'); g.append(sv('path', { d: 'M682 24 L698 24 L690 12Z M690 12 V4 M684 4 H700' })); G.kit.append(g); label(704, 12, 'PSV-130 to flare', 'ksub'); }
  line([[950, 122], [1080, 122]]); valve('PC-130', 1000, 122); prod('C-101', 122, 'Off-gas');
  line([[820, 144], [820, 168]], 'noarrow'); pump('P-102', 820, 180); pump('P-102B', 812, 232); line([[846, 160], [846, 232], [826, 232]], 'noarrow'); line([[820, 160], [846, 160]], 'noarrow'); line([[799, 232], [782, 232], [782, 180]], 'noarrow'); line([[807, 180], [700, 180], [700, 100], [680, 100]]); valve('TC-130', 760, 180); vbox('FI-130', 704, 116, 78);
  line([[930, 144], [930, 168]], 'noarrow'); pump('P-108', 930, 180); line([[943, 180], [1080, 180]]); valve('LC-140', 975, 180); prod('TK-161', 180, 'Naphtha');
  vbox('LC-140', 990, 136, 86); vbox('FI-142', 990, 194, 86);
  }
  svg.addEventListener('click', e => { const g = e.target.closest('.hit'); if (g) open(g.dataset.tag); });
  svg.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('.hit')) { e.preventDefault(); open(e.target.closest('.hit').dataset.tag); } });

  // ---------- overview: every loop in one table, for phones and for scanning ----------
  for (const t of LOOPS) {
    const pv = el('td', { className: 'n' }), sp = el('td', { className: 'n' }), out = el('td', { className: 'n' }), md = el('td'), ic = el('span', { className: 'ic' });
    const tr = el('tr', { tabIndex: 0, onclick: () => open(t), onkeydown: e => { if (e.key === 'Enter') open(t); } }, el('td', {}, ic, el('span', { className: 'ktag', textContent: t })), el('td', { className: 'what-col', textContent: what[t]?.name?.replace(/ valve$/, '') || nameOf(t) }), pv, sp, out, md);
    $('loops').append(tr); let key = '';
    live.push(() => { const d = digitsOf(t); pv.textContent = num(read(t), d); sp.textContent = num(read(t + '.SP'), d); out.textContent = num(read(t + '.POS'), 0) + ' %'; md.textContent = read(t + '.MODE') ? 'Auto' : 'Manual'; tr.classList.toggle('man', !read(t + '.MODE')); const w = worst(t), k = w ? `${w.pri}${w.fresh}${w.gone}` : ''; if (k !== key) { key = k; ic.replaceChildren(...(w ? [icon(w.pri, w)] : [])); } });
  }
  for (const t of PUMPS) {
    const st = el('td'), n = what[t]?.name || nameOf(t + '.RUN'), ic = el('span', { className: 'ic' }), tr = el('tr', { tabIndex: 0, onclick: () => open(t), onkeydown: e => { if (e.key === 'Enter') open(t); } }, el('td', {}, ic, el('span', { className: 'ktag', textContent: t })), el('td', { textContent: n }), st);
    $('pumps').append(tr); let key = '';
    live.push(() => { const on = read(t + '.RUN') > 0; st.textContent = STOP.held.test(t) && read(STOP.on) ? 'Held off' : on ? 'Running' : 'Stopped'; tr.classList.toggle('man', !on); const w = worst(t + '.RUN'), k = w ? `${w.pri}${w.fresh}${w.gone}` : ''; if (k !== key) { key = k; ic.replaceChildren(...(w ? [icon(w.pri, w)] : [])); } });
  }
  // the nine faults, for a trainer. The scored drills in the training page start them by themselves
  for (const f of E.faults || []) {
    const b = el('button', { textContent: f.name, ariaPressed: 'false' }); b.onclick = () => { const on = plant.failed().includes(f.id); if (on) plant.mend(f.id); else plant.fail(f.id); alarms.log({ type: 'upset', text: on ? `Trainer mended: ${f.name.toLowerCase()}` : `Trainer fault: ${f.name.toLowerCase()}` }); refresh(); };
    live.push(() => b.setAttribute('aria-pressed', String(plant.failed().includes(f.id)))); $('upsets').append(b);
  }

  // ---------- faceplates ----------
  // what a plate for a piece of equipment or a pipe shows, straight from the tag list
  const equip = t => { const e = reg.get(t); return e && ['equipment', 'line', 'unit'].includes(e.type) && !PUMPS.includes(t) ? [e.name, e.read.filter(r => info[r]), e.what] : null; };
  const owner = t => (/^(HS-[12]00|XA-)/.test(t) ? STOP.at : { 'E-107.AVAIL': 'E-107' }[t]) || (/\.RUN$/.test(t) ? t.slice(0, -4) : t);
  const fpEl = $('fp');
  function open(asked) {
    const e = reg.get(asked); if (!e || e.area !== reg.home) { toast(`${asked} is not in ${E.machines ? 'the treating units' : 'the crude unit'}`); return false; }
    const tag = e.loop || e.tag;
    selected = tag; fpLive = []; svg.querySelectorAll('.hit.sel').forEach(n => n.classList.remove('sel')); svg.querySelectorAll(`.hit[data-tag="${tag}"]`).forEach(n => n.classList.add('sel'));
    const close = el('button', { className: 'x', textContent: '×', ariaLabel: 'Close faceplate', onclick: () => { selected = null; fpEl.hidden = true; host.classList.remove('fp-open'); svg.querySelectorAll('.hit.sel').forEach(n => n.classList.remove('sel')); } });
    const pumpTag = PUMPS.includes(tag) ? tag : null, loopTag = isLoop(tag) ? tag : null;
    let kids;
    if (loopTag) kids = loopPlate(tag); else if (pumpTag) kids = pumpPlate(tag); else if (equip(tag)) kids = equipPlate(tag); else kids = readingPlate(tag);
    if (E.go) kids.push(el('div', { className: 'links' }, el('button', { textContent: 'On the map', onclick: () => E.go('map', asked) }), el('button', { textContent: 'On the P&ID', onclick: () => E.go('drawings', asked, 'pid') }), ...(E.sized?.(tag) ? [el('button', { textContent: 'Machine room', onclick: () => E.go('machines', tag) })] : [])));
    fpEl.replaceChildren(close, ...kids.filter(Boolean)); fpEl.hidden = false; host.classList.add('fp-open'); fpEl.scrollTop = 0;
    if (wide() < 1100 && view !== 'overview' && view !== 'alarms') show('overview');
    fpTrend(); refresh(); E.onOpen?.(asked); return true;
  }
  const head = (tag, name, sub) => [el('span', { className: 'id', textContent: tag }), el('h2', { textContent: name }), sub ? el('p', { className: 'what', textContent: sub }) : null];
  const rows = list => el('dl', {}, ...list.map(t => { const [v, g] = value(t); fpLive.push(g); return el('div', { className: t === selected || /\./.test(t) ? '' : 'link', onclick: () => (t === selected || /\./.test(t) ? null : open(t)) }, el('dt', {}, nameOf(t), el('small', { textContent: t })), el('dd', {}, v)); }));
  const alarmsFor = tag => { const a = (byTag[tag] || []).concat(byTag[tag + '.RUN'] || []); return a.length ? el('details', { className: 'lims' }, el('summary', { textContent: `Alarms on ${tag} (${a.length})` }), el('ul', {}, ...a.map(d => el('li', {}, icon(d.pri), el('span', {}, `${d.text}${d.limit !== undefined ? ` (${E.alarmData.kinds[d.kind]}, ${d.kind === 'DEV' ? '±' : ''}${d.limit} ${unitOf(tag)})` : ''}. `, el('em', { textContent: d.act })))))) : null; };
  const nice = r => { const m = 10 ** Math.floor(Math.log10(r)); return [1, 2, 5, 10].map(k => k * m).find(s => s >= r * 0.999); };
  // a two-way switch on a plate: [tag, value for on, words for each button, words for the journal]
  const SWITCH = { ...E.switches,
    'E-107': [['E-107.AVAIL', 100, 'Start fans', 'Stop fans', 'Started the condenser fans', 'Stopped the condenser fans']], 'X-145': [['X-145.AVAIL', 1, 'Light', 'Put out', 'Lit the flare', 'Put out the flare']],
    'IA-100': [['IA-100.AVAIL', 1, 'Bring in', 'Shut off', 'Brought in instrument air', 'Shut off instrument air']], 'SM-100': [['SM-100.AVAIL', 1, 'Bring in', 'Shut off', 'Brought in steam', 'Shut off steam']], 'FG-100': [['FG-100.AVAIL', 1, 'Bring in', 'Shut off', 'Brought in fuel gas', 'Shut off fuel gas']], 'CW-100': [['CW-100.AVAIL', 1, 'Bring in', 'Shut off', 'Brought in cooling water', 'Shut off cooling water']],
    'HS-150': [['HS-150', 1, 'Circulate', 'Send out', 'Sent the residue back to the charge pump', 'Sent the residue out of the unit']], 'HS-160': [['HS-160', 1, 'To tanks', 'To slop', 'Sent products to their tanks', 'Sent products to slop']],
    ...Object.fromEntries([1, 2, 3, 4, 5, 6].map(i => [`E-10${i}`, [[`E-10${i}.CLEAN`, 1, 'Take out to clean', 'Put back', `Took E-10${i} out for cleaning`, `Put E-10${i} back without finishing the cleaning`]]])),
  };
  const switches = id => (SWITCH[id] || []).map(([t, on, a, b, sayA, sayB]) => { const A = el('button', { textContent: a, onclick: () => command(t, on, sayA) }), B = el('button', { textContent: b, onclick: () => command(t, 0, sayB) }); fpLive.push(() => { const v = read(t) > 0; A.setAttribute('aria-pressed', String(v)); B.setAttribute('aria-pressed', String(!v)); }); return el('div', { className: 'seg mode', role: 'group', ariaLabel: nameOf(t) }, A, B); });
  const amount = (label, tag, say, note) => { const i = el('input', { type: 'number', inputMode: 'decimal', step: 'any', min: '0', ariaLabel: label }), now_ = el('b'); fpLive.push(() => { now_.textContent = `${num(read(tag), 0)} ${tag.endsWith('RAMP') ? '°C/h' : '%'}`; }); return el('form', { className: 'entry wide', onsubmit: e => { e.preventDefault(); if (i.value !== '' && !command(tag, +i.value, say(+i.value))) i.value = ''; } }, el('label', {}, label, now_), i, el('button', { type: 'submit', className: 'set', textContent: 'Set' }), el('p', { className: 'note', textContent: note })); };
  function loopPlate(tag) {
    const L = plant.loop(tag), d = digitsOf(tag), u = unitOf(tag), [rlo, rhi] = room.ranges[tag] || [L.lo, L.hi], step = nice((rhi - rlo) / 100);
    const [pvBox, g1] = value(tag, 'big'), [b, g2] = bar(tag); fpLive.push(g1, g2);
    const spIn = el('input', { type: 'number', inputMode: 'decimal', step: 'any', ariaLabel: 'New setpoint' }), outIn = el('input', { type: 'number', inputMode: 'decimal', step: 'any', min: '0', max: '100', ariaLabel: 'New valve output' });
    const spNow = el('b'), outNow = el('b'), posNow = el('b'), mA = el('button', { textContent: 'Auto' }), mM = el('button', { textContent: 'Manual' });
    const extra = tag === 'TC-120' ? amount('Heating rate', 'TC-120.RAMP', v => (v ? `Set the heating rate to ${num(v, 0)} °C an hour` : 'Switched the heating rate limit off'), 'How fast the setpoint may walk to a new value. 0 means at once.') : tag === 'FC-136' ? amount('Bypass valve', 'FC-136.BYP', v => `Set the steam bypass to ${num(v, 0)} %`, 'A hand valve round FV-136, for when that valve fails.') : E.extra?.[tag] ? amount(...E.extra[tag]) : null;
    const setSp = v => command(tag + '.SP', +(+v).toFixed(6), `Changed ${tag} setpoint from ${num(read(tag + '.GOAL'), d)} to ${num(+v, d)} ${u}`);
    const setOut = v => command(tag + '.OUT', Math.max(0, Math.min(100, +v)), `Moved ${tag} valve from ${num(read(tag + '.OUT'), 0)} to ${num(Math.max(0, Math.min(100, +v)), 0)} %`);
    mA.onclick = () => command(tag + '.MODE', 'auto', `Put ${tag} in auto`); mM.onclick = () => command(tag + '.MODE', 'manual', `Put ${tag} in manual`);
    const spRow = el('form', { className: 'entry', onsubmit: e => { e.preventDefault(); if (spIn.value !== '' && !setSp(spIn.value)) spIn.value = ''; } }, el('label', {}, 'Setpoint', spNow), el('button', { type: 'button', textContent: '−', ariaLabel: `Lower setpoint by ${step}`, onclick: () => setSp(read(tag + '.GOAL') - step) }), spIn, el('button', { type: 'button', textContent: '+', ariaLabel: `Raise setpoint by ${step}`, onclick: () => setSp(read(tag + '.GOAL') + step) }), el('button', { type: 'submit', className: 'set', textContent: 'Set' }));
    const outRow = el('form', { className: 'entry', onsubmit: e => { e.preventDefault(); if (outIn.value !== '' && !setOut(outIn.value)) outIn.value = ''; } }, el('label', {}, 'Valve output', outNow), el('button', { type: 'button', textContent: '−', ariaLabel: 'Close valve by 1%', onclick: () => setOut(read(tag + '.OUT') - 1) }), outIn, el('button', { type: 'button', textContent: '+', ariaLabel: 'Open valve by 1%', onclick: () => setOut(read(tag + '.OUT') + 1) }), el('button', { type: 'submit', className: 'set', textContent: 'Set' }));
    const hint = el('p', { className: 'note' });
    fpLive.push(() => {
      const auto = read(tag + '.MODE') > 0; mA.setAttribute('aria-pressed', String(auto)); mM.setAttribute('aria-pressed', String(!auto));
      { const g = read(tag + '.GOAL'), w = read(tag + '.SP'); spNow.textContent = `${num(w, d)} ${u}${Math.abs(g - w) > 1e-6 ? `, on its way to ${num(g, d)}` : ''}`; } outNow.textContent = `${num(read(tag + '.OUT'), 1)} %`; posNow.textContent = `${num(read(tag + '.POS'), 1)} %`;
      outRow.querySelectorAll('button,input').forEach(x => { x.disabled = auto; }); outRow.classList.toggle('off', auto);
      hint.textContent = auto ? 'In auto the controller moves the valve to hold the setpoint. Switch to manual to move the valve yourself.' : 'In manual the valve stays where you put it and the setpoint is ignored. Switching back to auto is bumpless.';
    });
    const facts = `Valve fails ${L.fail} if instrument air is lost, and takes ${L.stroke} s to travel fully. Tuning: gain ${L.kp}, reset ${L.ti} s. ${L.act > 0 ? 'Opens' : 'Closes'} as the reading rises.`;
    return [...head(tag, nameOf(tag), what[tag]?.what), el('p', { className: 'note', textContent: `${reg.get(tag).sensor} measures, ${tag} decides, ${reg.get(tag).valve} moves.` }), el('div', { className: 'pvrow' }, pvBox, el('span', { className: 'seg mode', role: 'group', ariaLabel: 'Mode' }, mA, mM)), b,
      el('div', { className: 'entries' }, spRow, outRow, el('p', { className: 'pos' }, 'Valve actually at ', posNow)), extra, hint, el('div', { className: 'mini' }, el('canvas', { id: 'fpc', height: 190 })), el('div', { className: 'seg span', id: 'fpspan' }), alarmsFor(tag), el('p', { className: 'note' }, facts)];
  }
  function pumpPlate(tag) {
    const st = el('b'), on = el('button', { textContent: 'Start' }), off = el('button', { textContent: 'Stop' }), n = what[tag]?.name || nameOf(tag + '.RUN');
    on.onclick = () => command(tag + '.RUN', 1, `Started ${tag} ${n.toLowerCase()}`); off.onclick = () => command(tag + '.RUN', 0, `Stopped ${tag} ${n.toLowerCase()}`);
    fpLive.push(() => { const r = read(tag + '.RUN') > 0, esd = STOP.held.test(tag) && read(STOP.on) > 0; st.textContent = esd ? 'Held off by the emergency stop' : r ? 'Running' : 'Stopped'; on.setAttribute('aria-pressed', String(r)); off.setAttribute('aria-pressed', String(!r)); });
    const extra = { ...E.pumpRows, 'P-101': ['FC-101', 'PI-102', 'PI-101', 'JI-101'], 'P-101B': ['FC-101', 'PI-102'], 'P-102': ['FI-130', 'TC-130'], 'P-102B': ['FI-130', 'TC-130'], 'P-103': ['FC-133'], 'P-104': ['FC-135'], 'P-105': ['FC-131'], 'P-106': ['FC-132'], 'P-107': ['FI-154', 'LC-134'], 'P-108': ['FI-142', 'LC-140'], 'C-101': ['FI-141', 'PC-130'] }[tag] || [];
    return [...head(tag, n, what[tag]?.what || reg.get(tag)?.what), el('p', { className: 'pvrow' }, 'Now: ', st), el('div', { className: 'seg mode', role: 'group', ariaLabel: 'Start or stop' }, on, off), rows(extra), el('div', { className: 'mini' }, el('canvas', { id: 'fpc', height: 150 })), el('div', { className: 'seg span', id: 'fpspan' }), alarmsFor(tag)];
  }
  function equipPlate(tag) {
    const [name, list, txt] = equip(tag), k = [...head(tag, name, txt), ...switches(tag), rows(list)];
    if (tag === STOP.at) { const r = el('button', { className: 'go', textContent: 'Reset furnace trip', onclick: () => command(STOP.reset, 1, plant.tripReason() === 'Not lit yet' ? 'Lit the furnace' : 'Reset the furnace trip') }), why = el('p', { className: 'note' }); fpLive.push(() => { const t = plant.tripReason(); r.hidden = !t; r.textContent = t === 'Not lit yet' ? 'Light the furnace' : STOP.label || 'Reset furnace trip'; why.textContent = t === 'Not lit yet' ? 'The burners are out. Lighting is refused until crude is moving through the tubes and there is fuel gas.' : t ? `Tripped: ${t.toLowerCase()}. The reset is refused while the cause is still there.` : STOP.why || 'Trips by itself on low crude flow (below 40%), high outlet temperature (390 °C) or the emergency stop.'; }); k.push(why, r); }
    return [...k, el('div', { className: 'mini' }, el('canvas', { id: 'fpc', height: 150 })), el('div', { className: 'seg span', id: 'fpspan' })];
  }
  function readingPlate(id) {
    const e = reg.get(id), tag = reg.value(id), t = info[tag], [v, g] = value(tag, 'big'), [b, g2] = room.ranges[tag] ? bar(tag) : [null, () => {}]; fpLive.push(g, g2);
    return [...head(id, nameOf(tag), e.type === 'calculated' ? 'Worked out by the control system from other readings. Nothing to set here.' : SWITCH[id] ? e.what: e.type === 'switch' ? STOP.button || 'A push button. The emergency stop is at the top of this screen; the trip reset is on the furnace, F-120.' : `Measured at ${e.at}, ${(reg.get(e.at)?.name || 'the unit').toLowerCase()}. A reading only: nothing to set here.`), el('div', { className: 'pvrow' }, v), ...switches(id), b, el('div', { className: 'mini' }, el('canvas', { id: 'fpc', height: 150 })), el('div', { className: 'seg span', id: 'fpspan' }), alarmsFor(tag)];
  }
  let fpSpan = 600;
  function fpTrend() {
    const c = $('fpc'); if (!c || !selected) return; const sp = $('fpspan');
    if (sp && !sp.children.length) for (const [s, n] of [[600, '10 min'], [3600, '1 h'], [8 * 3600, '8 h']]) sp.append(el('button', { textContent: n, ariaPressed: String(s === fpSpan), onclick: () => { fpSpan = s; for (const b of sp.children) b.setAttribute('aria-pressed', String(b.textContent === n)); fpTrend(); } }));
    const tag = selected, main = isLoop(tag) ? tag : PUMPS.includes(tag) ? ({ ...Object.fromEntries(Object.entries(E.pumpRows || {}).map(([k, v]) => [k, v[0]])), 'P-101': 'FC-101', 'P-101B': 'FC-101', 'P-102': 'FI-130', 'P-102B': 'FI-130', 'P-103': 'FC-133', 'P-104': 'FC-135', 'P-105': 'FC-131', 'P-106': 'FC-132', 'P-107': 'FI-154', 'P-108': 'FI-142', 'C-101': 'FI-141' }[tag]) : equip(tag) ? equip(tag)[1].find(t => rec.tags().includes(t)) : reg.value(tag);
    if (!rec.tags().includes(main)) { c.parentNode.hidden = true; return; } c.parentNode.hidden = false;
    const strips = [strip(main)]; if (isLoop(main)) strips.push({ title: 'Valve', unit: '%', digits: 0, lo: 0, hi: 100, lines: [{ tag: main + '.POS', kind: 'out' }] });
    const t1 = now(); drawStrips(c, strips, rec.get, t1 - fpSpan, t1, ink(), { timeLabel: clockShort, time: true });
  }
  const strip = tag => ({ title: `${tag} ${nameOf(tag)}`, unit: unitOf(tag), digits: digitsOf(tag), minSpan: room.ranges[tag] ? (room.ranges[tag][1] - room.ranges[tag][0]) * 0.04 : 0.5, lines: isLoop(tag) ? [{ tag, kind: 'pv' }, { tag: tag + '.SP', kind: 'sp' }] : [{ tag, kind: 'pv' }], limits: limitsOf(tag) });
  const clockShort = t => t < 0 ? '' : clock(t).replace(/:\d\d$/, ''), clockLong = t => t < 0 ? '' : clock(t);

  // ---------- trends view ----------
  let group = 0, span = 3600, cursor = null;
  room.trends.forEach((g, i) => $('tgroups').append(el('button', { textContent: g.name, ariaPressed: String(!i), onclick: e => { group = i; for (const b of $('tgroups').children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); drawTrend(); } })));
  for (const [s, n] of [[600, '10 min'], [3600, '1 hour'], [8 * 3600, '8 hours'], [24 * 3600, '24 hours']]) $('tspan').append(el('button', { textContent: n, ariaPressed: String(s === span), onclick: e => { span = s; for (const b of $('tspan').children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); drawTrend(); } }));
  let findAt = () => null;
  function drawTrend() {
    if (view !== 'trends') return; const t1 = now(), strips = room.trends[group].tags.map(strip);
    findAt = drawStrips($('tc'), strips, rec.get, t1 - span, t1, ink(), { timeLabel: span > 3600 ? clockShort : clockLong, mark: cursor?.t, time: true });
    const r = cursor && findAt(cursor.x); $('tread').replaceChildren(...(r && r.t >= 0 ? [el('b', { textContent: clock(r.t) }), ...r.rows.map(x => el('span', {}, `${x.kind === 'sp' ? 'setpoint' : x.title.split(' ')[0]} ${x.v} ${x.unit}`))] : [el('span', { textContent: 'Point at the trend to read values at any moment. Dashed lines are setpoints; dotted lines are alarm limits.' })]));
  }
  const tcv = $('tc'); const pt = e => { const b = tcv.getBoundingClientRect(); cursor = { x: e.clientX - b.left }; const r = findAt(cursor.x); cursor.t = r?.t; drawTrend(); };
  tcv.addEventListener('pointermove', pt); tcv.addEventListener('pointerdown', pt); tcv.addEventListener('pointerleave', () => { cursor = null; drawTrend(); });

  // ---------- alarm list and journal ----------
  let filter = 0, jfilter = 'all', lastShown = '';
  [[0, 'All'], [1, 'High'], [2, 'Medium'], [3, 'Low']].forEach(([p, n]) => $('afilter').append(el('button', { ariaPressed: String(!p), onclick: e => { filter = p; for (const b of $('afilter').children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); drawAlarms(true); } }, p ? icon(p) : '', n)));
  [['all', 'Everything'], ['alarm', 'Alarms'], ['operator', 'Your actions']].forEach(([k, n]) => $('jfilter').append(el('button', { textContent: n, ariaPressed: String(k === 'all'), onclick: e => { jfilter = k; for (const b of $('jfilter').children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); drawJournal(); } })));
  $('ackall').onclick = $('ackall2').onclick = () => { const c = alarms.counts().new; alarms.ackAll(); if (c) alarms.log({ type: 'operator', text: `Acknowledged ${c} alarm${c > 1 ? 's' : ''}` }); refresh(); };
  function alarmRow(a, compact) {
    const fresh = !a.acked, b = el('button', { className: 'ack', textContent: 'Ack', ariaLabel: `Acknowledge ${a.id}`, hidden: !fresh, onclick: e => { e.stopPropagation(); alarms.ack(a.id); refresh(); } });
    const v = a.kind === 'ON' || a.kind === 'OFF' ? '' : `${num(a.value, digitsOf(a.tag))} ${unitOf(a.tag)}`;
    return el('li', { className: `arow${fresh ? ' fresh' : ''}${a.active ? '' : ' gone'}`, tabIndex: 0, onclick: () => open(owner(a.tag)), onkeydown: e => { if (e.key === 'Enter') e.currentTarget.click(); } },
      icon(a.pri, { fresh, gone: !a.active }), el('span', { className: 'at', textContent: clock(a.at).replace(/^Day \d+ /, '') }), el('span', { className: 'atext' }, el('b', { textContent: a.tag }), ' ', a.text, compact ? '' : el('small', { textContent: ` ${a.active ? (a.acked ? 'Acknowledged' : 'New') : 'Cleared, not acknowledged'}${v ? ' · now ' + v : ''}` })), b);
  }
  function drawAlarms(force) {
    const all = alarms.list(), k = all.map(a => a.id + a.active + a.acked).join() + filter;
    if (!force && k === lastShown) return; lastShown = k;
    const vis = all.filter(a => !filter || a.pri === filter), none = el('li', { className: 'none', textContent: all.length ? 'None at this priority.' : 'No alarms. Everything is within its limits.' });
    $('alist').replaceChildren(...(vis.length ? vis.map(a => alarmRow(a)) : [none]));
    $('aside-list').replaceChildren(...(all.length ? all.slice(0, 40).map(a => alarmRow(a, true)) : [el('li', { className: 'none', textContent: 'No alarms.' })]));
    if (view === 'alarms') drawJournal();
  }
  let lastJ = -1;
  function drawJournal() {
    const j = alarms.journal(); if (j.length === lastJ && drawJournal.f === jfilter) return; lastJ = j.length; drawJournal.f = jfilter;
    const keep = e => jfilter === 'all' || (jfilter === 'alarm' ? ['raised', 'cleared', 'flood', 'flood over'].includes(e.type) : ['operator', 'upset', 'guess'].includes(e.type));
    const WORD = { raised: 'Alarm', cleared: 'Cleared', acknowledged: 'Acknowledged', operator: 'You', guess: 'You', upset: 'Trainer', flood: 'Flood', 'flood over': 'Flood' };
    $('jlist').replaceChildren(...j.filter(keep).slice(-300).reverse().map(e => el('li', { className: 'j ' + e.type.replace(' ', '-') }, el('span', { className: 'at', textContent: clock(e.t) }), el('span', { className: 'jk' }, e.pri && e.type === 'raised' ? icon(e.pri) : '', WORD[e.type]), el('span', {}, e.tag && !['operator', 'upset', 'guess'].includes(e.type) ? el('b', { textContent: e.tag + ' ' }) : '', e.text, e.refused ? `. Refused: ${e.refused}` : ''))));
    if (!$('jlist').children.length) $('jlist').append(el('li', { className: 'none', textContent: 'Nothing yet. Alarms, acknowledgements and every change you make are listed here with the time.' }));
  }

  // ---------- banner: counts, newest alarm, flood ----------
  function banner() {
    const c = alarms.counts(), fl = alarms.flood(), rate = alarms.rate(), list = alarms.list(), top = list.find(a => !a.acked && a.active) || list.find(a => a.active);
    $('cnt').replaceChildren(...[1, 2, 3].map(p => el('span', { className: 'cn' + (c[p] ? '' : ' zero'), title: `${priName(p)} priority, active` }, icon(p, { fresh: list.some(a => a.pri === p && !a.acked) }), el('b', { textContent: c[p] }))));
    $('newest').replaceChildren(...(top ? [el('b', { textContent: top.tag }), ' ', top.text] : [el('span', { className: 'quiet', textContent: 'No alarms' })]));
    $('newest').onclick = top ? () => open(owner(top.tag)) : null;
    $('rate').textContent = `${rate} in 10 min`; $('rate').title = `${rate} alarms raised in the last 10 minutes of plant time. More than ${E.alarmData.flood.count} is a flood.`; $('rate').classList.toggle('hot', rate > E.alarmData.flood.count * 0.7 && !fl);
    $('flood').hidden = !fl; if (fl) $('flood').textContent = `Alarm flood: ${rate} alarms in 10 minutes. Deal with the first alarm, not the newest.`;
    $('ackall').disabled = !c.new; $('ackall2').disabled = !c.new; $('ackall').textContent = c.new ? `Acknowledge ${c.new}` : 'Acknowledge';
    root.querySelectorAll('[data-view=alarms] b').forEach(b => { b.textContent = c.shown || ''; });
    const esd = read(STOP.on) > 0, trip = plant.tripReason();
    $('stopband').hidden = !esd && !trip; $('stoptxt').textContent = esd ? STOP.active || 'Emergency stop active: charge pump held off, furnace tripped.' : trip === 'Not lit yet' ? 'The furnace is not lit.' : trip ? `${STOP.what || 'Furnace'} tripped: ${trip.toLowerCase()}.` : '';
    $('trip-reset').hidden = esd || !trip; $('trip-reset').textContent = trip === 'Not lit yet' ? 'Light the furnace' : STOP.label || 'Reset furnace trip'; $('esd').textContent = esd ? 'Release stop' : 'Emergency stop'; $('esd').classList.toggle('held', esd);
  }

  // ---------- loop test page: the trends from tests/loops.mjs ----------
  let testsDrawn = false;
  function drawTests() {
    if (!tests) return; $('tsum').textContent = `${tests.passed} of ${tests.total} step tests passed. A loop passes if, within ${tests.rules.settle / 3600} hours of the step, it is within ${tests.rules.offset}% of the step of its new setpoint, has stopped swinging (less than ${tests.rules.swing}% of the step over the last 30 minutes), and its valve is not stuck at an end stop.`;
    if (testsDrawn) return redrawTests(); testsDrawn = true;
    const grid = $('tgrid'); grid.replaceChildren();
    for (const loop of [...new Set(tests.tests.map(t => t.loop))]) {
      const pair = tests.tests.filter(t => t.loop === loop), card = el('section', { className: 'tcard' }, el('h3', {}, el('span', { className: 'ktag', textContent: loop }), ' ', pair[0].name));
      for (const r of pair) {
        const c = el('canvas', { height: 200 }); c._r = r;
        const m = `${r.size === 'small' ? 'Small' : 'Large'} step, ${num(r.sp0, r.digits)} to ${num(r.target, r.digits)} ${r.unit}: overshoot ${r.overshoot}%, within 5% of the step after ${r.settle < 60 ? Math.round(r.settle) + ' s' : (r.settle / 60).toFixed(r.settle < 600 ? 1 : 0) + ' min'}, ${r.swing < 0.5 ? 'no swing left' : 'still swinging ' + r.swing + '%'}.`;
        card.append(el('div', { className: 'tone' }, el('p', { className: 'tm' }, r.ok ? el('span', { className: 'pass', textContent: 'Pass' }) : el('span', { className: 'fail', textContent: 'Fail' }), ' ', m, r.why ? ` ${r.why}.` : ''), c));
      }
      grid.append(card);
    }
    redrawTests();
  }
  // show each loop over a time that suits its speed: two and a half times its settling time, 15 minutes to 3 hours
  const end = r => Math.min(r.t[r.t.length - 1], Math.max(900, Math.ceil(r.settle * 2.5 / 300) * 300));
  function redrawTests() {
    for (const c of $('tgrid').querySelectorAll('canvas')) {
      const r = c._r, T = r.t, e = end(r), n = T.findIndex(t => t > e), cut = a => n < 0 ? a : a.slice(0, n + 1); const get = tag => ({ t: cut(T), v: cut(tag.endsWith('.POS') ? r.out : tag.endsWith('.SP') ? r.sp : r.pv) });
      drawStrips(c, [{ title: `${r.loop}`, unit: r.unit, digits: r.digits, minSpan: Math.abs(r.delta) * 1.6, lines: [{ tag: r.loop, kind: 'pv' }, { tag: r.loop + '.SP', kind: 'sp' }] }, { title: 'Valve', unit: '%', digits: 0, lo: Math.max(0, Math.floor(Math.min(...r.out) / 10) * 10 - 10), hi: Math.min(100, Math.ceil(Math.max(...r.out) / 10) * 10 + 10), minSpan: 20, lines: [{ tag: r.loop + '.POS', kind: 'out' }] }],
        get, T[0], end(r), ink(), { timeLabel: t => (t / 60).toFixed(0) + ' min', mark: 0, time: true });
    }
  }

  // ---------- colours for the canvases, read from the page ----------
  let INK = null; const ink = () => INK || (INK = (() => { const q = el('i'); home.append(q); const v = n => { q.style.color = `var(${n})`; return getComputedStyle(q).color; }; const r = { ink: v('--ink'), ink2: v('--ink2'), grid: v('--grid'), plot: v('--plot'), line: v('--line'), pri: { 1: v('--p1'), 2: v('--p2'), 3: v('--p3') }, font: getComputedStyle(host).fontFamily }; q.remove(); return r; })());   // canvas needs colours worked out, not var()
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { INK = null; refresh(); if (view === 'tests') redrawTests(); });
  const themeWatch = new MutationObserver(() => { INK = null; refresh(); if (view === 'tests') redrawTests(); }); themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  // ---------- refresh and clock ----------
  function refresh() {
    for (const f of live) f(); for (const f of fpLive) f(); banner(); drawAlarms(); $('clock').textContent = clock(now());
    if (view === 'trends') drawTrend(); if (view === 'alarms') drawJournal(); if (selected) fpTrend();
  }
  addEventListener('resize', () => { if (view === 'tests') redrawTests(); refresh(); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && host.clientWidth && selected && !$('esd-dlg').open) fpEl.querySelector('.x')?.click(); });
  let last = 0, owed = 0, seen = 0;
  function frame(t) {
    const dt = Math.min(0.25, (t - last) / 1000); last = t;
    if (!paused) { owed += dt * speed; let n = Math.min(Math.floor(owed), 900); owed -= n; if (owed > 5) owed = 0; while (n-- > 0) { plant.step(1); alarms.check(); rec.record(); } }
    if (t - seen > 250) { seen = t; refresh(); }
    requestAnimationFrame(frame);
  }
  // every tag in the unit by name, for people who would rather search than tap
  { const GROUPS = [['Control loops', e => e.type === 'controller'], ['Equipment', e => e.type === 'equipment'], ['Standby machines', e => e.type === 'standby'], ['Pipes', e => e.type === 'line'], ['Measured readings', e => e.type === 'indicator' || e.type === 'switch'], ['Worked-out readings', e => e.type === 'calculated'], ['Transmitters', e => e.type === 'transmitter'], ['Valves', e => e.type === 'valve'], ['Systems', e => e.type === 'unit']];
    for (const [label, f] of GROUPS) $('tagfind').append(el('optgroup', { label }, ...reg.all(reg.home).filter(f).sort((a, b) => a.tag.localeCompare(b.tag)).map(e => el('option', { value: e.tag, textContent: `${e.tag}  ${e.name}` }))));
    $('tagfind').onchange = e => { const t = e.target.value; e.target.value = ''; if (t) open(t); }; }
  if (E.host) { show('overview'); refresh(); return { open, show, refresh, view: () => view, close: () => fpEl.querySelector('.x')?.click(), selected: () => selected, trainer: show => { root.querySelector('.trainer').hidden = !show; } }; }
  const fromHash = () => { const h = location.hash.slice(1); show(VIEWS.includes(h) ? h : 'overview'); }; addEventListener('hashchange', fromHash);
  fromHash(); refresh(); requestAnimationFrame(t => { last = t; frame(t); });
  return { open, show, refresh };
}
