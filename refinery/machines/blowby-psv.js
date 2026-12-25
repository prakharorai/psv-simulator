// The PSV sizing simulator as the stripper's relief valve, PSV-240, with the level valve ahead of it stuck wide open and the separator run dry.
{
  const s = newState(), blow = CASES.find(c => c.id === 'blow'); CASES.length = 0; CASES.push(blow); for (const k of ['c', 'sel', 'nv', 'ap']) for (const id in s[k]) if (id !== 'blow') delete s[k][id];
  blow.why = 'Level valve LV-240 sticks wide open and drains the separator. With the liquid gone, hydrogen at 60 barg runs straight into a stripper built for 10. All of it has to leave through this relief valve.'; blow.up = 'LV-240 stuck open, separator V-240 empty';
  Object.assign(s, { cur: 'blow' }); Object.assign(s.b, { set: LIVE.set, mawp: LIVE.set, op: +Math.max(0.1, LIVE.op).toFixed(2), type: 'conv', bp: 0.2 }); Object.assign(s.l, { li: 3, lo: 60, hd: 0.2 });
  Object.assign(s.c.blow, { pu: +LIVE.up.toFixed(1), Cv: 46, by: 0, xT: 0.7, fl: 'Custom', M: LIVE.mw, k: LIVE.k, Z: LIVE.Z, T: LIVE.T }); s.nv.blow = SIZE.n; s.sel.blow = SIZE.letter;
  // the valve's Cv is set so that it passes what the plant says it passes
  for (let i = 0; i < 6; i++) s.c.blow.Cv *= LIVE.load / size(blow, s, true).W; s.c.blow.Cv = +s.c.blow.Cv.toFixed(1);
  plantHost.hot.data = s;
  Bridge.ready = () => { const box = document.createElement('div'), H = document.createElement('h3'), row = document.createElement('div'), go = n => { const e = document.getElementById('b-nv'); e.value = n; e.dispatchEvent(new Event('input', { bubbles: true })); mark(); }; H.textContent = 'How many valves'; row.className = 'orf'; row.style.cssText = 'margin-top:10px;grid-template-columns:repeat(4,minmax(0,1fr))'; row.setAttribute('role', 'group'); row.setAttribute('aria-label', 'How many valves share the load'); for (let n = 1; n <= 4; n++) { const b = document.createElement('button'); b.type = 'button'; b.textContent = n; b.onclick = () => go(n); row.append(b); } const mark = () => [...row.children].forEach((b, i) => b.setAttribute('aria-pressed', String(i + 1 === now().n))); box.append(H, row); document.getElementById('orfT').closest('.ctl > div').before(box); mark(); document.addEventListener('input', () => setTimeout(mark, 0)); };
  const now = () => size(CASES[0], plantHost.hot.now(), true);
  Bridge.size = () => { const r = now(); return { n: r.n, letter: r.sel[0] }; };
  Bridge.rows = L => { const r = now(), S = plantHost.hot.now(); return [['Set pressure', 'barg', 1, L.set, S.b.set], ['Stripper pressure', 'barg', 2, L.op, S.b.op], ['Separator pressure', 'barg', 1, L.up, S.c.blow.pu], ['Load if it fails', 't/h', 1, L.load / 1000, r.W / 1000]]; };
}
