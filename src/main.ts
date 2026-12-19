import { MusicSequencer } from './audio/MusicSequencer';
import { SynthAudio } from './audio/SynthAudio';
import { InputManager } from './input/InputManager';
import { TouchOverlay } from './input/TouchOverlay';
import { WebGLRenderer } from './render/WebGLRenderer';
import { BOT_PROFILES, BalanceBot } from './sim/bot/BalanceBot';
import { GameSim } from './sim/GameSim';
import { FIXED_DT, type GameMode } from './sim/types';
import { HudController, type ScreenState } from './ui/HudController';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const renderer = new WebGLRenderer(canvas);
const audio = new SynthAudio();
const music = new MusicSequencer(audio);

let screen: ScreenState = 'title';
let botDemoActive = true; // Title screen runs Live Bot Attract Mode!
let sim = new GameSim({ seed: Date.now() & 0xfffffff, mode: 'campaign' });
let demoBot = new BalanceBot(BOT_PROFILES.expert!, Date.now() & 0xfffffff);
let paused = false;
let currentMode: GameMode = 'campaign';

renderer.scene.resetForNewLevel(sim.levelDef.themeIndex);

function syncSettings(): void {
  hud.updateSettingsLabels(
    renderer.crtMode,
    touchOverlay.isEnabled(),
    input.gamepadAutoFire,
    audio.muted
  );
}

