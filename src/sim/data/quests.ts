import type { PerkId, PowerupId, WeaponId } from '../types';
import type { LevelWaveGroup } from './levels';

export const QUEST_TIERS = 3;
export const QUESTS_PER_TIER = 10;

export const QUEST_TIER_NAMES: Record<1 | 2 | 3, string> = {
  1: 'OUTPOST BREACH',
  2: 'NEON FRONT',
  3: 'OMEGA PROTOCOL',
};

/** 4 kinetic starter weapons; the remaining 40 unlock by clearing Quests. */
export const STARTER_WEAPONS: readonly WeaponId[] = [
  'pulse_pistol',
  'assault_rifle',
  'scattergun',
  'rapid_smg',
];

/** 33 core starter perks (15 originals + 17 always-available Crimsonland + Buddy Droid). */
export const STARTER_PERKS: readonly PerkId[] = [
  'fast_loader',
  'sharpshooter',
  'bloody_mess',
  'swift_learner',
  'dodger',
  'regeneration',
  'thick_skinned',
  'vampiric',
  'bonus_magnet',
  'trigger_happy',
  'extended_mags',
  'long_distance_runner',
  'hot_swap',
  'shepherd',
  'ricochet',
  // Crimsonland always-available additions
  'lean_mean_exp',
  'instant_winner',
  'grim_deal',
  'fatal_lottery',
  'random_weapon',
  'anxious_loader',
  'final_revenge',
  'telekinetic',
  'perk_expert',
  'unstoppable',
  'regression_bullets',
  'infernal_contract',
  'poison_bullets',
  'fire_cough',
  'living_fortress',
  'tough_reloader',
  'lifeline_50_50',
  'buddy_droid',
];

export interface QuestDef {
  id: string; // "1.1" .. "3.10"
  index: number; // 0..29
  major: 1 | 2 | 3;
  minor: number; // 1..10
  title: string;
  subtitle: string;
  startWeapon: WeaponId;
  themeIndex: number;
  hpScale: number;
  speedScale: number;
  survivors: number;
  llamas: number;
  unlockWeapon?: WeaponId;
  unlockBonusWeapon?: WeaponId;
  unlockPerk?: PerkId;
  unlockBonusPerk?: PerkId;
  suppressPowerups?: readonly PowerupId[];
  groups: readonly LevelWaveGroup[];
}

