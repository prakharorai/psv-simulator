// The plant map: a cutaway of the crude unit inside a block view of the whole refinery.
// It is handed `eye`, which can only read tags. It has no way to change the plant.
const INK = '#0b2434', CUT = '#ffd21f', CUT2 = '#e8b400', PAINT = '#2f6f97', PAINT2 = '#235878', STEEL = '#eef3f6', NONE = '#d3dee5', TAU = Math.PI * 2;
const lim = (v, a, b) => v < a ? a : v > b ? b : v, mix = (a, b, t) => a + (b - a) * t;
// one colour scale for the whole map, 20 to 370 C: the heat exchanger simulator's colours, stretched for a crude unit
export const RAMP = [[20, 13, 58, 140], [55, 38, 112, 200], [105, 118, 178, 232], [145, 214, 226, 238], [180, 250, 196, 172], [225, 240, 124, 88], [290, 214, 58, 34], [370, 130, 10, 20]];
export function heat(T) {
  if (T === null || T === undefined) return NONE; T = lim(T, 20, 370); let i = 1; while (i < RAMP.length - 1 && T > RAMP[i][0]) i++;
  const a = RAMP[i - 1], b = RAMP[i], f = (T - a[0]) / (b[0] - a[0]); return `rgb(${[1, 2, 3].map(j => Math.round(mix(a[j], b[j], f))).join(',')})`;
}
// where the whole-refinery blocks go. Wide screens read left to right, tall screens top to bottom
const WIDE = { U: [2700, 3500, 4700, 5300, 6500, 7300, 8300], V: v => -1400 + 760 * v, h: .37, flip: false, shared: [-40, 1700, 2740, 640], view: [-190, -1760, 8640, 4500] };
const TALL = { U: [1155, 1560, 2240, 2440, 3120, 3520, 4160], V: v => -70 + 560 * v, h: .445, flip: true, shared: [-320, 4330, 3300, 440], view: [-370, -420, 3400, 5240] };
const UNIT_K = .24;                                   // zoomed out further than this, units are blocks

// a map of one plot, without the refinery round it
const alone = D => ({ ...WIDE, shared: [0, 0, 0, 0], view: D.plot });

// a centre line with rounded bends
class Route {
  constructor(pts, r) {
    const P = this.P = [pts[0]]; this.raw = pts;
    for (let i = 1; i < pts.length - 1; i++) {
      const [a, b, c] = [pts[i - 1], pts[i], pts[i + 1]], l1 = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, l2 = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1, q = Math.min(r, l1 / 2, l2 / 2);
      const s = [b[0] + (a[0] - b[0]) / l1 * q, b[1] + (a[1] - b[1]) / l1 * q], e = [b[0] + (c[0] - b[0]) / l2 * q, b[1] + (c[1] - b[1]) / l2 * q];
      for (let j = 0; j <= 5; j++) { const t = j / 5, u = 1 - t; P.push([u * u * s[0] + 2 * u * t * b[0] + t * t * e[0], u * u * s[1] + 2 * u * t * b[1] + t * t * e[1]]); }
    }
    P.push(pts[pts.length - 1]); this.S = [0]; for (let i = 1; i < P.length; i++) this.S.push(this.S[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    this.L = this.S[this.S.length - 1]; this.path = new Path2D(); P.forEach((p, i) => this.path[i ? 'lineTo' : 'moveTo'](p[0], p[1])); this.hide = [];
    const X = P.map(p => p[0]), Y = P.map(p => p[1]); this.bb = [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)];
  }
  at(s) { const { P, S } = this; let i = 1; while (i < S.length - 1 && S[i] < s) i++; const d = S[i] - S[i - 1] || 1, f = (s - S[i - 1]) / d; return [mix(P[i - 1][0], P[i][0], f), mix(P[i - 1][1], P[i][1], f), (P[i][0] - P[i - 1][0]) / d, (P[i][1] - P[i - 1][1]) / d]; }
  near(x, y) { let best = [1e9, 0]; for (let i = 1; i < this.P.length; i++) { const [a, b] = [this.P[i - 1], this.P[i]], dx = b[0] - a[0], dy = b[1] - a[1], q = dx * dx + dy * dy, t = q ? lim(((x - a[0]) * dx + (y - a[1]) * dy) / q, 0, 1) : 0, d = Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy); if (d < best[0]) best = [d, this.S[i - 1] + t * Math.sqrt(q)]; } return best; }
}
// arrows vanish where one pipe passes under another, and under a valve
function bridges(lines, valves) {
  lines.forEach((a, i) => { for (const b of lines.slice(i + 1)) for (let m = 1; m < a.r.raw.length; m++) for (let n = 1; n < b.r.raw.length; n++) {
    const [p, q] = [a.r.raw[m - 1], a.r.raw[m]], [u, v] = [b.r.raw[n - 1], b.r.raw[n]], ha = p[1] === q[1], hb = u[1] === v[1]; if (ha === hb) continue;
    const [h1, h2, w1, w2] = ha ? [p, q, u, v] : [u, v, p, q], X = w1[0], Y = h1[1], bw = (l, k, h) => k > Math.min(l, h) + 1 && k < Math.max(l, h) - 1;
    if (bw(h1[0], X, h2[0]) && bw(w1[1], Y, w2[1])) a.r.hide.push([a.r.near(X, Y)[1], b.w / 2 + 11]);
  } });
  for (const v of valves) for (const l of lines) { const [d, s] = l.r.near(...v.at); if (d < 3) { l.r.hide.push([s, 24]); (l.valves ??= []).push(v.tag); } }
}

