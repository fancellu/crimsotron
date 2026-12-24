export const WORLD_W = 1280;
export const WORLD_H = 840;
export const FIXED_DT = 1 / 60;
export const MAX_SLOTS = 3;
export const CAMPAIGN_LEVELS = 30;

export type DamageType =
  | 'bullet'
  | 'fire'
  | 'laser'
  | 'acid'
  | 'emp'
  | 'timeslow'
  | 'poison'
  | 'lightning'
  | 'explosion';

export const ALL_DAMAGE_TYPES: readonly DamageType[] = [
  'bullet',
  'fire',
  'laser',
  'acid',
  'emp',
  'timeslow',
  'poison',
  'lightning',
  'explosion',
];

export type PlayerAvatar = 'soldier' | 'llama';

export type EnemyTag = 'bio' | 'robot' | 'armored' | 'shielded' | 'boss';

export type EnemyId =
  | 'grunt'
  | 'swarmer'
  | 'hulk'
  | 'electrode'
  | 'spitter'
  | 'brain'
  | 'prog'
  | 'enforcer'
  | 'splitter'
  | 'stalker'
  | 'nest'
  | 'spheroid'
  | 'quark'
  | 'tank'
  | 'spiker'
  | 'mandelbrot'
  | 'baiter'
  | 'boss_overseer'
  | 'boss_omegatron';

export type DamageSource = EnemyId | 'weight16' | 'self';

export type WeaponId =
  | 'pulse_pistol'
  | 'scattergun'
  | 'rapid_smg'
  | 'prism_laser'
  | 'dragonbreath'
  | 'venom_needler'
  | 'acid_sprayer'
  | 'arc_tesla'
  | 'emp_disruptor'
  | 'chrono_carbine'
  | 'vulcan_minigun'
  | 'helios_rail'
  | 'napalm_launcher'
  | 'stormcaster'
  | 'shrinkifier'
  | 'splitter_gun'
  | 'seeker_swarm'
  // Crimsonland 31-weapon parity additions (19 obtainable weapons -> 36 total)
  | 'assault_rifle'
  | 'sawed_off'
  | 'mean_minigun'
  | 'multi_plasma'
  | 'plasma_minigun'
  | 'rocket_launcher'
  | 'seeker_rockets'
  | 'plasma_shotgun'
  | 'blow_torch'
  | 'rocket_minigun'
  | 'pulse_gun'
  | 'jackhammer'
  | 'ion_rifle'
  | 'ion_minigun'
  | 'ion_cannon'
  | 'blade_gun'
  | 'plasma_cannon'
  | 'gauss_shotgun'
  | 'ion_shotgun'
  // Explosion weapons
  | 'frag_grenade'
  | 'grenade_launcher'
  | 'siege_mortar'
  | 'concussion_cannon'
  | 'cluster_mortar'
  | 'incendiary_grenade'
  | 'acid_grenade'
  | 'emp_grenade';

export type PowerupId =
  | 'medkit'
  | 'overdrive'
  | 'shield'
  | 'fire_bullets'
  | 'double_xp'
  | 'emp_nuke'
  | 'reflex_boost'
  | 'freeze'
  | 'fireblast'
  | 'shock_chain'
  | 'energizer'
  | 'nuke'
  | 'love_potion'
  | 'three_way'
  | 'buddy_droid'
  | 'floyd_prism';

export type SurvivorKind = 'human' | 'llama' | 'sheep' | 'goat' | 'camel';

export type SynergyId =
  | 'toxic_blast'
  | 'electrolysis'
  | 'shatter_beam'
  | 'execution'
  | 'thermite_melt'
  | 'thermal_shock'
  | 'plasma_overload'
  | 'neurotoxin'
  | 'stasis_lock'
  | 'armor_shred'
  | 'superconductor'
  | 'plague_melt'
  | 'shrapnel_burst'
  | 'fuel_air_blast';

