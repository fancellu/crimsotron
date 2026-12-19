# CRIMSOTRON — Architecture & Design Plan

**CRIMSOTRON** is a retro-pixel twin-stick arena shooter fusing the frantic rescue chaos of **Robotron 2084**, the cheeky cyber-llama explosions of **Llamatron**, and the weapon/perk carnage loop of **Crimsonland**.

Built with **TypeScript 7.1.2**, **Vite 8.4.4**, **WebGL2 GLSL ES 3.00**, and **procedural WebAudio** — zero external art or audio asset files.

---

## 1. Core Design Pillars

- [x] **Instant Retro-Arcade Joy**: Crisp pixel sprites at low internal resolution (`~480×270`), persistent scorch/ichor decals on the arena floor, glowing GLSL phosphor bloom, shockwave distortion, hitstop, screen shake, and synthesized sound effects.
- [x] **Gentle Onboarding → Relentless Escalation**: Level 1 (*Boot Sector*) is short, clean, and welcoming so players immediately feel awesome with diagonal kiting, weapon drops, llama rescues, and their first perk. By Level 10 (*OMEGA-TRON*), the arena erupts with armored Hulks, shielded Enforcers, survivor-hunting Brains, Spawner Nests, and multi-phase bosses.
- [x] **Elemental Mastery & Synergy**: Eight distinct damage types interact with enemy resistances/tags and combine into four juicy elemental synergy reactions.
- [x] **Pure Deterministic Simulation**: All gameplay lives under `src/sim/` with **zero DOM, Canvas, WebGL, or Audio imports**, stepping at a fixed `60 Hz` tick with a seeded PRNG (`mulberry32`).
- [x] **Bot-First Balance Verification**: Modeled after `tower-warden`'s `BalanceBot`, five scripted skill/ablation profiles (`casual`, `solid`, `expert`, `noPerks`, `pistolOnly`) play the full campaign headlessly to catch bugs, invariants, softlocks, and balance regressions automatically.
- [x] **Universal Dialog Accessibility Invariant**: *Every dialog/overlay (`#title-screen`, `#perk-screen`, `#pause-screen`, `#end-screen`) MUST be 100% navigable and actionable from both Keyboard and Controller (Gamepad) without touching a mouse.* Enforced by `MenuNavigator` (`src/ui/MenuNavigator.ts`) and tested by `tests/dialogs.test.ts`.
- [x] **Context-Aware Input Prompts**: On-screen prompts adapt live to the active input device (`[E] SWAP` / `[G] DROP` / `1-3` on Keyboard, `[X] SWAP` / `[B] DROP` / `[LB]`–`[RB]` on Controller, `SWAP` / `DROP` on Touch).

---

## 2. Damage Types & Elemental Synergies

| Damage Type | Accent Color | Identity & Status | Strong Against |
| :--- | :--- | :--- | :--- |
| **Bullet** | `#ffe875` | High knockback, crit-capable (`1.75×`) | General / unarmored |
| **Fire** | `#ff6a1a` | Applies **Burning** DoT; creates flame pools | `bio` (`1.35×`) |
| **Laser** | `#ff2a6d` | High-speed piercing energy bolts & rail beams | `shielded` (`1.35×`) |
| **Acid** | `#7dff3b` | Applies **Corroded** (`+35%` incoming dmg) + acid puddles | `armored` (`1.5×`) |
| **EMP** | `#22f3ff` | **Stuns** robots, clears enemy bullets, GLSL shockwave | `robot` & `shielded` (`1.6×`) |
| **Time-Slow** | `#b46cff` | **Chrono-Slow** (`-55%` speed) + time-dilation bubbles | Fast flankers & projectiles |
| **Poison** | `#42e66a` | Stacks up to `5×` **Venom** DoT; toxic cloud on death | Crowds / high-HP `bio` |
| **Lightning** | `#69c8ff` | Instant chain arcs jumping across nearby targets | Clusters / swarms |

### Elemental Synergy Combos
- [x] **Fire + Poison → TOXIC BLAST**: Explosive ignition burst dealing AoE damage around the target.
- [x] **Acid + Lightning → ELECTROLYSIS**: `+50%` arc damage and `+1` extra lightning chain jump.
- [x] **EMP + Laser → SHATTER BEAM**: `+50%` critical laser burst through stunned/shielded electronics.
- [x] **Time-Slow + Bullet → EXECUTION**: `+40%` critical execution damage on chrono-slowed enemies.

