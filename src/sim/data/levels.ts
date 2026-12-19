import type { EnemyId, WeaponId } from '../types';

export interface LevelWaveGroup {
  enemy: EnemyId;
  count: number;
  delay: number;
  interval: number;
  edge?: 'any' | 'sides' | 'top' | 'corners';
}

export interface LevelDef {
  level: number;
  name: string;
  subtitle: string;
  themeIndex: number;
  isBoss: boolean;
  hpScale: number;
  speedScale: number;
  survivors: number;
  llamas: number;
  starterWeaponDrop?: WeaponId;
  spawnMedkit?: boolean;
  groups: LevelWaveGroup[];
  bossSupplyInterval?: number;
}

export const LEVELS: readonly LevelDef[] = [
  // Level 1: Welcoming, fast, easy onboarding
  {
    level: 1,
    name: 'BOOT SECTOR',
    subtitle: 'Move, Shoot, Rescue the Llamas!',
    themeIndex: 0,
    isBoss: false,
    hpScale: 0.72,
    speedScale: 0.78,
    survivors: 1,
    llamas: 1,
    starterWeaponDrop: 'scattergun',
    spawnMedkit: true,
    groups: [
      { enemy: 'grunt', count: 8, delay: 0.3, interval: 0.65, edge: 'sides' },
      { enemy: 'grunt', count: 10, delay: 5.5, interval: 0.58, edge: 'any' },
    ],
  },
  // Level 2: Introduces fast swarmers + unlocks Laser/Fire/Poison
  {
    level: 2,
    name: 'NEON SWARM',
    subtitle: 'New Tech: Laser, Fire & Poison',
    themeIndex: 1,
    isBoss: false,
    hpScale: 1.0,
    speedScale: 0.94,
    survivors: 2,
    llamas: 1,
    starterWeaponDrop: 'prism_laser',
    groups: [
      { enemy: 'grunt', count: 12, delay: 0.3, interval: 0.42, edge: 'any' },
      { enemy: 'swarmer', count: 16, delay: 2.8, interval: 0.28, edge: 'sides' },
      { enemy: 'brain', count: 1, delay: 3.5, interval: 1.0, edge: 'corners' },
      { enemy: 'grunt', count: 10, delay: 7.5, interval: 0.42, edge: 'top' },
    ],
  },
  // Level 3: Armored Hulks & Electrode mines + unlocks Acid/Lightning
  {
    level: 3,
    name: 'HEAVY METAL',
    subtitle: 'New Tech: Acid & Chain Lightning',
    themeIndex: 2,
    isBoss: false,
    hpScale: 1.25,
    speedScale: 1.02,
    survivors: 2,
    llamas: 4,
    starterWeaponDrop: 'acid_sprayer',
    groups: [
      { enemy: 'electrode', count: 4, delay: 0.1, interval: 0.15, edge: 'any' },
      { enemy: 'grunt', count: 12, delay: 0.3, interval: 0.4, edge: 'any' },
      { enemy: 'brain', count: 2, delay: 2.2, interval: 4.0, edge: 'corners' },
      { enemy: 'hulk', count: 4, delay: 1.5, interval: 1.9, edge: 'sides' },
      { enemy: 'swarmer', count: 16, delay: 6.0, interval: 0.28, edge: 'any' },
    ],
  },
  // Level 4: Spitters & Brains + unlocks EMP/Time-Slow
  {
    level: 4,
    name: 'MIND GAMES',
    subtitle: 'Stop Brains from mutating survivors!',
    themeIndex: 3,
    isBoss: false,
    hpScale: 1.45,
    speedScale: 1.08,
    survivors: 3,
    llamas: 1,
    starterWeaponDrop: 'emp_disruptor',
    groups: [
      { enemy: 'brain', count: 3, delay: 0.6, interval: 3.6, edge: 'corners' },
      { enemy: 'spitter', count: 7, delay: 0.9, interval: 1.1, edge: 'top' },
      { enemy: 'grunt', count: 14, delay: 0.3, interval: 0.38, edge: 'any' },
      { enemy: 'hulk', count: 3, delay: 5.5, interval: 2.2, edge: 'sides' },
    ],
  },
  // Level 5: Mid-Boss Overseer Mk.I
  {
    level: 5,
    name: 'OVERSEER MK.I',
    subtitle: 'BOSS — EMP stuns its shield core!',
    themeIndex: 4,
    isBoss: true,
    hpScale: 1.75,
    speedScale: 1.12,
    survivors: 1,
    llamas: 2,
    starterWeaponDrop: 'arc_tesla',
    spawnMedkit: true,
    bossSupplyInterval: 10,
    groups: [
      { enemy: 'boss_overseer', count: 1, delay: 0.5, interval: 1.0, edge: 'top' },
      { enemy: 'grunt', count: 8, delay: 3.5, interval: 1.4, edge: 'sides' },
      { enemy: 'spitter', count: 4, delay: 6.5, interval: 2.2, edge: 'corners' },
    ],
  },
  // Level 6: Shielded Enforcers & Bio Splitters
  {
    level: 6,
    name: 'SHIELD WALL',
    subtitle: 'EMP & Laser shred energy shields',
    themeIndex: 1,
    isBoss: false,
    hpScale: 1.85,
    speedScale: 1.14,
    survivors: 2,
    llamas: 2,
    starterWeaponDrop: 'helios_rail',
    groups: [
      { enemy: 'enforcer', count: 4, delay: 0.5, interval: 1.2, edge: 'sides' },
      { enemy: 'spheroid', count: 2, delay: 1.0, interval: 4.5, edge: 'corners' },
      { enemy: 'splitter', count: 8, delay: 1.5, interval: 0.9, edge: 'any' },
      { enemy: 'spitter', count: 7, delay: 4.5, interval: 1.0, edge: 'top' },
      { enemy: 'electrode', count: 5, delay: 0.2, interval: 0.2, edge: 'any' },
    ],
  },
  // Level 7: Phase Stalkers & Swarm Nests
  {
    level: 7,
    name: 'HIVE SURGE',
    subtitle: 'Destroy Nests before they overrun you',
    themeIndex: 2,
    isBoss: false,
    hpScale: 2.05,
    speedScale: 1.18,
    survivors: 2,
    llamas: 5,
    starterWeaponDrop: 'stormcaster',
    groups: [
      { enemy: 'nest', count: 3, delay: 0.5, interval: 1.2, edge: 'corners' },
      { enemy: 'stalker', count: 7, delay: 1.2, interval: 1.1, edge: 'sides' },
      { enemy: 'quark', count: 1, delay: 2.5, interval: 5.0, edge: 'corners' },
      { enemy: 'tank', count: 2, delay: 4.0, interval: 2.4, edge: 'sides' },
      { enemy: 'hulk', count: 4, delay: 3.8, interval: 2.0, edge: 'any' },
      { enemy: 'brain', count: 3, delay: 6.5, interval: 3.2, edge: 'top' },
    ],
  },
  // Level 8: High Voltage Gauntlet
  {
    level: 8,
    name: 'HIGH VOLTAGE',
    subtitle: 'Combine elements for massive combos',
    themeIndex: 3,
    isBoss: false,
    hpScale: 2.3,
    speedScale: 1.22,
    survivors: 3,
    llamas: 2,
    groups: [
      { enemy: 'enforcer', count: 7, delay: 0.4, interval: 1.0, edge: 'any' },
      { enemy: 'spheroid', count: 2, delay: 1.5, interval: 4.5, edge: 'corners' },
      { enemy: 'stalker', count: 8, delay: 1.6, interval: 0.9, edge: 'sides' },
      { enemy: 'tank', count: 3, delay: 3.0, interval: 2.2, edge: 'sides' },
      { enemy: 'splitter', count: 9, delay: 3.5, interval: 0.8, edge: 'any' },
      { enemy: 'spitter', count: 8, delay: 5.5, interval: 0.9, edge: 'top' },
      { enemy: 'hulk', count: 5, delay: 7.5, interval: 1.8, edge: 'corners' },
    ],
  },
  // Level 9: Redline Crescendo
  {
    level: 9,
    name: 'REDLINE',
    subtitle: 'Maximum overdrive before the core',
    themeIndex: 4,
    isBoss: false,
    hpScale: 2.55,
    speedScale: 1.26,
    survivors: 2,
    llamas: 3,
    spawnMedkit: true,
    groups: [
      { enemy: 'nest', count: 3, delay: 0.5, interval: 1.6, edge: 'corners' },
      { enemy: 'enforcer', count: 8, delay: 0.8, interval: 1.0, edge: 'sides' },
      { enemy: 'quark', count: 2, delay: 2.0, interval: 5.0, edge: 'corners' },
      { enemy: 'brain', count: 4, delay: 2.0, interval: 2.8, edge: 'top' },
      { enemy: 'stalker', count: 9, delay: 3.2, interval: 0.85, edge: 'any' },
      { enemy: 'hulk', count: 6, delay: 5.5, interval: 1.7, edge: 'sides' },
      { enemy: 'electrode', count: 6, delay: 0.2, interval: 0.2, edge: 'any' },
    ],
  },
  // Level 10: Act I Boss OMEGA-TRON
  {
    level: 10,
    name: 'OMEGA-TRON',
    subtitle: 'ACT I BOSS — Break the outer core!',
    themeIndex: 4,
    isBoss: true,
    hpScale: 2.65,
    speedScale: 1.25,
    survivors: 2,
    llamas: 2,
    starterWeaponDrop: 'napalm_launcher',
    spawnMedkit: true,
    bossSupplyInterval: 8.5,
    groups: [
      { enemy: 'boss_omegatron', count: 1, delay: 0.5, interval: 1.0, edge: 'top' },
      { enemy: 'enforcer', count: 5, delay: 4.5, interval: 2.0, edge: 'sides' },
      { enemy: 'stalker', count: 6, delay: 7.5, interval: 1.6, edge: 'corners' },
    ],
  },
  // === ACT II — NEON CITADEL (Sectors 11–20) ===
  // Level 11: Llama Stampede
  {
    level: 11,
    name: 'LLAMA STAMPEDE',
    subtitle: 'Act II — Rescue the herd from Brain patrols!',
    themeIndex: 5,
    isBoss: false,
    hpScale: 2.7,
    speedScale: 1.22,
    survivors: 2,
    llamas: 7,
    starterWeaponDrop: 'ion_rifle',
    spawnMedkit: true,
    groups: [
      { enemy: 'brain', count: 4, delay: 0.5, interval: 3.0, edge: 'corners' },
      { enemy: 'grunt', count: 16, delay: 0.3, interval: 0.5, edge: 'any' },
      { enemy: 'swarmer', count: 16, delay: 2.2, interval: 0.4, edge: 'sides' },
      { enemy: 'spheroid', count: 2, delay: 3.8, interval: 4.5, edge: 'corners' },
    ],
  },
  // Level 12: Iron Foundry
  {
    level: 12,
    name: 'IRON FOUNDRY',
    subtitle: 'Quarks & Tanks roll off the line — melt armor!',
    themeIndex: 2,
    isBoss: false,
    hpScale: 2.85,
    speedScale: 1.23,
    survivors: 2,
    llamas: 2,
    starterWeaponDrop: 'acid_sprayer',
    groups: [
      { enemy: 'electrode', count: 6, delay: 0.2, interval: 0.2, edge: 'any' },
      { enemy: 'quark', count: 2, delay: 1.2, interval: 4.5, edge: 'corners' },
      { enemy: 'tank', count: 5, delay: 1.6, interval: 2.0, edge: 'sides' },
      { enemy: 'hulk', count: 6, delay: 2.5, interval: 1.8, edge: 'any' },
      { enemy: 'grunt', count: 12, delay: 0.4, interval: 0.55, edge: 'top' },
    ],
  },
  // Level 13: Toxic Mire
  {
    level: 13,
    name: 'TOXIC MIRE',
    subtitle: 'Bio-hive eruption — burn the Splitters & Nests!',
    themeIndex: 6,
    isBoss: false,
    hpScale: 3.0,
    speedScale: 1.24,
    survivors: 3,
    llamas: 2,
    starterWeaponDrop: 'napalm_launcher',
    groups: [
      { enemy: 'nest', count: 4, delay: 0.4, interval: 1.6, edge: 'corners' },
      { enemy: 'splitter', count: 10, delay: 1.0, interval: 0.9, edge: 'any' },
      { enemy: 'spitter', count: 9, delay: 2.0, interval: 1.1, edge: 'top' },
      { enemy: 'swarmer', count: 18, delay: 3.2, interval: 0.42, edge: 'sides' },
    ],
  },
  // Level 14: Phantom Grid
  {
    level: 14,
    name: 'PHANTOM GRID',
    subtitle: 'Phase Stalkers & bouncing Enforcers close in!',
    themeIndex: 5,
    isBoss: false,
    hpScale: 3.15,
    speedScale: 1.26,
    survivors: 2,
    llamas: 3,
    starterWeaponDrop: 'emp_disruptor',
    groups: [
      { enemy: 'electrode', count: 7, delay: 0.2, interval: 0.2, edge: 'any' },
      { enemy: 'stalker', count: 11, delay: 0.6, interval: 0.85, edge: 'sides' },
      { enemy: 'enforcer', count: 8, delay: 1.4, interval: 1.1, edge: 'any' },
      { enemy: 'spheroid', count: 3, delay: 3.0, interval: 4.0, edge: 'corners' },
    ],
  },
  // Level 15: Mid-Boss Overseer Mk.II
  {
    level: 15,
    name: 'OVERSEER MK.II',
    subtitle: 'BOSS — Armored Tank & Spheroid escort!',
    themeIndex: 4,
    isBoss: true,
    hpScale: 3.25,
    speedScale: 1.26,
    survivors: 2,
    llamas: 3,
    starterWeaponDrop: 'ion_cannon',
    spawnMedkit: true,
    bossSupplyInterval: 8.5,
    groups: [
      { enemy: 'boss_overseer', count: 1, delay: 0.5, interval: 1.0, edge: 'top' },
      { enemy: 'tank', count: 3, delay: 3.2, interval: 2.8, edge: 'sides' },
      { enemy: 'spheroid', count: 2, delay: 4.5, interval: 4.5, edge: 'corners' },
      { enemy: 'stalker', count: 5, delay: 6.0, interval: 1.8, edge: 'any' },
    ],
  },
  // Level 16: Brain Trust
  {
    level: 16,
    name: 'BRAIN TRUST',
    subtitle: 'Robotron Crisis — Stop the Prog uprising!',
    themeIndex: 3,
    isBoss: false,
    hpScale: 3.35,
    speedScale: 1.27,
    survivors: 5,
    llamas: 4,
    groups: [
      { enemy: 'electrode', count: 5, delay: 0.2, interval: 0.2, edge: 'any' },
      { enemy: 'brain', count: 6, delay: 0.5, interval: 2.4, edge: 'corners' },
      { enemy: 'prog', count: 8, delay: 1.8, interval: 1.0, edge: 'sides' },
      { enemy: 'grunt', count: 14, delay: 0.4, interval: 0.52, edge: 'any' },
      { enemy: 'hulk', count: 5, delay: 3.5, interval: 2.0, edge: 'top' },
    ],
  },
  // Level 17: Cryo Gauntlet
  {
    level: 17,
    name: 'CRYO GAUNTLET',
    subtitle: 'Heavy Tanks & Shield Walls in tight quarters',
    themeIndex: 5,
    isBoss: false,
    hpScale: 3.5,
    speedScale: 1.28,
    survivors: 2,
    llamas: 2,
    starterWeaponDrop: 'chrono_carbine',
    groups: [
      { enemy: 'enforcer', count: 9, delay: 0.4, interval: 1.05, edge: 'any' },
      { enemy: 'tank', count: 6, delay: 1.2, interval: 1.8, edge: 'sides' },
      { enemy: 'quark', count: 2, delay: 2.6, interval: 4.5, edge: 'corners' },
      { enemy: 'spitter', count: 8, delay: 2.2, interval: 1.15, edge: 'top' },
      { enemy: 'hulk', count: 5, delay: 4.8, interval: 1.9, edge: 'any' },
    ],
  },
  // Level 18: Brood Mother
  {
    level: 18,
    name: 'BROOD MOTHER',
    subtitle: 'Five Swarm Nests — torch the infestation!',
    themeIndex: 6,
    isBoss: false,
    hpScale: 3.65,
    speedScale: 1.29,
    survivors: 2,
    llamas: 5,
    spawnMedkit: true,
    groups: [
      { enemy: 'nest', count: 5, delay: 0.4, interval: 1.5, edge: 'corners' },
      { enemy: 'splitter', count: 11, delay: 1.0, interval: 0.85, edge: 'any' },
      { enemy: 'swarmer', count: 20, delay: 2.0, interval: 0.38, edge: 'sides' },
      { enemy: 'spitter', count: 9, delay: 3.2, interval: 1.05, edge: 'top' },
      { enemy: 'brain', count: 3, delay: 4.5, interval: 3.2, edge: 'corners' },
    ],
  },
  // Level 19: Citadel Siege
  {
    level: 19,
    name: 'CITADEL SIEGE',
    subtitle: 'All Robotron factories online — hold the line!',
    themeIndex: 7,
    isBoss: false,
    hpScale: 3.65,
    speedScale: 1.29,
    survivors: 3,
    llamas: 3,
    starterWeaponDrop: 'plasma_cannon',
    groups: [
      { enemy: 'electrode', count: 7, delay: 0.2, interval: 0.2, edge: 'any' },
      { enemy: 'spheroid', count: 3, delay: 0.8, interval: 3.8, edge: 'corners' },
      { enemy: 'quark', count: 3, delay: 1.8, interval: 4.0, edge: 'corners' },
      { enemy: 'enforcer', count: 5, delay: 1.0, interval: 1.25, edge: 'sides' },
      { enemy: 'stalker', count: 10, delay: 2.4, interval: 0.9, edge: 'any' },
      { enemy: 'tank', count: 5, delay: 4.2, interval: 1.9, edge: 'top' },
    ],
  },
  // Level 20: Act II Boss Twin Overseers
  {
    level: 20,
    name: 'TWIN OVERSEERS',
    subtitle: 'ACT II BOSS — Dual Overseer cores detected!',
    themeIndex: 7,
    isBoss: true,
    hpScale: 3.15,
    speedScale: 1.25,
    survivors: 2,
    llamas: 3,
    starterWeaponDrop: 'stormcaster',
    spawnMedkit: true,
    bossSupplyInterval: 7.0,
    groups: [
      { enemy: 'boss_overseer', count: 2, delay: 0.5, interval: 3.5, edge: 'top' },
      { enemy: 'enforcer', count: 4, delay: 3.2, interval: 2.2, edge: 'sides' },
      { enemy: 'stalker', count: 5, delay: 5.0, interval: 1.8, edge: 'any' },
      { enemy: 'spheroid', count: 2, delay: 6.2, interval: 4.5, edge: 'corners' },
    ],
  },
  // === ACT III — OMEGA SINGULARITY (Sectors 21–30) ===
  // Level 21: Pastoral Chaos
  {
    level: 21,
    name: 'PASTORAL CHAOS',
    subtitle: 'Act III — Mega-Herd rescue under heavy fire!',
    themeIndex: 6,
    isBoss: false,
    hpScale: 3.9,
    speedScale: 1.29,
    survivors: 3,
    llamas: 8,
    spawnMedkit: true,
    groups: [
      { enemy: 'brain', count: 5, delay: 0.5, interval: 2.6, edge: 'corners' },
      { enemy: 'grunt', count: 18, delay: 0.3, interval: 0.48, edge: 'any' },
      { enemy: 'swarmer', count: 20, delay: 1.8, interval: 0.36, edge: 'sides' },
      { enemy: 'spitter', count: 8, delay: 3.0, interval: 1.1, edge: 'top' },
      { enemy: 'tank', count: 4, delay: 4.5, interval: 2.2, edge: 'sides' },
    ],
  },
  // Level 22: Electrode Labyrinth
  {
    level: 22,
    name: 'ELECTRODE LABYRINTH',
    subtitle: 'Minefield ambush — watch the ricochet angles!',
    themeIndex: 0,
    isBoss: false,
    hpScale: 4.05,
    speedScale: 1.3,
    survivors: 2,
    llamas: 2,
    groups: [
      { enemy: 'electrode', count: 12, delay: 0.2, interval: 0.2, edge: 'any' },
      { enemy: 'enforcer', count: 10, delay: 0.6, interval: 0.95, edge: 'sides' },
      { enemy: 'tank', count: 6, delay: 1.8, interval: 1.7, edge: 'top' },
      { enemy: 'spheroid', count: 3, delay: 2.6, interval: 3.8, edge: 'corners' },
      { enemy: 'stalker', count: 8, delay: 4.0, interval: 0.95, edge: 'any' },
    ],
  },
  // Level 23: Mutagen Storm
  {
    level: 23,
    name: 'MUTAGEN STORM',
    subtitle: 'Progs, Splitters & Nests swarm from all flanks!',
    themeIndex: 6,
    isBoss: false,
    hpScale: 4.2,
    speedScale: 1.31,
    survivors: 4,
    llamas: 3,
    starterWeaponDrop: 'gauss_shotgun',
    groups: [
      { enemy: 'nest', count: 5, delay: 0.4, interval: 1.5, edge: 'corners' },
      { enemy: 'prog', count: 12, delay: 1.0, interval: 0.78, edge: 'sides' },
      { enemy: 'splitter', count: 12, delay: 1.8, interval: 0.82, edge: 'any' },
      { enemy: 'spitter', count: 10, delay: 3.2, interval: 0.95, edge: 'top' },
      { enemy: 'brain', count: 4, delay: 4.2, interval: 2.8, edge: 'corners' },
    ],
  },
  // Level 24: Armor Division
  {
    level: 24,
    name: 'ARMOR DIVISION',
    subtitle: 'Iron Hulks & Quark Foundries — acid & lightning!',
    themeIndex: 2,
    isBoss: false,
    hpScale: 4.35,
    speedScale: 1.31,
    survivors: 2,
    llamas: 2,
    spawnMedkit: true,
    groups: [
      { enemy: 'electrode', count: 6, delay: 0.2, interval: 0.2, edge: 'any' },
      { enemy: 'quark', count: 4, delay: 0.8, interval: 3.5, edge: 'corners' },
      { enemy: 'hulk', count: 9, delay: 1.2, interval: 1.45, edge: 'any' },
      { enemy: 'tank', count: 7, delay: 2.4, interval: 1.65, edge: 'sides' },
      { enemy: 'enforcer', count: 7, delay: 4.0, interval: 1.15, edge: 'top' },
    ],
  },
  // Level 25: Boss OMEGA-TRON Mk.II
  {
    level: 25,
    name: 'OMEGA-TRON MK.II',
    subtitle: 'BOSS — Rebuilt with Quark & Enforcer guard!',
    themeIndex: 4,
    isBoss: true,
    hpScale: 4.1,
    speedScale: 1.3,
    survivors: 2,
    llamas: 3,
    starterWeaponDrop: 'ion_shotgun',
    spawnMedkit: true,
    bossSupplyInterval: 7.5,
    groups: [
      { enemy: 'boss_omegatron', count: 1, delay: 0.5, interval: 1.0, edge: 'top' },
      { enemy: 'quark', count: 2, delay: 3.0, interval: 4.5, edge: 'corners' },
      { enemy: 'enforcer', count: 6, delay: 3.8, interval: 1.7, edge: 'sides' },
      { enemy: 'stalker', count: 6, delay: 5.5, interval: 1.5, edge: 'any' },
    ],
  },
  // Level 26: Quantum Blitz
  {
    level: 26,
    name: 'QUANTUM BLITZ',
    subtitle: 'Hyper-speed Stalkers, Progs & Spheroids!',
    themeIndex: 5,
    isBoss: false,
    hpScale: 4.5,
    speedScale: 1.33,
    survivors: 3,
    llamas: 3,
    groups: [
      { enemy: 'stalker', count: 14, delay: 0.5, interval: 0.72, edge: 'sides' },
      { enemy: 'prog', count: 12, delay: 1.2, interval: 0.78, edge: 'any' },
      { enemy: 'spheroid', count: 4, delay: 2.0, interval: 3.2, edge: 'corners' },
      { enemy: 'swarmer', count: 22, delay: 2.8, interval: 0.34, edge: 'any' },
      { enemy: 'brain', count: 4, delay: 4.2, interval: 2.6, edge: 'top' },
    ],
  },
  // Level 27: Plague Catacomb
  {
    level: 27,
    name: 'PLAGUE CATACOMB',
    subtitle: 'Six Nests & acid rain — trigger chain combos!',
    themeIndex: 6,
    isBoss: false,
    hpScale: 4.65,
    speedScale: 1.33,
    survivors: 2,
    llamas: 4,
    spawnMedkit: true,
    groups: [
      { enemy: 'nest', count: 6, delay: 0.4, interval: 1.35, edge: 'corners' },
      { enemy: 'splitter', count: 13, delay: 1.0, interval: 0.75, edge: 'any' },
      { enemy: 'spitter', count: 12, delay: 2.0, interval: 0.85, edge: 'top' },
      { enemy: 'hulk', count: 7, delay: 3.4, interval: 1.55, edge: 'sides' },
      { enemy: 'tank', count: 5, delay: 5.0, interval: 1.8, edge: 'sides' },
    ],
  },
  // Level 28: Robotron 2084
  {
    level: 28,
    name: 'ROBOTRON 2084',
    subtitle: 'Classic total war — every factory & Brain deployed!',
    themeIndex: 1,
    isBoss: false,
    hpScale: 4.8,
    speedScale: 1.34,
    survivors: 6,
    llamas: 6,
    spawnMedkit: true,
    groups: [
      { enemy: 'electrode', count: 10, delay: 0.2, interval: 0.2, edge: 'any' },
      { enemy: 'brain', count: 6, delay: 0.6, interval: 2.2, edge: 'corners' },
      { enemy: 'spheroid', count: 4, delay: 1.4, interval: 3.2, edge: 'corners' },
      { enemy: 'quark', count: 3, delay: 2.6, interval: 3.8, edge: 'sides' },
      { enemy: 'hulk', count: 8, delay: 1.8, interval: 1.4, edge: 'any' },
      { enemy: 'grunt', count: 20, delay: 0.3, interval: 0.42, edge: 'any' },
    ],
  },
  // Level 29: Event Horizon
  {
    level: 29,
    name: 'EVENT HORIZON',
    subtitle: 'Final gauntlet before the Singularity Core!',
    themeIndex: 7,
    isBoss: false,
    hpScale: 4.95,
    speedScale: 1.35,
    survivors: 3,
    llamas: 3,
    starterWeaponDrop: 'plasma_cannon',
    spawnMedkit: true,
    groups: [
      { enemy: 'nest', count: 4, delay: 0.4, interval: 1.6, edge: 'corners' },
      { enemy: 'spheroid', count: 4, delay: 1.0, interval: 3.0, edge: 'corners' },
      { enemy: 'quark', count: 3, delay: 2.2, interval: 3.6, edge: 'sides' },
      { enemy: 'enforcer', count: 10, delay: 0.8, interval: 0.95, edge: 'any' },
      { enemy: 'stalker', count: 12, delay: 2.0, interval: 0.8, edge: 'sides' },
      { enemy: 'tank', count: 7, delay: 3.8, interval: 1.6, edge: 'top' },
      { enemy: 'spitter', count: 9, delay: 5.2, interval: 0.9, edge: 'any' },
    ],
  },
  // Level 30: Final Boss Omega Singularity
  {
    level: 30,
    name: 'OMEGA SINGULARITY',
    subtitle: 'FINAL BOSS — OMEGA-TRON & OVERSEER united!',
    themeIndex: 7,
    isBoss: true,
    hpScale: 3.85,
    speedScale: 1.28,
    survivors: 2,
    llamas: 4,
    starterWeaponDrop: 'stormcaster',
    spawnMedkit: true,
    bossSupplyInterval: 6.5,
    groups: [
      { enemy: 'boss_omegatron', count: 1, delay: 0.5, interval: 1.0, edge: 'top' },
      { enemy: 'boss_overseer', count: 1, delay: 5.0, interval: 1.0, edge: 'corners' },
      { enemy: 'enforcer', count: 4, delay: 3.5, interval: 1.9, edge: 'sides' },
      { enemy: 'stalker', count: 5, delay: 5.5, interval: 1.6, edge: 'any' },
      { enemy: 'spheroid', count: 2, delay: 6.5, interval: 4.2, edge: 'corners' },
    ],
  },
];

