# Core (game logic)

Pure TypeScript, no DOM, no Three.js. Import everything from `src/core/index.ts`.
All numbers live in `balance.ts` (01-gameplay.md Fassung 3, sim_stufe4 fassung(3) + automatic final act + star-6 decay cap).

## State
- `newGame({ seed?, star?: 1..7 | 0 (endless), meta?, flareMode?: "random" | "fixed" }): GameState`
- `GameState` is one plain JSON object. Key fields: `t` (run time incl. absence, s), `phase` 1..5, `E` (J), `M` (t),
  `gen`, `mass` (counts), `F` (all factories), `nF` (bought), `kal`, `owned` (upgrade/project ids), `dial`, `dial2`,
  `queued`, `swarms[]` (`A`, `target`, `rings`, `closed`, `tilts`, `ringTimes`), `finalAct`, `done`, `wrap` (seeds
  frozen at 100 %), `meta` (kept across stars: seeds, cards, achievements, best times, totals), `m` (per-tick readings:
  `P`, `Pgen`, `Pswarm`, `mult`, `massRate`, `sailRate`, `throttled`, `flowE`, `flowM`, `growth`), `events` (queue).
- `star` (`StarDef`): `n`, `look`, `L`, `flux`, `src`, `srcName` (mercury | planet | belt | superEarth | iceGiant | gasGiants), `rules`.

## Time
- `tick(s, dt, { offline?, automation? })`: one fixed step. Online `ONLINE_DT` = 0.1 s.
- `new Stepper().advance(s, ms)`: feeds real ms, runs 100-ms steps, returns interpolation 0..1.
- `startOffline(s, seconds)` -> `OfflineJob` with `step(budgetMs)` (call per frame, ~8 ms), `runAll()`, `summary()`
  (`dE`, `dM`, `dArea`, `factories`, `projects`, `upgrades`, `rings`, `purchases` (buildings), `throttled`, `heldAt11`,
  `seconds`, `requested`, `capped`). The summary comes from state differences; noisy events (purchases, taps) produced
  offline are dropped. Caps at 8 h (24 h with card `longAbsence`), negative time -> 0, fractions of a second kept.
  Offline: no flares (card Flare Catcher: caught at half strength), hold after ring 11, ring 12 frozen.

## Commands (UI changes state only through these)
`buy(s, id, qty | "max")` (building, upgrade or project id), `setDial(s, v)`, `setCompanionDial(s, v)`,
`queue(s, projectId | null)`, `catchFlare(s)`, `tap(s)` (phase 1-2, max 10/s), `prestige(s, card?) -> GameState | null`
(new state for the next star), `arrangeRing(s, ring, tilt, swarm?)`, `noteInput(s)` (call on any input; the final act
needs input in the last 60 s), `setAutomation(s, level 1..4, on)`. All commands except arrangeRing/setAutomation call `noteInput`.

## Helpers for the UI
- Costs: `buildingCost(s, id, k)`, `maxAffordable(s, id)`, `upgradeCost(s, u)`, `projectCost(id)`, `canBuyProject`,
  `currentProject(s)`, `buildingVisible`, `upgradeAvailable`, `payback(s, id)` (s, energy buildings).
- Output: `power(s)`, `powerGen`, `powerSwarm`, `massRate`, `factoryRate`, `effEta`.
- `timeToAfford(s, costE, costM)` (smoothed net inflow, Infinity = never), `goal(s)` (project | ring | finalAct | travel;
  project.needs = "thinFilm", ring.needs = { id: "graphene", cost, seconds } while star 3 waits at the ring-8 lock),
  `ringForecast(s, swarm)` (null + `settling` for 5 min after a dial change), `dialReadings(s)` (`doubling`, `sailRate`,
  `repShare`, `limit` 0.8, `throttled`, `liftShare`), `sourceLeftCoverage(s)`, `sourceUsed(s)`, `ringFill(w)`,
  `coverage(w)`, `totalCoverage(s)`, `nextUpgradeInfo(s)`, `flareVisible`, `flareLeft`, `boostLeft`.
- Prestige: `cardPoints(meta)`, `cardPointsFree(meta)`, `availableCards(meta)`, `speedBonus(refMin, t)`, `CARDS`.
- `sceneView(s, { palette, paper, reducedMotion, quality })` -> `SceneView` (src/render/types.ts).
- Save: `serialize(s)` / `deserialize(text)` (checksum, migrate), `exportText(s)` / `importText(text)` (async, "SS1:" base64 gzip).
- `drainEvents(s)` takes all queued events.

## Automation rules (after the core review, bau/kernkorrektur.md)
- With a queued project (phases 1-4) the automation buys nothing but the project and its prerequisite
  (Thin Film for Mercury). Without a queued project: cheap things only (<= 10 % of the store).
- Star 3 / endless belt: Graphene Foil is bought as soon as ring 8 is reached and it is affordable (also offline,
  also without automation 4). Sails above the lock (and above ring 11 while waiting) are never built, so no material is used.
- Final act: the dial is set to 0 and locked. Card Flare Catcher: flares stay catchable by hand (×7); a flare
  missed for 12 s (or offline) is caught automatically at half strength.

## Ids
Buildings: cell, wing, smallsat, module, mirror, plant, rover, driver, tug, miner, foundry, calib.
Upgrades 1-4: arCoating, multiJunction, drone, diamondDrill, superconductor, stationControl, fab2, fusionDrive, thinFilm, logisticsAI.
Upgrades 5 (in order): fab3, rep2, swarmControl, cells1, rep3, rep4, graphene, fab4, rep5, cells2.
Projects: station, moon, belt, mercury (needs thinFilm). Cards: quickStart, permSwarmControl, flareCatcher, longAbsence,
heirloom, lightFoil, ringMaster, stardust. Achievements: `ACHIEVEMENTS` (43 ids).

## Events (`GameEvent`)
Scene: tap, purchase {building, qty, auto}, milestone {building, n}, factoryMilestone {n}, ringClosed {ring, companion?},
phaseChanged {phase}, flareSpawned, flareCaught {auto}, flareMissed, finalActBegan, starWrapped {seeds, speedBonus}.
UI: upgrade {id, auto}, project {id, auto}, powerMark {id, w}, achievement {id}, hint {id}, throttled {on}, prestige {star}.
Hint ids: tap, drag, flare, queued, mass, factory, dial, throttled, ring1, ring11, prestige (each once).
Automatic purchases have `auto: true`: keep them silent (03 §6.1).

## Tools
- `node --experimental-strip-types tools/balance.ts [star1|stars|profiles|all]`
- `npx vitest run` (unit + golden, ~20 s)
- `python3 tools/reference/targets.py`: golden targets from the corrected reference script
