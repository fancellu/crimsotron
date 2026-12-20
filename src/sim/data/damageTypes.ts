import type { DamageType, EnemyTag, SynergyId } from '../types';

export interface DamageTypeDef {
  id: DamageType;
  label: string;
  shortLabel: string;
  color: string;
  glowColor: string;
  description: string;
}

export const DAMAGE_TYPE_DEFS: Record<DamageType, DamageTypeDef> = {
  bullet: {
    id: 'bullet',
    label: 'Bullet',
    shortLabel: 'BLT',
    color: '#ffe875',
    glowColor: '#ffb703',
    description: 'High knockback, crit-capable (1.75x). Resisted by armored.',
  },
  fire: {
    id: 'fire',
    label: 'Fire',
    shortLabel: 'FIR',
    color: '#ff6a1a',
    glowColor: '#ff3b00',
    description: '1.35x vs bio. Applies Burning DoT & creates flame pools.',
  },
  laser: {
    id: 'laser',
    label: 'Laser',
    shortLabel: 'LSR',
    color: '#ff2a6d',
    glowColor: '#ff0055',
    description: '1.35x vs shielded. Fast piercing energy beams.',
  },
  acid: {
    id: 'acid',
    label: 'Acid',
    shortLabel: 'ACD',
    color: '#7dff3b',
    glowColor: '#48ff00',
    description: '1.5x vs armored. Corrodes (+35% dmg taken) & leaves puddles.',
  },
  emp: {
    id: 'emp',
    label: 'EMP',
    shortLabel: 'EMP',
    color: '#22f3ff',
    glowColor: '#00b7ff',
    description: '1.55x vs robot, 1.65x vs shielded (stuns & clears bullets). 0.2x vs bio (no stun).',
  },
  timeslow: {
    id: 'timeslow',
    label: 'Time-Slow',
    shortLabel: 'TIM',
    color: '#b46cff',
    glowColor: '#8338ec',
    description: 'Slows enemies 55% & spawns time-dilation bubbles.',
  },
  poison: {
    id: 'poison',
    label: 'Poison',
    shortLabel: 'PSN',
    color: '#42e66a',
    glowColor: '#16a34a',
    description: '1.35x vs bio (stacks 5x Venom & clouds). 0.2x vs robot (no poison).',
  },
  lightning: {
    id: 'lightning',
    label: 'Lightning',
    shortLabel: 'LTG',
    color: '#69c8ff',
    glowColor: '#38bdf8',
    description: 'Chains instant arcs to nearby targets.',
  },
  explosion: {
    id: 'explosion',
    label: 'Explosion',
    shortLabel: 'EXP',
    color: '#ff922b',
    glowColor: '#ff5400',
    description: '1.4x vs armored & 1.2x vs bio clusters. Heavy blast radius & knockback.',
  },
};

export interface SynergyDef {
  id: SynergyId;
  label: string;
  color: string;
  description: string;
}

