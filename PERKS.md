# CRIMSOTRON — Perks Guide

Complete reference for all **69 perks** (**33** starters + **36** quest-unlocked), including full Crimsonland 57-perk parity plus Crimsotron elemental, drop, and Llamatron originals.

Generated from live definitions in [`src/sim/data/perks.ts`](src/sim/data/perks.ts) and [`src/sim/data/quests.ts`](src/sim/data/quests.ts).

---

## How Perks Work

- **Banked, Non-Blocking Picks**: Leveling up never interrupts combat. Picks stack up and show a top-right **`YOU HAVE A PERK · [TAB]`** / **`[SELECT]`** button.
- **Defer Without Rerolling**: Press `ESC` / `B` inside the perk screen to close and save your current rolled choices for later.
- **XP Curve**: `round(220 + 140 × level^1.65)` XP per level.
- **Choice Count**: Shows **4** choices by default, **5** with **Perk Expert**, and **6** with **Perk Master** (selectable with `1`–`6`, arrows/D-pad + `Enter`/`A`, or mouse/touch).

### Keeping Perks in Quest Mode

- **One perk per quest, for good**: clear a quest and keep one of the perks you picked in it. If you didn't pick any, you choose from 4 random unlocked perks. Your other picks reset.
- **Replays never add more**: each quest gives its perk once, and a quest only starts with the perks kept in the quests *before* it. Quest 2.1 always starts with 10 at most.
- **Can't be kept**: one-shot perks (such as Instant Winner and Bandage), perks that need another perk you haven't kept yet, and My Favourite Weapon, which would leave you stuck with the starting pistol.
- **Decide later**: a skipped choice comes back before the next quest that needs it.
- **Sandbox Unlock**: jump ahead and you get one banked pick for each quest you skipped.

---

## Prerequisite Chains & Exclusion Rules

### Prerequisite Chains
- **Dodger** (`dodger`) → **Ninja** (`ninja`)
- **Perk Expert** (`perk_expert`) → **Perk Master** (`perk_master`)
- **Regeneration** (`regeneration`) → **Greater Regen** (`greater_regeneration`)

### Excluded from Quest Mode (6)
**Grim Deal** (`grim_deal`), **Fatal Lottery** (`fatal_lottery`), **Final Revenge** (`final_revenge`), **Highlander** (`highlander`), **Breathing Room** (`breathing_room`), **Death Clock** (`death_clock`).

### Blocked by Death Clock (11)
**Regeneration** (`regeneration`), **Thick Skinned** (`thick_skinned`), **Grim Deal** (`grim_deal`), **Fatal Lottery** (`fatal_lottery`), **Infernal Contract** (`infernal_contract`), **Ammunition Within** (`ammunition_within`), **Highlander** (`highlander`), **Jinxed** (`jinxed`), **Greater Regen** (`greater_regeneration`), **Breathing Room** (`breathing_room`), **Bandage** (`bandage`).

### One-Shot Perks (8)
**Instant Winner** (`instant_winner`), **Grim Deal** (`grim_deal`), **Fatal Lottery** (`fatal_lottery`), **Random Weapon** (`random_weapon`), **Infernal Contract** (`infernal_contract`), **Breathing Room** (`breathing_room`), **Bandage** (`bandage`), **Lifeline 50-50** (`lifeline_50_50`).

---

## All 69 Perks by Category

### WEAPON — 20 Perks

| Perk | ID | Max Stacks | Element | Unlock | Rules / Flags | Effect |
| :--- | :--- | :---: | :---: | :--- | :--- | :--- |
| **Anxious Loader** | `anxious_loader` | 1 | — | Starter | — | Tap fire while reloading to shave 0.06s per press. |
| **Bloody Mess** | `bloody_mess` | 1 | — | Starter | — | +12% global damage & +20% XP from kills. |
| **Extended Mags** | `extended_mags` | 2 | — | Starter | — | +25% clip size on every weapon. |
| **Fast Loader** | `fast_loader` | 1 | — | Starter | — | Reload time is 28% shorter across all weapons. |
| **Hot Swap** | `hot_swap` | 1 | — | Starter | — | Holstered guns reload automatically; swap grants +25% RoF. |
| **Living Fortress** | `living_fortress` | 1 | — | Starter | — | Standing still ramps weapon dmg +5%/s (up to 2.5x). |
| **Random Weapon** | `random_weapon` | 99 | — | Starter | One-Shot | One-shot: equips a random unlocked gun (not pistol). |
| **Regression Bullets** | `regression_bullets` | 1 | — | Starter | — | Keep firing while reloading by spending XP. |
| **Ricochet** | `ricochet` | 1 | — | Starter | — | Projectiles bounce off arena walls (+1 bounce). |
| **Sharpshooter** | `sharpshooter` | 1 | — | Starter | — | Locks spread & adds laser sight + 12% crit. -5% fire rate. |
| **Trigger Happy** | `trigger_happy` | 2 | — | Starter | — | +14% fire rate across every weapon. |
| **Piercing Core** | `piercing_core` | 1 | — | Quest 1.3 (*Target Practice*) | — | Bullets & lasers pierce +1 additional enemy. |
| **Uranium Bullets** | `uranium_bullets` | 1 | — | Quest 1.3 (*Target Practice*) | — | +45% direct weapon damage across all guns. |
| **Barrel Greaser** | `barrel_greaser` | 1 | — | Quest 2.1 (*Two Fronts*) | — | +30% weapon damage and +55% projectile speed. |
| **Ammunition Within** | `ammunition_within` | 1 | — | Quest 2.6 (*Lead Rain*) | No Death Clock | Keep firing while reloading by spending HP. |
| **My Fav Weapon** | `my_favourite_weapon` | 1 | — | Quest 3.3 (*Scorched Earth*) | — | +25% clip size (min +2), refills now. Guns stop dropping. |
| **Angry Reloader** | `angry_reloader` | 1 | — | Quest 3.4 (*Close Quarters*) | — | Mid-reload (>0.5s) bursts a radial plasma ring. |
| **Stationary Reload** | `stationary_reloader` | 1 | — | Quest 3.5 (*Homing Barrage*) | — | Reload speed triples (3x) while standing still. |
| **Man Bomb** | `man_bomb` | 1 | — | Quest 3.8 (*Living Fortress*) | — | Stand still 3s to emit a 12-bolt plasma nova ring. |
| **Glass Cannon** | `glass_cannon` | 1 | — | Quest 3.9 (*High Risk*) | — | +30% total damage, -25 max HP. |

