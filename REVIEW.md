# Code Review

Items 1–21 from earlier reviews are fixed and have been removed from this file. Their history is in git. I re-checked #16–21 in the current code and all six fixes are in place.

## Fourth review: whole codebase at `4d0f001`

**Status: #22–34 are all fixed.** The two [questions about intent](#questions-about-intent) are settled. Each section below keeps the original finding, with a **Fixed** note at the end. Line numbers refer to `4d0f001`, so they no longer match the current code.

**Checks after the fixes:**

- `tsc --noEmit` is clean, all 140 tests pass, and the production build succeeds.
- `balance.ts 10` and `balanceQuests.ts` pass every gate. The expert win-rate gate itself changed: see [Balance after the fixes](#balance-after-the-fixes).
- The browser issues (#22, #23, #26, #31) were re-tested in headless Chrome and no longer occur.

### Original review

**Checks run:**

- `tsc --noEmit` is clean, all 40 tests pass, and the production build succeeds.
- `balance.ts 10` and `balanceQuests.ts` (5 seeds) pass every gate.
- `npm audit` reports 0 vulnerabilities.

**How the findings were tested:** simulation and input issues were reproduced with scripts against the real `GameSim` and `InputManager`. Browser issues were reproduced in headless Chrome, using a build with a small test hook. Anything known only from reading the code says so.

None of the gates caught these issues. Most of them sat in the main loop, the input layer or the renderer, which no test ran (see #33).

| # | Status | Severity | Area | Finding | Effort |
| --- | --- | --- | --- | --- | --- |
| 22 | [x] | **High** | Game flow | Below 60 fps, a finished run is recorded two or three times, and the "new record" badge and quest unlock message are lost | S |
| 23 | [x] | **Medium** | Menus | After a mouse click, one press of Enter activates two buttons. In the pause menu, Enter on TITLE or RESTART just resumes the game | S |
| 24 | [x] | **Medium** | Combat | Enemies touching the player are nearly impossible to shoot, and the fastest shots pass through small enemies | M |
| 25 | [x] | **Medium** | Input | Releasing the right stick snaps the aim to the right | S |
| 26 | [x] | **Medium** | Rendering | If WebGL setup fails or the GPU context is lost, the arena goes blank while the game keeps running | M |
| 27 | [x] | Medium | Quests | One leftover mine turns off early wave acceleration, adding 22–34 s to quests 3.4 and 3.6 | S |
| 28 | [x] | Low | Sim | With the pickup list full, a Nuke can fire twice from one pickup | S |
| 29 | [x] | Low | Sim | The `level_clear` phase skips parts of the step: the player can turn invisible, and cleared mines still block shots | S |
| 30 | [x] | Low | Telemetry | Fire and poison damage over time is over-counted by 2–4x in the balance reports | S |
| 31 | [x] | Low | Scores | A score earned by the bot is saved as the player's if the bot is switched off before the run ends | S |
| 32 | [x] | Low | Weapons | Duplicate guns in slots, free refills for empty guns, and unlimited Volatile Toss grenades | S |
| 33 | [x] | Low | Tests | The dialog tests search source text instead of running the code | M |
| 34 | [x] | Low | Cleanup | Docs that don't match the game, an unreachable feature, unvalidated input and dead code | S |

## 22. [x] A finished run is recorded more than once (High)

**Where:** the step loop in [src/main.ts:565-584](src/main.ts#L565-L584) and `syncScreenToSimPhase()` in [src/main.ts:179-233](src/main.ts#L179-L233).

A slow frame runs up to three simulation steps. The loop never re-checks `screen`, so when the run ends on the first step, the remaining steps call `syncScreenToSimPhase()` again. Each call records the result again.

**Impact:** reproduced in Chrome with fixed frame times:

| Frame time | High-score entries per death | NEW HIGH SCORE badge |
| --- | --- | --- |
| 16.7 ms (60 fps) | 1 | shown |
| 25 ms (40 fps) | 2 | missing |
| 33 ms (30 fps) | 2 | missing |
| 50 ms (20 fps) | 3 | missing |

- **High scores:** the board only holds five entries, so two slow runs can fill it with duplicates.
- **Quests:** at 33 ms and 50 ms, the first clear of quest 1.1 shows "REWARD OWNED: PRISM LASER" instead of "UNLOCKED WEAPON: PRISM LASER + WEAPON: SAWED-OFF SHOTGUN!". The new-best badge is missing too. The unlock itself is saved correctly.
- **Pausing with a gamepad:** Start sets `screen = 'paused'` in the middle of the loop, and the remaining steps then fall through to `demoBot.decide` ([src/main.ts:569-573](src/main.ts#L569-L573)). In a 50 ms pause frame, the bot moved the player and fired a shot.

**Fix:** turn the `shouldStepSim` expression into a function and check it in two places: in the loop condition, and again after `input.sample()`, because sampling can pause the game. With that change in a scratch copy, every case above behaved correctly.

```ts
while (accumulator >= FIXED_DT && canStep()) {
  // ...build frameInput...
  if (!canStep()) break; // Start may have paused during sample()
```

**Fixed:** the step loop and `syncScreenToSimPhase()` moved out of `main.ts` into [src/game/GameSession.ts](src/game/GameSession.ts), which checks `canStep()` in both places. At 60, 40, 30 and 20 fps, each death is recorded once and the badge shows. A 50 ms pause frame no longer moves the player or fires.

## 23. [x] One press of Enter activates two buttons (Medium)

**Where:** `handleKeyDown` in [src/input/InputManager.ts:229-238](src/input/InputManager.ts#L229-L238) calls `preventDefault()` for Space and Tab, but not Enter. `MenuNavigator` then calls `.click()` on its own highlighted item ([src/ui/MenuNavigator.ts:193-196](src/ui/MenuNavigator.ts#L193-L196)).

A button clicked with the mouse keeps the browser's focus. Enter then triggers the browser's own click on that button, plus the menu's click on the highlighted one.

**Impact:** reproduced in Chrome:

- **Pause menu:** pause with the on-screen ❚❚ button, move to TITLE or RESTART and press Enter. The game resumes and the chosen action never happens.
- **Toggles:** click HERO with the mouse, then press Enter. It toggles twice, so nothing changes.
- **Title screen:** click HERO, move to WATCH BOT DEMO and press Enter. Both activate.

Space works correctly.

**Fix:** add `Enter` and `NumpadEnter` to the `preventDefault()` list. Verified in a scratch copy: all three cases then work.

**Fixed:** as suggested. All three cases now work.

## 24. [x] Enemies touching the player are nearly impossible to shoot (Medium)

**Where:** shots spawn 22 px from the player's centre ([src/sim/GameSim.ts:1351-1352](src/sim/GameSim.ts#L1351-L1352)) and move one step before their first hit test. The test only looks at the shot's end position ([src/sim/GameSim.ts:3010-3015](src/sim/GameSim.ts#L3010-L3015)).

**Impact, point-blank:** enemies walk right onto the player, inside the area where shots can't hit. I stood still for 10 s and aimed straight at an enemy that started in contact:

| Weapon | Enemy | Shots | Hits |
| --- | --- | --- | --- |
| Pulse Pistol | Swarmer | 18 | 1 |
| Pulse Pistol | Grunt | 18 | 2 |
| Pulse Pistol + Barrel Greaser | Grunt | 18 | 0 |
| Assault Rifle + Barrel Greaser | Grunt | 75 | 0 |
| Gauss Shotgun | Grunt | 10 | 0 |

Barrel Greaser makes this worse, because faster shots travel further before the first test. Without it, the Assault Rifle hit the same Grunt with 66 of 75 shots, because its first hits knock the enemy clear.

**Impact, at range:** a Gauss Shotgun with Barrel Greaser moves about 36 px per step. At 80–240 px, a perfectly aimed pellet missed Swarmers 23% of the time and Grunts 6% of the time. The other weapons I tested at that range (Pulse Pistol, Assault Rifle with Barrel Greaser, plain Gauss Shotgun) always hit.

**Fix:** test the whole path travelled in the step, not just its end point. On a shot's first step, start that path at the player's centre. Widen the grid query to cover the path as well. This makes every gun stronger up close, so re-run both balance suites afterwards.

**Fixed:** as suggested, in `sweepPlayerProjectile`. A shot now hits enemies in order, nearest first. Bursts that perks fire outwards from the player are unchanged. The effect on balance is covered in [Balance after the fixes](#balance-after-the-fixes).

## 25. [x] Releasing the right stick snaps the aim to the right (Medium)

**Where:** `sample()` starts from `emptyInput()`, whose default aim is `(1, 0)` ([src/sim/types.ts:238](src/sim/types.ts#L238)). It only replaces that while the stick is held ([src/input/InputManager.ts:520-530](src/input/InputManager.ts#L520-L530)). `GameSim` treats the default as a real aim ([src/sim/GameSim.ts:964-966](src/sim/GameSim.ts#L964-L966)).

**Impact:** hold the right stick left and the aim is 180°. Release it and the aim jumps to 0°. After that, RT fire, a dash while standing still, weapon drops and the aim-based perks all go right.

Touch has a similar problem (from reading only): with the aim pad released, aim falls back to the last mouse position, which defaults to the centre of the screen ([src/input/InputManager.ts:585-589](src/input/InputManager.ts#L585-L589)).

**Fix:** set `out.aimX = out.aimY = 0` at the top of `sample()`. The simulation already ignores a zero aim and keeps the last angle. Verified for gamepad in a scratch copy. For touch, also skip the mouse fallback when `activeDevice` is `'touch'`.

**Fixed:** as suggested, for both gamepad and touch.

## 26. [x] WebGL failure leaves a blank arena (Medium)

**Where:** the constructor in [src/render/WebGLRenderer.ts:98-114](src/render/WebGLRenderer.ts#L98-L114).

**Impact:** there are two separate cases, both reproduced in Chrome. In each one the HUD keeps updating and the player can still be killed, but nothing in the arena is drawn.

- **Setup fails:** if a shader fails to link, the code falls back to `getContext('2d')`. A canvas that already has a WebGL context returns `null` for that, so the fallback never works.
- **Context lost:** this can happen after a driver reset, or when a laptop sleeps or switches GPU. Nothing handles `webglcontextlost`, so the browser never restores the context, and only a page reload brings the picture back.

**Fix:**

- **Setup fails:** replace the canvas element with a new one before asking for a 2D context. Do this before `InputManager` attaches its listeners.
- **Context lost:** call `preventDefault()` in a `webglcontextlost` handler, then run `initGL()` and `resize()` again on `webglcontextrestored`. Pausing the game while the context is lost would be kinder to the player.

**Fixed:** both parts as suggested. Losing the context also pauses the game. The arena draws in 2D after a failed setup, and comes back after a restored context.

## 27. [x] One leftover mine turns off early wave acceleration (Medium)

**Where:** [src/sim/GameSim.ts:2156](src/sim/GameSim.ts#L2156) requires `this.enemies.length === 0`. The level-clear check at [line 644](src/sim/GameSim.ts#L644) correctly ignores mines (`electrode`).

**Impact:** quests 1.3, 1.8, 3.4 and 3.6 spawn mines. If a player leaves them alone, every gap between waves runs at full length with nothing to fight, and the best time suffers. I measured this by removing all other enemies as soon as they spawned:

| Quest | Mines cleared | Mines left |
| --- | --- | --- |
| 1.3 | 33.9 s | 36.1 s |
| 1.8 | 37.1 s | 39.6 s |
| 3.4 | 66.0 s | 88.0 s |
| 3.6 | 55.5 s | 89.0 s |

**Fix:** use the same test as the level-clear check: `this.enemies.every((e) => e.type === 'electrode')`.

**Fixed:** both checks now share `onlyMinesLeft()`.

## 28. [x] A Nuke can fire twice when the pickup list is full (Low)

**Where:** `updatePickups` applies a powerup and then calls `splice(i, 1)` ([src/sim/GameSim.ts:4904-4908](src/sim/GameSim.ts#L4904-L4908)). The Telekinetic path ([4835-4840](src/sim/GameSim.ts#L4835-L4840)) and Volatile Toss ([4872-4876](src/sim/GameSim.ts#L4872-L4876)) do the same.

**Impact:** if the effect kills enemies that drop items while the list is at its cap of 90, the oldest XP gem is removed to make room. Every index then shifts by one, so the wrong pickup is deleted and the used one can fire again. With 90 pickups and drops forced on every kill, one Nuke fired twice. In normal play this needs a very crowded arena.

**Fix:** remove the pickup first, then apply its effect.

**Fixed:** as suggested, in all of the pickup paths.

## 29. [x] The `level_clear` phase skips parts of the step (Low)

**Where:** the `level_clear` branch in [src/sim/GameSim.ts:538-577](src/sim/GameSim.ts#L538-L577). It lasts 2.4 s and runs after every campaign sector except the last.

- **Invisible player:** the branch never advances `time` or the player's timers, so the invulnerability blink freezes. If the player dashed or was hit just before the clear, there is about a 50% chance that the sprite stays hidden for the whole phase (101 of 200 trials). Dash cooldown freezes as well.
- **Ghost mines:** leftover mines are removed from `enemies`, but the collision grid isn't rebuilt. A shot in flight still hit a mine that no longer existed.
- **Conflicting stats:** a falling 16-ton weight can still kill the player here, which adds a second telemetry entry for the same sector: one cleared, one not.

**Fix:** in this branch, advance `time`, call `updatePlayerTimers(dt)` and `rebuildEnemyGrid()`, and ignore damage to the player. Check that health regeneration during the breather is acceptable, since `updatePlayerTimers` includes it.

**Fixed:** `time` now advances, the grid is rebuilt when the mines are cleared, and the player takes no damage. **Different from the suggestion:** only the hit and dash timers run, not all of `updatePlayerTimers`. The full version would also run regeneration, passive XP and the self-damaging perks (Death Clock, Jinxed) during the breather.

## 30. [x] Damage over time is over-counted in telemetry (Low)

**Where:** `const applied = Math.min(e.hp, Math.max(1, dmg))` in [src/sim/GameSim.ts:3463](src/sim/GameSim.ts#L3463). Burn and poison deal less than 1 HP per step, but each step is counted as at least 1.

**Impact:** over 2 s, this is what one enemy really lost against what was recorded:

| Damage | Real HP lost | Recorded |
| --- | --- | --- |
| Fire on Hulk | 30.6 | 120 |
| Fire on Spitter | 48.6 | 120 |
| Poison on Spitter | 51.3 | 120 |

"Total Damage By Type" in the balance report therefore overstates fire and poison. Gameplay is not affected.

**Fix:** use `Math.min(e.hp, dmg)`. Expect the reported fire and poison totals to drop.

**Fixed:** as suggested.

## 31. [x] Bot-earned scores can be saved as the player's (Low)

**Where:** `syncScreenToSimPhase()` only checks whether the bot is active at the moment the run ends ([src/main.ts:194](src/main.ts#L194), [src/main.ts:217](src/main.ts#L217)).

**Impact:** I started Survival, let the bot play, and pressed F8 just before dying. The bot's 4,530 points went onto the high-score table. From reading, quest unlocks work the same way. The reverse also applies: if the bot is on at the end, the player's own run isn't recorded.

**Fix:** set a `botAssisted` flag when the bot is switched on, clear it in `startNewRun`, and skip recording when it is set. If taking over from the bot is meant to count, write that down instead.

**Fixed:** as suggested. A run counts as bot-assisted as soon as the bot has played any part of it. The end screen then says "BOT-ASSISTED RUN · NOT RECORDED".

## 32. [x] Weapon slot loopholes (Low)

- **Duplicate guns:** pressing swap at interact range next to a gun you already own gives you two copies ([src/sim/GameSim.ts:4919-4923](src/sim/GameSim.ts#L4919-L4923), [1272-1303](src/sim/GameSim.ts#L1272-L1303)). The Random Weapon perk only excludes the active gun ([5239-5254](src/sim/GameSim.ts#L5239-L5254)) and produced a duplicate in 9 of 300 trials. Exclude every owned gun in both places.
- **Free refill:** drop an empty gun and pick it up again, and it comes back with a full clip. The `clip > 0` checks at [1283](src/sim/GameSim.ts#L1283) and [4977](src/sim/GameSim.ts#L4977) treat 0 as "not set". Use `clip !== undefined` alone.
- **Unlimited grenades:** with Volatile Toss and only the pistol, every drop hands back a new pistol, with no cooldown ([1251-1257](src/sim/GameSim.ts#L1251-L1257)). Each key press is a free grenade dealing at least 135 damage. If that isn't intended, add a short cooldown.

**Fixed:**

- **Duplicate guns:** both places now exclude every owned gun. If you already carry every unlocked gun, Random Weapon refills them instead.
- **Free refill:** a gun comes back with the ammo it had. An empty one starts reloading straight away. The suggested `clip !== undefined` alone would have left it empty with no reload running.
- **Unlimited grenades:** throwing your only pistol now has a 1.5 s cooldown. Set `PISTOL_TOSS_COOLDOWN` in `GameSim.ts` to change it.

## 33. [x] Dialog tests check source text, not behaviour (Low)

**Where:** [tests/dialogs.test.ts](tests/dialogs.test.ts). Much of it reads `main.ts`, `InputManager.ts` and `HudController.ts` as text and checks that certain strings appear.

**Impact:** those checks fail on a harmless rename and pass when the behaviour is broken. #22, #23 and #25 all got through. `main.ts` also can't be imported by a test, because it starts the game on load.

**Fix:** move the step loop and `syncScreenToSimPhase()` out of `main.ts` into a small class that receives its dependencies, and give `InputManager` a fake `window` and gamepad. Start with these tests:

- a run that ends on the first of three steps is recorded once
- pausing in the middle of a frame stops all input
- releasing the stick keeps the aim angle

**Fixed:** `GameSession` can now be tested without a page. The new tests are in [tests/session.test.ts](tests/session.test.ts), [tests/input.test.ts](tests/input.test.ts) and [tests/simRegressions.test.ts](tests/simRegressions.test.ts). Run against `4d0f001`, 18 of the 28 input and simulation tests written for these fixes fail there, as they should; the rest cover behaviour that was already right. The source-text checks in `dialogs.test.ts` are gone, apart from a few that look for buttons in `index.html`. The renderer still has no automated tests; #26 was checked by hand in Chrome.

## 34. [x] Docs, validation and dead code (Low)

**Docs and text that don't match the game:**

- The README advertises "Endless Overdrive" after sector 30, but it can't be reached. Only a test calls `continueEndless()` ([src/sim/GameSim.ts:500](src/sim/GameSim.ts#L500)), and the button after the campaign starts a new Survival run ([src/main.ts:443-446](src/main.ts#L443-L446)). Connect it or remove the claim.
- Elemental Catalyst says +30% damage, but the bonus is 35% ([src/sim/GameSim.ts:3330](src/sim/GameSim.ts#L3330)).
- `WEAPONS.md` says "8 elemental damage types" in its introduction and 9 further down.
- `index.html` has "4 / 36 WEAPONS" placeholders at [line 185](index.html#L185) and [line 205](index.html#L205). The real total is 44, and the script overwrites the text at runtime.
- The README lists perk keys `1`–`4`. Perk Expert and Perk Master use `5` and `6`.

**Validation:**

- `s in WEAPON_DEFS` and `s in PERK_DEFS` ([src/main.ts:94](src/main.ts#L94), [src/main.ts:99](src/main.ts#L99)) accept inherited names, so `?weapons=toString` passes the filter and creates a broken gun. Use `Object.hasOwn`.
- `HighScoreStore.load` ([src/ui/HighScores.ts:40-53](src/ui/HighScores.ts#L40-L53)) doesn't check individual entries. From reading, a damaged entry would throw when scores are sorted. `frame()` schedules the next frame last, so an uncaught error there freezes the game.

**Dead code** (nothing in `src` calls or reads these):

- `GameSim.paused`, and the `contactKnockback` field on every enemy
- `queuePerkChoice`, `queueOpenPerk`, `usingTouch` and `mouseDownRight` in `InputManager`
- `getCrtModeLabel`, `resetProgress` and `getQuestByIndex`

**Fixed:**

- **Docs:** the text now matches the game. The Endless Overdrive claim was removed rather than connected, because git history (`a2c627c`) shows "Continue Endless" was deliberately replaced by "Play Survival". `continueEndless()` stays because a test uses it.
- **Validation:** both checks added. Damaged high-score entries are dropped when loading.
- **Dead code:** removed, along with `usingGamepad`, which #25 left unused.

## Balance after the fixes

#24 and #32 change combat, so I compared bot runs before and after. No difference is statistically significant, though expert and solid both lean slightly down:

| Profile | Runs | Before | After |
| --- | --- | --- | --- |
| Expert win rate | 492 | 78.7% ± 3.6 | 75.4% ± 3.8 |
| Solid win rate | 180 | 76.7% ± 6.2 | 72.2% ± 6.5 |
| Casual average sector | 180 | 5.87 | 6.17 |
| No perks average sector | 180 | 15.34 | 15.67 |
| Pistol only average sector | 180 | 6.06 | 6.17 |

**The expert gate now uses 120 seeds.** It failed after the fixes, with 62.5% on the 8 seeds in `npm test` and 50% on the 10 in `npm run balance`, against a 70% minimum. With so few runs the result is mostly luck: at a true rate of 75%, one seed is worth 10–12 points. The minimum is still 70%, but [scripts/expertWinRate.ts](scripts/expertWinRate.ts) now measures it over 120 seeds, split across CPU cores. With everything in this file done, it gives 73.3%. Larger samples put the true rate at about 76%, and the power-up changes below made no measurable difference to it.

## Questions about intent

- **Fire Bullets and 3-Way Shot:** Helios Rail and Arc Tesla ignored both, and Multi-Plasma ignored 3-Way. **Decided: they should combine, because crazy combos are the fun of it.** Now done:
  - With Fire Bullets, Rail beams and Tesla chains deal fire damage and ignite.
  - With 3-Way, Rail fires three beams, Multi-Plasma fires seven bolts, and Tesla throws three chains that spread to enemies not hit yet, or all strike a lone target.
  - EMP Disruptor and EMP Grenade ignored Fire Bullets too, which the review had missed. They now keep their full blast and stun, and add a fire hit worth half of it.
- **Settings:** volume, mute, display mode and gamepad auto-fire reset on every page load. **Decided: keep it that way.** A saved mute or volume confuses people who have forgotten they set it.

## Checked and not a problem

CRT curvature moves the picture slightly away from where the mouse aims. At 1280×720 the error is at most 18 px near the corners and under 0.5° of aim from the centre of the screen, so it isn't worth correcting.
