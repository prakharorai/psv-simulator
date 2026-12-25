// The machine room: your simulators, opened at the plant's live numbers, and the size chosen in them sent back.
// Each simulator is a page of its own in a frame. It is told the plant's numbers through the frame's name, and answers with messages.
// Nothing it says is trusted: only the frame that is open is listened to, and plant.fit checks every size before it is fitted.
import { SIZED } from '../engine/sizes.js';

const f = (v, d = 0) => { const t = (+v).toFixed(d); return Number(t) === 0 ? t.replace('-', '') : t; };
// what each item is doing, in a line
export const DOING = {
  'P-101': l => (l.on ? `${f(l.flow)} m³/h at ${f(l.outlet, 1)} barg, ${f(l.power)} kW` : 'Stopped'),
  'C-101': l => (l.on ? `${f(l.kgh / 1000, 1)} t/h of off-gas, taken in at ${f(l.suction, 2)} bara` : 'Stopped'),
  'E-101': l => `${f(l.Q, 1)} MW, diesel cooled from ${f(l.Thi)} to ${f(l.Tho)} °C`,
  'PSV-130': l => `${l.open ? 'Open' : 'Shut'}. Column at ${f(l.op, 2)} barg, set at ${f(l.set, 1)}`,
  'BV-163': l => `Tank at ${f(l.p, 1)} mbar, ${f(l.fill)} m³/h of diesel coming in`,
  'S-02': l => `${f(l.flow)} m³/h at ${f(l.v, 1)} m/s, ${f(l.dp, 2)} bar lost`,
  'S-11': l => `${f(l.kgh / 1000)} t/h at ${f(l.v)} m/s, ${f(l.dp, 3)} bar lost`,
  'C-250': l => (l.on ? `${f(l.kgh / 1000, 2)} t/h of hydrogen, taken in at ${f(l.suction, 1)} bara` : 'Stopped'),
  'PSV-240': l => `${l.open ? 'Open' : 'Shut'}. Stripper at ${f(l.op, 1)} barg, set at ${f(l.set)}`,
};
const SIM = { pump: 'Pump simulator', compressor: 'Compressor simulator', exchanger: 'Heat exchanger simulator', psv: 'PSV sizing simulator', 'breather-valve': 'Breather valve simulator', 'line-sizing': 'Line sizing simulator', 'hydrogen-compressor': 'Compressor simulator', 'blowby-psv': 'PSV sizing simulator' };
// small cutaways in the map's own style: black outline, yellow where metal is cut
const o = 'stroke="#0b2434" stroke-width="2.5" stroke-linejoin="round"', cut = 'fill="#ffd21f"', oil = 'fill="#5b3a1c"', steel = 'fill="#c9dbe6"', blue = 'fill="#1877b8"', red = 'fill="#d8452e"';
const ICON = {
  pump: `<path d="M20 56h36l-5-12H25z" ${steel} ${o}/><circle cx="36" cy="30" r="19" ${cut} ${o}/><path d="M48 16V5h16v12c0 7-3 13-9 16z" ${cut} ${o}/><circle cx="36" cy="30" r="13" ${oil} ${o}/><path d="M36 30c0-6 4-10 9-10M36 30c6 0 10 4 10 9M36 30c0 6-4 10-9 10M36 30c-6 0-10-4-10-9" fill="none" stroke="#fff" stroke-width="2.5"/>`,
  compressor: `<rect x="4" y="12" width="26" height="36" rx="4" ${steel} ${o}/><circle cx="17" cy="30" r="8" fill="#fff" ${o}/><path d="M17 26l27 3v3l-27 2z" ${steel} ${o}/><path d="M36 14h36v32H36z" ${cut} ${o}/><path d="M36 20h30v20H36z" fill="#cfeaf8" ${o}/><rect x="44" y="20" width="9" height="20" ${steel} ${o}/>`,
  exchanger: `<path d="M12 14h52a10 16 0 0 1 0 32H12a10 16 0 0 1 0-32z" ${cut} ${o}/><path d="M16 19h44v22H16z" ${red} ${o}/><path d="M16 25h44M16 30h44M16 35h44" stroke="#cfeaf8" stroke-width="3"/><path d="M28 19v14M38 41V27M48 19v14" stroke="#0b2434" stroke-width="2.5"/><path d="M22 14V5h8v9M46 46v9h8v-9" ${steel} ${o}/>`,
  psv: `<path d="M28 58V40h16v18z" ${cut} ${o}/><path d="M26 40V26h24l20-2v15l-20 1z" ${cut} ${o}/><rect x="28" y="6" width="16" height="21" rx="2" ${steel} ${o}/><path d="M31 11l10 3-10 3 10 3-10 3" fill="none" stroke="#0b2434" stroke-width="2.5"/><path d="M31 40l5-7 5 7z" ${red} ${o}/>`,
  'breather-valve': `<path d="M4 56c16-10 52-10 68 0" fill="none" ${o}/><path d="M32 50V20h12v30" ${cut} ${o}/><path d="M12 22V9h22v13M42 22V9h22v13" ${cut} ${o}/><rect x="15" y="14" width="16" height="4" ${red} ${o}/><rect x="45" y="18" width="16" height="4" ${blue} ${o}/>`,
  'line-sizing': `<path d="M4 16h68v28H4z" ${cut} ${o}/><path d="M4 21h68v18H4z" INSIDE/><path d="M4 21h68M4 39h68" ${o}/><path d="M14 30h32M40 24l8 6-8 6" fill="none" stroke="#fff" stroke-width="3"/><path d="M58 10v40h6V10z" ${steel} ${o}/>`,
};

