import { MusicSequencer } from './audio/MusicSequencer';
import { SynthAudio } from './audio/SynthAudio';
import { GameSession } from './game/GameSession';
import { InputManager } from './input/InputManager';
import { TouchOverlay } from './input/TouchOverlay';
import { WebGLRenderer } from './render/WebGLRenderer';
import { PERK_DEFS } from './sim/data/perks';
import { QUESTS, getNextQuest, getQuestById } from './sim/data/quests';
import { WEAPON_DEFS } from './sim/data/weapons';
import type { GameSim } from './sim/GameSim';
import {
  CAMPAIGN_LEVELS,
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

const renderer = new WebGLRenderer(document.getElementById('game-canvas') as HTMLCanvasElement);
const audio = new SynthAudio();
const music = new MusicSequencer(audio);

let lastActiveOverlayId: string | null = null;

const REPO_URL = 'https://github.com/fancellu/crimsotron';
const params = new URLSearchParams(window.location.search);
const paramHoldPerk = params.get('holdPerk') === '1';

const session = new GameSession(
  {
    sampleInput: (dt) => input.sample(dt, (nx, ny) => renderer.scene.screenToWorld(nx, ny)),
    dispatchEvents: (events) => dispatchSimEvents(events),
    setMusicPlaying: (playing) => music.setPlaying(playing),
    resetVisuals: (themeIndex) => renderer.scene.resetForNewLevel(themeIndex),
    showRunResult: (result) => hud.setRunResult(result),
    highScores,
    progression,
  },
  paramHoldPerk
);

renderer.scene.playerAvatar = playerAvatar;
renderer.scene.resetForNewLevel(session.sim.levelDef.themeIndex);
renderer.onContextLost = () => {
  // Nothing can be drawn until the browser hands the GPU context back, so don't let the player die blind
  if (session.screen === 'playing') session.pause();
};

function syncSettings(): void {
  hud.updateSettingsLabels(
    renderer.crtMode,
    touchOverlay.isEnabled(),
    input.gamepadAutoFire,
    audio.muted,
    playerAvatar
  );
}

const paramBot = params.get('bot') === '1';
const rawLevel = Number(params.get('level') ?? '0');
const paramLevel = Number.isFinite(rawLevel) && rawLevel >= 1 ? Math.min(CAMPAIGN_LEVELS, Math.floor(rawLevel)) : 1;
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
  .filter((s): s is WeaponId => Object.hasOwn(WEAPON_DEFS, s))
  .slice(0, 3);
const paramPerks: PerkId[] = (params.get('perks') ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter((s): s is PerkId => Object.hasOwn(PERK_DEFS, s));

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
  if (session.screen !== 'title') {
    audio.handleEvents(events);
  }
  for (const ev of events) {
    if (ev.type === 'wave_start' && session.screen !== 'title') {
      hud.showBanner(`SECTOR ${ev.level}`, ev.name, 2.4, ev.isBoss);
    } else if (ev.type === 'player_hurt' && session.screen !== 'title' && !session.botDemoActive) {
      input.triggerRumble(ev.shielded ? 0.35 : 0.75, 130);
    } else if (ev.type === 'shockwave' && ev.emp && session.screen !== 'title' && !session.botDemoActive) {
      input.triggerRumble(0.45, 95);
    }
  }
}

function startNewRun(mode: GameMode, withBot: boolean, startLevel = 1, questId?: string): void {
  if (!session.startRun({ mode, withBot, startLevel, questId })) {
    input.clearMenuQueues();
    return; // The 'keep' screen restarts this once the owed perks are chosen
  }
  const { sim } = session;
  if (withBot && mode !== 'quest') {
    equipDemoLoadout(sim, startLevel);
  }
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
      if (session.screen === 'playing' && session.sim.phase === 'playing') {
        session.sim.grantXp(session.sim.player.nextXp);
        session.openPerkMenu();
      }
    }, 3200);
  }
}

