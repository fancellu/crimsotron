import { DAMAGE_TYPE_DEFS, SYNERGY_DEFS, canBeEmpStunned, canBePoisoned, getTypeTagMultiplier } from './data/damageTypes';
import { ENEMY_DEFS } from './data/enemies';
import { getLevelDef, type LevelDef } from './data/levels';
import { PERK_DEFS, getPerkChoiceCount, rollPerkChoices } from './data/perks';
import { QUESTS, getQuestById, type QuestDef } from './data/quests';
import { ALL_WEAPON_IDS, WEAPON_DEFS, getUnlockedWeapons } from './data/weapons';
import { createRng, type Rng } from './rng';
import {
  ALL_DAMAGE_TYPES,
  CAMPAIGN_LEVELS,
  MAX_SLOTS,
  WORLD_H,
  WORLD_W,
  type BeamVisual,
  type DamageSource,
  type DamageType,
  type EnemyId,
  type EnemyState,
  type FallingWeight,
  type GameMode,
  type GamePhase,
  type GameSimConfig,
  type HazardZone,
  type InputFrame,
  type LevelStats,
  type LightningArc,
  type PerkId,
  type PickupState,
  type PlayerState,
  type PowerupId,
  type ProjectileState,
  type RunTelemetry,
  type ShockwaveVisual,
  type SimEvent,
  type SpawnEntry,
  type SurvivorKind,
  type SurvivorState,
  type SynergyId,
  type WeaponId,
  type WeaponSlotState,
} from './types';

export const ARENA_MARGIN = 26;
const MAX_ENEMIES = 120;
const MAX_PROJECTILES = 360;
const MAX_PROJECTILE_POOL = 400;
const MAX_SHOCKWAVE_POOL = 64;
const MAX_HAZARDS = 40;

const MULTI_PLASMA_FAN: ReadonlyArray<{ off: number; dmgMult: number; spd: number; size: number; color: string | null }> = [
  { off: 0, dmgMult: 1, spd: 640, size: 5.5, color: null },
  { off: -0.28, dmgMult: 1, spd: 640, size: 5.5, color: null },
  { off: 0.28, dmgMult: 1, spd: 640, size: 5.5, color: null },
  { off: -0.5, dmgMult: 0.55, spd: 760, size: 4, color: '#69c8ff' },
  { off: 0.5, dmgMult: 0.55, spd: 760, size: 4, color: '#69c8ff' },
];
const MAX_PICKUPS = 90;
const DROP_GRACE_SECONDS = 0.65;
const LEVEL_CLEAR_DURATION = 2.4;
const PISTOL_TOSS_COOLDOWN = 1.5;
const FIRE_BULLETS_COLOR = '#ff6a1a';
/** EMP guns keep their full blast and stun under Fire Bullets, and add a fire hit worth this share of it. */
const BURNING_EMP_FIRE_MULT = 0.5;
/** 3-Way Shot: two extra side shots, slightly weaker than the main one. */
const THREE_WAY = { angle: 0.22, damageMult: 0.78, knockbackMult: 0.85, color: '#22f3ff' } as const;
const MULTI_PLASMA_THREE_WAY_FAN: typeof MULTI_PLASMA_FAN = [
  ...MULTI_PLASMA_FAN,
  // Outside the normal fan, where ±THREE_WAY.angle would just overlap its inner bolts
  { off: -0.72, dmgMult: THREE_WAY.damageMult, spd: 640, size: 5, color: THREE_WAY.color },
  { off: 0.72, dmgMult: THREE_WAY.damageMult, spd: 640, size: 5, color: THREE_WAY.color },
];
const GRID_CELL = 64;
const GRID_COLS = Math.ceil(WORLD_W / GRID_CELL);
const GRID_ROWS = Math.ceil(WORLD_H / GRID_CELL);

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function distSq(ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  return dx * dx + dy * dy;
}

function pointToSegDistSq(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  if (lenSq <= 0.0001) return distSq(px, py, ax, ay);
  const t = clamp(((px - ax) * abx + (py - ay) * aby) / lenSq, 0, 1);
  return distSq(px, py, ax + abx * t, ay + aby * t);
}

export function xpRequiredForNextLevel(xpLevel: number): number {
  return Math.round(220 + 140 * Math.pow(Math.max(1, xpLevel), 1.65));
}

export class GameSim {
  public readonly rng: Rng;
  public readonly mode: GameMode;
  public readonly perksDisabled: boolean;
  public readonly pistolOnly: boolean;
  public readonly questDef: QuestDef | null = null;
  public readonly unlockedWeapons: ReadonlySet<WeaponId> | null = null;
  public readonly unlockedPerks: ReadonlySet<PerkId> | null = null;

  public phase: GamePhase = 'playing';
  public levelNumber: number;
  public levelDef: LevelDef;
  public time = 0;
  public levelTime = 0;
  public lastProgressTime = 0;
  public levelClearTimer = 0;
  public bossSupplyTimer = 0;
  public timeSlowFactor = 0;

  public player: PlayerState;
  public enemies: EnemyState[] = [];
  public projectiles: ProjectileState[] = [];
  public hazards: HazardZone[] = [];
  public fallingWeights: FallingWeight[] = [];
  public pickups: PickupState[] = [];
  public survivors: SurvivorState[] = [];
  public lightningArcs: LightningArc[] = [];
  public beams: BeamVisual[] = [];
  public shockwaves: ShockwaveVisual[] = [];
  public spawns: SpawnEntry[] = [];

  public telemetry: RunTelemetry;
  private currentLevelStats: LevelStats;
  private nextId = 1;
  private events: SimEvent[] = [];
  private vampiricKillCounter = 0;
  private hasUsedDamageType: Partial<Record<DamageType, boolean>> = {};
  private enemyBulletEraseRadiusScale = 1;
  private endlessSpawnTimer = 0.5;
  private endlessSurvivorTimer = 14;
  private milestoneL5Spawned = false;
  private milestoneL9Spawned = false;
  private questIdleClearTimer = 0;
  private weightDropTimer = 15;
  private baiterTimer = 50;
  private prevFirePressed = false;

  private readonly projectilePool: ProjectileState[] = [];
  private readonly shockwavePool: ShockwaveVisual[] = [];
  private readonly enemyGrid: EnemyState[][] = Array.from(
    { length: GRID_COLS * GRID_ROWS },
    () => []
  );
  private readonly dirtyGridCells: number[] = [];
  private readonly projQueryScratch: EnemyState[] = [];
  private readonly sepQueryScratch: EnemyState[] = [];
  private readonly cruiseMissileScratch: ProjectileState[] = [];
  private readonly aoeQueryStack: EnemyState[][] = [];
  private aoeQueryDepth = 0;
  private readonly levelClearInput: InputFrame = {
    moveX: 0,
    moveY: 0,
    aimX: 1,
    aimY: 0,
    fire: false,
    dash: false,
    reload: false,
    dropWeapon: false,
    nextWeapon: false,
    prevWeapon: false,
    weaponSlot: null,
    pickupInteract: false,
    pause: false,
    perkChoice: null,
    openPerkMenu: false,
  };
  private queryStampCounter = 0;
  /** Unspent `bonusPicks`; these don't count towards the quest time bonus. */
  private bonusPicksLeft = 0;

  constructor(config: GameSimConfig) {
    this.rng = createRng(config.seed);
    this.mode = config.mode ?? 'campaign';
    this.perksDisabled = config.perksDisabled ?? false;
    this.pistolOnly = config.pistolOnly ?? false;
    this.unlockedWeapons = config.unlockedWeapons ?? null;
    this.unlockedPerks = config.unlockedPerks ?? null;

    if (this.mode === 'quest') {
      const q = getQuestById(config.questId ?? '1.1') ?? QUESTS[0]!;
      this.questDef = q;
      this.levelNumber = q.index + 1;
      this.levelDef = {
        level: q.index + 1,
        name: q.title,
        subtitle: q.subtitle,
        themeIndex: q.themeIndex,
        isBoss: q.groups.some((g) => g.enemy === 'boss_overseer' || g.enemy === 'boss_omegatron'),
        hpScale: q.hpScale,
        speedScale: q.speedScale,
        survivors: q.survivors,
        llamas: q.llamas,
        groups: [...q.groups],
      };
    } else {
      this.levelNumber = config.startLevel ?? 1;
      this.levelDef = getLevelDef(this.levelNumber);
    }

    this.player = this.createInitialPlayer();
    if (this.mode === 'quest' && this.questDef) {
      const startGun = this.makeWeaponSlot(this.questDef.startWeapon);
      this.player.slots = [startGun, null, null];
      this.player.activeSlot = 0;
    }
    if (!this.perksDisabled) {
      for (const id of config.startPerks ?? []) {
        this.player.perks[id] = (this.player.perks[id] ?? 0) + 1;
        this.applyLastingPerkEffects(id);
      }
      this.bonusPicksLeft = config.bonusPicks ?? 0;
      this.player.pendingPerks = this.bonusPicksLeft;
    }
    this.telemetry = this.createTelemetry(config.seed);
    if (this.questDef) {
      this.telemetry.questId = this.questDef.id;
    }
    this.currentLevelStats = this.createLevelStats(this.levelNumber);

    this.startLevel(this.levelNumber, true);
  }

  private createInitialPlayer(): PlayerState {
    const startSlot = this.makeWeaponSlot('pulse_pistol');
    return {
      x: WORLD_W * 0.5,
      y: WORLD_H * 0.5,
      prevX: WORLD_W * 0.5,
      prevY: WORLD_H * 0.5,
      vx: 0,
      vy: 0,
      radius: 13,
      aimAngle: 0,
      walkCycle: 0,
      hp: 100,
      maxHp: 100,
      shield: 0,
      maxShield: 60,
      xp: 0,
      nextXp: xpRequiredForNextLevel(1),
      xpLevel: 1,
      score: 0,
      pendingPerks: 0,
      perkChoices: [],
      perks: {},
      slots: [startSlot, null, null],
      activeSlot: 0,
      dashTimer: 0,
      dashCooldown: 0,
      pistolTossCooldown: 0,
      dashDirX: 1,
      dashDirY: 0,
      invulnTimer: 0.8,
      hitFlash: 0,
      hotSwapTimer: 0,
      overdriveTimer: 0,
      fireBulletsTimer: 0,
      doubleXpTimer: 0,
      shepherdTimer: 0,
      reflexBoostTimer: 0,
      freezeTimer: 0,
      energizerTimer: 0,
      ionNovaCooldown: 0,
      regenAccum: 0,
      kills: 0,
      rescueCount: 0,
      rescueCombo: 0,
      rescueComboTimer: 0,
      nearbyWeaponPickupId: null,
      weaponDropsUsed: 0,
      spreadBloom: 0,
      runMomentum: 0,
      standStillTimer: 0,
      pyrokineticTimer: 0,
      radioactiveTimer: 0,
      evilEyeTargetId: null,
      leanMeanTimer: 0,
      hotTemperedTimer: 4.0,
      fireCoughTimer: 3.0,
      jinxedTimer: 3.2,
      livingFortressBonus: 0,
      deathClockTimer: 0,
      doctorTargetId: null,
      telekineticTargetId: null,
      telekineticTimer: 0,
      lovePotionTimer: 0,
      threeWayTimer: 0,
      buddyDroidTimer: 0,
      buddyDroidX: WORLD_W * 0.5 + 36,
      buddyDroidY: WORLD_H * 0.5,
      buddyDroidFireTimer: 0.4,
    };
  }

  private createTelemetry(seed: number): RunTelemetry {
    const damageByType = {} as Record<DamageType, number>;
    const killsByType = {} as Record<DamageType, number>;
    for (const dt of ALL_DAMAGE_TYPES) {
      damageByType[dt] = 0;
      killsByType[dt] = 0;
    }
    return {
      seed,
      mode: this.mode,
      outcome: 'playing',
      maxLevel: this.levelNumber,
      level1Cleared: false,
      score: 0,
      kills: 0,
      rescues: 0,
      combos: 0,
      duration: 0,
      damageByType,
      killsByType,
      damageTakenByEnemy: {},
      weaponsPicked: {},
      weaponDrops: 0,
      perksPicked: {},
      levels: [],
    };
  }

  private createLevelStats(level: number): LevelStats {
    return {
      level,
      cleared: false,
      duration: 0,
      endHpPct: 1,
      kills: 0,
      damageTaken: 0,
      killedBy: null,
    };
  }

  public makeWeaponSlot(weaponId: WeaponId): WeaponSlotState {
    const def = WEAPON_DEFS[weaponId];
    const maxClip = this.computeMaxClip(def.clipSize);
    return {
      weaponId,
      clip: maxClip,
      maxClip,
      reloadTimer: 0,
      reloadDuration: this.computeReloadTime(def.reloadTime),
      fireCooldown: 0,
      shotCounter: 0,
      angryReloadTriggered: false,
    };
  }

  private perkLevel(id: PerkId): number {
    return this.player?.perks[id] ?? 0;
  }

  private computeMaxClip(baseClip: number): number {
    const mult = 1 + this.perkLevel('extended_mags') * 0.25;
    const favBonus = this.perkLevel('my_favourite_weapon') > 0 ? Math.max(2, Math.round(baseClip * 0.25)) : 0;
    return Math.max(1, Math.round(baseClip * mult) + favBonus);
  }

  private computeReloadTime(baseReload: number): number {
    const mult = Math.pow(0.72, this.perkLevel('fast_loader'));
    return Math.max(0.1, baseReload * mult);
  }

  public getActiveSlot(): WeaponSlotState {
    const p = this.player;
    let slot = p.slots[p.activeSlot];
    if (!slot) {
      // Find first occupied slot
      const found = p.slots.findIndex((s) => s !== null);
      if (found >= 0) {
        p.activeSlot = found;
        slot = p.slots[found]!;
      } else {
        // Fallback so player can never be softlocked without a weapon
        slot = this.makeWeaponSlot('pulse_pistol');
        p.slots[0] = slot;
        p.activeSlot = 0;
      }
    }
    return slot;
  }

  public getActiveBoss(): EnemyState | null {
    for (const e of this.enemies) {
      if (e.tags.includes('boss')) return e;
    }
    return null;
  }

  private emit(ev: SimEvent): void {
    this.events.push(ev);
  }

  private startLevel(levelNum: number, initial = false): void {
    if (this.mode === 'quest' && this.questDef) {
      this.levelNumber = this.questDef.index + 1;
      this.levelDef = {
        level: this.levelNumber,
        name: this.questDef.title,
        subtitle: this.questDef.subtitle,
        themeIndex: this.questDef.themeIndex,
        isBoss: this.questDef.groups.some((g) => g.enemy === 'boss_overseer' || g.enemy === 'boss_omegatron'),
        hpScale: this.questDef.hpScale,
        speedScale: this.questDef.speedScale,
        survivors: this.questDef.survivors,
        llamas: this.questDef.llamas,
        groups: [...this.questDef.groups],
      };
    } else {
      this.levelNumber = levelNum;
      this.levelDef = getLevelDef(levelNum);
    }
    this.levelTime = 0;
    this.lastProgressTime = 0;
    this.questIdleClearTimer = 0;
    this.weightDropTimer = this.rng.range(14, 19);
    this.baiterTimer = this.mode === 'quest' ? 45 : 50;
    this.bossSupplyTimer = this.levelDef.bossSupplyInterval ?? 10;
    this.telemetry.maxLevel = Math.max(this.telemetry.maxLevel, this.levelNumber);
    this.currentLevelStats = this.createLevelStats(this.levelNumber);

    if (!initial) {
      // Small breather heal on advancing sectors
      const heal = Math.round(this.player.maxHp * 0.22);
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + heal);
      this.player.invulnTimer = Math.max(this.player.invulnTimer, 1.0);
    }

    // Clear residual enemy bullets & enemy hazards, keep player pickups briefly
    for (let i = 0; i < this.projectiles.length; i++) {
      if (this.projectiles[i]!.owner !== 'player') this.projectiles[i]!.dead = true;
    }
    this.compactProjectiles();
    for (let i = 0; i < this.shockwaves.length; i++) {
      if (this.shockwavePool.length < MAX_SHOCKWAVE_POOL) {
        this.shockwavePool.push(this.shockwaves[i]!);
      }
    }
    this.shockwaves.length = 0;
    this.hazards = [];
    this.fallingWeights = [];
    this.enemies = [];
    this.survivors = [];

    // Populate spawn queue (Campaign & Quest; Survival uses continuous escalating spawner)
    if (this.mode === 'campaign' || this.mode === 'quest') {
      this.spawns = this.levelDef.groups.map((g) => ({
        enemy: g.enemy,
        count: g.count,
        delay: g.delay,
        interval: g.interval,
        spawned: 0,
        timer: g.delay,
        edge: g.edge,
      }));
    } else {
      this.spawns = [];
      this.endlessSpawnTimer = 0.45;
    }

    // Spawn rescuable humans & Llamatron Beasties safely away from walls
    for (let i = 0; i < this.levelDef.survivors; i++) {
      this.spawnSurvivor('human');
    }
    for (let i = 0; i < this.levelDef.llamas; i++) {
      this.spawnSurvivor(this.randomBeastieKind(i));
    }

    // Free starter weapon drop: only on full-pool sandbox/bot runs OR Campaign Sector 1
    const allowFreeDrop =
      this.mode === 'campaign' &&
      !this.pistolOnly &&
      this.levelDef.starterWeaponDrop !== undefined &&
      (this.unlockedWeapons === null || levelNum === 1);
    if (allowFreeDrop && this.levelDef.starterWeaponDrop) {
      const dropId =
        this.unlockedWeapons && !this.unlockedWeapons.has(this.levelDef.starterWeaponDrop)
          ? 'scattergun'
          : this.levelDef.starterWeaponDrop;
      const angle = this.rng.range(0, Math.PI * 2);
      const dist = this.rng.range(110, 175);
      const wx = clamp(this.player.x + Math.cos(angle) * dist, 90, WORLD_W - 90);
      const wy = clamp(this.player.y + Math.sin(angle) * dist, 90, WORLD_H - 90);
      this.spawnWeaponPickup(dropId, wx, wy, 0);
    }

    if (this.levelDef.spawnMedkit && this.mode !== 'quest') {
      const angle = this.rng.range(0, Math.PI * 2);
      const dist = this.rng.range(140, 220);
      const mx = clamp(this.player.x + Math.cos(angle) * dist, 90, WORLD_W - 90);
      const my = clamp(this.player.y + Math.sin(angle) * dist, 90, WORLD_H - 90);
      this.spawnPowerup('medkit', mx, my);
    }

