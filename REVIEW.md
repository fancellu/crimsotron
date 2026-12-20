# Code Review: Open Issues

Items 1–15 from earlier reviews (audio jank, GC pressure, frame pacing) are all fixed and have been removed from this file. Their history is in git.

## Third review: `55849f4..537d845` (8 commits, about 7.7k lines)

**Checks run:** `tsc --noEmit` is clean, all 38 unit tests pass, and `npm run balance -- 10` passes every balance and invariant gate. Items 13–15 are fixed correctly.

The new content holds up well against the earlier fixes:

- new SFX are pre-baked and routed through the voice pools
- new projectile fields are set on both the pooled path and the fresh-object path, so projectiles keep one shape
- buff nodes are persistent and the HUD writes only on change
- the grunt-tramples-electrode removal adjusts the backwards loop index correctly

The issues below are new in this range.

| # | Status | Severity | Area | Finding | Effort |
| --- | --- | --- | --- | --- | --- |
| 16 | [x] | **Medium** | Game flow | A human picking Grim Deal, or losing Fatal Lottery, kills the player but the game-over screen never appears (regression from the #14 fix) | S |
| 17 | [x] | Medium | Sim → Render/Audio | Events from perks picked in the UI are thrown away, so Breathing Room, Lifeline, Bandage, Instant Winner and others run with no visuals, sound or text | S |
| 18 | [x] | Medium | Sim perf | The cruise-missile shoot-down check is O(P²): every live player projectile scans the whole projectile list every step | S |
| 19 | [x] | Low | Sim / GC / Render | Each Ion-weapon hit allocates a shockwave plus two arrays. At 9.2 shots/s the Ion Minigun also fills the 8 distortion slots, so bigger shockwaves lose their warp | S |
| 20 | [x] | Low | GC | A few new per-shot and per-frame allocations: the `multi_plasma` fan table, the 3-way `[-1, 1]` array and the powerup glow `rainbow` array | S |
| 21 | [x] | Low | Telemetry | Self-inflicted deaths are recorded as `killedBy: 'grunt'`, which skews the balance reports' top-killer figures | S |

## 16. [x] Grim Deal or a lost Fatal Lottery leaves the player stuck on the perk screen (Medium, regression)

**Where:**

- `shouldStepSim` in [src/main.ts:439](src/main.ts#L439) no longer steps the sim on the perk screen for human players (the #14 fix).
- `onSelectPerk` in [src/main.ts:332](src/main.ts#L332) switches screens only when `sim.phase === 'playing'`.
- The `grim_deal` and `fatal_lottery` branches in [src/sim/GameSim.ts:5073-5091](src/sim/GameSim.ts#L5073-L5091) call `triggerPlayerDeath`, which sets `phase = 'game_over'`.

**Impact:** the `game_over → screen` transition only runs inside the step loop, which is now skipped. The player sees an empty perk overlay with no cards. Pressing Pause escapes it, because `closePerkMenu` sends them back to `playing`, and the next step then shows the game-over screen. Nothing on screen tells them to do that. The `game_over` event is also lost (see #17), so there is no game-over sound.

**Fix:** in `onSelectPerk`, handle `sim.phase === 'game_over'` the same way the step loop does: set `screen = 'game_over'`, stop the music and record the high score. A cleaner option is to move the phase-to-screen mapping into a `syncScreenToSimPhase()` helper and call it from both places. Add a test that applies Grim Deal through the same path the UI uses.

## 17. [x] Perks picked in the UI lose all their events (Medium)

**Where:** `step()` starts with `this.events = []` ([src/sim/GameSim.ts:487](src/sim/GameSim.ts#L487)). `onSelectPerk` calls `sim.applyPerkChoice()` outside `step()`, so whatever it emits is wiped before anything reads it.

This was latent before, because the only event lost was `perk_pick`, which nothing consumes. The new perks emit events that matter:

- Breathing Room and Lifeline 50-50 vaporize most of the arena but emit no `kill` events, so there are no death bursts, splats or sounds, and enemies just vanish
- `pickup` texts are lost: Bandage `+N HP`, Instant Winner, Lottery Win, Death Clock and the Random Weapon label
- Grim Deal and a lost Lottery lose the `game_over` event

The bot is unaffected, because it picks perks through `InputFrame.perkChoice` inside `step()`.

**Fix:** either:

- have `main.ts` drain the events after `applyPerkChoice`, for example with a `sim.takeEvents()` that returns and clears the buffer, then pass them to `scene.ingestEvents` and `audio.handleEvents`; or
- stop resetting at the start of `step()`, and instead have the caller clear the buffer after consuming it.

The second option also covers #12's "reuse `this.events`" follow-up: use `events.length = 0` instead of a new array.

## 18. [x] Cruise-missile shoot-down is O(P²) per step (Medium)

**Where:** [src/sim/GameSim.ts:2906-2925](src/sim/GameSim.ts#L2906-L2925).

For every live, non-lobbed player projectile, the loop walks all `count` projectiles looking for `isCruiseMissile`. There are usually zero to three missiles, but the loop runs whether or not any exist. With 200–400 live projectiles (Vulcan, Blow Torch, 3-way, Hot Tempered, plasma bursts), that is 40k–160k iterations per step, which undoes much of the gain from the #7 grid.

**Fix:** once per step, before the main loop, collect live enemy cruise missiles into a reused scratch array, and skip the check entirely when the array is empty. Better still, only run the check against missiles within reach.

## 19. [x] Ion splash allocates per hit and crowds out shockwave distortion (Low)

**Where:** `triggerIonSplash` ([src/sim/GameSim.ts:3069](src/sim/GameSim.ts#L3069)), plus the same `[...this.queryEnemiesInCircle(...)]` spread in twelve more places (explosions, synergies, weights and the storm orb). Related: `MAX_SHOCKWAVES = 8`, filled first-come in [src/render/CanvasScene.ts:1453](src/render/CanvasScene.ts#L1453).

**Impact:**

- **Allocations:**
  - `queryEnemiesInCircle(..., [])` already returns a fresh array, so the spread copies it into a second one.
  - `spawnShockwave` pushes a new object, and `sim.shockwaves` is cleaned up with `splice`.
  - For the Ion Minigun (9.2 shots/s, more with 3-way or pierce), that adds up to roughly 30–60 short-lived objects/s from this path alone.
- **Rendering:** each ion hit adds a ring that lives for 0.34 s. Under sustained fire the oldest-first slot fill keeps most of the 8 distortion slots full of ion rings. A Nuke, EMP or weight slam that arrives then gets its ring drawn but no screen warp.

**Fix:**

- Remove the spread.
- Keep a small depth-indexed stack of scratch arrays for re-entrant queries.
- Pool `ShockwaveVisual` objects and remove them with swap-and-pop.
- When the uniform slots are full, give them to the strongest shockwaves, or skip the shockwave for non-cannon ion hits (the `0.018`-strength ones).

## 20. [x] New per-shot and per-frame allocations (Low)

**Where:**

- The `multi_plasma` 5-entry fan table is rebuilt as an array of object literals on every shot ([src/sim/GameSim.ts:1343](src/sim/GameSim.ts#L1343)).
- `for (const side of [-1, 1] as const)` allocates an array per shot while 3-way is active ([src/sim/GameSim.ts:1499](src/sim/GameSim.ts#L1499)).
- The `rainbow` array is built per powerup pickup per frame ([src/render/CanvasScene.ts:682](src/render/CanvasScene.ts#L682)).

The fall-off and Doctor HSL/`rgba()` template strings only allocate while those effects are on screen, which is fine.

**Fix:** move the constants to module scope. Store the fan colour as `null` and fall back to `def.color` at the use site. Use `for (let side = -1; side <= 1; side += 2)`.

Two shape nits in the same area:

- `WeaponSlotState.angryReloadTriggered` is optional and only set on the first reload. Initialise it in `makeWeaponSlot`.
- Death Clock does `delete p.perks.regeneration`, which pushes the `perks` object into dictionary mode. Assign `0` instead.

## 21. [x] Self-inflicted deaths are recorded as grunt kills (Low)

**Where:** `triggerPlayerDeath('grunt', ...)` is called for Death Clock expiry ([src/sim/GameSim.ts:805](src/sim/GameSim.ts#L805)), Jinxed (`:887`), Ammunition Within / Highlander (`:1156`, `:1165`), Grim Deal and Fatal Lottery.

**Impact:** these deaths appear as `killedBy: 'grunt'` in telemetry and in the Runner's `topKiller`, so the balance tooling blames grunts for perk deaths. Ammunition Within also passes `allowFinalRevenge = true`, so a self-inflicted HP-cost death can set off the 512 px Final Revenge blast, which the comment describes as melee-only.

**Fix:** add `'self'` (or `'perk'`) to `DamageSource`, use it at these call sites, and pass `false` for `allowFinalRevenge` on the Ammunition Within path unless that combination is intended.

### Suggested order

1. **#16 and #17 together.** One `takeEvents()` plus a shared phase-to-screen helper fixes both.
2. **#18.** A small change with a large worst-case win.
3. **#19, #20 and #21** in any order.
