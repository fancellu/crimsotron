# CRIMSOTRON

A retro-pixel twin-stick arena shooter fusing **Robotron 2084**, **Llamatron**, and **Crimsonland** — powered by **TypeScript 7.1.2**, **Vite 8.4.4**, **WebGL2 GLSL** post-processing, **procedural WebAudio**, multi-input controls (Mouse+Keyboard, Gamepad, Touch), and a built-in headless **BalanceBot**.

Zero external image or sound assets — every pixel sprite, floor texture, shader effect, sound effect, and synthwave track is generated in code.

---

## Screenshots

| Title Screen (Live Bot Attract Mode) | Quest Mode (30 Quests Across 3 Tiers) |
| :---: | :---: |
| ![CRIMSOTRON Title Screen](docs/title-screen.png) | ![Quest Mode Selection](docs/quest-select.png) |

| Elemental Combat (`FIRE BULLETS!` + Blood Spray) | Playable Cyber-Llama & Explosives (`SHATTER BEAM!`) |
| :---: | :---: |
| ![Sector 11 Elemental Combat](docs/elemental-combat.png) | ![Cyber-Llama Explosive Combat](docs/cyber-llama-explosions.png) |

| CRT Arcade Shader Mode (`F2`) | Final Boss Fight (**OMEGA-TRON ×2**) |
| :---: | :---: |
| ![CRT Arcade Mode](docs/crt-arcade-mode.png) | ![OMEGA-TRON Boss Fight](docs/boss-fight.png) |

| Level-Up Perk Selection | Unlocked Arsenal (44 Weapons & 69 Perks) |
| :---: | :---: |
| ![Perk Selection Modal](docs/perk-selection.png) | ![Unlocked Arsenal Armory](docs/armory-unlocks.png) |

| Psychedelic Chroma-Strobe, `NUKE!`, `ZAP-O-RAMA!` & 16-Ton Weight Slam |
| :---: |
| ![Psychedelic Chroma-Strobe Nuke](docs/chroma-nuke.png) |

*All screenshots captured directly from the live WebGL2/GLSL build driven by the built-in `BalanceBot` (`?bot=1`, `?level=N`, `?crt=0|1|2`, `?avatar=llama`, `?weapons=...`, `?perks=...`, `?holdPerk=1`).*

---

## Features

- **Crisp Retro-Pixel + GLSL Visuals**: Procedurally painted pixel sprites with multi-frame animations, persistent arena carnage decals (directional crimson blood pools & spray, scorch craters, oil burns, acid stains, EMP rings, brass shells), emissive bloom, shockwave UV distortion, dynamic 2D lighting, Chrono Time-Slow grading, and toggleable CRT Arcade mode (`F2`).
- **9 Damage Types & 14 Elemental Synergies**:
  - `Bullet`, `Fire`, `Laser`, `Acid`, `EMP`, `Time-Slow`, `Poison`, `Lightning`, `Explosion`
  - Combos: **Fire + Poison** (*Toxic Blast*), **Acid + Lightning** (*Electrolysis*), **EMP + Laser** (*Shatter Beam*), **Time-Slow + Bullet** (*Execution*), **Fire + Acid** (*Thermite Melt*), **Fire + Time-Slow** (*Thermal Shock*), **Lightning + Fire** (*Plasma Overload*), **EMP + Poison** (*Neurotoxin*), **EMP + Time-Slow** (*Stasis Lock*), **Bullet + Acid** (*Armor Shred*), **Lightning + Time-Slow** (*Superconductor*), **Acid + Poison** (*Plague Melt*), **Explosion + Acid** (*Shrapnel Burst*), **Explosion + Fire** (*Fuel-Air Blast*)