function startNewRun(mode: GameMode, withBot: boolean): void {
  currentMode = mode;
  botDemoActive = withBot;
  paused = false;
  const seed = (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0;
  sim = new GameSim({ seed, mode });
  demoBot = new BalanceBot(BOT_PROFILES.expert!, seed);
  renderer.scene.resetForNewLevel(sim.levelDef.themeIndex);
  screen = 'playing';
  music.setPlaying(true);
  hud.showBanner(`SECTOR 1`, sim.levelDef.name, 2.2, false);
}

function returnToTitle(): void {
  paused = false;
  botDemoActive = true;
  const seed = (Date.now() ^ 0x51a7) >>> 0;
  sim = new GameSim({ seed, mode: 'campaign' });
  demoBot = new BalanceBot(BOT_PROFILES.expert!, seed);
  renderer.scene.resetForNewLevel(sim.levelDef.themeIndex);
  screen = 'title';
  music.setPlaying(false);
}

const input = new InputManager(canvas, {
  onUserGesture: () => {
    audio.unlock();
  },
  onPauseToggle: () => {
    if (screen === 'playing') {
      paused = true;
      screen = 'paused';
      music.setPlaying(false);
    } else if (screen === 'paused') {
      paused = false;
      screen = 'playing';
      music.setPlaying(true);
    }
  },
  onMuteToggle: () => {
    audio.setMuted(!audio.muted);
    syncSettings();
  },
  onCrtCycle: () => {
    renderer.cycleCrtMode();
    syncSettings();
  },
  onBotToggle: () => {
    if (screen === 'title') {
      startNewRun('campaign', true);
    } else if (screen === 'playing' || screen === 'perk') {
      botDemoActive = !botDemoActive;
    }
  },
});

const touchOverlay = new TouchOverlay(input);

const hud = new HudController({
  onStartGame: (mode) => {
    audio.unlock();
    startNewRun(mode, false);
  },
  onWatchBot: () => {
    audio.unlock();
    startNewRun('campaign', true);
  },
  onResume: () => {
    if (screen === 'playing') {
      paused = true;
      screen = 'paused';
      music.setPlaying(false);
    } else if (screen === 'paused') {
      paused = false;
      screen = 'playing';
      music.setPlaying(true);
    }
  },
  onRestart: () => {
    audio.unlock();
    startNewRun(currentMode, botDemoActive && screen !== 'game_over' && screen !== 'victory');
  },
  onReturnTitle: () => returnToTitle(),
  onContinueEndless: () => {
    sim.continueEndless();
    screen = 'playing';
    hud.showBanner(`SECTOR ${sim.levelNumber}`, sim.levelDef.name, 2.2, sim.levelDef.isBoss);
  },
  onSelectPerk: (idx) => {
    input.queuePerkChoice(idx);
  },
  onSelectWeaponSlot: (idx) => {
    input.queueWeaponSlot(idx);
  },
  onDropWeapon: () => {
    sim.dropActiveWeapon();
  },
  onToggleTouch: () => {
    touchOverlay.setEnabled(!touchOverlay.isEnabled());
    syncSettings();
  },
  onCycleCrt: () => {
    renderer.cycleCrtMode();
    syncSettings();
  },
  onToggleBot: () => {
    botDemoActive = !botDemoActive;
  },
  onToggleAutoFire: () => {
    input.gamepadAutoFire = !input.gamepadAutoFire;
    syncSettings();
  },
  onToggleMute: () => {
    audio.setMuted(!audio.muted);
    syncSettings();
  },
  onSfxVolume: (v) => audio.setSfxVolume(v),
  onMusicVolume: (v) => audio.setMusicVolume(v),
});

syncSettings();

window.addEventListener('resize', () => {
  renderer.resize(window.innerWidth, window.innerHeight);
});

let lastTime = performance.now();
let accumulator = 0;

function frame(now: number): void {
  const rawDt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
  lastTime = now;

  if (!paused && (screen === 'title' || screen === 'playing' || screen === 'perk')) {
    // Hitstop briefly freezes sim for crunchy big-hit feel
    if (renderer.scene.hitstopTimer > 0) {
      renderer.scene.updateEffects(rawDt, sim);
    } else {
      accumulator += rawDt;
      while (accumulator >= FIXED_DT) {
        accumulator -= FIXED_DT;

        const frameInput =
          screen === 'title' || botDemoActive
            ? demoBot.decide(sim, FIXED_DT)
            : input.sample((nx, ny) => renderer.scene.screenToWorld(nx, ny));

        // Let human also click/press perk keys immediately
        if (screen === 'perk' && !botDemoActive) {
          const humanPerk = input.sample((nx, ny) => renderer.scene.screenToWorld(nx, ny));
          if (humanPerk.perkChoice !== null) {
            frameInput.perkChoice = humanPerk.perkChoice;
          }
        }

        const events = sim.step(FIXED_DT, frameInput);
        renderer.scene.ingestEvents(events);
        if (screen !== 'title') {
          audio.handleEvents(events);
        }

        for (const ev of events) {
          if (ev.type === 'wave_start' && screen !== 'title') {
            hud.showBanner(`SECTOR ${ev.level}`, ev.name, 2.4, ev.isBoss);
          } else if (ev.type === 'player_hurt' && screen !== 'title' && !botDemoActive) {
            input.triggerRumble(ev.shielded ? 0.35 : 0.75, 130);
          } else if (ev.type === 'shockwave' && ev.emp && screen !== 'title' && !botDemoActive) {
            input.triggerRumble(0.45, 95);
          }
        }

        // Loop attract mode seamlessly when bot finishes/dies on title screen
        if (screen === 'title' && (sim.phase === 'game_over' || sim.phase === 'victory')) {
          const seed = (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0;
          sim = new GameSim({ seed, mode: 'campaign' });
          demoBot = new BalanceBot(BOT_PROFILES.expert!, seed);
          renderer.scene.resetForNewLevel(sim.levelDef.themeIndex);
        } else if (screen !== 'title') {
          if (sim.phase === 'awaiting_perk') {
            screen = 'perk';
          } else if (sim.phase === 'victory') {
            screen = 'victory';
            music.setPlaying(false);
          } else if (sim.phase === 'game_over') {
            screen = 'game_over';
            music.setPlaying(false);
          } else if (screen === 'perk' && sim.phase === 'playing') {
            screen = 'playing';
          }
        }
      }
      renderer.scene.updateEffects(rawDt, sim);
    }

    if (screen === 'playing') {
      music.update(rawDt, sim.levelNumber, sim.levelDef.isBoss, sim.timeSlowFactor);
    }
  }

  renderer.render(sim, screen === 'playing' && !botDemoActive);
  hud.update(sim, screen, botDemoActive && screen !== 'title', rawDt);

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
