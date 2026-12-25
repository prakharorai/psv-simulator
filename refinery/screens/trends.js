// Trend recording and drawing. The recorder only reads tags.
// Two histories per tag: one sample a simulated second for the last two hours, one a minute for the last two days.
export function createRecorder(read, tags, { fine = 7200, coarse = 2880, every = 60 } = {}) {
  const n = tags.length, F = tags.map(() => new Float32Array(fine)), C = tags.map(() => new Float32Array(coarse)), tf = new Float64Array(fine), tc = new Float64Array(coarse), at = {};
  tags.forEach((t, i) => { at[t] = i; });
  let nf = 0, nc = 0, lastSlot = -1;
  function record() {
    const t = read('TIME') * 3600, i = nf % fine; tf[i] = t; for (let k = 0; k < n; k++) F[k][i] = read(tags[k]); nf++;
    const slot = Math.floor(t / every); if (slot !== lastSlot) { lastSlot = slot; const j = nc % coarse; tc[j] = t; for (let k = 0; k < n; k++) C[k][j] = F[k][i]; nc++; }
  }
  // samples of one tag between two times, oldest first
  function get(tag, t0, t1) {
    const k = at[tag]; if (k === undefined) return { t: [], v: [] };
    const firstFine = nf > fine ? tf[nf % fine] : nf ? tf[0] : Infinity, useFine = t0 >= firstFine - 1 || nc === 0;
    const [T, V, cnt, size] = useFine ? [tf, F[k], nf, fine] : [tc, C[k], nc, coarse], t = [], v = [];
    const start = Math.max(0, cnt - size), step = Math.max(1, Math.floor((t1 - t0) / (useFine ? 1 : every) / 1500));
    for (let m = start; m < cnt; m += 1) { const j = m % size; if (T[j] < t0 || T[j] > t1) continue; if ((m - start) % step && m !== cnt - 1) continue; t.push(T[j]); v.push(V[j]); }
    return { t, v };
  }
  const reset = () => { nf = nc = 0; lastSlot = -1; };
  return { record, get, reset, tags: () => tags.slice(), now: () => (nf ? tf[(nf - 1) % fine] : 0) };
}

// Nice round numbers for an axis
function ticks(lo, hi, want) {
  const raw = (hi - lo) / want, mag = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw) || 10 * mag;
  const out = []; for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-6; v += step) out.push(+v.toFixed(10)); return out;
}
// time axis steps in whole minutes and hours
function timeTicks(t0, t1, want) { const step = [60, 120, 300, 600, 900, 1200, 1800, 3600, 7200, 10800, 21600, 43200].find(s => (t1 - t0) / s <= want) || 86400, out = []; for (let t = Math.ceil(t0 / step) * step; t <= t1; t += step) out.push(t); return out; }
const fmt = (v, d) => { const s = v.toFixed(d); return Number(s) === 0 ? s.replace('-', '') : s; };