### ELEMENT — 16 Perks

| Perk | ID | Max Stacks | Element | Unlock | Rules / Flags | Effect |
| :--- | :--- | :---: | :---: | :--- | :--- | :--- |
| **Final Revenge** | `final_revenge` | 1 | — | Starter | No Quest | On melee death, detonate a massive 512px blast. |
| **Fire Cough** | `fire_cough` | 1 | Fire | Starter | — | Every 2.2–4.8s coughs a blazing firebolt toward aim. |
| **Poison Bullets** | `poison_bullets` | 1 | Poison | Starter | — | 1-in-6 chance on hit to inflict stacking venom DoT. |
| **Pyromaniac** | `pyromaniac` | 2 | Fire | Quest 1.5 (*Llama Rescue*) | — | +25% fire damage, longer burns & bigger napalm. |
| **Toxic Avenger** | `toxic_avenger` | 2 | Poison | Quest 1.7 (*Bio-Hazard*) | — | +25% poison & acid damage. Bigger toxic death clouds. |
| **High Voltage** | `high_voltage` | 2 | Lightning | Quest 1.9 (*Short Circuit*) | — | Lightning jumps +1 target and deals +20% damage. |
| **Hot Tempered** | `hot_tempered` | 1 | Fire | Quest 1.9 (*Short Circuit*) | — | Every 3–7.5s fires an 8-bolt radial energy ring. |
| **EMP Overcharge** | `emp_overcharge` | 1 | EMP | Quest 2.1 (*Two Fronts*) | — | +30% EMP radius & stun time; clears wider bullet arcs. |
| **Elemental Catalyst** | `elemental_catalyst` | 1 | — | Quest 2.10 (*Iron Citadel*) | — | +35% synergy combo damage & +30% radius. |
| **Chrono Mastery** | `chrono_mastery` | 1 | Time-Slow | Quest 2.3 (*Chrono Drift*) | — | Longer slows; dashing leaves a time-dilation bubble. |
| **Veins of Poison** | `veins_of_poison` | 1 | Poison | Quest 2.3 (*Chrono Drift*) | — | Unshielded melee attackers are poisoned (strong w/ Toxic Av.). |
| **Radioactive** | `radioactive` | 1 | Poison | Quest 2.5 (*Nuclear Glow*) | — | Glowing green aura melts nearby enemies (95px). |
| **Evil Eyes** | `evil_eyes` | 1 | Time-Slow | Quest 2.7 (*Gaze of Steel*) | — | Enemy under your aim ray freezes in place. |
| **Plaguebearer** | `plaguebearer` | 1 | Poison | Quest 2.9 (*Contagion*) | — | Enemies touching you flee & spread contagion. |
| **Pyrokinetic** | `pyrokinetic` | 1 | Fire | Quest 3.2 (*Pyroclasm*) | — | Aimed enemy erupts into flames every 0.65s. |
| **Volatile Toss** | `volatile_toss` | 1 | — | Quest 3.6 (*Grenadier*) | — | Dropped weapons detonate as elemental grenades! |

### SURVIVAL — 17 Perks

