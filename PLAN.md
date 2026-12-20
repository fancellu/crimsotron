# CRIMSOTRON — Architecture & Design Plan

**CRIMSOTRON** is a retro-pixel twin-stick arena shooter fusing the frantic rescue chaos of **Robotron 2084**, the cheeky cyber-llama explosions of **Llamatron**, and the weapon/perk carnage loop of **Crimsonland**.

Built with **TypeScript 7.1.2**, **Vite 8.4.4**, **WebGL2 GLSL ES 3.00**, and **procedural WebAudio** — zero external art or audio asset files.

---

## 1. Core Design Pillars

- [x] **Instant Retro-Arcade Joy**: Crisp pixel sprites at low internal resolution (`~480×270`), persistent scorch/ichor decals on the arena floor, glowing GLSL phosphor bloom, shockwave distortion, hitstop, screen shake, and synthesized sound effects.
- [x] **Gentle Onboarding → Relentless Escalation**: Level 1 (*Boot Sector*) is short, clean, and welcoming so players immediately feel awesome with diagonal kiting, weapon drops, llama rescues, and their first perk. By Level 10 (*OMEGA-TRON*), the arena erupts with armored Hulks, shielded Enforcers, survivor-hunting Brains, Spawner Nests, and multi-phase bosses.
- [x] **Elemental Mastery & Synergy**: Nine distinct damage types interact with enemy resistances/tags and combine into fourteen juicy elemental synergy reactions.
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
| **EMP** | `#22f3ff` | **Stuns** robots/shields, clears enemy bullets, GLSL shockwave; `0.2×` & no stun vs pure `bio` | `robot` (`1.55×`), `shielded` (`1.65×`) |
| **Time-Slow** | `#b46cff` | **Chrono-Slow** (`-55%` speed) + time-dilation bubbles | Fast flankers & projectiles |
| **Poison** | `#42e66a` | Stacks up to `5×` **Venom** DoT; toxic cloud on death; `0.2×` & immune on `robot` | Crowds / high-HP `bio` (`1.35×`) |
| **Lightning** | `#69c8ff` | Instant chain arcs jumping across nearby targets | Clusters / swarms |
| **Explosion** | `#ff922b` | Heavy blast radius, knockback, scorch craters, lobbed mortar arcs & bouncing grenades | `armored` (`1.4×`), `bio` (`1.2×`) |

### Elemental Synergy Combos (14 Reactions)
- [x] **Fire + Poison → TOXIC BLAST**: Explosive ignition burst dealing AoE damage around the target.
- [x] **Acid + Lightning → ELECTROLYSIS**: `+50%` arc damage and `+1` extra lightning chain jump.
- [x] **EMP + Laser → SHATTER BEAM**: `+50%` critical laser burst through stunned/shielded electronics.
- [x] **Time-Slow + Bullet → EXECUTION**: `+40%` critical execution damage on chrono-slowed enemies.
- [x] **Fire + Acid → THERMITE MELT**: Molten 64px blast (`+25%` crit) & brief scorching crater (scales w/ Elemental Catalyst).
- [x] **Fire + Time-Slow → THERMAL SHOCK**: Shatters for `+30%` crit & spreads slow.
- [x] **Lightning + Fire → PLASMA OVERLOAD**: `+20%` crit & arcs 2+ superheated bolts to nearby foes.
- [x] **EMP + Poison → NEUROTOXIN**: Spreads venom stacks across an 85px wave.
- [x] **EMP + Time-Slow → STASIS LOCK**: Drops a time-dilation bubble (clears enemy bullets w/ Catalyst/EMP Overcharge).
- [x] **Bullet + Acid → ARMOR SHRED**: `+25%` crit & splashes corrosive shrapnel onto nearby foes.
- [x] **Lightning + Time-Slow → SUPERCONDUCTOR**: `+30%` crit & arcs 2+ shocks to nearby enemies.
- [x] **Explosion + Acid → SHRAPNEL BURST**: `+35%` crit & sprays 6 piercing shrapnel shards.
- [x] **Explosion + Fire → FUEL-AIR BLAST**: `+30%` crit thermobaric blast (115px) & flame pool.
- [x] **Acid + Poison → PLAGUE MELT**: `+2` Venom stacks & spawns a poison cloud.