    this.phase = 'playing';
    this.emit({
      type: 'wave_start',
      level: levelNum,
      name: this.levelDef.name,
      isBoss: this.levelDef.isBoss,
      themeIndex: this.levelDef.themeIndex,
      isHerdWave: this.levelDef.llamas >= 4,
    });
  }

  public continueEndless(): void {
    if (this.phase === 'victory') {
      this.startLevel(this.levelNumber + 1);
    }
  }

  public clearEvents(): void {
    this.events.length = 0;
  }

  public takeEvents(): SimEvent[] {
    const out = this.events.slice();
    this.events.length = 0;
    return out;
  }

  public step(dt: number, input: InputFrame): SimEvent[] {
    this.events.length = 0;
    if (this.phase === 'game_over' || this.phase === 'victory') {
      return this.events;
    }

    // Update decaying visual effects even during brief transitions
    this.updateVisuals(dt);

    // Handle perk picking screen
    if (this.phase === 'awaiting_perk') {
      if (
        input.perkChoice !== null &&
        input.perkChoice >= 0 &&
        input.perkChoice < this.player.perkChoices.length
      ) {
        this.applyPerkChoice(input.perkChoice);
      }
      return this.events;
    }

    // Handle level clear celebration breather
    if (this.phase === 'level_clear') {
      this.snapshotPrevPositions();
      this.time += dt;
      this.levelClearTimer -= dt;
      this.updateRecoveryTimers(dt);
      this.updatePlayerMovement(dt * 0.65, input);
      const lci = this.levelClearInput;
      lci.moveX = input.moveX;
      lci.moveY = input.moveY;
      lci.aimX = input.aimX;
      lci.aimY = input.aimY;
      lci.aimWorldX = input.aimWorldX;
      lci.aimWorldY = input.aimWorldY;
      lci.fire = false;
      lci.dash = input.dash;
      lci.reload = input.reload;
      lci.dropWeapon = input.dropWeapon;
      lci.nextWeapon = input.nextWeapon;
      lci.prevWeapon = input.prevWeapon;
      lci.weaponSlot = input.weaponSlot;
      lci.pickupInteract = input.pickupInteract;
      lci.pause = input.pause;
      lci.perkChoice = input.perkChoice;
      lci.openPerkMenu = false;
      this.updatePlayerWeapons(dt, lci);
      this.updateHazards(dt);
      this.updateFallingWeights(dt);
      this.updateProjectiles(dt);
      this.updateSurvivors(dt);
      this.updatePickups(dt, lci);
      if (this.levelClearTimer <= 0) {
        if (this.mode === 'campaign' && this.levelNumber === CAMPAIGN_LEVELS) {
          this.phase = 'victory';
          this.telemetry.outcome = 'victory';
          this.telemetry.score = this.player.score;
          this.emit({ type: 'victory', score: this.player.score });
        } else {
          this.startLevel(this.levelNumber + 1);
        }
      }
      return this.events;
    }

    // Player voluntarily opens banked perk menu (Crimsonland-style non-blocking perks)
    if (this.phase === 'playing' && input.openPerkMenu && this.openPerkMenu()) {
      return this.events;
    }

    this.snapshotPrevPositions();

    this.time += dt;
    this.levelTime += dt;
    this.telemetry.duration += dt;
    this.currentLevelStats.duration += dt;

    // Update player timers & regen
    this.updatePlayerTimers(dt);

    // Movement + dash
    this.updatePlayerMovement(dt, input);

    // Weapon slots, drop, swap, reload, fire
    this.updatePlayerWeapons(dt, input);

    // Spawners
    this.updateSpawners(dt);

    // Compute ambient time-slow intensity (for GLSL shader & audio)
    this.timeSlowFactor = this.computeTimeSlowFactor();

    // Build uniform spatial grid once per step for collisions, separation & AoE queries
    this.rebuildEnemyGrid();

    // Track D: aim-ray targeting perks (Evil Eyes & Pyrokinetic) + Radioactive aura
    this.updateActivePerkAuras(dt);

    // Update entities
    this.updateSurvivors(dt);
    this.updateBuddyDroid(dt);
    this.updateHazards(dt);
    this.updateFallingWeights(dt);
    this.updateProjectiles(dt);
    this.updateEnemies(dt);
    this.updatePickups(dt, input);

    // Boss supply drops so fights stay dynamic and stocked
    if (this.levelDef.isBoss && this.getActiveBoss()) {
      this.bossSupplyTimer -= dt;
      if (this.bossSupplyTimer <= 0) {
        this.bossSupplyTimer = this.levelDef.bossSupplyInterval ?? 10;
        const sx = this.rng.range(160, WORLD_W - 160);
        const sy = this.rng.range(140, WORLD_H - 140);
        if (this.player.hp < this.player.maxHp * 0.72) {
          this.spawnPowerup('medkit', sx, sy);
        } else if (!this.pistolOnly && this.rng.chance(0.55)) {
          const w = this.rollWeaponDrop();
          this.spawnWeaponPickup(w, sx, sy, 0);
        } else {
          this.spawnPowerup(this.rollPowerup(), sx, sy);
        }
      }
    }

    // Check if level / quest cleared (Campaign & Quest; Survival runs endlessly!)
    if (
      (this.mode === 'campaign' || this.mode === 'quest') &&
      this.phase === 'playing' &&
      this.allSpawnsDone() &&
      this.onlyMinesLeft()
    ) {
      for (const mine of [...this.enemies]) {
        this.spawnShockwave(mine.x, mine.y, 70, 0.02, '#ffde59', false);
        this.emit({ type: 'explosion', x: mine.x, y: mine.y, radius: 70, damageType: 'fire' });
      }
      this.enemies = [];
      this.rebuildEnemyGrid(); // level_clear never rebuilds it, so drop the cleared mines now
      this.finishLevel();
    }

    this.telemetry.score = this.player.score;
    return this.events;
  }

  public openPerkMenu(): boolean {
    if (this.phase !== 'playing' || this.perksDisabled || this.player.pendingPerks <= 0) {
      return false;
    }
    if (this.player.perkChoices.length === 0) {
      this.player.perkChoices = rollPerkChoices(
        this.player,
        this.rng,
        getPerkChoiceCount(this.player),
        this.unlockedPerks ?? undefined,
        { mode: this.mode, pistolOnly: this.pistolOnly, score: this.player.score }
      );
    }
    if (this.player.perkChoices.length === 0) {
      this.player.pendingPerks = 0;
      return false;
    }
    this.phase = 'awaiting_perk';
    return true;
  }

  public closePerkMenu(): void {
    if (this.phase === 'awaiting_perk') {
      this.phase = 'playing';
    }
  }

  /** True when nothing but inert electrode mines is left in the arena. */
  private onlyMinesLeft(): boolean {
    for (const e of this.enemies) {
      if (e.type !== 'electrode') return false;
    }
    return true;
  }

  private allSpawnsDone(): boolean {
    for (const s of this.spawns) {
      if (s.spawned < s.count) return false;
    }
    return true;
  }

  private finishLevel(): void {
    this.currentLevelStats.cleared = true;
    this.currentLevelStats.endHpPct = clamp(this.player.hp / Math.max(1, this.player.maxHp), 0, 1);
    this.telemetry.levels.push({ ...this.currentLevelStats });
    if (this.levelNumber === 1) {
      this.telemetry.level1Cleared = true;
    }

    // Clear enemy shots on wave clear for satisfying finish
    for (let i = 0; i < this.projectiles.length; i++) {
      if (this.projectiles[i]!.owner !== 'player') this.projectiles[i]!.dead = true;
    }
    this.compactProjectiles();
    this.emit({ type: 'level_clear', level: this.levelNumber });

    if (this.mode === 'campaign') {
      const speedBonus = Math.round(Math.max(0, 45 - this.levelTime) * 65);
      this.player.score += speedBonus;
    }

    if (this.mode === 'quest') {
      const unspentPicks = Math.max(0, this.player.pendingPerks - this.bonusPicksLeft);
      const timeBonus = unspentPicks * 1.0 + this.player.rescueCount * 0.5;
      const finalTime = Math.max(0.5, this.levelTime - timeBonus);
      this.telemetry.questTimeBonus = timeBonus;
      this.telemetry.questFinalTime = finalTime;
      this.telemetry.outcome = 'victory';
      this.telemetry.score = this.player.score;
      this.phase = 'victory';
      this.emit({ type: 'victory', score: this.player.score });
      return;
    }

    if (this.mode === 'campaign' && this.levelNumber === CAMPAIGN_LEVELS) {
      this.phase = 'victory';
      this.telemetry.outcome = 'victory';
      this.telemetry.score = this.player.score;
      this.emit({ type: 'victory', score: this.player.score });
    } else {
      this.phase = 'level_clear';
      this.levelClearTimer = LEVEL_CLEAR_DURATION;
      // Reward supply drop on boss clear or full-pool sandbox/bot runs
      if (!this.pistolOnly && (this.levelDef.isBoss || this.unlockedWeapons === null) && this.levelNumber !== CAMPAIGN_LEVELS) {
        const nextUnlock = getUnlockedWeapons(this.levelNumber + 1, this.unlockedWeapons ?? undefined).filter(
          (w) => this.unlockedWeapons !== null || w.unlockLevel === this.levelNumber + 1
        );
        const dropId =
          nextUnlock.length > 0 ? this.rng.pick(nextUnlock).id : this.rollWeaponDrop();
        const wx = clamp(this.player.x + this.rng.range(-90, 90), 90, WORLD_W - 90);
        const wy = clamp(this.player.y + this.rng.range(-70, 70), 90, WORLD_H - 90);
        this.spawnWeaponPickup(dropId, wx, wy, 0);
      }
    }
  }

  private updateVisuals(dt: number): void {
    for (let i = this.lightningArcs.length - 1; i >= 0; i--) {
      this.lightningArcs[i]!.life -= dt;
      if (this.lightningArcs[i]!.life <= 0) this.lightningArcs.splice(i, 1);
    }
    for (let i = this.beams.length - 1; i >= 0; i--) {
      this.beams[i]!.life -= dt;
      if (this.beams[i]!.life <= 0) this.beams.splice(i, 1);
    }
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i]!;
      sw.life -= dt;
      const t = 1 - clamp(sw.life / sw.maxLife, 0, 1);
      sw.radius = sw.maxRadius * (1 - Math.pow(1 - t, 3));
      if (sw.life <= 0) {
        if (this.shockwavePool.length < MAX_SHOCKWAVE_POOL) {
          this.shockwavePool.push(sw);
        }
        const last = this.shockwaves.pop()!;
        if (i < this.shockwaves.length) {
          this.shockwaves[i] = last;
        }
      }
    }
  }

  private computeTimeSlowFactor(): number {
    let f = 0;
    const p = this.player;
    for (const h of this.hazards) {
      if (h.kind === 'timeslow') {
        const d = Math.hypot(p.x - h.x, p.y - h.y);
        if (d < h.radius * 1.3) f = Math.max(f, 0.85);
        else f = Math.max(f, 0.35);
      }
    }
    if (f < 0.25) {
      let slowedCount = 0;
      for (const e of this.enemies) {
        if (e.slowTimer > 0) slowedCount++;
      }
      if (slowedCount > 0) f = Math.max(f, Math.min(0.45, 0.14 * slowedCount));
    }
    if (this.player.reflexBoostTimer > 0) {
      const ramp = Math.min(1, this.player.reflexBoostTimer / 1.0);
      f = Math.max(f, 0.55 + 0.35 * ramp);
    }
    return clamp(f, 0, 1);
  }

  /**
   * Hit/dash recovery only. Also runs during the level_clear breather, where the buffs, regen and
   * self-damaging perks in `updatePlayerTimers` stay on hold.
   */
  private updateRecoveryTimers(dt: number): void {
    const p = this.player;
    if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    if (p.hitFlash > 0) p.hitFlash = Math.max(0, p.hitFlash - dt);
    if (p.dashCooldown > 0) p.dashCooldown = Math.max(0, p.dashCooldown - dt);
    if (p.pistolTossCooldown > 0) p.pistolTossCooldown = Math.max(0, p.pistolTossCooldown - dt);
  }

  private updatePlayerTimers(dt: number): void {
    const p = this.player;
    this.updateRecoveryTimers(dt);
    if (p.reflexBoostTimer > 0) p.reflexBoostTimer = Math.max(0, p.reflexBoostTimer - dt);
    // Track B: during Reflex Boost, all other timed buff timers decay in slow motion (0.5x)
    const buffDt = p.reflexBoostTimer > 0 ? dt * 0.5 : dt;

    if (p.hotSwapTimer > 0) p.hotSwapTimer = Math.max(0, p.hotSwapTimer - buffDt);
    if (p.overdriveTimer > 0) p.overdriveTimer = Math.max(0, p.overdriveTimer - buffDt);
    if (p.fireBulletsTimer > 0) p.fireBulletsTimer = Math.max(0, p.fireBulletsTimer - buffDt);
    if (p.doubleXpTimer > 0) p.doubleXpTimer = Math.max(0, p.doubleXpTimer - buffDt);
    if (p.shepherdTimer > 0) p.shepherdTimer = Math.max(0, p.shepherdTimer - buffDt);
    if (p.freezeTimer > 0) p.freezeTimer = Math.max(0, p.freezeTimer - buffDt);
    if (p.energizerTimer > 0) p.energizerTimer = Math.max(0, p.energizerTimer - buffDt);
    if (p.lovePotionTimer > 0) p.lovePotionTimer = Math.max(0, p.lovePotionTimer - buffDt);
    if (p.threeWayTimer > 0) p.threeWayTimer = Math.max(0, p.threeWayTimer - buffDt);
    if (p.buddyDroidTimer > 0) p.buddyDroidTimer = Math.max(0, p.buddyDroidTimer - buffDt);
    if (p.ionNovaCooldown > 0) p.ionNovaCooldown = Math.max(0, p.ionNovaCooldown - dt);
    if (p.rescueComboTimer > 0) {
      p.rescueComboTimer = Math.max(0, p.rescueComboTimer - dt);
      if (p.rescueComboTimer === 0) p.rescueCombo = 0;
    }

    // Track A: accuracy bloom recovery (Sharpshooter pins spread bloom to zero)
    if (this.perkLevel('sharpshooter') > 0) {
      p.spreadBloom = 0;
    } else if (p.spreadBloom > 0) {
      p.spreadBloom = Math.max(0, p.spreadBloom - 0.38 * dt);
    }

    const regen = this.perkLevel('regeneration');
    if (regen > 0 && p.hp > 0 && p.hp < p.maxHp && p.deathClockTimer <= 0) {
      p.regenAccum += regen * 1.2 * (1 + this.perkLevel('greater_regeneration')) * dt;
      if (p.regenAccum >= 1) {
        const add = Math.floor(p.regenAccum);
        p.regenAccum -= add;
        p.hp = Math.min(p.maxHp, p.hp + add);
      }
    }

    // Death Clock countdown: immune to hits, but drains to 0 over 30s
    if (p.deathClockTimer > 0) {
      p.deathClockTimer = Math.max(0, p.deathClockTimer - dt);
      p.hp = Math.max(0, p.maxHp * (p.deathClockTimer / 30));
      if (p.deathClockTimer <= 0) {
        this.triggerPlayerDeath('self', false);
        return;
      }
    }

    // Lean Mean Exp. Machine: +10 raw XP every 0.25s
    if (this.perkLevel('lean_mean_exp') > 0) {
      p.leanMeanTimer -= dt;
      if (p.leanMeanTimer <= 0) {
        p.leanMeanTimer = 0.25;
        this.grantRawXp(10);
      }
    }

    // Hot Tempered: periodic 8-bolt radial burst
    if (this.perkLevel('hot_tempered') > 0) {
      p.hotTemperedTimer -= dt;
      if (p.hotTemperedTimer <= 0) {
        p.hotTemperedTimer = this.rng.range(3.0, 7.5);
        const isFire = p.fireBulletsTimer > 0;
        const dmgType: DamageType = isFire ? 'fire' : 'laser';
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          const col = isFire ? '#ff6a1a' : k % 2 === 0 ? '#22f3ff' : '#ff2a6d';
          this.spawnProjectile({
            owner: 'player',
            damageType: dmgType,
            x: p.x + Math.cos(a) * (p.radius + 6),
            y: p.y + Math.sin(a) * (p.radius + 6),
            vx: Math.cos(a) * 600,
            vy: Math.sin(a) * 600,
            radius: 5,
            damage: 42 * this.getGlobalDamageMult(),
            life: 0.9,
            maxLife: 0.9,
            pierce: 1,
            bounces: 0,
            knockback: 110,
            hitIds: [],
            color: col,
            size: 5,
          });
        }
      }
    }

    // Fire Cough: periodic blazing firebolt toward aim
    if (this.perkLevel('fire_cough') > 0) {
      p.fireCoughTimer -= dt;
      if (p.fireCoughTimer <= 0) {
        p.fireCoughTimer = this.rng.range(2.2, 4.8);
        const a = p.aimAngle + this.rng.range(-0.04, 0.04);
        this.spawnProjectile({
          owner: 'player',
          damageType: 'fire',
          x: p.x + Math.cos(a) * (p.radius + 8),
          y: p.y + Math.sin(a) * (p.radius + 8),
          vx: Math.cos(a) * 660,
          vy: Math.sin(a) * 660,
          radius: 6,
          damage: 58 * this.getGlobalDamageMult() * (1 + this.perkLevel('pyromaniac') * 0.25),
          life: 1.0,
          maxLife: 1.0,
          pierce: 1,
          bounces: 0,
          knockback: 120,
          hitIds: [],
          color: '#ff7b00',
          size: 6,
        });
      }
    }

    // Jinxed: periodic 10% self-hit for 5 HP & vaporizes a random non-boss enemy
    if (this.perkLevel('jinxed') > 0) {
      p.jinxedTimer -= dt;
      if (p.jinxedTimer <= 0) {
        p.jinxedTimer = this.rng.range(2.5, 4.5);
        if (this.rng.chance(0.1)) {
          p.hp = Math.max(0, p.hp - 5);
          p.hitFlash = 0.2;
          if (p.hp <= 0) {
            this.triggerPlayerDeath('self', false);
            return;
          }
        }
        if (p.freezeTimer <= 0) {
          const candidates: EnemyState[] = [];
          for (let i = 0; i < this.enemies.length; i++) {
            const cand = this.enemies[i]!;
            if (cand.hp > 0 && !cand.tags.includes('boss')) candidates.push(cand);
          }
          if (candidates.length > 0) {
            const pick = candidates[this.rng.int(0, candidates.length - 1)]!;
            this.spawnShockwave(pick.x, pick.y, 44, 0.025, '#c084fc', false);
            this.vaporizeEnemy(pick, true);
          }
        }
      }
    }
  }

  private updatePlayerMovement(dt: number, input: InputFrame): void {
    const p = this.player;

    // Normalize movement vector (fixes diagonal speed exploit; exact 45° for W+D)
    let mx = input.moveX;
    let my = input.moveY;
    const mag = Math.hypot(mx, my);
    if (mag > 1) {
      mx /= mag;
      my /= mag;
    }

    // Update aim angle
    if (input.aimWorldX !== undefined && input.aimWorldY !== undefined) {
      const dx = input.aimWorldX - p.x;
      const dy = input.aimWorldY - p.y;
      if (dx * dx + dy * dy > 4) {
        p.aimAngle = Math.atan2(dy, dx);
      }
    } else if (Math.hypot(input.aimX, input.aimY) > 0.1) {
      p.aimAngle = Math.atan2(input.aimY, input.aimX);
    }

    // Trigger Phase Dash
    if (input.dash && p.dashCooldown <= 0 && p.dashTimer <= 0) {
      const dx = mag > 0.1 ? mx : Math.cos(p.aimAngle);
      const dy = mag > 0.1 ? my : Math.sin(p.aimAngle);
      const dLen = Math.hypot(dx, dy) || 1;
      p.dashDirX = dx / dLen;
      p.dashDirY = dy / dLen;
      p.dashTimer = 0.17;
      const cdMult = Math.pow(0.82, this.perkLevel('dodger'));
      p.dashCooldown = 1.1 * cdMult;
      p.invulnTimer = Math.max(p.invulnTimer, 0.24);
      this.emit({ type: 'dash', x: p.x, y: p.y, dx: p.dashDirX, dy: p.dashDirY });

      if (this.perkLevel('chrono_mastery') > 0) {
        this.spawnHazard('timeslow', p.x, p.y, 92 + this.perkLevel('chrono_mastery') * 24, 3.2, 0, 'player');
      }
    }

    const baseSpeed = 215;
    const speedMult =
      (1 + this.perkLevel('dodger') * 0.08) *
      (1 + this.perkLevel('long_distance_runner') * 0.35 * p.runMomentum) *
      (p.overdriveTimer > 0 ? 1.28 : 1) *
      (p.shepherdTimer > 0 ? 1.2 : 1) *
      (p.reflexBoostTimer > 0 ? 0.85 : 1) *
      (this.getActiveSlot().weaponId === 'mean_minigun' ? 0.55 : 1);
    const maxSpeed = baseSpeed * speedMult;

    // Track D: Long Distance Runner momentum, Living Fortress charge & Man Bomb stand-still timer
    if (mag > 0.15) {
      p.runMomentum = Math.min(1, p.runMomentum + dt / 0.85);
      p.standStillTimer = 0;
      p.livingFortressBonus = 0;
    } else {
      p.runMomentum = 0;
      if (this.perkLevel('living_fortress') > 0) {
        p.livingFortressBonus = Math.min(1.5, p.livingFortressBonus + 0.05 * dt);
      }
      if (this.perkLevel('man_bomb') > 0) {
        p.standStillTimer += dt;
        if (p.standStillTimer >= 3.0) {
          p.standStillTimer = 0;
          const mbLvl = this.perkLevel('man_bomb');
          this.spawnShockwave(p.x, p.y, 150, 0.032, '#ff2a6d', false);
          for (let k = 0; k < 12; k++) {
            const a = (k / 12) * Math.PI * 2;
            this.spawnProjectile({
              owner: 'player',
              damageType: 'laser',
              x: p.x + Math.cos(a) * (p.radius + 6),
              y: p.y + Math.sin(a) * (p.radius + 6),
              vx: Math.cos(a) * 620,
              vy: Math.sin(a) * 620,
              radius: 5,
              damage: (48 + 20 * (mbLvl - 1)) * this.getGlobalDamageMult(),
              life: 0.9,
              maxLife: 0.9,
              pierce: 2,
              bounces: 0,
              knockback: 130,
              hitIds: [],
              color: '#ff2a6d',
              size: 5,
            });
          }
        }
      }
    }

    if (p.dashTimer > 0) {
      p.dashTimer = Math.max(0, p.dashTimer - dt);
      p.vx = p.dashDirX * 660;
      p.vy = p.dashDirY * 660;
    } else {
      const targetVx = mx * maxSpeed;
      const targetVy = my * maxSpeed;
      const accel = mag > 0.05 ? 16 : 14;
      const blend = clamp(accel * dt, 0, 1);
      p.vx += (targetVx - p.vx) * blend;
      p.vy += (targetVy - p.vy) * blend;
    }

    p.x = clamp(p.x + p.vx * dt, ARENA_MARGIN + p.radius, WORLD_W - ARENA_MARGIN - p.radius);
    p.y = clamp(p.y + p.vy * dt, ARENA_MARGIN + p.radius, WORLD_H - ARENA_MARGIN - p.radius);

    const speed = Math.hypot(p.vx, p.vy);
    if (speed > 20) {
      p.walkCycle += dt * (speed / 24);
    }
  }

  private updatePlayerWeapons(dt: number, input: InputFrame): void {
    const p = this.player;

    // Weapon slot selection
    const prevSlotIdx = p.activeSlot;
    if (input.weaponSlot !== null && input.weaponSlot >= 0 && input.weaponSlot < MAX_SLOTS) {
      if (p.slots[input.weaponSlot]) {
        p.activeSlot = input.weaponSlot;
      }
    } else if (input.nextWeapon) {
      this.cycleWeapon(1);
    } else if (input.prevWeapon) {
      this.cycleWeapon(-1);
    }

    if (p.activeSlot !== prevSlotIdx && this.perkLevel('hot_swap') > 0) {
      p.hotSwapTimer = 1.6 + this.perkLevel('hot_swap') * 0.6;
    }

    // Drop weapon
    if (input.dropWeapon) {
      this.dropActiveWeapon();
    }

    // Swap crate nearby
    if (input.pickupInteract && p.nearbyWeaponPickupId !== null) {
      const idx = this.pickups.findIndex((pk) => pk.id === p.nearbyWeaponPickupId);
      if (idx >= 0) {
        const pk = this.pickups[idx]!;
        if (pk.kind === 'weapon' && pk.weaponId) {
          this.swapActiveWeaponWithPickup(idx);
        }
      }
    }

    // Update all weapon slot timers (and passive hot-swap reload for holstered guns)
    const isStandingStill = Math.hypot(input.moveX, input.moveY) <= 0.15;
    const hotSwap = this.perkLevel('hot_swap');
    const stationaryReload = isStandingStill && this.perkLevel('stationary_reloader') > 0;
    const angryReloader = this.perkLevel('angry_reloader') > 0;
    for (let i = 0; i < MAX_SLOTS; i++) {
      const slot = p.slots[i];
      if (!slot) continue;
      if (slot.fireCooldown > 0) {
        slot.fireCooldown = Math.max(0, slot.fireCooldown - dt);
      }
      if (slot.reloadTimer > 0 && (i === p.activeSlot || hotSwap > 0)) {
        const rate =
          i === p.activeSlot ? (stationaryReload ? 3 : 1) : 0.75 + hotSwap * 0.25;
        slot.reloadTimer -= dt * rate;
        if (
          i === p.activeSlot &&
          angryReloader &&
          !slot.angryReloadTriggered &&
          slot.reloadDuration > 0.5 &&
          slot.reloadTimer <= slot.reloadDuration * 0.5
        ) {
          slot.angryReloadTriggered = true;
          const bolts = Math.min(18, Math.floor(7 + 4 * slot.reloadDuration));
          this.spawnShockwave(p.x, p.y, 120, 0.03, '#ff2a6d', false);
          for (let k = 0; k < bolts; k++) {
            const a = (k / bolts) * Math.PI * 2;
            this.spawnProjectile({
              owner: 'player',
              damageType: 'laser',
              x: p.x + Math.cos(a) * (p.radius + 6),
              y: p.y + Math.sin(a) * (p.radius + 6),
              vx: Math.cos(a) * 610,
              vy: Math.sin(a) * 610,
              radius: 4.5,
              damage: 34 * this.getGlobalDamageMult(),
              life: 0.75,
              maxLife: 0.75,
              pierce: 1,
              bounces: 0,
              knockback: 100,
              hitIds: [],
              color: '#ff2a6d',
              size: 4.5,
            });
          }
        }
        if (slot.reloadTimer <= 0) {
          slot.reloadTimer = 0;
          slot.clip = slot.maxClip;
          slot.angryReloadTriggered = false;
        }
      }
    }

    const active = this.getActiveSlot();

    // Anxious Loader: tapping fire during a reload shaves 0.06s off remaining reload time
    if (
      input.fire &&
      !this.prevFirePressed &&
      active.reloadTimer > 0 &&
      this.perkLevel('anxious_loader') > 0
    ) {
      active.reloadTimer = Math.max(0, active.reloadTimer - 0.06);
      if (active.reloadTimer <= 0) {
        active.reloadTimer = 0;
        active.clip = active.maxClip;
        active.angryReloadTriggered = false;
      }
    }

    // Manual reload
    if (input.reload && active.reloadTimer <= 0 && active.clip < active.maxClip) {
      this.startReload(active);
    }

    // Fire active weapon (or keep firing during reload with Regression Bullets / Ammunition Within)
    if (input.fire && active.fireCooldown <= 0) {
      const aimWorldDist =
        input.aimWorldX !== undefined && input.aimWorldY !== undefined
          ? Math.hypot(input.aimWorldX - p.x, input.aimWorldY - p.y)
          : undefined;
      if (active.reloadTimer <= 0) {
        this.fireWeapon(active, false, aimWorldDist);
      } else if (this.perkLevel('regression_bullets') > 0 && p.xp > 0) {
        const def = WEAPON_DEFS[active.weaponId];
        const xpCost =
          def.special === 'flame' ? 10 : Math.max(8, Math.round(active.reloadDuration * 80));
        p.xp = Math.max(0, p.xp - Math.min(p.xp, xpCost));
        this.fireWeapon(active, true, aimWorldDist);
      } else if (this.perkLevel('ammunition_within') > 0 && p.hp > 0) {
        const def = WEAPON_DEFS[active.weaponId];
        this.fireWeapon(active, true, aimWorldDist);
        if (p.shield <= 0 && p.deathClockTimer <= 0) {
          const dodgeChance =
            this.perkLevel('ninja') > 0 ? 1 / 3 : this.perkLevel('dodger') > 0 ? 1 / 5 : 0;
          if (dodgeChance <= 0 || !this.rng.chance(dodgeChance)) {
            if (this.perkLevel('highlander') > 0) {
              if (this.rng.chance(0.1)) {
                this.triggerPlayerDeath('self', false);
              }
            } else {
              const hpCost =
                (def.special === 'flame' ? 0.35 : 1.5) *
                (this.perkLevel('tough_reloader') > 0 ? 0.5 : 1) *
                Math.pow(0.82, this.perkLevel('thick_skinned'));
              p.hp = Math.max(0, p.hp - hpCost);
              if (p.hp <= 0) {
                this.triggerPlayerDeath('self', false);
              }
            }
          }
        }
      }
    }

    this.prevFirePressed = input.fire;
  }

  private cycleWeapon(dir: 1 | -1): void {
    const p = this.player;
    for (let step = 1; step <= MAX_SLOTS; step++) {
      const idx = (p.activeSlot + dir * step + MAX_SLOTS) % MAX_SLOTS;
      if (p.slots[idx]) {
        p.activeSlot = idx;
        return;
      }
    }
  }

  public dropActiveWeapon(): boolean {
    const p = this.player;
    const slot = p.slots[p.activeSlot];
    if (!slot) return false;

    const occupiedCount = p.slots.filter((s) => s !== null).length;
    const isVolatile = this.perkLevel('volatile_toss') > 0;

    // The lone fallback pulse_pistol can't be dropped. With volatile_toss it can be thrown, but it
    // is replaced for free, so a cooldown stops it from being an unlimited grenade supply.
    if (occupiedCount === 1 && slot.weaponId === 'pulse_pistol') {
      if (!isVolatile || p.pistolTossCooldown > 0) return false;
      p.pistolTossCooldown = PISTOL_TOSS_COOLDOWN;
    }

    const dropDist = 66;
    const dx = Math.cos(p.aimAngle);
    const dy = Math.sin(p.aimAngle);
    const tx = clamp(p.x + dx * dropDist, 48, WORLD_W - 48);
    const ty = clamp(p.y + dy * dropDist, 48, WORLD_H - 48);

    const droppedId = slot.weaponId;
    const droppedClip = slot.clip;
    p.slots[p.activeSlot] = null;
    p.weaponDropsUsed++;
    this.telemetry.weaponDrops++;

    // Pick next available weapon or fallback pulse_pistol
    const remaining = p.slots.findIndex((s) => s !== null);
    if (remaining >= 0) {
      p.activeSlot = remaining;
    } else {
      p.slots[0] = this.makeWeaponSlot('pulse_pistol');
      p.activeSlot = 0;
    }

    const pk = this.spawnWeaponPickup(droppedId, p.x + dx * 24, p.y + dy * 24, DROP_GRACE_SECONDS);
    pk.clip = droppedClip;
    pk.vx = (tx - pk.x) * 4.2;
    pk.vy = (ty - pk.y) * 4.2;
    if (isVolatile) {
      pk.volatileTimer = 1.05;
      pk.pickupDelay = 1.5; // don't accidentally grab your live grenade
    }

    this.emit({ type: 'weapon_drop', x: pk.x, y: pk.y, weaponId: droppedId, volatile: isVolatile });
    return true;
  }

  private swapActiveWeaponWithPickup(pickupIndex: number): void {
    const p = this.player;
    const pk = this.pickups[pickupIndex]!;
    if (!pk.weaponId) return;

    const oldSlot = p.slots[p.activeSlot];
    const incomingId = pk.weaponId;
    const incomingClip = pk.clip;
    this.pickups.splice(pickupIndex, 1);

    const newSlot = this.makeWeaponSlot(incomingId);
    this.restoreClip(newSlot, incomingClip);
    p.slots[p.activeSlot] = newSlot;
    p.nearbyWeaponPickupId = null;

    if (this.perkLevel('hot_swap') > 0) {
      p.hotSwapTimer = 1.6 + this.perkLevel('hot_swap') * 0.6;
    }

    if (oldSlot) {
      const dx = -Math.cos(p.aimAngle);
      const dy = -Math.sin(p.aimAngle);
      const dropped = this.spawnWeaponPickup(
        oldSlot.weaponId,
        clamp(p.x + dx * 30, 48, WORLD_W - 48),
        clamp(p.y + dy * 30, 48, WORLD_H - 48),
        DROP_GRACE_SECONDS
      );
      dropped.clip = oldSlot.clip;
    }

    this.telemetry.weaponsPicked[incomingId] = (this.telemetry.weaponsPicked[incomingId] ?? 0) + 1;
    this.emit({ type: 'weapon_swap', x: p.x, y: p.y, weaponId: incomingId });
    this.emit({
      type: 'pickup',
      x: p.x,
      y: p.y,
      kind: 'weapon',
      label: WEAPON_DEFS[incomingId].shortName,
      color: WEAPON_DEFS[incomingId].color,
    });
  }

  /** Gives a picked-up gun the ammo it was dropped with; an empty one starts reloading. */
  private restoreClip(slot: WeaponSlotState, droppedClip: number | undefined): void {
    if (droppedClip === undefined) return;
    slot.clip = clamp(droppedClip, 0, slot.maxClip);
    if (slot.clip <= 0) this.startReload(slot);
  }

  private startReload(slot: WeaponSlotState): void {
    const def = WEAPON_DEFS[slot.weaponId];
    slot.reloadDuration = this.computeReloadTime(def.reloadTime);
    slot.reloadTimer = slot.reloadDuration;
    slot.angryReloadTriggered = false;
    this.emit({ type: 'reload', x: this.player.x, y: this.player.y, weaponId: slot.weaponId });
  }

  private getGlobalDamageMult(): number {
    return (
      (1 + this.perkLevel('bloody_mess') * 0.12) *
      (1 + this.perkLevel('glass_cannon') * 0.3) *
      (this.player.overdriveTimer > 0 ? 1.25 : 1) *
      (this.player.shepherdTimer > 0 ? 1.18 : 1)
    );
  }

  private fireWeapon(slot: WeaponSlotState, skipAmmo = false, aimWorldDist?: number): void {
    const p = this.player;
    const def = WEAPON_DEFS[slot.weaponId];
    const effectiveType: DamageType = p.fireBulletsTimer > 0 ? 'fire' : def.damageType;

    const rofMult =
      (1 + this.perkLevel('trigger_happy') * 0.14) *
      (this.perkLevel('sharpshooter') > 0 ? 0.95 : 1) *
      (p.overdriveTimer > 0 ? 1.38 : 1) *
      (p.hotSwapTimer > 0 ? 1.25 : 1);
    slot.fireCooldown = 1 / (def.fireRate * rofMult);
    // Reflex Boost grants infinite ammo! Regression Bullets / Ammunition Within pass skipAmmo.
    if (!skipAmmo && p.reflexBoostTimer <= 0) {
      slot.clip--;
    }
    slot.shotCounter++;

    const muzzleX = p.x + Math.cos(p.aimAngle) * (p.radius + 9);
    const muzzleY = p.y + Math.sin(p.aimAngle) * (p.radius + 9);
    const directWeaponMult =
      (1 + this.perkLevel('uranium_bullets') * 0.45) *
      (1 + this.perkLevel('barrel_greaser') * 0.3) *
      (1 + this.perkLevel('doctor') * 0.2) *
      (1 + p.livingFortressBonus);
    const baseDamage = def.damage * this.getGlobalDamageMult() * directWeaponMult;
    const projSpeedMult =
      this.perkLevel('barrel_greaser') > 0 && def.special !== 'flame' && def.special !== 'storm_orb'
        ? 1.55
        : 1;
    const extraPierce = this.perkLevel('piercing_core');
    const extraBounce = this.perkLevel('ricochet');

    this.emit({
      type: 'fire',
      x: muzzleX,
      y: muzzleY,
      angle: p.aimAngle,
      weaponId: def.id,
      damageType: effectiveType,
    });

    const burning = p.fireBulletsTimer > 0;
    const threeWay = p.threeWayTimer > 0;

    if (def.special === 'chain_lightning') {
      const color = burning ? FIRE_BULLETS_COLOR : DAMAGE_TYPE_DEFS.lightning.color;
      const jumps = 4 + this.perkLevel('high_voltage');
      const struck = new Set<number>();
      this.fireChainLightning(muzzleX, muzzleY, p.aimAngle, baseDamage, jumps, effectiveType, color, struck);
      if (threeWay) {
        const sideDamage = baseDamage * THREE_WAY.damageMult;
        const sideColor = burning ? FIRE_BULLETS_COLOR : THREE_WAY.color;
        for (const side of [-THREE_WAY.angle, THREE_WAY.angle]) {
          this.fireChainLightning(muzzleX, muzzleY, p.aimAngle + side, sideDamage, jumps, effectiveType, sideColor, struck);
        }
      }
    } else if (def.special === 'rail_beam') {
      const color = burning ? FIRE_BULLETS_COLOR : def.color;
      this.fireRailBeam(muzzleX, muzzleY, p.aimAngle, baseDamage, effectiveType, color, def.knockback);
      if (threeWay) {
        const sideDamage = baseDamage * THREE_WAY.damageMult;
        const sideColor = burning ? FIRE_BULLETS_COLOR : THREE_WAY.color;
        const sideKnockback = def.knockback * THREE_WAY.knockbackMult;
        for (const side of [-THREE_WAY.angle, THREE_WAY.angle]) {
          this.fireRailBeam(muzzleX, muzzleY, p.aimAngle + side, sideDamage, effectiveType, sideColor, sideKnockback);
        }
      }
    } else if (def.special === 'multi_plasma') {
      // Fixed 5-bolt fan: 3 heavy plasma bolts (0, ±0.28 rad) + 2 fast outer bolts (±0.50 rad)
      const fan = threeWay ? MULTI_PLASMA_THREE_WAY_FAN : MULTI_PLASMA_FAN;
      for (let i = 0; i < fan.length; i++) {
        const bolt = fan[i]!;
        const angle = p.aimAngle + bolt.off;
        const speed = bolt.spd * projSpeedMult;
        this.spawnProjectile({
          owner: 'player',
          weaponId: def.id,
          damageType: effectiveType,
          x: muzzleX,
          y: muzzleY,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          radius: bolt.size,
          damage: baseDamage * bolt.dmgMult,
          life: def.projectileLife,
          maxLife: def.projectileLife,
          pierce: def.pierce + extraPierce,
          bounces: extraBounce,
          knockback: def.knockback,
          hitIds: [],
          color: burning ? FIRE_BULLETS_COLOR : (bolt.color ?? def.color),
          size: bolt.size,
          fromMuzzle: true,
        });
      }
    } else {
      const hasSharp = this.perkLevel('sharpshooter') > 0;
      const baseSpread = hasSharp ? def.spread * 0.5 : def.spread;
      const effectiveSpread = def.special === 'flame' ? baseSpread : baseSpread + (hasSharp ? 0 : p.spreadBloom);

      for (let i = 0; i < def.pellets; i++) {
        const angle = p.aimAngle + this.rng.range(-effectiveSpread, effectiveSpread);
        const isMortar = def.special === 'mortar' || def.special === 'cluster_mortar';
        const isGrenade = def.special === 'grenade';
        const isConcuss = def.special === 'concussion';
        let speed = def.projectileSpeed * projSpeedMult * this.rng.range(0.94, 1.06);
        let life = def.projectileLife;
        if (isMortar) {
          let targetDist: number;
          if (aimWorldDist !== undefined) {
            targetDist = clamp(aimWorldDist, 120, 440);
          } else {
            // Aim-cone auto-ranging for Gamepad, Touch & BalanceBot
            let bestDist = Infinity;
            for (let k = 0; k < this.enemies.length; k++) {
              const e = this.enemies[k]!;
              if (e.hp <= 0 || e.type === 'electrode') continue;
              const dx = e.x - p.x;
              const dy = e.y - p.y;
              const d = Math.hypot(dx, dy);
              if (d < 110 || d > 440) continue;
              let diff = Math.atan2(dy, dx) - p.aimAngle;
              while (diff > Math.PI) diff -= Math.PI * 2;
              while (diff < -Math.PI) diff += Math.PI * 2;
              if (Math.abs(diff) <= 0.38 && d < bestDist) {
                bestDist = d;
              }
            }
            targetDist = Number.isFinite(bestDist)
              ? clamp(bestDist, 120, 440)
              : def.projectileSpeed * def.projectileLife;
          }
          life = clamp(targetDist / (def.projectileSpeed * projSpeedMult), 0.42, 1.2);
          speed = targetDist / life;
        }
        const isChronoBubbleShot = def.special === 'chrono_bubble' && slot.shotCounter % 4 === 0 && i === 0;
        const projBounces = isGrenade
          ? (def.id === 'grenade_launcher' ? 1 : 2) + extraBounce
          : extraBounce;
        const projDrag = isGrenade ? (def.id === 'grenade_launcher' ? 0.9 : 1.6) : undefined;
        const projExplode =
          def.special === 'napalm'
            ? 88 + this.perkLevel('pyromaniac') * 18
            : def.special === 'rocket'
              ? def.id === 'rocket_launcher'
                ? 96
                : 46
              : def.special === 'seeker'
                ? 52
                : def.special === 'emp_orb'
                  ? 96 * (1 + this.perkLevel('emp_overcharge') * 0.3)
                  : def.special === 'mortar'
                    ? 132
                    : def.special === 'cluster_mortar'
                      ? 112
                      : isGrenade
                        ? def.id === 'frag_grenade'
                          ? 92
                          : def.id === 'grenade_launcher'
                            ? 104
                            : def.id === 'incendiary_grenade'
                              ? 96 + this.perkLevel('pyromaniac') * 16
                              : def.id === 'acid_grenade'
                                ? 98
                                : 118 * (1 + this.perkLevel('emp_overcharge') * 0.3)
                        : isConcuss
                          ? 138
                          : undefined;
        const projHazard: HazardZone['kind'] | undefined =
          def.special === 'acid_puddle' || def.id === 'acid_grenade'
            ? 'acid'
            : def.special === 'napalm' || def.id === 'incendiary_grenade'
              ? 'fire'
              : isChronoBubbleShot
                ? 'timeslow'
                : undefined;
        const projEmpPulse = def.special === 'emp_orb' || def.id === 'emp_grenade';

        this.spawnProjectile({
          owner: 'player',
          weaponId: def.id,
          damageType: effectiveType,
          x: muzzleX,
          y: muzzleY,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          radius: def.size,
          damage: baseDamage,
          life,
          maxLife: life,
          pierce: def.pierce + (def.damageType === 'bullet' || def.damageType === 'laser' ? extraPierce : 0),
          bounces: projBounces,
          knockback: def.knockback,
          hitIds: [],
          color: burning ? FIRE_BULLETS_COLOR : def.color,
          size: def.size,
          explodeRadius: projExplode,
          leaveHazard: projHazard,
          empPulse: projEmpPulse,
          isStormOrb: def.special === 'storm_orb',
          stormZapTimer: def.special === 'storm_orb' ? 0.14 : undefined,
          isShrink: def.special === 'shrink',
          homing: def.special === 'seeker',
          splitGen: def.special === 'splitter' ? 0 : undefined,
          accel: def.special === 'rocket' ? 520 : undefined,
          ionBlastRadius:
            def.special === 'ion_blast'
              ? (def.id === 'ion_cannon' ? 135 : def.id === 'ion_rifle' ? 78 : 52) *
                (1 + this.perkLevel('emp_overcharge') * 0.3)
              : undefined,
          isBlade: def.special === 'blade',
          isPlasmaCannon: def.special === 'plasma_cannon',
          isLobbed: isMortar || undefined,
          drag: projDrag,
          clusterCount: def.special === 'cluster_mortar' ? 5 : undefined,
          isConcussion: isConcuss || undefined,
          fromMuzzle: true,
        });

        // Llamatron Three-Way temporary powerup overlay (adds 2 flanking bolts per shot)
        if (threeWay && i === 0) {
          for (let side = -1; side <= 1; side += 2) {
            const sideA = p.aimAngle + side * THREE_WAY.angle;
            const sideSpd = isMortar ? speed : def.projectileSpeed * projSpeedMult;
            this.spawnProjectile({
              owner: 'player',
              weaponId: def.id,
              damageType: effectiveType,
              x: muzzleX,
              y: muzzleY,
              vx: Math.cos(sideA) * sideSpd,
              vy: Math.sin(sideA) * sideSpd,
              radius: def.size,
              damage: baseDamage * THREE_WAY.damageMult,
              life,
              maxLife: life,
              pierce: def.pierce + (def.damageType === 'bullet' || def.damageType === 'laser' ? extraPierce : 0),
              bounces: projBounces,
              knockback: def.knockback * THREE_WAY.knockbackMult,
              hitIds: [],
              color: burning ? FIRE_BULLETS_COLOR : THREE_WAY.color,
              size: Math.max(3, def.size * 0.92),
              explodeRadius:
                def.special === 'napalm'
                  ? 72 + this.perkLevel('pyromaniac') * 14
                  : def.special === 'rocket'
                    ? 46
                    : def.special === 'seeker'
                      ? 48
                      : projExplode
                        ? Math.round(projExplode * 0.82)
                        : undefined,
              isShrink: def.special === 'shrink',
              homing: def.special === 'seeker',
              accel: def.special === 'rocket' ? 520 : undefined,
              ionBlastRadius:
                def.special === 'ion_blast'
                  ? 52 * (1 + this.perkLevel('emp_overcharge') * 0.3)
                  : undefined,
              isBlade: def.special === 'blade',
              leaveHazard: projHazard === 'timeslow' ? undefined : projHazard,
              empPulse: projEmpPulse,
              isLobbed: isMortar || undefined,
              drag: projDrag,
              isConcussion: isConcuss || undefined,
              fromMuzzle: true,
            });
          }
        }
      }
    }

    if (!skipAmmo && slot.clip <= 0) {
      this.startReload(slot);
    }

    // Track A: add sustained-fire accuracy bloom (flamers ignore bloom; Sharpshooter locks it)
    if (def.special !== 'flame' && this.perkLevel('sharpshooter') === 0) {
      p.spreadBloom = Math.min(0.34, p.spreadBloom + Math.min(0.11, def.spread * 0.65 + 0.015));
    }
  }

  private fireRailBeam(
    mx: number,
    my: number,
    angle: number,
    damage: number,
    damageType: DamageType,
    color: string,
    knockback: number
  ): void {
    const length = 1100;
    const ex = mx + Math.cos(angle) * length;
    const ey = my + Math.sin(angle) * length;

    this.beams.push({
      id: this.nextId++,
      x1: mx,
      y1: my,
      x2: ex,
      y2: ey,
      color,
      width: 8,
      life: 0.22,
      maxLife: 0.22,
    });
    this.emit({ type: 'beam', x1: mx, y1: my, x2: ex, y2: ey, color, width: 8 });

    // Track C: Snowballing piercing pool (Crimsonland Gauss style) — sort nearest to farthest;
    // every kill feeds +25% of base damage into the remaining beam pool (capped at 2.4x).
    const hitList = [...this.enemies]
      .filter((e) => {
        if (e.hp <= 0) return false;
        const d2 = pointToSegDistSq(e.x, e.y, mx, my, ex, ey);
        const hitR = e.radius + 14;
        return d2 <= hitR * hitR;
      })
      .sort((a, b) => distSq(mx, my, a.x, a.y) - distSq(mx, my, b.x, b.y));

    let poolDamage = damage;
    const capDamage = damage * 2.4;
    for (const e of hitList) {
      if (e.hp <= 0) continue;
      this.damageEnemy(e, poolDamage, damageType, Math.cos(angle) * knockback, Math.sin(angle) * knockback);
      if (e.hp <= 0) {
        poolDamage = Math.min(capDamage, poolDamage + damage * 0.25);
      }
    }
  }

  /** `struck` is shared by all chains of one shot, so side chains spread to enemies not hit yet. */
  private fireChainLightning(
    mx: number,
    my: number,
    angle: number,
    damage: number,
    maxJumps: number,
    damageType: DamageType,
    color: string,
    struck: Set<number>
  ): void {
    const range = 340;
    const jumpRange = 200;
    const hit = new Set<number>();

    // Find best initial target roughly toward aim cone, fallback nearest in range
    let currentTarget: EnemyState | null = null;
    let bestScore = Infinity;
    const ax = Math.cos(angle);
    const ay = Math.sin(angle);
    for (const e of this.enemies) {
      if (e.hp <= 0) continue;
      const dx = e.x - mx;
      const dy = e.y - my;
      const d = Math.hypot(dx, dy);
      if (d > range) continue;
      const dot = (dx * ax + dy * ay) / Math.max(1, d);
      const penalty = dot > 0.3 ? 1 - dot * 0.55 : 2.2;
      const score = d * penalty + (struck.has(e.id) ? range : 0);
      if (score < bestScore) {
        bestScore = score;
        currentTarget = e;
      }
    }

    if (!currentTarget) {
      // Visual fizzle arc
      const ex = mx + ax * 150;
      const ey = my + ay * 150;
      const pts = this.buildArcPoints(mx, my, ex, ey, 5);
      this.lightningArcs.push({ id: this.nextId++, points: pts, color, life: 0.14, maxLife: 0.14 });
      this.emit({ type: 'lightning', points: pts, color });
      return;
    }

    const bonusMult = 1 + this.perkLevel('high_voltage') * 0.2;
    let cx = mx;
    let cy = my;
    let dmg = damage * bonusMult;
    let jumpsRemaining = maxJumps;

    while (currentTarget && jumpsRemaining > 0) {
      hit.add(currentTarget.id);
      struck.add(currentTarget.id);
      const pts = this.buildArcPoints(cx, cy, currentTarget.x, currentTarget.y, 5);
      this.lightningArcs.push({ id: this.nextId++, points: pts, color, life: 0.18, maxLife: 0.18 });
      this.emit({ type: 'lightning', points: pts, color });

      // Acid conducts: +1 extra jump!
      const hadAcid = currentTarget.acidTimer > 0;
      if (hadAcid) jumpsRemaining++;

      const nextCx = currentTarget.x;
      const nextCy = currentTarget.y;
      this.damageEnemy(currentTarget, dmg, damageType, 0, 0);

      cx = nextCx;
      cy = nextCy;
      dmg *= 0.88;
      jumpsRemaining--;

      let nextTarget: EnemyState | null = null;
      let nextBest = Infinity;
      for (const e of this.enemies) {
        if (hit.has(e.id) || e.hp <= 0) continue;
        const d2 = distSq(cx, cy, e.x, e.y);
        if (d2 >= jumpRange * jumpRange) continue;
        const score = d2 + (struck.has(e.id) ? jumpRange * jumpRange : 0);
        if (score < nextBest) {
          nextBest = score;
          nextTarget = e;
        }
      }
      currentTarget = nextTarget;
    }
  }

  private buildArcPoints(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    segments: number
  ): Array<{ x: number; y: number }> {
    const pts: Array<{ x: number; y: number }> = [{ x: x1, y: y1 }];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    for (let i = 1; i < segments; i++) {
      const t = i / segments;
      const jitter = this.rng.range(-16, 16);
      pts.push({ x: x1 + dx * t + nx * jitter, y: y1 + dy * t + ny * jitter });
    }
    pts.push({ x: x2, y: y2 });
    return pts;
  }

  private snapshotPrevPositions(): void {
    const p = this.player;
    p.prevX = p.x;
    p.prevY = p.y;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i]!;
      e.prevX = e.x;
      e.prevY = e.y;
    }
    for (let i = 0; i < this.projectiles.length; i++) {
      const pr = this.projectiles[i]!;
      pr.prevX = pr.x;
      pr.prevY = pr.y;
    }
    for (let i = 0; i < this.survivors.length; i++) {
      const s = this.survivors[i]!;
      s.prevX = s.x;
      s.prevY = s.y;
    }
  }

  private rebuildEnemyGrid(): void {
    const grid = this.enemyGrid;
    const dirty = this.dirtyGridCells;
    for (let i = 0; i < dirty.length; i++) {
      grid[dirty[i]!]!.length = 0;
    }
    dirty.length = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i]!;
      if (e.hp <= 0) continue;
      const minC = clamp(Math.floor((e.x - e.radius) / GRID_CELL), 0, GRID_COLS - 1);
      const maxC = clamp(Math.floor((e.x + e.radius) / GRID_CELL), 0, GRID_COLS - 1);
      const minR = clamp(Math.floor((e.y - e.radius) / GRID_CELL), 0, GRID_ROWS - 1);
      const maxR = clamp(Math.floor((e.y + e.radius) / GRID_CELL), 0, GRID_ROWS - 1);
      for (let r = minR; r <= maxR; r++) {
        const rowOff = r * GRID_COLS;
        for (let c = minC; c <= maxC; c++) {
          const cellIdx = rowOff + c;
          const cell = grid[cellIdx]!;
          if (cell.length === 0) dirty.push(cellIdx);
          cell.push(e);
        }
      }
    }
  }

  private acquireAoeScratch(): EnemyState[] {
    const idx = this.aoeQueryDepth++;
    let buf = this.aoeQueryStack[idx];
    if (!buf) {
      buf = [];
      this.aoeQueryStack[idx] = buf;
    } else {
      buf.length = 0;
    }
    return buf;
  }

  private releaseAoeScratch(buf: EnemyState[]): void {
    buf.length = 0;
    if (this.aoeQueryDepth > 0) this.aoeQueryDepth--;
  }

  private queryEnemiesInCircle(
    cx: number,
    cy: number,
    radius: number,
    out: EnemyState[]
  ): EnemyState[] {
    const stamp = ++this.queryStampCounter;
    out.length = 0;
    const minC = clamp(Math.floor((cx - radius) / GRID_CELL), 0, GRID_COLS - 1);
    const maxC = clamp(Math.floor((cx + radius) / GRID_CELL), 0, GRID_COLS - 1);
    const minR = clamp(Math.floor((cy - radius) / GRID_CELL), 0, GRID_ROWS - 1);
    const maxR = clamp(Math.floor((cy + radius) / GRID_CELL), 0, GRID_ROWS - 1);
    const grid = this.enemyGrid;
    for (let r = minR; r <= maxR; r++) {
      const rowOff = r * GRID_COLS;
      for (let c = minC; c <= maxC; c++) {
        const cell = grid[rowOff + c]!;
        for (let k = 0; k < cell.length; k++) {
          const e = cell[k]!;
          if (e.hp <= 0 || e.queryStamp === stamp) continue;
          e.queryStamp = stamp;
          out.push(e);
        }
      }
    }
    return out;
  }

  private compactProjectiles(): void {
    const list = this.projectiles;
    let write = 0;
    for (let read = 0; read < list.length; read++) {
      const pr = list[read]!;
      if (pr.dead) {
        if (this.projectilePool.length < MAX_PROJECTILE_POOL) {
          pr.hitIds.length = 0;
          this.projectilePool.push(pr);
        }
      } else {
        if (write !== read) list[write] = pr;
        write++;
      }
    }
    list.length = write;
  }

  private spawnProjectile(
    spec: Omit<ProjectileState, 'id' | 'prevX' | 'prevY' | 'dead'>
  ): ProjectileState | null {
    if (this.projectiles.length >= MAX_PROJECTILES) {
      // Mark oldest live enemy bullet dead instead of splicing mid-iteration
      let evicted = false;
      for (let i = 0; i < this.projectiles.length; i++) {
        const cand = this.projectiles[i]!;
        if (!cand.dead && cand.owner === 'enemy') {
          cand.dead = true;
          evicted = true;
          break;
        }
      }
      if (!evicted) return null;
    }

    let pr: ProjectileState;
    const pooled = this.projectilePool.pop();
    if (pooled) {
      pr = pooled;
      pr.id = this.nextId++;
      pr.owner = spec.owner;
      pr.weaponId = spec.weaponId;
      pr.damageType = spec.damageType;
      pr.x = spec.x;
      pr.y = spec.y;
      pr.prevX = spec.x;
      pr.prevY = spec.y;
      pr.vx = spec.vx;
      pr.vy = spec.vy;
      pr.radius = spec.radius;
      pr.damage = spec.damage;
      pr.life = spec.life;
      pr.maxLife = spec.maxLife;
      pr.pierce = spec.pierce;
      pr.bounces = spec.bounces;
      pr.knockback = spec.knockback;
      pr.hitIds.length = 0;
      for (let i = 0; i < spec.hitIds.length; i++) pr.hitIds.push(spec.hitIds[i]!);
      pr.color = spec.color;
      pr.size = spec.size;
      pr.explodeRadius = spec.explodeRadius;
      pr.leaveHazard = spec.leaveHazard;
      pr.empPulse = spec.empPulse;
      pr.isStormOrb = spec.isStormOrb;
      pr.stormZapTimer = spec.stormZapTimer;
      pr.isCrit = spec.isCrit;
      pr.enemySource = spec.enemySource;
      pr.splitGen = spec.splitGen;
      pr.homing = spec.homing;
      pr.isShrink = spec.isShrink;
      pr.accel = spec.accel;
      pr.ionBlastRadius = spec.ionBlastRadius;
      pr.isBlade = spec.isBlade;
      pr.isPlasmaCannon = spec.isPlasmaCannon;
      pr.isCruiseMissile = spec.isCruiseMissile;
      pr.isLobbed = spec.isLobbed;
      pr.drag = spec.drag;
      pr.clusterCount = spec.clusterCount;
      pr.isConcussion = spec.isConcussion;
      pr.fromMuzzle = spec.fromMuzzle;
      pr.dead = false;
    } else {
      const hitIdsCopy: number[] = [];
      for (let i = 0; i < spec.hitIds.length; i++) hitIdsCopy.push(spec.hitIds[i]!);
      // Fixed property insertion order for a single monomorphic hidden class
      pr = {
        id: this.nextId++,
        owner: spec.owner,
        weaponId: spec.weaponId,
        damageType: spec.damageType,
        x: spec.x,
        y: spec.y,
        prevX: spec.x,
        prevY: spec.y,
        vx: spec.vx,
        vy: spec.vy,
        radius: spec.radius,
        damage: spec.damage,
        life: spec.life,
        maxLife: spec.maxLife,
        pierce: spec.pierce,
        bounces: spec.bounces,
        knockback: spec.knockback,
        hitIds: hitIdsCopy,
        color: spec.color,
        size: spec.size,
        explodeRadius: spec.explodeRadius,
        leaveHazard: spec.leaveHazard,
        empPulse: spec.empPulse,
        isStormOrb: spec.isStormOrb,
        stormZapTimer: spec.stormZapTimer,
        isCrit: spec.isCrit,
        enemySource: spec.enemySource,
        splitGen: spec.splitGen,
        homing: spec.homing,
        isShrink: spec.isShrink,
        accel: spec.accel,
        ionBlastRadius: spec.ionBlastRadius,
        isBlade: spec.isBlade,
        isPlasmaCannon: spec.isPlasmaCannon,
        isCruiseMissile: spec.isCruiseMissile,
        isLobbed: spec.isLobbed,
        drag: spec.drag,
        clusterCount: spec.clusterCount,
        isConcussion: spec.isConcussion,
        fromMuzzle: spec.fromMuzzle,
        dead: false,
      };
    }

    this.projectiles.push(pr);
    return pr;
  }

  private spawnHazard(
    kind: HazardZone['kind'],
    x: number,
    y: number,
    radius: number,
    life: number,
    dps: number,
    owner: 'player' | 'enemy'
  ): void {
    if (this.hazards.length >= MAX_HAZARDS) {
      this.hazards.shift();
    }
    this.hazards.push({
      id: this.nextId++,
      kind,
      x: clamp(x, 20, WORLD_W - 20),
      y: clamp(y, 20, WORLD_H - 20),
      radius,
      life,
      maxLife: life,
      tickTimer: 0.1,
      dps,
      owner,
    });
  }

  private spawnShockwave(
    x: number,
    y: number,
    maxRadius: number,
    strength: number,
    color: string,
    emp = false
  ): void {
    const maxLife = emp ? 0.45 : 0.34;
    const pooled = this.shockwavePool.pop();
    if (pooled) {
      pooled.x = x;
      pooled.y = y;
      pooled.radius = 4;
      pooled.maxRadius = maxRadius;
      pooled.strength = strength;
      pooled.color = color;
      pooled.life = maxLife;
      pooled.maxLife = maxLife;
      this.shockwaves.push(pooled);
    } else {
      this.shockwaves.push({
        x,
        y,
        radius: 4,
        maxRadius,
        strength,
        color,
        life: maxLife,
        maxLife,
      });
    }
    this.emit({ type: 'shockwave', x, y, maxRadius, strength, color, emp });

    if (emp) {
      const clearR = maxRadius * this.enemyBulletEraseRadiusScale;
      const clearR2 = clearR * clearR;
      // Mark dead instead of replacing array mid-updateProjectiles!
      for (let i = 0; i < this.projectiles.length; i++) {
        const pr = this.projectiles[i]!;
        if (pr.dead || pr.owner !== 'enemy') continue;
        if (distSq(x, y, pr.x, pr.y) <= clearR2) {
          pr.dead = true;
        }
      }
    }
  }

  private updateSpawners(dt: number): void {
    if (this.mode === 'survival') {
      // Escalating continuous survival spawn rate (deliberate start, ramping into chaos)
      this.endlessSpawnTimer -= dt;
      const gap = Math.max(0.14, 0.78 - this.time * 0.0025);
      if (this.endlessSpawnTimer <= 0 && this.enemies.length < MAX_ENEMIES) {
        this.endlessSpawnTimer = gap;
        const pLvl = this.player.xpLevel;
        this.levelNumber = Math.max(this.levelNumber, pLvl);
        this.telemetry.maxLevel = Math.max(this.telemetry.maxLevel, this.levelNumber);
        const r = this.rng.next();
        let enemyType: EnemyId = 'grunt';
        if (pLvl <= 2) {
          enemyType = r < 0.72 ? 'grunt' : 'swarmer';
        } else if (pLvl <= 5) {
          enemyType =
            r < 0.36
              ? 'grunt'
              : r < 0.59
                ? 'swarmer'
                : r < 0.73
                  ? 'hulk'
                  : r < 0.84
                    ? 'spitter'
                    : r < 0.93 && pLvl >= 4
                      ? 'spiker'
                      : 'brain';
        } else {
          enemyType =
            r < 0.19
              ? 'grunt'
              : r < 0.33
                ? 'swarmer'
                : r < 0.45
                  ? 'hulk'
                  : r < 0.55
                    ? 'enforcer'
                    : r < 0.65
                      ? 'stalker'
                      : r < 0.73
                        ? 'splitter'
                        : r < 0.8
                          ? 'spiker'
                          : r < 0.86
                            ? 'mandelbrot'
                            : r < 0.9
                              ? 'spheroid'
                              : r < 0.94
                                ? 'tank'
                                : r < 0.97 && pLvl >= 8
                                  ? 'quark'
                                  : pLvl >= 9 && r >= 0.97
                                    ? 'baiter'
                                    : 'brain';
        }
        const spawned = this.spawnEnemy(enemyType, 'any');
        spawned.speed = ENEMY_DEFS[enemyType].speed * (0.85 + Math.min(0.45, this.time * 0.0025));
        this.lastProgressTime = this.levelTime;
      }

      // Periodic survivor / Beastie drops in Survival
      this.endlessSurvivorTimer -= dt;
      if (this.endlessSurvivorTimer <= 0 && this.survivors.length < 4) {
        this.endlessSurvivorTimer = 15;
        this.spawnSurvivor(this.rng.chance(0.55) ? this.randomBeastieKind() : 'human');
      }

      // Scripted milestone waves (Crimsonland style!)
      if (!this.milestoneL5Spawned && this.player.xpLevel >= 5) {
        this.milestoneL5Spawned = true;
        for (let k = 0; k < 6; k++) {
          this.spawnEnemy('grunt', 'sides');
        }
        this.spawnEnemy('brain', 'corners');
      }
      if (!this.milestoneL9Spawned && this.player.xpLevel >= 9) {
        this.milestoneL9Spawned = true;
        this.spawnEnemy('boss_overseer', 'top');
      }
      return;
    }

    for (const s of this.spawns) {
      if (s.spawned >= s.count) continue;
      s.timer -= dt;
      if (s.timer <= 0) {
        if (this.enemies.length < MAX_ENEMIES) {
          this.spawnEnemy(s.enemy, s.edge ?? 'any');
          s.spawned++;
          s.timer = s.interval;
          this.lastProgressTime = this.levelTime;
        } else {
          s.timer = 0.25;
        }
      }
    }

    // Track I: anti-stall Neon Baiter warp-in (Campaign: past 50s; Quest: only after all spawns finish)
    if (
      !this.levelDef.isBoss &&
      (this.mode === 'campaign' || (this.mode === 'quest' && this.allSpawnsDone()))
    ) {
      this.baiterTimer -= dt;
      if (this.baiterTimer <= 0) {
        this.baiterTimer = 22;
        let baiterCount = 0;
        for (let i = 0; i < this.enemies.length; i++) {
          if (this.enemies[i]!.type === 'baiter') baiterCount++;
        }
        if (baiterCount < 2 && this.enemies.length < MAX_ENEMIES) {
          const b = this.spawnEnemy('baiter', 'corners');
          this.spawnShockwave(b.x, b.y, 90, 0.032, '#22f3ff', false);
          this.emit({ type: 'baiter_warp', x: b.x, y: b.y });
          this.lastProgressTime = this.levelTime;
        }
      }
    }

    // Crimsonland-style Quest early wave acceleration when arena is cleared
    if (this.mode === 'quest' && this.onlyMinesLeft() && this.levelTime >= 1.5 && !this.allSpawnsDone()) {
      this.questIdleClearTimer += dt;
      if (this.questIdleClearTimer >= 2.0) {
        let minDelay = Infinity;
        for (const s of this.spawns) {
          if (s.spawned < s.count && s.timer > 0 && s.timer < minDelay) {
            minDelay = s.timer;
          }
        }
        if (Number.isFinite(minDelay) && minDelay > 0) {
          for (const s of this.spawns) {
            if (s.spawned < s.count) s.timer = Math.max(0, s.timer - minDelay);
          }
        }
        this.questIdleClearTimer = 0;
      }
    } else {
      this.questIdleClearTimer = 0;
    }
  }

  private pickSpawnPosition(edge: 'any' | 'sides' | 'top' | 'corners', minPlayerDist = 220): { x: number; y: number } {
    const pad = 42;
    for (let attempt = 0; attempt < 12; attempt++) {
      let x = pad;
      let y = pad;
      if (edge === 'top') {
        x = this.rng.range(pad + 40, WORLD_W - pad - 40);
        y = pad;
      } else if (edge === 'sides') {
        x = this.rng.chance(0.5) ? pad : WORLD_W - pad;
        y = this.rng.range(pad + 40, WORLD_H - pad - 40);
      } else if (edge === 'corners') {
        x = this.rng.chance(0.5) ? pad + 20 : WORLD_W - pad - 20;
        y = this.rng.chance(0.5) ? pad + 20 : WORLD_H - pad - 20;
      } else {
        const side = this.rng.int(0, 3);
        if (side === 0) {
          x = this.rng.range(pad, WORLD_W - pad);
          y = pad;
        } else if (side === 1) {
          x = this.rng.range(pad, WORLD_W - pad);
          y = WORLD_H - pad;
        } else if (side === 2) {
          x = pad;
          y = this.rng.range(pad, WORLD_H - pad);
        } else {
          x = WORLD_W - pad;
          y = this.rng.range(pad, WORLD_H - pad);
        }
      }
      if (distSq(x, y, this.player.x, this.player.y) >= minPlayerDist * minPlayerDist) {
        return { x, y };
      }
    }
    return { x: WORLD_W - pad, y: pad };
  }

  public spawnEnemy(type: EnemyId, edge: 'any' | 'sides' | 'top' | 'corners' = 'any', customX?: number, customY?: number): EnemyState {
    const def = ENEMY_DEFS[type];
    let x = customX;
    let y = customY;
    if (x === undefined || y === undefined) {
      if (type === 'electrode' || type === 'nest') {
        // Place safely inside arena away from player
        for (let i = 0; i < 12; i++) {
          x = this.rng.range(100, WORLD_W - 100);
          y = this.rng.range(100, WORLD_H - 100);
          if (distSq(x, y, this.player.x, this.player.y) > 190 * 190) break;
        }
        x = x ?? WORLD_W * 0.25;
        y = y ?? WORLD_H * 0.25;
      } else {
        const pos = this.pickSpawnPosition(edge);
        x = pos.x;
        y = pos.y;
      }
    }

    let hp = Math.round(def.hp * this.levelDef.hpScale);
    const speed = def.speed * this.levelDef.speedScale;
    let xp = def.xp;
    let score = def.score;
    let radius = def.radius;
    let scale = 1;
    let variant: EnemyState['variant'] = undefined;

    // Track A: rare glowing elite / giant variants on Sector 2+
    if (
      this.levelNumber >= 2 &&
      !def.tags.includes('boss') &&
      type !== 'electrode' &&
      type !== 'nest'
    ) {
      const r = this.rng.next();
      if (r < 0.012) {
        variant = 'gold';
        hp = Math.round(hp * 2.5);
        xp = Math.round(xp * 4.0);
        score = Math.round(score * 3.5);
        scale = 1.38;
        radius = Math.round(radius * 1.24);
      } else if (r < 0.037) {
        variant = 'cobalt';
        hp = Math.round(hp * 1.8);
        xp = Math.round(xp * 2.8);
        score = Math.round(score * 2.4);
        scale = 1.24;
        radius = Math.round(radius * 1.15);
      } else if (r < 0.077) {
        variant = 'crimson';
        hp = Math.round(hp * 1.5);
        xp = Math.round(xp * 2.0);
        score = Math.round(score * 1.8);
        scale = 1.18;
        radius = Math.round(radius * 1.1);
      }
    }

    const ex = clamp(x, 30, WORLD_W - 30);
    const ey = clamp(y, 30, WORLD_H - 30);
    const e: EnemyState = {
      id: this.nextId++,
      type,
      x: ex,
      y: ey,
      prevX: ex,
      prevY: ey,
      vx: 0,
      vy: 0,
      radius,
      hp,
      maxHp: hp,
      speed,
      damage: def.damage,
      xp,
      score,
      tags: def.tags,
      age: 0,
      animPhase: this.rng.range(0, Math.PI * 2),
      hitFlash: 0,
      fireTimer: type === 'brain' ? 2.0 : type === 'mandelbrot' ? 0 : this.rng.range(1.1, 2.2),
      specialTimer: type === 'nest' ? 4.2 : type === 'spheroid' || type === 'quark' ? 2.4 : 3.2,
      bossPhase: type === 'spheroid' || type === 'quark' ? 0 : 1,
      telegraphTimer: 0,
      telegraphAngle: 0,
      dashVx: 0,
      dashVy: 0,
      dashTimer: 0,
      burnTimer: 0,
      burnDps: 0,
      acidTimer: 0,
      poisonTimer: 0,
      poisonStacks: 0,
      empStunTimer: 0,
      slowTimer: 0,
      lastDamageType: 'bullet',
      noSplit: false,
      carryingSurvivorId: null,
      variant,
      scale,
      flankBearing: this.rng.range(0, Math.PI * 2),
      plagueTimer: 0,
      evilEyeFrozen: false,
      dotEmitTimer: 0,
      dotAccumDmg: 0,
      synergyCooldown: 0,
      queryStamp: 0,
    };
    this.enemies.push(e);

    if (def.tags.includes('boss')) {
      this.emit({ type: 'boss_spawn', enemyType: type, name: def.name });
    }
    return e;
  }

  private randomBeastieKind(index?: number): SurvivorKind {
    if (index === 0) return 'llama';
    const kinds: readonly SurvivorKind[] = ['llama', 'sheep', 'goat', 'camel'];
    return kinds[this.rng.int(0, kinds.length - 1)]!;
  }

  private spawnSurvivor(kind: SurvivorKind): void {
    let x = WORLD_W * 0.5;
    let y = WORLD_H * 0.5;
    for (let i = 0; i < 12; i++) {
      x = this.rng.range(120, WORLD_W - 120);
      y = this.rng.range(120, WORLD_H - 120);
      if (distSq(x, y, this.player.x, this.player.y) > 150 * 150) break;
    }
    this.survivors.push({
      id: this.nextId++,
      kind,
      x,
      y,
      prevX: x,
      prevY: y,
      vx: 0,
      vy: 0,
      radius: kind === 'human' ? 11 : 13,
      animPhase: this.rng.range(0, Math.PI * 2),
      panicTimer: 0,
      capturedByEnemyId: null,
      captureTimer: 0,
      freeGraceTimer: 0,
    });
  }

  private spawnWeaponPickup(weaponId: WeaponId, x: number, y: number, pickupDelay: number): PickupState {
    if (this.pickups.length >= MAX_PICKUPS) {
      const xpIdx = this.pickups.findIndex((pk) => pk.kind === 'xp');
      if (xpIdx >= 0) this.pickups.splice(xpIdx, 1);
    }
    const pk: PickupState = {
      id: this.nextId++,
      kind: 'weapon',
      x: clamp(x, 42, WORLD_W - 42),
      y: clamp(y, 42, WORLD_H - 42),
      vx: 0,
      vy: 0,
      radius: 15,
      life: 28,
      maxLife: 28,
      bobPhase: this.rng.range(0, Math.PI * 2),
      weaponId,
      pickupDelay,
    };
    this.pickups.push(pk);
    return pk;
  }

  private spawnPowerup(powerupId: PowerupId, x: number, y: number): PickupState {
    if (this.pickups.length >= MAX_PICKUPS) {
      const xpIdx = this.pickups.findIndex((pk) => pk.kind === 'xp');
      if (xpIdx >= 0) this.pickups.splice(xpIdx, 1);
    }
    const pk: PickupState = {
      id: this.nextId++,
      kind: 'powerup',
      x: clamp(x, 42, WORLD_W - 42),
      y: clamp(y, 42, WORLD_H - 42),
      vx: 0,
      vy: 0,
      radius: 13,
      life: 22,
      maxLife: 22,
      bobPhase: this.rng.range(0, Math.PI * 2),
      powerupId,
      pickupDelay: 0,
    };
    this.pickups.push(pk);
    return pk;
  }

  private spawnXpGem(x: number, y: number, value: number): void {
    if (this.pickups.length >= MAX_PICKUPS) {
      // Auto-credit XP immediately if gem pool is full
      this.grantXp(value);
      return;
    }
    this.pickups.push({
      id: this.nextId++,
      kind: 'xp',
      x: clamp(x, 28, WORLD_W - 28),
      y: clamp(y, 28, WORLD_H - 28),
      vx: this.rng.range(-40, 40),
      vy: this.rng.range(-40, 40),
      radius: 7,
      life: 16,
      maxLife: 16,
      bobPhase: this.rng.range(0, Math.PI * 2),
      xpValue: value,
      pickupDelay: 0,
    });
  }

  private updateActivePerkAuras(dt: number): void {
    const p = this.player;
    const radLvl = this.perkLevel('radioactive');
    if (radLvl > 0) {
      p.radioactiveTimer -= dt;
      if (p.radioactiveTimer <= 0) {
        p.radioactiveTimer = 0.33;
        const radius = 95;
        const nearby = this.acquireAoeScratch();
        try {
          this.queryEnemiesInCircle(p.x, p.y, radius + 48, nearby);
          for (let i = 0; i < nearby.length; i++) {
            const e = nearby[i]!;
            if (e.hp <= 0) continue;
            const d = Math.hypot(e.x - p.x, e.y - p.y);
            if (d <= radius + e.radius) {
              const dmg = Math.max(3, (radius - d) * 0.18) * radLvl;
              this.damageEnemy(e, dmg, 'poison', 0, 0, true);
            }
          }
        } finally {
          this.releaseAoeScratch(nearby);
        }
      }
    }

    // Find enemy closest to player's aim ray (for Evil Eyes, Pyrokinetic & Doctor)
    const hasEvil = this.perkLevel('evil_eyes') > 0;
    const hasPyro = this.perkLevel('pyrokinetic') > 0;
    const hasDoctor = this.perkLevel('doctor') > 0;
    let aimed: EnemyState | null = null;
    if (hasEvil || hasPyro || hasDoctor) {
      const ax = Math.cos(p.aimAngle);
      const ay = Math.sin(p.aimAngle);
      let bestPerp = Infinity;
      for (const e of this.enemies) {
        if (e.hp <= 0) continue;
        const ex = e.x - p.x;
        const ey = e.y - p.y;
        const proj = ex * ax + ey * ay;
        if (proj < 12 || proj > 650) continue;
        const perp = Math.abs(ex * -ay + ey * ax);
        if (perp <= e.radius + 22 && perp < bestPerp) {
          bestPerp = perp;
          aimed = e;
        }
      }
    }

    p.evilEyeTargetId = hasEvil && aimed ? aimed.id : null;
    p.doctorTargetId = hasDoctor && aimed ? aimed.id : null;
    for (const e of this.enemies) {
      e.evilEyeFrozen = hasEvil && aimed !== null && e.id === aimed.id;
    }

    if (hasPyro && aimed) {
      p.pyrokineticTimer -= dt;
      if (p.pyrokineticTimer <= 0) {
        p.pyrokineticTimer = 0.65;
        const dmg = 26 * this.perkLevel('pyrokinetic') * (1 + this.perkLevel('pyromaniac') * 0.25);
        this.damageEnemy(aimed, dmg, 'fire', 0, 0, false);
        this.spawnHazard('fire', aimed.x, aimed.y, 34, 1.4, 22, 'player');
      }
    }
  }

  private updateSurvivors(dt: number): void {
    const p = this.player;
    for (let i = this.survivors.length - 1; i >= 0; i--) {
      const s = this.survivors[i]!;
      s.animPhase += dt * 7;
      if (s.freeGraceTimer > 0) {
        s.freeGraceTimer = Math.max(0, s.freeGraceTimer - dt);
      }

      // If currently captured by an enemy, track above carrier and advance abduction/mutation timer
      if (s.capturedByEnemyId !== null) {
        const carrier = this.enemies.find((e) => e.id === s.capturedByEnemyId);
        if (!carrier || carrier.carryingSurvivorId !== s.id) {
          // Carrier disappeared — free survivor cleanly
          s.capturedByEnemyId = null;
          s.captureTimer = 0;
          s.freeGraceTimer = 0.8;
          this.emit({ type: 'abduct_freed', x: s.x, y: s.y, kind: s.kind });
        } else {
          s.x = carrier.x;
          s.y = clamp(carrier.y - carrier.radius - 8, 34, WORLD_H - 34);
          s.vx = carrier.vx;
          s.vy = carrier.vy;
          s.panicTimer = 1.0;

          if (carrier.empStunTimer <= 0) {
            s.captureTimer += dt;
          }

          const isBrain = carrier.type === 'brain';
          if (isBrain && s.captureTimer >= 2.8) {
            // Brain mutates the human/llama into a fast mutant Prog!
            const sx = carrier.x;
            const sy = carrier.y;
            carrier.carryingSurvivorId = null;
            this.survivors.splice(i, 1);
            this.spawnEnemy('prog', 'any', sx, sy);
            this.emit({ type: 'convert', x: sx, y: sy });
            continue;
          }

          const nearEdge =
            carrier.x <= ARENA_MARGIN + carrier.radius + 14 ||
            carrier.x >= WORLD_W - ARENA_MARGIN - carrier.radius - 14 ||
            carrier.y <= ARENA_MARGIN + carrier.radius + 14 ||
            carrier.y >= WORLD_H - ARENA_MARGIN - carrier.radius - 14;
          if (!isBrain && (nearEdge || s.captureTimer >= 4.5)) {
            // Grunt abducts the survivor off-grid!
            const sx = s.x;
            const sy = s.y;
            const kind = s.kind;
            carrier.carryingSurvivorId = null;
            this.survivors.splice(i, 1);
            this.emit({ type: 'abduct_lost', x: sx, y: sy, kind });
            continue;
          }

          // Player touching a captured survivor still won't snag them out of thin air unless carrier dies
          // (or shoot the kidnapper to trigger FREED!)
          continue;
        }
      }

      // Love Potion: Beasties & humans eagerly run straight to you!
      if (p.lovePotionTimer > 0) {
        const ldx = p.x - s.x;
        const ldy = p.y - s.y;
        const ld = Math.hypot(ldx, ldy) || 1;
        s.vx = (ldx / ld) * 145;
        s.vy = (ldy / ld) * 145;
        s.panicTimer = 0;
      } else {
        // Flee nearest enemy
        let fx = 0;
        let fy = 0;
        let nearestD2 = 170 * 170;
        for (const e of this.enemies) {
          if (e.type === 'electrode') continue;
          const d2 = distSq(s.x, s.y, e.x, e.y);
          if (d2 < nearestD2) {
            nearestD2 = d2;
            const d = Math.sqrt(d2) || 1;
            fx = (s.x - e.x) / d;
            fy = (s.y - e.y) / d;
          }
        }
        if (fx !== 0 || fy !== 0) {
          s.vx = fx * 54;
          s.vy = fy * 54;
          s.panicTimer = 0.6;
        } else {
          s.panicTimer = Math.max(0, s.panicTimer - dt);
          s.vx *= 0.92;
          s.vy *= 0.92;
        }
      }

      s.x = clamp(s.x + s.vx * dt, 50, WORLD_W - 50);
      s.y = clamp(s.y + s.vy * dt, 50, WORLD_H - 50);

      // Player rescue! (Classic Robotron ladder: 1000 -> 2000 -> 3000 -> 4000 -> 5000)
      const rescueR = p.radius + s.radius + 8;
      if (distSq(p.x, p.y, s.x, s.y) <= rescueR * rescueR) {
        this.rescueSurvivor(i);
      }
    }
  }

  private rescueSurvivor(idx: number): void {
    const s = this.survivors[idx];
    if (!s) return;
    const p = this.player;
    const isBeastie = s.kind !== 'human';
    p.rescueCount++;
    p.rescueCombo = Math.min(6, p.rescueCombo + 1);
    p.rescueComboTimer = 6.5;
    const points = Math.min(5, p.rescueCombo) * 1000 + (isBeastie ? 250 : 0);
    p.score += points;
    this.telemetry.rescues++;
    this.grantXp(isBeastie ? 40 : 28);

    if (this.perkLevel('shepherd') > 0) {
      p.hp = Math.min(p.maxHp, p.hp + 12 * this.perkLevel('shepherd'));
      p.shepherdTimer = 4.0 + this.perkLevel('shepherd') * 1.5;
    }

    this.emit({
      type: 'rescue',
      x: s.x,
      y: s.y,
      kind: s.kind,
      points,
      combo: p.rescueCombo,
    });
    this.survivors.splice(idx, 1);
  }

  private updateBuddyDroid(dt: number): void {
    const p = this.player;
    if (p.buddyDroidTimer <= 0 && this.perkLevel('buddy_droid') <= 0) return;

    // Seek nearby uncaptured Beasties/survivors within 240px of player, else orbit player
    let targetSIdx = -1;
    let bestSD2 = 240 * 240;
    for (let i = 0; i < this.survivors.length; i++) {
      const s = this.survivors[i]!;
      if (s.capturedByEnemyId !== null) continue;
      const d2 = distSq(p.x, p.y, s.x, s.y);
      if (d2 < bestSD2) {
        bestSD2 = d2;
        targetSIdx = i;
      }
    }

    let tx = p.x + Math.cos(this.time * 2.8) * 46;
    let ty = p.y + Math.sin(this.time * 2.8) * 46;
    let moveSpd = 210;
    if (targetSIdx >= 0) {
      const s = this.survivors[targetSIdx]!;
      tx = s.x;
      ty = s.y;
      moveSpd = 270;
    }

    const dx = tx - p.buddyDroidX;
    const dy = ty - p.buddyDroidY;
    const d = Math.hypot(dx, dy);
    if (d > 2) {
      const step = Math.min(d, moveSpd * dt);
      p.buddyDroidX = clamp(p.buddyDroidX + (dx / d) * step, 40, WORLD_W - 40);
      p.buddyDroidY = clamp(p.buddyDroidY + (dy / d) * step, 40, WORLD_H - 40);
    }

    if (targetSIdx >= 0) {
      const s = this.survivors[targetSIdx]!;
      if (distSq(p.buddyDroidX, p.buddyDroidY, s.x, s.y) <= 24 * 24) {
        this.rescueSurvivor(targetSIdx);
      }
    }

    // Auto-fire cyan laser bolts at nearest enemy within 360px
    p.buddyDroidFireTimer -= dt;
    if (p.buddyDroidFireTimer <= 0) {
      let bestE: EnemyState | null = null;
      let bestED2 = 360 * 360;
      for (let i = 0; i < this.enemies.length; i++) {
        const e = this.enemies[i]!;
        if (e.hp <= 0 || e.type === 'electrode') continue;
        const d2 = distSq(p.buddyDroidX, p.buddyDroidY, e.x, e.y);
        if (d2 < bestED2) {
          bestED2 = d2;
          bestE = e;
        }
      }
      if (bestE) {
        p.buddyDroidFireTimer = 0.42;
        const a = Math.atan2(bestE.y - p.buddyDroidY, bestE.x - p.buddyDroidX);
        this.spawnProjectile({
          owner: 'player',
          damageType: 'laser',
          x: p.buddyDroidX,
          y: p.buddyDroidY,
          vx: Math.cos(a) * 780,
          vy: Math.sin(a) * 780,
          radius: 3.5,
          damage: 22 * this.getGlobalDamageMult(),
          life: 0.7,
          maxLife: 0.7,
          pierce: 0,
          bounces: 0,
          knockback: 45,
          hitIds: [],
          color: '#22f3ff',
          size: 3.5,
        });
      }
    }
  }

  public spawnFallingWeight(x?: number, y?: number): FallingWeight {
    let wx = x;
    let wy = y;
    if (wx === undefined || wy === undefined) {
      const a = this.rng.range(0, Math.PI * 2);
      const dist = this.rng.range(50, 130);
      wx = clamp(this.player.x + Math.cos(a) * dist, 100, WORLD_W - 100);
      wy = clamp(this.player.y + Math.sin(a) * dist, 100, WORLD_H - 100);
    } else {
      wx = clamp(wx, 100, WORLD_W - 100);
      wy = clamp(wy, 100, WORLD_H - 100);
    }
    const weight: FallingWeight = {
      id: this.nextId++,
      x: wx,
      y: wy,
      radius: 42,
      timer: 1.45,
      maxTimer: 1.45,
      impactTimer: 0,
    };
    this.fallingWeights.push(weight);
    return weight;
  }

  private updateFallingWeights(dt: number): void {
    if (
      this.phase === 'playing' &&
      ((this.mode === 'campaign' && this.levelNumber >= 4) ||
        (this.mode === 'survival' && this.time >= 45))
    ) {
      this.weightDropTimer -= dt;
      if (this.weightDropTimer <= 0) {
        this.weightDropTimer = this.rng.range(15, 22);
        if (this.fallingWeights.length < 2 && this.enemies.length > 0) {
          this.spawnFallingWeight();
        }
      }
    }

    for (let i = this.fallingWeights.length - 1; i >= 0; i--) {
      const w = this.fallingWeights[i]!;
      if (w.impactTimer > 0) {
        w.impactTimer -= dt;
        if (w.impactTimer <= 0) {
          this.fallingWeights.splice(i, 1);
        }
        continue;
      }

      w.timer -= dt;
      if (w.timer <= 0) {
        w.timer = 0;
        w.impactTimer = 0.65;
        this.spawnShockwave(w.x, w.y, 95, 0.045, '#facc15', false);
        this.emit({ type: 'weight_slam', x: w.x, y: w.y, radius: w.radius });

        // Snapshot nearby enemies with a re-entrant scratch buffer before calling damageEnemy
        const victims = this.acquireAoeScratch();
        try {
          this.queryEnemiesInCircle(w.x, w.y, w.radius + 52, victims);
          for (let v = 0; v < victims.length; v++) {
            const e = victims[v]!;
            if (e.hp > 0 && Math.hypot(e.x - w.x, e.y - w.y) <= w.radius + e.radius) {
              this.damageEnemy(e, 340, 'bullet', 0, 0, false);
            }
          }
        } finally {
          this.releaseAoeScratch(victims);
        }

        if (Math.hypot(this.player.x - w.x, this.player.y - w.y) <= w.radius + this.player.radius) {
          this.hurtPlayer(22, 'weight16', false);
        }
      }
    }
  }

  private updateHazards(dt: number): void {
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const h = this.hazards[i]!;
      h.life -= dt;
      if (h.life <= 0) {
        this.hazards.splice(i, 1);
        continue;
      }

      h.tickTimer -= dt;
      const shouldTick = h.tickTimer <= 0;
      if (shouldTick) h.tickTimer = 0.25;

      const r2 = h.radius * h.radius;
      if (h.kind === 'timeslow') {
        for (const e of this.enemies) {
          if (distSq(h.x, h.y, e.x, e.y) <= r2) {
            e.slowTimer = Math.max(e.slowTimer, 0.55);
          }
        }
        continue;
      }

      if (!shouldTick || h.owner !== 'player') continue;
      for (let j = this.enemies.length - 1; j >= 0; j--) {
        if (j >= this.enemies.length) continue;
        const e = this.enemies[j]!;
        if (distSq(h.x, h.y, e.x, e.y) <= r2 + e.radius * e.radius) {
          const dtype: DamageType = h.kind === 'fire' ? 'fire' : h.kind === 'acid' ? 'acid' : 'poison';
          this.damageEnemy(e, h.dps * 0.25, dtype, 0, 0, true);
        }
      }
    }
  }

  private updateProjectiles(dt: number): void {
    const p = this.player;
    const count = this.projectiles.length;
    // Collect live enemy cruise missiles once per step so player projectiles avoid O(P^2) scans
    this.cruiseMissileScratch.length = 0;
    for (let i = 0; i < count; i++) {
      const pr = this.projectiles[i]!;
      if (!pr.dead && pr.owner === 'enemy' && pr.isCruiseMissile) {
        this.cruiseMissileScratch.push(pr);
      }
    }
    for (let i = 0; i < count; i++) {
      const pr = this.projectiles[i]!;
      if (pr.dead) continue;

      // Enemy projectiles slow down inside time-dilation bubbles, Reflex Boost & Reflex Boosted perk
      let moveScale = 1;
      if (pr.owner === 'enemy') {
        if (this.perkLevel('reflex_boosted') > 0) {
          moveScale *= 0.9;
        }
        if (p.reflexBoostTimer > 0) {
          const ramp = Math.min(1, p.reflexBoostTimer / 1.0);
          moveScale = Math.min(moveScale, 1 - 0.65 * ramp);
        }
        for (const h of this.hazards) {
          if (h.kind === 'timeslow' && distSq(pr.x, pr.y, h.x, h.y) <= h.radius * h.radius) {
            moveScale = Math.min(moveScale, 0.35);
            break;
          }
        }
      }

      // Brain Cruise Missiles zigzag gently toward player
      if (pr.owner === 'enemy' && pr.isCruiseMissile) {
        const spd = Math.hypot(pr.vx, pr.vy) || 175;
        const curA = Math.atan2(pr.vy, pr.vx);
        const wantA = Math.atan2(p.y - pr.y, p.x - pr.x);
        let diff = wantA - curA;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const turn = clamp(diff, -2.6 * dt, 2.6 * dt) + Math.sin(this.time * 14 + pr.id) * 1.4 * dt;
        const nextA = curA + turn;
        pr.vx = Math.cos(nextA) * spd;
        pr.vy = Math.sin(nextA) * spd;
      }

      // Seeker Swarm micro-rockets smoothly home toward nearest living enemy
      if (pr.homing && pr.owner === 'player' && this.enemies.length > 0) {
        let bestE: EnemyState | null = null;
        let bestD2 = 460 * 460;
        for (const e of this.enemies) {
          if (e.hp <= 0) continue;
          const d2 = distSq(pr.x, pr.y, e.x, e.y);
          if (d2 < bestD2) {
            bestD2 = d2;
            bestE = e;
          }
        }
        if (bestE) {
          const spd = Math.hypot(pr.vx, pr.vy) || 420;
          const curA = Math.atan2(pr.vy, pr.vx);
          const wantA = Math.atan2(bestE.y - pr.y, bestE.x - pr.x);
          let diff = wantA - curA;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          const turn = clamp(diff, -5.8 * dt, 5.8 * dt);
          const nextA = curA + turn;
          pr.vx = Math.cos(nextA) * spd;
          pr.vy = Math.sin(nextA) * spd;
        }
      }

      // Accelerating rockets (Rocket Launcher / Rocket Minigun)
      if (pr.accel && pr.accel > 0) {
        const curSpd = Math.hypot(pr.vx, pr.vy) || 1;
        const nextSpd = Math.min(680, curSpd + pr.accel * dt);
        const ratio = nextSpd / curSpd;
        pr.vx *= ratio;
        pr.vy *= ratio;
      }

      // Exponential velocity damping for bouncing/rolling grenades
      if (pr.drag && pr.drag > 0) {
        const damp = Math.exp(-pr.drag * dt);
        pr.vx *= damp;
        pr.vy *= damp;
      }

      pr.life -= dt;
      pr.x += pr.vx * dt * moveScale;
      pr.y += pr.vy * dt * moveScale;

      // Stormcaster drifting ball lightning zaps nearby enemies
      if (pr.isStormOrb && pr.owner === 'player') {
        pr.stormZapTimer = (pr.stormZapTimer ?? 0) - dt;
        if (pr.stormZapTimer <= 0) {
          pr.stormZapTimer = 0.22;
          this.zapFromStormOrb(pr);
        }
      }

      // Arena wall collision / ricochet
      const minX = ARENA_MARGIN;
      const maxX = WORLD_W - ARENA_MARGIN;
      const minY = ARENA_MARGIN;
      const maxY = WORLD_H - ARENA_MARGIN;
      let hitWall = false;
      if (pr.x < minX || pr.x > maxX) {
        if (pr.bounces > 0) {
          pr.vx = -pr.vx;
          pr.x = clamp(pr.x, minX, maxX);
          pr.bounces--;
        } else {
          hitWall = true;
        }
      }
      if (pr.y < minY || pr.y > maxY) {
        if (pr.bounces > 0) {
          pr.vy = -pr.vy;
          pr.y = clamp(pr.y, minY, maxY);
          pr.bounces--;
        } else {
          hitWall = true;
        }
      }

      const expired = hitWall || pr.life <= 0;

      if (pr.owner === 'enemy') {
        if (expired) {
          pr.dead = true;
          continue;
        }
        const hitR = pr.radius + p.radius;
        if (distSq(pr.x, pr.y, p.x, p.y) <= hitR * hitR) {
          pr.dead = true;
          this.hurtPlayer(pr.damage, pr.enemySource ?? 'spitter');
        }
        continue;
      }

      // Lobbed mortar shells fly OVER ground enemies and Cruise Missiles until detonation
      if (!pr.isLobbed) this.sweepPlayerProjectile(pr);
      pr.fromMuzzle = undefined;

      if (expired && !pr.dead) {
        pr.dead = true;
        if (pr.isPlasmaCannon) {
          this.triggerPlasmaCannonBurst(pr);
        } else if (pr.isStormOrb) {
          this.triggerEmpExplosion(pr.x, pr.y, 125 * (1 + this.perkLevel('emp_overcharge') * 0.3), pr.damage * 1.6);
        } else if (pr.empPulse) {
          this.triggerEmpExplosion(pr.x, pr.y, pr.explodeRadius ?? 118, pr.damage, pr.damageType === 'fire');
        } else if (pr.explodeRadius) {
          this.triggerProjectileExplosion(pr);
        } else if (pr.leaveHazard === 'timeslow') {
          this.spawnHazard('timeslow', pr.x, pr.y, 96, 4.2 + this.perkLevel('chrono_mastery') * 1.5, 0, 'player');
        }
      }
    }
    this.compactProjectiles();
  }

  /**
   * Hits everything a player shot passed through this step, nearest first. Testing only the end
   * position lets fast shots skip small enemies, and lets every shot skip enemies standing between
   * the player and the muzzle, so a fresh shot's path starts at the player's centre.
   */
  private sweepPlayerProjectile(pr: ProjectileState): void {
    const p = this.player;
    const fromX = pr.fromMuzzle ? p.x : pr.prevX;
    const fromY = pr.fromMuzzle ? p.y : pr.prevY;
    const segX = pr.x - fromX;
    const segY = pr.y - fromY;
    const segLenSq = segX * segX + segY * segY;

    // Player projectiles can shoot down Brain Cruise Missiles for +50 score
    for (let m = 0; m < this.cruiseMissileScratch.length; m++) {
      const cm = this.cruiseMissileScratch[m]!;
      if (cm.dead) continue;
      const hitR = pr.radius + cm.radius + 6;
      if (pointToSegDistSq(cm.x, cm.y, fromX, fromY, pr.x, pr.y) <= hitR * hitR) {
        cm.dead = true;
        p.score += 50;
        this.spawnShockwave(cm.x, cm.y, 26, 0.015, '#ff2a6d', false);
        if (pr.pierce > 0) {
          pr.pierce--;
        } else {
          pr.dead = true;
          return;
        }
      }
    }

    // Spatial grid query: O(local cell density) instead of O(P*E)
    const candidates = this.queryEnemiesInCircle(
      fromX + segX * 0.5,
      fromY + segY * 0.5,
      pr.radius + 48 + Math.sqrt(segLenSq) * 0.5,
      this.projQueryScratch
    );
    while (!pr.dead) {
      let target: EnemyState | null = null;
      let targetT = Infinity;
      for (let j = 0; j < candidates.length; j++) {
        const e = candidates[j]!;
        if (e.hp <= 0 || pr.hitIds.includes(e.id)) continue;
        const t = segLenSq > 0 ? clamp(((e.x - fromX) * segX + (e.y - fromY) * segY) / segLenSq, 0, 1) : 0;
        const hitR = pr.radius + e.radius;
        if (t < targetT && distSq(fromX + segX * t, fromY + segY * t, e.x, e.y) <= hitR * hitR) {
          target = e;
          targetT = t;
        }
      }
      if (!target) return;
      this.hitEnemyWithProjectile(pr, target, fromX + segX * targetT, fromY + segY * targetT);
    }
  }

  /** Applies one shot's direct hit. `pathX/pathY` is where its path came closest to the enemy. */
  private hitEnemyWithProjectile(pr: ProjectileState, e: EnemyState, pathX: number, pathY: number): void {
    pr.hitIds.push(e.id);

    // Blasts go off where the shot ended up, unless it had already flown past the enemy
    const hitR = pr.radius + e.radius;
    const overlapsEnd = distSq(pr.x, pr.y, e.x, e.y) <= hitR * hitR;
    const hitX = overlapsEnd ? pr.x : pathX;
    const hitY = overlapsEnd ? pr.y : pathY;

    if (pr.empPulse) {
      pr.dead = true;
      this.triggerEmpExplosion(hitX, hitY, pr.explodeRadius ?? 96, pr.damage, pr.damageType === 'fire');
      return;
    }
    if (pr.explodeRadius) {
      pr.dead = true;
      pr.x = hitX;
      pr.y = hitY;
      this.triggerProjectileExplosion(pr);
      return;
    }

    const len = Math.hypot(pr.vx, pr.vy) || 1;
    const isBladeFinisher = Boolean(pr.isBlade && pr.pierce === 0);
    const hitDmg = isBladeFinisher ? pr.damage * 3.2 : pr.damage;
    this.damageEnemy(
      e,
      hitDmg,
      pr.damageType,
      (pr.vx / len) * pr.knockback,
      (pr.vy / len) * pr.knockback,
      false,
      isBladeFinisher
    );

    // Ion blast splash (Ion Rifle / Ion Minigun / Ion Cannon / Ion Shotgun)
    if (pr.ionBlastRadius && pr.ionBlastRadius > 0) {
      this.triggerIonSplash(hitX, hitY, pr.ionBlastRadius, pr.damage * 0.45, pr.weaponId === 'ion_cannon');
    }

    // Plasma Cannon bursts into a 12-bolt radial plasma ring on hit
    if (pr.isPlasmaCannon) {
      pr.dead = true;
      pr.x = hitX;
      pr.y = hitY;
      this.triggerPlasmaCannonBurst(pr, e.id);
      return;
    }

    // Poison Bullets: 1-in-6 chance on hit to inflict stacking venom DoT (bio only)
    if (e.hp > 0 && canBePoisoned(e.tags) && this.perkLevel('poison_bullets') > 0 && this.rng.chance(1 / 6)) {
      e.poisonTimer = Math.max(e.poisonTimer, 4.5);
      e.poisonStacks = Math.min(5, e.poisonStacks + 1);
    }

    // Shrinkifier 5K: visually & physically shrinks non-boss enemies; tiny foes pop!
    if (pr.isShrink && e.hp > 0 && !e.tags.includes('boss')) {
      e.scale = Math.max(0.32, e.scale * 0.74);
      e.radius = Math.max(5, Math.round(ENEMY_DEFS[e.type].radius * e.scale));
      if (e.scale < 0.45) {
        this.emit({ type: 'shrink_pop', x: e.x, y: e.y });
        this.killEnemy(e, 'timeslow');
      }
    }

    // Splitter Gun: splits into two angled daughter bolts (up to generation 2)
    if (pr.splitGen !== undefined && pr.splitGen < 2) {
      const baseA = Math.atan2(pr.vy, pr.vx);
      const spd = Math.hypot(pr.vx, pr.vy) || 640;
      for (let sgn = -1; sgn <= 1; sgn += 2) {
        const na = baseA + sgn * 0.49; // ±28°
        this.spawnProjectile({
          owner: 'player',
          weaponId: pr.weaponId,
          damageType: pr.damageType,
          x: e.x,
          y: e.y,
          vx: Math.cos(na) * spd,
          vy: Math.sin(na) * spd,
          radius: Math.max(3, pr.radius * 0.85),
          damage: pr.damage * 0.72,
          life: 0.65,
          maxLife: 0.65,
          pierce: 0,
          bounces: pr.bounces,
          knockback: pr.knockback * 0.7,
          hitIds: [e.id],
          color: '#f9a8d4',
          size: Math.max(3, pr.size * 0.82),
          splitGen: pr.splitGen + 1,
        });
      }
    }

    if (pr.leaveHazard === 'acid') {
      this.spawnHazard('acid', e.x, e.y, 44, 3.8, 22 * (1 + this.perkLevel('toxic_avenger') * 0.25), 'player');
    } else if (pr.leaveHazard === 'timeslow') {
      this.spawnHazard('timeslow', e.x, e.y, 96, 4.2 + this.perkLevel('chrono_mastery') * 1.5, 0, 'player');
    }

    if (pr.pierce > 0) {
      pr.pierce--;
    } else {
      pr.dead = true;
    }
  }

  private triggerPlasmaCannonBurst(pr: ProjectileState, excludeEnemyId?: number): void {
    this.spawnShockwave(pr.x, pr.y, 110, 0.04, '#38bdf8', false);
    this.emit({ type: 'explosion', x: pr.x, y: pr.y, radius: 110, damageType: 'laser' });
    const dmg = 56 * this.getGlobalDamageMult();
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      this.spawnProjectile({
        owner: 'player',
        weaponId: pr.weaponId,
        damageType: 'laser',
        x: pr.x,
        y: pr.y,
        vx: Math.cos(a) * 620,
        vy: Math.sin(a) * 620,
        radius: 4.5,
        damage: dmg,
        life: 0.75,
        maxLife: 0.75,
        pierce: 1,
        bounces: 0,
        knockback: 90,
        hitIds: excludeEnemyId !== undefined ? [excludeEnemyId] : [],
        color: '#38bdf8',
        size: 4.5,
      });
    }
  }

  private triggerIonSplash(
    x: number,
    y: number,
    radius: number,
    splashDmg: number,
    clearBullets: boolean
  ): void {
    this.spawnShockwave(x, y, radius, clearBullets ? 0.04 : 0.018, '#22f3ff', clearBullets);
    const r2 = radius * radius;
    if (clearBullets) {
      for (let i = 0; i < this.projectiles.length; i++) {
        const other = this.projectiles[i]!;
        if (!other.dead && other.owner === 'enemy' && distSq(x, y, other.x, other.y) <= r2) {
          other.dead = true;
        }
      }
    }
    const nearby = this.acquireAoeScratch();
    try {
      this.queryEnemiesInCircle(x, y, radius + 48, nearby);
      for (let i = 0; i < nearby.length; i++) {
        const other = nearby[i]!;
        if (other.hp <= 0) continue;
        if (distSq(x, y, other.x, other.y) <= r2 + other.radius * other.radius) {
          if (canBeEmpStunned(other.tags)) {
            other.empStunTimer = Math.max(other.empStunTimer, 0.7);
          }
          this.damageEnemy(other, splashDmg, 'emp', 0, 0, true);
        }
      }
    } finally {
      this.releaseAoeScratch(nearby);
    }
  }

  private zapFromStormOrb(pr: ProjectileState): void {
    const r2 = 155 * 155;
    let count = 0;
    const maxZaps = 2 + this.perkLevel('high_voltage');
    const color = DAMAGE_TYPE_DEFS.lightning.color;
    const targets = this.acquireAoeScratch();
    try {
      this.queryEnemiesInCircle(pr.x, pr.y, 155 + 48, targets);
      for (let i = 0; i < targets.length; i++) {
        const e = targets[i]!;
        if (count >= maxZaps) break;
        if (e.hp <= 0) continue;
        if (distSq(pr.x, pr.y, e.x, e.y) <= r2) {
          const pts = this.buildArcPoints(pr.x, pr.y, e.x, e.y, 4);
          this.lightningArcs.push({ id: this.nextId++, points: pts, color, life: 0.14, maxLife: 0.14 });
          this.emit({ type: 'lightning', points: pts, color });
          this.damageEnemy(e, pr.damage * (1 + this.perkLevel('high_voltage') * 0.2), 'lightning', 0, 0);
          count++;
        }
      }
    } finally {
      this.releaseAoeScratch(targets);
    }
  }

  private triggerEmpExplosion(x: number, y: number, radius: number, damage: number, burning = false): void {
    this.spawnShockwave(x, y, radius, 0.032, DAMAGE_TYPE_DEFS.emp.color, true);
    this.emit({ type: 'explosion', x, y, radius, damageType: 'emp' });
    const r2 = radius * radius;
    const stunBonus = 1 + this.perkLevel('emp_overcharge') * 0.3;
    const caught: EnemyState[] = [];
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      if (i >= this.enemies.length) continue;
      const e = this.enemies[i]!;
      if (distSq(x, y, e.x, e.y) <= r2 + e.radius * e.radius) {
        if (canBeEmpStunned(e.tags)) {
          const stun = (e.tags.includes('boss') ? 0.9 : 1.9) * stunBonus;
          e.empStunTimer = Math.max(e.empStunTimer, stun);
        }
        const dx = e.x - x;
        const dy = e.y - y;
        const d = Math.hypot(dx, dy) || 1;
        if (burning) caught.push(e);
        this.damageEnemy(e, damage, 'emp', (dx / d) * 120, (dy / d) * 120);
      }
    }
    if (!burning) return;

    // A separate pass, because fire combos can blow up neighbours and so change `this.enemies`
    this.spawnShockwave(x, y, radius * 0.8, 0.02, FIRE_BULLETS_COLOR, false);
    this.emit({ type: 'explosion', x, y, radius: radius * 0.8, damageType: 'fire' });
    for (const e of caught) this.damageEnemy(e, damage * BURNING_EMP_FIRE_MULT, 'fire', 0, 0);
  }

  private triggerProjectileExplosion(pr: ProjectileState): void {
    const r = pr.explodeRadius ?? 80;
    this.spawnShockwave(pr.x, pr.y, r, pr.isConcussion ? 0.055 : 0.032, pr.color, pr.damageType === 'emp');
    this.emit({ type: 'explosion', x: pr.x, y: pr.y, radius: r, damageType: pr.damageType });
    const kbPower = pr.isConcussion ? 340 : pr.damageType === 'explosion' ? 220 : 150;
    const victims = this.acquireAoeScratch();
    const r2 = r * r;
    try {
      this.queryEnemiesInCircle(pr.x, pr.y, r + 52, victims);
      for (let i = 0; i < victims.length; i++) {
        const e = victims[i]!;
        if (e.hp <= 0) continue;
        if (distSq(pr.x, pr.y, e.x, e.y) <= r2 + e.radius * e.radius) {
          const dx = e.x - pr.x;
          const dy = e.y - pr.y;
          const d = Math.hypot(dx, dy) || 1;
          if (pr.isConcussion) {
            e.slowTimer = Math.max(e.slowTimer, 0.65);
          }
          this.damageEnemy(e, pr.damage, pr.damageType, (dx / d) * kbPower, (dy / d) * kbPower);
        }
      }
    } finally {
      this.releaseAoeScratch(victims);
    }
    if (pr.clusterCount && pr.clusterCount > 0) {
      const n = pr.clusterCount;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2 + this.rng.range(-0.22, 0.22);
        const spd = this.rng.range(160, 250);
        this.spawnProjectile({
          owner: 'player',
          weaponId: pr.weaponId,
          damageType: pr.damageType,
          x: pr.x,
          y: pr.y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          radius: 5,
          damage: pr.damage * 0.42,
          life: 0.42,
          maxLife: 0.42,
          pierce: 0,
          bounces: 0,
          knockback: 180,
          hitIds: [],
          color: '#ff922b',
          size: 5,
          explodeRadius: 68,
          isLobbed: true,
        });
      }
    }
    if (pr.leaveHazard === 'fire') {
      const pyro = this.perkLevel('pyromaniac');
      this.spawnHazard('fire', pr.x, pr.y, r * 0.72, 3.6 + pyro * 1.1, 34 * (1 + pyro * 0.25), 'player');
    } else if (pr.leaveHazard === 'acid') {
      const tox = this.perkLevel('toxic_avenger');
      this.spawnHazard('acid', pr.x, pr.y, r * 0.7, 3.8, 24 * (1 + tox * 0.25), 'player');
    }
  }

  public damageEnemy(
    e: EnemyState,
    rawDamage: number,
    damageType: DamageType,
    kbX: number,
    kbY: number,
    isDot = false,
    forceCrit = false
  ): void {
    if (e.hp <= 0) return;

    this.hasUsedDamageType[damageType] = true;
    let dmg = rawDamage * getTypeTagMultiplier(damageType, e.tags);

    // Acid corrosion amplifies all incoming damage
    if (e.acidTimer > 0) {
      dmg *= 1.35;
    }

    // Elemental perks
    if (damageType === 'fire') dmg *= 1 + this.perkLevel('pyromaniac') * 0.25;
    if (damageType === 'poison' || damageType === 'acid') dmg *= 1 + this.perkLevel('toxic_avenger') * 0.25;

    // Crit check (bullets + sniper synergies + forced finishers like Blade Gun)
    let isCrit = forceCrit;
    if (!isDot && !forceCrit && damageType === 'bullet') {
      const critChance = 0.08 + this.perkLevel('sharpshooter') * 0.12;
      if (this.rng.chance(critChance)) {
        isCrit = true;
        dmg *= 1.75;
      }
    }

    // Elemental Synergy Combos (only on direct hits to avoid infinite DoT loops)
    if (!isDot) {
      const catalyst = this.perkLevel('elemental_catalyst');
      const catalystMult = 1 + catalyst * 0.35;
      if (damageType === 'fire' && e.poisonTimer > 0 && e.poisonStacks > 0) {
        this.triggerSynergy(e, 'toxic_blast', 42 * e.poisonStacks * catalystMult);
        e.poisonStacks = 0;
        e.poisonTimer = 0;
      } else if (damageType === 'lightning' && e.acidTimer > 0) {
        this.triggerSynergy(e, 'electrolysis', 0);
        dmg *= 1.5 * (1 + catalyst * 0.25);
        isCrit = true;
      } else if (damageType === 'laser' && e.empStunTimer > 0) {
        this.triggerSynergy(e, 'shatter_beam', 0);
        dmg *= 1.5 * (1 + catalyst * 0.25);
        isCrit = true;
      } else if (damageType === 'bullet' && e.slowTimer > 0) {
        this.triggerSynergy(e, 'execution', 0);
        dmg *= 1.4 * (1 + catalyst * 0.2);
        isCrit = true;
      } else if (e.synergyCooldown <= 0) {
        if (
          (damageType === 'fire' && e.acidTimer > 0) ||
          (damageType === 'acid' && e.burnTimer > 0)
        ) {
          dmg *= 1.25 * (1 + catalyst * 0.25);
          isCrit = true;
          e.synergyCooldown = 1.8;
          this.triggerSynergy(e, 'thermite_melt', 24 * catalystMult);
        } else if (
          (damageType === 'timeslow' && e.burnTimer > 0) ||
          (damageType === 'fire' && e.slowTimer > 0)
        ) {
          dmg *= 1.3 * (1 + catalyst * 0.25);
          isCrit = true;
          e.slowTimer = Math.max(e.slowTimer, 2.6);
          e.burnTimer = 0;
          e.synergyCooldown = 1.8;
          this.triggerSynergy(e, 'thermal_shock', 18 * catalystMult);
        } else if (damageType === 'lightning' && e.burnTimer > 0) {
          dmg *= 1.2 * (1 + catalyst * 0.25);
          isCrit = true;
          e.burnTimer = 0;
          e.synergyCooldown = 1.8;
          this.triggerSynergy(e, 'plasma_overload', 20 * catalystMult);
        } else if (
          (damageType === 'emp' && e.poisonTimer > 0) ||
          (damageType === 'poison' && e.empStunTimer > 0)
        ) {
          isCrit = true;
          e.synergyCooldown = 1.8;
          this.triggerSynergy(e, 'neurotoxin', 16 * catalystMult);
        } else if (
          (damageType === 'emp' && e.slowTimer > 0) ||
          (damageType === 'timeslow' && e.empStunTimer > 0)
        ) {
          isCrit = true;
          e.synergyCooldown = 1.8;
          this.triggerSynergy(e, 'stasis_lock', 0);
        } else if (damageType === 'bullet' && e.acidTimer > 0) {
          dmg *= 1.25 * (1 + catalyst * 0.25);
          isCrit = true;
          e.synergyCooldown = 1.8;
          this.triggerSynergy(e, 'armor_shred', 18 * catalystMult);
        } else if (damageType === 'lightning' && e.slowTimer > 0) {
          dmg *= 1.3 * (1 + catalyst * 0.25);
          isCrit = true;
          e.synergyCooldown = 1.8;
          this.triggerSynergy(e, 'superconductor', 18 * catalystMult);
        } else if (
          (damageType === 'explosion' && e.acidTimer > 0) ||
          (damageType === 'acid' && e.lastDamageType === 'explosion')
        ) {
          dmg *= 1.35 * (1 + catalyst * 0.2);
          isCrit = true;
          e.synergyCooldown = 1.8;
          this.triggerSynergy(e, 'shrapnel_burst', 28 * catalystMult);
        } else if (
          (damageType === 'explosion' && e.burnTimer > 0) ||
          (damageType === 'fire' && e.lastDamageType === 'explosion')
        ) {
          dmg *= 1.3 * (1 + catalyst * 0.2);
          isCrit = true;
          e.synergyCooldown = 1.8;
          this.triggerSynergy(e, 'fuel_air_blast', 36 * catalystMult);
        } else if (
          canBePoisoned(e.tags) &&
          ((damageType === 'acid' && e.poisonTimer > 0) ||
            (damageType === 'poison' && e.acidTimer > 0))
        ) {
          dmg *= 1.2 * (1 + catalyst * 0.25);
          isCrit = true;
          e.poisonStacks = Math.min(5, e.poisonStacks + 2);
          e.poisonTimer = Math.max(e.poisonTimer, 5.0);
          e.synergyCooldown = 1.8;
          this.triggerSynergy(e, 'plague_melt', 0);
        }
      }
    }

    // Apply status effects
    if (!isDot) {
      switch (damageType) {
        case 'fire': {
          const pyro = this.perkLevel('pyromaniac');
          e.burnTimer = Math.max(e.burnTimer, 3.0 + pyro * 0.9);
          e.burnDps = Math.max(e.burnDps, 18 * (1 + pyro * 0.25));
          break;
        }
        case 'acid': {
          e.acidTimer = Math.max(e.acidTimer, 4.2);
          break;
        }
        case 'poison': {
          if (canBePoisoned(e.tags)) {
            e.poisonTimer = Math.max(e.poisonTimer, 4.5);
            e.poisonStacks = Math.min(5, e.poisonStacks + 1);
          }
          break;
        }
        case 'emp': {
          if (canBeEmpStunned(e.tags)) {
            const stun = (e.tags.includes('boss') ? 0.85 : 1.75) * (1 + this.perkLevel('emp_overcharge') * 0.3);
            e.empStunTimer = Math.max(e.empStunTimer, stun);
          }
          break;
        }
        case 'timeslow': {
          e.slowTimer = Math.max(e.slowTimer, 3.6 + this.perkLevel('chrono_mastery') * 1.4);
          break;
        }
        default:
          break;
      }
    }

    const applied = Math.min(e.hp, dmg);
    e.hp -= dmg;
    e.hitFlash = 0.08;
    e.lastDamageType = damageType;

    this.telemetry.damageByType[damageType] += applied;
    this.lastProgressTime = this.levelTime;

    if (!e.tags.includes('boss') && e.speed > 0) {
      const kbResist = e.tags.includes('armored') ? 0.35 : 1;
      e.vx += kbX * kbResist;
      e.vy += kbY * kbResist;
    }

    if (isDot) {
      e.dotAccumDmg += dmg;
      if (e.dotEmitTimer <= 0 && e.dotAccumDmg >= 1) {
        this.emit({
          type: 'hit',
          x: e.x,
          y: e.y,
          amount: Math.round(e.dotAccumDmg),
          damageType,
          isCrit: false,
          targetType: e.type,
          isDot: true,
        });
        e.dotAccumDmg = 0;
        e.dotEmitTimer = 0.25;
      }
    } else {
      const resisted =
        (damageType === 'poison' && !canBePoisoned(e.tags)) ||
        (damageType === 'emp' && !canBeEmpStunned(e.tags));
      this.emit({
        type: 'hit',
        x: e.x,
        y: e.y,
        amount: Math.round(dmg),
        damageType,
        isCrit,
        targetType: e.type,
        resisted: resisted || undefined,
        dirX: kbX,
        dirY: kbY,
      });
    }

    if (e.hp <= 0) {
      this.killEnemy(e, damageType, kbX, kbY);
    } else if (
      e.type === 'mandelbrot' &&
      !isDot &&
      e.empStunTimer <= 0 &&
      this.player.freezeTimer <= 0 &&
      e.fireTimer <= 0
    ) {
      // Track I: M-Set Fractal shrieks and counter-fires an aimed bolt when struck
      e.fireTimer = 1.25;
      const a = Math.atan2(this.player.y - e.y, this.player.x - e.x);
      this.spawnProjectile({
        owner: 'enemy',
        enemySource: 'mandelbrot',
        damageType: 'laser',
        x: e.x + Math.cos(a) * (e.radius + 6),
        y: e.y + Math.sin(a) * (e.radius + 6),
        vx: Math.cos(a) * 220,
        vy: Math.sin(a) * 220,
        radius: 5.5,
        damage: 8,
        life: 2.2,
        maxLife: 2.2,
        pierce: 0,
        bounces: 0,
        knockback: 0,
        hitIds: [],
        color: '#e879f9',
        size: 5.5,
      });
      this.emit({ type: 'mset_shriek', x: e.x, y: e.y });
    }
  }

  private triggerSynergy(e: EnemyState, synergy: SynergyId, aoeDmg: number): void {
    const def = SYNERGY_DEFS[synergy];
    const catalystScale = 1 + this.perkLevel('elemental_catalyst') * 0.3;
    this.telemetry.combos++;
    this.player.score +=
      synergy === 'toxic_blast' || synergy === 'thermite_melt'
        ? 120
        : synergy === 'fuel_air_blast'
          ? 110
          : synergy === 'plasma_overload' ||
              synergy === 'neurotoxin' ||
              synergy === 'stasis_lock' ||
              synergy === 'plague_melt' ||
              synergy === 'shrapnel_burst'
            ? 90
            : 60;
    this.emit({ type: 'combo', x: e.x, y: e.y, synergy, label: def.label, color: def.color });

    switch (synergy) {
      case 'toxic_blast': {
        if (aoeDmg <= 0) break;
        const radius = 95 * catalystScale;
        this.spawnShockwave(e.x, e.y, radius, 0.035, def.color, false);
        this.emit({ type: 'explosion', x: e.x, y: e.y, radius, damageType: 'fire' });
        const r2 = radius * radius;
        const nearby = this.acquireAoeScratch();
        try {
          this.queryEnemiesInCircle(e.x, e.y, radius + 48, nearby);
          for (let i = 0; i < nearby.length; i++) {
            const other = nearby[i]!;
            if (other.hp > 0 && distSq(e.x, e.y, other.x, other.y) <= r2) {
              this.damageEnemy(other, aoeDmg, 'fire', 0, 0, true);
            }
          }
        } finally {
          this.releaseAoeScratch(nearby);
        }
        break;
      }
      case 'thermite_melt': {
        const radius = 64 * catalystScale;
        this.spawnShockwave(e.x, e.y, radius, 0.03, def.color, false);
        this.emit({ type: 'explosion', x: e.x, y: e.y, radius, damageType: 'fire' });
        const r2 = radius * radius;
        const nearby = this.acquireAoeScratch();
        try {
          this.queryEnemiesInCircle(e.x, e.y, radius + 48, nearby);
          for (let i = 0; i < nearby.length; i++) {
            const other = nearby[i]!;
            if (other.hp > 0 && distSq(e.x, e.y, other.x, other.y) <= r2) {
              this.damageEnemy(other, aoeDmg, 'fire', 0, 0, true);
            }
          }
        } finally {
          this.releaseAoeScratch(nearby);
        }
        this.spawnHazard('fire', e.x, e.y, 44 * catalystScale, 2.0, 20, 'player');
        break;
      }
      case 'thermal_shock': {
        const radius = 64 * catalystScale;
        this.spawnShockwave(e.x, e.y, radius, 0.024, def.color, false);
        const r2 = radius * radius;
        const nearby = this.acquireAoeScratch();
        try {
          this.queryEnemiesInCircle(e.x, e.y, radius + 48, nearby);
          for (let i = 0; i < nearby.length; i++) {
            const other = nearby[i]!;
            if (other.hp > 0 && distSq(e.x, e.y, other.x, other.y) <= r2) {
              other.slowTimer = Math.max(other.slowTimer, 1.2);
              this.damageEnemy(other, aoeDmg, 'timeslow', 0, 0, true);
            }
          }
        } finally {
          this.releaseAoeScratch(nearby);
        }
        break;
      }
      case 'plasma_overload': {
        const catalyst = this.perkLevel('elemental_catalyst');
        const radius = 130 * catalystScale;
        const maxArcs = 2 + catalyst * 2;
        this.spawnShockwave(e.x, e.y, 70 * catalystScale, 0.026, def.color, false);
        const r2 = radius * radius;
        const nearby = this.acquireAoeScratch();
        try {
          this.queryEnemiesInCircle(e.x, e.y, radius + 48, nearby);
          let arcs = 0;
          for (let i = 0; i < nearby.length && arcs < maxArcs; i++) {
            const other = nearby[i]!;
            if (other.id === e.id || other.hp <= 0) continue;
            if (distSq(e.x, e.y, other.x, other.y) <= r2) {
              const pts = this.buildArcPoints(e.x, e.y, other.x, other.y, 5);
              this.lightningArcs.push({ id: this.nextId++, points: pts, color: def.color, life: 0.2, maxLife: 0.2 });
              this.emit({ type: 'lightning', points: pts, color: def.color });
              this.damageEnemy(other, aoeDmg, 'lightning', 0, 0, true);
              arcs++;
            }
          }
        } finally {
          this.releaseAoeScratch(nearby);
        }
        break;
      }
      case 'neurotoxin': {
        const catalyst = this.perkLevel('elemental_catalyst');
        const radius = 85 * catalystScale;
        this.spawnShockwave(e.x, e.y, radius, 0.024, def.color, false);
        const r2 = radius * radius;
        const nearby = this.acquireAoeScratch();
        try {
          this.queryEnemiesInCircle(e.x, e.y, radius + 48, nearby);
          for (let i = 0; i < nearby.length; i++) {
            const other = nearby[i]!;
            if (other.hp <= 0) continue;
            if (distSq(e.x, e.y, other.x, other.y) <= r2) {
              if (canBePoisoned(other.tags)) {
                other.poisonTimer = Math.max(other.poisonTimer, 3.5);
                other.poisonStacks = Math.min(5, other.poisonStacks + 1 + catalyst);
              }
              this.damageEnemy(other, aoeDmg, 'poison', 0, 0, true);
            }
          }
        } finally {
          this.releaseAoeScratch(nearby);
        }
        break;
      }
      case 'stasis_lock': {
        const radius = 72 * catalystScale;
        const wipeBullets =
          this.perkLevel('elemental_catalyst') > 0 || this.perkLevel('emp_overcharge') > 0;
        this.spawnShockwave(e.x, e.y, radius, 0.026, def.color, wipeBullets);
        this.spawnHazard('timeslow', e.x, e.y, radius, 2.2, 0, 'player');
        break;
      }
      case 'armor_shred': {
        const radius = 58 * catalystScale;
        this.spawnShockwave(e.x, e.y, radius, 0.022, def.color, false);
        const r2 = radius * radius;
        const nearby = this.acquireAoeScratch();
        try {
          this.queryEnemiesInCircle(e.x, e.y, radius + 48, nearby);
          for (let i = 0; i < nearby.length; i++) {
            const other = nearby[i]!;
            if (other.hp <= 0) continue;
            if (distSq(e.x, e.y, other.x, other.y) <= r2) {
              this.damageEnemy(other, aoeDmg, 'acid', 0, 0, true);
            }
          }
        } finally {
          this.releaseAoeScratch(nearby);
        }
        break;
      }
      case 'superconductor': {
        const catalyst = this.perkLevel('elemental_catalyst');
        const radius = 95 * catalystScale;
        const maxArcs = 2 + catalyst;
        this.spawnShockwave(e.x, e.y, radius, 0.024, def.color, false);
        const r2 = radius * radius;
        const nearby = this.acquireAoeScratch();
        try {
          this.queryEnemiesInCircle(e.x, e.y, radius + 48, nearby);
          let arcs = 0;
          for (let i = 0; i < nearby.length && arcs < maxArcs; i++) {
            const other = nearby[i]!;
            if (other.id === e.id || other.hp <= 0) continue;
            if (distSq(e.x, e.y, other.x, other.y) <= r2) {
              const pts = this.buildArcPoints(e.x, e.y, other.x, other.y, 4);
              this.lightningArcs.push({ id: this.nextId++, points: pts, color: def.color, life: 0.18, maxLife: 0.18 });
              this.emit({ type: 'lightning', points: pts, color: def.color });
              this.damageEnemy(other, aoeDmg, 'lightning', 0, 0, true);
              arcs++;
            }
          }
        } finally {
          this.releaseAoeScratch(nearby);
        }
        break;
      }
      case 'plague_melt': {
        const radius = 56 * catalystScale;
        this.spawnShockwave(e.x, e.y, radius, 0.024, def.color, false);
        this.spawnHazard('poison', e.x, e.y, radius, 2.5, 22 * catalystScale, 'player');
        break;
      }
      case 'shrapnel_burst': {
        const radius = 75 * catalystScale;
        this.spawnShockwave(e.x, e.y, radius, 0.032, def.color, false);
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2 + this.rng.range(-0.15, 0.15);
          this.spawnProjectile({
            owner: 'player',
            damageType: 'bullet',
            x: e.x,
            y: e.y,
            vx: Math.cos(a) * 520,
            vy: Math.sin(a) * 520,
            radius: 3.5,
            damage: aoeDmg,
            life: 0.45,
            maxLife: 0.45,
            pierce: 1,
            bounces: 0,
            knockback: 80,
            hitIds: [e.id],
            color: '#d9f99d',
            size: 3.5,
          });
        }
        break;
      }
      case 'fuel_air_blast': {
        const radius = 115 * catalystScale;
        this.spawnShockwave(e.x, e.y, radius, 0.048, def.color, false);
        this.emit({ type: 'explosion', x: e.x, y: e.y, radius, damageType: 'explosion' });
        const r2 = radius * radius;
        const nearby = this.acquireAoeScratch();
        try {
          this.queryEnemiesInCircle(e.x, e.y, radius + 48, nearby);
          for (let i = 0; i < nearby.length; i++) {
            const other = nearby[i]!;
            if (other.hp > 0 && distSq(e.x, e.y, other.x, other.y) <= r2) {
              this.damageEnemy(other, aoeDmg, 'fire', 0, 0, true);
            }
          }
        } finally {
          this.releaseAoeScratch(nearby);
        }
        this.spawnHazard('fire', e.x, e.y, 64 * catalystScale, 2.8, 22, 'player');
        break;
      }
      default:
        break;
    }
  }

  private killEnemy(e: EnemyState, damageType: DamageType, dirX = 0, dirY = 0): void {
    const idx = this.enemies.indexOf(e);
    if (idx < 0) return;
    e.hp = 0;
    this.enemies.splice(idx, 1);

    // Drop and free any survivor this enemy was carrying!
    if (e.carryingSurvivorId !== null) {
      const carried = this.survivors.find((s) => s.id === e.carryingSurvivorId);
      if (carried) {
        carried.capturedByEnemyId = null;
        carried.captureTimer = 0;
        carried.freeGraceTimer = 0.8;
        this.emit({ type: 'abduct_freed', x: carried.x, y: carried.y, kind: carried.kind });
      }
      e.carryingSurvivorId = null;
    }

    const isBoss = e.tags.includes('boss');
    this.player.kills++;
    this.player.score += e.score;
    this.telemetry.kills++;
    this.telemetry.killsByType[damageType]++;
    this.currentLevelStats.kills++;
    this.lastProgressTime = this.levelTime;

    // Vampiric healing perk
    const vamp = this.perkLevel('vampiric');
    if (vamp > 0) {
      this.vampiricKillCounter++;
      if (this.vampiricKillCounter >= 8) {
        this.vampiricKillCounter = 0;
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + 2 * vamp);
      }
    }

    this.emit({
      type: 'kill',
      x: e.x,
      y: e.y,
      enemyType: e.type,
      damageType,
      isBoss,
      radius: e.radius,
      dirX,
      dirY,
    });

    if (isBoss) {
      this.spawnShockwave(e.x, e.y, 260, 0.05, '#ffe875', true);
      this.emit({ type: 'explosion', x: e.x, y: e.y, radius: 180, damageType: 'fire' });
    }

    if (this.player.freezeTimer > 0 && !isBoss) {
      this.emit({ type: 'shatter', x: e.x, y: e.y });
    }

    // Electrode mine detonates on death
    if (e.type === 'electrode') {
      const r = 82;
      this.spawnShockwave(e.x, e.y, r, 0.028, '#ffde59', false);
      this.emit({ type: 'explosion', x: e.x, y: e.y, radius: r, damageType: 'fire' });
      const r2 = r * r;
      for (let i = this.enemies.length - 1; i >= 0; i--) {
        if (i >= this.enemies.length) continue;
        const other = this.enemies[i]!;
        if (distSq(e.x, e.y, other.x, other.y) <= r2) {
          this.damageEnemy(other, 65, 'fire', 0, 0, true);
        }
      }
    }

    // Poisoned enemies leave a toxic death cloud
    if (e.poisonTimer > 0 && e.poisonStacks > 0) {
      const tox = this.perkLevel('toxic_avenger');
      this.spawnHazard('poison', e.x, e.y, 58 + tox * 18, 3.6, 20 + e.poisonStacks * 6, 'player');
    }

    // Track I: Spike Hedgehog shatters into an 8-way radial burst of spikes on death
    if (e.type === 'spiker' && e.empStunTimer <= 0 && this.player.freezeTimer <= 0) {
      this.spawnShockwave(e.x, e.y, 44, 0.02, '#fde047', false);
      for (let k = 0; k < 8; k++) {
        const a = k * (Math.PI / 4);
        this.spawnProjectile({
          owner: 'enemy',
          enemySource: 'spiker',
          damageType: 'bullet',
          x: e.x + Math.cos(a) * (e.radius + 4),
          y: e.y + Math.sin(a) * (e.radius + 4),
          vx: Math.cos(a) * 200,
          vy: Math.sin(a) * 200,
          radius: 4.5,
          damage: 8,
          life: 1.25,
          maxLife: 1.25,
          pierce: 0,
          bounces: 0,
          knockback: 0,
          hitIds: [],
          color: '#fde047',
          size: 4.5,
        });
      }
    }

    // Splitters split unless burning or poisoned
    if (e.type === 'splitter' && !e.noSplit && e.burnTimer <= 0 && e.poisonTimer <= 0) {
      for (let k = 0; k < 2; k++) {
        const child = this.spawnEnemy('swarmer', 'any', e.x + this.rng.range(-18, 18), e.y + this.rng.range(-18, 18));
        child.noSplit = true;
      }
    }

    // XP drop
    this.spawnXpGem(e.x, e.y, e.xp);

    // Weapon & power-up drop chances (tighter earned weapon economy!)
    let occupiedSlots = 0;
    for (let i = 0; i < this.player.slots.length; i++) {
      if (this.player.slots[i] !== null) occupiedSlots++;
    }
    const onlyHasPistol =
      occupiedSlots === 1 && this.getActiveSlot().weaponId === 'pulse_pistol';
    let groundWeapons = 0;
    for (let i = 0; i < this.pickups.length; i++) {
      if (this.pickups[i]!.kind === 'weapon') groundWeapons++;
    }
    const noWeaponDrops = this.pistolOnly || this.perkLevel('my_favourite_weapon') > 0;
    const wDropChance =
      noWeaponDrops
        ? 0
        : onlyHasPistol && groundWeapons === 0
          ? 0.24
          : groundWeapons < 2
            ? 0.055
            : 0;
    if (isBoss) {
      if (this.player.deathClockTimer <= 0) {
        this.spawnPowerup('medkit', e.x - 24, e.y);
      }
      if (!noWeaponDrops && groundWeapons < 2) {
        this.spawnWeaponPickup(this.rollWeaponDrop(), e.x + 24, e.y, 0);
      }
    } else if (e.variant) {
      if (!noWeaponDrops && groundWeapons < 2 && this.rng.chance(0.35)) {
        this.spawnWeaponPickup(this.rollWeaponDrop(), e.x, e.y, 0);
      } else {
        this.spawnPowerup(this.rollPowerup(), e.x, e.y);
      }
    } else if (wDropChance > 0 && this.rng.chance(wDropChance)) {
      this.spawnWeaponPickup(this.rollWeaponDrop(), e.x, e.y, 0);
    } else if (
      this.rng.chance(0.065) ||
      (this.perkLevel('bonus_magnet') > 0 && this.rng.chance(0.06))
    ) {
      this.spawnPowerup(this.rollPowerup(), e.x, e.y);
    }
  }

  /** Removes an enemy cleanly without bonus drops or splitters (for Breathing Room, Lifeline, Jinxed, Final Revenge). */
  private vaporizeEnemy(e: EnemyState, grantBaseXp = false): void {
    const idx = this.enemies.indexOf(e);
    if (idx < 0) return;
    e.hp = 0;
    this.enemies.splice(idx, 1);

    if (e.carryingSurvivorId !== null) {
      const carried = this.survivors.find((s) => s.id === e.carryingSurvivorId);
      if (carried) {
        carried.capturedByEnemyId = null;
        carried.captureTimer = 0;
        carried.freeGraceTimer = 0.8;
        this.emit({ type: 'abduct_freed', x: carried.x, y: carried.y, kind: carried.kind });
      }
      e.carryingSurvivorId = null;
    }

    this.player.kills++;
    this.telemetry.kills++;
    this.currentLevelStats.kills++;
    this.lastProgressTime = this.levelTime;
    this.emit({
      type: 'kill',
      x: e.x,
      y: e.y,
      enemyType: e.type,
      damageType: 'emp',
      isBoss: e.tags.includes('boss'),
      radius: e.radius,
    });
    if (grantBaseXp) {
      this.grantRawXp(e.xp);
    }
  }

  private rollWeaponDrop(): WeaponId {
    const unlocked = getUnlockedWeapons(this.levelNumber, this.unlockedWeapons ?? undefined);
    if (unlocked.length === 0) return 'scattergun';
    let total = 0;
    for (const w of unlocked) total += w.dropWeight;
    let r = this.rng.next() * total;
    for (const w of unlocked) {
      r -= w.dropWeight;
      if (r <= 0) return w.id;
    }
    return unlocked[unlocked.length - 1]!.id;
  }

  private rollPowerup(): PowerupId {
    const suppressed = this.questDef?.suppressPowerups;
    const rollOne = (): PowerupId => {
      const needHeal = this.player.hp < this.player.maxHp * 0.65;
      if (needHeal && this.rng.chance(0.45)) return 'medkit';
      if (this.survivors.length > 0 && this.rng.chance(0.1)) return 'love_potion';
      const roll = this.rng.next();
      if (roll < 0.13) return 'medkit';
      if (roll < 0.22) return 'overdrive';
      if (roll < 0.30) return 'shield';
      if (roll < 0.38) return 'fire_bullets';
      if (roll < 0.45) return 'double_xp';
      if (roll < 0.52) return 'emp_nuke';
      if (roll < 0.59) return 'reflex_boost';
      if (roll < 0.66) return 'freeze';
      if (roll < 0.72) return 'fireblast';
      if (roll < 0.78) return 'shock_chain';
      if (roll < 0.85) return 'three_way';
      if (roll < 0.91) return 'buddy_droid';
      if (roll < 0.95) return 'nuke';
      if (roll < 0.98) return 'floyd_prism';
      return 'energizer';
    };
    for (let attempt = 0; attempt < 10; attempt++) {
      const candidate = rollOne();
      if (this.player.deathClockTimer > 0 && candidate === 'medkit') continue;
      if (!suppressed || !suppressed.includes(candidate)) return candidate;
    }
    return 'overdrive';
  }

  private updateEnemies(dt: number): void {
    const p = this.player;
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      if (i >= this.enemies.length) continue;
      const e = this.enemies[i]!;
      e.age += dt;
      e.animPhase += dt * 6;
      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);
      if (e.dotEmitTimer > 0) e.dotEmitTimer = Math.max(0, e.dotEmitTimer - dt);
      if (e.synergyCooldown > 0) e.synergyCooldown = Math.max(0, e.synergyCooldown - dt);

      // Status timers & DoT ticks
      if (e.acidTimer > 0) e.acidTimer = Math.max(0, e.acidTimer - dt);
      if (e.empStunTimer > 0) e.empStunTimer = Math.max(0, e.empStunTimer - dt);
      if (e.slowTimer > 0) e.slowTimer = Math.max(0, e.slowTimer - dt);

      if (e.burnTimer > 0) {
        e.burnTimer = Math.max(0, e.burnTimer - dt);
        this.damageEnemy(e, e.burnDps * dt, 'fire', 0, 0, true);
        if (e.hp <= 0) continue;
      }
      if (e.poisonTimer > 0) {
        e.poisonTimer = Math.max(0, e.poisonTimer - dt);
        const dps = (10 + e.poisonStacks * 9) * (1 + this.perkLevel('toxic_avenger') * 0.25);
        this.damageEnemy(e, dps * dt, 'poison', 0, 0, true);
        if (e.hp <= 0) continue;
        if (e.poisonTimer === 0) e.poisonStacks = 0;
      }

      const isBoss = e.tags.includes('boss');
      const frozen = (p.freezeTimer > 0 && !isBoss) || (e.evilEyeFrozen && !isBoss);
      const stunned = e.empStunTimer > 0 || frozen;
      const reflexMult =
        (this.perkLevel('reflex_boosted') > 0 ? 0.9 : 1) *
        (p.reflexBoostTimer > 0 ? 1 - 0.65 * Math.min(1, p.reflexBoostTimer / 1.0) : 1);
      const slowMult =
        (e.slowTimer > 0 ? 0.45 : 1) *
        (p.freezeTimer > 0 && isBoss ? 0.35 : 1) *
        (e.evilEyeFrozen && isBoss ? 0.4 : 1) *
        reflexMult;
      const moveDt = dt * (stunned ? 0 : slowMult);

      // Track D: Plaguebearer DoT + contagion spread + fleeing
      if (e.plagueTimer > 0) {
        e.plagueTimer = Math.max(0, e.plagueTimer - dt);
        this.damageEnemy(e, 26 * dt, 'poison', 0, 0, true);
        if (e.hp <= 0) continue;
        // Spread to nearby un-infected enemies under 180 max HP
        for (const o of this.enemies) {
          if (o.id === e.id || o.plagueTimer > 0 || o.maxHp >= 180 || o.tags.includes('boss')) continue;
          if (distSq(e.x, e.y, o.x, o.y) <= 52 * 52) {
            o.plagueTimer = 6.0;
          }
        }
      }

      if (!stunned) {
        if (
          (p.energizerTimer > 0 && !isBoss && e.maxHp < 400 && e.speed > 0) ||
          (e.plagueTimer > 0 && !isBoss && e.speed > 0)
        ) {
          // Flee from player!
          const fx = e.x - p.x;
          const fy = e.y - p.y;
          const fd = Math.hypot(fx, fy) || 1;
          e.vx += ((fx / fd) * e.speed * 1.1 - e.vx) * Math.min(1, moveDt * 6);
          e.vy += ((fy / fd) * e.speed * 1.1 - e.vy) * Math.min(1, moveDt * 6);
        } else {
          this.updateEnemyAi(e, moveDt);
        }
      } else {
        e.vx *= 0.82;
        e.vy *= 0.82;
      }

      // Apply knockback & velocity
      const velScale = (e.slowTimer > 0 ? 0.55 : 1) * (frozen ? 0 : reflexMult);
      e.x = clamp(e.x + e.vx * dt * velScale, ARENA_MARGIN + e.radius, WORLD_W - ARENA_MARGIN - e.radius);
      e.y = clamp(e.y + e.vy * dt * velScale, ARENA_MARGIN + e.radius, WORLD_H - ARENA_MARGIN - e.radius);

      // Soft separation between enemies using spatial grid so hordes read cleanly
      if (e.speed > 0 && !e.tags.includes('boss')) {
        const neighbors = this.queryEnemiesInCircle(e.x, e.y, e.radius + 26, this.sepQueryScratch);
        for (let j = 0; j < neighbors.length; j++) {
          const o = neighbors[j]!;
          if (o.id === e.id) continue;
          const minD = e.radius + o.radius;
          const dx = e.x - o.x;
          const dy = e.y - o.y;
          const d2 = dx * dx + dy * dy;
          if (d2 > 0.01 && d2 < minD * minD) {
            // Classic Robotron: marching Grunts trample & neutralize Electrodes!
            if (e.type === 'grunt' && o.type === 'electrode' && o.hp > 0) {
              o.hp = 0;
              const oIdx = this.enemies.indexOf(o);
              if (oIdx >= 0) {
                this.enemies.splice(oIdx, 1);
                if (oIdx < i) i--;
              }
              this.spawnShockwave(o.x, o.y, 28, 0.016, '#ffde59', false);
              continue;
            }
            const d = Math.sqrt(d2);
            const push = (minD - d) * 0.35;
            const nx = dx / d;
            const ny = dy / d;
            e.x += nx * push;
            e.y += ny * push;
            if (o.speed > 0 && !o.tags.includes('boss')) {
              o.x -= nx * push;
              o.y -= ny * push;
            }
          }
        }
      }

      // Contact damage with player (or Energizer chomp!)
      const hitR = e.radius + p.radius - 2;
      if (distSq(e.x, e.y, p.x, p.y) <= hitR * hitR) {
        if (p.energizerTimer > 0 && !e.tags.includes('boss')) {
          if (e.maxHp < 400) {
            const pts = e.score * 2;
            p.score += pts;
            this.grantXp(e.xp * 2);
            this.emit({ type: 'energizer_eat', x: e.x, y: e.y, points: pts });
            this.killEnemy(e, 'lightning');
          }
          continue;
        }
        if (p.freezeTimer > 0 && !e.tags.includes('boss')) {
          continue; // Frozen enemies cannot bite you
        }
        // Track D: Plaguebearer contact infection
        if (this.perkLevel('plaguebearer') > 0 && !e.tags.includes('boss') && e.maxHp < 180) {
          e.plagueTimer = Math.max(e.plagueTimer, 6.0);
        }
        // Track D: Mr. Melee counter-blast
        if (this.perkLevel('mr_melee') > 0) {
          const dx = e.x - p.x;
          const dy = e.y - p.y;
          const d = Math.hypot(dx, dy) || 1;
          this.damageEnemy(
            e,
            30 * this.perkLevel('mr_melee'),
            'lightning',
            (dx / d) * 240,
            (dy / d) * 240
          );
          if (e.hp <= 0) continue;
        }
        // Veins of Poison: unshielded melee attackers get poisoned (bio only; boosted by Toxic Avenger)
        if (p.shield <= 0 && this.perkLevel('veins_of_poison') > 0 && e.hp > 0 && canBePoisoned(e.tags)) {
          e.poisonTimer = Math.max(e.poisonTimer, 5.5);
          const stacks = this.perkLevel('toxic_avenger') > 0 ? 4 : 2;
          e.poisonStacks = Math.min(5, e.poisonStacks + stacks);
        }
        this.hurtPlayer(e.damage, e.type, true);
        if (e.type === 'electrode') {
          this.killEnemy(e, 'fire');
          continue;
        }
      }
    }
  }

  private updateEnemyAi(e: EnemyState, dt: number): void {
    const p = this.player;
    const dx = p.x - e.x;
    const dy = p.y - e.y;
    const dist = Math.hypot(dx, dy) || 1;
    const nx = dx / dist;
    const ny = dy / dist;

    switch (e.type) {
      case 'electrode': {
        e.vx = 0;
        e.vy = 0;
        break;
      }
      case 'nest': {
        e.vx = 0;
        e.vy = 0;
        e.specialTimer -= dt;
        if (e.specialTimer <= 0 && this.enemies.length < MAX_ENEMIES - 6) {
          e.specialTimer = 4.5;
          this.spawnEnemy('swarmer', 'any', e.x + this.rng.range(-24, 24), e.y + this.rng.range(-24, 24));
        }
        break;
      }
      case 'brain': {
        // Already carrying a survivor: hover slowly while mutating them into a Prog
        if (e.carryingSurvivorId !== null) {
          e.vx += (-nx * e.speed * 0.45 - e.vx) * Math.min(1, dt * 5);
          e.vy += (-ny * e.speed * 0.45 - e.vy) * Math.min(1, dt * 5);
          break;
        }
        // Periodically fire shootable zigzag Cruise Missiles
        e.fireTimer -= dt;
        if (e.fireTimer <= 0) {
          e.fireTimer = 3.6;
          const aim = Math.atan2(dy, dx);
          this.spawnProjectile({
            owner: 'enemy',
            enemySource: 'brain',
            damageType: 'laser',
            x: e.x + Math.cos(aim) * (e.radius + 6),
            y: e.y + Math.sin(aim) * (e.radius + 6),
            vx: Math.cos(aim) * 175,
            vy: Math.sin(aim) * 175,
            radius: 6,
            damage: 14,
            life: 3.8,
            maxLife: 3.8,
            pierce: 0,
            bounces: 0,
            knockback: 0,
            hitIds: [],
            color: '#ff2a6d',
            size: 6,
            homing: true,
            isCruiseMissile: true,
          });
        }
        // Seek nearest free survivor to pick up and mutate into a Prog!
        let targetSurvivor: SurvivorState | null = null;
        let bestS = Infinity;
        for (const s of this.survivors) {
          if (s.capturedByEnemyId !== null || s.freeGraceTimer > 0) continue;
          const d2 = distSq(e.x, e.y, s.x, s.y);
          if (d2 < bestS) {
            bestS = d2;
            targetSurvivor = s;
          }
        }
        if (targetSurvivor) {
          const sdx = targetSurvivor.x - e.x;
          const sdy = targetSurvivor.y - e.y;
          const sd = Math.hypot(sdx, sdy) || 1;
          e.vx += ((sdx / sd) * e.speed * 1.25 - e.vx) * Math.min(1, dt * 6);
          e.vy += ((sdy / sd) * e.speed * 1.25 - e.vy) * Math.min(1, dt * 6);
          if (sd < e.radius + targetSurvivor.radius + 6) {
            e.carryingSurvivorId = targetSurvivor.id;
            targetSurvivor.capturedByEnemyId = e.id;
            targetSurvivor.captureTimer = 0;
            this.emit({
              type: 'abduct_start',
              x: targetSurvivor.x,
              y: targetSurvivor.y,
              kind: targetSurvivor.kind,
              byBrain: true,
            });
          }
        } else {
          e.vx += (nx * e.speed - e.vx) * Math.min(1, dt * 5);
          e.vy += (ny * e.speed - e.vy) * Math.min(1, dt * 5);
        }
        break;
      }
      case 'spheroid':
      case 'quark': {
        // Perimeter mothership orbit around arena center, manufacturing Enforcers / Tanks
        const cx = e.x - WORLD_W * 0.5;
        const cy = e.y - WORLD_H * 0.5;
        const cd = Math.hypot(cx, cy) || 1;
        const rnx = cx / cd;
        const rny = cy / cd;
        const wantR = e.type === 'spheroid' ? 370 : 340;
        const radialPush = cd < wantR - 35 ? 1 : cd > wantR + 35 ? -1 : 0;
        const tx = -rny * 0.9 + rnx * radialPush * 0.55 - nx * 0.25;
        const ty = rnx * 0.9 + rny * radialPush * 0.55 - ny * 0.25;
        const td = Math.hypot(tx, ty) || 1;
        e.vx += ((tx / td) * e.speed - e.vx) * Math.min(1, dt * 4);
        e.vy += ((ty / td) * e.speed - e.vy) * Math.min(1, dt * 4);

        const maxSpawns = e.type === 'spheroid' ? 3 : 2;
        e.specialTimer -= dt;
        if (e.specialTimer <= 0 && e.bossPhase < maxSpawns && this.enemies.length < MAX_ENEMIES - 4) {
          e.specialTimer = e.type === 'spheroid' ? 4.6 : 5.4;
          e.bossPhase++;
          const childType: EnemyId = e.type === 'spheroid' ? 'enforcer' : 'tank';
          this.spawnEnemy(childType, 'any', e.x + this.rng.range(-18, 18), e.y + this.rng.range(-18, 18));
          this.spawnShockwave(e.x, e.y, e.type === 'spheroid' ? 48 : 54, 0.02, e.type === 'spheroid' ? '#ff2a6d' : '#22f3ff', false);
        }
        break;
      }
      case 'tank': {
        const desiredDist = 200;
        let tvx = 0;
        let tvy = 0;
        if (dist > desiredDist + 40) {
          tvx = nx * e.speed;
          tvy = ny * e.speed;
        } else if (dist < desiredDist - 40) {
          tvx = -nx * e.speed * 0.75;
          tvy = -ny * e.speed * 0.75;
        } else {
          tvx = -ny * e.speed * 0.85;
          tvy = nx * e.speed * 0.85;
        }
        e.vx += (tvx - e.vx) * Math.min(1, dt * 5);
        e.vy += (tvy - e.vy) * Math.min(1, dt * 5);

        e.fireTimer -= dt;
        if (e.fireTimer <= 0) {
          e.fireTimer = 2.1;
          const aim = Math.atan2(dy, dx) + this.rng.range(-0.12, 0.12);
          this.spawnProjectile({
            owner: 'enemy',
            enemySource: 'tank',
            damageType: 'fire',
            x: e.x + Math.cos(aim) * (e.radius + 6),
            y: e.y + Math.sin(aim) * (e.radius + 6),
            vx: Math.cos(aim) * 300,
            vy: Math.sin(aim) * 300,
            radius: 5.5,
            damage: 14,
            life: 3.4,
            maxLife: 3.4,
            pierce: 0,
            bounces: 2,
            knockback: 0,
            hitIds: [],
            color: '#fb923c',
            size: 5.5,
          });
        }
        break;
      }
      case 'spitter':
      case 'enforcer': {
        const desiredDist = e.type === 'spitter' ? 240 : 210;
        let tvx = 0;
        let tvy = 0;
        if (dist > desiredDist + 40) {
          tvx = nx * e.speed;
          tvy = ny * e.speed;
        } else if (dist < desiredDist - 55) {
          tvx = -nx * e.speed * 0.7;
          tvy = -ny * e.speed * 0.7;
        } else {
          tvx = -ny * e.speed * 0.65;
          tvy = nx * e.speed * 0.65;
        }
        e.vx += (tvx - e.vx) * Math.min(1, dt * 5);
        e.vy += (tvy - e.vy) * Math.min(1, dt * 5);

        e.fireTimer -= dt;
        if (e.fireTimer <= 0) {
          e.fireTimer = e.type === 'enforcer' ? 1.85 : 2.2;
          const aim = Math.atan2(dy, dx);
          const count = e.type === 'enforcer' ? 2 : 1;
          for (let k = 0; k < count; k++) {
            const spread = count === 2 ? (k === 0 ? -0.14 : 0.14) : 0;
            this.spawnProjectile({
              owner: 'enemy',
              enemySource: e.type,
              damageType: e.type === 'enforcer' ? 'laser' : 'acid',
              x: e.x + Math.cos(aim + spread) * (e.radius + 6),
              y: e.y + Math.sin(aim + spread) * (e.radius + 6),
              vx: Math.cos(aim + spread) * (e.type === 'enforcer' ? 245 : 195),
              vy: Math.sin(aim + spread) * (e.type === 'enforcer' ? 245 : 195),
              radius: 5.5,
              damage: e.type === 'enforcer' ? 11 : 9,
              life: e.type === 'enforcer' ? 2.6 : 2.2,
              maxLife: e.type === 'enforcer' ? 2.6 : 2.2,
              pierce: 0,
              bounces: e.type === 'enforcer' ? 1 : 0,
              knockback: 0,
              hitIds: [],
              color: e.type === 'enforcer' ? '#38bdf8' : '#a3e635',
              size: 5.5,
            });
          }
        }
        break;
      }
      case 'stalker': {
        if (e.dashTimer > 0) {
          e.dashTimer -= dt;
          e.vx = e.dashVx;
          e.vy = e.dashVy;
        } else if (e.telegraphTimer > 0) {
          e.telegraphTimer -= dt;
          e.vx *= 0.85;
          e.vy *= 0.85;
          if (e.telegraphTimer <= 0) {
            e.dashTimer = 0.34;
            e.dashVx = Math.cos(e.telegraphAngle) * 330;
            e.dashVy = Math.sin(e.telegraphAngle) * 330;
          }
        } else {
          e.vx += (nx * e.speed - e.vx) * Math.min(1, dt * 6);
          e.vy += (ny * e.speed - e.vy) * Math.min(1, dt * 6);
          e.specialTimer -= dt;
          if (e.specialTimer <= 0 && dist < 310) {
            e.specialTimer = 2.8;
            e.telegraphTimer = 0.48;
            e.telegraphAngle = Math.atan2(dy, dx);
          }
        }
        break;
      }
      case 'spiker': {
        e.animPhase += dt * 8;
        const tvx = nx * e.speed * 1.05;
        const tvy = ny * e.speed * 1.05;
        e.vx += (tvx - e.vx) * Math.min(1, dt * 6);
        e.vy += (tvy - e.vy) * Math.min(1, dt * 6);
        break;
      }
      case 'mandelbrot': {
        const weave = Math.sin(this.time * 3.2 + e.id) * 0.55;
        const tvx = (nx - ny * weave) * e.speed;
        const tvy = (ny + nx * weave) * e.speed;
        e.vx += (tvx - e.vx) * Math.min(1, dt * 5);
        e.vy += (tvy - e.vy) * Math.min(1, dt * 5);
        e.fireTimer = Math.max(0, e.fireTimer - dt);
        break;
      }
      case 'baiter': {
        const weave = Math.sin(this.time * 5.5 + e.id) * 0.45;
        const tvx = (nx - ny * weave) * e.speed;
        const tvy = (ny + nx * weave) * e.speed;
        e.vx += (tvx - e.vx) * Math.min(1, dt * 7);
        e.vy += (tvy - e.vy) * Math.min(1, dt * 7);
        e.fireTimer -= dt;
        if (e.fireTimer <= 0) {
          e.fireTimer = 1.65;
          const aim = Math.atan2(dy, dx);
          this.spawnProjectile({
            owner: 'enemy',
            enemySource: 'baiter',
            damageType: 'laser',
            x: e.x + Math.cos(aim) * (e.radius + 6),
            y: e.y + Math.sin(aim) * (e.radius + 6),
            vx: Math.cos(aim) * 285,
            vy: Math.sin(aim) * 285,
            radius: 5,
            damage: 10,
            life: 2.0,
            maxLife: 2.0,
            pierce: 0,
            bounces: 0,
            knockback: 0,
            hitIds: [],
            color: '#ff2a6d',
            size: 5,
          });
        }
        break;
      }
      case 'boss_overseer': {
        this.updateOverseerBoss(e, dt, nx, ny, dx, dy);
        break;
      }
      case 'boss_omegatron': {
        this.updateOmegatronBoss(e, dt, nx, ny, dx, dy);
        break;
      }
      default: {
        // Grunts opportunistically pick up nearby humans/llamas and drag them toward the nearest arena wall
        if (e.type === 'grunt') {
          if (e.carryingSurvivorId !== null) {
            const dLeft = e.x;
            const dRight = WORLD_W - e.x;
            const dTop = e.y;
            const dBottom = WORLD_H - e.y;
            const minEdge = Math.min(dLeft, dRight, dTop, dBottom);
            let ex = 0;
            let ey = 0;
            if (minEdge === dLeft) ex = -1;
            else if (minEdge === dRight) ex = 1;
            else if (minEdge === dTop) ey = -1;
            else ey = 1;
            const carrySpd = e.speed * 0.9;
            e.vx += (ex * carrySpd - e.vx) * Math.min(1, dt * 6);
            e.vy += (ey * carrySpd - e.vy) * Math.min(1, dt * 6);
            break;
          }

          const grabRange = this.levelNumber === 1 ? 185 : 245;
          let targetSurvivor: SurvivorState | null = null;
          let bestS = grabRange * grabRange;
          for (const s of this.survivors) {
            if (s.capturedByEnemyId !== null || s.freeGraceTimer > 0) continue;
            const d2 = distSq(e.x, e.y, s.x, s.y);
            if (d2 < bestS) {
              bestS = d2;
              targetSurvivor = s;
            }
          }
          if (targetSurvivor) {
            const sdx = targetSurvivor.x - e.x;
            const sdy = targetSurvivor.y - e.y;
            const sd = Math.hypot(sdx, sdy) || 1;
            e.vx += ((sdx / sd) * e.speed * 1.12 - e.vx) * Math.min(1, dt * 6);
            e.vy += ((sdy / sd) * e.speed * 1.12 - e.vy) * Math.min(1, dt * 6);
            if (sd < e.radius + targetSurvivor.radius + 6) {
              e.carryingSurvivorId = targetSurvivor.id;
              targetSurvivor.capturedByEnemyId = e.id;
              targetSurvivor.captureTimer = 0;
              this.emit({
                type: 'abduct_start',
                x: targetSurvivor.x,
                y: targetSurvivor.y,
                kind: targetSurvivor.kind,
                byBrain: false,
              });
            }
            break;
          }
        }

        // Track A: Crimsonland-inspired 85% flanking "curl-in" steering
        let targetX = p.x;
        let targetY = p.y;
        if (dist > 45 && dist < 640) {
          targetX = p.x + Math.cos(e.flankBearing) * dist * 0.72;
          targetY = p.y + Math.sin(e.flankBearing) * dist * 0.72;
        }
        const fdx = targetX - e.x;
        const fdy = targetY - e.y;
        const fd = Math.hypot(fdx, fdy) || 1;
        const marchBoost = e.type === 'grunt' ? 1 + Math.min(0.45, this.levelTime * 0.012) : 1;
        e.vx += ((fdx / fd) * e.speed * marchBoost - e.vx) * Math.min(1, dt * 6);
        e.vy += ((fdy / fd) * e.speed * marchBoost - e.vy) * Math.min(1, dt * 6);
        break;
      }
    }
  }

  private updateOverseerBoss(e: EnemyState, dt: number, nx: number, ny: number, dx: number, dy: number): void {
    const hpPct = e.hp / e.maxHp;
    e.bossPhase = hpPct < 0.5 ? 2 : 1;

    // Gentle hover orbit toward mid-distance
    const orbitX = -ny * 45;
    const orbitY = nx * 45;
    e.vx += (nx * e.speed * 0.72 + orbitX - e.vx) * Math.min(1, dt * 3);
    e.vy += (ny * e.speed * 0.72 + orbitY - e.vy) * Math.min(1, dt * 3);

    // Radial plasma ring
    e.fireTimer -= dt;
    if (e.fireTimer <= 0) {
      e.fireTimer = e.bossPhase === 2 ? 1.9 : 2.5;
      const count = e.bossPhase === 2 ? 12 : 8;
      const offset = e.age * 0.6;
      for (let k = 0; k < count; k++) {
        const a = offset + (k / count) * Math.PI * 2;
        this.spawnProjectile({
          owner: 'enemy',
          enemySource: 'boss_overseer',
          damageType: 'laser',
          x: e.x + Math.cos(a) * (e.radius + 6),
          y: e.y + Math.sin(a) * (e.radius + 6),
          vx: Math.cos(a) * 185,
          vy: Math.sin(a) * 185,
          radius: 6,
          damage: 11,
          life: 4.5,
          maxLife: 4.5,
          pierce: 0,
          bounces: 0,
          knockback: 0,
          hitIds: [],
          color: '#ff2a6d',
          size: 6,
        });
      }
    }

    // Telegraphed sweeping burst aimed at player
    e.specialTimer -= dt;
    if (e.telegraphTimer > 0) {
      e.telegraphTimer -= dt;
      if (e.telegraphTimer <= 0) {
        const a = e.telegraphAngle;
        for (let s = -1; s <= 1; s++) {
          const sa = a + s * 0.16;
          this.spawnProjectile({
            owner: 'enemy',
            enemySource: 'boss_overseer',
            damageType: 'emp',
            x: e.x + Math.cos(sa) * e.radius,
            y: e.y + Math.sin(sa) * e.radius,
            vx: Math.cos(sa) * 275,
            vy: Math.sin(sa) * 275,
            radius: 7,
            damage: 13,
            life: 3.5,
            maxLife: 3.5,
            pierce: 0,
            bounces: 0,
            knockback: 0,
            hitIds: [],
            color: '#22f3ff',
            size: 7,
          });
        }
      }
    } else if (e.specialTimer <= 0) {
      e.specialTimer = e.bossPhase === 2 ? 4.4 : 5.6;
      e.telegraphTimer = 0.72;
      e.telegraphAngle = Math.atan2(dy, dx);
    }
  }

  private updateOmegatronBoss(e: EnemyState, dt: number, nx: number, ny: number, dx: number, dy: number): void {
    const hpPct = e.hp / e.maxHp;
    e.bossPhase = hpPct < 0.35 ? 3 : hpPct < 0.7 ? 2 : 1;

    if (e.dashTimer > 0) {
      e.dashTimer -= dt;
      e.vx = e.dashVx;
      e.vy = e.dashVy;
    } else if (e.telegraphTimer > 0) {
      e.telegraphTimer -= dt;
      e.vx *= 0.85;
      e.vy *= 0.85;
      if (e.telegraphTimer <= 0) {
        e.dashTimer = 0.55;
        e.dashVx = Math.cos(e.telegraphAngle) * 255;
        e.dashVy = Math.sin(e.telegraphAngle) * 255;
      }
    } else {
      e.vx += (nx * e.speed * 0.75 - e.vx) * Math.min(1, dt * 3);
      e.vy += (ny * e.speed * 0.75 - e.vy) * Math.min(1, dt * 3);
    }

    // Rotating bullet curtain
    e.fireTimer -= dt;
    if (e.fireTimer <= 0) {
      e.fireTimer = e.bossPhase === 3 ? 0.52 : e.bossPhase === 2 ? 0.72 : 1.05;
      const arms = e.bossPhase === 3 ? 6 : 4;
      const spin = e.age * 1.35;
      for (let k = 0; k < arms; k++) {
        const a = spin + (k / arms) * Math.PI * 2;
        this.spawnProjectile({
          owner: 'enemy',
          enemySource: 'boss_omegatron',
          damageType: 'fire',
          x: e.x + Math.cos(a) * (e.radius + 6),
          y: e.y + Math.sin(a) * (e.radius + 6),
          vx: Math.cos(a) * 185,
          vy: Math.sin(a) * 185,
          radius: 6,
          damage: 12,
          life: 4.5,
          maxLife: 4.5,
          pierce: 0,
          bounces: 0,
          knockback: 0,
          hitIds: [],
          color: e.bossPhase === 3 ? '#ff2a6d' : '#ff9f1c',
          size: 6,
        });
      }
    }

    // Charge rush or drone wave
    e.specialTimer -= dt;
    if (e.specialTimer <= 0) {
      e.specialTimer = e.bossPhase === 3 ? 4.8 : 6.2;
      if (this.rng.chance(0.55)) {
        e.telegraphTimer = 0.7;
        e.telegraphAngle = Math.atan2(dy, dx);
      } else if (this.enemies.length < 18) {
        this.spawnEnemy('swarmer', 'sides');
        this.spawnEnemy('swarmer', 'sides');
      }
    }
  }

  private triggerPlayerDeath(source: DamageSource, allowFinalRevenge: boolean): void {
    const p = this.player;
    if (this.phase === 'game_over') return;

    // Final Revenge: on melee death, detonate a massive 512px blast
    if (allowFinalRevenge && this.perkLevel('final_revenge') > 0) {
      const radius = 512;
      this.spawnShockwave(p.x, p.y, radius, 0.08, '#ff6a1a', true);
      this.emit({ type: 'explosion', x: p.x, y: p.y, radius, damageType: 'fire' });
      for (const e of [...this.enemies]) {
        if (e.hp <= 0) continue;
        const d = Math.hypot(e.x - p.x, e.y - p.y);
        if (d <= radius + e.radius) {
          const dmg = Math.max(25, (radius - d) * 4.5);
          if (dmg >= e.hp) {
            p.score += e.score;
            this.vaporizeEnemy(e, true);
          } else {
            e.hp -= dmg;
          }
        }
      }
    }

    p.hp = 0;
    this.phase = 'game_over';
    this.telemetry.outcome = 'game_over';
    this.telemetry.score = p.score;
    this.currentLevelStats.cleared = false;
    this.currentLevelStats.endHpPct = 0;
    this.currentLevelStats.killedBy = source;
    this.telemetry.levels.push({ ...this.currentLevelStats });
    this.emit({ type: 'game_over', score: p.score, level: this.levelNumber });
  }

  private hurtPlayer(rawAmount: number, source: DamageSource, isMelee = false): void {
    const p = this.player;
    if (this.phase === 'level_clear') return; // the sector is already won
    if (p.invulnTimer > 0 || p.hp <= 0 || p.deathClockTimer > 0) return;

    if (isMelee) {
      const dodgeChance =
        this.perkLevel('ninja') > 0 ? 1 / 3 : this.perkLevel('dodger') > 0 ? 1 / 5 : 0;
      if (dodgeChance > 0 && this.rng.chance(dodgeChance)) {
        p.invulnTimer = 0.22;
        this.emit({ type: 'pickup', x: p.x, y: p.y, kind: 'powerup', label: 'DODGE!', color: '#80ed99' });
        return;
      }
      if (this.perkLevel('highlander') > 0) {
        if (this.rng.chance(0.1)) {
          this.triggerPlayerDeath(source, true);
        } else {
          p.invulnTimer = 0.45;
        }
        return;
      }
    }

    const reloadMult =
      this.getActiveSlot().reloadTimer > 0 && this.perkLevel('tough_reloader') > 0 ? 0.5 : 1;
    const dmg = Math.max(
      1,
      Math.round(rawAmount * reloadMult * Math.pow(0.82, this.perkLevel('thick_skinned')))
    );
    let shielded = false;
    let remaining = dmg;
    if (p.shield > 0) {
      shielded = true;
      const absorbed = Math.min(p.shield, remaining);
      p.shield -= absorbed;
      remaining -= absorbed;
    }

    p.hp = Math.max(0, p.hp - remaining);
    p.invulnTimer = 0.65;
    p.hitFlash = 0.22;
    if (this.perkLevel('sharpshooter') === 0 && this.perkLevel('unstoppable') === 0) {
      p.spreadBloom = Math.min(0.34, p.spreadBloom + 0.06);
    }

    this.currentLevelStats.damageTaken += dmg;
    this.telemetry.damageTakenByEnemy[source] = (this.telemetry.damageTakenByEnemy[source] ?? 0) + dmg;
    this.emit({ type: 'player_hurt', x: p.x, y: p.y, amount: dmg, shielded, source });

    // Ion Nova perk discharges EMP shockwave on taking damage
    if (this.perkLevel('ion_nova') > 0 && p.ionNovaCooldown <= 0) {
      p.ionNovaCooldown = 2.5;
      this.triggerEmpExplosion(p.x, p.y, 160 + this.perkLevel('ion_nova') * 45, 55);
    }

    if (p.hp <= 0) {
      this.triggerPlayerDeath(source, isMelee);
    }
  }

  private updatePickups(dt: number, input?: InputFrame): void {
    const p = this.player;
    p.nearbyWeaponPickupId = null;
    const magnetRadius = 115 + this.perkLevel('bonus_magnet') * 85;
    const magnetR2 = magnetRadius * magnetRadius;

    // Telekinetic: hold aim over XP or powerup for 0.55s to snatch from afar
    if (this.perkLevel('telekinetic') > 0) {
      let aimedPkIdx = -1;
      let bestDist = Infinity;
      const hasWorldAim = input?.aimWorldX !== undefined && input?.aimWorldY !== undefined;
      const ax = Math.cos(p.aimAngle);
      const ay = Math.sin(p.aimAngle);
      for (let i = 0; i < this.pickups.length; i++) {
        const pk = this.pickups[i]!;
        if (pk.kind !== 'xp' && pk.kind !== 'powerup') continue;
        if (hasWorldAim) {
          const d = Math.hypot(pk.x - input!.aimWorldX!, pk.y - input!.aimWorldY!);
          if (d <= 44 && d < bestDist) {
            bestDist = d;
            aimedPkIdx = i;
          }
        } else {
          const ex = pk.x - p.x;
          const ey = pk.y - p.y;
          const proj = ex * ax + ey * ay;
          if (proj < 10 || proj > 420) continue;
          const perp = Math.abs(ex * -ay + ey * ax);
          if (perp <= 32 && perp < bestDist) {
            bestDist = perp;
            aimedPkIdx = i;
          }
        }
      }
      if (aimedPkIdx >= 0) {
        const targetPk = this.pickups[aimedPkIdx]!;
        if (p.telekineticTargetId === targetPk.id) {
          p.telekineticTimer += dt;
        } else {
          p.telekineticTargetId = targetPk.id;
          p.telekineticTimer = dt;
        }
        if (p.telekineticTimer >= 0.55) {
          p.telekineticTargetId = null;
          p.telekineticTimer = 0;
          this.pickups.splice(aimedPkIdx, 1);
          if (targetPk.kind === 'xp') {
            this.grantXp(targetPk.xpValue ?? 10);
          } else if (targetPk.kind === 'powerup' && targetPk.powerupId) {
            this.collectPowerup(targetPk.powerupId, targetPk.x, targetPk.y);
          }
        }
      } else {
        p.telekineticTargetId = null;
        p.telekineticTimer = 0;
      }
    } else {
      p.telekineticTargetId = null;
      p.telekineticTimer = 0;
    }

    // Always remove a pickup before applying its effect: the effect can kill enemies, whose drops
    // evict old gems at MAX_PICKUPS and shift every index after them.
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i]!;
      pk.bobPhase += dt * 4.2;
      pk.life -= dt;
      if (pk.pickupDelay > 0) pk.pickupDelay = Math.max(0, pk.pickupDelay - dt);

      pk.x = clamp(pk.x + pk.vx * dt, 36, WORLD_W - 36);
      pk.y = clamp(pk.y + pk.vy * dt, 36, WORLD_H - 36);
      pk.vx *= Math.pow(0.06, dt);
      pk.vy *= Math.pow(0.06, dt);

      // Volatile Toss dropped weapon grenade countdown / detonation
      if (pk.volatileTimer !== undefined) {
        pk.volatileTimer -= dt;
        let hitEnemy = false;
        for (const e of this.enemies) {
          if (distSq(pk.x, pk.y, e.x, e.y) <= (pk.radius + e.radius + 10) * (pk.radius + e.radius + 10)) {
            hitEnemy = true;
            break;
          }
        }
        if (pk.volatileTimer <= 0 || hitEnemy) {
          this.pickups.splice(i, 1);
          this.detonateVolatileWeapon(pk);
          continue;
        }
      }

      if (pk.life <= 0) {
        this.pickups.splice(i, 1);
        continue;
      }

      // Magnet pull for XP & powerups
      if (pk.kind === 'xp' || (pk.kind === 'powerup' && this.perkLevel('bonus_magnet') > 0)) {
        const d2 = distSq(pk.x, pk.y, p.x, p.y);
        if (d2 < magnetR2 && d2 > 1) {
          const d = Math.sqrt(d2);
          const pull = pk.kind === 'xp' ? 390 : 220;
          pk.x += ((p.x - pk.x) / d) * pull * dt;
          pk.y += ((p.y - pk.y) / d) * pull * dt;
        }
      }

      const touchR = p.radius + pk.radius + 4;
      const d2 = distSq(pk.x, pk.y, p.x, p.y);

      if (pk.kind === 'xp' && d2 <= touchR * touchR) {
        this.pickups.splice(i, 1);
        this.grantXp(pk.xpValue ?? 10);
        continue;
      }

      if (pk.kind === 'powerup' && pk.powerupId && d2 <= touchR * touchR) {
        this.pickups.splice(i, 1);
        this.collectPowerup(pk.powerupId, pk.x, pk.y);
        continue;
      }

      if (pk.kind === 'weapon' && pk.weaponId && pk.pickupDelay <= 0 && !this.pistolOnly) {
        const interactR = p.radius + pk.radius + 22;
        if (d2 <= touchR * touchR) {
          const collected = this.tryCollectWeapon(pk.weaponId, pk.clip);
          if (collected) {
            this.pickups.splice(i, 1);
            continue;
          }
          p.nearbyWeaponPickupId = pk.id;
        } else if (d2 <= interactR * interactR && p.nearbyWeaponPickupId === null) {
          // Only offer a swap when all slots are full and it isn't a gun we already carry
          if (p.slots.every((s) => s !== null && s.weaponId !== pk.weaponId)) {
            p.nearbyWeaponPickupId = pk.id;
          }
        }
      }
    }
  }

  private detonateVolatileWeapon(pk: PickupState): void {
    const def = WEAPON_DEFS[pk.weaponId ?? 'pulse_pistol'];
    const radius = 128 + this.perkLevel('volatile_toss') * 32;
    const dmg = 135 * this.perkLevel('volatile_toss') * this.getGlobalDamageMult();
    this.spawnShockwave(pk.x, pk.y, radius, 0.045, def.color, def.damageType === 'emp');
    this.emit({ type: 'explosion', x: pk.x, y: pk.y, radius, damageType: def.damageType });
    const r2 = radius * radius;
    const nearby = this.acquireAoeScratch();
    try {
      this.queryEnemiesInCircle(pk.x, pk.y, radius + 48, nearby);
      for (let i = 0; i < nearby.length; i++) {
        const e = nearby[i]!;
        if (e.hp <= 0) continue;
        if (distSq(pk.x, pk.y, e.x, e.y) <= r2 + e.radius * e.radius) {
          this.damageEnemy(e, dmg, def.damageType, 0, 0);
        }
      }
    } finally {
      this.releaseAoeScratch(nearby);
    }
    if (def.damageType === 'fire' || def.damageType === 'acid' || def.damageType === 'poison' || def.damageType === 'timeslow') {
      this.spawnHazard(def.damageType, pk.x, pk.y, radius * 0.65, 4.0, 28, 'player');
    }
  }

  private tryCollectWeapon(weaponId: WeaponId, clip?: number): boolean {
    const p = this.player;
    // Duplicate weapon refills clip & boosts score slightly
    const existing = p.slots.find((s) => s && s.weaponId === weaponId);
    if (existing) {
      existing.clip = existing.maxClip;
      existing.reloadTimer = 0;
      p.score += 50;
      this.emit({
        type: 'pickup',
        x: p.x,
        y: p.y,
        kind: 'weapon',
        label: `${WEAPON_DEFS[weaponId].shortName} AMMO`,
        color: WEAPON_DEFS[weaponId].color,
      });
      return true;
    }

    // Empty slot takes the weapon automatically
    const emptyIdx = p.slots.findIndex((s) => s === null);
    if (emptyIdx >= 0) {
      const slot = this.makeWeaponSlot(weaponId);
      this.restoreClip(slot, clip);
      p.slots[emptyIdx] = slot;
      // Auto-equip if upgrade over pulse_pistol
      if (WEAPON_DEFS[weaponId].tier > WEAPON_DEFS[this.getActiveSlot().weaponId].tier) {
        p.activeSlot = emptyIdx;
      }
      this.telemetry.weaponsPicked[weaponId] = (this.telemetry.weaponsPicked[weaponId] ?? 0) + 1;
      this.emit({
        type: 'pickup',
        x: p.x,
        y: p.y,
        kind: 'weapon',
        label: WEAPON_DEFS[weaponId].shortName,
        color: WEAPON_DEFS[weaponId].color,
      });
      return true;
    }

    return false;
  }

  public collectPowerup(id: PowerupId, x: number, y: number): void {
    const p = this.player;
    const durMult =
      (1 + this.perkLevel('bonus_magnet') * 0.3) *
      (1 + this.perkLevel('bonus_economist') * 0.5);
    const stackTimer = (cur: number, add: number): number => Math.min(25, cur + add * durMult);

    switch (id) {
      case 'medkit':
        p.hp = Math.min(p.maxHp, p.hp + Math.round(p.maxHp * 0.32));
        this.emit({ type: 'pickup', x, y, kind: 'powerup', label: '+MEDKIT', color: '#4ade80' });
        break;
      case 'overdrive':
        p.overdriveTimer = stackTimer(p.overdriveTimer, 8.5);
        this.emit({ type: 'pickup', x, y, kind: 'powerup', label: 'OVERDRIVE!', color: '#facc15' });
        break;
      case 'shield':
        p.shield = p.maxShield;
        this.emit({ type: 'pickup', x, y, kind: 'powerup', label: '+SHIELD', color: '#38bdf8' });
        break;
      case 'fire_bullets': {
        p.fireBulletsTimer = stackTimer(p.fireBulletsTimer, 7.5);
        const active = this.getActiveSlot();
        active.clip = active.maxClip;
        active.reloadTimer = 0;
        this.emit({ type: 'pickup', x, y, kind: 'powerup', label: 'FIRE BULLETS!', color: '#ff6a1a' });
        break;
      }
      case 'double_xp':
        p.doubleXpTimer = stackTimer(p.doubleXpTimer, 10);
        this.emit({ type: 'pickup', x, y, kind: 'powerup', label: '2X XP!', color: '#c084fc' });
        break;
      case 'emp_nuke':
        this.triggerEmpExplosion(p.x, p.y, 440, 115);
        this.emit({ type: 'pickup', x, y, kind: 'powerup', label: 'EMP NOVA!', color: '#22f3ff' });
        break;
      case 'reflex_boost': {
        p.reflexBoostTimer = stackTimer(p.reflexBoostTimer, 6.5);
        const active = this.getActiveSlot();
        active.clip = active.maxClip;
        active.reloadTimer = 0;
        this.emit({ type: 'pickup', x, y, kind: 'powerup', label: 'REFLEX BOOST!', color: '#b46cff' });
        break;
      }
      case 'freeze':
        p.freezeTimer = stackTimer(p.freezeTimer, 4.5);
        this.spawnShockwave(p.x, p.y, 320, 0.03, '#7dd3fc', false);
        this.emit({ type: 'pickup', x, y, kind: 'powerup', label: 'FREEZE!', color: '#7dd3fc' });
        break;
      case 'fireblast': {
        this.emit({ type: 'pickup', x, y, kind: 'powerup', label: 'FIREBLAST!', color: '#ff6a1a' });
        for (let k = 0; k < 16; k++) {
          const a = (k / 16) * Math.PI * 2;
          this.spawnProjectile({
            owner: 'player',
            damageType: 'fire',
            x,
            y,
            vx: Math.cos(a) * 560,
            vy: Math.sin(a) * 560,
            radius: 6,
            damage: 55 * this.getGlobalDamageMult(),
            life: 1.0,
            maxLife: 1.0,
            pierce: 2,
            bounces: 0,
            knockback: 120,
            hitIds: [],
            color: '#ff6a1a',
            size: 6,
          });
        }
        break;
      }
      case 'shock_chain': {
        this.emit({ type: 'pickup', x, y, kind: 'powerup', label: 'SHOCK CHAIN!', color: '#69c8ff' });
        const hit = new Set<number>();
        let cx = x;
        let cy = y;
        const color = '#69c8ff';
        for (let jump = 0; jump < 10; jump++) {
          let nextE: EnemyState | null = null;
          let bestD2 = Infinity;
          for (const e of this.enemies) {
            if (hit.has(e.id) || e.hp <= 0) continue;
            const d2 = distSq(cx, cy, e.x, e.y);
            if (d2 < bestD2) {
              bestD2 = d2;
              nextE = e;
            }
          }
          if (!nextE) break;
          hit.add(nextE.id);
          const pts = this.buildArcPoints(cx, cy, nextE.x, nextE.y, 5);
          this.lightningArcs.push({ id: this.nextId++, points: pts, color, life: 0.28, maxLife: 0.28 });
          this.emit({ type: 'lightning', points: pts, color });
          cx = nextE.x;
          cy = nextE.y;
          this.damageEnemy(nextE, 95 * this.getGlobalDamageMult(), 'lightning', 0, 0);
        }
        break;
      }
      case 'energizer':
        p.energizerTimer = stackTimer(p.energizerTimer, 6.5);
        this.emit({ type: 'pickup', x, y, kind: 'powerup', label: 'ENERGIZER!', color: '#ffe875' });
        break;
      case 'love_potion':
        p.lovePotionTimer = stackTimer(p.lovePotionTimer, 9.0);
        this.emit({ type: 'pickup', x, y, kind: 'powerup', label: 'LOVE POTION!', color: '#ff79c6' });
        break;
      case 'three_way':
        p.threeWayTimer = stackTimer(p.threeWayTimer, 10.0);
        this.emit({ type: 'pickup', x, y, kind: 'powerup', label: '3-WAY SHOT!', color: '#22f3ff' });
        break;
      case 'buddy_droid':
        if (p.buddyDroidTimer <= 0 && this.perkLevel('buddy_droid') <= 0) {
          p.buddyDroidX = clamp(p.x + 36, 40, WORLD_W - 40);
          p.buddyDroidY = p.y;
        }
        p.buddyDroidTimer = stackTimer(p.buddyDroidTimer, 16.0);
        this.emit({ type: 'pickup', x, y, kind: 'powerup', label: 'BUDDY DROID!', color: '#22f3ff' });
        break;
      case 'floyd_prism':
        p.score += 2500;
        this.grantXp(450);
        this.spawnShockwave(x, y, 220, 0.04, '#ff2a6d', false);
        this.spawnShockwave(x, y, 165, 0.03, '#ffe875', false);
        this.spawnShockwave(x, y, 110, 0.02, '#22f3ff', false);
        this.emit({ type: 'pickup', x, y, kind: 'powerup', label: 'FLOYD PRISM! +2500', color: '#ffe875' });
        break;
      case 'nuke': {
        const radius = 270;
        this.spawnShockwave(x, y, radius, 0.06, '#ffe875', true);
        this.emit({ type: 'explosion', x, y, radius, damageType: 'fire' });
        this.emit({ type: 'pickup', x, y, kind: 'powerup', label: 'NUKE!', color: '#ff6a1a' });
        for (const e of [...this.enemies]) {
          if (e.hp <= 0) continue;
          const d = Math.hypot(e.x - x, e.y - y);
          if (d <= radius + e.radius) {
            const dmg = Math.max(40, (radius - d) * 2.2) * this.getGlobalDamageMult();
            this.damageEnemy(e, dmg, 'fire', 0, 0);
          }
        }
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2 + this.rng.range(-0.2, 0.2);
          this.spawnProjectile({
            owner: 'player',
            damageType: 'bullet',
            x,
            y,
            vx: Math.cos(a) * 720,
            vy: Math.sin(a) * 720,
            radius: 4.5,
            damage: 65 * this.getGlobalDamageMult(),
            life: 0.9,
            maxLife: 0.9,
            pierce: 2,
            bounces: 1,
            knockback: 180,
            hitIds: [],
            color: '#ffe875',
            size: 4.5,
          });
        }
        break;
      }
    }
  }

  private grantRawXp(amount: number): void {
    const p = this.player;
    p.xp += amount;
    while (p.xp >= p.nextXp) {
      p.xp -= p.nextXp;
      p.xpLevel++;
      p.nextXp = xpRequiredForNextLevel(p.xpLevel);
      if (!this.perksDisabled) {
        p.pendingPerks++;
      }
      this.emit({ type: 'level_up', level: p.xpLevel, x: p.x, y: p.y });
    }
  }

  public grantXp(amount: number): void {
    const p = this.player;
    const mult =
      (1 + this.perkLevel('swift_learner') * 0.2 + this.perkLevel('bloody_mess') * 0.2) *
      (p.doubleXpTimer > 0 ? 2 : 1);
    this.grantRawXp(amount * mult);
  }

  /** Changes a perk makes to the player's stats and guns once, at the moment it is gained. */
  private applyLastingPerkEffects(perkId: PerkId): void {
    const p = this.player;
    if (perkId === 'thick_skinned') {
      p.maxHp += 20;
      p.hp = Math.min(p.maxHp, p.hp + 20);
    } else if (perkId === 'glass_cannon') {
      p.maxHp = Math.max(30, p.maxHp - 25);
      p.hp = Math.min(p.hp, p.maxHp);
    } else if (perkId === 'extended_mags' || perkId === 'my_favourite_weapon') {
      for (const s of p.slots) {
        if (!s) continue;
        s.maxClip = this.computeMaxClip(WEAPON_DEFS[s.weaponId].clipSize);
        s.clip = s.maxClip;
      }
    } else if (perkId === 'fast_loader') {
      for (const s of p.slots) {
        if (!s) continue;
        s.reloadDuration = this.computeReloadTime(WEAPON_DEFS[s.weaponId].reloadTime);
      }
    }
  }

  public applyPerkChoice(choiceIndex: number): boolean {
    const p = this.player;
    const perkId = p.perkChoices[choiceIndex];
    if (!perkId) return false;

    p.perks[perkId] = (p.perks[perkId] ?? 0) + 1;
    this.telemetry.perksPicked[perkId] = (this.telemetry.perksPicked[perkId] ?? 0) + 1;

    // Immediate perk effects
    this.applyLastingPerkEffects(perkId);
    if (perkId === 'instant_winner') {
      p.score += 1250;
      this.grantXp(2500);
      this.emit({ type: 'pickup', x: p.x, y: p.y, kind: 'powerup', label: '+1250 SCORE · +2500 XP!', color: '#ffe875' });
    } else if (perkId === 'grim_deal') {
      p.score += Math.round(p.score * 0.18);
      p.xp += Math.round(p.xp * 0.18);
      p.pendingPerks = Math.max(0, p.pendingPerks - 1);
      p.perkChoices = [];
      this.emit({ type: 'perk_pick', perkId });
      this.triggerPlayerDeath('self', false);
      return true;
    } else if (perkId === 'fatal_lottery') {
      if (this.rng.chance(0.5)) {
        p.score += 5000;
        this.grantXp(10000);
        this.emit({ type: 'pickup', x: p.x, y: p.y, kind: 'powerup', label: 'LOTTERY WIN!', color: '#ffe875' });
      } else {
        p.pendingPerks = Math.max(0, p.pendingPerks - 1);
        p.perkChoices = [];
        this.emit({ type: 'perk_pick', perkId });
        this.triggerPlayerDeath('self', false);
        return true;
      }
    } else if (perkId === 'random_weapon') {
      const pool: WeaponId[] = [];
      const allowed = this.unlockedWeapons;
      for (let i = 0; i < ALL_WEAPON_IDS.length; i++) {
        const w = ALL_WEAPON_IDS[i]!;
        if (w === 'pulse_pistol' || p.slots.some((s) => s?.weaponId === w)) continue;
        if (allowed && !allowed.has(w)) continue;
        pool.push(w);
      }
      if (pool.length > 0) {
        const pick = pool[this.rng.int(0, pool.length - 1)]!;
        const emptyIdx = p.slots.findIndex((s) => s === null);
        const slotIdx = emptyIdx >= 0 ? emptyIdx : p.activeSlot;
        p.slots[slotIdx] = this.makeWeaponSlot(pick);
        p.activeSlot = slotIdx;
        this.telemetry.weaponsPicked[pick] = (this.telemetry.weaponsPicked[pick] ?? 0) + 1;
        this.emit({
          type: 'pickup',
          x: p.x,
          y: p.y,
          kind: 'weapon',
          label: WEAPON_DEFS[pick].shortName,
          color: WEAPON_DEFS[pick].color,
        });
      } else {
        // Every unlocked gun is already carried: refill them so the pick isn't wasted
        for (const s of p.slots) {
          if (!s) continue;
          s.clip = s.maxClip;
          s.reloadTimer = 0;
        }
        this.emit({ type: 'pickup', x: p.x, y: p.y, kind: 'weapon', label: 'FULL AMMO', color: '#ffe875' });
      }
    } else if (perkId === 'infernal_contract') {
      p.xpLevel += 3;
      p.nextXp = xpRequiredForNextLevel(p.xpLevel);
      p.pendingPerks += 3;
      p.hp = 1;
      p.shield = 0;
      this.emit({ type: 'pickup', x: p.x, y: p.y, kind: 'powerup', label: '+3 PERKS · 1 HP!', color: '#ff2a6d' });
    } else if (perkId === 'bandage') {
      const heal = this.rng.int(15, 50);
      p.hp = Math.min(p.maxHp, p.hp + heal);
      this.emit({ type: 'pickup', x: p.x, y: p.y, kind: 'powerup', label: `+${heal} HP`, color: '#4ade80' });
    } else if (perkId === 'breathing_room') {
      p.hp = Math.max(1, Math.round(p.hp / 3));
      this.spawnShockwave(p.x, p.y, 500, 0.07, '#22f3ff', true);
      for (const e of [...this.enemies]) {
        if (!e.tags.includes('boss')) {
          this.vaporizeEnemy(e, false);
        }
      }
      this.emit({ type: 'pickup', x: p.x, y: p.y, kind: 'powerup', label: 'BREATHING ROOM!', color: '#22f3ff' });
    } else if (perkId === 'lifeline_50_50') {
      this.spawnShockwave(p.x, p.y, 420, 0.06, '#00f5d4', false);
      let toggle = false;
      for (const e of [...this.enemies]) {
        if (!e.tags.includes('boss') && e.maxHp <= 500 && e.type !== 'nest') {
          toggle = !toggle;
          if (toggle) this.vaporizeEnemy(e, false);
        }
      }
      this.emit({ type: 'pickup', x: p.x, y: p.y, kind: 'powerup', label: 'LIFELINE 50-50!', color: '#00f5d4' });
    } else if (perkId === 'death_clock') {
      p.hp = p.maxHp;
      p.deathClockTimer = 30;
      p.perks.regeneration = 0;
      p.perks.greater_regeneration = 0;
      this.emit({ type: 'pickup', x: p.x, y: p.y, kind: 'powerup', label: 'DEATH CLOCK: 30s', color: '#ff006e' });
    }

    p.pendingPerks = Math.max(0, p.pendingPerks - 1);
    this.bonusPicksLeft = Math.max(0, this.bonusPicksLeft - 1);
    p.perkChoices = [];
    this.emit({ type: 'perk_pick', perkId });

    if (p.pendingPerks > 0) {
      p.perkChoices = rollPerkChoices(
        p,
        this.rng,
        getPerkChoiceCount(p),
        this.unlockedPerks ?? undefined,
        { mode: this.mode, pistolOnly: this.pistolOnly, score: p.score }
      );
      if (p.perkChoices.length === 0) {
        p.pendingPerks = 0;
        this.phase = 'playing';
      }
    } else {
      this.phase = 'playing';
    }
    return true;
  }

  /** Helper to confirm if every damage type in the sim is valid. */
  public getDamageTypesUsed(): DamageType[] {
    return ALL_DAMAGE_TYPES.filter((dt) => this.hasUsedDamageType[dt]);
  }
}

export { PERK_DEFS };
