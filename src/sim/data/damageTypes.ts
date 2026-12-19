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
    description: '1.6x vs robot & shielded. Stuns bots & clears bullets.',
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
    description: 'Stacks up to 5x Venom DoT. Toxic cloud on death.',
  },
  lightning: {
    id: 'lightning',
    label: 'Lightning',
    shortLabel: 'LTG',
    color: '#69c8ff',
    glowColor: '#38bdf8',
    description: 'Chains instant arcs to nearby targets.',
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
};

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
      break;
    case 'timeslow':
      break;
    case 'poison':
      if (isBio) mult *= 1.35;
      if (isRobot && !isBio) mult *= 0.8;
      break;
    case 'lightning':
      if (isRobot) mult *= 1.25;
      if (isShielded) mult *= 1.2;
      break;
  }
  return mult;
}
