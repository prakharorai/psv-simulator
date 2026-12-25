// The map's page: details panel, follow a product, find an item, key figures.
// It is handed `eye`, which can only read tags, so nothing here can change the plant. Works in its own page or inside the training page.
import { createMap, heat } from './map.js';
import { createTags } from '../engine/tags.js';

export function startMapPage(E) {
  const { eye, tags: TAGS, map: MAP, trip, embedded } = E, root = E.root || document, home = E.root || document.body, wide = () => E.host ? E.host.clientWidth : innerWidth, reg = createTags(TAGS);
  if (embedded) root.querySelectorAll('.top h1,.clock').forEach(n => { n.hidden = true; n.style.display = 'none'; });
  const $ = i => root.getElementById(i), el = (t, p = {}, ...k) => { const e = document.createElement(t); for (const [a, b] of Object.entries(p)) a in e ? e[a] = b : e.setAttribute(a, b); e.append(...k); return e; };
const info = {}; for (const g of [...TAGS.groups, { tags: TAGS.commands }, ...(E.also || [])]) for (const t of g.tags) info[t.tag] = t;
const num = (v, d) => { const s = v.toFixed(d); return Number(s) === 0 ? s.replace('-', '') : s; };

// what a reading is called and how it is shown
function tell(tag) {
  const [id, part] = tag.split('.'), v = eye.read(tag), t = info[tag] || info[id];
  if (part === 'RUN') return [/B$/.test(id) ? 'Standby pump' : 'Now', v ? 'Running' : 'Stopped', '', id]; if (part === 'MODE') return ['Mode', v ? 'Automatic' : 'Manual', '', id]; if (part === 'POS') return ['Valve open', num(v, 0), '%', id]; if (part === 'SP') return ['Setpoint', num(v, t.digits), t.unit, id];
  if (part === 'FOUL') return ['Dirt, 0 clean to 5', num(v, 1), '', id]; if (t.states) return [t.name, t.states[v > 0 ? 1 : 0], '', id]; if (part === 'BYP') return ['Bypass open', num(v, 0), '%', id]; if (tag === 'E-107.AVAIL') return ['Fans available', num(v, 0), '%', id];
  if (tag === 'HS-100') return ['Emergency stop', v ? 'Pressed' : 'Off', '', tag]; if (/^HS-[12]20$/.test(tag)) return ['Trip reset button', trip() ? 'Trip waiting to be reset' : 'Nothing to reset', '', tag];
  if (/^PSV/.test(tag)) return ['Relief valves', v ? 'Open' : 'Shut', '', tag]; if (/^XA/.test(tag)) return ['Trip', v ? 'Tripped' : 'Healthy', '', tag]; return [t.name, num(v, t.digits ?? 0), t.unit, tag];
}
let marked = null, live = [];                                                             // the values on show: [function, element]
const list = tags => el('dl', {}, ...tags.map(t => { const a = tell(t), d = el('dd'), f = () => { const [, v, u] = tell(t); d.replaceChildren(v, ...(u ? [' ', el('small', { textContent: u })] : [])); }; f(); live.push(f); return el('div', { className: a[3] === marked ? 'mark' : '' }, el('dt', {}, a[0], el('small', { textContent: a[3] })), d); }));
const flows = rows => el('dl', {}, ...rows.map(([name, tag, f]) => { const d = el('dd'), g = () => d.replaceChildren(num(map.flow(f), 1), ' ', el('small', { textContent: 't/h' })); g(); live.push(g); return el('div', {}, el('dt', {}, name, el('small', { textContent: tag })), d); }));

const pop = $('pop'); let trace = null, at = 0, speed = 1, paused = false, hinted = false;
const small = () => wide() < 820;
const map = createMap(eye, MAP, { stage: $('stage'), canvas: $('cv'), tags: $('tags'),
  sky: () => sky, ink: () => sky.ink, pad: () => { const h = pop.hidden ? 0 : pop.offsetHeight + 8; return small() ? [6, 0, h, 0] : pop.hidden ? [8, 8, 8, 8] : pop.classList.contains('left') ? [8, 62, 8, 346] : [8, 346, 8, 8]; },
  keep: () => { const s = $('stage').getBoundingClientRect(); return [...root.querySelectorAll('#stage .over:not([hidden])')].map(e => { const b = e.getBoundingClientRect(); return [b.left - s.left - 4, b.top - s.top - 4, b.width + 8, b.height + 8]; }).filter(b => b[2] > 8); } },
  { pick(tag, byUser) { open(tag); if (tag && byUser) E.onPick?.(tag); }, view(far) { if (MAP.solo) far = false; $('v-refinery').setAttribute('aria-pressed', far); $('v-unit').setAttribute('aria-pressed', !far); } });

const closer = () => el('button', { className: 'x', textContent: '×', ariaLabel: 'Close', onclick: () => { if (trace) follow(''); else map.pick(null, true); } });
function fill(...kids) { live = []; const n = kids.map(k => typeof k === 'function' ? k() : k).flat().filter(Boolean); pop.replaceChildren(closer(), ...n); pop.hidden = false; pop.scrollTop = 0; }
function side(o) { if (small()) return; const w = $('stage').clientWidth, [cx, , k] = map.camera(), b = o?.box || (o?.r && [o.r.bb[0], 0, o.r.bb[2] - o.r.bb[0]]); if (b) pop.classList.toggle('left', (b[0] + b[2] / 2 - cx) * k + w / 2 > w * .58); }
const REL = { A: 'Running now', on: 'Running now', B: 'Opens in Release B', C: 'Opens in Release C' };
function open(tag) {
  hinted = true; $('hint').hidden = true;
  if (!tag) { if (trace) return stage(); pop.hidden = true; live = []; return; }
  if (E.quiet?.()) { pop.hidden = true; live = []; return map.redraw(); }                 // a lesson says it in its own panel
  const o = map.get(tag); side(o); const head = [el('span', { className: 'id', textContent: tag }), o.rel ? el('span', { className: 'rel', textContent: REL[o.rel] }) : '', el('h2', { textContent: o.name }), el('p', { textContent: o.what })];
  if (o.into) fill(...head, () => list(o.read), el('button', { className: 'go', textContent: 'Go into the treating units', onclick: () => { map.pick(null); E.into(o.into); } }), el('p', { className: 'note', textContent: 'Read live from this unit, which runs on what the crude unit is making now.' }));
  else if (o.icon) { const come = map.streams.filter(s => s.to === tag), gone = map.streams.filter(s => s.from === tag), nm = t => map.get(t).name; fill(...head, () => flows([...come.map(s => [`In: ${s.name.toLowerCase().replace('lpg', 'LPG')}`, `${s.tag}, from ${nm(s.from).toLowerCase()}`, s.flow]), ...gone.map(s => [`Out: ${s.name.toLowerCase().replace('lpg', 'LPG')}`, `${s.tag}, to ${nm(s.to).replace(/^[A-Z](?=[a-z])/, c => c.toLowerCase())}`, s.flow])]), el('p', { className: 'note', textContent: 'These are the crude unit’s live flows times the yields in the build plan. The unit itself is not simulated yet.' })); }
  else if (o.uv) fill(...head, () => flows([['Flow', o.tag, o.flow]]), el('p', { className: 'note', textContent: o.from === 'U-100' || o.live ? 'Read live.' : 'The crude unit’s live flow times the yield in the build plan.' }));
  else { const r = o.read, n = r.length > 8 && !r.slice(6).includes(marked) ? 6 : r.length; fill(...head, () => list(r.slice(0, n)), n < r.length ? () => el('details', {}, el('summary', { textContent: `${r.length - n} more readings` }), list(r.slice(n))) : '', tag === 'U-100' ? el('button', { className: 'go', textContent: 'Go into the crude unit', onclick: () => { map.pick(null); map.view('unit'); } }) : ''); }
  const e = reg.get(tag), asked = marked || tag; if (e?.loop && e.type === 'controller') pop.append(el('p', { className: 'note', textContent: `One loop, three tags: ${e.sensor} measures, ${e.tag} decides, ${e.valve} moves.` }));
  if (E.go && e?.area === reg.home) pop.append(el('div', { className: 'links' }, el('button', { textContent: 'On the PFD', onclick: () => E.go('drawings', asked, 'pfd') }), el('button', { textContent: 'On the P&ID', onclick: () => E.go('drawings', asked, 'pid') }), el('button', { textContent: 'Control room', onclick: () => E.go('control', asked) }), ...(E.sized?.(tag) ? [el('button', { textContent: 'Machine room', onclick: () => E.go('machines', tag) })] : [])));
  if (!small()) side(o); map.redraw();
}
// open any tag in the list: a reading opens the pipe or equipment where it is measured, with its row marked
function openTag(tag) { const at = reg.place(tag); if (!at) return null; if (trace) follow(''); marked = at === reg.base(tag) || reg.get(tag).type === 'valve' ? null : reg.base(reg.value(tag)); map.pick(at, true); marked = null; return at; }

// follow the crude to one product, a stop at a time
for (const t of MAP.traces) $('follow').append(el('option', { value: t.id, textContent: t.from || `Crude to ${t.name.toLowerCase()}` }));
function follow(id, i = 0) { trace = MAP.traces.find(t => t.id === id) || null; at = i; $('follow').value = trace ? id : ''; map.follow(trace); if (!trace) { map.pick(null); pop.hidden = true; live = []; return; } hinted = true; $('hint').hidden = true; pop.classList.remove('left'); stage(); if (small()) { if (map.camera()[2] < .24) map.view('unit', true); map.show(trace.stops[at], .42); } else map.view('unit'); }
function stage(move) {
  const t = trace, tag = t.stops[at], o = map.get(tag), next = t.stops[at + 1], ln = next ? map.lineAfter(tag, next) : null, n = t.stops.length, back = t.stops.indexOf(tag) < at;
  const what = back && t.again ? t.again : back ? `${t.name} passes ${tag} again, this time giving heat to cold crude instead of taking it.` : o.what, stay = root.activeElement?.id;
  map.at(tag);
  fill(el('p', { className: 'step', textContent: `${t.from || `Crude to ${t.name.toLowerCase()}`}, stop ${at + 1} of ${n}` }), el('div', { className: 'track' }, ...t.stops.map((_, i) => el('i', { className: i <= at ? 'd' : '' }))), el('h2', { style: 'margin-top:8px' }, el('span', { className: 'id', textContent: tag, style: 'margin:0 8px 0 0;vertical-align:2px' }), o.name), el('p', { textContent: what }),
    ln ? () => { const temp = typeof ln.T === 'string' ? ln.T : null; return list([...(temp ? [temp] : []), typeof ln.flow === 'string' ? ln.flow : ln.flow[0]]); } : el('p', { textContent: `End of the line: ${t.end}.` }),
    el('div', { className: 'nav' }, el('button', { id: 'prev', textContent: '‹ Back', disabled: !at, onclick: () => { at--; stage(true); } }), next ? el('button', { id: 'next', className: 'go', textContent: 'Next stop ›', onclick: () => { at++; stage(true); } }) : el('button', { id: 'next', className: 'go', textContent: trace.next ? 'Where it goes' : 'Done', onclick: trace.next ? beyond : () => follow('') })));
  if (stay === 'next' || stay === 'prev') { const b = $(stay); (b.disabled ? $('next') : b).focus({ preventScroll: true }); } if (move) map.show(tag, small() ? .42 : 0); map.redraw();
}
// the last step: zoom out and show what the refinery does with it
function beyond() {
  const b = map.get(trace.next); fill(el('p', { className: 'step', textContent: `${trace.name} in the refinery` }), el('p', { textContent: `Next: ${b.name.toLowerCase()} (${b.tag}). ${b.what.split('. ')[0].replace(/\.$/, '')}.` }),
    el('div', { className: 'nav' }, el('button', { textContent: '‹ Back', onclick: () => { map.view('unit', true); stage(true); } }), el('button', { id: 'next', className: 'go', textContent: 'Done', onclick: () => { follow(''); } })));
  $('next').focus({ preventScroll: true }); map.at(null); map.view('onward');
}
$('follow').onchange = e => follow(e.target.value);

// every item by name, for people who would rather search than tap
{ const g = (label, rows) => rows.length && $('find').append(el('optgroup', { label }, ...rows.map(o => el('option', { value: o.tag, textContent: `${o.tag}  ${o.name}` })))), by = f => MAP.items.filter(f).sort((a, b) => a.tag.localeCompare(b.tag));
  g('Equipment', by(i => i.kind !== 'valve' && i.kind !== 'pump')); g('Pumps', by(i => i.kind === 'pump')); g('Control valves', by(i => i.kind === 'valve')); g('Lines', MAP.lines); if (!MAP.solo) g('Whole refinery', [MAP.unit, ...MAP.blocks, MAP.shared]); }
$('find').onchange = e => { const t = e.target.value; e.target.value = ''; if (!t) return; if (trace) follow(''); map.pick(t, true); };

$('v-refinery').onclick = () => { if (E.out) return E.out(); if (!trace) map.pick(null); map.view('refinery'); }; $('v-unit').onclick = () => { if (!trace) map.pick(null); map.view('unit'); }; $('zin').onclick = () => map.zoom(1.5); $('zout').onclick = () => map.zoom(1 / 1.5);
const SP = [1, 10, 100, 600]; const clock = () => { $('speed').textContent = `Speed ${speed}×`; $('play').textContent = paused ? 'Run' : 'Pause'; $('play').setAttribute('aria-pressed', paused); map.speed(paused ? 0 : 1); };
$('speed').onclick = () => { speed = SP[(SP.indexOf(speed) + 1) % 4]; clock(); }; $('play').onclick = () => { paused = !paused; clock(); };
addEventListener('keydown', e => { if (e.key === 'Escape' && !pop.hidden && home.isConnected && $('stage').clientWidth) { if (trace) follow(''); else map.pick(null); } });

$('ramp').style.background = `linear-gradient(90deg,${Array.from({ length: 21 }, (_, i) => heat(20 + i * 17.5)).join(',')})`;
const kpis = (E.kpis || [['Crude feed', 'FI-101'], ['Furnace outlet', 'TC-120'], ['Column top', 'PC-130'], ['Heat recovered', 'QI-100'], ['Naphtha', 'FI-142'], ['Kerosene', 'FC-131'], ['Diesel', 'FC-132'], ['Residue', 'FI-154']]).map(([n, t]) => { const b = el('b'); $('kpi').append(el('div', { className: 'k' }, el('span', { textContent: n }), b, el('small', { textContent: info[t].unit }))); return [t, b]; });
function status() { if (E.status) return E.status(eye.read); const r = trip(), p = []; if (r === 'Not lit yet') return ['Cold, furnace not lit', 0]; if (!r && eye.read('HS-150') > 0) return ['Starting up, oil going round and round', 0]; if (r) p.push('Furnace tripped: ' + r.toLowerCase()); if (eye.read('PSV-130')) p.push('relief valves open to flare'); else if (eye.read('PC-130') > 2) p.push('column pressure high'); if (!r && eye.read('FC-101') < 5) p.push('no crude flow'); const s = p.join(', '); return s ? [s[0].toUpperCase() + s.slice(1), 1] : [eye.read('FC-101') > 560 ? 'Running' : 'Running at a low rate', 0]; }
function values() { map.look(); for (const f of live) f(); for (const [t, b] of kpis) b.textContent = num(eye.read(t), info[t].digits); const [m, a] = status(); if ($('state').textContent !== m) $('state').textContent = m; $('state').classList.toggle('alert', !!a); }

let sky = {}; const theme = () => { const s = getComputedStyle(document.documentElement), q = el('i'); home.append(q); const v = n => { q.style.color = `var(${n})`; return getComputedStyle(q).color; }; sky = { floor: v('--sky'), block: v('--plot'), ink: v('--ink') }; q.remove(); map.redraw(); }; theme();
const mo = new MutationObserver(theme); mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); matchMedia('(prefers-color-scheme: dark)').addEventListener('change', theme);
$('hint').textContent = matchMedia('(pointer: coarse)').matches ? 'Drag to move, pinch to zoom, tap anything to see what it does' : 'Drag to move, scroll to zoom, click anything to see what it does'; setTimeout(() => { $('hint').hidden = true; }, 9000);

  // the page that owns the clock calls these: tick many times a second, values about four
  return { open: openTag, pick: t => map.pick(t, true), close: () => { if (trace) follow(''); map.pick(null); }, follow, map, values, tick: dt => map.frame(dt), clock, state: () => ({ cam: map.camera(), sel: map.selected(), speed, paused, trace: trace?.id, at }), restore(d) { speed = d.speed; paused = d.paused; if (d.trace) follow(d.trace, d.at); else if (d.sel) map.pick(d.sel); map.place(d.cam); }, run: () => (paused ? 0 : speed), theme };
}