export type PerkId =
  | 'fast_loader'
  | 'sharpshooter'
  | 'pyromaniac'
  | 'toxic_avenger'
  | 'high_voltage'
  | 'emp_overcharge'
  | 'chrono_mastery'
  | 'bloody_mess'
  | 'swift_learner'
  | 'dodger'
  | 'regeneration'
  | 'thick_skinned'
  | 'vampiric'
  | 'bonus_magnet'
  | 'trigger_happy'
  | 'extended_mags'
  | 'ricochet'
  | 'elemental_catalyst'
  | 'volatile_toss'
  | 'ion_nova'
  | 'hot_swap'
  | 'shepherd'
  | 'piercing_core'
  | 'glass_cannon'
  | 'radioactive'
  | 'plaguebearer'
  | 'evil_eyes'
  | 'pyrokinetic'
  | 'long_distance_runner'
  | 'mr_melee'
  | 'man_bomb'
  // Crimsonland 57-perk parity additions (37 perks -> 68 total)
  | 'lean_mean_exp'
  | 'instant_winner'
  | 'grim_deal'
  | 'fatal_lottery'
  | 'random_weapon'
  | 'anxious_loader'
  | 'final_revenge'
  | 'telekinetic'
  | 'perk_expert'
  | 'unstoppable'
  | 'regression_bullets'
  | 'infernal_contract'
  | 'poison_bullets'
  | 'uranium_bullets'
  | 'doctor'
  | 'monster_vision'
  | 'hot_tempered'
  | 'bonus_economist'
  | 'barrel_greaser'
  | 'ammunition_within'
  | 'veins_of_poison'
  | 'ninja'
  | 'highlander'
  | 'jinxed'
  | 'perk_master'
  | 'reflex_boosted'
  | 'greater_regeneration'
  | 'breathing_room'
  | 'death_clock'
  | 'my_favourite_weapon'
  | 'bandage'
  | 'angry_reloader'
  | 'stationary_reloader'
  | 'fire_cough'
  | 'living_fortress'
  | 'tough_reloader'
  | 'lifeline_50_50'
  // Llamatron Track H perk
  | 'buddy_droid';

export interface InputFrame {
  moveX: number;
  moveY: number;
  aimX: number;
  aimY: number;
  aimWorldX?: number;
  aimWorldY?: number;
  fire: boolean;
  dash: boolean;
  reload: boolean;
  dropWeapon: boolean;
  nextWeapon: boolean;
  prevWeapon: boolean;
  weaponSlot: number | null;
  pickupInteract: boolean;
  pause: boolean;
  perkChoice: number | null;
  openPerkMenu: boolean;
}