const RAW_QUESTS: ReadonlyArray<Omit<QuestDef, 'index' | 'major' | 'minor'>> = [
  // =========================================================================
  // TIER 1: OUTPOST BREACH (1.1 - 1.10)
  // =========================================================================
  {
    id: '1.1',
    title: 'Boot Sector',
    subtitle: 'Clear the Grunts and save the llama',
    startWeapon: 'pulse_pistol',
    themeIndex: 0,
    hpScale: 0.72,
    speedScale: 0.78,
    survivors: 0,
    llamas: 1,
    unlockWeapon: 'prism_laser',
    unlockBonusWeapon: 'sawed_off',
    groups: [
      { enemy: 'grunt', count: 8, delay: 0.3, interval: 1.0, edge: 'sides' },
      { enemy: 'grunt', count: 9, delay: 9.5, interval: 0.95, edge: 'any' },
      { enemy: 'grunt', count: 10, delay: 19.5, interval: 0.9, edge: 'sides' },
      { enemy: 'grunt', count: 10, delay: 30.0, interval: 0.85, edge: 'any' },
    ],
  },
  {
    id: '1.2',
    title: 'Thermal Breach',
    subtitle: 'First spiderling surge from the flanks',
    startWeapon: 'pulse_pistol',
    themeIndex: 0,
    hpScale: 0.84,
    speedScale: 0.86,
    survivors: 1,
    llamas: 1,
    unlockWeapon: 'dragonbreath',
    unlockBonusWeapon: 'incendiary_grenade',
    unlockBonusPerk: 'bandage',
    groups: [
      { enemy: 'grunt', count: 9, delay: 0.3, interval: 0.95, edge: 'sides' },
      { enemy: 'swarmer', count: 10, delay: 9.5, interval: 0.75, edge: 'top' },
      { enemy: 'grunt', count: 10, delay: 19.5, interval: 0.85, edge: 'any' },
      { enemy: 'swarmer', count: 12, delay: 29.5, interval: 0.7, edge: 'sides' },
    ],
  },
  {
    id: '1.3',
    title: 'Target Practice',
    subtitle: 'Weave through mines, spiders & hedgehogs',
    startWeapon: 'pulse_pistol',
    themeIndex: 1,
    hpScale: 0.88,
    speedScale: 0.9,
    survivors: 0,
    llamas: 1,
    unlockWeapon: 'frag_grenade',
    unlockPerk: 'piercing_core',
    unlockBonusPerk: 'uranium_bullets',
    groups: [
      { enemy: 'electrode', count: 5, delay: 0.1, interval: 0.25, edge: 'any' },
      { enemy: 'swarmer', count: 12, delay: 0.5, interval: 0.72, edge: 'sides' },
      { enemy: 'spiker', count: 4, delay: 10.5, interval: 1.6, edge: 'corners' },
      { enemy: 'swarmer', count: 14, delay: 19.5, interval: 0.65, edge: 'any' },
      { enemy: 'spiker', count: 5, delay: 30.0, interval: 1.5, edge: 'sides' },
    ],
  },
  {
    id: '1.4',
    title: 'Venom Alley',
    subtitle: 'Dodging acid bolts in tight formation',
    startWeapon: 'pulse_pistol',
    themeIndex: 1,
    hpScale: 0.94,
    speedScale: 0.92,
    survivors: 1,
    llamas: 0,
    unlockWeapon: 'venom_needler',
    unlockBonusWeapon: 'ion_rifle',
    groups: [
      { enemy: 'swarmer', count: 12, delay: 0.4, interval: 0.75, edge: 'sides' },
      { enemy: 'spitter', count: 4, delay: 6.0, interval: 2.2, edge: 'top' },
      { enemy: 'grunt', count: 10, delay: 15.0, interval: 0.8, edge: 'any' },
      { enemy: 'spitter', count: 5, delay: 23.0, interval: 1.8, edge: 'sides' },
      { enemy: 'swarmer', count: 14, delay: 30.5, interval: 0.65, edge: 'any' },
    ],
  },
  {
    id: '1.5',
    title: 'Llama Rescue',
    subtitle: 'Intercept the Brains before they mutate',
    startWeapon: 'pulse_pistol',
    themeIndex: 2,
    hpScale: 0.96,
    speedScale: 0.92,
    survivors: 2,
    llamas: 2,
    unlockWeapon: 'grenade_launcher',
    unlockPerk: 'pyromaniac',
    unlockBonusPerk: 'doctor',
    groups: [
      { enemy: 'grunt', count: 11, delay: 0.3, interval: 0.82, edge: 'any' },
      { enemy: 'brain', count: 2, delay: 7.5, interval: 4.5, edge: 'corners' },
      { enemy: 'grunt', count: 12, delay: 17.5, interval: 0.78, edge: 'sides' },
      { enemy: 'brain', count: 2, delay: 26.5, interval: 4.5, edge: 'top' },
      { enemy: 'grunt', count: 10, delay: 32.0, interval: 0.75, edge: 'any' },
    ],
  },
  {
    id: '1.6',
    title: 'Corrosion Pit',
    subtitle: 'Heavy Hulks backed by acid spitters',
    startWeapon: 'pulse_pistol',
    themeIndex: 2,
    hpScale: 1.02,
    speedScale: 0.94,
    survivors: 1,
    llamas: 1,
    unlockWeapon: 'acid_sprayer',
    unlockBonusWeapon: 'blow_torch',
    groups: [
      { enemy: 'grunt', count: 10, delay: 0.3, interval: 0.82, edge: 'any' },
      { enemy: 'hulk', count: 2, delay: 6.5, interval: 3.4, edge: 'sides' },
      { enemy: 'spitter', count: 4, delay: 12.5, interval: 2.0, edge: 'top' },
      { enemy: 'grunt', count: 12, delay: 21.0, interval: 0.78, edge: 'sides' },
      { enemy: 'hulk', count: 3, delay: 29.0, interval: 3.0, edge: 'corners' },
      { enemy: 'spitter', count: 4, delay: 33.0, interval: 1.9, edge: 'top' },
    ],
  },
  {
    id: '1.7',
    title: 'Bio-Hazard',
    subtitle: 'Burn out the Swarm Nests fast',
    startWeapon: 'pulse_pistol',
    themeIndex: 1,
    hpScale: 1.06,
    speedScale: 0.96,
    survivors: 1,
    llamas: 1,
    unlockWeapon: 'acid_grenade',
    unlockPerk: 'toxic_avenger',
    unlockBonusPerk: 'monster_vision',
    groups: [
      { enemy: 'swarmer', count: 12, delay: 0.4, interval: 0.72, edge: 'sides' },
      { enemy: 'nest', count: 2, delay: 5.5, interval: 3.5, edge: 'corners' },
      { enemy: 'swarmer', count: 14, delay: 16.0, interval: 0.65, edge: 'any' },
      { enemy: 'nest', count: 1, delay: 26.5, interval: 2.0, edge: 'top' },
      { enemy: 'spitter', count: 4, delay: 31.0, interval: 1.8, edge: 'sides' },
    ],
  },
  {
    id: '1.8',
    title: 'Static Shock',
    subtitle: 'Mines, Spike Hedgehogs & Iron Hulks',
    startWeapon: 'pulse_pistol',
    themeIndex: 3,
    hpScale: 1.1,
    speedScale: 0.98,
    survivors: 1,
    llamas: 1,
    unlockWeapon: 'arc_tesla',
    unlockBonusPerk: 'bonus_economist',
    groups: [
      { enemy: 'electrode', count: 6, delay: 0.1, interval: 0.25, edge: 'any' },
      { enemy: 'grunt', count: 12, delay: 0.5, interval: 0.75, edge: 'sides' },
      { enemy: 'spiker', count: 4, delay: 10.5, interval: 1.6, edge: 'corners' },
      { enemy: 'hulk', count: 3, delay: 18.0, interval: 2.8, edge: 'top' },
      { enemy: 'grunt', count: 12, delay: 26.0, interval: 0.72, edge: 'any' },
      { enemy: 'spiker', count: 5, delay: 34.0, interval: 1.4, edge: 'sides' },
    ],
  },
  {
    id: '1.9',
    title: 'Short Circuit',
    subtitle: 'Enforcers & Spheroid factories flank the grid',
    startWeapon: 'pulse_pistol',
    themeIndex: 3,
    hpScale: 1.14,
    speedScale: 0.99,
    survivors: 2,
    llamas: 1,
    unlockWeapon: 'emp_grenade',
    unlockPerk: 'high_voltage',
    unlockBonusPerk: 'hot_tempered',
    groups: [
      { enemy: 'grunt', count: 12, delay: 0.3, interval: 0.72, edge: 'any' },
      { enemy: 'enforcer', count: 3, delay: 8.5, interval: 2.2, edge: 'sides' },
      { enemy: 'spheroid', count: 2, delay: 17.5, interval: 3.5, edge: 'corners' },
      { enemy: 'brain', count: 2, delay: 24.5, interval: 4.0, edge: 'top' },
      { enemy: 'enforcer', count: 4, delay: 31.5, interval: 1.9, edge: 'sides' },
    ],
  },
  {
    id: '1.10',
    title: 'Overseer Prototype',
    subtitle: 'BOSS — No Freeze allowed!',
    startWeapon: 'pulse_pistol',
    themeIndex: 4,
    hpScale: 1.0,
    speedScale: 0.96,
    survivors: 1,
    llamas: 1,
    unlockWeapon: 'emp_disruptor',
    unlockBonusWeapon: 'rocket_launcher',
    suppressPowerups: ['freeze'],
    groups: [
      { enemy: 'grunt', count: 8, delay: 0.4, interval: 0.95, edge: 'sides' },
      { enemy: 'boss_overseer', count: 1, delay: 4.5, interval: 1.0, edge: 'top' },
      { enemy: 'grunt', count: 8, delay: 18.0, interval: 1.2, edge: 'any' },
      { enemy: 'enforcer', count: 2, delay: 31.0, interval: 3.0, edge: 'sides' },
      { enemy: 'swarmer', count: 10, delay: 39.0, interval: 0.75, edge: 'corners' },
    ],
  },

  // =========================================================================
  // TIER 2: NEON FRONT (2.1 - 2.10)
  // =========================================================================
  {
    id: '2.1',
    title: 'Two Fronts',
    subtitle: 'Side-wall assault with Spheroid factories',
    startWeapon: 'pulse_pistol',
    themeIndex: 0,
    hpScale: 1.12,
    speedScale: 0.99,
    survivors: 1,
    llamas: 1,
    unlockPerk: 'emp_overcharge',
    unlockBonusWeapon: 'pulse_gun',
    unlockBonusPerk: 'barrel_greaser',
    groups: [
      { enemy: 'grunt', count: 12, delay: 0.3, interval: 0.75, edge: 'sides' },
      { enemy: 'enforcer', count: 4, delay: 12.0, interval: 2.0, edge: 'sides' },
      { enemy: 'grunt', count: 12, delay: 23.0, interval: 0.72, edge: 'any' },
      { enemy: 'spheroid', count: 2, delay: 34.0, interval: 3.8, edge: 'corners' },
      { enemy: 'enforcer', count: 4, delay: 46.0, interval: 1.8, edge: 'sides' },
      { enemy: 'grunt', count: 12, delay: 56.0, interval: 0.68, edge: 'sides' },
    ],
  },
  {
    id: '2.2',
    title: 'Time Warp',
    subtitle: 'Phase Stalkers telegraph before dashing',
    startWeapon: 'pulse_pistol',
    themeIndex: 5,
    hpScale: 1.18,
    speedScale: 1.0,
    survivors: 1,
    llamas: 1,
    unlockWeapon: 'chrono_carbine',
    unlockBonusWeapon: 'multi_plasma',
    groups: [
      { enemy: 'swarmer', count: 14, delay: 0.3, interval: 0.68, edge: 'any' },
      { enemy: 'stalker', count: 4, delay: 11.5, interval: 2.0, edge: 'sides' },
      { enemy: 'swarmer', count: 16, delay: 24.0, interval: 0.62, edge: 'sides' },
      { enemy: 'stalker', count: 5, delay: 38.0, interval: 1.8, edge: 'corners' },
      { enemy: 'grunt', count: 12, delay: 51.0, interval: 0.65, edge: 'top' },
      { enemy: 'stalker', count: 4, delay: 62.0, interval: 1.6, edge: 'sides' },
    ],
  },
  {
    id: '2.3',
    title: 'Chrono Drift',
    subtitle: 'Stalkers, Spitters, Hedgehogs & Hulks',
    startWeapon: 'pulse_pistol',
    themeIndex: 3,
    hpScale: 1.22,
    speedScale: 1.02,
    survivors: 1,
    llamas: 1,
    unlockPerk: 'chrono_mastery',
    unlockBonusWeapon: 'jackhammer',
    unlockBonusPerk: 'veins_of_poison',
    groups: [
      { enemy: 'swarmer', count: 12, delay: 0.3, interval: 0.7, edge: 'sides' },
      { enemy: 'spiker', count: 5, delay: 11.5, interval: 1.6, edge: 'corners' },
      { enemy: 'stalker', count: 5, delay: 23.5, interval: 1.8, edge: 'sides' },
      { enemy: 'spitter', count: 5, delay: 36.0, interval: 1.6, edge: 'top' },
      { enemy: 'hulk', count: 3, delay: 48.0, interval: 2.8, edge: 'sides' },
      { enemy: 'spiker', count: 6, delay: 59.0, interval: 1.35, edge: 'any' },
    ],
  },
  {
    id: '2.4',
    title: 'Shrink Ray Blues',
    subtitle: 'Quark foundries & splitting bio-mass',
    startWeapon: 'pulse_pistol',
    themeIndex: 2,
    hpScale: 1.22,
    speedScale: 1.02,
    survivors: 1,
    llamas: 1,
    unlockWeapon: 'shrinkifier',
    unlockBonusWeapon: 'blade_gun',
    unlockBonusPerk: 'perk_master',
    groups: [
      { enemy: 'grunt', count: 12, delay: 0.3, interval: 0.7, edge: 'any' },
      { enemy: 'splitter', count: 6, delay: 12.5, interval: 1.5, edge: 'sides' },
      { enemy: 'hulk', count: 3, delay: 25.0, interval: 2.8, edge: 'top' },
      { enemy: 'quark', count: 2, delay: 37.5, interval: 4.0, edge: 'corners' },
      { enemy: 'splitter', count: 6, delay: 50.0, interval: 1.35, edge: 'any' },
      { enemy: 'hulk', count: 3, delay: 60.0, interval: 2.5, edge: 'sides' },
    ],
  },
  {
    id: '2.5',
    title: 'Nuclear Glow',
    subtitle: 'Swarms, Mutants & Spheroid factories',
    startWeapon: 'pulse_pistol',
    themeIndex: 6,
    hpScale: 1.24,
    speedScale: 1.03,
    survivors: 1,
    llamas: 1,
    unlockPerk: 'radioactive',
    unlockBonusWeapon: 'ion_minigun',
    unlockBonusPerk: 'ninja',
    groups: [
      { enemy: 'swarmer', count: 16, delay: 0.3, interval: 0.62, edge: 'any' },
      { enemy: 'prog', count: 6, delay: 13.0, interval: 1.5, edge: 'sides' },
      { enemy: 'spheroid', count: 2, delay: 26.5, interval: 4.0, edge: 'corners' },
      { enemy: 'swarmer', count: 18, delay: 39.0, interval: 0.55, edge: 'top' },
      { enemy: 'prog', count: 7, delay: 52.0, interval: 1.3, edge: 'sides' },
      { enemy: 'swarmer', count: 14, delay: 62.0, interval: 0.55, edge: 'any' },
    ],
  },
  {
    id: '2.6',
    title: 'Lead Rain',
    subtitle: 'Start with Rapid SMG — hold off the Tanks',
    startWeapon: 'rapid_smg',
    themeIndex: 0,
    hpScale: 1.28,
    speedScale: 1.04,
    survivors: 1,
    llamas: 1,
    unlockWeapon: 'vulcan_minigun',
    unlockBonusWeapon: 'mean_minigun',
    unlockBonusPerk: 'ammunition_within',
    groups: [
      { enemy: 'grunt', count: 16, delay: 0.3, interval: 0.6, edge: 'top' },
      { enemy: 'spitter', count: 5, delay: 12.5, interval: 1.6, edge: 'sides' },
      { enemy: 'tank', count: 3, delay: 26.0, interval: 3.0, edge: 'corners' },
      { enemy: 'grunt', count: 18, delay: 39.5, interval: 0.52, edge: 'any' },
      { enemy: 'tank', count: 3, delay: 53.0, interval: 2.6, edge: 'sides' },
      { enemy: 'grunt', count: 14, delay: 62.0, interval: 0.55, edge: 'top' },
    ],
  },
  {
    id: '2.7',
    title: 'Gaze of Steel',
    subtitle: 'Stalkers, Hedgehogs & M-Set fractals',
    startWeapon: 'pulse_pistol',
    themeIndex: 5,
    hpScale: 1.26,
    speedScale: 1.03,
    survivors: 1,
    llamas: 1,
    unlockPerk: 'evil_eyes',
    unlockBonusWeapon: 'seeker_rockets',
    groups: [
      { enemy: 'grunt', count: 12, delay: 0.3, interval: 0.72, edge: 'any' },
      { enemy: 'stalker', count: 5, delay: 12.5, interval: 1.8, edge: 'sides' },
      { enemy: 'spiker', count: 5, delay: 25.0, interval: 1.5, edge: 'corners' },
      { enemy: 'mandelbrot', count: 2, delay: 38.0, interval: 4.0, edge: 'top' },
      { enemy: 'hulk', count: 3, delay: 50.0, interval: 2.5, edge: 'sides' },
      { enemy: 'stalker', count: 5, delay: 60.0, interval: 1.4, edge: 'corners' },
    ],
  },
  {
    id: '2.8',
    title: 'Split Decision',
    subtitle: 'Splitters, Nests & Quarks — No Freeze!',
    startWeapon: 'pulse_pistol',
    themeIndex: 6,
    hpScale: 1.28,
    speedScale: 1.04,
    survivors: 1,
    llamas: 1,
    unlockWeapon: 'splitter_gun',
    unlockBonusPerk: 'highlander',
    suppressPowerups: ['freeze'],
    groups: [
      { enemy: 'swarmer', count: 14, delay: 0.3, interval: 0.65, edge: 'any' },
      { enemy: 'nest', count: 2, delay: 11.5, interval: 3.5, edge: 'corners' },
      { enemy: 'splitter', count: 7, delay: 24.0, interval: 1.4, edge: 'sides' },
      { enemy: 'quark', count: 2, delay: 38.0, interval: 4.2, edge: 'corners' },
      { enemy: 'splitter', count: 7, delay: 51.0, interval: 1.25, edge: 'any' },
      { enemy: 'swarmer', count: 14, delay: 62.0, interval: 0.55, edge: 'sides' },
    ],
  },
  {
    id: '2.9',
    title: 'Contagion',
    subtitle: 'Brains, Progs & M-Set fractals swarm in',
    startWeapon: 'pulse_pistol',
    themeIndex: 2,
    hpScale: 1.3,
    speedScale: 1.04,
    survivors: 2,
    llamas: 2,
    unlockWeapon: 'siege_mortar',
    unlockPerk: 'plaguebearer',
    unlockBonusPerk: 'jinxed',
    groups: [
      { enemy: 'swarmer', count: 14, delay: 0.3, interval: 0.62, edge: 'any' },
      { enemy: 'brain', count: 2, delay: 12.0, interval: 4.0, edge: 'corners' },
      { enemy: 'prog', count: 7, delay: 24.0, interval: 1.35, edge: 'sides' },
      { enemy: 'mandelbrot', count: 2, delay: 37.5, interval: 4.0, edge: 'top' },
      { enemy: 'splitter', count: 7, delay: 50.0, interval: 1.3, edge: 'any' },
      { enemy: 'brain', count: 2, delay: 61.0, interval: 3.2, edge: 'corners' },
    ],
  },
  {
    id: '2.10',
    title: 'Iron Citadel',
    subtitle: 'BOSS — Overseer + Tank & Enforcer escort (No Nuke)',
    startWeapon: 'pulse_pistol',
    themeIndex: 4,
    hpScale: 1.18,
    speedScale: 1.03,
    survivors: 1,
    llamas: 1,
    unlockPerk: 'elemental_catalyst',
    unlockBonusWeapon: 'plasma_minigun',
    unlockBonusPerk: 'greater_regeneration',
    suppressPowerups: ['nuke'],
    groups: [
      { enemy: 'grunt', count: 12, delay: 0.4, interval: 0.72, edge: 'sides' },
      { enemy: 'boss_overseer', count: 1, delay: 8.5, interval: 1.0, edge: 'top' },
      { enemy: 'enforcer', count: 4, delay: 20.0, interval: 2.2, edge: 'sides' },
      { enemy: 'tank', count: 2, delay: 34.0, interval: 3.8, edge: 'corners' },
      { enemy: 'hulk', count: 2, delay: 49.0, interval: 3.5, edge: 'sides' },
      { enemy: 'grunt', count: 14, delay: 60.0, interval: 0.68, edge: 'any' },
    ],
  },

  // =========================================================================
  // TIER 3: OMEGA PROTOCOL (3.1 - 3.10)
  // =========================================================================
  {
    id: '3.1',
    title: 'Rail Corridor',
    subtitle: 'Pierce columns of Tanks, Hulks & Enforcers',
    startWeapon: 'pulse_pistol',
    themeIndex: 2,
    hpScale: 1.24,
    speedScale: 1.04,
    survivors: 1,
    llamas: 1,
    unlockWeapon: 'helios_rail',
    unlockBonusWeapon: 'plasma_shotgun',
    unlockBonusPerk: 'reflex_boosted',
    groups: [
      { enemy: 'grunt', count: 12, delay: 0.3, interval: 0.7, edge: 'any' },
      { enemy: 'hulk', count: 3, delay: 13.0, interval: 2.8, edge: 'sides' },
      { enemy: 'tank', count: 3, delay: 27.0, interval: 2.6, edge: 'top' },
      { enemy: 'enforcer', count: 5, delay: 41.0, interval: 1.8, edge: 'sides' },
      { enemy: 'grunt', count: 14, delay: 56.0, interval: 0.6, edge: 'any' },
      { enemy: 'hulk', count: 3, delay: 69.0, interval: 2.5, edge: 'corners' },
      { enemy: 'enforcer', count: 4, delay: 80.0, interval: 1.7, edge: 'sides' },
    ],
  },
  {
    id: '3.2',
    title: 'Pyroclasm',
    subtitle: 'Nests, Hedgehogs, Splitters & Acid Spitters',
    startWeapon: 'pulse_pistol',
    themeIndex: 6,
    hpScale: 1.32,
    speedScale: 1.06,
    survivors: 1,
    llamas: 1,
    unlockPerk: 'pyrokinetic',
    unlockBonusWeapon: 'rocket_minigun',
    unlockBonusPerk: 'breathing_room',
    groups: [
      { enemy: 'swarmer', count: 14, delay: 0.3, interval: 0.62, edge: 'any' },
      { enemy: 'nest', count: 2, delay: 12.0, interval: 3.5, edge: 'corners' },
      { enemy: 'spiker', count: 6, delay: 26.0, interval: 1.5, edge: 'sides' },
      { enemy: 'splitter', count: 7, delay: 40.0, interval: 1.3, edge: 'any' },
      { enemy: 'spitter', count: 6, delay: 54.0, interval: 1.4, edge: 'top' },
      { enemy: 'nest', count: 2, delay: 68.0, interval: 3.0, edge: 'corners' },
      { enemy: 'swarmer', count: 16, delay: 78.0, interval: 0.55, edge: 'sides' },
    ],
  },
  {
    id: '3.3',
    title: 'Scorched Earth',
    subtitle: 'Clear the hive and armored vanguard',
    startWeapon: 'pulse_pistol',
    themeIndex: 4,
    hpScale: 1.3,
    speedScale: 1.06,
    survivors: 1,
    llamas: 2,
    unlockWeapon: 'napalm_launcher',
    unlockBonusPerk: 'my_favourite_weapon',
    groups: [
      { enemy: 'grunt', count: 14, delay: 0.3, interval: 0.66, edge: 'any' },
      { enemy: 'nest', count: 2, delay: 13.0, interval: 3.5, edge: 'corners' },
      { enemy: 'hulk', count: 4, delay: 27.0, interval: 2.3, edge: 'sides' },
      { enemy: 'grunt', count: 16, delay: 41.0, interval: 0.58, edge: 'sides' },
      { enemy: 'spitter', count: 6, delay: 55.0, interval: 1.4, edge: 'top' },
      { enemy: 'hulk', count: 3, delay: 69.0, interval: 2.4, edge: 'corners' },
      { enemy: 'grunt', count: 16, delay: 80.0, interval: 0.56, edge: 'any' },
    ],
  },
  {
    id: '3.4',
    title: 'Close Quarters',
    subtitle: 'Fast flankers & Hedgehogs in a minefield',
    startWeapon: 'pulse_pistol',
    themeIndex: 5,
    hpScale: 1.34,
    speedScale: 1.08,
    survivors: 1,
    llamas: 1,
    unlockWeapon: 'concussion_cannon',
    unlockPerk: 'mr_melee',
    unlockBonusPerk: 'angry_reloader',
    groups: [
      { enemy: 'electrode', count: 7, delay: 0.1, interval: 0.22, edge: 'any' },
      { enemy: 'swarmer', count: 14, delay: 0.4, interval: 0.6, edge: 'sides' },
      { enemy: 'stalker', count: 6, delay: 14.0, interval: 1.6, edge: 'sides' },
      { enemy: 'spiker', count: 6, delay: 28.0, interval: 1.4, edge: 'corners' },
      { enemy: 'prog', count: 8, delay: 42.0, interval: 1.25, edge: 'any' },
      { enemy: 'stalker', count: 6, delay: 56.0, interval: 1.4, edge: 'corners' },
      { enemy: 'spiker', count: 6, delay: 70.0, interval: 1.35, edge: 'sides' },
      { enemy: 'swarmer', count: 16, delay: 80.0, interval: 0.52, edge: 'any' },
    ],
  },
  {
    id: '3.5',
    title: 'Homing Barrage',
    subtitle: 'Enforcers, Spitters, Brains & M-Set fractals',
    startWeapon: 'pulse_pistol',
    themeIndex: 6,
    hpScale: 1.26,
    speedScale: 1.05,
    survivors: 2,
    llamas: 2,
    unlockWeapon: 'seeker_swarm',
    unlockBonusPerk: 'stationary_reloader',
    groups: [
      { enemy: 'grunt', count: 12, delay: 0.3, interval: 0.68, edge: 'any' },
      { enemy: 'spitter', count: 5, delay: 13.0, interval: 1.6, edge: 'top' },
      { enemy: 'enforcer', count: 5, delay: 27.0, interval: 1.8, edge: 'sides' },
      { enemy: 'mandelbrot', count: 2, delay: 41.0, interval: 3.8, edge: 'corners' },
      { enemy: 'brain', count: 3, delay: 55.0, interval: 3.0, edge: 'top' },
      { enemy: 'enforcer', count: 5, delay: 69.0, interval: 1.7, edge: 'sides' },
      { enemy: 'spitter', count: 6, delay: 80.0, interval: 1.4, edge: 'any' },
    ],
  },
  {
    id: '3.6',
    title: 'Grenadier',
    subtitle: 'Heavy wave & Quarks wrapped in mines',
    startWeapon: 'pulse_pistol',
    themeIndex: 2,
    hpScale: 1.38,
    speedScale: 1.08,
    survivors: 1,
    llamas: 1,
    unlockWeapon: 'cluster_mortar',
    unlockPerk: 'volatile_toss',
    unlockBonusPerk: 'death_clock',
    groups: [
      { enemy: 'electrode', count: 8, delay: 0.1, interval: 0.2, edge: 'any' },
      { enemy: 'grunt', count: 16, delay: 0.4, interval: 0.6, edge: 'any' },
      { enemy: 'hulk', count: 4, delay: 14.0, interval: 2.3, edge: 'sides' },
      { enemy: 'quark', count: 2, delay: 29.0, interval: 4.0, edge: 'corners' },
      { enemy: 'grunt', count: 18, delay: 43.0, interval: 0.55, edge: 'sides' },
      { enemy: 'hulk', count: 4, delay: 58.0, interval: 2.1, edge: 'top' },
      { enemy: 'quark', count: 2, delay: 71.0, interval: 3.6, edge: 'corners' },
      { enemy: 'grunt', count: 16, delay: 81.0, interval: 0.52, edge: 'any' },
    ],
  },
  {
    id: '3.7',
    title: 'Eye of the Storm',
    subtitle: 'Spheroids, M-Set fractals & elite strike team',
    startWeapon: 'pulse_pistol',
    themeIndex: 3,
    hpScale: 1.32,
    speedScale: 1.07,
    survivors: 1,
    llamas: 1,
    unlockWeapon: 'stormcaster',
    unlockBonusWeapon: 'ion_cannon',
    groups: [
      { enemy: 'grunt', count: 14, delay: 0.3, interval: 0.62, edge: 'any' },
      { enemy: 'enforcer', count: 5, delay: 14.0, interval: 1.8, edge: 'sides' },
      { enemy: 'spheroid', count: 2, delay: 28.0, interval: 3.8, edge: 'corners' },
      { enemy: 'stalker', count: 6, delay: 42.0, interval: 1.5, edge: 'sides' },
      { enemy: 'mandelbrot', count: 2, delay: 55.0, interval: 3.6, edge: 'top' },
      { enemy: 'splitter', count: 7, delay: 69.0, interval: 1.25, edge: 'any' },
      { enemy: 'enforcer', count: 5, delay: 80.0, interval: 1.6, edge: 'sides' },
    ],
  },
  {
    id: '3.8',
    title: 'Living Fortress',
    subtitle: 'All-direction siege led by Robotron Tanks',
    startWeapon: 'pulse_pistol',
    themeIndex: 7,
    hpScale: 1.38,
    speedScale: 1.08,
    survivors: 2,
    llamas: 2,
    unlockPerk: 'man_bomb',
    unlockBonusWeapon: 'gauss_shotgun',
    groups: [
      { enemy: 'grunt', count: 16, delay: 0.3, interval: 0.58, edge: 'any' },
      { enemy: 'stalker', count: 6, delay: 14.0, interval: 1.6, edge: 'sides' },
      { enemy: 'tank', count: 3, delay: 28.0, interval: 2.8, edge: 'corners' },
      { enemy: 'spitter', count: 6, delay: 42.0, interval: 1.4, edge: 'top' },
      { enemy: 'hulk', count: 4, delay: 56.0, interval: 2.2, edge: 'sides' },
      { enemy: 'tank', count: 3, delay: 69.0, interval: 2.5, edge: 'corners' },
      { enemy: 'grunt', count: 16, delay: 81.0, interval: 0.54, edge: 'any' },
    ],
  },
  {
    id: '3.9',
    title: 'High Risk',
    subtitle: 'Start with Prism Laser — total swarm & Quarks',
    startWeapon: 'prism_laser',
    themeIndex: 4,
    hpScale: 1.42,
    speedScale: 1.09,
    survivors: 2,
    llamas: 2,
    unlockPerk: 'glass_cannon',
    unlockBonusWeapon: 'ion_shotgun',
    groups: [
      { enemy: 'grunt', count: 14, delay: 0.3, interval: 0.58, edge: 'any' },
      { enemy: 'nest', count: 2, delay: 12.5, interval: 3.4, edge: 'corners' },
      { enemy: 'brain', count: 3, delay: 26.5, interval: 3.0, edge: 'top' },
      { enemy: 'enforcer', count: 6, delay: 40.5, interval: 1.5, edge: 'sides' },
      { enemy: 'quark', count: 2, delay: 54.5, interval: 3.8, edge: 'corners' },
      { enemy: 'stalker', count: 6, delay: 68.5, interval: 1.4, edge: 'any' },
      { enemy: 'enforcer', count: 4, delay: 80.5, interval: 1.5, edge: 'sides' },
    ],
  },
  {
    id: '3.10',
    title: 'Omega Protocol',
    subtitle: 'FINAL BOSS — No Nuke or Freeze!',
    startWeapon: 'pulse_pistol',
    themeIndex: 7,
    hpScale: 1.28,
    speedScale: 1.06,
    survivors: 2,
    llamas: 2,
    unlockPerk: 'ion_nova',
    unlockBonusWeapon: 'plasma_cannon',
    suppressPowerups: ['nuke', 'freeze'],
    groups: [
      { enemy: 'grunt', count: 12, delay: 0.4, interval: 0.65, edge: 'sides' },
      { enemy: 'boss_omegatron', count: 1, delay: 9.0, interval: 1.0, edge: 'top' },
      { enemy: 'enforcer', count: 4, delay: 24.0, interval: 2.2, edge: 'sides' },
      { enemy: 'spheroid', count: 2, delay: 39.0, interval: 4.0, edge: 'corners' },
      { enemy: 'stalker', count: 5, delay: 54.0, interval: 2.0, edge: 'corners' },
      { enemy: 'grunt', count: 14, delay: 69.0, interval: 0.62, edge: 'any' },
      { enemy: 'enforcer', count: 4, delay: 82.0, interval: 1.8, edge: 'sides' },
    ],
  },
];

