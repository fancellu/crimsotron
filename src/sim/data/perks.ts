import type { Rng } from '../rng';
import type { DamageType, PerkId, PlayerState } from '../types';

export interface PerkDef {
  id: PerkId;
  name: string;
  tag: 'WEAPON' | 'ELEMENT' | 'SURVIVAL' | 'UTILITY';
  color: string;
  description: string;
  maxStacks: number;
  weight: number;
  botPriority: number;
  synergyType?: DamageType;
}

export const PERK_DEFS: Record<PerkId, PerkDef> = {
  fast_loader: {
    id: 'fast_loader',
    name: 'Fast Loader',
    tag: 'WEAPON',
    color: '#ffe875',
    description: 'Reload time is 28% shorter across all weapons.',
    maxStacks: 1,
    weight: 10,
    botPriority: 72,
  },
  sharpshooter: {
    id: 'sharpshooter',
    name: 'Sharpshooter',
    tag: 'WEAPON',
    color: '#ffd166',
    description: 'Locks spread & adds laser sight + 12% crit. -5% fire rate.',
    maxStacks: 1,
    weight: 10,
    botPriority: 78,
  },
  pyromaniac: {
    id: 'pyromaniac',
    name: 'Pyromaniac',
    tag: 'ELEMENT',
    color: '#ff6a1a',
    description: '+25% fire damage, longer burns & bigger napalm.',
    maxStacks: 2,
    weight: 9,
    botPriority: 68,
    synergyType: 'fire',
  },
  toxic_avenger: {
    id: 'toxic_avenger',
    name: 'Toxic Avenger',
    tag: 'ELEMENT',
    color: '#42e66a',
    description: '+25% poison & acid damage. Bigger toxic death clouds.',
    maxStacks: 2,
    weight: 9,
    botPriority: 70,
    synergyType: 'poison',
  },
  high_voltage: {
    id: 'high_voltage',
    name: 'High Voltage',
    tag: 'ELEMENT',
    color: '#69c8ff',
    description: 'Lightning jumps +1 target and deals +20% damage.',
    maxStacks: 2,
    weight: 9,
    botPriority: 74,
    synergyType: 'lightning',
  },
  emp_overcharge: {
    id: 'emp_overcharge',
    name: 'EMP Overcharge',
    tag: 'ELEMENT',
    color: '#22f3ff',
    description: '+30% EMP radius & stun time; clears wider bullet arcs.',
    maxStacks: 1,
    weight: 8,
    botPriority: 76,
    synergyType: 'emp',
  },
  chrono_mastery: {
    id: 'chrono_mastery',
    name: 'Chrono Mastery',
    tag: 'ELEMENT',
    color: '#b46cff',
    description: 'Longer slows; dashing leaves a time-dilation bubble.',
    maxStacks: 1,
    weight: 8,
    botPriority: 75,
    synergyType: 'timeslow',
  },
  bloody_mess: {
    id: 'bloody_mess',
    name: 'Bloody Mess',
    tag: 'WEAPON',
    color: '#ff4d6d',
    description: '+12% global damage & +20% XP from kills.',
    maxStacks: 1,
    weight: 8,
    botPriority: 88,
  },
  swift_learner: {
    id: 'swift_learner',
    name: 'Swift Learner',
    tag: 'UTILITY',
    color: '#72efdd',
    description: '+20% XP earned from kills and rescues.',
    maxStacks: 1,
    weight: 7,
    botPriority: 64,
  },
  dodger: {
    id: 'dodger',
    name: 'Dodger',
    tag: 'SURVIVAL',
    color: '#80ed99',
    description: '+8% move speed and -18% dash cooldown.',
    maxStacks: 2,
    weight: 10,
    botPriority: 84,
  },
  regeneration: {
    id: 'regeneration',
    name: 'Regeneration',
    tag: 'SURVIVAL',
    color: '#52b788',
    description: 'Slowly regenerates 1.2 HP per second.',
    maxStacks: 1,
    weight: 9,
    botPriority: 86,
  },
  thick_skinned: {
    id: 'thick_skinned',
    name: 'Thick Skinned',
    tag: 'SURVIVAL',
    color: '#90e0ef',
    description: '+20 max HP (heals +20) and -18% damage taken.',
    maxStacks: 1,
    weight: 9,
    botPriority: 85,
  },
  vampiric: {
    id: 'vampiric',
    name: 'Vampiric',
    tag: 'SURVIVAL',
    color: '#e63946',
    description: 'Heal +2 HP for every 8 enemies eliminated.',
    maxStacks: 1,
    weight: 8,
    botPriority: 82,
  },
  bonus_magnet: {
    id: 'bonus_magnet',
    name: 'Bonus Magnet',
    tag: 'UTILITY',
    color: '#c77dff',
    description: 'Strong pickup pull radius & +30% powerup duration.',
    maxStacks: 1,
    weight: 8,
    botPriority: 60,
  },
  trigger_happy: {
    id: 'trigger_happy',
    name: 'Trigger Happy',
    tag: 'WEAPON',
    color: '#fca311',
    description: '+14% fire rate across every weapon.',
    maxStacks: 2,
    weight: 10,
    botPriority: 89,
  },
  extended_mags: {
    id: 'extended_mags',
    name: 'Extended Mags',
    tag: 'WEAPON',
    color: '#e9c46a',
    description: '+25% clip size on every weapon.',
    maxStacks: 2,
    weight: 9,
    botPriority: 70,
  },
  ricochet: {
    id: 'ricochet',
    name: 'Ricochet',
    tag: 'WEAPON',
    color: '#ffd60a',
    description: 'Projectiles bounce off arena walls (+1 bounce).',
    maxStacks: 1,
    weight: 7,
    botPriority: 62,
  },
  elemental_catalyst: {
    id: 'elemental_catalyst',
    name: 'Elemental Catalyst',
    tag: 'ELEMENT',
    color: '#ff99c8',
    description: '+30% elemental synergy combo damage & radius.',
    maxStacks: 1,
    weight: 8,
    botPriority: 79,
  },
  volatile_toss: {
    id: 'volatile_toss',
    name: 'Volatile Toss',
    tag: 'ELEMENT',
    color: '#ff7b00',
    description: 'Dropped weapons detonate as elemental grenades!',
    maxStacks: 1,
    weight: 7,
    botPriority: 58,
  },
  ion_nova: {
    id: 'ion_nova',
    name: 'Ion Nova',
    tag: 'SURVIVAL',
    color: '#00f5d4',
    description: 'Taking damage emits an EMP shockwave clearing bullets.',
    maxStacks: 1,
    weight: 8,
    botPriority: 80,
  },
  hot_swap: {
    id: 'hot_swap',
    name: 'Hot Swap',
    tag: 'WEAPON',
    color: '#ffbe0b',
    description: 'Holstered guns reload automatically; swap grants +25% RoF.',
    maxStacks: 1,
    weight: 8,
    botPriority: 73,
  },
  shepherd: {
    id: 'shepherd',
    name: 'Shepherd',
    tag: 'UTILITY',
    color: '#aacc00',
    description: 'Rescues heal +12 HP and boost speed & damage briefly.',
    maxStacks: 1,
    weight: 8,
    botPriority: 66,
  },
  piercing_core: {
    id: 'piercing_core',
    name: 'Piercing Core',
    tag: 'WEAPON',
    color: '#ff2a6d',
    description: 'Bullets & lasers pierce +1 additional enemy.',
    maxStacks: 1,
    weight: 8,
    botPriority: 81,
  },
  glass_cannon: {
    id: 'glass_cannon',
    name: 'Glass Cannon',
    tag: 'WEAPON',
    color: '#ff006e',
    description: '+30% total damage, -25 max HP.',
    maxStacks: 1,
    weight: 5,
    botPriority: 55,
  },
  radioactive: {
    id: 'radioactive',
    name: 'Radioactive',
    tag: 'ELEMENT',
    color: '#42e66a',
    description: 'Glowing green aura melts nearby enemies (95px).',
    maxStacks: 1,
    weight: 8,
    botPriority: 74,
    synergyType: 'poison',
  },
  plaguebearer: {
    id: 'plaguebearer',
    name: 'Plaguebearer',
    tag: 'ELEMENT',
    color: '#7dff3b',
    description: 'Enemies touching you flee & spread contagion.',
    maxStacks: 1,
    weight: 7,
    botPriority: 72,
    synergyType: 'poison',
  },
  evil_eyes: {
    id: 'evil_eyes',
    name: 'Evil Eyes',
    tag: 'ELEMENT',
    color: '#c084fc',
    description: 'Enemy under your aim ray freezes in place.',
    maxStacks: 1,
    weight: 8,
    botPriority: 76,
    synergyType: 'timeslow',
  },
  pyrokinetic: {
    id: 'pyrokinetic',
    name: 'Pyrokinetic',
    tag: 'ELEMENT',
    color: '#ff6a1a',
    description: 'Aimed enemy erupts into flames every 0.65s.',
    maxStacks: 1,
    weight: 8,
    botPriority: 75,
    synergyType: 'fire',
  },
  long_distance_runner: {
    id: 'long_distance_runner',
    name: 'Long Dist. Runner',
    tag: 'SURVIVAL',
    color: '#80ed99',
    description: 'Sustained running ramps speed up +35%.',
    maxStacks: 1,
    weight: 8,
    botPriority: 80,
  },
  mr_melee: {
    id: 'mr_melee',
    name: 'Mr. Melee',
    tag: 'SURVIVAL',
    color: '#ffe875',
    description: 'Melee attackers eat a 30-dmg shock counter-blast.',
    maxStacks: 1,
    weight: 8,
    botPriority: 76,
  },
  man_bomb: {
    id: 'man_bomb',
    name: 'Man Bomb',
    tag: 'WEAPON',
    color: '#ff2a6d',
    description: 'Stand still 3s to emit a 12-bolt plasma nova ring.',
    maxStacks: 1,
    weight: 7,
    botPriority: 50,
  },
};

export const ALL_PERK_IDS: readonly PerkId[] = Object.keys(PERK_DEFS) as PerkId[];

export function rollPerkChoices(
  player: PlayerState,
  rng: Rng,
  count = 4,
  allowedPerks?: ReadonlySet<PerkId>
): PerkId[] {
  const pool = ALL_PERK_IDS.filter((id) => {
    if (allowedPerks && !allowedPerks.has(id)) return false;
    const def = PERK_DEFS[id];
    const owned = player.perks[id] ?? 0;
    if (owned >= def.maxStacks) return false;
    if (id === 'glass_cannon' && player.maxHp <= 45) return false;
    return true;
  });

  const chosen: PerkId[] = [];
  const available = [...pool];
  while (chosen.length < count && available.length > 0) {
    let totalWeight = 0;
    for (const id of available) totalWeight += PERK_DEFS[id].weight;
    let r = rng.next() * totalWeight;
    let pickedIdx = 0;
    for (let i = 0; i < available.length; i++) {
      r -= PERK_DEFS[available[i]!].weight;
      if (r <= 0) {
        pickedIdx = i;
        break;
      }
    }
    chosen.push(available[pickedIdx]!);
    available.splice(pickedIdx, 1);
  }
  return chosen;
}
