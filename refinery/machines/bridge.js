// Runs inside each simulator, ahead of its own page script. Reads what the plant sent, and reports back what the learner has chosen.
// The training page puts the plant's numbers in the frame's name, so they are here before the simulator starts.
const PLANT = (() => { try { return JSON.parse(window.name) || null; } catch { return null; } })() || { tag: '', live: {}, size: {}, built: {} };
const LIVE = PLANT.live, SIZE = PLANT.size;
if (PLANT.theme) document.documentElement.dataset.theme = PLANT.theme;
// Stands in for the host that the simulators ask for a saved state: it hands them the plant's numbers instead
window.plantHost = { hot: { data: null, snapshot(f) { this.now = f; }, now: null } };
// While its screen is hidden the frame has no size, and a drawing with no size fails. So nothing is drawn or measured until it is back
{ const raf = requestAnimationFrame.bind(window), seen = () => innerWidth > 0 && innerHeight > 0; let steady = 0; const count = () => { steady = seen() ? steady + 1 : 0; raf(count); }; raf(count);
  // the first frame after a size appears only lets the simulator measure itself; drawing starts with the next one
  window.requestAnimationFrame = f => raf(t => (steady > 1 ? f(t) : window.requestAnimationFrame(f)));
  const RO = window.ResizeObserver; window.ResizeObserver = class extends RO { constructor(f) { super((...a) => { if (seen()) f(...a); }); } }; }
const Bridge = {
  live: LIVE, rows: () => [], size: () => SIZE, note: () => '',
  tell() { let size, rows = [], note = ''; try { size = this.size(); rows = this.rows(this.live).map(([name, unit, digits, plant, sim]) => ({ name, unit, digits, plant, sim })); note = this.note(this.live); } catch { return; } parent.postMessage({ from: 'machine', tag: PLANT.tag, size, rows, note }, '*'); },
  start() { const go = () => { this.tell(); setInterval(() => this.tell(), 400); }; document.readyState === 'complete' ? go() : addEventListener('load', go); },
};
addEventListener('message', e => { if (e.source !== parent || e.data?.to !== 'machine') return; if (e.data.live) Bridge.live = e.data.live; if ('theme' in e.data) { if (e.data.theme) document.documentElement.dataset.theme = e.data.theme; else delete document.documentElement.dataset.theme; } });
