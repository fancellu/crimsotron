import { MusicSequencer } from './audio/MusicSequencer';
import { SynthAudio } from './audio/SynthAudio';
import { InputManager } from './input/InputManager';
import { TouchOverlay } from './input/TouchOverlay';
import { WebGLRenderer } from './render/WebGLRenderer';
import { BOT_PROFILES, BalanceBot } from './sim/bot/BalanceBot';
import { GameSim } from './sim/GameSim';
import { FIXED_DT, type GameMode } from './sim/types';
import { HighScoreStore } from './ui/HighScores';
import { HudController, type ScreenState } from './ui/HudController';
import { MenuNavigator } from './ui/MenuNavigator';

const highScores = new HighScoreStore();
let previousScreenBeforeScores: ScreenState = 'title';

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

const params = new URLSearchParams(window.location.search);
const paramBot = params.get('bot') === '1';
const rawLevel = Number(params.get('level') ?? '0');
const paramLevel = Number.isFinite(rawLevel) && rawLevel >= 1 ? Math.min(10, Math.floor(rawLevel)) : 1;
const paramHoldPerk = params.get('holdPerk') === '1';

function equipDemoLoadout(targetSim: GameSim, level: number): void {
  if (level <= 1) return;
  const p = targetSim.player;
  if (level >= 8) {
    p.slots[0] = targetSim.makeWeaponSlot('napalm_launcher');
    p.slots[1] = targetSim.makeWeaponSlot('helios_rail');
    p.slots[2] = targetSim.makeWeaponSlot('stormcaster');
    p.activeSlot = 2;
    p.perks.pyromaniac = 1;
    p.perks.high_voltage = 1;
    p.perks.trigger_happy = 1;
    p.perks.thick_skinned = 1;
    p.maxHp = 135;
    p.hp = 135;
    p.shield = 60;
    p.xpLevel = 8;
  } else if (level >= 4) {
    p.slots[0] = targetSim.makeWeaponSlot('prism_laser');
    p.slots[1] = targetSim.makeWeaponSlot('arc_tesla');
    p.slots[2] = targetSim.makeWeaponSlot('emp_disruptor');
    p.activeSlot = 1;
    p.perks.high_voltage = 1;
    p.perks.emp_overcharge = 1;
    p.perks.trigger_happy = 1;
    p.xpLevel = 5;
  } else {
    p.slots[0] = targetSim.makeWeaponSlot('prism_laser');
    p.slots[1] = targetSim.makeWeaponSlot('acid_sprayer');
    p.slots[2] = targetSim.makeWeaponSlot('dragonbreath');
    p.activeSlot = 0;
    p.perks.fast_loader = 1;
    p.xpLevel = 3;
  }
}