export function createMap(eye, D, el, on = {}) {
  const cv = el.canvas, X = cv.getContext('2d'), still = document.createElement('canvas'), Z = still.getContext('2d');
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), FAR = D.solo ? 0 : UNIT_K;
  const rd = t => typeof t === 'number' ? t : t ? eye.read(t) : null, sum = f => typeof f === 'string' ? eye.read(f) : Array.isArray(f) ? f.reduce((s, t) => s + eye.read(t), 0) : Object.entries(f).reduce((s, [t, x]) => s + x * eye.read(t), 0);
  const items = D.items.map(i => ({ ...i })), lines = D.lines.map(l => ({ ...l, r: new Route(l.pts, 20) })), blocks = D.blocks.map(b => ({ ...b })), streams = D.streams.map(s => ({ ...s, w: 66 }));
  const valves = items.filter(i => i.kind === 'valve'), kit = items.filter(i => i.kind !== 'valve'), byTag = {}; for (const o of [...items, ...lines, ...blocks, ...streams, D.unit, D.shared].filter(Boolean)) byTag[o.tag] = o;
  bridges(lines, valves); for (const l of [...lines, ...streams]) l.ref = Math.max(sum(l.flow), /FI-145/.test(l.flow) ? 150 : 2);
  let W = 1, H = 1, dpr = 1, k = .5, cx = 1330, cy = 490, A = D.solo ? alone(D) : WIDE, dirty = true, moved = true, sel = null, stop = null, trace = null, clock = 0, run = 1, fly = null, key = '', hatch = null, moving = 0;

  // ---------- live values, read a few times a second ----------
  function look() {
    let q = ''; for (const l of [...lines, ...streams]) { const f = sum(l.flow); l.f = f / l.ref; l.on = l.f > .004; l.t = l.on && l.T !== undefined ? rd(l.T) : null; q += l.on ? Math.round((l.t ?? -99) / 1.5) + ',' : '-'; }
    for (const i of items) {
      if (i.T !== undefined && !(i.kind === 'tank' && i.t !== undefined)) i.t = rd(i.T);   // the engine has no tank temperatures, so a tank keeps its normal colour
       if (i.level) i.lv = lim(eye.read(i.level) / 100, 0, 1); if (i.cold) i.c = i.cold.map(rd); if (i.hot) i.h = i.hot.map(rd); if (i.Ts) i.ts = i.Ts.map(([a, t]) => [a, rd(t)]);
      if (i.flow) i.f = eye.read(i.flow); if (i.fuel) i.f = eye.read(i.fuel) * (i.gain ?? .2); if (i.kind === 'pump') i.on = eye.read(i.tag + '.RUN') > 0; if (i.run) i.on = eye.read(i.run) > 0; if (i.fan) i.on = eye.read(i.fan) > 0; else if (i.kind === 'aircooler') i.on = true;
      if (i.open) i.up = eye.read(i.open) > 0; if (i.kind === 'valve') { i.auto = eye.read(i.tag + '.MODE') > 0; i.pos = eye.read(i.tag + '.POS') / 100; }
      q += [i.t, ...(i.c || []), ...(i.h || []), ...(i.ts || []).map(z => z[1])].map(v => v === undefined || v === null ? '' : Math.round(v / 1.5)).join() + (i.lv === undefined ? '' : Math.round(i.lv * 150)) + (i.on ?? '') + (i.up ?? '') + (i.auto ?? '') + (i.pos === undefined ? '' : Math.round(i.pos * 12)) + ';';
    }
    if (q !== key) { key = q; dirty = true; }
  }

  // ---------- drawing tools, all in map units ----------
  let c = Z, lw = 2.2, fine = true;
  const P = f => { const p = new Path2D(); f(p); return p; }, rr = (x, y, w, h, r) => P(p => p.roundRect(x, y, w, h, r));
  const box = (x, y, w, h, r, fill, line = lw) => { const p = rr(x, y, w, h, r); c.fillStyle = fill; c.fill(p); if (line) { c.strokeStyle = INK; c.lineWidth = line; c.stroke(p); } };
  const grad = (x0, y0, x1, y1, st) => { const g = c.createLinearGradient(x0, y0, x1, y1); st.forEach(([a, q]) => g.addColorStop(lim(a, 0, 1), q)); return g; };
  const metal = () => { if (!fine) return CUT; if (!hatch) { const t = document.createElement('canvas'); t.width = t.height = 40; const q = t.getContext('2d'); q.fillStyle = CUT; q.fillRect(0, 0, 40, 40); q.strokeStyle = CUT2; q.lineWidth = 7; for (const d of [-40, 0, 40]) { q.beginPath(); q.moveTo(d - 5, 45); q.lineTo(d + 45, -5); q.stroke(); } hatch = c.createPattern(t, 'repeat'); hatch.setTransform(new DOMMatrix().scale(.25)); } return hatch; };
  // a vessel cut open: ink, yellow cut metal, then what is inside
  const cut = (p, wall, fill) => { c.lineJoin = 'round'; c.strokeStyle = INK; c.lineWidth = 2 * (wall + lw * .8); c.stroke(p); c.strokeStyle = metal(); c.lineWidth = 2 * wall; c.stroke(p); if (fill) { c.fillStyle = fill; c.fill(p); } };
  const rim = p => { c.strokeStyle = INK; c.lineWidth = lw * .8; c.stroke(p); };
  const round = (p, b, flat) => { if (!fine) return; const [x, y, w, h] = b, s = [[0, 'rgba(5,20,32,.24)'], [.16, 'rgba(5,20,32,.03)'], [.24, 'rgba(255,255,255,.22)'], [.38, 'rgba(255,255,255,0)'], [.68, 'rgba(5,20,32,0)'], [1, 'rgba(5,20,32,.26)']]; c.fillStyle = flat ? grad(0, y, 0, y + h, s) : grad(x, 0, x + w, 0, s); c.fill(p); };
  const inside = (p, f) => { c.save(); c.clip(p); f(); c.restore(); };
  const bar = (pts, w, col) => { c.beginPath(); pts.forEach((q, i) => c[i ? 'lineTo' : 'moveTo'](q[0], q[1])); c.lineWidth = w; c.strokeStyle = col; c.stroke(); };
  const leg = (x, y0, y1, w) => { if (y1 > y0) { box(x - w / 2, y0, w, y1 - y0, 0, PAINT2, lw * .8); box(x - w, y1 - 6, 2 * w, 6, 0, PAINT2, lw * .8); } };

  function pipe(l, mark) {
    const p = l.r.path, w = l.w; c.lineJoin = 'round'; c.lineCap = 'butt';
    if (mark) { c.strokeStyle = INK; c.lineWidth = w + 16 + lw; c.stroke(p); c.strokeStyle = CUT; c.lineWidth = w + 16 - lw; c.stroke(p); }
    c.strokeStyle = INK; c.lineWidth = w + lw * 1.7; c.stroke(p); c.strokeStyle = l.on ? heat(l.t) : '#f3f7f9'; c.lineWidth = w; c.stroke(p);
    if (k * w > 3.5) { c.save(); c.translate(-w * .2, -w * .2); c.strokeStyle = 'rgba(255,255,255,.34)'; c.lineWidth = w * .24; c.stroke(p); c.restore(); }
    if (fine && l.pts) for (const [a, b, there] of [[l.pts[0], l.pts[1], l.from], [l.pts.at(-1), l.pts.at(-2), l.to]]) { const d = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / d, uy = (b[1] - a[1]) / d, o = there ? 9 : 2, X = a[0] + ux * o, Y = a[1] + uy * o; if (d > 24 && !/^S-/.test(there || '')) box(ux ? X - 3 : X - w / 2 - 5, uy ? Y - 3 : Y - w / 2 - 5, ux ? 6 : w + 10, uy ? 6 : w + 10, 1, PAINT, lw * .75); }
  }
  // a map of one plot: each group of units on its own slab, with plain posts under whatever stands off the floor
  function slabs() {
    const col = el.sky(); for (const { box: [x, y, w, h], floor: F, title } of D.zones) {
      box(x, y, w, h, 26, col.floor, lw); c.save(); c.clip(rr(x, y, w, h, 26)); c.fillStyle = 'rgba(11,36,52,.13)'; c.fillRect(x, F, w, h); c.restore();
      c.fillStyle = el.ink(); c.font = `700 ${Math.max(30, Math.min(64, 15 / k))}px "Barlow Semi Condensed",Barlow,Arial,sans-serif`; c.textBaseline = 'alphabetic'; c.fillText(title, x + 26, y + h - 16);
      if (fine) { c.lineCap = 'butt'; c.globalAlpha = .4; for (const i of kit) { const [a, b, e, f] = i.box, q = b + f; if (a < x || a > x + w || b < y || b > y + h || q > F - 12 || i.kind === 'psv') continue; for (const s of e > 90 ? [.2, .8] : [.5]) bar([[a + e * s, q], [a + e * s, F]], 7, PAINT2); } c.globalAlpha = 1; }
    }
  }
  // supports and frames sit behind everything
  function ground() {
    if (D.solo) return slabs();
    const [x, y, w, h] = D.plot, F = 960; box(x, y, w, h, 26, el.sky().floor, lw); c.save(); c.clip(rr(x, y, w, h, 26)); c.fillStyle = 'rgba(11,36,52,.13)'; c.fillRect(x, F, w, h); c.restore();
    if (k < .1) return; c.fillStyle = 'rgba(11,36,52,.16)'; for (const i of kit) if (i.box[1] + i.box[3] > 850 && i.box[1] < 950) { c.beginPath(); c.ellipse(i.box[0] + i.box[2] / 2, F + 2, i.box[2] * .62, 7, 0, 0, TAU); c.fill(); }
    c.lineCap = 'butt'; const post = (px, a) => bar([[px, a], [px, F]], 8, PAINT2), beam = (a, b, q) => bar([[a, q], [b, q]], 9, PAINT2);
    c.globalAlpha = .5; for (const q of [430, 716, 1072, 1350]) post(q, 270); beam(416, 1364, 340); beam(1072, 1364, 474); beam(416, 716, 690); beam(1072, 1350, 690);
    for (const q of [2018, 2336]) post(q, 24); beam(2018, 2336, 24); beam(2018, 2470, 312); beam(2018, 2470, 212); beam(2018, 2470, 410); post(2470, 118); beam(2336, 2470, 120); beam(1620, 1740, 354); beam(1620, 1740, 489); post(1626, 350); c.globalAlpha = 1;
    leg(1768, 878, F, 16); leg(1852, 878, F, 16); for (const q of [1442, 1588]) leg(q, 852, F, 14); for (const q of [785, 865]) leg(q, 655, F, 14); box(1914, 640, 82, 8, 1, PAINT2, lw * .8);
  }

  const draw = {
    tank(i) { const [x, y, w, h] = i.box, p = P(q => { q.moveTo(x, y + 22); q.lineTo(x + w / 2, y); q.lineTo(x + w, y + 22); q.lineTo(x + w, y + h); q.lineTo(x, y + h); q.closePath(); }), top = y + 24, s = mix(y + h, top + 6, i.lv); cut(p, 5, STEEL); inside(p, () => { c.fillStyle = heat(i.t); c.fillRect(x, s, w, h); bar([[x, s], [x + w, s]], lw, INK); }); round(p, i.box); rim(p); },
    pump(i) { const [x, y, w] = i.box, X = x + w / 2, Y = y + 27, r = 20; box(x + 2, y + 50, w - 4, 11, 1, PAINT2, lw * .8); box(X - 9, Y + r - 2, 18, 9, 0, PAINT2, lw * .8); const p = P(q => q.arc(X, Y, r - 3, 0, TAU)), n = i.disch === 't' ? [X + 3, y, 16, 20] : i.disch === 'r' ? [x + w - 16, Y - 8, 16, 16] : [x, Y - 8, 16, 16]; cut(rr(...n, 0), 3, heat(i.t)); cut(p, 5, heat(i.t)); rim(p); },
    hx(i) {
      const [x, y, w, h] = i.box, p = rr(x, y, w, h, 13), hd = 16, a = x + hd, b = x + w - hd, [c0, c1] = i.c, [h0, h1] = i.h; for (const n of [a + 6, b - 6]) if (y > 500 && fine) { /* saddles */ box(n - 9, y + h + 2, 18, 8, 0, PAINT2, lw * .8); }
      cut(p, 5, grad(a, 0, b, 0, [[0, heat(h1)], [.5, heat((h0 + h1) / 2)], [1, heat(h0)]])); inside(p, () => { c.fillStyle = heat(c0); c.fillRect(x, y, hd, h); c.fillStyle = heat(c1); c.fillRect(b, y, hd, h);
        if (fine) for (let j = 1; j < 5; j++) { const q = mix(a, b, j / 5); box(q - 2, j % 2 ? y - 2 : y + h * .3, 4, h * .72, 0, CUT, lw * .5); }
        const g = grad(a, 0, b, 0, [[0, heat(c0)], [1, heat(c1)]]); for (const f of fine ? [.2, .4, .6, .8] : [.3, .7]) { const q = y + h * f; bar([[a, q], [b, q]], 9 + lw, INK); bar([[a, q], [b, q]], 9, STEEL); bar([[a, q], [b, q]], 6, g); } });
      round(p, i.box, true); for (const q of [a, b]) { box(q - 2.5, y - 1, 5, h + 2, 0, CUT, lw * .7); for (const s of [y - 11, y + h + 5]) box(q - 4, s, 8, 6, 1, PAINT, lw * .7); } rim(p);
    },
    desalter(i) { const [x, y, w, h] = i.box, p = rr(x, y, w, h, 46), s = mix(y + h, y, .12 + .5 * i.lv); cut(p, 6, heat(i.t)); inside(p, () => { c.fillStyle = 'rgba(11,36,52,.26)'; c.fillRect(x, s, w, h); bar([[x, s], [x + w, s]], lw, INK); if (fine) for (const q of [y + 22, y + 36]) { bar([[x + 24, q], [x + w - 24, q]], 5, INK); c.setLineDash([7, 5]); bar([[x + 25, q], [x + w - 25, q]], 2.6, '#fff'); c.setLineDash([]); } }); round(p, i.box, true); rim(p); },
    furnace(i) {
      const [x, y, w] = i.box, [a, b] = i.c, bx = [x, 600, w, 250], st = rr(x + 72, 130, 28, 380, 0); cut(st, 4, '#8b99a3'); round(st, [x + 72, 130, 28, 380]); rim(st); const con = rr(x + 35, y, 100, 104, 0), rad = rr(...bx, 0); cut(con, 7, '#4b5a65'); cut(rad, 9, '#33424d'); c.fillStyle = '#4b5a65'; c.fillRect(x + 36, 590, 98, 14);
      const T = f => heat(mix(a, b, f)), coil = (pts, f0, f1) => { const g = grad(0, pts[0][1], 0, pts.at(-1)[1], [[0, T(f0)], [1, T(f1)]]); c.lineJoin = 'round'; bar(pts, 11 + lw, INK); bar(pts, 11, g); };
      coil([[x + 30, 535], [x + 120, 535], [x + 120, 558], [x + 50, 558], [x + 50, 582], [x + 22, 612]], 0, .25); const z = [[x + 22, 612]]; for (let j = 0; j < 6; j++) z.push([x + (j % 2 ? 22 : 40), 628 + j * 36], [x + (j % 2 ? 40 : 22), 628 + j * 36]); z.push([x + 22, 838]);
      coil(z, .25, .6); const e = [[x + w - 22, 838]]; for (let j = 5; j >= 0; j--) e.push([x + w - (j % 2 ? 40 : 22), 628 + j * 36], [x + w - (j % 2 ? 22 : 40), 628 + j * 36]); e.push([x + w - 22, 618]); coil([[x + 22, 838], [x + 22, 843], [x + w - 22, 843], [x + w - 22, 838]], .6, .62); coil(e, .62, .95); bar([[x + w - 22, 730], [x + w + 4, 730]], 11 + lw, INK); bar([[x + w - 26, 730], [x + w + 4, 730]], 11, T(1));
      rim(con); rim(rad); for (const q of [.32, .5, .68]) box(x + w * q - 8, 846, 16, 12, 1, PAINT, lw * .8);
    },
    column(i) {
      const [x, y, w, h] = i.box, p = rr(x, y, w, h, 54), g = grad(0, y, 0, y + h, i.ts.map(([a, t]) => [a, heat(t)])); cut(p, 7, g); inside(p, () => {
        if (fine) { const tray = (q, n) => { const L = n % 2; bar([[L ? x : x + 26, q], [L ? x + w - 26 : x + w, q]], 6, INK); bar([[L ? x : x + 26, q], [L ? x + w - 26 : x + w, q]], 3, CUT); const d = L ? x + w - 26 : x + 26; bar([[d, q - 7], [d, q + 20]], 4, INK); }; let n = 0; for (let q = y + 62; q < y + h * .77; q += 36) tray(q, n++); }
        const s = mix(y + h, y + h * .84, i.lv); c.fillStyle = heat(i.ts.at(-1)[1]); c.fillRect(x, s, w, h); c.fillStyle = 'rgba(11,36,52,.2)'; c.fillRect(x, s, w, h); bar([[x, s], [x + w, s]], lw, '#fff'); }); round(p, i.box); rim(p);
    },
    stripper(i) { const [x, y, w, h] = i.box, p = rr(x, y, w, h, 23); cut(p, 5, heat(i.t)); if (fine) inside(p, () => { for (let j = 0; j < 5; j++) { const q = y + 34 + j * 26, L = j % 2; bar([[L ? x : x + 14, q], [L ? x + w - 14 : x + w, q]], 5, INK); bar([[L ? x : x + 14, q], [L ? x + w - 14 : x + w, q]], 2.4, CUT); } }); round(p, i.box); rim(p); },
    aircooler(i) { const [x, y, w, h] = i.box, b = h * .58, p = rr(x, y, w, b, 3), [t0, t1] = i.c; cut(p, 4, grad(x, 0, x + w, 0, [[0, heat(t0)], [1, heat(t1)]])); if (fine) inside(p, () => { for (let q = x + 14; q < x + w - 10; q += 7) bar([[q, y], [q, y + b]], 1.6, 'rgba(11,36,52,.5)'); }); round(p, [x, y, w, b], true); rim(p); const n = w > 130 ? 2 : 1, s = w * (n > 1 ? .8 : 1) / n; for (let j = 0; j < n; j++) { const q = x + s * (j + .5); box(q - s * .42, y + b + 7, s * .84, 9, 1, PAINT, lw * .8); box(q - 5, y + b + 16, 10, h - b - 14, 0, PAINT2, lw * .8); } },
    drum(i) { const [x, y, w, h] = i.box, boot = rr(x + 76, y + h - 4, 28, 28, [0, 0, 10, 10]), p = rr(x, y, w, h, 32), s = mix(y + h, y, i.lv); cut(boot, 4); cut(p, 6, STEEL); c.fillStyle = heat(i.t); c.fill(boot); c.fillStyle = 'rgba(11,36,52,.34)'; c.fill(boot); inside(p, () => { c.fillStyle = heat(i.t); c.fillRect(x, s, w, h); bar([[x, s], [x + w, s]], lw, INK); if (fine) { bar([[x + 118, y + h * .42], [x + 118, y + h]], 6, INK); bar([[x + 118, y + h * .42], [x + 118, y + h]], 3, CUT); } }); round(p, i.box, true); rim(p); },
    // the treating units: reactors, plain heaters, plain drums and the sulphur furnace
    reactor(i) { const [x, y, w, h] = i.box, p = rr(x, y, w, h, w * .46), T = i.ts || [[0, i.t], [1, i.t]], n = i.ts ? 3 : 1; cut(p, 5, grad(0, y, 0, y + h, T.map(([a, t]) => [a, heat(t)]))); if (fine) inside(p, () => { for (let j = 0; j < n; j++) { const a = y + w * .5 + (h - w) * (j + .08) / n, b = (h - w) * .84 / n; c.fillStyle = 'rgba(11,36,52,.42)'; c.fillRect(x, a, w, b); c.fillStyle = 'rgba(255,255,255,.55)'; for (let r = 0; r < b / 9 - 1; r++) for (let q = 0; q < w / 9; q++) c.fillRect(x + 3 + q * 9 + (r % 2) * 4, a + 5 + r * 9, 3, 3); bar([[x, a + b], [x + w, a + b]], 5, INK); bar([[x, a + b], [x + w, a + b]], 2.4, CUT); } }); round(p, i.box); rim(p); },
    heater(i) { const [x, y, w, h] = i.box, s = rr(x + w * .4, y - 62, w * .2, 70, 0), p = rr(x, y, w, h, 0), [a, b] = i.c; cut(s, 3, '#8b99a3'); rim(s); cut(p, 7, '#33424d'); const g = grad(0, y, 0, y + h, [[0, heat(a)], [1, heat(b)]]), z = [[x, y + 40]], n = Math.floor((h - 100) / 24); for (let j = 0; j <= n; j++) z.push([j % 2 ? x + w - 24 : x + 20, y + 40 + j * 24], [j % 2 ? x + w - 24 : x + 20, y + 40 + (j + (j < n ? 1 : 0)) * 24]); c.lineJoin = 'round'; bar(z, 11 + lw, INK); bar(z, 11, g); rim(p); for (const q of [.3, .7]) box(x + w * q - 8, y + h - 5, 16, 11, 1, PAINT, lw * .8); },
    vessel(i) { const [x, y, w, h] = i.box, p = rr(x, y, w, h, h * .46), s = mix(y + h, y, i.lv); cut(p, 6, STEEL); inside(p, () => { if (i.lv > 0) { c.fillStyle = heat(i.t); c.fillRect(x, s, w, h); bar([[x, s], [x + w, s]], lw, INK); } }); round(p, i.box, true); rim(p); },
    burner(i) { const [x, y, w, h] = i.box, p = rr(x, y, w, h, h * .4); cut(p, 9, i.t > 700 ? '#7a1c10' : '#33424d'); round(p, i.box, true); rim(p); },
    comp(i) { const [x, y, w, h] = i.box, F = i.flip; if (F) { c.save(); c.translate(2 * x + w, 0); c.scale(-1, 1); } const p = P(q => { q.moveTo(x, y + 2); q.lineTo(x + w, y + h * .24); q.lineTo(x + w, y + h * .76); q.lineTo(x, y + h - 2); q.closePath(); }); box(x + 4, y + h - 6, w - 8, 9, 1, PAINT2, lw * .8); cut(p, 5, '#c9d5dc'); round(p, i.box, true); rim(p); if (F) c.restore(); },
    breather(i) { const [x, y, w, h] = i.box, X = x + w / 2; cut(rr(X - 6, y + 18, 12, h - 16, 0), 3, STEEL); box(x, y + 10, w, 14, 3, PAINT); box(x - 3, y + 3, 14, 7, 2, STEEL); box(x + w - 11, y + 24, 14, 7, 2, STEEL); },
    psv(i) { const [x, y, w, h] = i.box, X = x + 16; cut(rr(X - 9, y + 26, 18, 26, 0), 3, STEEL); cut(rr(X, y + 7, 20, 16, 0), 3, STEEL); box(X - 10, y - 30, 20, 58, 3, i.up ? '#ff5a3c' : PAINT); c.beginPath(); for (let j = 0; j <= 7; j++) c[j ? 'lineTo' : 'moveTo'](X + (j % 2 ? 6 : -6), mix(y - 25, i.up ? y + 4 : y + 12, j / 7)); c.strokeStyle = '#fff'; c.lineWidth = 2.6; c.stroke(); bar([[X - 9, i.up ? y + 10 : y + 20], [X + 9, i.up ? y + 10 : y + 20]], 5, INK); },
    flare(i) { const [x, y, w, h] = i.box, p = P(q => { q.moveTo(x + 11, y); q.lineTo(x + w - 11, y); q.lineTo(x + w - 5, y + h); q.lineTo(x + 5, y + h); q.closePath(); }); for (const s of [-1, 1]) bar([[x + w / 2, y + 170], [x + w / 2 + s * 52, y + h]], 2.5, INK); cut(p, 4, '#c9d5dc'); round(p, i.box); rim(p); box(x + 5, y - 9, w - 10, 12, 1, PAINT, lw * .8); },
    valve(i) {
      const [a, b] = i.at, s = 13; c.save(); c.translate(a, b); if (i.up === 2) c.rotate(Math.PI / 2); box(-2.5, -24, 5, 24, 0, STEEL, lw * .7); const d = P(q => { q.moveTo(-13, -21); q.bezierCurveTo(-13, -38, 13, -38, 13, -21); q.closePath(); }); c.fillStyle = i.auto ? CUT : PAINT; c.fill(d); rim(d);
      const v = P(q => { q.moveTo(-s, -s); q.lineTo(0, 0); q.lineTo(-s, s); q.closePath(); q.moveTo(s, -s); q.lineTo(0, 0); q.lineTo(s, s); q.closePath(); }); c.fillStyle = STEEL; c.fill(v); c.save(); c.clip(v); c.fillStyle = PAINT; const f = s * 2 * i.pos; c.fillRect(-s, s - f, 2 * s, f); c.restore(); c.lineJoin = 'round'; rim(v); c.restore();
    },
  };
  // ---------- blocks ----------
  const rect = b => { const [u, v] = b.at, a = A.U[u], e = A.U[u + 1], q = A.V(v - A.h), s = A.V(v + A.h) - q; return A.flip ? [q, a, s, e - a] : [a, q, e - a, s]; };
  const uv = ([u, v]) => { const i = lim(Math.floor(u), 0, 5), p = mix(A.U[i], A.U[i + 1], u - i), q = A.V(v); return A.flip ? [q, p] : [p, q]; };
  function arrange() { for (const b of blocks) b.box = rect(b); if (!D.solo) { D.unit.box = byTag['U-100'].box = D.plot; D.shared.box = A.shared; } for (const s of streams) s.r = new Route(s.uv.map(uv), 90); for (const s of streams) s.r.hide = []; bridges(streams, []); }
  function icon(b) {
    const [x, y, w, h] = b.box, z = A.flip ? Math.min(w * .7, h * .37) : h * .72, X = A.flip ? x + w / 2 - z / 2 : x + 60, Y = A.flip ? y + 34 : y + (h - z) / 2; c.save(); c.translate(X, Y); c.scale(z / 100, z / 100); const keep = lw; lw = Math.max(2, 1 / (k * z / 100)); const G = '#b9cbd6';
    const v = (a, q, e, f, r = e / 2, fill = G) => { const p = rr(a, q, e, f, r); cut(p, 3.4, fill); round(p, [a, q, e, f], e > f); rim(p); }, beds = (a, q, e, f) => { v(a, q, e, f); for (const t of [.3, .62]) box(a + 1, q + f * t, e - 2, f * .2, 0, PAINT, lw * .6); }, trays = (a, q, e, f) => { v(a, q, e, f); for (let j = 1; j < 6; j++) bar([[a + (j % 2 ? 0 : e * .25), q + f * j / 6], [a + (j % 2 ? e * .75 : e), q + f * j / 6]], 2.4, INK); }, pipeT = (...p) => { bar(p, 7, INK); bar(p, 4, STEEL); };
    ({ gas() { pipeT([20, 14], [20, 6], [50, 6], [50, 22]); pipeT([52, 60], [78, 60]); trays(10, 12, 20, 82); trays(42, 20, 20, 74); v(72, 48, 26, 46, 13); }, treater() { pipeT([28, 90], [28, 97], [64, 97], [64, 70], [74, 70]); beds(12, 6, 32, 84); v(56, 48, 42, 26, 13); box(64, 74, 6, 20, 0, PAINT2); box(84, 74, 6, 20, 0, PAINT2); }, reformer() { pipeT([22, 60], [40, 60]); box(16, 4, 9, 40, 0, G); v(4, 42, 30, 50, 2, '#4b5a65'); beds(42, 10, 15, 82); beds(63, 20, 15, 72); beds(84, 30, 14, 62); }, vacuum() { pipeT([50, 10], [50, 4], [86, 4], [86, 40]); const p = P(q => { q.moveTo(38, 8); q.lineTo(62, 8); q.lineTo(74, 30); q.lineTo(74, 72); q.lineTo(60, 94); q.lineTo(40, 94); q.lineTo(26, 72); q.lineTo(26, 30); q.closePath(); }); cut(p, 3.4, G); round(p, [26, 8, 48, 86]); rim(p); for (const q of [34, 48, 62]) box(28, q, 44, 7, 0, PAINT, lw * .6); }, cracker() { pipeT([24, 90], [24, 97], [66, 97], [66, 86]); pipeT([32, 24], [50, 24], [50, 40], [58, 40]); v(8, 10, 32, 80, 14); v(54, 34, 40, 54, 16); box(10, 60, 28, 28, 10, PAINT, lw * .6); box(56, 64, 36, 22, 10, PAINT, lw * .6); }, sphere() { for (const q of [26, 50, 74]) box(q - 3, 60, 6, 34, 0, PAINT2); const p = P(q => q.arc(50, 46, 36, 0, TAU)); cut(p, 3.4, STEEL); inside(p, () => { c.fillStyle = PAINT; c.fillRect(0, 46, 100, 60); bar([[0, 46], [100, 46]], 2, INK); }); round(p, [14, 10, 72, 72]); rim(p); }, tank() { const p = P(q => { q.moveTo(8, 26); q.lineTo(50, 12); q.lineTo(92, 26); q.lineTo(92, 90); q.lineTo(8, 90); q.closePath(); }); cut(p, 3.4, STEEL); inside(p, () => { c.fillStyle = PAINT; c.fillRect(0, 46, 100, 60); bar([[0, 46], [100, 46]], 2, INK); }); round(p, [8, 12, 84, 78]); rim(p); } })[b.icon](); lw = keep; c.restore();
  }
  const block = (b, mark) => { const [x, y, w, h] = b.box; if (mark) box(x - 30, y - 30, w + 60, h + 60, 50, CUT); else box(x + 14, y + 18, w, h, 34, 'rgba(11,36,52,.2)', 0); box(x, y, w, h, 34, el.sky().block, Math.max(lw, 1.4 / k)); icon(b); };

  // ---------- the picture that only changes when a value or the view does ----------
  const seen = (b, m = 60) => { const w = W / 2 / k + m, h = H / 2 / k + m; return b[0] < cx + w && b[0] + b[2] > cx - w && b[1] < cy + h && b[1] + b[3] > cy - h; }, seenR = r => seen([r.bb[0], r.bb[1], r.bb[2] - r.bb[0], r.bb[3] - r.bb[1]]);
  const world = q => q.setTransform(dpr * k, 0, 0, dpr * k, dpr * (W / 2 - cx * k), dpr * (H / 2 - cy * k));
  function paint() {
    c = Z; lw = Math.min(4.4, Math.max(2, 1 / k)); fine = k > .3; Z.setTransform(1, 0, 0, 1, 0, 0); Z.clearRect(0, 0, still.width, still.height); world(Z); const far = k < FAR, one = sel && byTag[sel], T = trace;
    const all = (F, mk) => {
      const keep = lw; if (k < .9) { lw = Math.max(lw, 1.3 / k); for (const s of streams) if (F(s) && seenR(s.r)) pipe(s, mk || s === one); lw = keep; for (const b of blocks) if (F(b) && seen(b.box)) block(b, b === one); if (D.shared && F(D.shared) && seen(A.shared)) { const [x, y, w, h] = A.shared; if (one === D.shared) box(x - 30, y - 30, w + 60, h + 60, 50, CUT); box(x, y, w, h, 34, el.sky().block, Math.max(lw, 1.4 / k)); } }
      if (!seen(D.plot)) return; if (!mk) { if (one && one === D.unit) { const [x, y, w, h] = D.plot; box(x - 30, y - 30, w + 60, h + 60, 50, CUT); } ground(); } for (const l of lines) if (F(l) && seenR(l.r)) pipe(l, mk || l === one);
      for (const i of kit) if (F(i) && seen(i.box, 460)) draw[i.kind](i); if (k > .16) for (const i of valves) if (F(i) && seen(i.box)) draw.valve(i);
    };
    all(() => true); if (T) { Z.save(); Z.setTransform(1, 0, 0, 1, 0, 0); Z.globalAlpha = .74; Z.fillStyle = el.sky().floor; Z.fillRect(0, 0, still.width, still.height); Z.restore(); all(o => T.has(o.tag), true); }
    dirty = false;
  }

  // ---------- what moves: arrows, wheels, flames, bubbles ----------
  function arrows(l) {
    const r = l.r, w = l.w, gap = Math.max(w * 4.6, 46 / k), n = Math.max(1, Math.round(r.L / gap)), g = r.L / n, z = lim(Math.max(w * .4, 4.2 / k), 0, w * .72), v = 34 / Math.sqrt(k) * Math.sqrt(k > .3 ? 1.6 : 6) * lim(l.f, .12, 2) ** .7; X.beginPath();
    for (let i = 0; i < n; i++) { const s = (((clock * v + i * g) % r.L) + r.L) % r.L; if (s < z || s > r.L - z || r.hide.some(([q, d]) => Math.abs(s - q) < d + z * .6)) continue; const [a, b, p, q] = r.at(s); X.moveTo(a + p * z, b + q * z); X.lineTo(a - p * z * .8 - q * z * .85, b - q * z * .8 + p * z * .85); X.lineTo(a - p * z * .35, b - q * z * .35); X.lineTo(a - p * z * .8 + q * z * .85, b - q * z * .8 - p * z * .85); X.closePath(); }
    X.lineJoin = 'round'; X.strokeStyle = INK; X.lineWidth = Math.max(z * .36, 1.5 / k * .8); X.stroke(); X.fillStyle = '#fff'; X.fill();
  }
  const flame = (x, y, h, w, n) => { if (h < 2) return; for (const [s, q] of [[1, '#ff9d1c'], [.6, '#ffe36b']]) { const j = calm.matches ? 0 : Math.sin(clock * 9 + n * 2) * w * .16, t = h * s * (calm.matches ? 1 : 1 + .1 * Math.sin(clock * 13 + n)); X.beginPath(); X.moveTo(x - w * s / 2, y); X.bezierCurveTo(x - w * s * .8, y - t * .5, x + j - w * .1, y - t * .7, x + j, y - t); X.bezierCurveTo(x + j + w * .1, y - t * .7, x + w * s * .8, y - t * .5, x + w * s / 2, y); X.closePath(); X.fillStyle = q; X.fill(); if (s === 1) { X.strokeStyle = INK; X.lineWidth = 1.6; X.stroke(); } } };
  const live = {
    heater(i) { const [x, y, w, h] = i.box; [.3, .7].forEach((q, n) => flame(x + w * q, y + h - 8, 40 * Math.sqrt(Math.max(0, i.f)), 17, n)); },
    burner(i) { const [x, y, w, h] = i.box; if (i.t > 500) [.28, .5, .72].forEach((q, n) => flame(x + w * q, y + h * .8, h * .5, 20, n)); },
    pump(i) { const [x, y, w] = i.box, q = i.spin = (i.spin || 0) + (i.on ? step * 5 : 0); X.save(); X.translate(x + w / 2, y + 27); X.rotate(q); X.strokeStyle = INK; X.lineWidth = 3; X.beginPath(); for (let j = 0; j < 5; j++) { X.rotate(TAU / 5); X.moveTo(3, 0); X.quadraticCurveTo(9, 1, 13, 7); } X.stroke(); X.beginPath(); X.arc(0, 0, 4.5, 0, TAU); X.fillStyle = i.on ? '#fff' : '#c62d18'; X.fill(); X.lineWidth = 1.6; X.stroke(); X.restore(); },
    comp(i) { const [x, y, w, h] = i.box, n = 4; i.spin = (i.spin || 0) + (i.on ? step * 6 : 0); X.strokeStyle = INK; X.lineWidth = 2.4; for (let j = 0; j < n; j++) { const a = i.flip ? x + w - 11 - j * 12 : x + 11 + j * 12, r = mix(h * .4, h * .22, j / 3); X.beginPath(); X.ellipse(a, y + h / 2, 2 + 2 * Math.abs(Math.cos(i.spin + j)), r, 0, 0, TAU); X.fillStyle = i.on ? '#fff' : '#c62d18'; X.fill(); X.stroke(); } },
    aircooler(i) { const [x, y, w, h] = i.box, b = h * .58, n = w > 130 ? 2 : 1, s = w * (n > 1 ? .8 : 1) / n; i.spin = (i.spin || 0) + (i.on ? step * 7 : 0); for (let j = 0; j < n; j++) { const q = x + s * (j + .5), r = s * .36 * Math.abs(Math.cos(i.spin + j)) + 3; X.beginPath(); X.ellipse(q, y + b + 11.5, r, 3, 0, 0, TAU); X.fillStyle = i.on ? '#fff' : '#c62d18'; X.fill(); X.strokeStyle = INK; X.lineWidth = 1.5; X.stroke(); } },
    furnace(i) { const [x, , w] = i.box; [.32, .5, .68].forEach((q, n) => flame(x + w * q, 846, 105 * Math.sqrt(Math.max(0, i.f)), 24, n)); },
    flare(i) { flame(i.box[0] + i.box[2] / 2, i.box[1] - 8, 20 + 74 * Math.sqrt(lim(i.f / 150, 0, 2)), 16 + 26 * lim(i.f / 150, 0, 1.4), 5); },
    column(i) { const f = lim(byTag['S-11'].f, 0, 2); if (f < .05) return; const [x, y, w, h] = i.box; X.fillStyle = 'rgba(255,255,255,.85)'; X.strokeStyle = INK; X.lineWidth = 1.2; for (let j = 0; j < 26; j++) { const q = (clock * (.05 + .012 * (j % 4)) * (.4 + .6 * f) + j * .381) % 1, r = 2.4 + j % 3; X.beginPath(); X.arc(x + 12 + (j * .618 % 1) * (w - 24), mix(y + h * .8, y + 34, q), r, 0, TAU); X.fill(); X.stroke(); } },
  };
  // on a slow device, a moving view slides the last picture along and redraws it a few times a second
  let step = 0, drag = 0, since = 0, shot = [0, 0, 1];
  function frame(dt) {
    step = calm.matches ? 0 : dt * run; clock += step; if (fly) { fly.t = Math.min(1, fly.t + dt / fly.d); const e = fly.t < .5 ? 2 * fly.t ** 2 : 1 - 2 * (1 - fly.t) ** 2, a = fly.a, b = fly.b; k = a[2] * (b[2] / a[2]) ** e; const g = Math.abs(b[2] / a[2] - 1) < .01 ? e : (1 / a[2] - 1 / k) / (1 / a[2] - 1 / b[2]); cx = mix(a[0], b[0], g); cy = mix(a[1], b[1], g); moved = true; if (fly.t >= 1) fly = null; }
    since += dt; if (moved) { dirty = true; drag += (dt - drag) * .2; tags(); on.view?.(k < FAR, k); } if (dirty && !(moved && drag > .026 && since < .15)) { paint(); since = 0; shot = [cx, cy, k]; } moved = false;
    const z = k / shot[2], sx = dpr * (W / 2 * (1 - z) + (shot[0] - cx) * k), sy = dpr * (H / 2 * (1 - z) + (shot[1] - cy) * k); X.setTransform(1, 0, 0, 1, 0, 0); X.clearRect(0, 0, cv.width, cv.height); X.setTransform(z, 0, 0, z, sx, sy); X.drawImage(still, 0, 0); world(X);
    const T = trace, ok = o => !T || T.has(o.tag); if (k < .9) for (const s of streams) if (s.on && ok(s) && seenR(s.r)) arrows(s);
    if (seen(D.plot)) { if (k > .2) for (const l of lines) if (l.on && ok(l) && seenR(l.r)) arrows(l); if (k > .2) for (const i of kit) if (live[i.kind] && ok(i) && seen(i.box, 90)) live[i.kind](i); }
    const o = byTag[stop || sel]; if (o?.box && !blocks.includes(o) && o !== D.unit && o !== D.shared) { const [x, y, w, h] = o.box, m = 13; for (const [q, z] of [[INK, 7], [CUT, 3.6]]) { X.strokeStyle = q; X.lineWidth = Math.max(z, z * .55 / k); X.beginPath(); X.roundRect(x - m, y - m, w + 2 * m, h + 2 * m, 12); X.stroke(); } }
  }

  // ---------- labels: real buttons, so they work with a keyboard and a screen reader ----------
  let roomy = null; const LV = [.24, .24, .24, .36, .62, .84], tagsOf = [];
  const label = (o, pts, pr, name, val, cls) => { const e = document.createElement('button'), b = document.createElement('span'), v = document.createElement('b'); e.className = 'tag ' + (cls || ''); e.dataset.tag = o.tag; if (o.kind === 'hx' || o.kind === 'tank' && o.tag !== 'TK-001') e.classList.add('brief'); b.textContent = name; e.append(b); if (val) e.append(' ', v); e.onclick = () => { if (!moving) pick(o.tag, true); }; el.tags.append(e); tagsOf.push({ o, pts, pr, e, v, val, w: 0, h: 0, txt: '', cls }); };
  const deg = t => () => Math.round(eye.read(t)) + ' °C';
  for (const i of items) label(i, [i.lab], i.pr, i.short || i.name, i.val ? (/^[LQ]/.test(i.val) ? () => Math.round(eye.read(i.val)) + '%' : deg(i.val)) : i.kind === 'tank' && i.level ? () => Math.round(eye.read(i.level)) + '%' : null);
  for (const l of lines) if (l.lab) label(l, l.lab, 3.5, l.short, null, 'ln');
  const ton = o => { const s = streams.filter(q => (o.tag.startsWith('PR') ? q.to : q.to) === o.tag); return () => Math.round(s.reduce((a, q) => a + sum(q.flow), 0)) + ' t/h'; };
  for (const b of blocks) label(b, null, -1, b.name, ton(b), 'blk'); if (!D.solo) { label(D.unit, null, -1, D.unit.name, () => Math.round(eye.read('FI-101')) + ' t/h', 'blk run'); label(D.shared, null, -1, D.shared.name, () => 'flare, fuel gas, steam, cooling water, instrument air, hydrogen, sulphur recovery', 'blk all'); }
  function words() { let ch = false; for (const t of tagsOf) if (t.val) { const s = t.val(); if (s !== t.txt) { t.txt = s; t.v.textContent = s; ch = true; } } for (const t of tagsOf) if (!t.w || ch) { t.w = t.e.offsetWidth || t.w; t.h = t.e.offsetHeight || t.h; } if (ch) tags(); }
  const scr = (x, y) => [(x - cx) * k + W / 2, (y - cy) * k + H / 2];
  function tags() {
    const used = [], far = k < FAR && !spot, room = k > .72; if (room !== roomy) { roomy = room; el.tags.classList.toggle('roomy', room); for (const t of tagsOf) if (t.e.classList.contains('brief')) t.w = t.e.offsetWidth; } for (const [x, y, w, h] of el.keep?.() || []) used.push([x, y, x + w, y + h]);
    for (const t of tagsOf.slice().sort((a, b) => ((b.o.tag === (stop || sel)) - (a.o.tag === (stop || sel))) || a.pr - b.pr)) {
      let show = false, s = t.e.style; const me = t.o.tag === (stop || sel);
      if (t.pr < 0) { // block names, centred in their block
        const [x, y, w, h] = t.o.box, [a, b] = scr(x, y), pw = w * k, ph = h * k; show = k < (t.o === D.unit ? UNIT_K : .9) && a < W && b < H && a + pw > 0 && b + ph > 0 ; if (show) { t.e.style.opacity = !trace || trace.has(t.o.tag) ? '' : .5; const u = t.o === D.unit, sh = t.o === D.shared, fl = A.flip && !u && !sh, L = u || sh || fl ? a : a + ph * .72 + 70 * k; s.width = Math.max(40, a + pw - L - 2) + 'px'; s.height = (fl ? ph * .57 : u ? 26 : ph) + 'px'; s.transform = `translate(${L}px,${u ? b - 30 : fl ? b + ph * .425 : b}px)`; }
      } else if (!far && (k >= (LV[Math.ceil(t.pr)] ?? .36) || t.pr === 3.5 && k > .4 || me || trace?.has(t.o.tag) && t.pr < 4) && (!trace || trace.has(t.o.tag)))
        for (const [x, y, side] of t.pts) { const [a, b] = scr(x, y), X = side === 'l' ? a - t.w : side === 'r' ? a : a - t.w / 2, Y = side === 't' ? b - t.h : side === 'b' ? b : b - t.h / 2, q = [X - 2, Y - 2, X + t.w + 2, Y + t.h + 2]; if (q[0] < 0 || q[1] < 0 || q[2] > W || q[3] > H) continue; if (used.some(u => q[0] < u[2] && q[2] > u[0] && q[1] < u[3] && q[3] > u[1])) continue; used.push(q); s.transform = `translate(${Math.round(X)}px,${Math.round(Y)}px)`; show = true; break; }
      if (t.show !== show) { t.show = show; s.visibility = show ? 'visible' : 'hidden'; } const ex = String(me); if (t.ex !== ex) { t.ex = ex; t.e.setAttribute('aria-expanded', ex); }
    }
  }

  // ---------- moving about ----------
  const free = () => { const [t, r, b, l] = el.pad?.() || [0, 0, 0, 0]; return [l, t, W - l - r, H - t - b]; };
  const fitK = b => { const f = free(); return Math.min(f[2] / b[2], f[3] / b[3]); };
  const kLo = () => Math.min(W / A.view[2], H / A.view[3]) * .6, hold = () => { k = lim(k, kLo(), 3); const v = A.view; cx = lim(cx, v[0], v[0] + v[2]); cy = lim(cy, v[1], v[1] + v[3]); };
  function go(x, y, z, now) { const f = free(); x -= (f[0] + f[2] / 2 - W / 2) / z; y -= (f[1] + f[3] / 2 - H / 2) / z; z = Math.max(z, kLo() * .9); if (now || calm.matches) { cx = x; cy = y; k = z; fly = null; moved = true; } else fly = { a: [cx, cy, k], b: [x, y, z], t: 0, d: lim(.35 + Math.abs(Math.log(z / k)) * .28, .45, 1.1) }; }
  const fit = (b, now) => go(b[0] + b[2] / 2, b[1] + b[3] / 2, fitK(b), now);
  function view(name, now) { if (name === 'onward' && A.flip) return fit([A.view[0], 1000, A.view[2], 3790], now); if (D.solo) name = 'unit'; if (name !== 'unit') return fit(A.view, now); const f = free(), z = fitK(D.plot); if (z > (D.solo ? .2 : .34)) return fit(D.plot, now); const q = Math.min(f[3] / D.plot[3], .62); go(D.plot[0] + f[2] / 2 / q, D.plot[1] + D.plot[3] / 2, q, now); }
  function zoom(f, x = W / 2, y = H / 2) { fly = null; const a = (x - W / 2) / k + cx, b = (y - H / 2) / k + cy; k *= f; hold(); cx = a - (x - W / 2) / k; cy = b - (y - H / 2) / k; hold(); moved = true; }
  // bring an item into the clear part of the screen, moving no more than needed
  function show(tag, near, pt) {
    const o = byTag[tag], b = o.box || [o.r.bb[0], o.r.bb[1], o.r.bb[2] - o.r.bb[0], o.r.bb[3] - o.r.bb[1]], inUnit = items.includes(o) || lines.includes(o), f = free(); let z = k;
    if (inUnit) { if (k < FAR || D.solo) z = Math.max(D.solo ? k : fitK(D.plot), .45); if (near) z = Math.max(z, near); z = Math.min(z, o.box ? Math.min(f[2] / (b[2] + 60), f[3] / (b[3] + 60)) : z); z = Math.max(z, FAR + .02); } else if (k >= FAR || o === D.unit) return view('refinery');
    if (!o.box) { const [a, q] = pt || (o.lab ? o.lab[0] : o.r.at(o.r.L / 2)), [sx, sy] = scr(a, q); if (z === k && sx > f[0] + 20 && sy > f[1] + 20 && sx < f[0] + f[2] - 20 && sy < f[1] + f[3] - 20) return; return go(a, q, z); }
    const [x0, y0] = scr(b[0], b[1]), [x1, y1] = scr(b[0] + b[2], b[1] + b[3]); if (z === k && x0 > f[0] + 8 && y0 > f[1] + 8 && x1 < f[0] + f[2] - 8 && y1 < f[1] + f[3] - 8) return; go(b[0] + b[2] / 2, b[1] + b[3] / 2, z);
  }
  function hit(sx, sy) {
    const x = (sx - W / 2) / k + cx, y = (sy - H / 2) / k + cy, m = Math.max(4, 7 / k), on = (b, g) => x > b[0] - g && x < b[0] + b[2] + g && y > b[1] - g && y < b[1] + b[3] + g, vis = o => !trace || trace.has(o.tag);
    if (k >= FAR || spot) { if (k > .34) for (const v of valves) if (vis(v) && on(v.box, Math.min(m, 9))) return v.tag; for (const i of kit) if (vis(i) && on(i.kind === 'furnace' ? [i.box[0], 500, 170, 380] : i.kind === 'psv' ? [i.box[0], i.box[1] - 30, i.box[2], 82] : i.box, 2)) return i.tag; let b = [Math.max(12, 13 / k), null]; for (const l of lines) if (vis(l)) { const d = l.r.near(x, y)[0] - l.w / 2; if (d < b[0]) b = [d, l.tag]; } if (b[1]) return b[1]; for (const i of kit) if (vis(i) && on(i.box, m)) return i.tag; }
    for (const b of [...blocks, D.shared, ...(k < FAR ? [D.unit] : [])]) if (b?.box && on(b.box, 0)) return b.tag; let b = [12 / k, null]; for (const s of streams) { const d = s.r.near(x, y)[0] - s.w / 2; if (d < b[0]) b = [d, s.tag]; } return b[1];
  }
  function pick(tag, byUser, pt) { sel = tag; if (!trace) stop = null; dirty = true; on.pick?.(tag, byUser); moved = true; if (tag && byUser) show(tag, 0, pt); }

  const fingers = new Map(); let down = null, pinch = 0;
  const pos = e => { const b = el.stage.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  el.stage.addEventListener('pointerdown', e => { if (e.button > 0 || e.target.closest('.over')) return; fly = null; fingers.set(e.pointerId, pos(e)); moving = 0; down = { p: pos(e), tag: !!e.target.closest('.tag') }; pinch = 0; });
  addEventListener('pointermove', e => {
    if (!fingers.has(e.pointerId)) return; const a = fingers.get(e.pointerId), b = pos(e), n = [...fingers.keys()]; if (n.length === 1) { if (!moving && Math.hypot(b[0] - down.p[0], b[1] - down.p[1]) < (e.pointerType === 'mouse' ? 4 : 9)) return; if (!moving) { moving = 1; el.stage.classList.add('drag'); } cx -= (b[0] - a[0]) / k; cy -= (b[1] - a[1]) / k; hold(); moved = true; }
    fingers.set(e.pointerId, b); if (n.length === 2) { moving = 1; const [p, q] = [...fingers.values()], d = Math.hypot(p[0] - q[0], p[1] - q[1]), m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; if (pinch) { cx -= (m[0] - pinch[1]) / k; cy -= (m[1] - pinch[2]) / k; zoom(d / pinch[0], m[0], m[1]); } pinch = [d, ...m]; }
  });
  const up = e => { if (!fingers.delete(e.pointerId)) return; pinch = 0; if (fingers.size) return; el.stage.classList.remove('drag'); if (e.type === 'pointerup' && !moving && down && !down.tag) { const [a, b] = pos(e), t = hit(a, b); pick(t && t === sel ? null : t, true, [(a - W / 2) / k + cx, (b - H / 2) / k + cy]); } setTimeout(() => { moving = 0; }, 0); };
  addEventListener('pointerup', up); addEventListener('pointercancel', up);
  el.stage.addEventListener('wheel', e => { if (e.target.closest('.over')) return; e.preventDefault(); const p = pos(e); zoom(Math.exp(-lim(e.deltaY * (e.deltaMode ? 24 : 1), -120, 120) * (e.ctrlKey ? .01 : .0022)), p[0], p[1]); }, { passive: false });
  el.canvas.addEventListener('keydown', e => { const m = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (m) { cx += m[0] * 90 / k; cy += m[1] * 90 / k; hold(); moved = true; } else if (/^[+=]$/.test(e.key)) zoom(1.3); else if (e.key === '-') zoom(1 / 1.3); else return; e.preventDefault(); });

  // a lesson's own items: the rest fades, and the view closes in on them
  let spot = null;
  function aim(now) { const b = [1e9, 1e9, -1e9, -1e9]; for (const t of spot) { const o = byTag[t], q = o.box ? [o.box[0], o.box[1], o.box[0] + o.box[2], o.box[1] + o.box[3]] : o.r.bb; b[0] = Math.min(b[0], q[0]); b[1] = Math.min(b[1], q[1]); b[2] = Math.max(b[2], q[2]); b[3] = Math.max(b[3], q[3]); } const m = 60, w = b[2] - b[0] + 2 * m, h = b[3] - b[1] + 2 * m; go(b[0] - m + w / 2, b[1] - m + h / 2, Math.min(fitK([0, 0, w, h]), 1.25), now); }
  function focus(list) { spot = list; trace = null; stop = null; sel = null; if (list) { trace = new Set([...list, D.unit.tag]); for (const l of lines) if (trace.has(l.from) && trace.has(l.to)) trace.add(l.tag); for (const l of lines) if (trace.has(l.tag)) (l.valves || []).forEach(v => trace.add(v)); if (W > 1) aim(); } dirty = moved = true; }

  function size() {
    const w = el.stage.clientWidth, h = el.stage.clientHeight; if (!w || !h || w === W && h === H) return; const first = W === 1, far = k < FAR, whole = !first && Math.abs(k - (far ? fitK(A.view) : fitK(D.plot))) < .01; W = w; H = h; dpr = Math.min(2, devicePixelRatio || 1); for (const q of [cv, still]) { q.width = Math.round(w * dpr); q.height = Math.round(h * dpr); }
    A = D.solo ? A : w / h < 1.15 ? TALL : WIDE; arrange(); if (spot) aim(true); else if (first) view('unit', true); else if (whole) view(far ? 'refinery' : 'unit', true); hold(); moved = true;
  }
  look(); arrange(); const ro = new ResizeObserver(size); ro.observe(el.stage); size(); words();
  document.fonts?.ready.then(() => { for (const t of tagsOf) t.w = 0; words(); moved = true; });

  return {
    frame, look() { look(); words(); }, focus, view, zoom, pick, show, redraw() { dirty = moved = true; }, speed(v) { run = v; }, get: t => byTag[t], flow: sum, streams, selected: () => sel,
    // light up one route from the crude tank to a product
    follow(t) { trace = null; stop = null; sel = null; if (t) { trace = new Set([...t.stops, ...(t.streams || []), ...(t.lines || []), 'U-100']); t.stops.forEach((s, i) => { const l = lines.find(q => q.from === s && q.to === t.stops[i + 1]); if (l) { trace.add(l.tag); (l.valves || []).forEach(v => trace.add(v)); } }); for (const s of streams) if (trace.has(s.tag)) trace.add(s.to).add(s.from); if (t.id === 'gas') trace.add('S-18').add(D.shared.tag); } dirty = moved = true; },
    at(tag) { stop = tag; moved = true; },
    camera: () => [cx, cy, k], place(a) { fly = null; [cx, cy, k] = a; hold(); moved = true; },
    lineAfter: (a, b) => lines.find(l => l.from === a && l.to === b),
  };
}
