// What is special about the treating units' screens: their console overview, switches and wording, and what they add to the block view of the refinery.
// The screens themselves are the same ones the crude unit uses.
import { createTags } from '../engine/tags.js';

// The console overview, in the same greys. d is the set of drawing tools the control room hands over
export function treatingOverview(d) {
  const { line, label, vbox, pump, valve, box } = d, title = (x, y, t) => label(x, y, t);
  title(12, 24, 'Gas plant'); title(352, 24, 'Naphtha treater'); title(744, 24, 'Reformer'); title(12, 334, 'Diesel treater'); title(700, 344, 'Hydrogen'); title(932, 344, 'Kerosene treater'); title(782, 528, 'Sulphur recovery');
  // gas plant
  line([[14, 140], [118, 140]]); box('T-200', 120, 50, 60, 170, 'T-200', 'Column', 26); vbox('FI-200', 14, 92, 84); vbox('TC-201', 14, 166, 94);
  line([[150, 50], [150, 34], [228, 34]]); box('V-202', 230, 18, 80, 32, 'V-202', '', 15); line([[310, 34], [340, 34]]); vbox('FI-201', 232, 58, 84); label(322, 50, 'LPG', 'ksub');
  box('E-201', 214, 146, 72, 40, 'E-201', 'Reboiler'); line([[214, 166], [182, 166]]); line([[336, 166], [288, 166]]); valve('TC-201', 312, 166); label(304, 148, 'Steam', 'ksub'); line([[250, 186], [250, 194]], 'noarrow'); pump('P-201', 250, 208);
  line([[150, 220], [150, 258], [338, 258]]); vbox('FI-202', 166, 264, 80); vbox('AI-201', 256, 264, 78);
  // naphtha treater
  line([[350, 142], [362, 142]], 'noarrow'); pump('P-210', 376, 142); line([[389, 142], [428, 142]]); valve('FC-210', 408, 142); vbox('FC-210', 346, 68, 82); box('F-210', 430, 110, 60, 64, 'F-210', 'Heater'); line([[460, 216], [460, 176]]); valve('TC-210', 460, 198, true); vbox('TC-210', 440, 62, 84);
  line([[490, 142], [518, 142]]); box('RX-210', 520, 104, 58, 100, 'RX-210', '', 20); line([[578, 145], [602, 145]]); box('V-210', 604, 128, 78, 34, 'V-210', '', 16); line([[652, 162], [652, 188]]); box('RX-215', 624, 190, 58, 46, 'RX-215', 'Guard'); line([[682, 212], [704, 212], [704, 146], [742, 146]]); vbox('AI-210', 520, 226, 86); vbox('FI-210', 604, 78, 80); vbox('FI-211', 366, 226, 80); label(366, 278, 'hydrogen in', 'ksub');
  // reformer
  box('F-220', 744, 108, 60, 72, 'F-220', 'Heaters'); line([[774, 222], [774, 182]]); valve('TC-220', 774, 204, true); vbox('TC-220', 744, 60, 92);
  for (const [t, x] of [['RX-221', 826], ['RX-222', 892], ['RX-223', 958]]) box(t, x, 96, 52, 112, t.slice(3), '', 20); line([[804, 150], [824, 150]]); line([[878, 150], [890, 150]]); line([[944, 150], [956, 150]]); line([[1010, 150], [1026, 150]]); box('V-220', 1028, 132, 72, 36, 'V-220', '', 16);
  line([[1050, 132], [1050, 34], [902, 34]]); pump('C-220', 888, 34); line([[874, 34], [726, 34], [726, 130], [742, 130]]); vbox('FI-224', 954, 42, 86); line([[1060, 168], [1060, 258], [1150, 258]]); vbox('FI-220', 1068, 214, 82); vbox('AI-220', 1068, 264, 82); vbox('AI-224', 826, 218, 86); vbox('AI-225', 922, 218, 86); vbox('AI-223', 826, 262, 86); vbox('QI-220', 922, 262, 86); vbox('FI-221', 1082, 84, 88);
  // hydrogen header
  line([[1100, 150], [1164, 150], [1164, 320], [780, 320], [780, 358]]); box('V-250', 700, 360, 120, 42, 'V-250', 'Hydrogen header', 18); line([[700, 380], [688, 380]], 'noarrow'); pump('C-250', 672, 380); line([[658, 380], [648, 380], [648, 344], [200, 344], [200, 498]]);
  line([[760, 402], [760, 432], [826, 432]]); valve('PC-250', 794, 432); label(832, 436, 'to fuel gas', 'ksub'); vbox('PC-250', 834, 362, 88); vbox('FI-252', 834, 444, 88); vbox('FI-253', 700, 452, 104); vbox('FI-250', 560, 396, 80);
  // diesel treater
  line([[14, 502], [32, 502]], 'noarrow'); pump('P-240', 46, 502); line([[59, 502], [118, 502]]); valve('FC-240', 90, 502); vbox('FC-240', 14, 442, 90); box('E-240', 120, 478, 64, 46, 'E-240', 'Exch.'); line([[184, 502], [214, 502]]); box('F-240', 216, 466, 60, 70, 'F-240', 'Heater'); line([[246, 584], [246, 538]]); valve('TC-240', 246, 564, true); vbox('TC-240', 212, 410, 86); valve('PC-240', 200, 380, true);
  line([[276, 502], [306, 502]]); box('RX-240', 308, 390, 60, 210, 'RX-240', 'Reactor', 24); line([[338, 344], [338, 388]]); valve('TC-243', 338, 366, true); vbox('TI-241', 376, 384, 76); vbox('TI-242', 376, 428, 76); vbox('TI-243', 376, 472, 76); vbox('TC-243', 376, 520, 80);
  line([[338, 600], [338, 634], [160, 634], [160, 526]]); line([[136, 524], [136, 660], [506, 660], [506, 604]]); vbox('AI-241', 14, 590, 104); vbox('QI-240', 172, 590, 60);
  box('V-240', 466, 562, 88, 40, 'V-240', '', 18); vbox('LC-240', 470, 514, 82); vbox('PC-240', 474, 440, 88); line([[554, 582], [598, 582]]); valve('LC-240', 576, 582); box('T-240', 600, 524, 50, 104, 'T-240', '', 22); vbox('PC-242', 584, 474, 82); box('PSV-240', 656, 524, 62, 26, 'PSV-240', ''); line([[625, 628], [625, 662], [742, 662]]); vbox('FI-240', 664, 564, 82); vbox('AI-240', 664, 610, 82); label(664, 674, 'treated diesel', 'ksub');
  // kerosene
  line([[934, 394], [946, 394]], 'noarrow'); pump('P-230', 960, 394); line([[973, 394], [1010, 394]]); valve('FC-230', 992, 394); box('F-230', 1012, 374, 50, 42, 'F-230', ''); line([[1062, 394], [1078, 394]]); box('RX-230', 1080, 352, 56, 84, 'RX-230', '', 20); line([[1136, 394], [1168, 394]]); vbox('FC-230', 934, 440, 76); vbox('TC-230', 1018, 440, 82); vbox('FI-230', 1108, 440, 68); vbox('AI-230', 1108, 482, 68);
  // sulphur
  line([[758, 585], [778, 585]]); box('T-260', 780, 540, 54, 90, 'T-260', 'Amine', 20); line([[834, 585], [880, 585]]); box('F-260', 882, 562, 94, 46, 'F-260', 'Furnace', 16); line([[928, 632], [928, 610]]); pump('C-260', 928, 646); line([[976, 585], [1004, 585]]); vbox('FI-264', 780, 636, 86); vbox('TI-260', 904, 514, 82); vbox('FI-260', 1008, 566, 80); vbox('FI-265', 1008, 614, 80); vbox('FI-266', 1098, 614, 78);
}
const go = (tag, on, a, b, sayA, sayB) => [tag, on, a, b, sayA, sayB];
export const TREATING = {
  machines: true, overview: treatingOverview, words: { 'PSV-240': ['Shut', 'Open'], 'XA-220': ['Healthy', 'Tripped'], 'HS-220': ['Ready', 'Pressed'] },
  stop: { on: 'HS-200', reset: 'HS-220', at: 'F-220', held: /^P-2[134]0$/, what: 'Reformer heaters', label: 'Reset heater trip', active: 'Emergency stop active: every heater out, the three feed pumps held off.', why: 'Trips by themselves on low recycle gas, on reactors above 545 °C, or on the emergency stop.', button: 'A push button. The emergency stop is at the top of this screen; the trip reset is on the reformer heaters, F-220.' },
  switches: {
    'S-206': [go('HS-205', 1, 'To gasoline', 'To slop', 'Sent light naphtha to gasoline', 'Sent light naphtha to slop')], 'RX-215': [go('HS-215', 1, 'Swing in', 'Bypass', 'Swung in the sulphur guard bed', 'Bypassed the sulphur guard bed')], 'F-240': [go('HS-240', 1, 'Trip the heater', 'Put it back', 'Tripped the diesel heater', 'Put the diesel heater back in service')],
    'S-246': [go('HS-241', 1, 'Shut', 'Open', 'Shut the separator outlet isolation valve', 'Opened the separator outlet isolation valve')], 'S-247': [go('HS-245', 1, 'To tank', 'To slop', 'Sent treated diesel to its tank', 'Sent treated diesel to slop')], 'S-253': [go('HS-246', 1, 'Dump pressure', 'Stop', 'Dumped the diesel reactor’s pressure to flare', 'Stopped dumping pressure')], 'E-240': [go('HS-247', 1, 'Use the spare', 'Use E-240', 'Changed over to the spare feed exchanger', 'Changed back to E-240')],
  },
  extra: { 'LC-240': ['Bypass valve', 'LC-240.BYP', v => `Set the bypass round the level valve to ${v.toFixed(0)} %`, 'A hand valve round LV-240 and its isolation valve, for when either fails.'] },
  pumpRows: { 'P-201': ['TC-201', 'AI-201'], 'P-201B': ['TC-201', 'AI-201'], 'P-210': ['FI-210', 'FC-210'], 'P-230': ['FI-230', 'FC-230'], 'P-240': ['FI-240', 'FC-240'], 'C-220': ['FI-224', 'TC-220', 'AI-224'], 'C-250': ['FI-241', 'PC-250', 'PC-240'], 'C-260': ['FI-260', 'TI-260', 'FI-265', 'FI-266'] },
  kpis: [['Hydrogen made', 'FI-221'], ['Hydrogen balance', 'FI-253'], ['Diesel sulphur', 'AI-240'], ['Octane', 'AI-220'], ['Reformate', 'FI-220'], ['Jet fuel', 'FI-230'], ['Diesel', 'FI-240'], ['Sulphur made', 'FI-260']],
};
// the switches live on a pipe or a machine, and open from their own tag too
for (const list of Object.values(TREATING.switches).slice()) for (const s of list) TREATING.switches[s[0]] = [s];
export function treatingStatus(read) {
  if (read('TI-260') < 60 && read('FI-210') < 1) return ['Parked while the crude unit starts up', 0]; const p = []; if (read('HS-200')) p.push('emergency stop pressed'); else if (read('XA-220')) p.push('reformer heaters tripped'); if (read('PSV-240')) p.push('stripper relief valve open'); if (read('FI-265') > 1) p.push('acid gas burning at the flare'); if (read('TI-243') > 430) p.push('diesel reactor overheating');
  const s = p.join(', '); return s ? [s[0].toUpperCase() + s.slice(1), 1] : [read('FI-253') < 0 ? 'Running, short of hydrogen' : 'Running', 0];
}
// The block view of the refinery, with the Release B units live. base: the crude unit's map. T: the treating units' tag list
export function withTreating(base, T) {
  const reg = createTags(T), named = Object.fromEntries(T.refinery.map(r => [r.tag, r])), into = { 'U-200': ['T-200', ['FI-201', 'FI-202', 'AI-201']], 'U-210': ['RX-210', ['FI-210', 'AI-210', 'FI-211']], 'U-220': ['F-220', ['FI-220', 'AI-220', 'FI-221', 'TC-220']], 'U-230': ['RX-230', ['FI-230', 'AI-230', 'FI-231']], 'U-240': ['RX-240', ['FI-240', 'AI-240', 'FI-241', 'TC-240']], 'U-250': ['V-250', ['FI-221', 'FI-250', 'FI-253', 'PC-250']], 'U-260': ['F-260', ['FI-260', 'FI-265', 'FI-266']] };
  const flow = { 'R-06': { 'FI-201': 1 }, 'R-07': { 'FI-202': 1 }, 'R-08': { 'FI-210': 1 }, 'R-09': { 'FI-220': 1 }, 'R-10': { 'FI-222': 1 }, 'R-11': { 'FI-230': 1 }, 'R-12': { 'FI-240': 1 } }, path = { 'R-17': [[4, 4.1], [4.87, 4.1], [4.87, 3.2], [5, 3.2]], 'R-11': [[2, 2.12], [2.35, 2.12], [2.35, 2.5], [4.62, 2.5], [4.62, 2], [5, 2]], 'R-12': [[2, 3.12], [2.35, 3.12], [2.35, 3.5], [4.62, 3.5], [4.62, 3], [5, 3]] };
  const live = o => (into[o.tag] ? { ...o, rel: 'on', into: into[o.tag][0], read: into[o.tag][1] } : o), add = (tag, x) => live({ ...named[tag], ...x });
  return { ...base, blocks: [...base.blocks.map(live), add('U-250', { icon: 'sphere', at: [3, 2] }), add('U-260', { icon: 'cracker', at: [3, 3] }), add('PR-06', { icon: 'tank', at: [5, 4], rel: '' })],
    streams: [...base.streams.map(s => ({ ...s, ...(flow[s.tag] ? { flow: flow[s.tag], live: true } : {}), ...(path[s.tag] ? { uv: path[s.tag] } : {}) })),
      add('R-19', { from: 'U-220', to: 'U-250', uv: [[3.3, 1.37], [3.3, 1.63]], flow: { 'FI-221': 1 }, live: true }), add('R-20', { from: 'U-250', to: 'U-240', uv: [[3, 2.2], [2.6, 2.2], [2.6, 2.88], [2, 2.88]], flow: { 'FI-250': 1 }, live: true }), add('R-21', { from: 'U-240', to: 'U-260', uv: [[2, 3], [3, 3]], flow: { 'FI-264': 1 }, live: true }), add('R-22', { from: 'U-260', to: 'PR-06', uv: [[4, 3.2], [4.75, 3.2], [4.75, 3.92], [5, 3.92]], flow: { 'FI-260': 1 }, live: true })] };
}
