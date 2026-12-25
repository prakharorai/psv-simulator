# Refinery simulator

An invented 100,000 barrel a day refinery, in plain JavaScript. For training only, never for design.

| Phase | What it adds | Page |
| --- | --- | --- |
| 1. Engine | The crude unit in numbers | `index.html` (built) |
| 2. Plant map | Cutaway crude unit inside a block view of the whole refinery | `map.html` (run `npm run build` to make it) |
| 3. Control room | Unit overview, faceplates, trends, alarm list, event journal, emergency stop, 1× to 600× | `control-room.html` (run `npm run build` to make it) |
| 4. Tour and drawings | 18 missions (levels 1 to 3), a PFD, five P&ID sheets and a stream table, with the map and the control room in the same page | `training.html` (run `npm run build` to make it) |
| 5. Start-up and faults | A start-up from cold (level 5), nine hidden fault drills (level 6), a score with reasons and a timeline after each run | `training.html` |
| 6. Machines and design | Six simulators in a machine room, opened at the plant's live numbers, with sizes sent back. 12 more missions (levels 4 and 7) | `training.html` and `machines/*.html` |
| 7. Treating units | Gas plant, treaters, reformer, hydrogen and sulphur recovery, live beside the crude unit: map, PFD, four P&IDs, control room, seven faults, nine missions and two more machines | `training.html`, the switch at top left |

`map.html`, `control-room.html` and `training.html` are left out of git on purpose: this repository is public and has GitHub Pages turned on, so a built page here would be live on the web.

## Use the engine

```js
import { createPlant } from './engine/plant.js';
const plant = createPlant(basis, tags);   // data/design-basis.json, data/tags.json
plant.start();                            // normal running
plant.step(60);                           // move 60 simulated seconds
plant.read('TC-120');                     // furnace outlet, C
plant.set('TC-120.SP', 365);              // '' if done, or the reason it was refused
plant.startCold();                        // or: empty, 30 C, full of air
plant.fail('stuck-level');                // break something. plant.mend(id) puts it right
plant.events(); plant.harm();             // what happened, and what was damaged
plant.fit('PSV-130', { n: 3, letter: 'R' }); // give equipment another size. '' if fitted, or why not
plant.machine('P-101');                   // its size and everything a simulator needs, live
plant.coldRain(30);                       // 30 minutes of cold rain on the tanks
plant.treating.read('FI-253');            // the treating units: same calls, their own tags
plant.treating.fail('gas-blowby');
```

Control loops take `.SP`, `.MODE` (auto or manual), `.OUT` (valve, manual only) and `.POS`. `TC-120.RAMP` limits how fast its setpoint moves, in °C an hour; `.GOAL` is where it is heading. Pumps take `.RUN`, exchangers `.FOUL`, the condenser `E-107.AVAIL`. All tags are in `data/tags.json`.

## Files

