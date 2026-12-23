# CRIMSOTRON — Weapons & Damage Guide

Complete reference for all **44 weapons** (**4** starters + **40** quest-unlocked), **9 damage types**, and **14 elemental synergy combos**.

Generated from live definitions in [`src/sim/data/weapons.ts`](src/sim/data/weapons.ts), [`src/sim/data/damageTypes.ts`](src/sim/data/damageTypes.ts), and [`src/sim/data/quests.ts`](src/sim/data/quests.ts).

---

## Loadout & Handling

- **3 Weapon Slots**: Switch instantly with `1`–`3`, Mouse Wheel, `LB`/`RB`, `D-Pad ◀ ▶`, or `Y`.
- **Drop & Swap**: Drop the active gun onto the arena with `G`/`Q`/`B` (always keeps a fallback weapon). Swap with nearby crates using `E`/`X`.
- **Volatile Toss**: With the **Volatile Toss** perk, dropped weapons arm and detonate as elemental grenades matching their damage type. The fallback pistol can be thrown too, once every 1.5s.
- **Accuracy Bloom**: Sustained fire widens weapon spread unless locked by **Sharpshooter** or protected from hit-flinch by **Unstoppable**.
- **Burst DPS**: Calculated as `round(damage × pellets × fireRate)` before armor/tag multipliers, reload downtime, perks, or DoT/synergy damage.

---

## 9 Damage Types & Tag Multipliers

| Damage Type | Tag | vs Bio | vs Robot | vs Armored | vs Shielded | Effect |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **Bullet** | `BLT` | 1.0x | 1.0x | 0.62x | 0.78x | High knockback, crit-capable (1.75x). Resisted by armored. |
| **Fire** | `FIR` | 1.35x | 1.0x | 0.85x | 1.0x | 1.35x vs bio. Applies Burning DoT & creates flame pools. |
| **Laser** | `LSR` | 1.0x | 1.0x | 1.1x | 1.35x | 1.35x vs shielded. Fast piercing energy beams. |
| **Acid** | `ACD` | 1.15x | 1.0x | 1.5x | 1.0x | 1.5x vs armored. Corrodes (+35% dmg taken) & leaves puddles. |
| **EMP** | `EMP` | 0.2x | 1.55x | 1.0x | 1.65x | 1.55x vs robot, 1.65x vs shielded (stuns & clears bullets). 0.2x vs bio (no stun). |
| **Time-Slow** | `TIM` | 1.0x | 1.0x | 1.0x | 1.0x | Slows enemies 55% & spawns time-dilation bubbles. |
| **Poison** | `PSN` | 1.35x | 0.2x | 1.0x | 1.0x | 1.35x vs bio (stacks 5x Venom & clouds). 0.2x vs robot (no poison). |
| **Lightning** | `LTG` | 1.0x | 1.25x | 1.0x | 1.2x | Chains instant arcs to nearby targets. |
| **Explosion** | `EXP` | 1.2x | 1.05x | 1.4x | 0.85x | 1.4x vs armored & 1.2x vs bio clusters. Heavy blast radius & knockback. |

---

## 14 Elemental Synergy Combos

All synergy reactions respect a `1.8s` per-enemy cooldown and scale strongly with **Elemental Catalyst** (`+35%` damage, `+30%` radius).