- **44 Unlockable & Droppable Weapons** ([`WEAPONS.md`](WEAPONS.md)): Start with 4 kinetic classics (*Pulse Pistol*, *Assault Rifle*, *Scattergun*, *Rapid SMG*) and unlock the remaining 40 Crimsonland, elemental, explosive (*Frag Grenade*, *Incendiary Grenade*, *Acid Grenade*, *EMP Grenade*, *Thumper GL*, *Siege Mortar*, *Concussion Cannon*, *Cluster Mortar*) & weird weapons (*Prism Laser*, *Dragonbreath*, *Plasma Cannon*, *Gauss Shotgun*, *Ion Cannon*, *Blade Gun*, *Shrinkifier 5K*, *Splitter Gun*, *Seeker Swarm*, *Helios Rail*, *Stormcaster*, etc.) by clearing **Quests**. Carry up to 3 weapons, swap on the fly, drop weapons onto the arena (`G` / `Q` / `B`), or weaponize drops as elemental grenades with **Volatile Toss**.
- **69 Perks (Banked, Non-Blocking!)** ([`PERKS.md`](PERKS.md)): Start with 33 core perks and unlock 36 elemental & Crimsonland perks via **Quests**. Leveling up never interrupts combat — picks stack up and show a top-right **`YOU HAVE A PERK · [TAB]`** / **`[SELECT]`** button so you choose when to open them (or press `ESC`/`B` to defer without losing or rerolling choices).
- **Robotron & Llamatron Chaos**: Rescue waving humans and cyber-llamas/sheep/goats/camels for escalating `1000 → 5000` rescue ladders before Brains mutate them into Progs, toggle between **Soldier** and playable **Cyber-Llama** heroes (persisted on Title & Pause), trigger psychedelic chroma-cycling arena border strobes — and dodge Spheroids, Quarks, bouncing Tanks, Spike Hedgehogs, shrieking M-Set Fractals, 16-Ton Weights, and anti-stall Baiters!
- **3 Game Modes + Persistent High Scores**: **Quest Mode** (30 handcrafted quests across 3 tiers that permanently unlock weapons & perks, ramping up to 6× the enemies with 5× the health; **keep one perk from every quest you clear** and carry your growing build into the next), **Survival** (continuous escalating Crimsonland arena with milestone waves), and **Campaign** (30 handcrafted sectors across 3 Acts & 6 boss fights) with a keyboard/controller-navigable `localStorage` High Scores table, Pause unlocks summary + full Armory viewer, and Sandbox Unlock toggle.
- **Procedural Software Audio**: WebAudio synthesizer with distinct voices for all 9 damage types, explosions, combo chimes, synth llama bleats, and an adaptive lookahead synthwave/chiptune music sequencer that slows down during Time-Slow.
- **Live Bot Demo & Headless BalanceBot**: Watch the AI play live from the title screen (`F8` to toggle anytime), or run `npm run balance` to execute multi-profile simulations and invariant checks.
- **Full Keyboard & Controller Dialog Invariant**: Every overlay/dialog (Title, Perk Picker, Pause/Settings, Victory/Game Over) is 100% navigable and actionable with either Keyboard or Controller (with live context-aware `[E]`/`[X]`/`[LB]`/`[RB]`/`[B]` prompts and visible on-screen owned-perk badges).

---

## Controls

| Action | Mouse & Keyboard | Gamepad (Twin-Stick) | Touch Screen |
| :--- | :--- | :--- | :--- |
| **Move** | `W` `A` `S` `D` or Arrow Keys *(normalized diagonals — `W+D` moves at exact 45°)* | Left Stick | Left Floating Thumbstick |
| **Aim** | Mouse Pointer | Right Stick | Right Twin-Stick Pad |
| **Fire** | Left Click / `Space` | `RT` *(or Right Stick past threshold)* | Drag Right Pad |
| **Phase Dash** | `Shift` / Right Click | `LT` / `A` | `DASH` Button |
| **Reload** | `R` | `X` | `RELOAD` Button |
| **Drop Weapon** | `G` / `Q` | `B` | `DROP` Button |
| **Swap Crate** | `E` | `X` (near crate) | `SWAP` Button |
| **Select Weapon** | `1` `2` `3` (or Numpad) / Mouse Wheel | `LB` / `RB` / `D-Pad ◀ ▶` / `Y` | Tap Weapon Slot |
| **Menus / Dialogs** | `Arrows` / `WASD` / `Tab` + `Enter` / `Space` (`Esc` back) | `L-Stick` / `D-Pad` + `A` confirm (`B` / `Start` back) | Tap Buttons |
| **Pick / Bank Perks** | `TAB` to open · `1`–`6` / `Arrows` + `Enter` (`Esc` defer) | `SELECT` to open · `D-Pad` / `L-Stick` + `A` (`B` defer) | Tap Top-Right Badge / Perk Card |
| **Pause** | `P` / `Esc` | `Start` | Pause Button |
| **Mute / CRT / Bot** | `M` / `F2` / `F8` | — | Pause Menu Settings |

---

## Getting Started

```bash
npm install
npm run dev       # Start Vite 8.4.4 dev server at http://localhost:5173
npm run build     # Type-check with TS 7.1.2 and build production bundle
npm run preview   # Preview production build
```

## Verification & Balance Testing

```bash
npm run typecheck      # Run TypeScript 7.1.2 strict check (tsc --noEmit)
npm test               # Run deterministic unit tests + BalanceBot regression gate
npm run balance        # Run full Campaign BalanceBot suite with ASCII telemetry tables
npm run balance:quests # Run sequential 30-Quest BalanceBot pacing & clear-rate suite
```

### How the `BalanceBot` Works

Inspired by [`tower-warden`'s `BalanceBot.ts`](https://github.com/fancellu/tower-warden/blob/main/src/sim/bot/BalanceBot.ts), CRIMSOTRON runs five distinct profiles through the pure headless simulation (`src/sim/GameSim.ts`):

- **`casual`**: Slower reaction speed, sloppy aim, random perks — verifies Level 1 is fun and approachable (`>= 90%` L1 clear rate).
- **`solid`**: Competent kiter using perks, dashes, and rescues.
- **`expert`**: Lead-predicting twin-stick ace using elemental counter-switching, weapon drops, and optimal perks.
- **`noPerks`**: `expert` with perks disabled — measures perk impact.
- **`pistolOnly`**: `expert` locked to starter Pulse Pistol — measures weapon progression impact.

Every tick is audited by `src/sim/bot/Invariants.ts` for `NaN`/non-finite values, arena containment, entity leaks, wave softlocks, and valid weapon state.

---

## License

MIT
