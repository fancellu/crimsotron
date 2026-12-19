# Code Review: Audio Jank, GC Pressure and Frame Pacing

**Scope:** a static read of `src/` (about 13k lines) at commit `8cf11c1`, focused on audio glitches, garbage-collector (GC) pressure and other causes of main-thread jank.

**Caveat:** nothing here was profiled. The rates quoted are estimates worked out from the code (60 Hz sim, entity caps in `GameSim.ts`: 120 enemies, 360 projectiles, 40 hazards). To confirm the top items, record a Chrome DevTools Performance trace with *Memory* enabled during a late-sector fight using Dragonbreath or Napalm against a large wave.

---

## Summary

The foundations are good:
- a fixed-timestep, deterministic sim with no DOM dependencies
- audio scheduled on the hardware clock
- per-event SFX cooldowns and voice caps
- nodes disconnected on `ended`
- reused `Float32Array`s for uniforms
- pixel sprites baked up front

Most of the problems come from **amplification**: one sim event fans out into work in the renderer, the audio engine and the DOM. A few per-frame paths also rebuild things that have not changed.

| # | Status | Severity | Area | Finding | Effort |
|---|---|---|---|---|---|
| 1 | [x] | **High** | Sim → Render → Audio | Damage-over-time ticks emit a `hit` event **every sim step** per afflicted enemy, which floods particles, allocations and the SFX cooldown | S |
| 2 | [x] | **High** | Audio | The 20-voice SFX cap fills with explosion tails and pre-reserved arpeggio notes. Gunfire drops out, and boss-kill, game-over and victory stingers get cut short | M |
| 3 | [x] | **High** | DOM | The HUD rebuilds `innerHTML` every frame (buffs, end stats) and on every shot (weapon rack). `MenuNavigator` forces a layout every frame on menus | M |
| 4 | [x] | Medium | Audio | The music scheduler runs on `requestAnimationFrame` (rAF) with 110 ms lookahead: a main-thread stall makes notes late or clipped, music goes silent on the perk screen, and there is no visibility handling | S |
| 5 | [x] | Medium | Audio / GC | 2–5 new AudioNodes per SFX (estimated 300+ nodes/s at peak). Audio-graph churn and GC on both threads | M |
| 6 | [x] | Medium | Render | Floating combat texts are uncapped. One big AoE on a crowd spawns about 100 `fillText` + font-parse calls per frame | S |
| 7 | [x] | Medium | Sim / GC | Each projectile costs 3 allocations, objects come in inconsistent shapes, nothing is pooled, and enemy collision checks are O(P×E) | M |
| 8 | [x] | Medium | Render / GC | About 60–100 short-lived allocations per frame in `CanvasScene.render` and `WebGLRenderer.render` | S |
| 9 | [x] | Medium | Frame pacing | A 60 Hz sim with no render interpolation judders on 120/144 Hz displays | M |
| 10 | [x] | Low | Audio | Gamepad-only players can never unlock audio, and iOS `interrupted` state is never resumed | S |
| 11 | [x] | Low | Sim | Projectile arrays are mutated or replaced mid-iteration, so projectiles get skipped or double-stepped | S |
| 12 | [x] | Low | Misc | O(n) `splice`/`shift` removals, `[...enemies]` copies, undebounced resize, chained hitstop | S |

---

## 1. [x] DoT ticks flood the event pipeline (High)