| Synergy | Elements | Effect |
| :--- | :--- | :--- |
| **TOXIC BLAST** | Fire + Poison | Fire + Poison triggers an explosive ignition burst. |
| **ELECTROLYSIS** | Acid + Lightning | Acid + Lightning deals +50% arc dmg and +1 chain jump. |
| **SHATTER BEAM** | EMP + Laser | EMP + Laser triggers +50% critical laser burst. |
| **EXECUTION** | Time-Slow + Bullet | Time-Slow + Bullet deals +40% crit execution damage. |
| **THERMITE MELT** | Fire + Acid | Fire + Acid deals +25% crit, 64px blast & brief scorching crater. |
| **THERMAL SHOCK** | Fire + Time-Slow | Fire + Time-Slow deals +30% crit & spreads slow. |
| **PLASMA OVERLOAD** | Lightning + Fire | Lightning + Burning deals +20% crit & arcs to nearby foes. |
| **NEUROTOXIN** | EMP + Poison | EMP + Poison spreads venom stacks across an 85px wave. |
| **STASIS LOCK** | EMP + Time-Slow | EMP + Time-Slow drops a time bubble (clears bullets w/ Catalyst/EMP). |
| **ARMOR SHRED** | Bullet + Acid | Bullet + Acid deals +25% crit & splashes corrosive shrapnel. |
| **SUPERCONDUCTOR** | Lightning + Time-Slow | Lightning + Time-Slow deals +30% crit & arcs to nearby foes. |
| **PLAGUE MELT** | Acid + Poison | Acid + Poison adds +2 Venom stacks & spawns a poison cloud. |
| **SHRAPNEL BURST** | Explosion + Acid | Explosion + Acid deals +35% crit & sprays 6 piercing shrapnel shards. |
| **FUEL-AIR BLAST** | Explosion + Fire | Explosion + Fire triggers +30% crit thermobaric blast & flame pool. |

---

## All 44 Weapons by Damage Type

### Bullet (`BLT`) — 9 Weapons

| Weapon | ID | Tier | Damage | RoF (/s) | Burst DPS | Clip / Reload | Pierce | Unlock | Notes |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- | :--- |
| **Pulse Pistol** | `pulse_pistol` | T1 | 38 | 1.85 | 70 | 12 / 1.25s | 0 | Starter | Deliberate, heavy-hitting sidearm. Make every shot count. |
| **Assault Rifle** | `assault_rifle` | T2 | 15 | 8.2 | 123 | 25 / 1.15s | 0 | Starter | Fast, accurate 25-round service rifle. |
| **Rapid SMG** | `rapid_smg` | T2 | 11 | 10.5 | 116 | 38 / 1s | 0 | Starter | High-rate bullet hose for clearing early waves. |
| **Sawed-off Shotgun** | `sawed_off` | T2 | 14 × 10 | 1.2 | 168 | 8 / 1.65s | 0 | Quest 1.1 (*Boot Sector*) | Wide 10-pellet crowd sweeper with brutal knockback. |
| **Scattergun** | `scattergun` | T2 | 16 × 6 | 1.45 | 139 | 8 / 1.45s | 0 | Starter | 6-pellet cone blast with punishing knockback. |
| **Blade Gun** | `blade_gun` | T4 | 44 | 2.9 | 128 | 6 / 2.4s | 4 | Quest 2.4 (*Shrink Ray Blues*) | Piercing saw-blades dealing a 3.2x finisher on last hit. |
| **Jackhammer** | `jackhammer` | T4 | 15 × 4 | 5.8 | 348 | 16 / 2.5s | 0 | Quest 2.3 (*Chrono Drift*) | Automatic 4-pellet shotgun with a heavy 2.5s reload. |
| **Mean Minigun** | `mean_minigun` | T4 | 34 | 10.5 | 357 | 120 / 3.6s | 1 | Quest 2.6 (*Lead Rain*) | Heavy rounds at minigun speed. Slows move speed while held. |
| **Vulcan Minigun** | `vulcan_minigun` | T4 | 14 | 15.5 | 217 | 90 / 1.65s | 1 | Quest 2.6 (*Lead Rain*) | Relentless lead storm with a massive 90-round drum. |

### Fire (`FIR`) — 8 Weapons