function startNewRun(mode: GameMode, withBot: boolean, startLevel = 1): void {
  currentMode = mode;
  botDemoActive = withBot;
  paused = false;
  const seed = (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0;
  sim = new GameSim({ seed, mode, startLevel });
  equipDemoLoadout(sim, startLevel);
  demoBot = new BalanceBot(BOT_PROFILES.expert!, seed);
  renderer.scene.resetForNewLevel(sim.levelDef.themeIndex);
  screen = 'playing';
  music.setPlaying(true);
  hud.setNewRecord(false);
  hud.showBanner(
    mode === 'rush' ? 'RUSH MODE' : mode === 'survival' ? 'SURVIVAL' : `SECTOR ${startLevel}`,
    mode === 'rush' ? 'Survive! Endless Rifle!' : mode === 'survival' ? 'Escalating Arena!' : sim.levelDef.name,
    2.2,
    sim.levelDef.isBoss && mode === 'campaign'
  );
  if (paramHoldPerk && withBot) {
    // Queue a perk pick after a moment so the modal pops up over active Sector combat
    setTimeout(() => {
      if (screen === 'playing' && sim.phase === 'playing') {
        sim.grantXp(sim.player.nextXp);
      }
    }, 3200);
  }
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
      input.clearMenuQueues();
    } else if (screen === 'paused') {
      paused = false;
      screen = 'playing';
      music.setPlaying(true);
      input.clearMenuQueues();
      input.beginPostMenuGrace(0.2);
    } else if (screen === 'scores') {
      screen = previousScreenBeforeScores;
      input.clearMenuQueues();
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
  onOpenScores: () => {
    previousScreenBeforeScores = screen === 'scores' ? previousScreenBeforeScores : screen;
    hud.setScoresMode(currentMode);
    screen = 'scores';
  },
  onCloseScores: () => {
    screen = previousScreenBeforeScores;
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
    audio.unlock();
    startNewRun('survival', false);
  },
  onSelectPerk: (idx) => {
    input.beginPostMenuGrace(0.22);
    sim.applyPerkChoice(idx);
    if (sim.phase === 'playing') {
      screen = 'playing';
    }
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
    if (screen === 'paused' && !botDemoActive) {
      paused = false;
      screen = 'playing';
      music.setPlaying(true);
      input.clearMenuQueues();
      input.beginPostMenuGrace(0.22);
    }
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
}, highScores);

syncSettings();

const menuNav = new MenuNavigator({
  onCancel: () => {
    if (screen === 'paused') {
      paused = false;
      screen = 'playing';
      music.setPlaying(true);
      input.beginPostMenuGrace(0.22);
    } else if (screen === 'scores') {
      screen = previousScreenBeforeScores;
    }
  },
  onActivate: () => {
    input.beginPostMenuGrace(0.24);
  },
});

if (paramBot) {
  startNewRun('campaign', true, paramLevel);
}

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

        const isBotTurn = screen === 'title' || (botDemoActive && !(paramHoldPerk && screen === 'perk'));
        const frameInput = isBotTurn
          ? demoBot.decide(sim, FIXED_DT)
          : screen === 'playing'
            ? input.sample(FIXED_DT, (nx, ny) => renderer.scene.screenToWorld(nx, ny))
            : demoBot.decide(sim, FIXED_DT);

        // During human perk selection, don't let the bot auto-pick perks; MenuNavigator handles it cleanly!
        if (screen === 'perk' && (!botDemoActive || paramHoldPerk)) {
          frameInput.perkChoice = null;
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
            if (!botDemoActive) {
              const isNew = highScores.record({
                mode: sim.mode,
                score: sim.telemetry.score,
                duration: sim.telemetry.duration,
                level: sim.telemetry.maxLevel,
                kills: sim.telemetry.kills,
                rescues: sim.telemetry.rescues,
              });
              hud.setNewRecord(isNew);
            }
          } else if (sim.phase === 'game_over') {
            screen = 'game_over';
            music.setPlaying(false);
            if (!botDemoActive) {
              const isNew = highScores.record({
                mode: sim.mode,
                score: sim.telemetry.score,
                duration: sim.telemetry.duration,
                level: sim.telemetry.maxLevel,
                kills: sim.telemetry.kills,
                rescues: sim.telemetry.rescues,
              });
              hud.setNewRecord(isNew);
            }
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

  // In Bot Demo mode, still poll Gamepad Start so controller users can pause / exit cleanly
  if (!paused && screen === 'playing' && botDemoActive) {
    if (input.pollBotDemoGamepadControl() === 'pause') {
      paused = true;
      screen = 'paused';
      music.setPlaying(false);
      input.clearMenuQueues();
    }
  }

  renderer.render(sim, screen === 'playing' && !botDemoActive, input.activeDevice);
  hud.update(sim, screen, botDemoActive && screen !== 'title', rawDt, input.activeDevice);

  // Universal dialog navigation invariant: EVERY dialog is usable via keyboard & controller
  if (screen !== 'playing') {
    const menuIn = input.pollMenuInput(rawDt);
    menuNav.update(hud.getActiveOverlayElement(screen), menuIn);
  } else {
    menuNav.clearFocus();
  }

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