| Path | Holds |
| --- | --- |
| `engine/crude.js` | Properties of the 12 oil fractions, flash, product cuts |
| `engine/units.js` | Exchangers, crude pump, steam and water |
| `engine/controls.js` | Control loops, valves, furnace trip |
| `engine/plant.js` | The flowsheet, time step and tags |
| `engine/sizes.js` | The seven items that can be resized, and what a size does to the plant |
| `engine/faults.js` | The nine faults, the eight kinds of damage, and the moments worth writing down |
| `engine/treating.js` | The treating units: gas plant, three treaters, reformer, hydrogen header, sulphur recovery |
| `engine/treating-faults.js` | Their seven faults |
| `data/*-b.json` | The treating units' own tags, map, drawings, control room, alarms, faults and missions, in the same shape as the crude unit's |
| `screens/guide.js`, `data/guide.json` | The guided path for newcomers |
| `screens/treating.js` | Their overview drawing and key figures, and the live units on the refinery map |
| `data/design-basis.json` | Design basis |
| `data/tags.json` | **The one tag list:** names, explanations, readings and where each is measured |
| `engine/tags.js` | Looks tags up: what a tag is, where it is on the map, what its letters mean |
| `data/plant-map.json` | Where things sit on the map. Places only, no names |
| `data/drawings.json` | Where things sit on the PFD and P&IDs. Places only, no names |
| `data/faults.json` | The drills: goal, what counts as lost, a right response, a wrong one, and the explanation |
| `data/startup.json` | The eight start-up stages and their tasks |
| `data/missions.json` | The missions: prediction, steps, explanation, and how the tests prove each answer |
| `screens/values.html` | The Phase 1 page, before the build |
| `screens/map.js` | Draws the map, zooms, and finds what was tapped |
| `screens/map-page.js`, `map.html` | The map's panel, search and key figures, and the Phase 2 page around it |
| `screens/drawings.js`, `.css`, `.html` | Draws the sheets as SVG, and the viewer around them |
| `screens/missions.js` | The mission rules (`createRun`) and the panel (`startMissions`) |
| `screens/machine-room.js`, `.html` | The machine room: the list, the frame a simulator runs in, and sending sizes back |
| `machines/manifest.mjs` | The six simulators: where each comes from, and the few changes made to its copy |
| `machines/bridge.js` | Runs inside each simulator: hands it the plant's numbers, reports the size chosen |
| `machines/pump.js` and five more | One small file for each simulator, turning it into that piece of the plant |
| `screens/drills.js`, `startup.js` | The rules and scores of levels 6 and 5. They only read the plant |
| `screens/drill-panel.js` | The panel for both |
| `screens/debrief.js` | The score, trends and timeline after a run |
| `screens/training.html` | The training page that joins every screen to one plant, before the build |
| `engine/alarms.js` | The alarm system: delays, deadbands, acknowledgement, flood count, event journal |
| `data/alarms.json` | 64 alarms, each with a priority, what it means and what to do |
| `data/control-room.json` | Bar ranges, key indicators, and trend groups for the control room |
| `screens/trends.js` | Trend recorder (2 h by the second, 2 days by the minute) and strip-chart drawing |
| `screens/control-room.js`, `.html` | The control room page, before the build |
| `tests/` | Checks, test runner and last results. `steps.js` and `loops.mjs` are the setpoint step tests |

`npm test` runs everything (about twenty minutes): engine, equipment sizes, tag list, map, missions, loop steps, control room, faults, start-up, the treating units, then it builds the pages and tests the simulators and `training.html` in a real browser. `test:treating` runs the new units alone, and `test:treating-page` their simulators and pages. `npm run test:sizes`, `test:machines`, `test:tags`, `test:map`, `test:missions`, `test:loops`, `test:room`, `test:faults`, `test:startup` and `test:page` run one set alone. The browser test needs Playwright with Chromium and says SKIPPED without it. Run `npm test` before saving.

## Choices made while building

- **Dissolved light gas.** 25 kmol/h of methane and ethane (0.75 t/h) enters with the crude, on top of the 12 fractions. Without it the overhead drum makes no off-gas and there is nothing to control pressure with.
- **Exchanger order.** Cold end to hot end: diesel product, kerosene pumparound, residue, then after the desalter residue, diesel pumparound, residue.
- **Column.** Products are split by cut point. The heat balance moves the naphtha cut; draw rates set the others. Draw temperatures use one fitted constant each to meet the design point.
- **Tuned to the design point:** exchanger sizes, condenser size, stripping, draw temperatures.

## The plant map

- **It only reads.** `createMap(eye, ...)` is given one function, `read`. A test fails if the map or its page sends a command. The page itself steps the clock.
- **Tags.** Loops, pumps, exchangers and readings use the engine's tags. Added in Phase 2: equipment without an engine tag (`TK-001`, `D-110`, `F-120`, `T-130`, `T-132`, `V-140`, `X-145`, `E-108`, `E-109`), crude unit pipes `S-01` to `S-46`, refinery units `U-100` to `U-900`, refinery streams `R-01` to `R-18`, products `PR-01` to `PR-05`.
- **Added to the engine:** `TI-111` to `TI-116`, the hot stream leaving each exchanger. The engine already worked these out.
- **Assumed, not calculated:** 45 °C after the kerosene and diesel rundown coolers (`E-108`, `E-109`), which the engine does not have. Stripping steam is 300 °C, as in the engine.
- **Grey pipes** have no temperature in the engine. **White pipes** have no flow.
- **Other units** show the crude unit's live flows times the yields in the build plan. They are not simulated.
- **Name.** Decided: the title stays "Refinery plant map". The refinery has no other name, so do not invent one for later screens.

## The control room

