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
      { enemy: 'grunt', count: 7, delay: 0.3, interval: 0.65, edge: 'sides' },
      { enemy: 'grunt', count: 8, delay: 5.5, interval: 0.55, edge: 'any' },
    ],
  },
  {
    id: '1.2',
    title: 'Thermal Breach',
    subtitle: 'First spiderling surge from the flanks',
    startWeapon: 'pulse_pistol',
    themeIndex: 0,
    hpScale: 0.85,
    speedScale: 0.86,
    survivors: 1,
    llamas: 1,
    unlockWeapon: 'dragonbreath',
    unlockBonusWeapon: 'incendiary_grenade',
    unlockBonusPerk: 'bandage',
    groups: [
      { enemy: 'grunt', count: 10, delay: 0.3, interval: 0.52, edge: 'sides' },
      { enemy: 'swarmer', count: 10, delay: 3.2, interval: 0.38, edge: 'top' },
      { enemy: 'grunt', count: 6, delay: 8.0, interval: 0.5, edge: 'any' },
    ],
  },
  {
    id: '1.3',
    title: 'Target Practice',
    subtitle: 'Weave through mines and spider packs',
    startWeapon: 'pulse_pistol',
    themeIndex: 1,
    hpScale: 0.9,
    speedScale: 0.9,
    survivors: 0,
    llamas: 1,
    unlockWeapon: 'frag_grenade',
    unlockPerk: 'piercing_core',
    unlockBonusPerk: 'uranium_bullets',
    groups: [
      { enemy: 'electrode', count: 4, delay: 0.1, interval: 0.2, edge: 'any' },
      { enemy: 'swarmer', count: 14, delay: 0.5, interval: 0.34, edge: 'sides' },
      { enemy: 'swarmer', count: 12, delay: 7.0, interval: 0.3, edge: 'any' },
    ],
  },
  {
    id: '1.4',
    title: 'Venom Alley',
    subtitle: 'Dodging acid bolts in tight formation',
    startWeapon: 'pulse_pistol',
    themeIndex: 1,
    hpScale: 0.98,
    speedScale: 0.92,
    survivors: 1,
    llamas: 0,
    unlockWeapon: 'venom_needler',
    unlockBonusWeapon: 'ion_rifle',
    groups: [
      { enemy: 'swarmer', count: 12, delay: 0.4, interval: 0.35, edge: 'sides' },
      { enemy: 'spitter', count: 4, delay: 1.5, interval: 1.5, edge: 'top' },
      { enemy: 'swarmer', count: 10, delay: 7.5, interval: 0.32, edge: 'any' },
    ],
  },
  {
    id: '1.5',
    title: 'Llama Rescue',
    subtitle: 'Intercept the Brains before they mutate',
    startWeapon: 'pulse_pistol',
    themeIndex: 2,
    hpScale: 1.0,
    speedScale: 0.92,
    survivors: 2,
    llamas: 2,
    unlockWeapon: 'grenade_launcher',
    unlockPerk: 'pyromaniac',
    unlockBonusPerk: 'doctor',
    groups: [
      { enemy: 'grunt', count: 12, delay: 0.3, interval: 0.46, edge: 'any' },
      { enemy: 'brain', count: 2, delay: 2.2, interval: 4.0, edge: 'corners' },
      { enemy: 'grunt', count: 8, delay: 7.8, interval: 0.45, edge: 'sides' },
    ],
  },
  {
    id: '1.6',
    title: 'Corrosion Pit',
    subtitle: 'Heavy Hulks backed by acid spitters',
    startWeapon: 'pulse_pistol',
    themeIndex: 2,
    hpScale: 1.08,
    speedScale: 0.95,
    survivors: 1,
    llamas: 1,
    unlockWeapon: 'acid_sprayer',
    unlockBonusWeapon: 'blow_torch',
    groups: [
      { enemy: 'hulk', count: 3, delay: 0.8, interval: 2.4, edge: 'sides' },
      { enemy: 'spitter', count: 5, delay: 1.2, interval: 1.4, edge: 'top' },
      { enemy: 'grunt', count: 12, delay: 0.4, interval: 0.48, edge: 'any' },
    ],
  },
  {
    id: '1.7',
    title: 'Bio-Hazard',
    subtitle: 'Burn out the Swarm Nests fast',
    startWeapon: 'pulse_pistol',
    themeIndex: 1,
    hpScale: 1.12,
    speedScale: 0.96,
    survivors: 1,
    llamas: 1,
    unlockWeapon: 'acid_grenade',
    unlockPerk: 'toxic_avenger',
    unlockBonusPerk: 'monster_vision',
    groups: [
      { enemy: 'nest', count: 2, delay: 0.4, interval: 1.2, edge: 'corners' },
      { enemy: 'swarmer', count: 16, delay: 1.0, interval: 0.35, edge: 'sides' },
      { enemy: 'swarmer', count: 12, delay: 8.5, interval: 0.3, edge: 'any' },
    ],
  },
  {
    id: '1.8',
    title: 'Static Shock',
    subtitle: 'Minefield ambush with Iron Hulks',
    startWeapon: 'pulse_pistol',
    themeIndex: 3,
    hpScale: 1.15,
    speedScale: 0.98,
    survivors: 1,
    llamas: 1,
    unlockWeapon: 'arc_tesla',
    unlockBonusPerk: 'bonus_economist',
    groups: [
      { enemy: 'electrode', count: 6, delay: 0.1, interval: 0.18, edge: 'any' },
      { enemy: 'grunt', count: 14, delay: 0.5, interval: 0.44, edge: 'sides' },
      { enemy: 'hulk', count: 3, delay: 3.0, interval: 2.2, edge: 'top' },
    ],
  },
  {
    id: '1.9',
    title: 'Short Circuit',
    subtitle: 'Shield Enforcers flank the grid',
    startWeapon: 'pulse_pistol',
    themeIndex: 3,
    hpScale: 1.2,
    speedScale: 1.0,
    survivors: 2,
    llamas: 1,
    unlockWeapon: 'emp_grenade',
    unlockPerk: 'high_voltage',
    unlockBonusPerk: 'hot_tempered',
    groups: [
      { enemy: 'enforcer', count: 4, delay: 0.6, interval: 1.6, edge: 'sides' },
      { enemy: 'brain', count: 2, delay: 2.0, interval: 4.0, edge: 'corners' },
      { enemy: 'grunt', count: 14, delay: 0.4, interval: 0.42, edge: 'any' },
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
      { enemy: 'boss_overseer', count: 1, delay: 0.5, interval: 1.0, edge: 'top' },
      { enemy: 'grunt', count: 8, delay: 4.0, interval: 1.6, edge: 'sides' },
    ],
  },

  // =========================================================================
  // TIER 2: NEON FRONT (2.1 - 2.10)
  // =========================================================================
  {
    id: '2.1',
    title: 'Two Fronts',
    subtitle: 'Side-wall assault of bots & enforcers',
    startWeapon: 'pulse_pistol',
    themeIndex: 0,
    hpScale: 1.22,
    speedScale: 1.02,
    survivors: 1,
    llamas: 1,
    unlockPerk: 'emp_overcharge',
    unlockBonusWeapon: 'pulse_gun',
    unlockBonusPerk: 'barrel_greaser',
    groups: [
      { enemy: 'grunt', count: 16, delay: 0.3, interval: 0.38, edge: 'sides' },
      { enemy: 'enforcer', count: 5, delay: 2.2, interval: 1.4, edge: 'sides' },
      { enemy: 'grunt', count: 10, delay: 9.0, interval: 0.36, edge: 'sides' },
    ],
  },
  {
    id: '2.2',
    title: 'Time Warp',
    subtitle: 'Phase Stalkers telegraph before dashing',
    startWeapon: 'pulse_pistol',
    themeIndex: 3,
    hpScale: 1.24,
    speedScale: 1.02,
    survivors: 1,
    llamas: 1,
    unlockWeapon: 'chrono_carbine',
    unlockBonusWeapon: 'multi_plasma',
    groups: [
      { enemy: 'stalker', count: 5, delay: 0.5, interval: 1.4, edge: 'sides' },
      { enemy: 'swarmer', count: 18, delay: 1.0, interval: 0.32, edge: 'any' },
      { enemy: 'stalker', count: 4, delay: 8.5, interval: 1.3, edge: 'corners' },
    ],
  },
  {
    id: '2.3',
    title: 'Chrono Drift',
    subtitle: 'Outmaneuver Stalkers, Spitters & Hulks',
    startWeapon: 'pulse_pistol',
    themeIndex: 3,
    hpScale: 1.28,
    speedScale: 1.04,
    survivors: 1,
    llamas: 1,
    unlockPerk: 'chrono_mastery',
    unlockBonusWeapon: 'jackhammer',
    unlockBonusPerk: 'veins_of_poison',
    groups: [
      { enemy: 'stalker', count: 5, delay: 0.5, interval: 1.3, edge: 'corners' },
      { enemy: 'spitter', count: 6, delay: 1.2, interval: 1.2, edge: 'top' },
      { enemy: 'hulk', count: 3, delay: 3.5, interval: 2.1, edge: 'sides' },
    ],
  },
  {
    id: '2.4',
    title: 'Shrink Ray Blues',
    subtitle: 'Big armor meets splitting bio-mass',
    startWeapon: 'pulse_pistol',
    themeIndex: 2,
    hpScale: 1.28,
    speedScale: 1.04,
    survivors: 1,
    llamas: 1,
    unlockWeapon: 'shrinkifier',
    unlockBonusWeapon: 'blade_gun',
    unlockBonusPerk: 'perk_master',
    groups: [
      { enemy: 'hulk', count: 4, delay: 0.6, interval: 2.2, edge: 'sides' },
      { enemy: 'splitter', count: 7, delay: 1.2, interval: 1.0, edge: 'any' },
      { enemy: 'hulk', count: 2, delay: 9.0, interval: 2.0, edge: 'top' },
    ],
  },
  {
    id: '2.5',
    title: 'Nuclear Glow',
    subtitle: 'Dense swarm of spiderlings and progs',
    startWeapon: 'pulse_pistol',
    themeIndex: 1,
    hpScale: 1.3,
    speedScale: 1.05,
    survivors: 1,
    llamas: 1,
    unlockPerk: 'radioactive',
    unlockBonusWeapon: 'ion_minigun',
    unlockBonusPerk: 'ninja',
    groups: [
      { enemy: 'swarmer', count: 22, delay: 0.3, interval: 0.28, edge: 'any' },
      { enemy: 'prog', count: 6, delay: 2.5, interval: 1.1, edge: 'sides' },
      { enemy: 'swarmer', count: 14, delay: 9.5, interval: 0.26, edge: 'top' },
    ],
  },
  {
    id: '2.6',
    title: 'Lead Rain',
    subtitle: 'Start with Rapid SMG — hold the front',
    startWeapon: 'rapid_smg',
    themeIndex: 0,
    hpScale: 1.34,
    speedScale: 1.06,
    survivors: 1,
    llamas: 1,
    unlockWeapon: 'vulcan_minigun',
    unlockBonusWeapon: 'mean_minigun',
    unlockBonusPerk: 'ammunition_within',
    groups: [
      { enemy: 'grunt', count: 20, delay: 0.3, interval: 0.34, edge: 'top' },
      { enemy: 'spitter', count: 7, delay: 2.0, interval: 1.1, edge: 'sides' },
      { enemy: 'grunt', count: 14, delay: 9.0, interval: 0.34, edge: 'any' },
    ],
  },
  {
    id: '2.7',
    title: 'Gaze of Steel',
    subtitle: 'Freeze the threats right in your crosshairs',
    startWeapon: 'pulse_pistol',
    themeIndex: 3,
    hpScale: 1.35,
    speedScale: 1.06,
    survivors: 1,
    llamas: 1,
    unlockPerk: 'evil_eyes',
    unlockBonusWeapon: 'seeker_rockets',
    groups: [
      { enemy: 'stalker', count: 7, delay: 0.4, interval: 1.2, edge: 'sides' },
      { enemy: 'hulk', count: 4, delay: 2.2, interval: 2.0, edge: 'corners' },
      { enemy: 'stalker', count: 4, delay: 10.0, interval: 1.1, edge: 'top' },
    ],
  },
  {
    id: '2.8',
    title: 'Split Decision',
    subtitle: 'Splitters & Nests — No Freeze drops!',
    startWeapon: 'pulse_pistol',
    themeIndex: 1,
    hpScale: 1.36,
    speedScale: 1.06,
    survivors: 1,
    llamas: 1,
    unlockWeapon: 'splitter_gun',
    unlockBonusPerk: 'highlander',
    suppressPowerups: ['freeze'],
    groups: [
      { enemy: 'nest', count: 2, delay: 0.4, interval: 1.5, edge: 'corners' },
      { enemy: 'splitter', count: 8, delay: 1.0, interval: 0.95, edge: 'any' },
      { enemy: 'splitter', count: 5, delay: 9.5, interval: 0.9, edge: 'sides' },
    ],
  },
  {
    id: '2.9',
    title: 'Contagion',
    subtitle: 'Brains, Progs & Splitters everywhere',
    startWeapon: 'pulse_pistol',
    themeIndex: 2,
    hpScale: 1.38,
    speedScale: 1.07,
    survivors: 2,
    llamas: 2,
    unlockWeapon: 'siege_mortar',
    unlockPerk: 'plaguebearer',
    unlockBonusPerk: 'jinxed',
    groups: [
      { enemy: 'brain', count: 3, delay: 0.6, interval: 2.8, edge: 'corners' },
      { enemy: 'prog', count: 8, delay: 1.4, interval: 0.9, edge: 'sides' },
      { enemy: 'splitter', count: 7, delay: 4.5, interval: 0.95, edge: 'any' },
    ],
  },
  {
    id: '2.10',
    title: 'Iron Citadel',
    subtitle: 'BOSS — Overseer + armored escort (No Nuke)',
    startWeapon: 'pulse_pistol',
    themeIndex: 4,
    hpScale: 1.25,
    speedScale: 1.05,
    survivors: 1,
    llamas: 1,
    unlockPerk: 'elemental_catalyst',
    unlockBonusWeapon: 'plasma_minigun',
    unlockBonusPerk: 'greater_regeneration',
    suppressPowerups: ['nuke'],
    groups: [
      { enemy: 'boss_overseer', count: 1, delay: 0.5, interval: 1.0, edge: 'top' },
      { enemy: 'enforcer', count: 4, delay: 3.5, interval: 1.8, edge: 'sides' },
      { enemy: 'hulk', count: 2, delay: 7.5, interval: 2.5, edge: 'corners' },
    ],
  },

  // =========================================================================
  // TIER 3: OMEGA PROTOCOL (3.1 - 3.10)
  // =========================================================================
  {
    id: '3.1',
    title: 'Rail Corridor',
    subtitle: 'Pierce lines of Hulks & Enforcers',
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
      { enemy: 'grunt', count: 8, delay: 0.3, interval: 0.45, edge: 'any' },
      { enemy: 'hulk', count: 4, delay: 1.2, interval: 2.2, edge: 'sides' },
      { enemy: 'enforcer', count: 5, delay: 2.2, interval: 1.5, edge: 'top' },
      { enemy: 'hulk', count: 2, delay: 10.5, interval: 2.2, edge: 'any' },
    ],
  },
  {
    id: '3.2',
    title: 'Pyroclasm',
    subtitle: 'Nests, Splitters & Acid Spitters',
    startWeapon: 'pulse_pistol',
    themeIndex: 4,
    hpScale: 1.46,
    speedScale: 1.1,
    survivors: 1,
    llamas: 1,
    unlockPerk: 'pyrokinetic',
    unlockBonusWeapon: 'rocket_minigun',
    unlockBonusPerk: 'breathing_room',
    groups: [
      { enemy: 'nest', count: 3, delay: 0.4, interval: 1.4, edge: 'corners' },
      { enemy: 'splitter', count: 8, delay: 1.4, interval: 0.9, edge: 'any' },
      { enemy: 'spitter', count: 7, delay: 4.0, interval: 1.0, edge: 'top' },
    ],
  },
  {
    id: '3.3',
    title: 'Scorched Earth',
    subtitle: 'Clear the hive and armored vanguard',
    startWeapon: 'pulse_pistol',
    themeIndex: 4,
    hpScale: 1.5,
    speedScale: 1.1,
    survivors: 1,
    llamas: 2,
    unlockWeapon: 'napalm_launcher',
    unlockBonusPerk: 'my_favourite_weapon',
    groups: [
      { enemy: 'nest', count: 3, delay: 0.5, interval: 1.5, edge: 'corners' },
      { enemy: 'hulk', count: 5, delay: 1.8, interval: 1.7, edge: 'sides' },
      { enemy: 'grunt', count: 18, delay: 0.4, interval: 0.36, edge: 'any' },
    ],
  },
  {
    id: '3.4',
    title: 'Close Quarters',
    subtitle: 'Fast flankers inside a minefield',
    startWeapon: 'pulse_pistol',
    themeIndex: 3,
    hpScale: 1.52,
    speedScale: 1.12,
    survivors: 1,
    llamas: 1,
    unlockWeapon: 'concussion_cannon',
    unlockPerk: 'mr_melee',
    unlockBonusPerk: 'angry_reloader',
    groups: [
      { enemy: 'electrode', count: 6, delay: 0.1, interval: 0.2, edge: 'any' },
      { enemy: 'stalker', count: 8, delay: 0.6, interval: 1.0, edge: 'sides' },
      { enemy: 'prog', count: 8, delay: 4.0, interval: 0.85, edge: 'corners' },
    ],
  },
  {
    id: '3.5',
    title: 'Homing Barrage',
    subtitle: 'Outshoot Enforcers, Spitters & Brains',
    startWeapon: 'pulse_pistol',
    themeIndex: 1,
    hpScale: 1.38,
    speedScale: 1.08,
    survivors: 2,
    llamas: 2,
    unlockWeapon: 'seeker_swarm',
    unlockBonusPerk: 'stationary_reloader',
    groups: [
      { enemy: 'grunt', count: 6, delay: 0.3, interval: 0.45, edge: 'any' },
      { enemy: 'enforcer', count: 6, delay: 1.4, interval: 1.35, edge: 'sides' },
      { enemy: 'spitter', count: 7, delay: 2.2, interval: 1.15, edge: 'top' },
      { enemy: 'brain', count: 3, delay: 3.5, interval: 2.8, edge: 'corners' },
    ],
  },
  {
    id: '3.6',
    title: 'Grenadier',
    subtitle: 'Heavy wave wrapped in electrode mines',
    startWeapon: 'pulse_pistol',
    themeIndex: 2,
    hpScale: 1.56,
    speedScale: 1.12,
    survivors: 1,
    llamas: 1,
    unlockWeapon: 'cluster_mortar',
    unlockPerk: 'volatile_toss',
    unlockBonusPerk: 'death_clock',
    groups: [
      { enemy: 'electrode', count: 7, delay: 0.1, interval: 0.18, edge: 'any' },
      { enemy: 'hulk', count: 5, delay: 0.8, interval: 1.7, edge: 'sides' },
      { enemy: 'grunt', count: 20, delay: 0.4, interval: 0.34, edge: 'any' },
    ],
  },
  {
    id: '3.7',
    title: 'Eye of the Storm',
    subtitle: 'All-front elite strike team',
    startWeapon: 'pulse_pistol',
    themeIndex: 3,
    hpScale: 1.6,
    speedScale: 1.14,
    survivors: 1,
    llamas: 1,
    unlockWeapon: 'stormcaster',
    unlockBonusWeapon: 'ion_cannon',
    groups: [
      { enemy: 'enforcer', count: 7, delay: 0.4, interval: 1.0, edge: 'sides' },
      { enemy: 'stalker', count: 8, delay: 1.8, interval: 0.95, edge: 'corners' },
      { enemy: 'splitter', count: 8, delay: 4.0, interval: 0.9, edge: 'any' },
    ],
  },
  {
    id: '3.8',
    title: 'Living Fortress',
    subtitle: 'All-direction siege',
    startWeapon: 'pulse_pistol',
    themeIndex: 4,
    hpScale: 1.62,
    speedScale: 1.14,
    survivors: 2,
    llamas: 2,
    unlockPerk: 'man_bomb',
    unlockBonusWeapon: 'gauss_shotgun',
    groups: [
      { enemy: 'grunt', count: 16, delay: 0.3, interval: 0.36, edge: 'any' },
      { enemy: 'stalker', count: 7, delay: 1.5, interval: 1.0, edge: 'sides' },
      { enemy: 'spitter', count: 7, delay: 3.0, interval: 1.0, edge: 'top' },
      { enemy: 'hulk', count: 5, delay: 5.0, interval: 1.7, edge: 'corners' },
    ],
  },
  {
    id: '3.9',
    title: 'High Risk',
    subtitle: 'Start with Prism Laser — total swarm',
    startWeapon: 'prism_laser',
    themeIndex: 4,
    hpScale: 1.64,
    speedScale: 1.14,
    survivors: 2,
    llamas: 2,
    unlockPerk: 'glass_cannon',
    unlockBonusWeapon: 'ion_shotgun',
    groups: [
      { enemy: 'nest', count: 3, delay: 0.5, interval: 1.4, edge: 'corners' },
      { enemy: 'brain', count: 3, delay: 1.5, interval: 2.6, edge: 'top' },
      { enemy: 'enforcer', count: 7, delay: 2.5, interval: 1.0, edge: 'sides' },
      { enemy: 'stalker', count: 7, delay: 5.5, interval: 0.95, edge: 'any' },
    ],
  },
  {
    id: '3.10',
    title: 'Omega Protocol',
    subtitle: 'FINAL BOSS — No Nuke or Freeze!',
    startWeapon: 'pulse_pistol',
    themeIndex: 4,
    hpScale: 1.45,
    speedScale: 1.12,
    survivors: 2,
    llamas: 2,
    unlockPerk: 'ion_nova',
    unlockBonusWeapon: 'plasma_cannon',
    suppressPowerups: ['nuke', 'freeze'],
    groups: [
      { enemy: 'boss_omegatron', count: 1, delay: 0.5, interval: 1.0, edge: 'top' },
      { enemy: 'enforcer', count: 5, delay: 4.5, interval: 1.8, edge: 'sides' },
      { enemy: 'stalker', count: 5, delay: 8.0, interval: 1.6, edge: 'corners' },
    ],
  },
];

export const QUESTS: readonly QuestDef[] = RAW_QUESTS.map((q, index) => {
  const major = (Math.floor(index / QUESTS_PER_TIER) + 1) as 1 | 2 | 3;
  const minor = (index % QUESTS_PER_TIER) + 1;
  return { ...q, index, major, minor };
});

export function getQuestById(id: string): QuestDef | undefined {
  return QUESTS.find((q) => q.id === id);
}

export function getQuestByIndex(index: number): QuestDef | undefined {
  return QUESTS[index];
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