---

## 3. Arsenal (14 Unlockable, Droppable Weapons)

- [x] **3-Slot Inventory, Dropping & Fallback**: Players carry up to **3 weapon slots** (`1`/`2`/`3`/Numpad/scroll wheel on keyboard; `LB`/`RB`/`D-Pad ◀▶`/`Y` on controller). Active weapons can be **dropped** (`G`/`Q` or Gamepad `B`) with a `0.65s` grace delay so players can leave weapons on the field, swap crates (`E` / Gamepad `X`), or turn dropped guns into elemental grenades with the **Volatile Toss** perk. Dropping the final weapon automatically equips the fallback **Pulse Pistol** so the player can never softlock. Weapon switching also works during the `level_clear` celebration breather.

| # | Weapon | Damage Type | Unlock | Signature Role |
| :- | :--- | :--- | :-: | :--- |
| 1 | Pulse Pistol | `bullet` | L1 | Reliable starter / fallback sidearm |
| 2 | Scattergun | `bullet` | L1 | 6-pellet cone with heavy knockback |
| 3 | Rapid SMG | `bullet` | L1 | High fire rate bullet hose |
| 4 | Prism Laser | `laser` | L2 | Piercing ruby energy bolts |
| 5 | Dragonbreath | `fire` | L2 | Close-range flamethrower stream + burn |
| 6 | Venom Needler | `poison` | L2 | Fast stacking bio-darts |
| 7 | Acid Sprayer | `acid` | L3 | Corrosive blobs leaving bubbling acid puddles |
| 8 | Arc Tesla | `lightning` | L3 | Instant chain-lightning up to 4 enemies |
| 9 | EMP Disruptor | `emp` | L4 | Pulsing orb clearing bullets & stunning bots |
| 10 | Chrono Carbine | `timeslow` | L4 | Slowing bolts; every 4th shot spawns a time bubble |
| 11 | Vulcan Minigun | `bullet` | L5 | Massive clip lead storm |
| 12 | Helios Rail | `laser` | L5 | Full-line piercing rail-laser beam |
| 13 | Napalm Launcher | `fire` | L6 | Explosive shells carpeting burning floor zones |
| 14 | Stormcaster | `lightning` | L7 | Drifting ball-lightning zapping foes & bursting EMP nova |

---

## 4. Perk System (24 Perks)

Leveling up banks a perk pick, pausing cleanly into a 4-card retro picker (`1–4`, arrows/D-Pad + `Enter`/`A`, mouse, or touch), and owned perks display live on the HUD (`#perks-row`) and inside the Pause menu (`#pause-perks`):

- [x] **Weapon / Firepower**: `fast_loader`, `sharpshooter`, `bloody_mess`, `trigger_happy`, `extended_mags`, `ricochet`, `piercing_core`, `hot_swap`, `glass_cannon`
- [x] **Elemental Mastery**: `pyromaniac`, `toxic_avenger`, `high_voltage`, `emp_overcharge`, `chrono_mastery`, `elemental_catalyst`, `volatile_toss`, `ion_nova`
- [x] **Survival / Utility**: `swift_learner`, `dodger`, `regeneration`, `thick_skinned`, `vampiric`, `bonus_magnet`, `shepherd`
- [x] **On-Screen Owned Perks UI**: Color-coded HUD badge row (`#perks-row`) and Pause menu build summary (`#pause-perks`)

---

## 5. Escalating Campaign (10 Handcrafted Levels + Endless Overdrive)

- [x] **Level 1 — Boot Sector**: Gentle intro (~18 slow Grunts in 2 staggered groups, 2 survivors/llamas, early weapon crate + medkit).
- [x] **Level 2 — Neon Swarm**: Introduces fast `swarmer` packs and first `brain`; unlocks Laser / Fire / Poison weapons.
- [x] **Level 3 — Heavy Metal**: Introduces armored `hulk` bruisers, explosive `electrode` mines, and `2` `brain`s; unlocks Acid / Lightning.
- [x] **Level 4 — Mind Games**: Introduces ranged `spitter`s and `3` survivor-converting `brain`s (`prog`s); unlocks EMP / Time-Slow.
- [x] **Level 5 — Overseer Mk.I (Mid-Boss)**: Sweeping laser telegraph, radial plasma rings, grunt/spitter summons, stun-vulnerable to EMP.
- [x] **Level 6 — Shield Wall**: Introduces shielded `enforcer`s & `splitter`s.
- [x] **Level 7 — Hive Surge**: Introduces flanking `stalker`s & spawner `nest` hives.
- [x] **Level 8 — High Voltage**: Dense mixed-arms gauntlet testing elemental counters.
- [x] **Level 9 — Redline**: Near-peak intensity pre-boss crescendo.
- [x] **Level 10 — OMEGA-TRON (Final Boss)**: Multi-phase war machine with rotating bullet curtains, charge rushes, drone waves, and mid-fight supply drops.
- [x] **Level 11+ — Endless Overdrive**: Procedurally scaled escalating arenas after victory.
- [x] **Enemy Abduction & Rescue Chaos**: Grunts opportunistically grab and drag humans/llamas toward arena edges (abducting them unless freed); Brains lift and mutate them into fast red `prog`s after `2.8s`. Killing kidnappers frees captives (`FREED!`) with tether/progress-ring/`HELP!` visuals and alarm audio.