- **Grey screens.** Everything is grey. Colour appears only for something wrong: alarm icons, a trace past its alarm limit, the trip text, the flood and stop bands, a failed test. A test scans the page and fails on any other colour.
- **Alarm priorities.** 1 High (red square, act within minutes), 2 Medium (orange triangle, about 15 minutes), 3 Low (yellow diamond, this shift). Shape and number as well as colour. Blinking means not yet acknowledged; hollow means cleared but not acknowledged.
- **Flood.** More than 10 alarms raised in 10 simulated minutes. It ends when the count falls back to 10. An emergency stop or instrument air failure floods; one pump trip does not.
- **Only commands.** The page changes the plant only through `plant.set`, in one place, and breaks it only through the trainer's fault buttons. Both are written to the event journal with the plant time, refusals too. The drills build their timeline from it.
- **Added to the engine:** `plant.loop(id)` gives a loop's range, tuning and fail position, read only, for the faceplates.
- **Retuned in this phase,** after the step tests: FC-101 gain 0.4 → 2 and reset 12 → 8 s (it took 6 minutes for a 10 m³/h step); TC-130 reset 1200 → 600 s (77 minutes to settle, now 22); LC-110 gain 1.5 → 8 and reset 900 → 1500 s (it was still swinging after 3 hours). All Phase 1 tests still pass.
- **Crude feed tops out near 715 m³/h** with FC-101 wide open: the charge pump's limit. The large FC-101 step is +40 m³/h for that reason. A high-feed alarm at 720 m³/h says so.
- **Break something** holds the nine faults, unscored, for a trainer. It is hidden while a drill or a start-up is running.

## One tag list

- **`data/tags.json` is the only place a tag is named or explained.** The map and the drawings hold places, and look everything else up. To add a tag, add it there first; the tests then fail until it is on the map, on a P&ID and in the control room.
- **204 crude unit tags** must be on all three. Thirty more (`U-200` to `PR-05`, `R-01` to `R-18`) belong to the rest of the refinery and are on the map only. `TIME` and `MB-100` belong to the simulator.
- **"On the map"** means the tag opens an item there. A reading opens the pipe or equipment where it is measured (`at` in the list), with its row marked. **"In the control room"** means it opens a plate with a live value. Not every tag is drawn on the overview; all are under "Find a tag".
- **New in Phase 4:** a transmitter and a valve for each loop, so `FC-101` is measured by `FT-101` and moves `FV-101`. The engine still knows the loop as `FC-101`.
- **Corrected:** the control room called the overhead drum `D-140`. It is `V-140` everywhere now.

## The drawings

- **PFD.** Drawn from the map's own coordinates, so the two cannot disagree. It leaves out transmitters and single readings, as real PFDs do.
- **P&ID.** Five sheets, laid out by hand in `data/drawings.json`. Tests check that each pipe joins the same equipment as on the map, each reading taps where the list says, and each off-page arrow has a partner.
- **FO and FC** come from the engine's own valve fail positions.
- **Left off on purpose:** line sizes, bypasses, drains, vents, the standbys of pumps other than P-101 and P-102, and interlocks other than the furnace trip.
- **Not standard:** `Q` is used for heat and `V` in `VI-120` for share boiled. The Symbols sheet says so.

## The missions

- **Predict, try, explain.** Nothing can be tried until a prediction is locked in. Wrong options each say why they are wrong. One point for the prediction, one for finishing without "Show me".
- **Level 3 puts the plant back to normal running first,** then watches. Changing a second thing stops the mission until it is put back. The before and after figures are measured, not written in.
- **Every answer that depends on the plant is proved in the engine** by `tests/missions.mjs`: `check` says how, and `expect` says which way each reading must move. If the engine is retuned and an answer changes, the test fails.
- **Progress** is kept in the browser (`crude-unit-missions` in localStorage). Keep the mission ids when editing.
- **One page, one plant.** Each screen sits in its own shadow root so that styles cannot mix. `build.mjs` turns their window-size rules into box-size rules.
- **Also fixed here:** the control room refused setpoints between its button steps (143 t/h of diesel, for example), and on a phone a tall faceplate ran off the top.

## The machine room

