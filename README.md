# CRIMSOTRON

A retro-pixel twin-stick arena shooter fusing **Robotron 2084**, **Llamatron**, and **Crimsonland** — powered by **TypeScript 7.1.2**, **Vite 8.4.4**, **WebGL2 GLSL** post-processing, **procedural WebAudio**, multi-input controls (Mouse+Keyboard, Gamepad, Touch), and a built-in headless **BalanceBot**.

Zero external image or sound assets — every pixel sprite, floor texture, shader effect, sound effect, and synthwave track is generated in code.

---

## Screenshots

| Title Screen (Live Bot Attract Mode) | Elemental Combat (`SHATTER BEAM!` + EMP) |
| :---: | :---: |
| ![CRIMSOTRON Title Screen](docs/title-screen.png) | ![Sector 4 Elemental Combat](docs/elemental-combat.png) |

| Final Boss Fight (**OMEGA-TRON**) | Level-Up Perk Selection |
| :---: | :---: |
| ![OMEGA-TRON Boss Fight](docs/boss-fight.png) | ![Perk Selection Modal](docs/perk-selection.png) |

*All screenshots captured directly from the live WebGL2/GLSL build driven by the built-in `BalanceBot` (`?bot=1`, `?level=N`, `?holdPerk=1`).*

---

## Features

- **Crisp Retro-Pixel + GLSL Visuals**: Procedurally painted pixel sprites with multi-frame animations, persistent arena carnage decals (ichor, scorch craters, acid stains, EMP rings, brass shells), emissive bloom, shockwave UV distortion, dynamic 2D lighting, Chrono Time-Slow grading, and toggleable CRT Arcade mode (`F2`).
- **8 Damage Types & 4 Elemental Synergies**:
  - `Bullet`, `Fire`, `Laser`, `Acid`, `EMP`, `Time-Slow`, `Poison`, `Lightning`
  - Combos: **Fire + Poison** (*Toxic Blast*), **Acid + Lightning** (*Electrolysis*), **EMP + Laser** (*Shatter Beam*), **Time-Slow + Bullet** (*Execution*)
- **17 Unlockable & Droppable Weapons**: Carry up to 3 weapons, swap on the fly, drop weapons onto the arena (`G` / `Q` / `B`), or weaponize drops as elemental grenades with the **Volatile Toss** perk. Includes *Shrinkifier 5K*, *Splitter Gun*, *Seeker Swarm*, and snowballing *Helios Rail*.
- **31 Perks**: Crimsonland-style level-up perk cards shaping your build (e.g., *Pyromaniac*, *Toxic Avenger*, *High Voltage*, *Chrono Mastery*, *Hot Swap*, *Shepherd*, *Volatile Toss*, *Ion Nova*, *Radioactive*, *Plaguebearer*, *Evil Eyes*, *Pyrokinetic*, *Long Dist. Runner*, *Mr. Melee*, *Man Bomb*).
- **Robotron & Llamatron Chaos**: Rescue waving humans and cyber-llamas for escalating combo multipliers before Brains mutate them into Progs!
- **3 Game Modes + Persistent High Scores**: **Campaign** (10 handcrafted sectors & bosses), **Survival** (continuous escalating Crimsonland arena with milestone waves), and **Rush** (endless-ammo rifle, zero perks, timed survival) with a keyboard/controller-navigable `localStorage` High Scores table.
- **Procedural Software Audio**: WebAudio synthesizer with distinct voices for all 8 damage types, explosions, combo chimes, synth llama bleats, and an adaptive lookahead synthwave/chiptune music sequencer that slows down during Time-Slow.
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
| **Pick Perk** | `1`–`4` / `Arrows` + `Enter` / Click | `D-Pad` / `L-Stick` + `A` | Tap Perk Card |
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
npm run typecheck # Run TypeScript 7.1.2 strict check (tsc --noEmit)
npm test          # Run deterministic unit tests + BalanceBot regression gate
npm run balance   # Run full headless BalanceBot suite with ASCII telemetry tables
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
