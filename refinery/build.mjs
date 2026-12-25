// Joins the engine, data and screens into single pages: node build.mjs
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { MACHINES } from './machines/manifest.mjs';
const R = f => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
const ENGINE = ['engine/crude.js', 'engine/units.js', 'engine/controls.js', 'engine/faults.js', 'engine/sizes.js', 'engine/treating.js', 'engine/plant.js'];
const bare = f => R(f).replace(/^import .*$/gm, '').replace(/^export \{.*$/gm, '').replace(/^export (const|function|class)/gm, '$1');
// sizes.js has many short names of its own, so on a page it is kept behind a wall and hands out only what plant.js asks for
const wanted = R('engine/plant.js').match(/import \{([^}]*)\} from '\.\/sizes\.js'/)[1].trim(), shut = (f, out) => `const { ${out} } = (() => {\n${[].concat(f).map(bare).join('\n')}\nreturn { ${out} };\n})();`;
const WALLED = { 'engine/sizes.js': wanted, 'screens/machine-room.js': 'startMachineRoom', 'screens/treating.js': 'TREATING, treatingStatus, withTreating', 'screens/guide.js': 'startGuide' };
function page(out, shell, scripts, data, shells = {}) {
  const js = scripts.map(f => `// ===== ${f} =====\n` + (f === 'engine/treating.js' ? shut(['engine/treating-faults.js', f], 'createTreating') : WALLED[f] ? shut(f, WALLED[f]) : bare(f))).join('\n');
  const safe = s => s.replace(/</g, '\\u003c'), json = Object.entries(data).map(([k, f]) => `const ${k} = ${JSON.stringify(JSON.parse(R(f)))};`).join('\n'), inner = Object.keys(shells).length ? `\nconst SHELLS = ${JSON.stringify(shells)};` : '';
  fs.writeFileSync(new URL(out, import.meta.url), R(shell).replace('/*ENGINE*/', () => js + '\n' + safe(json + inner))); console.log(out, fs.statSync(new URL(out, import.meta.url)).size, 'bytes');
}
// A page's styles and markup, made to live inside a box on another page: its rules answer to the box instead of the window
export function boxed(file) {
  let h = R(file); if (/<body>/.test(h)) h = h.match(/<style>[\s\S]*?<\/style>/)[0] + h.slice(h.indexOf('<body>') + 6, h.indexOf('<script>'));
  return h.replace('/*DRAWINGS*/', () => R('screens/drawings.css')).replace(/:root\[data-theme=\w+\]\{[^}]*\}/g, '').replace(/:root\{color-scheme:light dark;/g, ':host{').replace(/:root\{/g, ':host{').replace(/html,body\{height:100%\}body\{/, ':host{').replace(/height:100dvh/g, 'height:100%').replace(/\.fp-open /g, ':host(.fp-open) ').replace(/@media\((max|min)-/g, '@container ($1-');
}
const FAULTDATA = { DRILLS: 'data/faults.json' };
const DATA = { BASIS: 'data/design-basis.json', TAGS: 'data/tags.json' };
page('index.html', 'screens/values.html', [...ENGINE, 'tests/checks.js'], { ...DATA, RESULTS: 'tests/results.json' });
page('control-room.html', 'screens/control-room.html', [...ENGINE, 'engine/tags.js', 'engine/alarms.js', 'screens/trends.js', 'screens/control-room.js'], { ...DATA, ...FAULTDATA, ALARMS: 'data/alarms.json', ROOM: 'data/control-room.json', MAP: 'data/plant-map.json', LOOPTESTS: 'tests/loop-results.json' });
page('map.html', 'screens/map.html', [...ENGINE, 'engine/tags.js', 'screens/map.js', 'screens/map-page.js'], { ...DATA, MAP: 'data/plant-map.json' });
page('training.html', 'screens/training.html', [...ENGINE, 'engine/tags.js', 'engine/alarms.js', 'screens/trends.js', 'screens/map.js', 'screens/map-page.js', 'screens/drawings.js', 'screens/control-room.js', 'screens/machine-room.js', 'screens/missions.js', 'screens/drills.js', 'screens/startup.js', 'screens/debrief.js', 'screens/drill-panel.js', 'screens/treating.js', 'screens/guide.js'],
  { ...DATA, ...FAULTDATA, GUIDE: 'data/guide.json', STARTUP: 'data/startup.json', FAULTTESTS: 'tests/fault-results.json', STARTTESTS: 'tests/startup-results.json', ALARMS: 'data/alarms.json', ROOM: 'data/control-room.json', MAP: 'data/plant-map.json', DRAWINGS: 'data/drawings.json', MISSIONS: 'data/missions.json', LOOPTESTS: 'tests/loop-results.json',
    TAGSB: 'data/tags-b.json', MAPB: 'data/plant-map-b.json', DRAWINGSB: 'data/drawings-b.json', ALARMSB: 'data/alarms-b.json', ROOMB: 'data/control-room-b.json', DRILLSB: 'data/faults-b.json', MISSIONSB: 'data/missions-b.json', FAULTTESTSB: 'tests/fault-results-b.json', LOOPTESTSB: 'tests/loop-results-b.json' },
  { map: boxed('screens/map.html'), drawings: boxed('screens/drawings.html'), control: boxed('screens/control-room.html'), machines: R('screens/machine-room.html') });

// The same page, opening on the guided path. This is the one to publish
fs.writeFileSync(new URL('start.html', import.meta.url), R('training.html').replace('<html lang="en">', '<html lang="en" data-guide="on">'));

// Your simulators, each on a page of its own that the training page opens in a frame. Their sources are listed in machines/manifest.mjs
export function buildMachine(name) {
  const m = MACHINES[name], from = new URL(m.file, import.meta.url); if (!fs.existsSync(from)) { console.log(`SKIPPED  ${name}: ${m.file} is not here. Save it from ${m.artifact}`); fs.rmSync(new URL(`machines/${name}.html`, import.meta.url), { force: true }); return ''; }
  let h = fs.readFileSync(from, 'utf8'); if (createHash('sha256').update(h).digest('hex') !== m.sha256) return `${name}: ${m.file} is not the version these changes were written for. Check them, then update sha256 in machines/manifest.mjs`;
  for (const [find, put, n] of m.change) { const hits = typeof find === 'string' ? h.split(find).length - 1 : [...h.matchAll(find)].length; if (n ? hits !== n : 0) return `${name}: found ${hits} of ${n}: ${String(find).slice(0, 90)}`; h = typeof find === 'string' ? h.split(find).join(put) : h.replace(find, put); }
  const sizes = `const PLANTSIZES = (() => {\n${bare('engine/sizes.js')}\nreturn { ROUTE, CRUDE, DIESEL, pipeDrop };\n})();`;
  h = h.replace('<head>', () => `<head>\n<script>\n${R('machines/bridge.js')}</script>`); const last = h.lastIndexOf('<script'), end = h.lastIndexOf('</body>');
  h = h.slice(0, last) + `<script>\n${sizes}\n${R(`machines/${name}.js`)}</script>\n` + h.slice(last, end) + '<script>Bridge.start(); Bridge.ready?.();</script>\n' + h.slice(end);
  fs.writeFileSync(new URL(`machines/${name}.html`, import.meta.url), h); console.log(`machines/${name}.html`, h.length, 'characters'); return '';
}
const missing = Object.keys(MACHINES).map(buildMachine).filter(Boolean); for (const e of missing) console.log('NOT BUILT ', e); if (missing.length) process.exitCode = 2;