export function getLevelDef(levelNum: number): LevelDef {
  if (levelNum >= 1 && levelNum <= LEVELS.length) {
    return LEVELS[levelNum - 1]!;
  }
  const extra = Math.max(0, levelNum - LEVELS.length);
  const isBoss = levelNum % 5 === 0;
  const hpScale = 5.2 + extra * 0.24;
  const speedScale = Math.min(1.48, 1.36 + extra * 0.015);

  if (isBoss) {
    return {
      level: levelNum,
      name: `OVERDRIVE ${levelNum}`,
      subtitle: 'ENDLESS BOSS SECTOR',
      themeIndex: levelNum % 8,
      isBoss: true,
      hpScale,
      speedScale,
      survivors: 2,
      llamas: 2,
      spawnMedkit: true,
      bossSupplyInterval: 8,
      groups: [
        {
          enemy: levelNum % 10 === 0 ? 'boss_omegatron' : 'boss_overseer',
          count: 1,
          delay: 0.5,
          interval: 1,
          edge: 'top',
        },
        { enemy: 'spheroid', count: 1 + Math.floor(extra / 3), delay: 3.5, interval: 4.0, edge: 'corners' },
        { enemy: 'enforcer', count: 3 + Math.floor(extra / 2), delay: 4.5, interval: 2.0, edge: 'sides' },
        { enemy: 'tank', count: 2 + Math.floor(extra / 3), delay: 6.0, interval: 2.4, edge: 'sides' },
        { enemy: 'stalker', count: 4 + Math.floor(extra / 2), delay: 7.5, interval: 1.5, edge: 'any' },
      ],
    };
  }

  return {
    level: levelNum,
    name: `OVERDRIVE ${levelNum}`,
    subtitle: 'Endless Escalation',
    themeIndex: levelNum % 8,
    isBoss: false,
    hpScale,
    speedScale,
    survivors: 2,
    llamas: 3,
    groups: [
      { enemy: 'grunt', count: 12 + extra * 2, delay: 0.3, interval: 0.42, edge: 'any' },
      { enemy: 'swarmer', count: 12 + extra * 2, delay: 1.8, interval: 0.32, edge: 'sides' },
      { enemy: 'spheroid', count: 2 + Math.floor(extra / 2), delay: 1.5, interval: 3.6, edge: 'corners' },
      { enemy: 'enforcer', count: 5 + Math.floor(extra * 0.8), delay: 1.8, interval: 1.15, edge: 'any' },
      { enemy: 'tank', count: 3 + Math.floor(extra * 0.5), delay: 3.0, interval: 2.0, edge: 'sides' },
      { enemy: 'stalker', count: 5 + Math.floor(extra * 0.7), delay: 3.5, interval: 1.0, edge: 'sides' },
      { enemy: 'hulk', count: 4 + Math.floor(extra * 0.5), delay: 4.8, interval: 1.8, edge: 'corners' },
      { enemy: 'spitter', count: 5 + Math.floor(extra * 0.6), delay: 5.2, interval: 0.95, edge: 'top' },
    ],
  };
}