export function startMachineRoom(E) {
  const { root, host, plant, reg } = E, $ = i => root.getElementById(i), el = (t, p = {}, ...k) => { const e = document.createElement(t); for (const [a, b] of Object.entries(p)) a in e ? e[a] = b : e.setAttribute(a, b); e.append(...k.filter(x => x !== null && x !== undefined)); return e; };
  const whole = t => t.replace(/(\d) (mm|m|inch)/g, '$1\u00a0$2');
  const theme = () => document.documentElement.dataset.theme || '';
  let tag = null, frame = null, last = null, openedAt = 0, said = null, live = [];

  // ---------- the list ----------
  $('items').append(...plant.sized().map(t => {
    const d = SIZED[t], now = el('p', { className: 'now' }), fit = el('div', { className: 'fit' }), pic = el('div', {}); pic.innerHTML = `<svg viewBox="0 0 76 60" aria-hidden="true">${(ICON[d.machine] || ICON[d.machine === 'blowby-psv' ? 'psv' : 'compressor']).replace('INSIDE', t === 'S-11' ? red : oil)}</svg>`;
    live.push(() => { const m = plant.machine(t), same = JSON.stringify(m.size) === JSON.stringify(m.built); put(now, DOING[t](m.live)); const k = m.says + same; if (fit.k !== k) { fit.k = k; fit.replaceChildren(el('small', { textContent: same ? 'Size fitted' : 'New size fitted', className: same ? '' : 'new' }), el('b', { textContent: whole(m.says) }), same ? '' : el('small', { textContent: `Was ${d.say(m.built)}` })); } });
    return el('li', {}, pic, el('div', { className: 'what' }, el('span', { className: 'id', textContent: t }), el('h3', { textContent: reg.get(t).name }), now), fit, el('button', { textContent: 'Open', ariaLabel: `Open ${t} in the ${SIM[d.machine].toLowerCase()}`, onclick: () => open(t, null, true) }));
  }));
  $('lnote').textContent = 'A new size is fitted at once here. A real plant would shut down first. Every size goes back to the original when a mission or a drill starts.';
  const put = (n, t) => { if (n.textContent !== t) n.textContent = t; };

  // ---------- one simulator ----------
  // size: open with this size chosen instead of the one that is fitted
  function open(t, size, user) {
    const m = plant.machine(t); if (!m) return false; tag = t; last = null; said = null; openedAt = performance.now(); if (size) m.size = { ...size }; $('list').hidden = true; $('one').hidden = false;
    frame?.remove(); $('shell').replaceChildren(); frame = el('iframe', { title: `${SIM[m.machine]}, ${t}`, sandbox: 'allow-scripts', name: JSON.stringify({ ...m, theme: theme() }), src: `machines/${m.machine}.html` }); $('shell').append(frame);
    $('tag').textContent = t; $('name').textContent = reg.get(t).name; refresh(); if (user) E.onOpen?.(t); return true;
  }
  function close() { frame?.remove(); frame = null; tag = null; last = null; $('shell').replaceChildren(); $('one').hidden = true; $('list').hidden = false; refresh(); }
  function heard(e) {
    if (!frame || e.source !== frame.contentWindow || e.data?.from !== 'machine' || e.data.tag !== tag) return; const d = e.data;
    if (!last && $('shell').querySelector('.fail')) $('shell').querySelector('.fail').remove();
    last = { size: Object.fromEntries(Object.keys(SIZED[tag].base).map(k => [k, d.size?.[k]])), note: String(d.note || '').slice(0, 200), rows: (Array.isArray(d.rows) ? d.rows : []).slice(0, 6).map(r => ({ name: String(r.name).slice(0, 40), unit: String(r.unit).slice(0, 12), digits: Math.min(3, Math.max(0, r.digits | 0)), plant: +r.plant, sim: +r.sim })) }; refresh();
  }
  addEventListener('message', heard);
  function send() { if (!last) return; const t = tag, z = last.size, no = plant.fit(t, z), says = plant.machine(t).says; if (no) { said = [no, true]; return refresh(); } said = [`Fitted. ${t} now runs with ${says}.`, false]; E.log?.(t, `${t} given a new size: ${says}`); refresh(); E.onSend?.(t, { ...plant.machine(t).size }); }
  $('back').onclick = close; $('send').onclick = send; $('again').onclick = () => open(tag, null, true);
  $('orig').onclick = () => { const t = tag; plant.fit(t, SIZED[t].base); E.log?.(t, `${t} put back to its original size`); open(t); said = [`${t} is back to ${plant.machine(t).says}.`, false]; refresh(); };

  // the plant above, the simulator below, so that any difference shows
  function compare(m, chosen) {
    const rows = last?.rows || [], c = $('cmp'), key = tag + rows.map(r => r.name).join(), cells = () => [...c.querySelectorAll('td')];
    if (c.dataset.k !== key) { c.dataset.k = key; const td = () => rows.map(() => el('td')); c.replaceChildren(el('table', {}, el('thead', {}, el('tr', {}, el('th'), el('th', { textContent: 'Size', scope: 'col' }), ...rows.map(r => el('th', { textContent: `${r.name}, ${r.unit}`, scope: 'col' })))), el('tbody', {}, el('tr', {}, el('th', { textContent: 'Plant', scope: 'row' }), el('td'), ...td()), el('tr', { className: 'sim' }, el('th', { textContent: 'Simulator', scope: 'row' }), el('td'), ...td())))); }
    const x = cells(), n = rows.length + 1; put(x[0], whole(m.says)); put(x[n], whole(chosen)); rows.forEach((r, i) => { put(x[i + 1], f(r.plant, r.digits)); put(x[n + i + 1], f(r.sim, r.digits)); });
  }
  let told = 0;
  function refresh() {
    if (host.hidden) return; if (!tag) { for (const g of live) g(); return; }
    const m = plant.machine(tag), d = SIZED[tag], z = last?.size, bad = z ? d.check(z) : '', same = z && JSON.stringify(z) === JSON.stringify(m.size); compare(m, z ? (bad ? 'Out of range' : d.say(z)) : 'Loading…'); put($('note'), last?.note || '');
    $('send').disabled = !z || !!bad || same; put($('send'), same ? 'In the plant' : 'Send to the plant'); $('orig').hidden = JSON.stringify(m.size) === JSON.stringify(m.built);
    const s = $('say'), w = bad ? [bad, true] : said; put(s, w ? w[0] : ''); s.classList.toggle('bad', !!w?.[1]);
    if (!last && performance.now() - openedAt > 12000 && !$('shell').querySelector('.fail')) $('shell').append(el('div', { className: 'fail' }, el('p', { textContent: 'The simulator did not load.' }), el('button', { textContent: 'Try again', onclick: () => open(tag) })));
    if (frame && performance.now() - told > 900) { told = performance.now(); frame.contentWindow?.postMessage({ to: 'machine', live: m.live, theme: theme() }, '*'); }
  }
  refresh(); return { open, close, refresh, send, current: () => tag, heard: () => last, shown: () => !!tag };
}
