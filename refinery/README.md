# Refinery simulator

An invented 100,000 barrel a day refinery, in plain JavaScript. For training only, never for design.

| Phase | What it adds | Page |
| --- | --- | --- |
| 1. Engine | The crude unit in numbers | `index.html` (built) |
| 2. Plant map | Cutaway crude unit inside a block view of the whole refinery | `map.html` (run `npm run build` to make it) |

`map.html` is left out of git on purpose: this repository is public and has GitHub Pages turned on, so a built page here would be live on the web.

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
| `data/plant-map.json` | Everything the map shows: items, pipes, blocks, routes, and what each one does |
| `screens/values.html` | The Phase 1 page, before the build |
| `screens/map.js` | Draws the map, zooms, and finds what was tapped |
| `screens/map.html` | The Phase 2 page around it, before the build |
| `tests/` | Checks, test runner and last results |

`npm test` runs the engine tests and then the map checks (about a minute). `npm run test:map` runs the map checks alone. `npm run build` rebuilds both pages. Run both, in that order, before saving.

## Choices made while building

- **Dissolved light gas.** 25 kmol/h of methane and ethane (0.75 t/h) enters with the crude, on top of the 12 fractions. Without it the overhead drum makes no off-gas and there is nothing to control pressure with.
- **Exchanger order.** Cold end to hot end: diesel product, kerosene pumparound, residue, then after the desalter residue, diesel pumparound, residue.
- **Column.** Products are split by cut point. The heat balance moves the naphtha cut; draw rates set the others. Draw temperatures use one fitted constant each to meet the design point.
- **Tuned to the design point:** exchanger sizes, condenser size, stripping, draw temperatures.

## The plant map

- **It only reads.** `createMap(eye, ...)` is given one function, `read`. A test fails if the map or its page sends a command. The page itself steps the clock.
- **Tags.** Loops, pumps, exchangers and readings use the engine's tags. New here: equipment without an engine tag (`TK-001`, `D-110`, `F-120`, `T-130`, `T-132`, `V-140`, `X-145`, `E-108`, `E-109`), crude unit pipes `S-01` to `S-46`, refinery units `U-100` to `U-900`, refinery streams `R-01` to `R-18`, products `PR-01` to `PR-05`. Use these in the PFD and P&ID.
- **Added to the engine:** `TI-111` to `TI-116`, the hot stream leaving each exchanger. The engine already worked these out.
- **Assumed, not calculated:** 45 °C after the kerosene and diesel rundown coolers (`E-108`, `E-109`), which the engine does not have. Stripping steam is 300 °C, as in the engine.
- **Grey pipes** have no temperature in the engine. **White pipes** have no flow.
- **Other units** show the crude unit's live flows times the yields in the build plan. They are not simulated.
- **Name.** Decided: the title stays "Refinery plant map". The refinery has no other name, so do not invent one for later screens.

## Known gaps, for Phase 5

- Column flooding: the bottom level stops at 100% and the extra liquid has no effect yet.
- Losing stripping steam cuts overflash but not the diesel rate. The plan expects diesel to fall.
- Losing reflux barely raises the overhead drum level, because the naphtha valve has room to spare. The plan expects the drum to fill.
- Water carry-over from the desalter, and starting up from cold.
