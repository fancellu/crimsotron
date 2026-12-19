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
    llamas: 2,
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
    llamas: 2,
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
  // Level 10: Final Boss OMEGA-TRON
  {
    level: 10,
    name: 'OMEGA-TRON',
    subtitle: 'FINAL BOSS — Unleash everything!',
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
];

export function getLevelDef(levelNum: number): LevelDef {
  if (levelNum >= 1 && levelNum <= LEVELS.length) {
    return LEVELS[levelNum - 1]!;
  }
  const extra = Math.max(0, levelNum - LEVELS.length);
  const isBoss = levelNum % 5 === 0;
  const hpScale = 1.3 + extra * 0.14;
  const speedScale = Math.min(1.38, 1.08 + extra * 0.025);

  if (isBoss) {
    return {
      level: levelNum,
      name: `OVERDRIVE ${levelNum}`,
      subtitle: 'ENDLESS BOSS SECTOR',
      themeIndex: levelNum % 5,
      isBoss: true,
      hpScale,
      speedScale,
      survivors: 2,
      llamas: 2,
      spawnMedkit: true,
      bossSupplyInterval: 9,
      groups: [
        {
          enemy: levelNum % 10 === 0 ? 'boss_omegatron' : 'boss_overseer',
          count: 1,
          delay: 0.5,
          interval: 1,
          edge: 'top',
        },
        { enemy: 'enforcer', count: 2 + Math.floor(extra / 2), delay: 4.5, interval: 2.2, edge: 'sides' },
        { enemy: 'stalker', count: 3 + Math.floor(extra / 2), delay: 8.5, interval: 1.5, edge: 'any' },
      ],
    };
  }

  return {
    level: levelNum,
    name: `OVERDRIVE ${levelNum}`,
    subtitle: 'Endless Escalation',
    themeIndex: levelNum % 5,
    isBoss: false,
    hpScale,
    speedScale,
    survivors: 2,
    llamas: 2,
    groups: [
      { enemy: 'grunt', count: 10 + extra * 2, delay: 0.3, interval: 0.42, edge: 'any' },
      { enemy: 'swarmer', count: 10 + extra * 2, delay: 2.0, interval: 0.32, edge: 'sides' },
      { enemy: 'enforcer', count: 4 + Math.floor(extra * 0.8), delay: 1.8, interval: 1.2, edge: 'any' },
      { enemy: 'stalker', count: 4 + Math.floor(extra * 0.7), delay: 3.5, interval: 1.1, edge: 'sides' },
      { enemy: 'hulk', count: 3 + Math.floor(extra * 0.5), delay: 4.8, interval: 2.0, edge: 'corners' },
      { enemy: 'spitter', count: 4 + Math.floor(extra * 0.6), delay: 5.2, interval: 1.0, edge: 'top' },
    ],
  };
}