export const SYNERGY_DEFS: Record<SynergyId, SynergyDef> = {
  toxic_blast: {
    id: 'toxic_blast',
    label: 'TOXIC BLAST!',
    color: '#ff9e00',
    description: 'Fire + Poison triggers an explosive ignition burst.',
  },
  electrolysis: {
    id: 'electrolysis',
    label: 'ELECTROLYSIS!',
    color: '#69ffcf',
    description: 'Acid + Lightning deals +50% arc dmg and +1 chain jump.',
  },
  shatter_beam: {
    id: 'shatter_beam',
    label: 'SHATTER BEAM!',
    color: '#ff52b8',
    description: 'EMP + Laser triggers +50% critical laser burst.',
  },
  execution: {
    id: 'execution',
    label: 'EXECUTION!',
    color: '#d8b4fe',
    description: 'Time-Slow + Bullet deals +40% crit execution damage.',
  },
  thermite_melt: {
    id: 'thermite_melt',
    label: 'THERMITE MELT!',
    color: '#ff8c00',
    description: 'Fire + Acid deals +25% crit, 64px blast & brief scorching crater.',
  },
  thermal_shock: {
    id: 'thermal_shock',
    label: 'THERMAL SHOCK!',
    color: '#f472b6',
    description: 'Fire + Time-Slow deals +30% crit & spreads slow.',
  },
  plasma_overload: {
    id: 'plasma_overload',
    label: 'PLASMA OVERLOAD!',
    color: '#38bdf8',
    description: 'Lightning + Burning deals +20% crit & arcs to nearby foes.',
  },
  neurotoxin: {
    id: 'neurotoxin',
    label: 'NEUROTOXIN!',
    color: '#a3e635',
    description: 'EMP + Poison spreads venom stacks across an 85px wave.',
  },
  stasis_lock: {
    id: 'stasis_lock',
    label: 'STASIS LOCK!',
    color: '#818cf8',
    description: 'EMP + Time-Slow drops a time bubble (clears bullets w/ Catalyst/EMP).',
  },
  armor_shred: {
    id: 'armor_shred',
    label: 'ARMOR SHRED!',
    color: '#bef264',
    description: 'Bullet + Acid deals +25% crit & splashes corrosive shrapnel.',
  },
  superconductor: {
    id: 'superconductor',
    label: 'SUPERCONDUCTOR!',
    color: '#67e8f9',
    description: 'Lightning + Time-Slow deals +30% crit & arcs to nearby foes.',
  },
  plague_melt: {
    id: 'plague_melt',
    label: 'PLAGUE MELT!',
    color: '#4ade80',
    description: 'Acid + Poison adds +2 Venom stacks & spawns a poison cloud.',
  },
  shrapnel_burst: {
    id: 'shrapnel_burst',
    label: 'SHRAPNEL BURST!',
    color: '#d9f99d',
    description: 'Explosion + Acid deals +35% crit & sprays 6 piercing shrapnel shards.',
  },
  fuel_air_blast: {
    id: 'fuel_air_blast',
    label: 'FUEL-AIR BLAST!',
    color: '#ff5400',
    description: 'Explosion + Fire triggers +30% crit thermobaric blast & flame pool.',
  },
};

export function canBePoisoned(tags: readonly EnemyTag[]): boolean {
  return !tags.includes('robot') || tags.includes('bio');
}

export function canBeEmpStunned(tags: readonly EnemyTag[]): boolean {
  return tags.includes('robot') || tags.includes('shielded');
}

export function getTypeTagMultiplier(damageType: DamageType, tags: readonly EnemyTag[]): number {
  let mult = 1;
  const isBio = tags.includes('bio');
  const isRobot = tags.includes('robot');
  const isArmored = tags.includes('armored');
  const isShielded = tags.includes('shielded');

  switch (damageType) {
    case 'bullet':
      if (isArmored) mult *= 0.62;
      if (isShielded) mult *= 0.78;
      break;
    case 'fire':
      if (isBio) mult *= 1.35;
      if (isArmored) mult *= 0.85;
      break;
    case 'laser':
      if (isShielded) mult *= 1.35;
      if (isArmored) mult *= 1.1;
      break;
    case 'acid':
      if (isArmored) mult *= 1.5;
      if (isBio) mult *= 1.15;
      break;
    case 'emp':
      if (isRobot) mult *= 1.55;
      if (isShielded) mult *= 1.65;
      if (isBio && !isRobot && !isShielded) mult *= 0.2;
      break;
    case 'timeslow':
      break;
    case 'poison':
      if (isBio) mult *= 1.35;
      if (isRobot && !isBio) mult *= 0.2;
      break;
    case 'lightning':
      if (isRobot) mult *= 1.25;
      if (isShielded) mult *= 1.2;
      break;
    case 'explosion':
      if (isArmored) mult *= 1.4;
      if (isBio) mult *= 1.2;
      if (isRobot) mult *= 1.05;
      if (isShielded) mult *= 0.85;
      break;
  }
  return mult;
}