| Weapon | ID | Tier | Damage | RoF (/s) | Burst DPS | Clip / Reload | Pierce | Unlock | Notes |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- | :--- |
| **Blow Torch** | `blow_torch` | T3 | 11 × 2 | 16 | 352 | 70 / 1.35s | 2 | Quest 1.6 (*Corrosion Pit*) | Short-range, scorching jet with huge ammo reserves. |
| **Dragonbreath** | `dragonbreath` | T3 | 10 × 2 | 12 | 240 | 48 / 1.25s | 2 | Quest 1.2 (*Thermal Breach*) | Blazing flame stream that ignites crowds & bio-foes. |
| **Incendiary Grenade** | `incendiary_grenade` | T3 | 76 | 1.1 | 84 | 6 / 1.6s | 0 | Quest 1.2 (*Thermal Breach*) | Bouncing firebomb detonating in a 96px blast & flame pool. |
| **Rocket Launcher** | `rocket_launcher` | T4 | 95 | 1.35 | 128 | 5 / 1.25s | 0 | Quest 1.10 (*Overseer Prototype*) | Accelerating rockets detonating in a 96px blast. |
| **Seeker Rockets** | `seeker_rockets` | T4 | 46 | 3.1 | 143 | 8 / 1.2s | 0 | Quest 2.7 (*Gaze of Steel*) | Rapid single homing rockets that hunt the nearest foe. |
| **Napalm Launcher** | `napalm_launcher` | T5 | 58 | 2 | 116 | 8 / 1.35s | 0 | Quest 3.3 (*Scorched Earth*) | Explosive shells carpeting the floor in burning napalm. |
| **Rocket Minigun** | `rocket_minigun` | T5 | 28 | 7.6 | 213 | 16 / 1.75s | 0 | Quest 3.2 (*Pyroclasm*) | Rapid accelerating mini-rockets saturating entire waves. |
| **Seeker Swarm** | `seeker_swarm` | T5 | 34 × 3 | 1.85 | 189 | 12 / 1.35s | 0 | Quest 3.5 (*Homing Barrage*) | Fires 3 homing micro-rockets that curve into targets. |

### Laser (`LSR`) — 8 Weapons

| Weapon | ID | Tier | Damage | RoF (/s) | Burst DPS | Clip / Reload | Pierce | Unlock | Notes |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- | :--- |
| **Prism Laser** | `prism_laser` | T3 | 25 | 5.2 | 130 | 22 / 1.05s | 3 | Quest 1.1 (*Boot Sector*) | Fast piercing ruby bolts. Shreds shielded targets. |
| **Multi-Plasma** | `multi_plasma` | T4 | 34 | 1.75 | 60 | 8 / 1.35s | 1 | Quest 2.2 (*Time Warp*) | Fires a 5-bolt fan: 3 heavy plasma + 2 fast outer bolts. |
| **Plasma Minigun** | `plasma_minigun` | T4 | 24 | 8.8 | 211 | 32 / 1.3s | 1 | Quest 2.10 (*Iron Citadel*) | Relentless stream of piercing plasma bolts. |
| **Splitter Gun** | `splitter_gun` | T4 | 38 | 2.9 | 110 | 14 / 1.2s | 0 | Quest 2.8 (*Split Decision*) | Shots split into two angled daughter bolts on impact. |
| **Gauss Shotgun** | `gauss_shotgun` | T5 | 56 × 5 | 1.05 | 294 | 4 / 2s | 6 | Quest 3.8 (*Living Fortress*) | 5 supersonic rail slugs punching straight through crowds. |
| **Helios Rail** | `helios_rail` | T5 | 118 | 1.55 | 183 | 8 / 1.3s | ∞ | Quest 3.1 (*Rail Corridor*) | Instant super-heated rail beam piercing entire lines. |
| **Plasma Cannon** | `plasma_cannon` | T5 | 195 | 1.1 | 215 | 3 / 2.5s | 0 | Quest 3.10 (*Omega Protocol*) | Colossal bolt bursting into a 12-bolt plasma ring on hit. |
| **Plasma Shotgun** | `plasma_shotgun` | T5 | 22 × 12 | 2 | 528 | 8 / 2.7s | 1 | Quest 3.1 (*Rail Corridor*) | 12-bolt plasma burst with devastating close-range punch. |

### Acid (`ACD`) — 2 Weapons

| Weapon | ID | Tier | Damage | RoF (/s) | Burst DPS | Clip / Reload | Pierce | Unlock | Notes |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- | :--- |
| **Acid Grenade** | `acid_grenade` | T3 | 74 | 1.05 | 78 | 6 / 1.65s | 0 | Quest 1.7 (*Bio-Hazard*) | Bouncing acid canister leaving a corrosive 98px splash & puddle. |
| **Acid Sprayer** | `acid_sprayer` | T3 | 19 | 4.5 | 86 | 20 / 1.2s | 0 | Quest 1.6 (*Corrosion Pit*) | Melts armor (+35% vuln) and leaves acid puddles. |

