// Joins the engine, data and page into one file: node build.mjs
import fs from 'node:fs';
const R = f => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
const js = ['engine/crude.js', 'engine/units.js', 'engine/controls.js', 'engine/plant.js', 'tests/checks.js'].map(f => `// ===== ${f} =====\n` + R(f).replace(/^import .*$/gm, '').replace(/^export (const|function)/gm, '$1')).join('\n');
const data = Object.entries({ BASIS: 'data/design-basis.json', TAGS: 'data/tags.json', RESULTS: 'tests/results.json' }).map(([k, f]) => `const ${k} = ${JSON.stringify(JSON.parse(R(f)))};`).join('\n').replace(/</g, '\\u003c');
fs.writeFileSync(new URL('index.html', import.meta.url), R('screens/values.html').replace('/*ENGINE*/', () => js + '\n' + data));
console.log('index.html', fs.statSync(new URL('index.html', import.meta.url)).size, 'bytes');