/**
 * You keep one perk per quest, so quests must outgrow a growing build. The hand-written waves above are
 * multiplied by a ramp that starts at 1x in Quest 1.1 and reaches these values in Quest 3.10.
 */
export const QUEST_RAMP = { enemies: 6, hp: 5, speed: 1.25 } as const;

const rampTo = (max: number, index: number): number =>
  1 + (max - 1) * (index / (QUEST_TIERS * QUESTS_PER_TIER - 1));

/** More enemies in the same time. Bosses stay single, and mines aren't multiplied into a wall. */
function rampGroup(g: LevelWaveGroup, enemies: number): LevelWaveGroup {
  if (g.enemy === 'electrode' || g.enemy === 'boss_overseer' || g.enemy === 'boss_omegatron') return g;
  return { ...g, count: Math.round(g.count * enemies), interval: g.interval / enemies };
}

export const QUESTS: readonly QuestDef[] = RAW_QUESTS.map((q, index) => {
  const major = (Math.floor(index / QUESTS_PER_TIER) + 1) as 1 | 2 | 3;
  const minor = (index % QUESTS_PER_TIER) + 1;
  return {
    ...q,
    index,
    major,
    minor,
    hpScale: q.hpScale * rampTo(QUEST_RAMP.hp, index),
    speedScale: q.speedScale * rampTo(QUEST_RAMP.speed, index),
    groups: q.groups.map((g) => rampGroup(g, rampTo(QUEST_RAMP.enemies, index))),
  };
});

export function getQuestById(id: string): QuestDef | undefined {
  return QUESTS.find((q) => q.id === id);
}

export function getNextQuest(id: string): QuestDef | undefined {
  const cur = getQuestById(id);
  if (!cur) return undefined;
  return QUESTS[cur.index + 1];
}

export function getStarterWeaponsSet(): Set<WeaponId> {
  return new Set(STARTER_WEAPONS);
}

export function getStarterPerksSet(): Set<PerkId> {
  return new Set(STARTER_PERKS);
}

export function getUnlockQuestForWeapon(weaponId: WeaponId): QuestDef | undefined {
  return QUESTS.find((q) => q.unlockWeapon === weaponId || q.unlockBonusWeapon === weaponId);
}

export function getUnlockQuestForPerk(perkId: PerkId): QuestDef | undefined {
  return QUESTS.find((q) => q.unlockPerk === perkId || q.unlockBonusPerk === perkId);
}