---

## 6. Architecture

```text
docs/                   # Captured live WebGL2 screenshots embedded in README.md
src/
  sim/                  # Pure deterministic 60 Hz core (zero DOM/WebGL/Audio)
    rng.ts              # Seeded mulberry32 PRNG
    types.ts            # Shared state, input, events, telemetry types
    GameSim.ts          # Core simulation loop & combat/elemental engine
    data/               # damageTypes, weapons, perks, enemies, levels
    bot/
      BalanceBot.ts     # Potential-field twin-stick bot + 5 profiles
      Invariants.ts     # Finite-math, bounds, cap, weapon, abduction, softlock checks
      Runner.ts         # Multi-seed headless benchmark runner
  render/
    PixelSprites.ts     # Procedural ASCII-matrix pixel-art sprite atlas
    TerrainLayer.ts     # Offscreen persistent floor decals & level themes
    CanvasScene.ts      # Crisp scene + emissive-only offscreen canvases
    shaders.ts          # GLSL ES 3.00 bloom, shockwave, lighting, CRT
    WebGLRenderer.ts    # Multi-pass WebGL2 compositor with 2D fallback
  audio/
    SynthAudio.ts       # Procedural WebAudio SFX (all 8 elements + llama bleat + alarms)
    MusicSequencer.ts   # Adaptive retro synthwave/chiptune lookahead sequencer
  input/
    InputManager.ts     # Keyboard/Mouse (normalized diagonals) + Gamepad API + device tracking
    TouchOverlay.ts     # Floating dual-stick touch controls + action buttons
  ui/
    MenuNavigator.ts    # Pure MenuNavModel + DOM adapter enforcing dialog accessibility invariant
    HudController.ts    # HUD, owned perks display, title screen, perk picker, pause, summary
  main.ts               # Browser loop wiring sim -> render -> audio -> UI -> MenuNavigator
scripts/
  balance.ts            # CLI BalanceBot suite & assertion gate
tests/
  sim.test.ts           # Deterministic unit tests for core mechanics & abductions
  dialogs.test.ts       # Keyboard & controller dialog accessibility invariant tests
  balance.test.ts       # Automated BalanceBot regression gate
```

---

## 7. Multi-Pass GLSL Rendering Pipeline

- [x] **`sceneCanvas`** (NEAREST-filtered): Arena floor + persistent carnage decals (oil burns, ichor, napalm craters, acid melt, shell casings), animated hazard zones, pixel sprites with hit-flash, projectiles, particles, damage popups, context-aware `[E] SWAP` / `[X] SWAP` prompts, abduction tethers/`HELP!` callouts, and reload reticle.
- [x] **`emissiveCanvas`** (glow-only): Lasers, lightning arcs, flames, plasma orbs, EMP rings, neon crates, boss eyes, muzzle flashes.
- [x] **Half-Res Separable Blur** (`BLOOM_BLUR_FRAG`): Smooth horizontal + vertical phosphor bloom.
- [x] **Composite Pass** (`COMPOSITE_FRAG`):
  - [x] Crisp pixel scene + additive bloom.
  - [x] Radial UV shockwave distortion (`uShockwaves[8]`) with wavefront chromatic split.
  - [x] Dynamic 2D point lighting (`uLights[16]`).
  - [x] Chrono Time-Slow color shift & scan shimmer (`uTimeSlow`).
  - [x] Damage flash & low-HP pulse vignette.
  - [x] Selectable CRT Arcade mode (`Raw` / `Sharp + Bloom` / `CRT Arcade` with barrel curve, scanlines & aperture grille).