const input = new InputManager(renderer.canvas, {
  onUserGesture: () => {
    audio.unlock();
  },
  onPauseToggle: () => {
    if (session.screen === 'playing') {
      session.pause();
      input.clearMenuQueues();
    } else if (session.screen === 'paused') {
      session.resume();
      input.clearMenuQueues();
      input.beginPostMenuGrace(0.2);
    } else if (session.screen === 'perk') {
      session.closePerkMenu();
      input.clearMenuQueues();
      input.beginPostMenuGrace(0.2);
    } else if (session.screen === 'scores') {
      session.screen = previousScreenBeforeScores;
      input.clearMenuQueues();
    } else if (session.screen === 'quests') {
      session.screen = 'title';
      input.clearMenuQueues();
    } else if (session.screen === 'unlocks') {
      session.screen = previousScreenBeforeUnlocks;
      input.clearMenuQueues();
    } else if (session.screen === 'keep') {
      session.closeKeepScreen();
      input.clearMenuQueues();
    } else if (session.screen === 'reset') {
      session.screen = 'quests';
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
    if (session.screen === 'title') {
      startNewRun('campaign', true);
    } else if (session.screen === 'playing' || session.screen === 'perk') {
      session.toggleBot();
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
    const q = getQuestById(session.questId);
    hud.setQuestTier(q?.major ?? 1);
    session.screen = 'quests';
    input.clearMenuQueues();
  },
  onCloseQuests: () => {
    session.screen = 'title';
    input.clearMenuQueues();
  },
  onStartQuest: (questId) => {
    audio.unlock();
    startNewRun('quest', false, 1, questId);
  },
  onNextQuest: () => {
    audio.unlock();
    const next = getNextQuest(session.questId);
    if (next) {
      startNewRun('quest', false, 1, next.id);
    } else {
      hud.setQuestTier(3);
      session.screen = 'quests';
    }
  },
  onKeepPerk: (perkId) => {
    const next = session.chooseKeptPerk(perkId);
    if (next) startNewRun(next.mode, next.withBot, next.startLevel, next.questId);
    hud.renderQuests();
  },
  onKeepLater: () => session.closeKeepScreen(),
  onOpenReset: () => {
    hud.showResetStep(1);
    session.screen = 'reset';
  },
  onCloseReset: () => {
    session.screen = 'quests';
  },
  onConfirmReset: () => {
    progression.reset();
    session.questId = QUESTS[0]!.id;
    hud.setQuestTier(1);
    hud.renderUnlocks();
    session.screen = 'quests';
  },
  onOpenRepo: () => {
    window.open(REPO_URL, '_blank', 'noopener');
  },
  onToggleSandbox: () => {
    progression.setSandboxUnlockAll(!progression.isSandboxUnlockAll());
    hud.renderQuests();
    hud.renderUnlocks();
  },
  onOpenUnlocks: () => {
    previousScreenBeforeUnlocks = session.screen === 'unlocks' ? previousScreenBeforeUnlocks : session.screen;
    hud.renderUnlocks();
    session.screen = 'unlocks';
    input.clearMenuQueues();
  },
  onCloseUnlocks: () => {
    session.screen = previousScreenBeforeUnlocks;
    input.clearMenuQueues();
  },
  onOpenScores: () => {
    previousScreenBeforeScores = session.screen === 'scores' ? previousScreenBeforeScores : session.screen;
    hud.setScoresMode(session.mode);
    session.screen = 'scores';
  },
  onCloseScores: () => {
    session.screen = previousScreenBeforeScores;
  },
  onOpenPerkMenu: () => {
    if (session.openPerkMenu()) {
      input.clearMenuQueues();
    }
  },
  onClosePerkMenu: () => {
    if (session.screen === 'perk') {
      session.closePerkMenu();
      input.clearMenuQueues();
      input.beginPostMenuGrace(0.2);
    }
  },
  onResume: () => {
    if (session.screen === 'playing') {
      session.pause();
    } else if (session.screen === 'paused') {
      session.resume();
    }
  },
  onRestart: () => {
    audio.unlock();
    startNewRun(
      session.mode,
      session.botDemoActive && session.screen !== 'game_over' && session.screen !== 'victory',
      1,
      session.mode === 'quest' ? session.questId : undefined
    );
  },
  onReturnTitle: () => session.returnToTitle(),
  onContinueEndless: () => {
    audio.unlock();
    startNewRun('survival', false);
  },
  onSelectPerk: (idx) => {
    input.beginPostMenuGrace(0.22);
    session.sim.applyPerkChoice(idx);
    dispatchSimEvents(session.sim.takeEvents());
    session.syncScreenToSimPhase();
  },
  onSelectWeaponSlot: (idx) => {
    input.queueWeaponSlot(idx);
  },
  onDropWeapon: () => {
    if (session.sim.dropActiveWeapon()) {
      dispatchSimEvents(session.sim.takeEvents());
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
    session.toggleBot();
    if (session.screen === 'paused' && !session.botDemoActive) {
      session.resume();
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
    if (session.screen === 'paused') {
      session.resume();
      input.beginPostMenuGrace(0.22);
    } else if (session.screen === 'perk') {
      session.closePerkMenu();
      input.beginPostMenuGrace(0.22);
    } else if (session.screen === 'scores') {
      session.screen = previousScreenBeforeScores;
    } else if (session.screen === 'quests') {
      session.screen = 'title';
    } else if (session.screen === 'unlocks') {
      session.screen = previousScreenBeforeUnlocks;
    } else if (session.screen === 'keep') {
      session.closeKeepScreen();
    } else if (session.screen === 'reset') {
      session.screen = 'quests';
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

  if (session.canStep()) {
    // Hitstop briefly freezes sim for crunchy big-hit feel
    if (renderer.scene.hitstopTimer <= 0) session.advance(rawDt);
    renderer.scene.updateEffects(rawDt, session.sim);

    if (session.screen === 'playing') {
      const { sim } = session;
      music.setState(sim.levelNumber, sim.levelDef.isBoss, sim.timeSlowFactor);
    }
  }

  // In Bot Demo mode, still poll Gamepad Start so controller users can pause / exit cleanly
  if (session.screen === 'playing' && session.botDemoActive) {
    if (input.pollBotDemoGamepadControl() === 'pause') {
      session.pause();
      input.clearMenuQueues();
    }
  }

  renderer.render(
    session.sim,
    session.screen === 'playing' && !session.botDemoActive,
    input.activeDevice,
    session.renderAlpha
  );
  hud.renderKeepChoice(session.keepChoice);
  hud.update(
    session.sim,
    session.screen,
    session.botDemoActive && session.screen !== 'title',
    rawDt,
    input.activeDevice,
    audio.needsUserGesture()
  );

  // Universal dialog navigation invariant: EVERY dialog is usable via keyboard & controller
  if (session.screen !== 'playing') {
    const activeOverlay = hud.getActiveOverlayElement(session.screen);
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