**Where:**
- Emitters, every 1/60 s per afflicted enemy: burn and poison in [src/sim/GameSim.ts:2423-2434](src/sim/GameSim.ts#L2423-L2434), plague in [src/sim/GameSim.ts:2449-2452](src/sim/GameSim.ts#L2449-L2452). Each calls `damageEnemy`, which always emits `hit` ([src/sim/GameSim.ts:2219-2227](src/sim/GameSim.ts#L2219-L2227)).
- Renderer: every `hit` spawns 3 particles ([src/render/CanvasScene.ts:149-151](src/render/CanvasScene.ts#L149-L151)). At the 260 cap, `spawnBurst` evicts with `particles.shift()`, an O(n) memmove per particle ([src/render/CanvasScene.ts:363](src/render/CanvasScene.ts#L363)).
- Audio: `canTrigger('hit')` runs **before** the switch, so a non-crit `hit` that makes no sound still consumes the 55 ms `hit` cooldown ([src/audio/SynthAudio.ts:158-173](src/audio/SynthAudio.ts#L158-L173)).

**Impact:** 30 burning enemies (normal with Dragonbreath or Napalm) produce about 1,800 `hit` objects/s and **5,400 particle objects/s**, before counting poison or plague stacking on the same enemies. This is likely the largest single source of young-generation GC in the game. It also:
- keeps the particle pool saturated, so kill and explosion bursts get evicted almost immediately
- silences crit "tinks": hazard ticks run before projectile updates in `step()`, so a DoT `hit` takes the cooldown slot first.

**Fix:**
- Add `isDot: boolean` to the `hit` event. In `CanvasScene`, spawn at most 1 particle per DoT hit, with low probability or rate-limited per enemy. Or skip DoT hits there and render a burn or poison aura instead.
- Better still, have the sim accumulate DoT damage per enemy and emit one `hit` every about 0.25 s. Events are output-only, so sim determinism is unchanged. Check `tests/` and `Invariants.ts` for anything that counts hits.
- In `SynthAudio.handleEvents`, drop silent events before the cooldown check: `if (ev.type === 'hit' && !ev.isCrit) continue;`. More generally, only call `canTrigger` for events that actually produce sound.

## 2. [x] The SFX voice budget starves under load (High)

**Where:**
- [src/audio/SynthAudio.ts:43](src/audio/SynthAudio.ts#L43) (`maxVoices = 20`)
- [src/audio/SynthAudio.ts:115-120](src/audio/SynthAudio.ts#L115-L120) (critical headroom is only +4)
- [src/audio/SynthAudio.ts:344-370](src/audio/SynthAudio.ts#L344-L370) (arpeggio)
- [src/audio/SynthAudio.ts:417-429](src/audio/SynthAudio.ts#L417-L429) (explosion)

**Problems:**
- **Explosions take 2 voices for up to 0.55 s.** The cooldown allows one every 55 ms, so sustained Napalm, toxic-blast or electrode chains can take about 20 voices on their own. Fire, kill and pickup sounds then fail `reserveVoice` and are **silently dropped**: the player's gun goes quiet in exactly the fights where feedback matters most.
- **Arpeggios reserve every note up front**, including notes scheduled up to 0.6 s in the future. The victory stinger holds 7 voices from the first note.
- **Critical cues exceed the headroom.** A boss kill needs 8 voices (explosion 2 plus a 6-note arpeggio), victory needs 7, and game-over and level-clear need 5 each. With the mix at 20, only 4 get through. Boss-death and game-over stingers are truncated because they fire during the busiest moments.
- Dropping the *newest* sound is the most audible policy for a shooter: the attack transient the player is waiting for is what gets lost.

**Fix:**
- **Play an arpeggio as one voice:** a single oscillator plus a single gain, with `frequency.setValueAtTime` steps and retriggered gain envelopes. That takes it from 2N nodes and N voices to 2 nodes and 1 voice.
- **Budget per category**, for example: explosions ≤ 4 concurrent, fire ≤ 6, pickups and UI ≤ 4. Steal the *oldest* voice in a category with a 5–10 ms gain ramp, which is click-free.
- Let critical cues bypass the cap entirely. There are few of them and they are rate-limited by game state.

## 3. [x] Per-frame DOM churn and forced layout (High)

**Where:** `hud.update()` runs every frame ([src/main.ts:479](src/main.ts#L479)).

| Code | Problem |
|---|---|
| [src/ui/HudController.ts:544-554](src/ui/HudController.ts#L544-L554) | `buffsEl.innerHTML = …` **every frame, unconditionally**: string building, an HTML parse, and new `<span>` nodes whenever any buff is active |
| [src/ui/HudController.ts:591-649](src/ui/HudController.ts#L591-L649) | On victory/game-over, `endStats.innerHTML`, `endTitle.className`, `Object.values(...).reduce` and `toLocaleString` are rebuilt **every frame** for as long as the screen is open |
| [src/ui/HudController.ts:708-754](src/ui/HudController.ts#L708-L754) | The weapon-rack signature includes `clip` and `reloadTimer*20`, so the **whole rack is re-parsed and its 3 listeners re-bound on every shot** and every 50 ms while reloading. An SMG or minigun triggers about 10–20 full rebuilds/s, and the signature string is rebuilt every frame either way |
| [src/ui/HudController.ts:680-685](src/ui/HudController.ts#L680-L685) | `Object.entries` + `filter` + `map` + `join` every frame, just to compute a signature that rarely changes |
| [src/ui/HudController.ts:482-541](src/ui/HudController.ts#L482-L541) | About 12 unconditional `textContent` and `style.width` writes per frame, including `p.score.toLocaleString()` |
| [src/ui/MenuNavigator.ts:106-118](src/ui/MenuNavigator.ts#L106-L118), [src/ui/MenuNavigator.ts:131-137](src/ui/MenuNavigator.ts#L131-L137) | Every frame on any non-`playing` screen (including the title screen with the attract-mode bot running): `querySelectorAll` plus `el.offsetParent` per item. `offsetParent` **forces a synchronous style and layout pass**, and because the HUD has just written to the DOM in the same frame, that is a forced layout every frame. It also builds a signature from `textContent.slice` and allocates `items` objects |

**Fix:**
- Build static DOM once and keep element references. Write only when a value changes (cache the last string or number per field).
- Buffs: 8 persistent spans toggled with `hidden`. Update `textContent` only when the `toFixed(1)` string changes.
- Weapon rack: 3 persistent slot elements. Update the ammo bar (prefer `transform: scaleX()` to `width`, which avoids layout) and the ammo text.
- End screen: render once on screen entry, by tracking the previous `screen`.
- `MenuNavigator`: re-query items only when the overlay changes or the HUD bumps a "menu content version". Replace the `offsetParent` check with class-based visibility, which needs no layout.
- Have the sim expose dirty counters (`perksVersion`, `slotsVersion`) rather than rebuilding signature strings.

## 4. [x] The music scheduler is tied to rAF (Medium)

**Where:** [src/audio/MusicSequencer.ts:35-55](src/audio/MusicSequencer.ts#L35-L55), called from [src/main.ts:463-465](src/main.ts#L463-L465).

**Problems:**
- **Lookahead is 110 ms and the scheduler only runs inside rAF.** Any main-thread stall over about 100 ms means the next 16th note is scheduled in the past. Possible causes are a major GC, a level reset redrawing the 1280×840 terrain, or a burst of DOM work (see #3). A late note then plays immediately (a flam), or partly or completely silent because its envelope ramp has already elapsed. A stall over about 230 ms trips the `now - 0.12` resync, which restarts the groove off-grid.
- **Music stops on the perk screen.** `update()` only runs when `screen === 'playing'`, but `setPlaying` stays `true`, so the music cuts out without the deliberate stop used for pause. If that is intended, call `setPlaying(false)` explicitly, as pause does. If not, also call `update()` while `screen === 'perk'`.
- **No `visibilitychange` handling anywhere.** In a hidden tab, rAF stops but the `AudioContext` and its compressor keep running, which wastes CPU and battery.
- `setPlaying(false)` does not silence notes that are already scheduled (up to 110 ms ahead). This becomes more noticeable if the lookahead is raised.

**Fix:**
- Drive `MusicSequencer.update` from a `setInterval(…, 25)` timer, decoupled from rAF and the frame budget. Raise the lookahead to about 0.2 s and loop `while (nextNoteTime < now + lookahead)`, with a sanity cap of about 8 steps rather than 2. Tempo and boss changes still apply within one lookahead window.
- Route music through a per-session gain node and ramp it to 0 on pause or stop.
- On `document.hidden`, `ctx.suspend()`; on visible, `resume()` if it was running before.

## 5. [x] AudioNode churn per SFX (Medium)

**Where:** `playTone`, `playNoise`, `playArpeggio` and `playLlamaBleat` in [src/audio/SynthAudio.ts:286-482](src/audio/SynthAudio.ts#L286-L482).

Every sound builds a fresh graph: an oscillator or buffer source, a `GainNode`, often a `BiquadFilterNode`, an `onended` closure and a node array. A bullet shot costs 5 nodes and a kill pop 5. Estimated peak churn:

| Source | Nodes/s |
|---|---|
| Fire (capped at 22/s) | about 110 |
| Kills | about 100 |
| Explosions | about 90 |
| Boss music | about 55 |
| **Total** | **300–400** |

Each node is a JS wrapper plus a native audio-thread handler. Chrome tears these down via deferred tasks that contend for the audio graph lock, which is a known source of crackle on low-end devices under heavy node churn.

**Fix (largest win):** pre-render the SFX. At `unlock()`, render each sound variant once with an `OfflineAudioContext` into an `AudioBuffer`: fire for each damage type, pop, explosion S/M/L, zap, dash, reload and so on. Playback is then **1 `AudioBufferSourceNode`** into a pooled per-voice `GainNode`, with jitter via `playbackRate` or `detune`. Benefits:
- 3–5× fewer nodes
- no per-voice oscillators or biquads for the audio thread to render
- the pooled gains give voice stealing (#2) almost for free

## 6. [x] Uncapped floating texts (Medium)

**Where:** [src/render/CanvasScene.ts:152-163](src/render/CanvasScene.ts#L152-L163) and the draw loop at [src/render/CanvasScene.ts:1028-1042](src/render/CanvasScene.ts#L1028-L1042).

Particles are capped at 260, but `texts` has no cap. Any `hit` of 30 or more damage spawns one, so a toxic blast, Napalm burst, volatile toss or nuke on a 100-enemy crowd adds about 100 texts at once. Each one costs `save()`, a template-literal `font` assignment (CSS font parse), 2× `fillText` and `restore()` every frame for 0.48 s. That produces a frame spike at the climactic moment.

**Fix:**
- Cap the list at about 40 with oldest-first eviction, and merge same-frame hits on the same target.
- Cache the font strings: there are only about 8 distinct `scale` values.
- Ideally, draw numbers from a pre-rendered digit atlas with `drawImage`.

## 7. [x] Projectile allocation and object shapes (Medium)

**Where:**
- [src/sim/GameSim.ts:1241-1251](src/sim/GameSim.ts#L1241-L1251) (`spawnProjectile`)
- [src/sim/GameSim.ts:1038-1078](src/sim/GameSim.ts#L1038-L1078) (player fire)
- [src/sim/GameSim.ts:2012-2031](src/sim/GameSim.ts#L2012-L2031) (splitter children)

**Problems:**
- **Three allocations per projectile:** the spec literal, the `{ ...spec, id }` copy, and a `hitIds: []` array. Scattergun and Vulcan generate these at a high rate.
- **Inconsistent hidden classes.** Player shots set every optional key (`explodeRadius: undefined`, …), while splitter children and enemy shots omit different subsets. Objects with several shapes then flow through `updateProjectiles` and the projectile draw loop, the two hottest loops in the game, making property access polymorphic or megamorphic.
- **Collision is brute force:** up to 360 projectiles × 120 enemies, plus `hitIds.includes`. That is about 2.6M distance checks per second at the caps. Separation, hazards, chain lightning, homing and auras are all linear scans as well.

**Fix:**
- Use one `createProjectile()` factory that initialises **every** field in a fixed order.
- Keep a free-list pool and reuse `hitIds` with `length = 0`.
- Add a uniform spatial grid of enemies, rebuilt once per step with cells of about 64 px, and share it across collision, separation and AoE queries. Pooling cannot change sim results, but the grid can change iteration order, so re-baseline the balance tests afterwards.

## 8. [x] Per-frame allocations in rendering (Medium)

**`CanvasScene.render`:**
- new closures every frame: `toScreenX`, `toScreenY` and `addLight` ([src/render/CanvasScene.ts:447-471](src/render/CanvasScene.ts#L447-L471)), plus `drawArc` per lightning arc ([src/render/CanvasScene.ts:965](src/render/CanvasScene.ts#L965))
- a new `lights` array and up to 16 light objects; `hexToRgb01` runs a `replace()` and returns a new tuple per light ([src/render/CanvasScene.ts:48-52](src/render/CanvasScene.ts#L48-L52))
- a new `shockwaves` array and objects ([src/render/CanvasScene.ts:1002-1025](src/render/CanvasScene.ts#L1002-L1025))
- `setLineDash([4, 3])` allocates per telegraphing enemy ([src/render/CanvasScene.ts:629](src/render/CanvasScene.ts#L629))
- many `save()`/`restore()` pairs only to reset `globalAlpha`

**`WebGLRenderer.render`:**
- about 20 `gl.getUniformLocation` calls per frame ([src/render/WebGLRenderer.ts:193-278](src/render/WebGLRenderer.ts#L193-L278)). Each returns a new wrapper object and does a name lookup. Cache them once in `initGL`.
- `texImage2D` re-specifies both textures every frame with `UNPACK_FLIP_Y_WEBGL` on ([src/render/WebGLRenderer.ts:136](src/render/WebGLRenderer.ts#L136), [src/render/WebGLRenderer.ts:181-187](src/render/WebGLRenderer.ts#L181-L187)). Allocate once (or on resize) with `texStorage2D` and upload with `texSubImage2D`. Do the flip in the vertex shader rather than with the unpack flag, which can force a slower upload path on some browsers. The light and shockwave `uvY = 1 - …` math must stay consistent with the flip.

**Fix:**
- Hoist the camera origin into fields and turn the closures into methods.
- Preallocate 16 light and 8 shockwave structs and pass them with a count, or write straight into the existing `Float32Array`s.
- Memoise hex → RGB in a `Map`.
- Use a constant dash array.

## 9. [x] No render interpolation (Medium, visual jank)

**Where:** [src/main.ts:368-461](src/main.ts#L368-L461).

The sim steps at exactly 60 Hz and renders the latest state, while the camera eases at display rate.
- On 120/144 Hz monitors, frames alternate between 0 and 1 sim steps, so sprites move in visible steps against a smooth camera.
- On 75 or 50 Hz displays, the step cadence is irregular.

This reads as stutter even at a perfect frame rate.

**Fix:** store `prevX`/`prevY` per entity at the start of each `step()`, then render `lerp(prev, cur, accumulator / FIXED_DT)`. The player, camera, enemies and projectiles cover nearly all of the visible benefit.

## 10. [x] Audio unlock edge cases (Low)

- **Gamepad-only players get no audio.** Gamepad API input is not a user activation in current browsers, and `MenuNavigator`'s `focused.click()` is synthetic (untrusted). So `audio.unlock()` called from gamepad polling ([src/input/InputManager.ts:473-476](src/input/InputManager.ts#L473-L476)) or from a navigated button creates a context that stays `suspended`. Show a "press any key / click to enable sound" hint when `ctx.state !== 'running'` and the active device is the gamepad.
- **iOS `interrupted` state is never handled.** `unlock()` only resumes when the state is `'suspended'` ([src/audio/SynthAudio.ts:46-49](src/audio/SynthAudio.ts#L46-L49)). Safari can leave a context `'interrupted'` after a call or a lock, and `handleEvents` and the sequencer then stay silent. Resume whenever `state !== 'running'`, and listen for `statechange`.

## 11. [x] Mid-iteration mutation of `projectiles` (Low, correctness)

`updateProjectiles` iterates by index ([src/sim/GameSim.ts:1858](src/sim/GameSim.ts#L1858)), but code it calls can change the array underneath it:
- **EMP shockwaves replace the array** (`this.projectiles = this.projectiles.filter(...)`, [src/sim/GameSim.ts:1302-1305](src/sim/GameSim.ts#L1302-L1305)) when an EMP orb or storm orb detonates. Indices then point into the compacted array, and some projectiles are skipped or stepped twice that tick.
- **Eviction at the cap** (`splice(idx, 1)` of the oldest enemy bullet, [src/sim/GameSim.ts:1244-1245](src/sim/GameSim.ts#L1244-L1245)) shifts the current projectile down one slot when a splitter spawns children, so it is processed again.

The result is still deterministic, but it is a latent bug. Fix it by marking projectiles dead during the loop and compacting once at the end of `updateProjectiles` (which also fixes #12's `splice` cost). Apply the same pattern to `enemies`, `pickups`, `particles` and `texts`.

## 12. [x] Smaller items (Low)

- **O(n) removals:** `splice(i, 1)` in every update loop, plus `particles.shift()` and `hazards.shift()`. Use swap-and-pop where order does not matter, or mark-and-compact. In the sim, either one changes iteration order, so re-baseline the balance bot.
- **Full enemy-array copies** (`[...this.enemies]`) in the radioactive aura (every 0.33 s), every storm-orb zap (every 0.22 s per orb), volatile toss and sector clear ([src/sim/GameSim.ts:1653](src/sim/GameSim.ts#L1653), [src/sim/GameSim.ts:2063](src/sim/GameSim.ts#L2063), [src/sim/GameSim.ts:3047](src/sim/GameSim.ts#L3047)). The rail beam does `[...enemies].filter().sort()` per shot. `killEnemy` runs two `filter()` calls per kill, and `getUnlockedWeapons` runs `map().filter()` per drop roll. All small, but they add up during mass kills.
- **Per-step allocations:** `this.events = []`, `emptyInput()` and `{ ...input, fire: false }` during `level_clear`. Reuse the events array with `length = 0`, but only if no consumer holds on to it across steps.
- **Gamepad polling** allocates `[...gps].find(...)` and `gp.buttons.map(...)` on every `sample()` and every `pollMenuInput()` ([src/input/InputManager.ts:301-304](src/input/InputManager.ts#L301-L304)). Index-loop over the buttons into a reused boolean array.
- **`resize` is not debounced** ([src/main.ts:361-363](src/main.ts#L361-L363)). Dragging the window reallocates the scene canvases and bloom textures dozens of times. Coalesce into one rAF.
- **Chained hitstop:** every kill with radius 19 or more sets a 35 ms freeze ([src/render/CanvasScene.ts:172-176](src/render/CanvasScene.ts#L172-L176)), and sim time is dropped while it lasts. Flamethrower DoT killing a line of brutes can chain these into what feels like frame drops. Consider a hitstop cooldown, or scale hitstop by recent hitstop time.
- **Mix headroom:** the compressor at −14 dB threshold and 8:1 ratio, with master at 0.85, will pump hard when many voices sum. That is a sound-design choice rather than jank, but #2 and #5 will reduce it as a side effect.

---

## Suggested order of work

- [x] **#1:** tag DoT hits and throttle them in the sim, renderer and audio. Small change, biggest GC and visual win, and it fixes the missing crit sounds.
- [x] **#3:** make the HUD write only on change and stop `MenuNavigator`'s per-frame layout.
- [x] **#2 + #5:** pre-rendered SFX buffers (sequentially baked + peak-normalized), pooled voice gains, per-category budgets with oldest-voice stealing, and single-voice arpeggios.
- [x] **#4:** move the music scheduler to a 25 ms timer with 200 ms lookahead, stop/fade music cleanly on Pause & Perk screens, and suspend audio while hidden.
- [x] **#6, #8:** cap texts at 40 with cached fonts and remove per-frame render allocations, including cached uniform locations and `texSubImage2D`.
- [x] **#7, #11, #12:** monomorphic projectile factory and pool, mark-and-compact removal, uniform spatial grid, zero-alloc gamepad polling, debounced resize, and hitstop cooldown. *(Verified: `npm run balance -- 10`, 30-quest sweep, and all unit tests.)*
- [x] **#9:** render interpolation (`prevX`/`prevY` + `accumulator / FIXED_DT`) for player, enemies, projectiles, and survivors.

*Minor optional follow-ups left as-is:* digit-atlas text drawing (`#6`), shader-side Y-flip + `texStorage2D` (`#8`), and reusing `this.events` (`#12`).

---

## Follow-up review of the fixes (commit `fbf4ed1`)

**Checks run:** `tsc --noEmit` is clean, all 23 unit tests pass, and `npm run balance -- 10` passes every balance and invariant gate. Items 1–12 are addressed as described above. The re-check found three new issues:

| # | Status | Severity | Area | Finding | Effort |
| --- | --- | --- | --- | --- | --- |
| 13 | [x] | Medium | Sim | Enemies removed while `hp > 0` stay in the spatial grid for the rest of the step and can still be hit (regression from #7) | S |
| 14 | [x] | Low | Frame pacing | `renderAlpha` is forced to 1 during hitstop, pause and the perk screen, so sprites snap back for one frame when those states end | S |
| 15 | [x] | Low | DOM | The owned-perks chips only redraw when the distinct count or total changes, so they can show the previous run's perks | S |

## 13. [x] Removed enemies are still hittable for the rest of the step (Medium, regression)

**Where:**

- The grid is built once per step and skips only enemies with `hp <= 0`. See `rebuildEnemyGrid` and `queryEnemiesInCircle` in [src/sim/GameSim.ts](src/sim/GameSim.ts).
- Three kill paths call `killEnemy` while the enemy's `hp` is still above zero:
  - Shrinkifier pop ([src/sim/GameSim.ts:2253](src/sim/GameSim.ts#L2253))
  - Energizer chomp ([src/sim/GameSim.ts:2793](src/sim/GameSim.ts#L2793))
  - Electrode contact ([src/sim/GameSim.ts:2820](src/sim/GameSim.ts#L2820))

`killEnemy` splices the enemy out of `this.enemies`, but it stays in the grid with positive `hp`.

**Impact:** the Shrinkifier pop happens inside `updateProjectiles`, so later projectiles in the same step can hit the removed enemy. Each such hit:

- uses up the projectile's pierce or the projectile itself
- emits extra `hit` events and damage telemetry
- can trigger synergies, including the toxic-blast AoE

The Energizer and electrode cases happen in `updateEnemies`, so for the rest of that step the removed enemy can still push its neighbours through separation. The old projectile loop iterated `this.enemies` directly, so none of this could happen before #7.

**Fix:** set `e.hp = 0` at the top of `killEnemy` ([src/sim/GameSim.ts:2521](src/sim/GameSim.ts#L2521)), or add a `dead` flag that grid queries skip.

## 14. [x] Interpolation snaps back after hitstop, pause and the perk screen (Low)

**Where:** the `renderAlpha` calculation in [src/main.ts](src/main.ts).

During hitstop, pause or the perk screen, `renderAlpha` is forced to 1. When the state ends, it drops back to `accumulator / FIXED_DT`, and entities jump backwards by up to one sim step for a single frame. That is the kind of stutter #9 set out to remove, and hitstop triggers it regularly.

**Fix:** always use `accumulator / FIXED_DT`. The accumulator is frozen in all three states, so the display stays still during them and nothing jumps when they end. *(Also explicitly froze `accumulator` during human perk selection and reset it on new runs so `accumulator / FIXED_DT` stays steady without sawtooth jitter.)*

## 15. [x] Owned-perks chips can show stale perks across runs (Low)

**Where:** `renderOwnedPerks` in [src/ui/HudController.ts:955-966](src/ui/HudController.ts#L955-L966).

The chips are only re-rendered when the number of distinct perks or the total stack count changes. `HudController` persists across runs, so if a new run starts with the same counts as the last state but different perks, the old chips stay up. Bot-demo loadouts and quest starter perks make this likely.

**Fix:** add a run identity to the signature (for example the `GameSim` instance or its seed), or have the sim expose a `perksVersion` counter that increments on every perk change.
