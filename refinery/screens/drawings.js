// The drawings: one PFD and five P&ID sheets, drawn as SVG from data.
// The PFD takes its pipes and equipment from the map's own places, so the two cannot disagree. The P&ID is laid out in data/drawings.json.
// drawSheet only makes text, so the tests can read it without a browser. Nothing here can change the plant.
import { createTags } from '../engine/tags.js';

const escX = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const dPath = pts => 'M' + pts.map(p => p.join(' ')).join('L');

// ---------- symbols. (x, y, w, h) is the box; every one is plain line work ----------
const SYM = {
  tank: (x, y, w, h) => `<path d="M${x} ${y + h * .13}L${x + w / 2} ${y}L${x + w} ${y + h * .13}V${y + h}H${x}Z"/><path class="thin" d="M${x} ${y + h * .13}H${x + w}"/>`,
  pump: (x, y, w, h, i) => { const r = w / 2, X = x + r, Y = y + r, a = { r: 0, l: 180, t: -90 }[i.disch || 'r']; return `<circle cx="${X}" cy="${Y}" r="${r}"/><path class="thin" transform="rotate(${a} ${X} ${Y})" d="M${X} ${Y - r}L${X + r} ${Y}L${X} ${Y + r}"/>`; },
  hx: (x, y, w, h) => { const a = x + w * .14, b = x + w * .86; return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h * .16}"/><path class="thin" d="M${a} ${y}V${y + h}M${b} ${y}V${y + h}${[.3, .5, .7].map(f => `M${a} ${y + h * f}H${b}`).join('')}"/>`; },
  column: (x, y, w, h) => { let t = ''; const n = Math.max(4, Math.round(h / 46)); for (let j = 1; j < n; j++) { const q = y + h * .1 + h * .74 * j / n; t += `M${x + (j % 2 ? 0 : w * .22)} ${q}H${x + (j % 2 ? w * .78 : w)}`; } return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${w * .42}"/><path class="thin" d="${t}"/><path class="thin dash" d="M${x + 4} ${y + h * .93}H${x + w - 4}"/>`; },
  desalter: (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h * .46}"/><path class="thin" d="M${x + w * .2} ${y + h * .2}H${x + w * .8}M${x + w * .2} ${y + h * .3}H${x + w * .8}"/><path class="thin dash" d="M${x + 6} ${y + h * .74}H${x + w - 6}"/>`,
  drum: (x, y, w, h, i) => { const b = x + (i.boot ?? w * .422), e = w > 200 && i.boot ? 30 : 28; return `<path d="M${b} ${y + h - 2}v${e === 30 ? 40 : 20}q0 6 6 6h${e - 12}q6 0 6 -6v-${e === 30 ? 40 : 20}"/><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h * .48}"/><path class="thin dash" d="M${x + 6} ${y + h * .72}H${x + w - 6}"/>`; },
  furnace: (x, y, w, h, i) => { const z = []; for (let j = 0; j < 6; j++) z.push(`L${x + (j % 2 ? 22 : 44)} ${y + 128 + j * 34}`); const q = []; for (let j = 5; j >= 3; j--) q.push(`L${x + w - (j % 2 ? 22 : 44)} ${y + 128 + j * 34}`); return `<rect x="${x + w * .42}" y="${i.stack ?? 130}" width="28" height="${y - (i.stack ?? 130) + 2}"/><rect x="${x + 35}" y="${y}" width="100" height="101"/><rect x="${x}" y="${y + 100}" width="${w}" height="250"/><path class="coil" d="M${x + 35} ${y + 35}H${x + 120}V${y + 58}H${x + 50}V${y + 80}H${x + 22}V${y + 112}${z.join('')}V${y + 330}H${x + w - 44}${q.join('')}H${x + w}"/>${[.34, .5, .66].map(f => `<path class="thin" d="M${x + w * f - 7} ${y + 350}q-3 -14 7 -26q10 12 7 26z"/>`).join('')}`; },
  reactor: (x, y, w, h) => { const n = h > 350 ? 3 : 1, H = h - w * .8; return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${w * .44}"/><path class="thin" d="${Array.from({ length: n }, (_, j) => { const a = y + w * .4 + H * (j + .08) / n, b = a + H * .84 / n; return `M${x} ${a}H${x + w}M${x} ${b}H${x + w}M${x} ${a}L${x + w} ${b}M${x + w} ${a}L${x} ${b}`; }).join('')}"/>`; },
  heater: (x, y, w, h) => `<rect x="${x + w * .4}" y="${y - 46}" width="${w * .2}" height="47"/><rect x="${x}" y="${y}" width="${w}" height="${h}"/><path class="coil" d="M${x} ${y + 40}H${x + w - 24}V${y + 64}H${x + 20}V${y + 88}H${x + w - 24}V${y + 112}H${x + 20}"/>${[.3, .7].map(f => `<path class="thin" d="M${x + w * f - 7} ${y + h}q-3 -14 7 -26q10 12 7 26z"/>`).join('')}`,
  vessel: (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h * .46}"/><path class="thin dash" d="M${x + 8} ${y + h * .62}H${x + w - 8}"/>`,
  burner: (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h * .3}"/><path class="thin" d="M${x + 14} ${y + h * .5}q18 -22 34 0q-16 22 -34 0z"/>`,
  aircooler: (x, y, w, h) => { const b = h * .58, n = w > 130 ? 2 : 1; let z = `M${x} ${y + b / 2}`; for (let j = 1; j < 10; j++) z += `L${x + w * j / 10} ${y + (j % 2 ? b * .2 : b * .8)}`; return `<rect x="${x}" y="${y}" width="${w}" height="${b}"/><path class="thin" d="${z}L${x + w} ${y + b / 2}"/>${Array.from({ length: n }, (_, j) => { const X = x + w * (j + .5) / n, Y = y + b + 14; return `<path class="thin" d="M${X} ${y + b}v14"/><ellipse class="thin" cx="${X - 13}" cy="${Y}" rx="13" ry="4"/><ellipse class="thin" cx="${X + 13}" cy="${Y}" rx="13" ry="4"/>`; }).join('')}`; },
  comp: (x, y, w, h, i) => i?.flip ? `<path d="M${x + w} ${y}L${x} ${y + h * .25}V${y + h * .75}L${x + w} ${y + h}Z"/>` : `<path d="M${x} ${y}L${x + w} ${y + h * .25}V${y + h * .75}L${x} ${y + h}Z"/>`,
  psv: (x, y, w, h) => { const X = x + 16, Y = y + h * .3; return `<path d="M${X} ${Y}L${X - 10} ${y + h}H${X + 10}Z"/><path d="M${X} ${Y}L${x + w} ${Y - 9}V${Y + 9}Z"/><path class="open" d="M${X} ${Y}V${Y - 6}l-7 -4l14 -5l-14 -5l14 -5l-7 -4v-5"/>`; },
  breather: (x, y, w, h) => { const X = x + w / 2, Y = y + h * .55; return `<path d="M${X} ${y + h}V${Y}"/><path d="M${x} ${y + h * .3}H${x + w}V${Y}H${x}Z"/><path class="thin" d="M${x - 4} ${y + h * .3}v-6h${w * .42}v6M${x + w + 4} ${Y}v6h${-w * .42}v-6"/>`; },
  flare: (x, y, w, h) => `<path d="M${x + w * .32} ${y + 6}H${x + w * .68}L${x + w * .8} ${y + h}H${x + w * .2}Z"/><path class="thin" d="M${x + w / 2 - 7} ${y + 4}q-6 -16 7 -32q13 16 7 32z"/>`,
};
const KIND = { tank: 'tank', pump: 'pump', hx: 'hx', desalter: 'desalter', furnace: 'furnace', column: 'column', stripper: 'column', aircooler: 'aircooler', drum: 'drum', psv: 'psv', breather: 'breather', flare: 'flare', comp: 'comp', reactor: 'reactor', heater: 'heater', vessel: 'vessel', burner: 'burner' };

// ---------- one sheet, as SVG text ----------
export function drawSheet(id, D, M, tags, fails) {
  const reg = createTags(tags), pfd = id === 'pfd', S = pfd ? D.pfd : D.pid.find(s => s.id === id), view = pfd ? S.view || [-90, -205, 2790, 1475] : [0, 0, 1600, 1000];
  const u = pfd ? 1.62 : 1, r = pfd ? 27 : 20, items = M.items, nm = t => reg.get(t)?.name || t;
  const it = (tag, cls, body, name = nm(tag)) => `<g class="it ${cls}" data-tag="${tag}" tabindex="0" role="button" aria-label="${escX(tag + ' ' + name)}">${body}</g>`;
  const text = (x, y, s, cls = '', a = 'm') => `<text x="${x}" y="${y}" class="${cls}" text-anchor="${{ s: 'start', m: 'middle', e: 'end' }[a]}">${escX(s)}</text>`;
  const lines = pfd ? M.lines.map(l => ({ tag: l.tag, pts: l.pts, lab: S.flag[l.tag], w: l.w > 20 ? 2 : 1 })) : S.lines;
  // a level pipe hops over the upright ones it crosses
  const uprights = lines.flatMap(l => l.pts.slice(1).map((q, i) => [l.pts[i], q, l]).filter(([a, b]) => a[0] === b[0])), hop = 7 * u;
  const pipe = l => { let d = `M${l.pts[0]}`; for (let i = 1; i < l.pts.length; i++) { const [a, b] = [l.pts[i - 1], l.pts[i]]; if (a[1] === b[1]) { const s = Math.sign(b[0] - a[0]); for (const x of uprights.filter(([p, q, o]) => o !== l && (p[0] - a[0]) * s > hop + 1 && (b[0] - p[0]) * s > hop + 1 && Math.min(p[1], q[1]) < a[1] - 1 && Math.max(p[1], q[1]) > a[1] + 1).map(([p]) => p[0]).sort((m, n) => (m - n) * s)) d += `H${x - s * hop}a${hop} ${hop} 0 0 ${s > 0 ? 1 : 0} ${s * 2 * hop} 0`; } d += `L${b}`; } return d; };
  const arrow = (a, b) => { const n = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, x = (b[0] - a[0]) / n, y = (b[1] - a[1]) / n, k = 11 * u, w = 4.6 * u; return `<path class="head" d="M${b}L${b[0] - x * k - y * w} ${b[1] - y * k + x * w}L${b[0] - x * k + y * w} ${b[1] - y * k - x * w}Z"/>`; };
  const mid = l => { let b = [0, null]; for (let i = 1; i < l.pts.length; i++) { const [p, q] = [l.pts[i - 1], l.pts[i]], n = Math.hypot(q[0] - p[0], q[1] - p[1]); if (n > b[0]) b = [n, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]]; } return b[1]; };
  const flag = l => { const [x, y] = l.lab || mid(l), w = pfd ? 37 : 22, h = pfd ? 14 : 9.5, t = pfd ? 9 : 0; return `<path class="flag" d="M${x - w} ${y}l${t} ${-h}h${2 * (w - t)}l${t} ${h}l${-t} ${h}h${-2 * (w - t)}z"/>` + text(x, y + (pfd ? 7.5 : 4.6), l.tag, 'ft'); };
  // where a sheet hands a pipe to another sheet
  const offs = l => { if (!l.off) return ''; const from = l.off.end === 'from', p = from ? l.pts[0] : l.pts.at(-1), q = from ? l.pts[1] : l.pts.at(-2), right = from ? q[0] > p[0] : p[0] > q[0], out = from ? !right : right, W = 145, x = out ? p[0] : p[0] - W, y = p[1], h = 17, pt = right ? `M${x} ${y - h}H${x + W - 14}L${x + W} ${y}L${x + W - 14} ${y + h}H${x}Z` : `M${x + W} ${y - h}H${x + 14}L${x} ${y}L${x + 14} ${y + h}H${x + W}Z`, n = l.off.go ? D.pid.findIndex(s => s.id === l.off.go) + (D.first || 1) : 0, cx = x + W / 2 + (right ? -5 : 5); return `<g class="off${n ? ' go' : l.off.tag ? ' it' : ''}"${n ? ` data-go="${l.off.go}" data-line="${l.tag}" tabindex="0" role="button" aria-label="${escX(`${l.off.text}, continued on P&ID ${n}`)}"` : l.off.tag ? ` data-tag="${l.off.tag}" tabindex="0" role="button" aria-label="${escX(`${l.off.tag} ${nm(l.off.tag)}`)}"` : ''}><path d="${pt}"/>${text(cx, y - 2, l.off.text, 'ot')}${text(cx, y + 12, n ? `${from ? 'from' : 'to'} P&ID ${n}` : l.off.sub, 'os')}</g>`; };
  // instruments: round in the plant, round in a square in the control system, six sides if worked out
  const bubble = (tag, [x, y], cls = '') => { const e = reg.get(tag); if (!e) throw new Error(`${tag} is drawn on ${id} but is not in the tag list`); const [a, b] = tag.split('-'), t = e.type, dcs = a !== 'LG' && ['controller', 'indicator', 'switch'].includes(t), hex = t === 'calculated'; const R = r; const shape = hex ? `<path d="M${x - R - 2} ${y}L${x - R / 2} ${y - R + 1}H${x + R / 2}L${x + R + 2} ${y}L${x + R / 2} ${y + R - 1}H${x - R / 2}Z"/><path class="thin" d="M${x - R - 2} ${y}H${x + R + 2}"/>` : dcs ? `<rect x="${x - R}" y="${y - R}" width="${2 * R}" height="${2 * R}"/><circle cx="${x}" cy="${y}" r="${R}"/><path class="thin" d="M${x - R} ${y}H${x + R}"/>` : `<circle cx="${x}" cy="${y}" r="${R}"/>`; return it(tag, 'bub ' + cls, shape + text(x, y - 4 * u, a, 'b1') + text(x, y + 13.5 * u, b, 'b2')); };
  const elbow = (a, b) => a[0] === b[0] || a[1] === b[1] ? dPath([a, b]) : dPath([a, [a[0], b[1]], b]);
  const lead = (a, b) => `<path class="lead" d="${dPath([a, b])}"/>`, sig = (...p) => `<path class="sig" d="${p.length === 1 ? p[0] : elbow(p[0], p[1])}"/>`;
  // a control valve: bow tie, stem and dome, its own tag, and where it goes without air
  const valve = v => { const e = reg.get(v.tag), [x, y] = v.at, k = pfd ? 15 : 12, h = pfd ? 11 : 8, a = { u: 0, r: 90, d: 180, l: -90 }[v.act], g = k * 1.05, body = `<path transform="rotate(${v.dir === 'v' ? 90 : 0} ${x} ${y})" d="M${x - k} ${y - h}L${x + k} ${y + h}V${y - h}L${x - k} ${y + h}Z"/><g transform="rotate(${a} ${x} ${y})"><path class="thin" d="M${x} ${y}V${y - g - 3}"/><path d="M${x - k * .8} ${y - g - 3}a${k * .8} ${k * .72} 0 0 1 ${k * 1.6} 0z"/></g><circle class="hit" cx="${x}" cy="${y}" r="${k * 1.9}"/>`; const f = fails[v.tag] === 'open' ? 'FO' : 'FC';
    if (pfd) return it(e.valve, 'cv', body); const s = { u: [x, y + 24, 'm', x, y + 38], d: [x, y - 16, 'm', x + 38, y - 16], r: [x - 16, y - 2, 'e', x - 16, y + 12], l: [x + 16, y - 2, 's', x + 16, y + 12] }[v.act]; return it(e.valve, 'cv', body + text(s[0], s[1], e.valve, 'vt', s[2]) + text(s[3], s[4], f, 'vf', s[2])); };
  const domeOf = v => { const k = pfd ? 28 : 24, [x, y] = v.at; return { u: [x, y - k], d: [x, y + k], l: [x - k, y], r: [x + k, y] }[v.act]; };
  let eq = '', cv = '', bub = '', leads = '', sigs = '', labs = '', extra = '';
  if (pfd) {
    for (const i of items) {
      if (i.kind === 'valve') { const v = { tag: i.tag, at: i.at, act: S.act[i.tag] || (i.up === 2 ? 'r' : 'u'), dir: i.up === 2 ? 'v' : 'h' }, c = S.ctrl[i.tag] || (v.act === 'r' ? [i.at[0] + 68, i.at[1]] : [i.at[0], i.at[1] - 68]), o = domeOf(v); cv += valve(v); bub += bubble(i.tag, c); sigs += c[0] !== o[0] && c[1] !== o[1] ? sig(dPath([c, [o[0], c[1]], o])) : sig(c, S.ctrl[i.tag] && c[1] > i.at[1] ? i.at : o); continue; }
      const [x, y, w, h] = i.box, L = S.lab[i.tag]; eq += it(i.tag, 'eq', SYM[KIND[i.kind]](x, y, w, h, i) + `<rect class="hit" x="${x}" y="${y}" width="${w}" height="${h}"/>` + text(L[0], L[1], i.tag, 'et halo', L[2]));
    }
    for (const [t, [x, y, a, s]] of Object.entries(S.open)) extra += text(x, y, s, 'on', a);
    // the equipment list, in the clear part of the sheet above the exchangers
    const list = items.filter(i => i.kind !== 'valve').map(i => i.tag).sort(), G = { x: -48, y: -118, rows: 10, w: 500, ...S.list }; list.forEach((t, k) => { const x = G.x + Math.floor(k / G.rows) * G.w, y = G.y + (k % G.rows) * 33; labs += it(t, 'li', `<rect class="hit" x="${x - 6}" y="${y - 24}" width="490" height="32"/>` + text(x, y, t, 'lt', 's') + text(x + 116, y, nm(t), 'ln', 's')); }); extra += text(G.x, G.y - 38, 'Equipment', 'lh', 's');
  } else {
    for (const i of S.equip) { const [x, y, w, h] = i.box, [a, b, c] = i.lab, short = nm(i.tag), sw = w > 100 && !['hx', 'aircooler'].includes(i.sym); eq += it(i.tag, 'eq', SYM[i.sym](x, y, w, h, i) + `<rect class="hit" x="${x}" y="${y}" width="${w}" height="${h}"/>` + text(a, b, i.tag, 'et halo', c) + text(a, b + 15, i.w ? short.replace(/ exchanger$/, '') : short, 'en halo', c)); }
    for (const v of S.loops || []) {
      const e = reg.get(v.tag), o = domeOf(v); leads += lead(v.sense, v.tap); const via = v.via && S.inst.find(i => i[0] === v.via)[1];
      sigs += sig(v.sense[1] !== v.ctrl[1] && v.sense[0] !== v.ctrl[0] ? dPath([v.sense, [v.ctrl[0], v.sense[1]], v.ctrl]) : dPath([v.sense, v.ctrl])) + sig(via ? dPath([v.ctrl, via, o]) : dPath([v.ctrl, o]));
      cv += valve(v); bub += bubble(e.sensor, v.sense) + bubble(v.tag, v.ctrl);
    }
    for (const p of S.plain || []) extra = `<path class="pipe" d="${dPath(p)}"/>` + extra;                 // short pipes round a standby pump, too small to number
    for (const [t, at, tap, say] of S.inst) { if (tap) leads += lead(at, tap); bub += bubble(t, at); if (say) extra += text(at[0] + 30, at[1] + 5, say, 'nt', 's'); }
    for (const p of S.sig || []) sigs += sig(dPath(p)); for (const [x, y, s] of S.text || []) extra += text(x, y, s, 'nt', 's');
    for (const [k, [x, y], d] of S.hand || []) extra += k === 'gate' ? `<path class="hv" d="M${x - 9} ${y - 6}L${x + 9} ${y + 6}V${y - 6}L${x - 9} ${y + 6}Z"/>` : `<g transform="${d === 'hl' ? `rotate(180 ${x} ${y})` : ''}"><path class="hv" d="M${x - 9} ${y - 7}V${y + 7}M${x - 9} ${y - 7}L${x + 9} ${y + 7}M${x + 9} ${y - 7}V${y + 7}"/><circle class="head" cx="${x - 9}" cy="${y - 7}" r="2.4"/></g>`;
    (S.notes || []).forEach((n, i) => { extra += text(id === 'pid-3' ? 722 : 45, 922 + i * 20, n, 'nt', 's'); });
  }
  // pipes last computed, first drawn
  const pipes = lines.map(l => it(l.tag, `ln${l.w === 2 ? ' big' : ''}`, `<path class="hit" d="${dPath(l.pts)}"/><path class="pipe" d="${pipe(l)}"/>${arrow(l.pts.at(-2), l.pts.at(-1))}`)).join(''), flags = lines.map(l => { const at = l.lab || mid(l), near = l.pts.slice(1).reduce((b, q, i) => { const p = l.pts[i], dx = q[0] - p[0], dy = q[1] - p[1], t = Math.max(0, Math.min(1, ((at[0] - p[0]) * dx + (at[1] - p[1]) * dy) / (dx * dx + dy * dy || 1))), c = [p[0] + t * dx, p[1] + t * dy], n = Math.hypot(at[0] - c[0], at[1] - c[1]); return n < b[0] ? [n, c] : b; }, [1e9, at]); return (near[0] > (pfd ? 34 : 25) ? lead(at, near[1]) : '') + it(l.tag, 'fl', flag(l)); }).join('');
  const [vx, vy, vw, vh] = view, m = pfd ? 14 : 12, bw = pfd ? 700 : 410, bh = pfd ? 132 : 88, bx = vx + vw - m - bw, by = vy + vh - m - bh, z = pfd ? 1.55 : 1;
  const block = `<rect class="frame" x="${vx + m}" y="${vy + m}" width="${vw - 2 * m}" height="${vh - 2 * m}"/><g class="tb"><rect x="${bx}" y="${by}" width="${bw}" height="${bh}"/><path d="M${bx} ${by + bh * .58}H${bx + bw}M${bx + bw * .62} ${by + bh * .58}V${by + bh}"/>${(D.name ? (_, c, b) => `<g class="${c}">${b}</g>` : it)('U-100', 'tag0', `<rect class="hit" x="${bx + 2}" y="${by + 2}" width="${bw - 4}" height="${bh * .3}"/>` + text(bx + 12 * z, by + 21 * z, D.name || 'Crude unit, U-100', 'tn', 's'))}${text(bx + 12 * z, by + 41 * z, S.title, 'tt', 's')}${text(bx + 12 * z, by + bh * .58 + 24 * (pfd ? 1.15 : 1), 'For training only, never for design', 'tn', 's')}${text(bx + bw * .62 + 12 * z, by + bh * .58 + 24 * (pfd ? 1.15 : 1), S.no, 'tt', 's')}</g>`;
  return `<svg class="dwg ${pfd ? 'pfd' : 'pid'}" xmlns="http://www.w3.org/2000/svg" viewBox="${view.join(' ')}" data-view="${view.join(' ')}" role="group" aria-label="${escX(S.title)}">${block}${pipes}${leads}${sigs}${eq}${extra}${cv}${lines.map(offs).join('')}${bub}${flags}${labs}</svg>`;
}
export const sheetIds = D => ['pfd', ...D.pid.map(s => s.id)];
// which tags each sheet shows, for links and for the tests
export const tagsOn = svg => [...new Set([...svg.matchAll(/data-tag="([^"]+)"/g)].map(m => m[1]))];

// ---------- the viewer: sheets, moving about, and a panel for whatever is tapped ----------
export function startDrawings(E) {
  const { read, tags, map: M, drawings: D, fails } = E, root = E.root || document, reg = createTags(tags), $ = i => root.getElementById(i);
  const mk = (t, p = {}, ...k) => { const e = document.createElement(t); for (const [a, b] of Object.entries(p)) a in e ? e[a] = b : e.setAttribute(a, b); e.append(...k.flat().filter(x => x !== null && x !== undefined && x !== '')); return e; };
  const show2 = (v, d) => { const s = v.toFixed(d); return Number(s) === 0 ? s.replace('-', '') : s; }, sheets = sheetIds(D), VIEWS = [...sheets, 'table', 'key'], paper = $('paper'), panel = $('dpop');
  const svgs = {}, on = {}; for (const id of sheets) { svgs[id] = drawSheet(id, D, M, tags, fails); on[id] = tagsOn(svgs[id]); }
  const titles = { pfd: 'PFD', table: 'Stream table', key: 'Symbols' }; D.pid.forEach((s, i) => { titles[s.id] = `P&ID ${i + (D.first || 1)}`; });
  let cur = null, sel = null, svg = null, home = null, cam = null, live = [], fly = null;
  const small = () => $('dstage').clientWidth < 760;

  for (const id of VIEWS) $('sheets').append(mk('button', { textContent: titles[id], ariaPressed: 'false', title: id === 'pfd' ? 'Process flow diagram' : D.pid.find(s => s.id === id)?.title || titles[id], onclick: () => { open(null); sheet(id); } }));
  function sheet(id) {
    if (cur === id) return; cur = id; [...$('sheets').children].forEach((b, i) => { b.setAttribute('aria-pressed', String(VIEWS[i] === id)); if (VIEWS[i] === id) { const p = $('sheets'); p.scrollLeft = b.offsetLeft - p.clientWidth / 2 + b.offsetWidth / 2; } });
    const drawn = sheets.includes(id); $('dzoom').hidden = !drawn; paper.className = drawn ? 'draw' : 'page'; fly = null; svg = null; live = live.filter(l => l.keep);
    if (drawn) { paper.innerHTML = svgs[id]; svg = paper.firstElementChild; home = svg.dataset.view.split(' ').map(Number); cam = null; fit(); } else if (id === 'table') table(); else key();
    $('dsub').textContent = id === 'pfd' ? `The main equipment and all ${M.lines.length} streams` : D.pid.find(s => s.id === id)?.title || (id === 'table' ? 'Live flow and temperature of every stream' : 'How to read the drawings'); mark(); E.onSheet?.(id);
  }
  // the camera is the part of the sheet in view
  const size = () => [$('dstage').clientWidth || 1, $('dstage').clientHeight || 1];
  const apply = () => { if (svg && cam) svg.setAttribute('viewBox', cam.map(v => v.toFixed(1)).join(' ')); };
  function whole() { const [W, H] = size(), foot = small() ? 0 : 58, k = Math.min(W / home[2], (H - foot) / home[3]), w = W / k, h = H / k; return [home[0] + home[2] / 2 - w / 2, home[1] + home[3] / 2 - (h - foot / k) / 2, w, h]; }          // room at the foot for the zoom buttons
  function fit() { if (!home) return; const [W] = size(); if (W < 2) return; cam = whole(); if (small()) { const s = Math.max(1, .62 / (W / cam[2])); const h = cam[3] / s, w = cam[2] / s; cam = [home[0], home[1] + home[3] / 2 - h / 2, w, h]; } apply(); }
  const hold = () => { const [W, H] = size(), a = whole(), w = Math.min(a[2] * 1.15, Math.max(cam[2], W / 3)); cam[3] = w * H / W; cam[2] = w; cam[0] = Math.max(home[0] - w * .4, Math.min(home[0] + home[2] - w * .6, cam[0])); cam[1] = Math.max(home[1] - cam[3] * .4, Math.min(home[1] + home[3] - cam[3] * .6, cam[1])); };
  function zoom(f, px = .5, py = .5) { if (!svg || !cam) return; fly = null; const x = cam[0] + cam[2] * px, y = cam[1] + cam[3] * py; cam[2] /= f; cam[3] /= f; const w = cam[2]; hold(); const q = cam[2] / w; cam[0] = x - cam[2] * px; cam[1] = y - cam[3] * py; if (q === 1) hold(); apply(); }
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  function glide(b) { if (calm.matches || document.hidden) { cam = b; hold(); return apply(); } const a = cam.slice(), t0 = performance.now(), me = fly = {}; const f = t => { if (fly !== me) return; const q = Math.min(1, (t - t0) / 380), e = 1 - (1 - q) ** 3; cam = a.map((v, i) => v + (b[i] - v) * e); apply(); if (q < 1) requestAnimationFrame(f); else { hold(); apply(); } }; requestAnimationFrame(f); }
  function centre(tag) {
    const n = svg?.querySelector(`.bub[data-tag="${tag}"],.cv[data-tag="${tag}"],.eq[data-tag="${tag}"],.off[data-tag="${tag}"],.tag0[data-tag="${tag}"]`) || svg?.querySelector(`.fl[data-tag="${tag}"]`); if (!n || !cam) return; const [W, H] = size(); if (W < 2) return;
    const b = n.getBBox(), pfd = cur === 'pfd', px = small() ? (pfd ? .5 : .8) : Math.max(W / whole()[2], pfd ? .5 : .8), w = W / px, h = H / px, side = panel.hidden || small() ? 0 : 340 / px, low = !panel.hidden && small() ? panel.offsetHeight / px : 0;
    glide([b.x + b.width / 2 - (w - side) / 2, b.y + b.height / 2 - (h - low) / 2, w, h]);
  }
  function mark() { paper.querySelectorAll('.sel').forEach(n => n.classList.remove('sel')); if (sel) paper.querySelectorAll(`[data-tag="${sel}"]`).forEach(n => n.classList.add('sel')); }

  // ---------- what a tag is, in the panel ----------
  const RESET = /^HS-[12]20$/, WORDS = { equipment: 'Equipment', line: 'Stream', controller: 'Controller, in the control system', transmitter: 'Transmitter, out in the plant', valve: 'Control valve', indicator: 'Reading, shown in the control system', calculated: 'Worked out by the control system', switch: 'Push button', standby: 'Standby machine', unit: 'Whole system' };
  function value(tag) {
    const [id, part] = tag.split('.'), v = read(tag), r = reg.reading(tag) || reg.reading(id) || {}, name = r.name || id;
    if (part === 'MODE') return ['Mode', v ? 'Automatic' : 'Manual', '']; if (part === 'POS') return ['Valve open', show2(v, 0), '%']; if (part === 'SP') return ['Setpoint', show2(v, r.digits ?? 1), r.unit];
    if (part === 'RUN') return [/B$/.test(id) && id !== sel ? 'Standby pump' : 'Now', v ? 'Running' : 'Stopped', '']; if (r.states) return [r.name, r.states[v > 0 ? 1 : 0], '']; if (part === 'BYP') return ['Bypass open', show2(v, 0), '%']; if (part === 'AVAIL') return ['Fans available', show2(v, 0), '%']; if (part === 'FOUL') return ['Dirt, 0 clean to 5', show2(v, 1), ''];
    if (/^PSV/.test(tag)) return ['Now', v ? 'Open' : 'Shut', '']; if (/^XA/.test(tag)) return ['Trip', v ? 'Tripped' : 'Healthy', '']; if (tag === 'HS-100') return ['Now', v ? 'Pressed' : 'Off', '']; if (RESET.test(tag)) return ['Now', 'Ready', '']; return [name, show2(v, r.digits ?? 1), r.unit || ''];
  }
  function rows(list) { return mk('dl', {}, ...list.map(t => { const d = mk('dd'), f = () => { const [, v, u] = value(t); d.replaceChildren(v, ...(u ? [' ', mk('small', { textContent: u })] : [])); }; f(); live.push({ f }); const id = t.split('.')[0]; return mk('div', {}, mk('dt', {}, value(t)[0], id !== sel ? mk('small', { textContent: id }) : ''), d); })); }
  function open(tag, user) {
    live = live.filter(l => l.keep); sel = tag; mark(); if (!tag) { panel.hidden = true; return; }
    const e = reg.get(tag), list = e.read ? e.read.filter(t => !/^(HS|XA)/.test(t) || tag === 'F-120' || D.name) : [reg.value(tag)].filter(Boolean), at = e.at && reg.get(e.at), also = sheets.filter(s => s !== cur && on[s].includes(tag));
    const fail = e.loop && e.type !== 'transmitter' ? `Without instrument air ${e.valve || e.tag} goes ${fails[e.loop] === 'open' ? 'fully open (FO)' : 'fully shut (FC)'}.` : '', l = e.loop && reg.get(e.loop);
    const about = e.what || (e.type === 'transmitter' ? `Measures ${e.name.replace(/ transmitter$/, '').toLowerCase()} and sends it to ${e.loop}.` : e.type === 'valve' ? `${l.what} ${e.loop} moves it.` : e.type === 'calculated' ? 'Nothing in the plant measures this directly. It is calculated from other readings.' : e.type === 'switch' ? (tag === 'HS-100' ? 'Stops the charge pump, trips the furnace and blows its tubes clear with steam.' : 'Clears the furnace trip once the cause has gone.') : at ? `Measured at ${e.at}, ${at.name.replace(/^[A-Z](?=[a-z])/, c => c.toLowerCase())}.` : '');
    const code = mk('div', { className: 'code' }, ...reg.decode(tag).map(([c, w]) => mk('span', {}, mk('b', { textContent: c }), w)));
    panel.replaceChildren(mk('button', { className: 'x', textContent: '×', ariaLabel: 'Close', onclick: () => open(null) }), mk('span', { className: 'id', textContent: tag }), mk('span', { className: 'rel', textContent: WORDS[e.type] }), mk('h2', { textContent: e.name }), code, mk('p', { textContent: about }), fail ? mk('p', { textContent: fail }) : '',
      l && e.type === 'controller' ? mk('p', { className: 'note', textContent: `One loop, three tags: ${e.sensor} measures, ${e.tag} decides, ${e.valve} moves.` }) : '', list.length ? rows(list.slice(0, 7)) : '',
      mk('div', { className: 'links' }, mk('button', { textContent: 'On the map', onclick: () => E.go?.('map', tag) }), mk('button', { textContent: 'Control room', onclick: () => E.go?.('control', tag) }), ...(E.sized?.(tag) ? [mk('button', { textContent: 'Machine room', onclick: () => E.go('machines', tag) })] : []), ...also.map(s => mk('button', { textContent: titles[s], onclick: () => show(tag, s) }))));
    panel.hidden = false; panel.scrollTop = 0; if (user) E.onPick?.(tag, cur);
  }
  // open a tag on the sheet asked for, or the best one: 'pid' means any P&ID, equipment first where it is drawn as equipment
  function show(tag, want) {
    const id = reg.get(tag)?.tag; if (!id) return false; const has = sheets.filter(s => on[s].includes(id)), pids = has.filter(s => s !== 'pfd');
    let s = want === 'table' ? 'table' : has.includes(want) ? want : want === 'pfd' && !has.includes('pfd') ? pids[0] : want === 'pid' || !want ? (pids.includes(cur) ? cur : pids[0]) : has[0]; if (!s) { const p = reg.place(id); if (p && p !== id) return show(p, want); s = 'pfd'; sheet(s); open(null); return false; }
    sheet(s); open(id, true); if (s === 'table') paper.querySelector(`tr[data-tag="${id}"]`)?.scrollIntoView({ block: 'center' }); else requestAnimationFrame(() => centre(id)); return true;
  }

  // ---------- stream table ----------
  function table() {
    const flow = l => { const f = Array.isArray(l.flow) ? l.flow : typeof l.flow === 'object' ? Object.keys(l.flow) : [l.flow], u = /\.POS$/.test(f[0]) ? '%' : reg.reading(f[0])?.unit; return [typeof l.flow === 'object' && !Array.isArray(l.flow) ? Math.max(0, f.reduce((a, t) => a + l.flow[t] * read(t), 0)) : f.reduce((a, t) => a + read(t), 0), u]; }, body = mk('tbody');
    for (const l of M.lines) {
      const c1 = mk('td', { className: 'n' }), c2 = mk('td', { className: 'n' }), end = t => (!t ? 'outside the unit' : t), tr = mk('tr', { tabIndex: 0, onclick: () => open(l.tag, true), onkeydown: e => { if (e.key === 'Enter') open(l.tag, true); } }, mk('td', { className: 'k', textContent: l.tag }), mk('td', { textContent: l.name }), mk('td', { className: 'ends', textContent: `${end(l.from)} to ${end(l.to)}` }), c1, c2); tr.dataset.tag = l.tag;
      const f = () => { const [v, u] = flow(l); c1.replaceChildren(show2(v, 1), ' ', mk('small', { textContent: u })); c2.replaceChildren(l.T === null ? '–' : typeof l.T === 'number' ? `${l.T}*` : show2(read(l.T), 0), ...(l.T === null ? [] : [' ', mk('small', { textContent: '°C' })])); }; f(); live.push({ f, keep: true }); body.append(tr);
    }
    paper.replaceChildren(mk('div', { className: 'sheetp' }, mk('h2', { textContent: 'Stream table' }), mk('p', { className: 'note', textContent: `Live from the plant. * is assumed, not calculated. A dash means the engine has no temperature for it. ${D.name ? 'Steam, fuel gas and quench show how far their valve is open.' : 'Wash water and brine are in m³/h.'}` }), mk('div', { className: 'scroll' }, mk('table', {}, mk('thead', {}, mk('tr', {}, ...['Stream', 'What it is', 'From and to', 'Flow', 'Temperature'].map((h, i) => mk('th', { textContent: h, className: i > 2 ? 'n' : i === 2 ? 'ends' : '' })))), body))));
  }
  // ---------- how to read the drawings ----------
  function key() {
    const s = (inner, w = 110) => { const d = mk('span', { className: 'sym' }); d.innerHTML = `<svg class="dwg pid" viewBox="0 0 ${w} 60" width="${w}" height="60" aria-hidden="true">${inner}</svg>`; return d; }, t2 = (x, a, b) => `<text x="${x}" y="26" text-anchor="middle" class="b1">${a}</text><text x="${x}" y="43.5" text-anchor="middle" class="b2">${b}</text>`;
    const v = (f, l) => `<g class="cv"><path class="pipe" d="M10 38H100"/><path d="M43 30L67 46V30L43 46Z"/><path class="thin" d="M55 38V22"/><path d="M45 22a10 9 0 0 1 20 0z"/></g><text x="92" y="56" text-anchor="middle" class="vf">${l}</text>`;
    const K = [['<g class="bub"><circle cx="55" cy="30" r="20"/>' + t2(55, 'TT', '130') + '</g>', 'Out in the plant', 'A device you could walk up to, such as a transmitter.'], ['<g class="bub"><rect x="35" y="10" width="40" height="40"/><circle cx="55" cy="30" r="20"/><path class="thin" d="M35 30H75"/>' + t2(55, 'TC', '130') + '</g>', 'In the control system', 'A controller or reading on the operator’s screen.'], ['<g class="bub"><path d="M33 30L45 11H65L77 30L65 49H45Z"/><path class="thin" d="M33 30H77"/>' + t2(55, 'QI', '130') + '</g>', 'Worked out', 'A calculation from other readings. Nothing measures it directly.'],
      [v(0, 'FO'), 'Control valve, fails open', 'Goes fully open if instrument air is lost.'], [v(0, 'FC'), 'Control valve, fails closed', 'Goes fully shut if instrument air is lost.'], ['<path class="hv" d="M46 23L64 37V23L46 37Z"/><path class="pipe" d="M10 30H46M64 30H100"/>', 'Hand valve', 'Opened and closed by a person. Only a few are drawn.'], ['<path class="pipe" d="M10 30H100"/><path class="hv" d="M46 22V38M46 22L64 38M64 22V38"/><circle class="head" cx="46" cy="22" r="2.6"/>', 'Check valve', 'Lets liquid through one way only, so a stopped pump does not run backwards.'],
      ['<path class="pipe" d="M8 30H102"/><path class="flag" d="M33 20.5h44v19h-44z"/><text x="55" y="34.6" text-anchor="middle" class="ft">S-25</text>', 'Stream number', 'The same number on the PFD, the P&IDs, the stream table and the map.'], ['<path class="sig" d="M8 30H102"/>', 'Signal', 'Carries a reading or an order, not oil.'], ['<g class="off"><path d="M8 13H88L102 30L88 47H8Z"/><text x="50" y="28" text-anchor="middle" class="ot">Residue</text><text x="50" y="42" text-anchor="middle" class="os">to P&amp;ID 2</text></g>', 'Off-page arrow', 'The pipe carries on at the matching arrow on another sheet. Tap it to go there.']];
    const letters = [['F', 'flow', 'I', 'indicator, only shows'], ['T', 'temperature', 'C', 'controller, decides'], ['P', 'pressure', 'T', 'transmitter, measures'], ['L', 'level', 'V', 'valve, moves'], ['A', 'analysis', 'S', 'switch or button'], ['Q', 'heat', 'A', 'alarm or trip']];
    paper.replaceChildren(mk('div', { className: 'sheetp' }, mk('h2', { textContent: 'Symbols and letters' }), mk('div', { className: 'keys' }, ...K.map(([i, n, w]) => mk('div', {}, s(i), mk('p', {}, mk('b', { textContent: n }), w)))), mk('h2', { textContent: 'Reading an instrument tag' }), mk('p', { textContent: 'TC-130 is a Temperature Controller in loop 130. The first letter says what is measured, the next says what the instrument does.' }),
      mk('table', { className: 'let' }, mk('thead', {}, mk('tr', {}, mk('th', { colSpan: 2, textContent: 'First letter' }), mk('th', { colSpan: 2, textContent: 'After it' }))), mk('tbody', {}, ...letters.map(r => mk('tr', {}, ...r.map((c, i) => mk('td', { className: i % 2 ? '' : 'k', textContent: c })))))),
      mk('p', { className: 'note', textContent: 'Two letters are used in a way of our own here: Q for heat and V in VI-120 for the share boiled. Standards differ, so read the legend sheet of a real project first. Left off these training sheets: line sizes, bypasses, drains, vents, standby pumps and safety interlocks other than the furnace trip.' })));
  }

  // ---------- touch, mouse and keys ----------
  const stage = $('dstage'), fingers = new Map(); let down = null, moved = false, pinch = 0;
  const pos = e => { const b = stage.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  function hitAt(node) { const g = node?.closest?.('.go'); if (g) { const line = g.dataset.line; sheet(g.dataset.go); open(line, true); requestAnimationFrame(() => centre(line)); return; } const i = node?.closest?.('.it'); if (i) { const t = i.dataset.tag; open(t === sel ? null : t, true); } else open(null); }
  paper.addEventListener('pointerdown', e => { if (!svg || e.button > 0) return; fly = null; fingers.set(e.pointerId, pos(e)); if (fingers.size === 1) { down = [pos(e), e.target]; moved = false; } pinch = 0; });
  addEventListener('pointermove', e => {
    if (!fingers.has(e.pointerId) || !cam) return; const a = fingers.get(e.pointerId), b = pos(e), [W, H] = size();
    if (fingers.size === 1) { if (!moved && Math.hypot(b[0] - down[0][0], b[1] - down[0][1]) < (e.pointerType === 'mouse' ? 4 : 9)) return; moved = true; cam[0] -= (b[0] - a[0]) / W * cam[2]; cam[1] -= (b[1] - a[1]) / H * cam[3]; hold(); apply(); }
    fingers.set(e.pointerId, b); if (fingers.size === 2) { moved = true; const [p, q] = [...fingers.values()], d = Math.hypot(p[0] - q[0], p[1] - q[1]), m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; if (pinch) { cam[0] -= (m[0] - pinch[1]) / W * cam[2]; cam[1] -= (m[1] - pinch[2]) / H * cam[3]; zoom(d / pinch[0], m[0] / W, m[1] / H); } pinch = [d, ...m]; }
  });
  const up = e => { if (!fingers.delete(e.pointerId)) return; pinch = 0; if (!fingers.size && e.type === 'pointerup' && !moved && down) hitAt(down[1]); };
  addEventListener('pointerup', up); addEventListener('pointercancel', up);
  stage.addEventListener('wheel', e => { if (!svg || e.target.closest('#dpop')) return; e.preventDefault(); const [x, y] = pos(e), [W, H] = size(); zoom(Math.exp(-Math.max(-120, Math.min(120, e.deltaY * (e.deltaMode ? 24 : 1))) * (e.ctrlKey ? .01 : .0022)), x / W, y / H); }, { passive: false });
  paper.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('.it,.go')) { e.preventDefault(); hitAt(e.target); } });
  addEventListener('keydown', e => { if (e.key === 'Escape' && stage.clientWidth && !panel.hidden) open(null); });
  $('dzin').onclick = () => zoom(1.4); $('dzout').onclick = () => zoom(1 / 1.4); $('dfit').onclick = () => { fly = null; cam = whole(); apply(); };
  let was = ''; const ro = new ResizeObserver(() => { const k = size().join(); if (k === was || size()[0] < 2) return; const first = !was; was = k; if (!svg) return; if (first || !cam) { fit(); if (sel) centre(sel); } else { const [W, H] = size(), cx = cam[0] + cam[2] / 2, cy = cam[1] + cam[3] / 2; cam[3] = cam[2] * H / W; cam[0] = cx - cam[2] / 2; cam[1] = cy - cam[3] / 2; if (cam[2] >= home[2] * .95) cam = whole(); hold(); apply(); } }); ro.observe(stage);
  { const G = [['Equipment', e => e.type === 'equipment'], ['Streams', e => e.type === 'line'], ['Controllers', e => e.type === 'controller'], ['Transmitters', e => e.type === 'transmitter'], ['Valves', e => e.type === 'valve'], ['Readings', e => ['indicator', 'switch'].includes(e.type)], ['Worked out', e => e.type === 'calculated']];
    for (const [label, f] of G) $('dfind').append(mk('optgroup', { label }, ...reg.all(reg.home).filter(f).sort((a, b) => a.tag.localeCompare(b.tag)).map(e => mk('option', { value: e.tag, textContent: `${e.tag}  ${e.name}` })))); $('dfind').onchange = e => { const t = e.target.value; e.target.value = ''; if (t) show(t, cur === 'pfd' ? 'pfd' : 'pid'); }; }
  sheet('pfd');
  return { show, sheet, open, current: () => cur, selected: () => sel, close: () => open(null), refresh() { for (const l of live) l.f(); }, on };
}