### EMP (`EMP`) — 7 Weapons

| Weapon | ID | Tier | Damage | RoF (/s) | Burst DPS | Clip / Reload | Pierce | Unlock | Notes |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- | :--- |
| **EMP Grenade** | `emp_grenade` | T3 | 68 | 1 | 68 | 5 / 1.75s | 0 | Quest 1.9 (*Short Circuit*) | Bouncing EMP charge stunning bots & erasing bullets in 118px. |
| **Ion Rifle** | `ion_rifle` | T3 | 38 | 2.6 | 99 | 8 / 1.3s | 0 | Quest 1.4 (*Venom Alley*) | Ion bolts discharging a 78px EMP splash on impact. |
| **Pulse Gun** | `pulse_gun` | T3 | 16 | 9.5 | 152 | 16 / 0.15s | 0 | Quest 2.1 (*Two Fronts*) | Pinpoint pushback pulses with an instant 0.15s reload. |
| **EMP Disruptor** | `emp_disruptor` | T4 | 32 | 2.1 | 67 | 10 / 1.25s | 0 | Quest 1.10 (*Overseer Prototype*) | Pulsing shockwave orb: stuns bots & deletes enemy shots. |
| **Ion Minigun** | `ion_minigun` | T4 | 18 | 9.2 | 166 | 24 / 1.65s | 0 | Quest 2.5 (*Nuclear Glow*) | Rapid ion bolts with 52px EMP splash each. |
| **Ion Cannon** | `ion_cannon` | T5 | 130 | 1.05 | 137 | 3 / 2.6s | 0 | Quest 3.7 (*Eye of the Storm*) | Heavy ion blast erasing enemy bullets in a 135px radius. |
| **Ion Shotgun** | `ion_shotgun` | T5 | 24 × 8 | 1.25 | 240 | 10 / 1.85s | 0 | Quest 3.9 (*High Risk*) | 8 ion pellets each triggering a 52px EMP splash. |

### Time-Slow (`TIM`) — 2 Weapons

| Weapon | ID | Tier | Damage | RoF (/s) | Burst DPS | Clip / Reload | Pierce | Unlock | Notes |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- | :--- |
| **Chrono Carbine** | `chrono_carbine` | T4 | 21 | 5 | 105 | 24 / 1.1s | 1 | Quest 2.2 (*Time Warp*) | Slows foes; every 4th shot drops a time-dilation bubble. |
| **Shrinkifier 5K** | `shrinkifier` | T4 | 24 | 3.8 | 91 | 18 / 1.15s | 0 | Quest 2.4 (*Shrink Ray Blues*) | Shrinks enemies on hit; tiny foes pop cleanly! |

### Poison (`PSN`) — 1 Weapons

| Weapon | ID | Tier | Damage | RoF (/s) | Burst DPS | Clip / Reload | Pierce | Unlock | Notes |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- | :--- |
| **Venom Needler** | `venom_needler` | T3 | 12 | 7.8 | 94 | 30 / 0.95s | 1 | Quest 1.4 (*Venom Alley*) | Bio-darts stacking up to 5x Venom DoT & toxic clouds. |

### Lightning (`LTG`) — 2 Weapons

| Weapon | ID | Tier | Damage | RoF (/s) | Burst DPS | Clip / Reload | Pierce | Unlock | Notes |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- | :--- |
| **Arc Tesla** | `arc_tesla` | T4 | 30 | 3.5 | 105 | 16 / 1.15s | 0 | Quest 1.8 (*Static Shock*) | Instant chain-lightning jumping across 4 targets. |
| **Stormcaster** | `stormcaster` | T5 | 36 | 1.35 | 49 | 6 / 1.4s | ∞ | Quest 3.7 (*Eye of the Storm*) | Ball lightning zapping nearby foes & ending in EMP nova. |

### Explosion (`EXP`) — 5 Weapons