export function emptyInput(): InputFrame {
  return {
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
}

export interface WeaponSlotState {
  weaponId: WeaponId;
  clip: number;
  maxClip: number;
  reloadTimer: number;
  reloadDuration: number;
  fireCooldown: number;
  shotCounter: number;
  angryReloadTriggered: boolean;
}

export interface PlayerState {
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  radius: number;
  aimAngle: number;
  walkCycle: number;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  xp: number;
  nextXp: number;
  xpLevel: number;
  score: number;
  pendingPerks: number;
  perkChoices: PerkId[];
  perks: Partial<Record<PerkId, number>>;
  slots: Array<WeaponSlotState | null>;
  activeSlot: number;
  dashTimer: number;
  dashCooldown: number;
  pistolTossCooldown: number;
  dashDirX: number;
  dashDirY: number;
  invulnTimer: number;
  hitFlash: number;
  hotSwapTimer: number;
  overdriveTimer: number;
  fireBulletsTimer: number;
  doubleXpTimer: number;
  shepherdTimer: number;
  reflexBoostTimer: number;
  freezeTimer: number;
  energizerTimer: number;
  ionNovaCooldown: number;
  regenAccum: number;
  kills: number;
  rescueCount: number;
  rescueCombo: number;
  rescueComboTimer: number;
  nearbyWeaponPickupId: number | null;
  weaponDropsUsed: number;
  spreadBloom: number;
  // Track D: rule-bending perk states
  runMomentum: number;
  standStillTimer: number;
  pyrokineticTimer: number;
  radioactiveTimer: number;
  evilEyeTargetId: number | null;
  // Crimsonland parity perk states
  leanMeanTimer: number;
  hotTemperedTimer: number;
  fireCoughTimer: number;
  jinxedTimer: number;
  livingFortressBonus: number;
  deathClockTimer: number;
  doctorTargetId: number | null;
  telekineticTargetId: number | null;
  telekineticTimer: number;
  // Track H: Llamatron power-up / Buddy Droid states
  lovePotionTimer: number;
  threeWayTimer: number;
  buddyDroidTimer: number;
  buddyDroidX: number;
  buddyDroidY: number;
  buddyDroidFireTimer: number;
}

export type InputDevice = 'kbm' | 'gamepad' | 'touch';

export type EnemyVariant = 'crimson' | 'cobalt' | 'gold';

export interface EnemyState {
  id: number;
  type: EnemyId;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  radius: number;
  hp: number;
  maxHp: number;
  speed: number;
  damage: number;
  xp: number;
  score: number;
  tags: readonly EnemyTag[];
  age: number;
  animPhase: number;
  hitFlash: number;
  fireTimer: number;
  specialTimer: number;
  bossPhase: number;
  telegraphTimer: number;
  telegraphAngle: number;
  dashVx: number;
  dashVy: number;
  dashTimer: number;
  // Status effects
  burnTimer: number;
  burnDps: number;
  acidTimer: number;
  poisonTimer: number;
  poisonStacks: number;
  empStunTimer: number;
  slowTimer: number;
  // Attribution
  lastDamageType: DamageType;
  noSplit: boolean;
  // Abduction
  carryingSurvivorId: number | null;
  // Track A: flanking curl-in + elite variants
  variant?: EnemyVariant;
  scale: number;
  flankBearing: number;
  // Track D: rule-bending perk states
  plagueTimer: number;
  evilEyeFrozen: boolean;
  dotEmitTimer: number;
  dotAccumDmg: number;
  synergyCooldown: number;
  queryStamp: number;
}

export interface ProjectileState {
  id: number;
  owner: 'player' | 'enemy';
  weaponId?: WeaponId;
  damageType: DamageType;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  life: number;
  maxLife: number;
  pierce: number;
  bounces: number;
  knockback: number;
  hitIds: number[];
  color: string;
  size: number;
  explodeRadius?: number;
  leaveHazard?: 'fire' | 'acid' | 'poison' | 'timeslow';
  empPulse?: boolean;
  isStormOrb?: boolean;
  stormZapTimer?: number;
  isCrit?: boolean;
  enemySource?: EnemyId;
  splitGen?: number;
  homing?: boolean;
  isShrink?: boolean;
  accel?: number;
  ionBlastRadius?: number;
  isBlade?: boolean;
  isPlasmaCannon?: boolean;
  isCruiseMissile?: boolean;
  isLobbed?: boolean;
  drag?: number;
  clusterCount?: number;
  isConcussion?: boolean;
  /** Fresh gun shot: its first hit test starts at the player's centre, not the muzzle. */
  fromMuzzle?: boolean;
  dead: boolean;
}

export interface FallingWeight {
  id: number;
  x: number;
  y: number;
  radius: number;
  timer: number;
  maxTimer: number;
  impactTimer: number;
}

export interface HazardZone {
  id: number;
  kind: 'fire' | 'acid' | 'poison' | 'timeslow';
  x: number;
  y: number;
  radius: number;
  life: number;
  maxLife: number;
  tickTimer: number;
  dps: number;
  owner: 'player' | 'enemy';
}

export interface PickupState {
  id: number;
  kind: 'weapon' | 'powerup' | 'xp';
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  life: number;
  maxLife: number;
  bobPhase: number;
  // Weapon pickup fields
  weaponId?: WeaponId;
  clip?: number;
  pickupDelay: number;
  volatileTimer?: number;
  // Powerup fields
  powerupId?: PowerupId;
  // XP fields
  xpValue?: number;
}

export interface SurvivorState {
  id: number;
  kind: SurvivorKind;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  radius: number;
  animPhase: number;
  panicTimer: number;
  capturedByEnemyId: number | null;
  captureTimer: number;
  freeGraceTimer: number;
}

export interface LightningArc {
  id: number;
  points: Array<{ x: number; y: number }>;
  color: string;
  life: number;
  maxLife: number;
}

export interface BeamVisual {
  id: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  width: number;
  life: number;
  maxLife: number;
}

export interface ShockwaveVisual {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  strength: number;
  color: string;
  life: number;
  maxLife: number;
}

export type GameMode = 'campaign' | 'survival' | 'quest';
export type GamePhase =
  | 'playing'
  | 'awaiting_perk'
  | 'level_clear'
  | 'victory'
  | 'game_over';

export interface GameSimConfig {
  seed: number;
  mode?: GameMode;
  perksDisabled?: boolean;
  startLevel?: number;
  pistolOnly?: boolean;
  questId?: string;
  unlockedWeapons?: ReadonlySet<WeaponId>;
  unlockedPerks?: ReadonlySet<PerkId>;
  /** Perks the player already owns when the run starts (Quest Mode builds). */
  startPerks?: readonly PerkId[];
  /** Perk picks banked at the start, standing in for quests that were skipped. */
  bonusPicks?: number;
}

export interface SpawnEntry {
  enemy: EnemyId;
  count: number;
  delay: number;
  interval: number;
  spawned: number;
  timer: number;
  edge?: 'any' | 'sides' | 'top' | 'corners';
}

export interface LevelStats {
  level: number;
  cleared: boolean;
  duration: number;
  endHpPct: number;
  kills: number;
  damageTaken: number;
  killedBy: DamageSource | null;
}

export interface RunTelemetry {
  seed: number;
  mode: GameMode;
  outcome: 'playing' | 'victory' | 'game_over';
  maxLevel: number;
  level1Cleared: boolean;
  score: number;
  kills: number;
  rescues: number;
  combos: number;
  duration: number;
  damageByType: Record<DamageType, number>;
  killsByType: Record<DamageType, number>;
  damageTakenByEnemy: Partial<Record<DamageSource, number>>;
  weaponsPicked: Partial<Record<WeaponId, number>>;
  weaponDrops: number;
  perksPicked: Partial<Record<PerkId, number>>;
  levels: LevelStats[];
  questId?: string;
  questTimeBonus?: number;
  questFinalTime?: number;
}

export type SimEvent =
  | { type: 'fire'; x: number; y: number; angle: number; weaponId: WeaponId; damageType: DamageType }
  | { type: 'hit'; x: number; y: number; amount: number; damageType: DamageType; isCrit: boolean; targetType: EnemyId; isDot?: boolean; resisted?: boolean; dirX?: number; dirY?: number }
  | { type: 'kill'; x: number; y: number; enemyType: EnemyId; damageType: DamageType; isBoss: boolean; radius: number; dirX?: number; dirY?: number }
  | { type: 'shatter'; x: number; y: number }
  | { type: 'energizer_eat'; x: number; y: number; points: number }
  | { type: 'shrink_pop'; x: number; y: number }
  | { type: 'combo'; x: number; y: number; synergy: SynergyId; label: string; color: string }
  | { type: 'shockwave'; x: number; y: number; maxRadius: number; strength: number; color: string; emp?: boolean }
  | { type: 'explosion'; x: number; y: number; radius: number; damageType: DamageType }
  | { type: 'lightning'; points: Array<{ x: number; y: number }>; color: string }
  | { type: 'beam'; x1: number; y1: number; x2: number; y2: number; color: string; width: number }
  | { type: 'pickup'; x: number; y: number; kind: 'weapon' | 'powerup' | 'xp'; label: string; color: string }
  | { type: 'weapon_drop'; x: number; y: number; weaponId: WeaponId; volatile: boolean }
  | { type: 'weapon_swap'; x: number; y: number; weaponId: WeaponId }
  | { type: 'reload'; x: number; y: number; weaponId: WeaponId }
  | { type: 'dash'; x: number; y: number; dx: number; dy: number }
  | { type: 'rescue'; x: number; y: number; kind: SurvivorKind; points: number; combo: number }
  | { type: 'abduct_start'; x: number; y: number; kind: SurvivorKind; byBrain: boolean }
  | { type: 'abduct_freed'; x: number; y: number; kind: SurvivorKind }
  | { type: 'abduct_lost'; x: number; y: number; kind: SurvivorKind }
  | { type: 'convert'; x: number; y: number }
  | { type: 'player_hurt'; x: number; y: number; amount: number; shielded: boolean; source: DamageSource }
  | { type: 'mset_shriek'; x: number; y: number }
  | { type: 'weight_slam'; x: number; y: number; radius: number }
  | { type: 'baiter_warp'; x: number; y: number }
  | { type: 'level_up'; level: number; x: number; y: number }
  | { type: 'perk_pick'; perkId: PerkId }
  | { type: 'wave_start'; level: number; name: string; isBoss: boolean; themeIndex?: number; isHerdWave?: boolean }
  | { type: 'level_clear'; level: number }
  | { type: 'boss_spawn'; enemyType: EnemyId; name: string }
  | { type: 'victory'; score: number }
  | { type: 'game_over'; score: number; level: number };
