# Refinery simulator: Phase 1, the crude unit engine

An invented 100,000 barrel a day crude distillation unit, in plain JavaScript with no graphics. For training only, never for design.

**Page:** `index.html` (built, opens on its own)

## Use the engine

```js
import { createPlant } from './engine/plant.js';
const plant = createPlant(basis, tags);   // data/design-basis.json, data/tags.json
plant.start();                            // normal running
plant.step(60);                           // move 60 simulated seconds
plant.read('TC-120');                     // furnace outlet, C
plant.set('TC-120.SP', 365);              // '' if done, or the reason it was refused
```

Control loops take `.SP`, `.MODE` (auto or manual), `.OUT` (valve, manual only) and `.POS`. Pumps take `.RUN`, exchangers `.FOUL`, the condenser `E-107.AVAIL`. All tags are in `data/tags.json`.

## Files

| Path | Holds |
| --- | --- |
| `engine/crude.js` | Properties of the 12 oil fractions, flash, product cuts |
| `engine/units.js` | Exchangers, crude pump, steam and water |
| `engine/controls.js` | Control loops, valves, furnace trip |
| `engine/plant.js` | The flowsheet, time step and tags |
| `data/` | Design basis and tag list |
| `screens/values.html` | The page, before the build |
| `tests/` | Checks, test runner and last results |

`npm test` runs the tests (about a minute). `npm run build` rebuilds `index.html`. Run both, in that order, before saving.

## Choices made while building

- **Dissolved light gas.** 25 kmol/h of methane and ethane (0.75 t/h) enters with the crude, on top of the 12 fractions. Without it the overhead drum makes no off-gas and there is nothing to control pressure with.
- **Exchanger order.** Cold end to hot end: diesel product, kerosene pumparound, residue, then after the desalter residue, diesel pumparound, residue.
- **Column.** Products are split by cut point. The heat balance moves the naphtha cut; draw rates set the others. Draw temperatures use one fitted constant each to meet the design point.
- **Tuned to the design point:** exchanger sizes, condenser size, stripping, draw temperatures.

## Known gaps, for Phase 5

- Column flooding: the bottom level stops at 100% and the extra liquid has no effect yet.
- Losing stripping steam cuts overflash but not the diesel rate. The plan expects diesel to fall.
- Losing reflux barely raises the overhead drum level, because the naphtha valve has room to spare. The plan expects the drum to fill.
- Water carry-over from the desalter, and starting up from cold.