| Weapon | ID | Tier | Damage | RoF (/s) | Burst DPS | Clip / Reload | Pierce | Unlock | Notes |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- | :--- |
| **Frag Grenade** | `frag_grenade` | T2 | 90 | 1.15 | 103 | 6 / 1.55s | 0 | Quest 1.3 (*Target Practice*) | Bouncing hand grenade slowing to a 92px shrapnel blast. |
| **Thumper GL** | `grenade_launcher` | T3 | 114 | 1.35 | 154 | 6 / 1.8s | 0 | Quest 1.5 (*Llama Rescue*) | 40mm breech launcher lobbing high-impact 104px blast shells. |
| **Concussion Cannon** | `concussion_cannon` | T4 | 122 | 0.95 | 116 | 5 / 1.9s | 0 | Quest 3.4 (*Close Quarters*) | Heavy shockwave shell blasting a 138px wave with massive knockback. |
| **Siege Mortar** | `siege_mortar` | T4 | 165 | 0.72 | 119 | 4 / 2.15s | 0 | Quest 2.9 (*Contagion*) | High-arc artillery shell flying over crowds to slam a 132px crater. |
| **Cluster Mortar** | `cluster_mortar` | T5 | 140 | 0.62 | 87 | 3 / 2.35s | 0 | Quest 3.6 (*Grenadier*) | Heavy mortar bursting into 5 scattering bomblets across the arena. |

---

## Power-Up Combos

These two timed pickups can run at the same time:

- **Fire Bullets**: shots deal fire damage and ignite, including Helios Rail beams and Arc Tesla chains, so they can set off the fire combos. EMP Disruptor and EMP Grenade keep their full blast and stun, and add a fire hit worth **50%** of it. Other special effects, such as acid puddles and Stormcaster zaps, keep their own damage type.
- **3-Way Shot**: every gun gets two extra side shots at **78%** damage. Helios Rail fires three beams. Arc Tesla throws three chains that spread to enemies not hit yet, or all strike a lone target. Multi-Plasma widens to a **7-bolt fan**.

---

## Signature Special Mechanics

- **Mean Minigun** (`mean_minigun`): Massive 120-round drum at 10.5/s, but reduces player movement speed to **0.55×** while equipped.
- **Blade Gun** (`blade_gun`): Piercing saw-blades that deal a **3.2× finisher** on their final hit.
- **Pulse Gun** (`pulse_gun`): Zero-spread pushback bolts with a near-instant **0.15s** reload.
- **Helios Rail** (`helios_rail`): Instant hitscan beam with infinite pierce and snowballing piercing damage across lined-up crowds.
- **Shrinkifier 5K** (`shrinkifier`): Shrinks targets on each hit; tiny foes pop cleanly (suppressing death-split).
- **Splitter Gun** (`splitter_gun`): Impact splits shots into two angled daughter bolts (up to generation 2).
- **Plasma Cannon** (`plasma_cannon`): Heavy slow orb that erupts into a **12-bolt plasma ring** on impact.
- **Ion Cannon** (`ion_cannon`): High-impact EMP orb erasing enemy projectiles within a **135px** radius.
- **Stormcaster** (`stormcaster`): Slow ball-lightning orb zapping nearby foes continuously before ending in an EMP nova.
- **Multi-Plasma** (`multi_plasma`): Fires a **5-bolt fan** (3 heavy center plasma bolts + 2 fast outer bolts).
- **Frag Grenade** (`frag_grenade`), **Incendiary Grenade** (`incendiary_grenade`), **Acid Grenade** (`acid_grenade`), **EMP Grenade** (`emp_grenade`) & **Thumper GL** (`grenade_launcher`): Color-coded bouncing canisters with exponential velocity drag and blinking fuse sparks. Incendiary/Acid leave matching elemental puddles; EMP wipes enemy bullets and stuns bots even on fuse expiry.
- **Siege Mortar** (`siege_mortar`) & **Cluster Mortar** (`cluster_mortar`): High-arc lobbed shells flying **over** ground enemies to land at your aimed distance (`120–440px`) with a pulsing danger ring; Cluster Mortar splits into **5** scattering bomblets.
- **Concussion Cannon** (`concussion_cannon`): Heavy shockwave shell dealing **138px** blast radius, massive knockback (`340`), and a brief `0.65s` stagger slow.
