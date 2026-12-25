// Joins the engine, data and screens into single pages: node build.mjs
import fs from 'node:fs';
const R = f => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
const ENGINE = ['engine/crude.js', 'engine/units.js', 'engine/controls.js', 'engine/plant.js'];
function page(out, shell, scripts, data) {
  const js = scripts.map(f => `// ===== ${f} =====\n` + R(f).replace(/^import .*$/gm, '').replace(/^export (const|function)/gm, '$1')).join('\n');
  const json = Object.entries(data).map(([k, f]) => `const ${k} = ${JSON.stringify(JSON.parse(R(f)))};`).join('\n').replace(/</g, '\\u003c');
  fs.writeFileSync(new URL(out, import.meta.url), R(shell).replace('/*ENGINE*/', () => js + '\n' + json)); console.log(out, fs.statSync(new URL(out, import.meta.url)).size, 'bytes');
}
page('index.html', 'screens/values.html', [...ENGINE, 'tests/checks.js'], { BASIS: 'data/design-basis.json', TAGS: 'data/tags.json', RESULTS: 'tests/results.json' });
page('control-room.html', 'screens/control-room.html', [...ENGINE, 'engine/alarms.js', 'screens/trends.js', 'screens/control-room.js'], { BASIS: 'data/design-basis.json', TAGS: 'data/tags.json', ALARMS: 'data/alarms.json', ROOM: 'data/control-room.json', MAP: 'data/plant-map.json', LOOPTESTS: 'tests/loop-results.json' });
page('map.html', 'screens/map.html', [...ENGINE, 'screens/map.js'], { BASIS: 'data/design-basis.json', TAGS: 'data/tags.json', MAP: 'data/plant-map.json' });
