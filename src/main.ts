import { MusicSequencer } from './audio/MusicSequencer';
import { SynthAudio } from './audio/SynthAudio';
import { InputManager } from './input/InputManager';
import { TouchOverlay } from './input/TouchOverlay';
import { WebGLRenderer } from './render/WebGLRenderer';
import { BOT_PROFILES, BalanceBot } from './sim/bot/BalanceBot';
import { PERK_DEFS } from './sim/data/perks';
import { getNextQuest, getQuestById } from './sim/data/quests';
import { WEAPON_DEFS } from './sim/data/weapons';
import { GameSim } from './sim/GameSim';
import {
  CAMPAIGN_LEVELS,
  FIXED_DT,
  type GameMode,
  type PerkId,
  type PlayerAvatar,
  type SimEvent,
  type WeaponId,
} from './sim/types';
import { HighScoreStore } from './ui/HighScores';
import { HudController, type ScreenState } from './ui/HudController';
import { MenuNavigator } from './ui/MenuNavigator';
import { ProgressionStore } from './ui/ProgressionStore';

const AVATAR_STORAGE_KEY = 'crimsotron.avatar';

function loadAvatar(): PlayerAvatar {
  try {
    return localStorage.getItem(AVATAR_STORAGE_KEY) === 'llama' ? 'llama' : 'soldier';
  } catch {
    return 'soldier';
  }
}

function saveAvatar(avatar: PlayerAvatar): void {
  try {
    localStorage.setItem(AVATAR_STORAGE_KEY, avatar);
  } catch {
    // Ignore storage quota/privacy failures
  }
}

const highScores = new HighScoreStore();
const progression = new ProgressionStore();
let playerAvatar: PlayerAvatar = loadAvatar();
let previousScreenBeforeScores: ScreenState = 'title';
let previousScreenBeforeUnlocks: ScreenState = 'paused';
let currentQuestId = '1.1';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const renderer = new WebGLRenderer(canvas);
const audio = new SynthAudio();
const music = new MusicSequencer(audio);

let screen: ScreenState = 'title';
let lastActiveOverlayId: string | null = null;
let botDemoActive = true; // Title screen runs Live Bot Attract Mode!
let sim = new GameSim({ seed: Date.now() & 0xfffffff, mode: 'campaign' });
let demoBot = new BalanceBot(BOT_PROFILES.expert!, Date.now() & 0xfffffff);
let paused = false;
let accumulator = 0;
let currentMode: GameMode = 'campaign';

renderer.scene.playerAvatar = playerAvatar;
renderer.scene.resetForNewLevel(sim.levelDef.themeIndex);

function syncSettings(): void {
  hud.updateSettingsLabels(
    renderer.crtMode,
    touchOverlay.isEnabled(),
    input.gamepadAutoFire,
    audio.muted,
    playerAvatar
  );
}