// Draw stacked strips that share one time axis.
// strips: [{ title, unit, digits, lo, hi, minSpan, lines: [{ tag, kind: 'pv' | 'sp' | 'out' }], limits: [{ value, kind, pri, on }] }]
// get(tag, t0, t1) gives samples; colours come from the page so the chart matches it. Returns a function that finds values at a pixel.
export function drawStrips(canvas, strips, get, t0, t1, ink, opt = {}) {
  const dpr = Math.min(2, window.devicePixelRatio || 1), W = canvas.clientWidth, H = canvas.clientHeight; if (!W || !H) return () => null;
  if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
  const X = canvas.getContext('2d'); X.setTransform(dpr, 0, 0, dpr, 0, 0); X.clearRect(0, 0, W, H);
  const small = W < 420, font = small ? 12 : 13, L = opt.left ?? (small ? 44 : 54), R = 10, top = 4, axisH = opt.noAxis ? 4 : font + 10, gap = 6;
  const sh = (H - top - axisH - gap * (strips.length - 1)) / strips.length, x = t => L + (t - t0) / (t1 - t0) * (W - L - R);
  X.font = `${font}px ${ink.font}`; X.textBaseline = 'middle';
  const layout = [];
  strips.forEach((s, i) => {
    const y0 = top + i * (sh + gap), data = s.lines.map(l => ({ ...l, ...get(l.tag, t0, t1) }));
    let lo = s.lo, hi = s.hi;
    if (lo === undefined || hi === undefined) {
      let a = Infinity, b = -Infinity; for (const d of data) for (const v of d.v) { if (v < a) a = v; if (v > b) b = v; }
      if (!Number.isFinite(a)) { a = 0; b = 1; } const span = Math.max(b - a, s.minSpan || 1e-3), mid = (a + b) / 2; lo ??= mid - span * 0.6; hi ??= mid + span * 0.6;
    }
    const y = v => y0 + sh - (v - lo) / (hi - lo) * sh;
    X.fillStyle = ink.plot; X.fillRect(L, y0, W - L - R, sh); X.strokeStyle = ink.grid; X.lineWidth = 1;
    const tk = ticks(lo, hi, sh > 110 ? 4 : 2), dg = Math.max(0, -Math.floor(Math.log10((tk[1] - tk[0]) || 1)) + (((tk[1] - tk[0]) / 10 ** Math.floor(Math.log10((tk[1] - tk[0]) || 1))) % 1 ? 1 : 0));
    X.fillStyle = ink.ink2; X.textAlign = 'right';
    for (const v of tk) { const yy = Math.round(y(v)) + .5; if (yy < y0 + 4 || yy > y0 + sh - 4) continue; X.beginPath(); X.moveTo(L, yy); X.lineTo(W - R, yy); X.stroke(); X.fillText(fmt(v, dg), L - 5, yy); }
    // alarm limits: grey dotted lines. Only a trace that has crossed one is coloured
    X.save(); X.beginPath(); X.rect(L, y0, W - L - R, sh); X.clip();
    for (const m of s.limits || []) { const yy = Math.round(y(m.value)) + .5; X.setLineDash([2, 3]); X.strokeStyle = ink.ink2; X.beginPath(); X.moveTo(L, yy); X.lineTo(W - R, yy); X.stroke(); X.setLineDash([]); }
    const path = d => { X.beginPath(); for (let k = 0; k < d.t.length; k++) { const px = x(d.t[k]), py = y(d.v[k]); k ? X.lineTo(px, py) : X.moveTo(px, py); } };
    for (const d of data) {
      X.lineWidth = d.kind === 'pv' ? 2 : 1.5; X.strokeStyle = d.kind === 'pv' ? ink.ink : ink.ink2; X.setLineDash(d.kind === 'sp' ? [6, 4] : []); path(d); X.stroke(); X.setLineDash([]);
      if (d.kind !== 'sp') for (const m of [...(s.limits || [])].sort((a, b) => b.pri - a.pri)) {                  // lowest priority first, so the worst colour ends on top
        const yy = y(m.value), up = m.kind === 'H' || m.kind === 'HH'; X.save(); X.beginPath(); up ? X.rect(L, y0 - 2, W, yy - y0 + 2) : X.rect(L, yy, W, y0 + sh - yy + 2); X.clip();
        X.strokeStyle = ink.pri[m.pri]; X.lineWidth = 3; path(d); X.stroke(); X.restore();
      }
    }
    X.restore();
    X.strokeStyle = ink.line; X.strokeRect(L + .5, y0 + .5, W - L - R - 1, sh - 1);
    // title and latest values, top left inside the strip
    if (!opt.noTitle) {
      const parts = data.filter(d => d.v.length).map(d => (d.kind === 'sp' ? 'SP ' : d.kind === 'out' ? '' : '') + fmt(d.v[d.v.length - 1], d.kind === 'out' ? 0 : s.digits ?? 1)), txt = `${s.title}   ${parts.join('  ')} ${s.unit || ''}`;
      X.textAlign = 'left'; X.font = `600 ${font}px ${ink.font}`; const w = Math.min(X.measureText(txt).width + 10, W - L - R - 4);
      X.fillStyle = ink.plot; X.globalAlpha = .88; X.fillRect(L + 2, y0 + 2, w, font + 6); X.globalAlpha = 1; X.fillStyle = ink.ink; X.fillText(txt, L + 7, y0 + 2 + (font + 6) / 2, W - L - R - 14); X.font = `${font}px ${ink.font}`;
    }
    layout.push({ y0, sh, lo, hi, s, data });
  });
  // time axis
  if (!opt.noAxis) {
    X.fillStyle = ink.ink2; X.textAlign = 'center'; const yb = H - axisH / 2 + 1, label = opt.timeLabel || (t => t), want = Math.max(2, Math.floor((W - L) / (small ? 75 : 95))), tt = opt.time ? timeTicks(t0, t1, want) : ticks(t0, t1, want);
    for (const t of tt) { const px = x(t); if (px < L + 14 || px > W - R - 14) continue; X.fillText(label(t), px, yb); X.strokeStyle = ink.grid; X.beginPath(); X.moveTo(Math.round(px) + .5, top); X.lineTo(Math.round(px) + .5, H - axisH); X.stroke(); }
  }
  if (opt.mark !== undefined) { const px = Math.round(x(opt.mark)) + .5; X.strokeStyle = ink.ink2; X.setLineDash([3, 3]); X.beginPath(); X.moveTo(px, top); X.lineTo(px, H - axisH); X.stroke(); X.setLineDash([]); }
  // finding values under a pointer
  return px => {
    if (px < L || px > W - R) return null; const t = t0 + (px - L) / (W - L - R) * (t1 - t0);
    return { t, x: px, rows: layout.flatMap(l => l.data.map(d => { let b = 0, best = Infinity; for (let k = 0; k < d.t.length; k++) { const e = Math.abs(d.t[k] - t); if (e < best) { best = e; b = k; } } return d.v.length ? { title: l.s.title, kind: d.kind, unit: d.kind === 'out' ? '%' : l.s.unit, v: fmt(d.v[b], d.kind === 'out' ? 0 : l.s.digits ?? 1) } : null; }).filter(Boolean)) };
  };
}