- **Seven items, six simulators.** Pump `P-101`, compressor `C-101`, exchanger `E-101`, relief valves `PSV-130`, breather valves `BV-163`, and pipes `S-02` and `S-11` in the line sizing simulator.
- **Live numbers in.** A simulator opens in a frame with the plant's flow, pressure, temperature, fluid and fitted size. The bar above it shows plant and simulator side by side. `tests/machines.mjs` fails if they disagree, as built, at another feed rate, or with other sizes fitted.
- **Sizes out.** "Send to the plant" calls `plant.fit`, which checks the size. The page listens only to the frame it opened, and the frames are sandboxed.
- **The simulators are copies.** Your originals are never edited. `build.mjs` copies each one, makes the changes listed in `machines/manifest.mjs`, and stops if one no longer fits.
- **Where the sources are.** Pump, exchanger, PSV and line sizing are in `machines/src/`, copied from your artifacts. They end in `.html.txt` so that GitHub Pages does not serve them as live pages; the build reads them as they are. The compressor and breather valve come from `../compressor` and `../breather-valve`. If you update an artifact, save its new HTML over the copy, check the changes in `machines/manifest.mjs` still fit, and update its `sha256` there. If a source is missing, the build says SKIPPED and everything else still works.
- **Publishing.** The page needs its simulators beside it: `start.html` as `index.html`, and `machines/*.html` in a `machines` folder.

### What a size does in the plant

- **As built changes nothing.** `tests/sizes.mjs` checks every reading to the last digit. Starting the plant, a mission or a drill puts every size back.
- **Two new kinds of damage.** The column goes past its test pressure (4.55 barg for 5 seconds), or the diesel tank is sucked in (10 mbar of vacuum).
- **New tags.** `BV-163`, the breather valves, and `PI-163`, the diesel tank's pressure, with an alarm.
- **Compressor.** It now takes more gas when its suction pressure rises, up to 1.6 times design. Below design pressure the built one is held at its design rate, because speed control is not modelled. This also changed Phase 5 a little: with nobody acting on a lost condenser, 14 alarms come in instead of 13. No drill's grade or score changed.
- **Relief valves.** Four T valves are 67,096 mm² by the API letters. The plant's relief rate was already set in Phase 1, and it comes out about 14% below what the API formula gives for that area.
- **Only E-101** can be resized. The other exchangers are several shells each, and the simulator rates one.
- **Swaps are instant.** A real plant would shut down first. The page says so.

## Levels 4 and 7

- **Level 4** opens a machine, changes the plant, and opens it again. **Level 7** starts with a wrong size or a new demand. The learner sizes the item, sends it, and the plant is tested with it: fans stopped, feed raised, a 40 °C day, or cold rain.
- **A design is judged by what the plant did,** against limits in `data/missions.json`. Too small fails with the real damage. Too big works, but is named as oversized. Relief valves that hold only because other equipment helped are turned down too.
- **Hands off.** A test does not count if anything is changed by hand while it runs.
- **Second point in level 7:** the right size on the first try, without the hint.

## The faults and the start-up

- **A fault breaks equipment and nothing else.** It stops a pump, blocks a pipe, drops a valve, sticks or drifts a meter, or lets dirt build up. A test fails if a fault writes a reading. Everything after that is the engine.
- **Every fault is played four ways** by `tests/faults.mjs`: nobody acts, the right moves, the same moves ten minutes late, and a believable wrong move. The results are kept in `tests/fault-results.json`, and the debrief shows them beside the learner's run.
- **Three endings.** Saved: every goal reading held for its time. Lost: something was damaged, or too much off-spec product reached a tank. In between: shut down safely, or held but not put right.
- **Score, out of 10.** Nothing damaged 4, plant back in hand 3, fault named 2, tanks kept clean 1. Each line says what was measured.
- **Drill numbers hide the fault** until it has been played once. The fault comes at a random moment, 1 to 4 minutes in. The clock drops to 1× at the first alarm and at every high-priority one.
- **Alarms in a cold unit** are not armed until their reading has been normal once (`alarms.armLater`). Without that, the start-up begins in a flood.
- **Progress** is kept in the browser as `crude-unit-drills`. Keep the fault ids when editing.

### Added to the engine

- **Tube metal and coke.** `TI-121`. Coke forms above 492 °C and faster when oil stands still. More than 1 mm counts as damage. The emergency stop also blows the tubes clear with steam; a plain trip does not.
- **Limits that were missing.** Burners 75 MW of fuel, naphtha pump 125 t/h. The last 19 t/h of overflash is kept on the trays, so losing steam or drawing too much kerosene now costs diesel.
- **Flooding.** Above 115% the column bottom floods: pressure rises and residue is carried into the diesel. At 170% the lower trays are damaged. `LG-134` is a second level instrument that tells the truth.
- **Water.** From the desalter above 88% level, or boiling out of a cold unit. More than 10 t/h for 45 seconds lifts the trays.
- **Quality.** `AI-162` kerosene freezing point (limit -47 °C, as for Jet A-1), `AI-163` residue in diesel, `AI-164` residue flash point. Rough correlations.
- **Things to act with.** Standby pumps `P-101B` and `P-102B`, a steam bypass on `FC-136`, exchanger cleaning (six hours out of service), slop or tank `HS-160`, circulation `HS-150`, and steam, fuel gas, cooling water and the flare.