| Perk | ID | Max Stacks | Element | Unlock | Rules / Flags | Effect |
| :--- | :--- | :---: | :---: | :--- | :--- | :--- |
| **Dodger** | `dodger` | 2 | — | Starter | — | +8% speed, -18% dash CD, and 20% melee dodge. |
| **Lifeline 50-50** | `lifeline_50_50` | 1 | — | Starter | One-Shot | One-shot: vaporizes every other non-boss (<=500 HP). |
| **Long Dist. Runner** | `long_distance_runner` | 1 | — | Starter | — | Sustained running ramps speed up +35%. |
| **Regeneration** | `regeneration` | 1 | — | Starter | No Death Clock | Slowly regenerates 1.2 HP per second. |
| **Thick Skinned** | `thick_skinned` | 1 | — | Starter | No Death Clock | +20 max HP (heals +20) and -18% damage taken. |
| **Tough Reloader** | `tough_reloader` | 1 | — | Starter | — | Take half damage (50%) while reloading. |
| **Unstoppable** | `unstoppable` | 1 | — | Starter | — | Taking damage no longer widens weapon spread bloom. |
| **Vampiric** | `vampiric` | 1 | — | Starter | — | Heal +2 HP for every 8 enemies eliminated. |
| **Bandage** | `bandage` | 1 | — | Quest 1.2 (*Thermal Breach*) | No Death Clock, One-Shot | One-shot: immediately heals 15–50 HP. |
| **Greater Regen** | `greater_regeneration` | 1 | — | Quest 2.10 (*Iron Citadel*) | Requires Regeneration, No Death Clock | Doubles Regeneration healing rate (2.4 HP/s). |
| **Ninja** | `ninja` | 1 | — | Quest 2.5 (*Nuclear Glow*) | Requires Dodger | 33% melee dodge chance (replaces Dodger odds). |
| **Highlander** | `highlander` | 1 | — | Quest 2.8 (*Split Decision*) | No Quest, No Death Clock | Melee hits deal 0 dmg, but 10% chance of instant death. |
| **Reflex Boosted** | `reflex_boosted` | 1 | — | Quest 3.1 (*Rail Corridor*) | — | Enemies and enemy shots move 10% slower permanently. |
| **Ion Nova** | `ion_nova` | 1 | — | Quest 3.10 (*Omega Protocol*) | — | Taking damage emits an EMP shockwave clearing bullets. |
| **Breathing Room** | `breathing_room` | 1 | — | Quest 3.2 (*Pyroclasm*) | No Quest, No Death Clock, One-Shot | One-shot: lose 2/3 HP, vaporize all non-boss enemies. |
| **Mr. Melee** | `mr_melee` | 1 | — | Quest 3.4 (*Close Quarters*) | — | Melee attackers eat a 30-dmg shock counter-blast. |
| **Death Clock** | `death_clock` | 1 | — | Quest 3.6 (*Grenadier*) | No Quest | Immune to hits, but HP drains to 0 in 30s. Blocks 11 perks. |

### UTILITY — 16 Perks

| Perk | ID | Max Stacks | Element | Unlock | Rules / Flags | Effect |
| :--- | :--- | :---: | :---: | :--- | :--- | :--- |
| **Bonus Magnet** | `bonus_magnet` | 1 | — | Starter | — | Strong pull radius, +30% buff duration & extra drop rolls. |
| **Buddy Droid** | `buddy_droid` | 1 | — | Starter | — | Permanent Llamatron helper droid shoots foes & rescues Beasties. |
| **Fatal Lottery** | `fatal_lottery` | 99 | — | Starter | No Quest, No Death Clock, One-Shot | 50/50 coin flip: +5,000 score & +10k XP, or death. |
| **Grim Deal** | `grim_deal` | 1 | — | Starter | No Quest, No Death Clock, One-Shot | One-shot: +18% score & XP, then instant death. |
| **Infernal Contract** | `infernal_contract` | 1 | — | Starter | No Death Clock, One-Shot | +3 levels & +3 banked perks, drops HP to 1 & shield to 0. |
| **Instant Winner** | `instant_winner` | 99 | — | Starter | One-Shot | One-shot: immediately grants +1,250 score & +2,500 XP. |
| **Lean Mean Exp** | `lean_mean_exp` | 1 | — | Starter | — | Generates +10 XP every 0.25s (40 XP/s) continuously. |
| **Perk Expert** | `perk_expert` | 1 | — | Starter | — | Perk selection shows 5 choices instead of 4. |
| **Shepherd** | `shepherd` | 1 | — | Starter | — | Rescues heal +12 HP and boost speed & damage briefly. |
| **Swift Learner** | `swift_learner` | 1 | — | Starter | — | +20% XP earned from kills and rescues. |
| **Telekinetic** | `telekinetic` | 1 | — | Starter | — | Hold aim on XP/powerups for 0.55s to snatch from afar. |
| **Doctor** | `doctor` | 1 | — | Quest 1.5 (*Llama Rescue*) | — | +20% weapon damage & HP bar below aimed enemy. |
| **Monster Vision** | `monster_vision` | 1 | — | Quest 1.7 (*Bio-Hazard*) | — | Highlights every enemy with a bright yellow halo. |
| **Bonus Economist** | `bonus_economist` | 1 | — | Quest 1.8 (*Static Shock*) | — | All timed powerup buffs last +50% longer. |
| **Perk Master** | `perk_master` | 1 | — | Quest 2.4 (*Shrink Ray Blues*) | Requires Perk Expert | Perk selection shows 6 choices instead of 5. |
| **Jinxed** | `jinxed` | 1 | — | Quest 2.9 (*Contagion*) | No Death Clock | Every 2.5–4.5s: 10% lose 5 HP & vaporizes a random foe. |
