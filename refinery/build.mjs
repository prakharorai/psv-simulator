// Joins the engine, data and screens into single pages: node build.mjs
import fs from 'node:fs';
const R = f => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
const ENGINE = ['engine/crude.js', 'engine/units.js', 'engine/controls.js', 'engine/faults.js', 'engine/plant.js'];
function page(out, shell, scripts, data, shells = {}) {
  const js = scripts.map(f => `// ===== ${f} =====\n` + R(f).replace(/^import .*$/gm, '').replace(/^export (const|function|class)/gm, '$1')).join('\n');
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
page('training.html', 'screens/training.html', [...ENGINE, 'engine/tags.js', 'engine/alarms.js', 'screens/trends.js', 'screens/map.js', 'screens/map-page.js', 'screens/drawings.js', 'screens/control-room.js', 'screens/missions.js', 'screens/drills.js', 'screens/startup.js', 'screens/debrief.js', 'screens/drill-panel.js'],
  { ...DATA, ...FAULTDATA, STARTUP: 'data/startup.json', FAULTTESTS: 'tests/fault-results.json', STARTTESTS: 'tests/startup-results.json', ALARMS: 'data/alarms.json', ROOM: 'data/control-room.json', MAP: 'data/plant-map.json', DRAWINGS: 'data/drawings.json', MISSIONS: 'data/missions.json', LOOPTESTS: 'tests/loop-results.json' },
  { map: boxed('screens/map.html'), drawings: boxed('screens/drawings.html'), control: boxed('screens/control-room.html') });