---

## 8. `BalanceBot` Verification Plan

Inspired by `tower-warden`'s `BalanceBot.ts`, five profiles play the 10-level campaign across multiple seeds:

- [x] **`casual`**: Slower reaction interval, sloppy aim jitter, random perks, no strategic weapon swapping or dashing.
- [x] **`solid`**: Competent player, smart perk picks, rescues survivors, dashes from threats, upgrades weapons.
- [x] **`expert`**: Fast reactions, lead prediction, elemental counter-switching, kidnapper prioritization, aggressive pickup/drop optimization, strategic dashing.
- [x] **`noPerks`**: Identical to `expert`, with perks disabled (ablation: proves perks matter).
- [x] **`pistolOnly`**: Identical to `expert`, locked to starter Pulse Pistol (ablation: proves weapon progression matters).

Hard gates enforced by `npm run balance` and `tests/balance.test.ts`:
- [x] `0` invariant violations across all runs (including abduction carrier integrity).
- [x] `casual` Level 1 clear rate `>= 90%`.
- [x] `expert` Level 10 campaign clear rate `>= 70%`.
- [x] Clear skill gradient (`expert` >= `solid` > `casual`).
- [x] `expert` outperforms both `noPerks` and `pistolOnly`.
- [x] All 8 damage types actively deal damage across the suite.

---

## 9. Roadmap / Remaining To-Do

- [ ] **Physical controller playtest**: Verify live gamepad navigation across all dialogs, `LB`/`RB`/`D-Pad ◀▶`/`Y` weapon selection, `[X]` crate swap, `[B]` drop, and dual-rumble haptics on real hardware in Chrome.
- [ ] **Touch-screen device playtest**: Test floating dual-sticks, action buttons, and perk card tapping on a real phone/tablet.
- [x] **Persistent high-score leaderboard**: Save top Campaign, Survival & Rush runs to `localStorage` with a keyboard/controller-navigable `#scores-screen` modal.
- [ ] **Control remapping**: Allow custom keyboard keybinds and gamepad button mapping inside the Pause settings menu.
- [ ] **Local 2-player co-op (optional)**: Keyboard + Gamepad or dual Gamepads with shared perks and revive/rescue chaos.
- [x] **Rush mode & Survival mode**: Crimsonland-inspired endless-ammo Assault Rifle Rush mode (timed) and true Survival mode (continuous escalating spawning & milestones).

---

## 10. Crimsonland Deep-Dive Upgrades (Step-by-Step)

- [x] **Track A — Combat Feel**: 85% flanking curl-in enemy steering, dynamic accuracy bloom crosshair + `Sharpshooter` laser sight, and rare glowing elite variants (`crimson` / `cobalt` / `gold`).
- [x] **Track B — Legendary Power-Ups**: Reflex Boost, Freeze (shatter!), Fireblast, Shock Chain, Energizer, Nuke, duration stacking & slow-mo buff drain.
- [x] **Track C — Signature Weird Weapons**: Shrinkifier 5K, Splitter Gun, Seeker Swarm, and snowballing piercing pool on Helios Rail (17 total weapons).
- [x] **Track D — Rule-Bending Perks**: Radioactive, Plaguebearer, Evil Eyes, Pyrokinetic, Long Distance Runner, Mr. Melee, Man Bomb (31 total perks).
- [x] **Track E — Modes & High Scores**: True Survival mode, Rush mode, and persistent `localStorage` High Scores dialog.
- [x] **Track F — Earned Progression, Banked Perks & Quest Mode**:
  - [x] Non-blocking Crimsonland-style banked perks (`pendingPerks` stack up; top-right `"YOU HAVE A PERK · [TAB]"` / `[SELECT]` badge opens the perk modal on demand, `ESC`/`B` defers without losing or rerolling choices).
  - [x] Steeper earned XP curve (`220 + 140 * L^1.65`), tightened perk stacks & values (incl. `Sharpshooter` -5% RoF trade-off), and tightened weapon drop economy.
  - [x] **30-Quest Quest Mode** (3 tiers × 10 quests: *Outpost Breach*, *Neon Front*, *Omega Protocol*) with `localStorage` `ProgressionStore` unlocking all 14 non-starter weapons and 16 non-starter perks across Quests, Survival, and Campaign (+ Sandbox Unlock toggle and `-1s` unspent-perk / `-0.5s` rescue time bonuses).