### Different from the build plan

- **Condenser fans start in stage 4, not stage 6.** The water boiled out while heating needs somewhere to condense. With the fans off, the relief valves lift.
- **Fouling is squeezed** from months into hours.
- **Only P-101 and P-102 have standbys.**

### Simplified

- While circulating, the oil going round is treated as fresh crude. Mass balances; its composition is not tracked.
- Trays drying out, damaged trays and quality are simple rules, not tray-by-tray results. All damage limits are plain training values. Have a process engineer review them with the design basis.
- A 10-minute loss of crude flow now cokes the tubes, so the Phase 1 restart test uses 3 minutes instead of 10.

## The guided path

- **Why.** The page showed everything at once, and a newcomer could not tell where to begin. The guided path shows one next step and only what that step needs. No lesson, rule or test was removed.
- **`start.html` is the page to publish,** as `index.html`. It is `training.html` opening on the guided path. The choice between the path and everything is kept in the browser as `training-guide`.
- **`data/guide.json`** holds the order, and for each lesson what it teaches, the words it needs, what to remember, and the items that light up. `screens/guide.js` decides what is on show.
- **Hidden in a lesson:** menus, area switch, clock, key figures, alarm summary, manual mode. A drill or the start-up shows the whole control room. The clock runs fast by itself while a lesson waits.
- **`tests/guide.mjs`** plays the 18 basic lessons one after another on a computer and a phone, using only what is on show.

## The treating units

- **Finish test.** `tests/treating.mjs` starts from normal running, raises `TC-240` to take the diesel from 500 ppm of sulphur towards 10, and checks that a surplus of 0.57 t/h of hydrogen becomes a shortage of 0.54.
- **One plant, two areas.** `plant.treating` answers the same calls as `plant`, with its own tags, alarms, console, drawings, missions and drills. Each area has its own alarm list and emergency stop, as two consoles would. The other area's alarms show as a number on the switch.
- **It only listens to the crude unit.** Naphtha, kerosene and diesel arrive live. Nothing goes back, so every crude unit reading, test and score is the same as before. A test checks this to the last digit with the treating units in trouble.
- **Hydrogen ties them together.** The reformer makes it, three treaters take it, and what is left goes to fuel gas through `PV-250`. When the header runs short the diesel treater loses pressure first.
- **Faults and missions** were picked from a list before building. The amine pump trip was left out.
- **Same rules as before.** Every tag in `data/tags-b.json` is on the map, a P&ID and in the control room. Each fault is played four ways. Every mission answer is proved in the engine.
- **Two more machines.** `C-250`, the hydrogen compressor, runs in the compressor simulator, and `PSV-240`, the stripper's relief valve, in the PSV simulator. Their files are `machines/hydrogen-compressor.js` and `machines/blowby-psv.js`.
- **Progress** is kept as `treating-missions` and `treating-drills`.

### Simplified in the treating units

- **Tanks still count the full make.** `TK-161` to `TK-163` take the crude unit's whole naphtha, kerosene and diesel, as in Phase 1, although most of it now goes on to the treaters.
- **Steady feed quality.** Sulphur in each feed is fixed: 300 ppm naphtha, 1,500 kerosene, 9,000 diesel.
- **Pumps stop at 1.25 times their rating,** so a crude unit upset cannot push an impossible flow through a reactor.
- **`TC-240` walks its setpoint** at no more than 60 °C an hour. A jump can start a runaway, in the model and in a real unit.
- **No start-up.** The treating units wait, parked, while the crude unit starts from cold. Level 5 is for the crude unit only.
- **Not drawn:** the diesel treater's recycle gas compressor and final cooler, the amine columns (one symbol for two), and the second cylinder of `C-250`. The simulator shows the first of two.
- **Catalyst life is squeezed.** Coke and sulphur poisoning act in hours so that a drill can show them.
- **All limits are training values:** runaway rate, coke, poison, permit limit for sulphur dioxide. Have a process engineer review them with the design basis.