const params = new URLSearchParams(window.location.search);
const paramBot = params.get('bot') === '1';
const rawLevel = Number(params.get('level') ?? '0');
const paramLevel = Number.isFinite(rawLevel) && rawLevel >= 1 ? Math.min(CAMPAIGN_LEVELS, Math.floor(rawLevel)) : 1;
const paramHoldPerk = params.get('holdPerk') === '1';
const rawAvatar = params.get('avatar');
if (rawAvatar === 'llama' || rawAvatar === 'soldier') {
  playerAvatar = rawAvatar;
  renderer.scene.playerAvatar = playerAvatar;
}
const rawCrt = params.get('crt');
if (rawCrt === '0' || rawCrt === '1' || rawCrt === '2') {
  renderer.crtMode = Number(rawCrt) as 0 | 1 | 2;
}
const paramWeapons: WeaponId[] = (params.get('weapons') ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter((s): s is WeaponId => s in WEAPON_DEFS)
  .slice(0, 3);
const paramPerks: PerkId[] = (params.get('perks') ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter((s): s is PerkId => s in PERK_DEFS);

function equipDemoLoadout(targetSim: GameSim, level: number): void {
  const p = targetSim.player;
  if (level > 1) {
    if (level >= 18) {
      p.slots[0] = targetSim.makeWeaponSlot('plasma_cannon');
      p.slots[1] = targetSim.makeWeaponSlot('ion_shotgun');
      p.slots[2] = targetSim.makeWeaponSlot('stormcaster');
      p.activeSlot = 0;
      p.perks.elemental_catalyst = 1;
      p.perks.regeneration = 1;
      p.perks.high_voltage = 1;
      p.perks.thick_skinned = 1;
      p.maxHp = 165;
      p.hp = 165;
      p.shield = 60;
      p.xpLevel = 18;
    } else if (level >= 8) {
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
  if (paramWeapons.length > 0) {
    p.slots = [null, null, null];
    for (let i = 0; i < paramWeapons.length; i++) {
      p.slots[i] = targetSim.makeWeaponSlot(paramWeapons[i]!);
    }
    p.activeSlot = 0;
  }
  if (paramPerks.length > 0) {
    for (const id of paramPerks) {
      p.perks[id] = (p.perks[id] ?? 0) + 1;
    }
  }
}

function dispatchSimEvents(events: readonly SimEvent[]): void {
  if (events.length === 0) return;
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
}

function syncScreenToSimPhase(): void {
  // Loop attract mode seamlessly when bot finishes/dies on title screen
  if (screen === 'title' && (sim.phase === 'game_over' || sim.phase === 'victory')) {
    const seed = (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0;
    sim = new GameSim({ seed, mode: 'campaign' });
    sim.clearEvents();
    demoBot = new BalanceBot(BOT_PROFILES.expert!, seed);
    renderer.scene.resetForNewLevel(sim.levelDef.themeIndex);
  } else if (screen !== 'title') {
    if (sim.phase === 'awaiting_perk') {
      screen = 'perk';
      music.setPlaying(false);
    } else if (sim.phase === 'victory') {
      screen = 'victory';
      music.setPlaying(false);
      if (!botDemoActive) {
        if (sim.mode === 'quest') {
          const res = progression.recordQuestClear(
            currentQuestId,
            sim.telemetry.questFinalTime ?? sim.levelTime
          );
          hud.setQuestResult(res);
          hud.setNewRecord(res.isNewBest);
        } else {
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
      }
    } else if (sim.phase === 'game_over') {
      screen = 'game_over';
      music.setPlaying(false);
      if (!botDemoActive && sim.mode !== 'quest') {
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
      music.setPlaying(true);
    }
  }
}

function startNewRun(mode: GameMode, withBot: boolean, startLevel = 1, questId?: string): void {
  currentMode = mode;
  if (mode === 'quest' && questId) {
    currentQuestId = questId;
  }
  botDemoActive = withBot;
  paused = false;
  accumulator = 0;
  const seed = (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0;
  sim = new GameSim({
    seed,
    mode,
    startLevel,
    questId: mode === 'quest' ? currentQuestId : undefined,
    unlockedWeapons: withBot ? undefined : progression.getUnlockedWeapons(),
    unlockedPerks: withBot ? undefined : progression.getUnlockedPerks(),
  });
  sim.clearEvents();
  if (withBot && mode !== 'quest') {
    equipDemoLoadout(sim, startLevel);
  }
  demoBot = new BalanceBot(BOT_PROFILES.expert!, seed);
  renderer.scene.resetForNewLevel(sim.levelDef.themeIndex);
  screen = 'playing';
  music.setPlaying(true);
  hud.setNewRecord(false);
  hud.setQuestResult(null);
  if (mode === 'quest' && sim.questDef) {
    hud.showBanner(`QUEST ${sim.questDef.id}`, sim.questDef.title, 2.2, sim.levelDef.isBoss);
  } else {
    hud.showBanner(
      mode === 'survival' ? 'SURVIVAL' : `SECTOR ${startLevel}`,
      mode === 'survival' ? 'Escalating Arena!' : sim.levelDef.name,
      2.2,
      sim.levelDef.isBoss && mode === 'campaign'
    );
  }
  if (paramHoldPerk && withBot) {
    // Queue a perk pick and open the modal over active Sector combat for preview/screenshots
    setTimeout(() => {
      if (screen === 'playing' && sim.phase === 'playing') {
        sim.grantXp(sim.player.nextXp);
        if (sim.openPerkMenu()) {
          screen = 'perk';
          music.setPlaying(false);
        }
      }
    }, 3200);
  }
}

function returnToTitle(): void {
  paused = false;
  accumulator = 0;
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
    } else if (screen === 'perk') {
      sim.closePerkMenu();
      screen = 'playing';
      music.setPlaying(true);
      input.clearMenuQueues();
      input.beginPostMenuGrace(0.2);
    } else if (screen === 'scores') {
      screen = previousScreenBeforeScores;
      input.clearMenuQueues();
    } else if (screen === 'quests') {
      screen = 'title';
      input.clearMenuQueues();
    } else if (screen === 'unlocks') {
      screen = previousScreenBeforeUnlocks;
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
  onOpenQuests: () => {
    const q = getQuestById(currentQuestId);
    hud.setQuestTier(q?.major ?? 1);
    screen = 'quests';
    input.clearMenuQueues();
  },
  onCloseQuests: () => {
    screen = 'title';
    input.clearMenuQueues();
  },
  onStartQuest: (questId) => {
    audio.unlock();
    startNewRun('quest', false, 1, questId);
  },
  onNextQuest: () => {
    audio.unlock();
    const next = getNextQuest(currentQuestId);
    if (next) {
      startNewRun('quest', false, 1, next.id);
    } else {
      hud.setQuestTier(3);
      screen = 'quests';
    }
  },
  onToggleSandbox: () => {
    progression.setSandboxUnlockAll(!progression.isSandboxUnlockAll());
    hud.renderQuests();
    hud.renderUnlocks();
  },
  onOpenUnlocks: () => {
    previousScreenBeforeUnlocks = screen === 'unlocks' ? previousScreenBeforeUnlocks : screen;
    hud.renderUnlocks();
    screen = 'unlocks';
    input.clearMenuQueues();
  },
  onCloseUnlocks: () => {
    screen = previousScreenBeforeUnlocks;
    input.clearMenuQueues();
  },
  onOpenScores: () => {
    previousScreenBeforeScores = screen === 'scores' ? previousScreenBeforeScores : screen;
    hud.setScoresMode(currentMode);
    screen = 'scores';
  },
  onCloseScores: () => {
    screen = previousScreenBeforeScores;
  },
  onOpenPerkMenu: () => {
    if (screen === 'playing' && sim.openPerkMenu()) {
      screen = 'perk';
      music.setPlaying(false);
      input.clearMenuQueues();
    }
  },
  onClosePerkMenu: () => {
    if (screen === 'perk') {
      sim.closePerkMenu();
      screen = 'playing';
      music.setPlaying(true);
      input.clearMenuQueues();
      input.beginPostMenuGrace(0.2);
    }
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
    startNewRun(
      currentMode,
      botDemoActive && screen !== 'game_over' && screen !== 'victory',
      1,
      currentMode === 'quest' ? currentQuestId : undefined
    );
  },
  onReturnTitle: () => returnToTitle(),
  onContinueEndless: () => {
    audio.unlock();
    startNewRun('survival', false);
  },
  onSelectPerk: (idx) => {
    input.beginPostMenuGrace(0.22);
    sim.applyPerkChoice(idx);
    dispatchSimEvents(sim.takeEvents());
    syncScreenToSimPhase();
  },
  onSelectWeaponSlot: (idx) => {
    input.queueWeaponSlot(idx);
  },
  onDropWeapon: () => {
    if (sim.dropActiveWeapon()) {
      dispatchSimEvents(sim.takeEvents());
    }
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
  onToggleAvatar: () => {
    playerAvatar = playerAvatar === 'soldier' ? 'llama' : 'soldier';
    saveAvatar(playerAvatar);
    renderer.scene.playerAvatar = playerAvatar;
    if (playerAvatar === 'llama') {
      renderer.scene.triggerChromaStrobe(0.8);
    }
    syncSettings();
  },
  onSfxVolume: (v) => audio.setSfxVolume(v),
  onMusicVolume: (v) => audio.setMusicVolume(v),
}, highScores, progression);

syncSettings();

const menuNav = new MenuNavigator({
  onCancel: () => {
    if (screen === 'paused') {
      paused = false;
      screen = 'playing';
      music.setPlaying(true);
      input.beginPostMenuGrace(0.22);
    } else if (screen === 'perk') {
      sim.closePerkMenu();
      screen = 'playing';
      music.setPlaying(true);
      input.beginPostMenuGrace(0.22);
    } else if (screen === 'scores') {
      screen = previousScreenBeforeScores;
    } else if (screen === 'quests') {
      screen = 'title';
    } else if (screen === 'unlocks') {
      screen = previousScreenBeforeUnlocks;
    }
  },
  onActivate: () => {
    input.beginPostMenuGrace(0.24);
  },
});

if (paramBot) {
  startNewRun('campaign', true, paramLevel);
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    audio.suspendForHide();
  } else {
    audio.resumeFromShow();
  }
});

let resizeRafId = 0;
window.addEventListener('resize', () => {
  if (resizeRafId !== 0) return;
  resizeRafId = requestAnimationFrame(() => {
    resizeRafId = 0;
    renderer.resize(window.innerWidth, window.innerHeight);
  });
});

let lastTime = performance.now();

function frame(now: number): void {
  const rawDt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
  lastTime = now;

  const shouldStepSim =
    !paused &&
    (screen === 'title' ||
      screen === 'playing' ||
      (screen === 'perk' && botDemoActive && !paramHoldPerk));
  if (shouldStepSim) {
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
        dispatchSimEvents(events);
        sim.clearEvents();
        syncScreenToSimPhase();
      }
      renderer.scene.updateEffects(rawDt, sim);
    }

    if (screen === 'playing') {
      music.setState(sim.levelNumber, sim.levelDef.isBoss, sim.timeSlowFactor);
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

  const renderAlpha = Math.max(0, Math.min(1, accumulator / FIXED_DT));
  renderer.render(sim, screen === 'playing' && !botDemoActive, input.activeDevice, renderAlpha);
  hud.update(
    sim,
    screen,
    botDemoActive && screen !== 'title',
    rawDt,
    input.activeDevice,
    audio.needsUserGesture()
  );

  // Universal dialog navigation invariant: EVERY dialog is usable via keyboard & controller
  if (screen !== 'playing') {
    const activeOverlay = hud.getActiveOverlayElement(screen);
    const activeId = activeOverlay?.id ?? null;
    if (activeId !== lastActiveOverlayId) {
      lastActiveOverlayId = activeId;
      if (activeId !== null) {
        input.onDialogOpened();
      }
    }
    const menuIn = input.pollMenuInput(rawDt);
    menuNav.update(activeOverlay, menuIn, hud.menuVersion);
  } else {
    lastActiveOverlayId = null;
    menuNav.clearFocus();
  }

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