---

## 3. Arsenal (36 Weapons — Full Crimsonland Arsenal Parity)

- [x] **3-Slot Inventory, Dropping & Fallback**: Players carry up to **3 weapon slots** (`1`/`2`/`3`/Numpad/scroll wheel on keyboard; `LB`/`RB`/`D-Pad ◀▶`/`Y` on controller). Active weapons can be **dropped** (`G`/`Q` or Gamepad `B`) with a `0.65s` grace delay so players can leave weapons on the field, swap crates (`E` / Gamepad `X`), or turn dropped guns into elemental grenades with the **Volatile Toss** perk. Dropping the final weapon automatically equips the fallback **Pulse Pistol** so the player can never softlock. Weapon switching also works during the `level_clear` celebration breather.

### Crimsonland 31-Weapon Parity Matrix

Reference: [crimson.banteg.xyz/mechanics/combat/weapons](https://crimson.banteg.xyz/mechanics/combat/weapons/) — all **28 obtainable Crimsonland weapons** mapped (`9` existing matches + `19` new weapons = `28/28`; the 5 unobtainable blank/enemy-only entries `#16 HR Flamer`, `#26 Spider Plasma`, `#27 Evil Scythe`, `#32 Flameburst`, `#33 RayGun` are intentionally excluded), plus **8 Crimsotron elemental/arcade originals** = **36 total weapons** (`4` starters + `32` quest-unlocked).

| # | Crimsonland Weapon | Status | Crimsotron `WeaponId` | Type | Unlock Source | Notes |
| :-: | :--- | :---: | :--- | :---: | :--- | :--- |
| 1 | Pistol | [x] | `pulse_pistol` | `bullet` | Starter | Deliberate sidearm / fallback |
| 2 | Assault Rifle | [x] | `assault_rifle` | `bullet` | Starter | Accurate 25-round rifle |
| 3 | Shotgun | [x] | `scattergun` | `bullet` | Starter | 6-pellet heavy knockback |
| 4 | Sawed-off Shotgun | [x] | `sawed_off` | `bullet` | Quest 1.1 (bonus) | Wide 10-pellet crowd sweeper |
| 5 | Submachine Gun | [x] | `rapid_smg` | `bullet` | Starter | High-rate bullet hose |
| 6 | Gauss Gun | [x] | `helios_rail` | `laser` | Quest 3.1 | Snowballing piercing rail beam |
| 7 | Mean Minigun | [x] | `mean_minigun` | `bullet` | Quest 2.6 (bonus) | Heavy rounds, 120-clip, slows move speed |
| 8 | Flamethrower | [x] | `dragonbreath` | `fire` | Quest 1.2 | Flame stream + burn |
| 9 | Plasma Rifle | [x] | `prism_laser` | `laser` | Quest 1.1 | Fast piercing energy bolts |
| 10 | Multi-Plasma | [x] | `multi_plasma` | `laser` | Quest 2.2 (bonus) | 5-bolt fixed fan (3 heavy + 2 fast outer) |
| 11 | Plasma Minigun | [x] | `plasma_minigun` | `laser` | Quest 2.10 (bonus) | Rapid piercing plasma stream |
| 12 | Rocket Launcher | [x] | `rocket_launcher` | `fire` | Quest 1.10 (bonus) | Accelerating rockets + 96px blast |
| 13 | Seeker Rockets | [x] | `seeker_rockets` | `fire` | Quest 2.7 (bonus) | Rapid single homing rockets |
| 14 | Plasma Shotgun | [x] | `plasma_shotgun` | `laser` | Quest 3.1 (bonus) | 12-pellet plasma burst |
| 15 | Blow Torch | [x] | `blow_torch` | `fire` | Quest 1.6 (bonus) | Short-range high-RoF torch |
| 17 | Mini-Rocket Swarmers | [x] | `seeker_swarm` | `fire` | Quest 3.5 | Multi-shot homing micro-rockets |
| 18 | Rocket Minigun | [x] | `rocket_minigun` | `fire` | Quest 3.2 (bonus) | Rapid accelerating mini-rockets |
| 19 | Pulse Gun | [x] | `pulse_gun` | `emp` | Quest 2.1 (bonus) | Zero-spread pushback, 0.15s reload |
| 20 | Jackhammer | [x] | `jackhammer` | `bullet` | Quest 2.3 (bonus) | Automatic 4-pellet shotgun |
| 21 | Ion Rifle | [x] | `ion_rifle` | `emp` | Quest 1.4 (bonus) | Ion bolt + 78px EMP splash |
| 22 | Ion Minigun | [x] | `ion_minigun` | `emp` | Quest 2.5 (bonus) | Rapid ion bolts + 52px EMP splash |
| 23 | Ion Cannon | [x] | `ion_cannon` | `emp` | Quest 3.7 (bonus) | Heavy ion blast + clears enemy shots |
| 24 | Shrinkifier 5k | [x] | `shrinkifier` | `timeslow` | Quest 2.4 | Shrinks enemies; tiny foes pop |
| 25 | Blade Gun | [x] | `blade_gun` | `bullet` | Quest 2.4 (bonus) | Piercing blades w/ 3.2× finisher hit |
| 28 | Plasma Cannon | [x] | `plasma_cannon` | `laser` | Quest 3.10 (bonus) | Huge bolt bursting into 12-bolt ring |
| 29 | Splitter Gun | [x] | `splitter_gun` | `laser` | Quest 2.8 | Splits into two angled bolts on hit |
| 30 | Gauss Shotgun | [x] | `gauss_shotgun` | `laser` | Quest 3.8 (bonus) | 5 piercing high-speed slugs |
| 31 | Ion Shotgun | [x] | `ion_shotgun` | `emp` | Quest 3.9 (bonus) | 8 ion pellets w/ splash each |

### Crimsotron Elemental & Arcade Originals (8 Weapons)

| # | Weapon | Damage Type | Unlock | Signature Role |
| :- | :--- | :--- | :-: | :--- |
| 1 | Venom Needler | `poison` | Quest 1.4 | Fast stacking bio-darts |
| 2 | Acid Sprayer | `acid` | Quest 1.6 | Corrosive blobs leaving bubbling acid puddles |
| 3 | Arc Tesla | `lightning` | Quest 1.8 | Instant chain-lightning up to 4 enemies |
| 4 | EMP Disruptor | `emp` | Quest 1.10 | Pulsing orb clearing bullets & stunning bots |
| 5 | Chrono Carbine | `timeslow` | Quest 2.2 | Slowing bolts; every 4th shot spawns a time bubble |
| 6 | Vulcan Minigun | `bullet` | Quest 2.6 | Massive 90-round clip lead storm |
| 7 | Napalm Launcher | `fire` | Quest 3.3 | Explosive shells carpeting burning floor zones |
| 8 | Stormcaster | `lightning` | Quest 3.7 | Drifting ball-lightning zapping foes & bursting EMP nova |

---

## 4. Perk System (68 Perks — Full Crimsonland 57-Perk Parity)

Leveling up banks a perk pick (`pendingPerks` stack up), letting you open the picker on demand (`TAB` / `SELECT` / click badge) and defer with `ESC`/`B` without losing or rerolling choices. Base picker shows 4 cards (5 with **Perk Expert**, 6 with **Perk Master**), navigable by `1–6`, arrows/D-Pad + `Enter`/`A`, mouse, or touch. Owned passive perks display live on the HUD (`#perks-row`) and inside the Pause menu (`#pause-perks`).

- [x] **Weapon / Firepower**: `fast_loader`, `sharpshooter`, `bloody_mess`, `trigger_happy`, `extended_mags`, `ricochet`, `piercing_core`, `hot_swap`, `glass_cannon`, `man_bomb`
- [x] **Elemental Mastery**: `pyromaniac`, `toxic_avenger`, `high_voltage`, `emp_overcharge`, `chrono_mastery`, `elemental_catalyst`, `volatile_toss`, `ion_nova`, `radioactive`, `plaguebearer`, `evil_eyes`, `pyrokinetic`
- [x] **Survival / Utility**: `swift_learner`, `dodger`, `regeneration`, `thick_skinned`, `vampiric`, `bonus_magnet`, `shepherd`, `long_distance_runner`, `mr_melee`
- [x] **On-Screen Owned Perks UI**: Color-coded HUD badge row (`#perks-row`) and Pause menu build summary (`#pause-perks`)

### Crimsonland 57-Perk Parity Matrix

Reference: [crimson.banteg.xyz/mechanics/perks](https://crimson.banteg.xyz/mechanics/perks/) — all 57 classic perks mapped to Crimsotron (`18` existing matches + `37` new perks = `55` direct `PerkId`s + `2` native equivalents = `57/57`; plus `13` Crimsotron elemental/utility originals = **68 total perks**).

| # | Crimsonland Perk | Status | Crimsotron `PerkId` / Equivalent | Unlock Source | Notes |
| :-: | :--- | :---: | :--- | :--- | :--- |
| 1 | Bloody Mess / Quick Learner | [x] | `bloody_mess` | Starter | +12% dmg & +20% XP |
| 2 | Sharpshooter | [x] | `sharpshooter` | Starter | Locks spread + laser sight + 12% crit, -5% RoF |
| 3 | Fastloader | [x] | `fast_loader` | Starter | -28% reload time |
| 4 | Lean Mean Exp. Machine | [x] | `lean_mean_exp` | Starter | +10 XP every 0.25s (40 XP/s) |
| 5 | Long Distance Runner | [x] | `long_distance_runner` | Starter | Sustained running ramps speed +35% |
| 6 | Pyrokinetic | [x] | `pyrokinetic` | Quest 3.2 | Aimed enemy erupts in flames every 0.65s |
| 7 | Instant Winner | [x] | `instant_winner` | Starter | Repeatable one-shot: +1,250 score & +2,500 XP |
| 8 | Grim Deal | [x] | `grim_deal` | Starter | One-shot: +18% score/XP then instant death (`noQuest`, score ≥ 1,000) |
| 9 | Alternate Weapon | [x] | *(Native: 3-slot arsenal + `hot_swap`)* | Built-in | Covered natively by `1–3`/`LB`/`RB` weapon slots |
| 10 | Plaguebearer | [x] | `plaguebearer` | Quest 2.9 | Contact contagion spreads & makes foes flee |
| 11 | Evil Eyes | [x] | `evil_eyes` | Quest 2.7 | Freezes enemy under aim ray |
| 12 | Ammo Maniac | [x] | `extended_mags` | Starter | +25% clip size (stacks 2×) |
| 13 | Radioactive | [x] | `radioactive` | Quest 2.5 | Green proximity aura melts nearby enemies |
| 14 | Fastshot | [x] | `trigger_happy` | Starter | +14% fire rate (stacks 2×) |
| 15 | Fatal Lottery | [x] | `fatal_lottery` | Starter | Repeatable 50/50: +5,000 score & +10,000 XP or death (`noQuest`) |
| 16 | Random Weapon | [x] | `random_weapon` | Starter | Repeatable one-shot: random unlocked gun (not pistol/current) |
| 17 | Mr. Melee | [x] | `mr_melee` | Quest 3.4 | 30-dmg shock counter-blast on melee hit |
| 18 | Anxious Loader | [x] | `anxious_loader` | Starter | Tap fire while reloading to shave 0.06s per press |
| 19 | Final Revenge | [x] | `final_revenge` | Starter | On melee death, 512px blast (`noQuest`) |
| 20 | Telekinetic | [x] | `telekinetic` | Starter | Hold aim on XP/powerup for 0.55s to collect from afar |
| 21 | Perk Expert | [x] | `perk_expert` | Starter | 5 perk choices instead of 4 (leads to Perk Master) |
| 22 | Unstoppable | [x] | `unstoppable` | Starter | Taking hits no longer widens spread bloom |
| 23 | Regression Bullets | [x] | `regression_bullets` | Starter | Keep firing during reload by spending XP |
| 24 | Infernal Contract | [x] | `infernal_contract` | Starter | +3 levels & +3 banked perks, drops HP to 1 & shield to 0 |
| 25 | Poison Bullets | [x] | `poison_bullets` | Starter | 1-in-6 chance on hit to poison target |
| 26 | Dodger | [x] | `dodger` | Starter | +8% speed, -18% dash CD, 20% melee dodge (leads to Ninja) |
| 27 | Bonus Magnet | [x] | `bonus_magnet` | Starter | Stronger pull radius, +30% buff duration, extra drop roll |
| 28 | Uranium Filled Bullets | [x] | `uranium_bullets` | Quest 1.3 (bonus) | +45% direct weapon damage |
| 29 | Doctor | [x] | `doctor` | Quest 1.5 (bonus) | +20% weapon damage & HP bar below aimed enemy |
| 30 | Monster Vision | [x] | `monster_vision` | Quest 1.7 (bonus) | Yellow tactical highlight behind every enemy |
| 31 | Hot Tempered | [x] | `hot_tempered` | Quest 1.9 (bonus) | Every 3–7.5s fires 8-bolt radial burst |
| 32 | Bonus Economist | [x] | `bonus_economist` | Quest 1.8 (bonus) | Timed powerups last +50% longer |
| 33 | Thick Skinned | [x] | `thick_skinned` | Starter | +20 max HP & -18% damage taken |
| 34 | Barrel Greaser | [x] | `barrel_greaser` | Quest 2.1 (bonus) | +30% weapon damage & +55% projectile speed |
| 35 | Ammunition Within | [x] | `ammunition_within` | Quest 2.6 (bonus) | Keep firing during reload by spending HP |
| 36 | Veins of Poison | [x] | `veins_of_poison` | Quest 2.3 (bonus) | Unshielded melee attackers get poisoned |
| 37 | Toxic Avenger | [x] | `toxic_avenger` | Quest 1.7 | +25% poison/acid dmg, bigger clouds, boosts Veins of Poison |
| 38 | Regeneration | [x] | `regeneration` | Starter | Regenerates 1.2 HP/s (leads to Greater Regeneration) |
| 39 | Pyromaniac | [x] | `pyromaniac` | Quest 1.5 | +25% fire damage, longer burns, bigger napalm |
| 40 | Ninja | [x] | `ninja` | Quest 2.5 (bonus) | Requires Dodger; 33% melee dodge chance |
| 41 | Highlander | [x] | `highlander` | Quest 2.8 (bonus) | Melee hits do no dmg, 10% instant death (`noQuest`) |
| 42 | Jinxed | [x] | `jinxed` | Quest 2.9 (bonus) | Every 2.5–4.5s: 10% lose 5 HP & kills a random enemy |
| 43 | Perk Master | [x] | `perk_master` | Quest 2.4 (bonus) | Requires Perk Expert; 6 perk choices |
| 44 | Reflex Boosted | [x] | `reflex_boosted` | Quest 3.1 (bonus) | Enemies & enemy shots move 10% slower |
| 45 | Greater Regeneration | [x] | `greater_regeneration` | Quest 2.10 (bonus) | Requires Regeneration; doubles HP regen |
| 46 | Breathing Room | [x] | `breathing_room` | Quest 3.2 (bonus) | One-shot: -⅔ HP, vaporizes all non-bosses (`noQuest`) |
| 47 | Death Clock | [x] | `death_clock` | Quest 3.6 (bonus) | Immune to hits; HP drains to 0 in 30s (`noQuest`, blocks 11 perks) |
| 48 | My Favourite Weapon | [x] | `my_favourite_weapon` | Quest 3.3 (bonus) | +25% clip (min +2); weapons stop dropping |
| 49 | Bandage | [x] | `bandage` | Quest 1.2 (bonus) | One-shot: heal 15–50 HP |
| 50 | Angry Reloader | [x] | `angry_reloader` | Quest 3.4 (bonus) | Mid-reload ring burst of plasma bolts |
| 51 | Ion Gun Master | [x] | *(Native: `emp_overcharge` + `high_voltage`)* | Quest 2.1 / 1.9 | Covered by EMP radius/stun & lightning chain scaling |
| 52 | Stationary Reloader | [x] | `stationary_reloader` | Quest 3.5 (bonus) | 3× reload speed while standing still |
| 53 | Man Bomb | [x] | `man_bomb` | Quest 3.8 | Stand still 3s to emit 12-bolt nova ring |
| 54 | Fire Cough | [x] | `fire_cough` | Starter | Every 2.2–4.8s coughs a firebolt toward aim |
| 55 | Living Fortress | [x] | `living_fortress` | Starter | Standing still builds weapon dmg +5%/s (up to ×2.5) |
| 56 | Tough Reloader | [x] | `tough_reloader` | Starter | Half damage taken while reloading |
| 57 | Lifeline 50-50 | [x] | `lifeline_50_50` | Starter | One-shot: vaporizes every other non-boss (≤500 HP, non-nest) |

---

## 5. Escalating Campaign (30 Handcrafted Sectors + Endless Overdrive)

### Act I — Boot Sector to Omega-Tron (Sectors 1–10)
- [x] **Level 1 — Boot Sector**: Gentle intro (~18 slow Grunts in 2 staggered groups, 2 survivors/llamas, early weapon crate + medkit).
- [x] **Level 2 — Neon Swarm**: Introduces fast `swarmer` packs and first `brain`; unlocks Laser / Fire / Poison weapons.
- [x] **Level 3 — Heavy Metal**: Introduces armored `hulk` bruisers, explosive `electrode` mines, and `2` `brain`s; unlocks Acid / Lightning.
- [x] **Level 4 — Mind Games**: Introduces ranged `spitter`s and `3` survivor-converting `brain`s (`prog`s); unlocks EMP / Time-Slow.
- [x] **Level 5 — Overseer Mk.I (Mid-Boss)**: Sweeping laser telegraph, radial plasma rings, grunt/spitter summons, stun-vulnerable to EMP.
- [x] **Level 6 — Shield Wall**: Introduces shielded `enforcer`s & `splitter`s.
- [x] **Level 7 — Hive Surge**: Introduces flanking `stalker`s & spawner `nest` hives.
- [x] **Level 8 — High Voltage**: Dense mixed-arms gauntlet testing elemental counters.
- [x] **Level 9 — Redline**: Near-peak intensity pre-boss crescendo.
- [x] **Level 10 — OMEGA-TRON (Act I Boss)**: Multi-phase war machine with rotating bullet curtains, charge rushes, drone waves, and mid-fight supply drops.

### Act II — Neon Citadel (Sectors 11–20)
- [x] **Level 11 — Llama Stampede**: Cryo Vault debut with 7 Llamatron Beasties and Brain patrols.
- [x] **Level 12 — Iron Foundry**: Quarks, Tanks, Hulks, and Electrode minefield.
- [x] **Level 13 — Toxic Mire**: Acid Foundry debut with 4 Nests, Splitters, and Spitters.
- [x] **Level 14 — Phantom Grid**: Stalkers, bouncing Enforcers, and Spheroid factories.
- [x] **Level 15 — Overseer Mk.II (Boss)**: Overseer with armored Tank & Spheroid escort.
- [x] **Level 16 — Brain Trust**: 6 Brains & 8 Progs in a Robotron rescue crisis.
- [x] **Level 17 — Cryo Gauntlet**: Enforcers, Tanks, Quarks, and Hulks in tight quarters.
- [x] **Level 18 — Brood Mother**: 5 Swarm Nests with Splitters, Swarmers, and Beasties.
- [x] **Level 19 — Citadel Siege**: Omega Sanctum debut with all Robotron factories online.
- [x] **Level 20 — Twin Overseers (Act II Boss)**: Dual Overseer boss fight with Enforcer & Stalker support.

### Act III — Omega Singularity (Sectors 21–30)
- [x] **Level 21 — Pastoral Chaos**: Mega-herd rescue (8 Beasties) under heavy fire.
- [x] **Level 22 — Electrode Labyrinth**: 12 Electrode mines with Enforcers, Tanks, and ricochets.
- [x] **Level 23 — Mutagen Storm**: 5 Nests, 12 Progs, 12 Splitters, and 4 Brains.
- [x] **Level 24 — Armor Division**: 4 Quarks, 9 Hulks, and 7 Tanks — Acid & Lightning showcase.
- [x] **Level 25 — OMEGA-TRON Mk.II (Boss)**: Rebuilt Omega-Tron with Quark & Enforcer guard.
- [x] **Level 26 — Quantum Blitz**: Hyper-speed Stalkers, Progs, Spheroids, and Swarmers.
- [x] **Level 27 — Plague Catacomb**: 6 Swarm Nests with Spitters, Splitters, Hulks, and Tanks.
- [x] **Level 28 — Robotron 2084**: Total war — 6 survivors, 6 Beasties, every factory & Brain deployed.
- [x] **Level 29 — Event Horizon**: Final pre-boss gauntlet across all heavy archetypes.
- [x] **Level 30 — Omega Singularity (Final Boss)**: OMEGA-TRON & OVERSEER united with full escort.
- [x] **Level 31+ — Endless Overdrive**: Procedurally scaled escalating arenas after Sector 30 victory.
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

Inspired by `tower-warden`'s `BalanceBot.ts`, five profiles play the 30-sector campaign across multiple seeds:

- [x] **`casual`**: Slower reaction interval, sloppy aim jitter, random perks, no strategic weapon swapping or dashing.
- [x] **`solid`**: Competent player, smart perk picks, rescues survivors, dashes from threats, upgrades weapons.
- [x] **`expert`**: Fast reactions, lead prediction, elemental counter-switching, kidnapper prioritization, aggressive pickup/drop optimization, strategic dashing.
- [x] **`noPerks`**: Identical to `expert`, with perks disabled (ablation: proves perks matter).
- [x] **`pistolOnly`**: Identical to `expert`, locked to starter Pulse Pistol (ablation: proves weapon progression matters).

Hard gates enforced by `npm run balance` and `tests/balance.test.ts`:
- [x] `0` invariant violations across all runs (including abduction carrier integrity).
- [x] `casual` Level 1 clear rate `>= 90%`.
- [x] `expert` 30-sector campaign clear rate `>= 70%`.
- [x] Clear skill gradient (`expert` >= `solid` > `casual`).
- [x] `expert` outperforms both `noPerks` and `pistolOnly`.
- [x] All 8 damage types actively deal damage across the suite.

---

## 9. Roadmap / Remaining To-Do

- [ ] **Physical controller playtest**: Verify live gamepad navigation across all dialogs, `LB`/`RB`/`D-Pad ◀▶`/`Y` weapon selection, `[X]` crate swap, `[B]` drop, and dual-rumble haptics on real hardware in Chrome.
- [ ] **Touch-screen device playtest**: Test floating dual-sticks, action buttons, and perk card tapping on a real phone/tablet.
- [x] **Persistent high-score leaderboard**: Save top Campaign & Survival runs to `localStorage` with a keyboard/controller-navigable `#scores-screen` modal.
- [ ] **Control remapping**: Allow custom keyboard keybinds and gamepad button mapping inside the Pause settings menu.
- [ ] **Local 2-player co-op (optional)**: Keyboard + Gamepad or dual Gamepads with shared perks and revive/rescue chaos.
- [x] **Survival mode**: Crimsonland-inspired true Survival mode (continuous escalating spawning & milestones; Rush mode removed in favor of richer build variety).

---

## 10. Crimsonland Deep-Dive Upgrades (Step-by-Step)

- [x] **Track A — Combat Feel**: 85% flanking curl-in enemy steering, dynamic accuracy bloom crosshair + `Sharpshooter` laser sight, and rare glowing elite variants (`crimson` / `cobalt` / `gold`).
- [x] **Track B — Legendary Power-Ups**: Reflex Boost, Freeze (shatter!), Fireblast, Shock Chain, Energizer, Nuke, duration stacking & slow-mo buff drain.
- [x] **Track C — Signature Weird Weapons**: Shrinkifier 5K, Splitter Gun, Seeker Swarm, and snowballing piercing pool on Helios Rail (17 total weapons).
- [x] **Track D — Rule-Bending Perks**: Radioactive, Plaguebearer, Evil Eyes, Pyrokinetic, Long Distance Runner, Mr. Melee, Man Bomb (31 total perks).
- [x] **Track E — Modes & High Scores**: True Survival mode and persistent `localStorage` High Scores dialog.
- [x] **Track F — Earned Progression, Banked Perks & Quest Mode**:
  - [x] Non-blocking Crimsonland-style banked perks (`pendingPerks` stack up; top-right `"YOU HAVE A PERK · [TAB]"` / `[SELECT]` badge opens the perk modal on demand, `ESC`/`B` defers without losing or rerolling choices).
  - [x] Steeper earned XP curve (`220 + 140 * L^1.65`), tightened perk stacks & values (incl. `Sharpshooter` -5% RoF trade-off), and tightened weapon drop economy.
  - [x] **30-Quest Quest Mode** (3 tiers × 10 quests: *Outpost Breach*, *Neon Front*, *Omega Protocol*) with `localStorage` `ProgressionStore` unlocking all 14 non-starter weapons and 16 non-starter perks across Quests, Survival, and Campaign (+ Sandbox Unlock toggle and `-1s` unspent-perk / `-0.5s` rescue time bonuses).

---

## 11. Robotron & Llamatron DNA Tracks (Step-by-Step)

Rebalancing the **Robotron: 2084 × Llamatron: 2112 × Crimsonland** triad so all three classics shine equally:

- [x] **Track G — Robotron Enemy & Pressure Pack**:
  - **Spheroid** factory enemy (perimeter orbit, spawns up to 3 Enforcers).
  - **Quark** foundry enemy (perimeter orbit, spawns up to 2 Tanks).
  - **Tank** heavy unit firing diagonal wall-bouncing shells (`bounces: 2`).
  - **Enforcer** wall-bouncing spark shots (`bounces: 1`).
  - **Brain Cruise Missiles**: shootable slow homing zigzag missiles (`+50` score on shoot-down).
  - **Accelerating Grunt March** + **Grunt Electrode Trampling** (neutralizes mines cleanly).
  - **Classic Robotron Rescue Ladder** (`1000 → 2000 → 3000 → 4000 → 5000` per consecutive rescue).
- [x] **Track H — Llamatron Beasties & Power-Ups Pack**: Sheep/Goat/Camel Beasties + Herd Waves, Love Potion (Heart) rescue magnet, Buddy Droid companion (power-up + perk), Three-Way temporary weapon overlay, and Floyd Prism rainbow score jackpot.
- [x] **Track I — Llamatron Surreal Enemies Pack**:
  - **Spike Hedgehog** (`spiker`): fast rolling bio-enemy that shatters into an 8-way radial spike burst on death (suppressed by EMP stun / Freeze).
  - **Mandelbrot** (`mandelbrot`, "M-Set Fractal"): weaving fractal enemy that emits a retro shriek and counter-fires an aimed bolt when struck directly (1.05s cooldown).
  - **16-Ton Weight** (`weight16`): telegraphed overhead sky-drop hazard slamming down after 1.45s, crushing enemies (`340` dmg) or damaging the player underneath.
  - **Neon Baiter** (`baiter`): high-speed swooping anti-stall pursuer warping in on non-boss waves dragging past 50s (and appearing in Sector 26 / Survival L9+).
- [x] **Track J — Llamatron Personality & Psychedelic Juice**:
  - **Playable Cyber-Llama Toggle**: Switch between `Soldier` and `Cyber-Llama` hero sprites on the Title and Pause screens (persisted in `localStorage` under `crimsotron.avatar`, with a brief chroma-strobe flash and pink dash sparkles).
  - **Psychedelic Chroma-Cycling Border Strobes**: Dual-layer HSL neon strobes across the arena perimeter (and bloom pass) triggered by Herd Waves, high rescue combos (`4+`), Floyd Prisms, Smart Bombs, and Nukes.
  - **Llamasoft SFX & Cheeky Callouts**: Per-species Beastie bleat pitch/timbre (`sheep`, `goat`, `camel`, `llama`), shimmering Floyd rainbow chord, Smart Bomb/Nuke strobe chord, and floating callouts (`GROOVY!`, `MINT!`, `FLOYD!`, `ZAP-O-RAMA!`, `HERD WAVE!`).
