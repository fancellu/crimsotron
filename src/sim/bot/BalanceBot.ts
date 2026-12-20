import { canBeEmpStunned, canBePoisoned } from '../data/damageTypes';
import { ENEMY_DEFS } from '../data/enemies';
import { PERK_DEFS } from '../data/perks';
import { WEAPON_DEFS } from '../data/weapons';
import { createRng, type Rng } from '../rng';
import {
  MAX_SLOTS,
  WORLD_H,
  WORLD_W,
  emptyInput,
  type EnemyState,
  type InputFrame,
  type PerkId,
  type PickupState,
} from '../types';
import type { GameSim } from '../GameSim';

/**
 * Scripted twin-stick player profiles inspired by tower-warden's BalanceBot.
 * Spans skill levels and ablations so balance & bug regressions surface automatically.
 */
export interface BotProfile {
  name: string;
  /** Seconds between full AI steering/target decisions. */
  thinkInterval: number;
  /** Angular aim jitter in radians (0 = laser-accurate). */
  aimJitter: number;
  /** Predicts target velocity for leading shots. */
  leadAim: boolean;
  /** Uses Phase Dash to dodge incoming bullets or close threats. */
  usesDash: boolean;
  /** Actively seeks out human/llama rescues. */
  rescuesSurvivors: boolean;
  /** Actively switches weapon slots to counter enemy armor/shields/clusters. */
  switchesElements: boolean;
  /** Seeks better weapon crates and drops weaker guns to swap when full. */
  optimizesWeapons: boolean;
  /** Picks highest-priority offered perk (false = random pick). */
  smartPerks: boolean;
  /** Disables perks entirely in GameSim (ablation profile). */
  perksDisabled?: boolean;
  /** Locks weapon to starter pulse_pistol (ablation profile). */
  pistolOnly?: boolean;
}

export const BOT_PROFILES: Record<string, BotProfile> = {
  casual: {
    name: 'casual',
    thinkInterval: 0.28,
    aimJitter: 0.26,
    leadAim: false,
    usesDash: false,
    rescuesSurvivors: false,
    switchesElements: false,
    optimizesWeapons: false,
    smartPerks: false,
  },
  solid: {
    name: 'solid',
    thinkInterval: 0.14,
    aimJitter: 0.11,
    leadAim: false,
    usesDash: true,
    rescuesSurvivors: true,
    switchesElements: false,
    optimizesWeapons: true,
    smartPerks: true,
  },
  expert: {
    name: 'expert',
    thinkInterval: 0.06,
    aimJitter: 0.03,
    leadAim: true,
    usesDash: true,
    rescuesSurvivors: true,
    switchesElements: true,
    optimizesWeapons: true,
    smartPerks: true,
  },
  noPerks: {
    name: 'noPerks',
    thinkInterval: 0.06,
    aimJitter: 0.03,
    leadAim: true,
    usesDash: true,
    rescuesSurvivors: true,
    switchesElements: true,
    optimizesWeapons: true,
    smartPerks: true,
    perksDisabled: true,
  },
  pistolOnly: {
    name: 'pistolOnly',
    thinkInterval: 0.06,
    aimJitter: 0.03,
    leadAim: true,
    usesDash: true,
    rescuesSurvivors: true,
    switchesElements: false,
    optimizesWeapons: false,
    smartPerks: true,
    pistolOnly: true,
  },
};

export class BalanceBot {
  private readonly rng: Rng;
  private thinkTimer = 0;
  private cachedMoveX = 0;
  private cachedMoveY = 0;
  private cachedAimX = 1;
  private cachedAimY = 0;
  private cachedFire = false;
  private cachedDash = false;
  private cachedWeaponSlot: number | null = null;
  private cachedDrop = false;
  private cachedSwap = false;
  private cachedReload = false;

  constructor(
    public readonly profile: BotProfile,
    seed: number
  ) {
    this.rng = createRng(seed ^ 0x9e3779b9);
  }

  public decide(sim: GameSim, dt: number): InputFrame {
    const input = emptyInput();

    // Handle perk selection screen immediately when active
    if (sim.phase === 'awaiting_perk') {
      input.perkChoice = this.choosePerk(sim);
      return input;
    }

    // Open banked perk menu when perks are waiting (Crimsonland-style non-blocking perks)
    if (sim.phase === 'playing' && !sim.perksDisabled && sim.player.pendingPerks > 0) {
      input.openPerkMenu = true;
      return input;
    }

    this.thinkTimer -= dt;
    if (this.thinkTimer <= 0) {
      this.thinkTimer = this.profile.thinkInterval;
      this.recompute(sim);
    }

    input.moveX = this.cachedMoveX;
    input.moveY = this.cachedMoveY;
    input.aimX = this.cachedAimX;
    input.aimY = this.cachedAimY;
    input.fire = this.cachedFire;
    input.dash = this.cachedDash;
    input.weaponSlot = this.cachedWeaponSlot;
    input.dropWeapon = this.cachedDrop;
    input.pickupInteract = this.cachedSwap;
    input.reload = this.cachedReload;

    // One-shot flags clear after sending
    this.cachedDash = false;
    this.cachedDrop = false;
    this.cachedSwap = false;
    this.cachedWeaponSlot = null;
    this.cachedReload = false;
    return input;
  }

  private choosePerk(sim: GameSim): number {
    const choices = sim.player.perkChoices;
    if (choices.length === 0) return 0;
    if (!this.profile.smartPerks) {
      const safe: number[] = [];
      for (let i = 0; i < choices.length; i++) {
        if (PERK_DEFS[choices[i] as PerkId].botPriority >= 0) safe.push(i);
      }
      if (safe.length > 0) {
        return safe[this.rng.int(0, safe.length - 1)]!;
      }
      return this.rng.int(0, choices.length - 1);
    }

    let bestIdx = 0;
    let bestScore = -Infinity;
    const hpLow = sim.player.hp < sim.player.maxHp * 0.65;
    for (let i = 0; i < choices.length; i++) {
      const id = choices[i] as PerkId;
      const def = PERK_DEFS[id];
      let score = def.botPriority + this.rng.range(-4, 4);
      if (
        hpLow &&
        (id === 'regeneration' ||
          id === 'greater_regeneration' ||
          id === 'thick_skinned' ||
          id === 'vampiric' ||
          id === 'ion_nova' ||
          id === 'bandage')
      ) {
        score += 24;
      }
      // Slight synergy bonus if player carries a weapon matching perk's element
      if (def.synergyType) {
        const hasMatching = sim.player.slots.some(
          (s) => s && WEAPON_DEFS[s.weaponId].damageType === def.synergyType
        );
        if (hasMatching) score += 16;
      }
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  private recompute(sim: GameSim): void {
    const p = sim.player;
    this.cachedWeaponSlot = null;
    this.cachedDrop = false;
    this.cachedSwap = false;
    this.cachedReload = false;

    // 1. Target selection
    const target = this.pickTarget(sim);
    if (target) {
      let tx = target.x;
      let ty = target.y;
      if (this.profile.leadAim) {
        const slot = sim.getActiveSlot();
        const projSpeed = WEAPON_DEFS[slot.weaponId].projectileSpeed;
        if (projSpeed > 0) {
          const dist = Math.hypot(tx - p.x, ty - p.y);
          const leadT = Math.min(0.45, dist / projSpeed);
          tx += target.vx * leadT;
          ty += target.vy * leadT;
        }
      }
      const angle = Math.atan2(ty - p.y, tx - p.x) + this.rng.range(-this.profile.aimJitter, this.profile.aimJitter);
      this.cachedAimX = Math.cos(angle);
      this.cachedAimY = Math.sin(angle);
      this.cachedFire = true;
    } else {
      this.cachedFire = false;
    }

    // 2. Elemental weapon counter-switching
    if (this.profile.switchesElements && target) {
      const bestSlot = this.pickBestWeaponSlot(sim, target);
      if (bestSlot !== null && bestSlot !== p.activeSlot) {
        this.cachedWeaponSlot = bestSlot;
      }
    }

    // 3. Reload when idle
    const active = sim.getActiveSlot();
    if (!target && active.reloadTimer <= 0 && active.clip < active.maxClip * 0.6) {
      this.cachedReload = true;
    }

    // 4. Weapon swap / drop upgrade logic
    if (this.profile.optimizesWeapons && p.nearbyWeaponPickupId !== null) {
      const pk = sim.pickups.find((x) => x.id === p.nearbyWeaponPickupId);
      if (pk?.weaponId && p.slots.every((s) => s !== null)) {
        const incomingScore = WEAPON_DEFS[pk.weaponId].botScore;
        let worstIdx = 0;
        let worstScore = Infinity;
        for (let i = 0; i < MAX_SLOTS; i++) {
          const s = p.slots[i];
          if (!s) continue;
          const sc = WEAPON_DEFS[s.weaponId].botScore;
          if (sc < worstScore) {
            worstScore = sc;
            worstIdx = i;
          }
        }
        if (incomingScore > worstScore + 6) {
          this.cachedWeaponSlot = worstIdx;
          this.cachedSwap = true;
        }
      }
    }

    // Volatile Toss grenade play for expert when heavily surrounded
    if (
      this.profile.optimizesWeapons &&
      (p.perks.volatile_toss ?? 0) > 0 &&
      target &&
      Math.hypot(target.x - p.x, target.y - p.y) < 110 &&
      sim.enemies.length >= 6 &&
      p.slots.filter((s) => s !== null).length >= 2 &&
      this.rng.chance(0.08)
    ) {
      this.cachedDrop = true;
    }

    // 5. Potential-field steering (kite + dodge bullets + grab pickups/rescues)
    let fx = 0;
    let fy = 0;
    let closestThreatDist = Infinity;
    let threatDx = 0;
    let threatDy = 0;

    for (const e of sim.enemies) {
      const dx = p.x - e.x;
      const dy = p.y - e.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d < closestThreatDist) {
        closestThreatDist = d;
        threatDx = dx / d;
        threatDy = dy / d;
      }
      const weight = e.tags.includes('boss') ? 2.6 : e.type === 'electrode' ? 1.5 : e.type === 'hulk' ? 1.8 : 1.15;
      const repelRadius = e.tags.includes('boss')
        ? 290
        : e.type === 'electrode'
          ? 110
          : e.type === 'spiker'
            ? 235
            : 210;
      if (d < repelRadius) {
        const strength = Math.pow((repelRadius - d) / repelRadius, 1.45) * 3.8 * weight;
        fx += (dx / d) * strength;
        fy += (dy / d) * strength;
      }
    }

    // High-priority repulsion from incoming enemy projectiles
    let bulletDanger = false;
    for (const fw of sim.fallingWeights) {
      if (fw.timer <= 0) continue;
      const dx = p.x - fw.x;
      const dy = p.y - fw.y;
      const d = Math.hypot(dx, dy) || 1;
      const safeR = fw.radius + 65;
      if (d < safeR) {
        const strength = Math.pow((safeR - d) / safeR, 1.1) * 7.5;
        fx += (dx / d) * strength;
        fy += (dy / d) * strength;
        if (d < fw.radius + 14 && fw.timer < 0.4) {
          bulletDanger = true;
        }
      }
    }
    for (const pr of sim.projectiles) {
      if (pr.owner !== 'enemy') continue;
      const rx = p.x - pr.x;
      const ry = p.y - pr.y;
      const d = Math.hypot(rx, ry) || 1;
      if (d < 155) {
        const approach = -(rx * pr.vx + ry * pr.vy) / d;
        if (approach > -20) {
          // Dodge perpendicular to bullet trajectory
          const pLen = Math.hypot(pr.vx, pr.vy) || 1;
          const perpX = -pr.vy / pLen;
          const perpY = pr.vx / pLen;
          const side = rx * perpX + ry * perpY >= 0 ? 1 : -1;
          const strength = Math.pow((155 - d) / 155, 1.3) * 5.2;
          fx += (perpX * side * 0.8 + (rx / d) * 0.45) * strength;
          fy += (perpY * side * 0.8 + (ry / d) * 0.45) * strength;
          if (d < 62) bulletDanger = true;
        }
      }
    }

    // Gentle inward wall bias so bot avoids getting corner-trapped
    const wallPad = 140;
    if (p.x < wallPad) fx += ((wallPad - p.x) / wallPad) * 2.8;
    if (p.x > WORLD_W - wallPad) fx -= ((p.x - (WORLD_W - wallPad)) / wallPad) * 2.8;
    if (p.y < wallPad) fy += ((wallPad - p.y) / wallPad) * 2.8;
    if (p.y > WORLD_H - wallPad) fy -= ((p.y - (WORLD_H - wallPad)) / wallPad) * 2.8;

    // Subtle orbit around center when arena is calm
    const toCenterX = WORLD_W * 0.5 - p.x;
    const toCenterY = WORLD_H * 0.5 - p.y;
    const cDist = Math.hypot(toCenterX, toCenterY) || 1;
    if (cDist > 220) {
      fx += (toCenterX / cDist) * 0.7;
      fy += (toCenterY / cDist) * 0.7;
    }

    // Close distance if holding a shorter-range weapon (e.g., Arc Tesla / Flamer) and target is frozen or out of range
    if (target) {
      const def = WEAPON_DEFS[active.weaponId];
      const effectiveRange =
        def.special === 'chain_lightning'
          ? 290
          : def.special === 'flame'
            ? 170
            : def.special === 'mortar' || def.special === 'cluster_mortar'
              ? 360
              : def.projectileSpeed > 0
                ? def.projectileSpeed * def.projectileLife * 0.85
                : 550;
      const td = Math.hypot(target.x - p.x, target.y - p.y);
      if (td > effectiveRange) {
        fx += ((target.x - p.x) / Math.max(1, td)) * 2.8;
        fy += ((target.y - p.y) / Math.max(1, td)) * 2.8;
      }
    }

    // Attraction toward beneficial pickups
    const bestPickup = this.pickBestPickup(sim);
    if (bestPickup && closestThreatDist > 75) {
      const dx = bestPickup.x - p.x;
      const dy = bestPickup.y - p.y;
      const d = Math.hypot(dx, dy) || 1;
      const pull = bestPickup.kind === 'powerup' && bestPickup.powerupId === 'medkit' && p.hp < p.maxHp * 0.7 ? 3.2 : 1.7;
      fx += (dx / d) * pull;
      fy += (dy / d) * pull;
    }

    // Attraction toward rescuable humans/llamas
    if (this.profile.rescuesSurvivors && sim.survivors.length > 0 && closestThreatDist > 90) {
      let nearest = sim.survivors[0]!;
      let bestD = Infinity;
      for (const s of sim.survivors) {
        const d = Math.hypot(s.x - p.x, s.y - p.y);
        if (d < bestD) {
          bestD = d;
          nearest = s;
        }
      }
      if (bestD < 340) {
        fx += ((nearest.x - p.x) / Math.max(1, bestD)) * 1.45;
        fy += ((nearest.y - p.y) / Math.max(1, bestD)) * 1.45;
      }
    }

    const fLen = Math.hypot(fx, fy);
    if (fLen > 0.08) {
      this.cachedMoveX = fx / Math.max(1, fLen);
      this.cachedMoveY = fy / Math.max(1, fLen);
    } else {
      // Gentle tangential drift if balanced
      this.cachedMoveX = -threatDy * 0.5;
      this.cachedMoveY = threatDx * 0.5;
    }

    // Dash when cornered or dodging close bullet
    if (
      this.profile.usesDash &&
      p.dashCooldown <= 0 &&
      (bulletDanger || closestThreatDist < 58)
    ) {
      this.cachedDash = true;
    }
  }

  private pickTarget(sim: GameSim): EnemyState | null {
    if (sim.enemies.length === 0) return null;
    const p = sim.player;
    let best: EnemyState | null = null;
    let bestScore = -Infinity;

    for (const e of sim.enemies) {
      const d = Math.hypot(e.x - p.x, e.y - p.y);
      let score = 400 - d;
      if (e.type === 'brain' && sim.survivors.length > 0) score += 140;
      if (e.carryingSurvivorId !== null) score += 180;
      if (e.type === 'spheroid') score += 115;
      if (e.type === 'quark') score += 120;
      if (e.type === 'tank') score += 65;
      if (e.type === 'baiter') score += 130;
      if (e.type === 'mandelbrot') score += 70;
      if (e.type === 'spiker') score += 55;
      if (e.type === 'nest') score += 90;
      if (e.type === 'prog' || e.type === 'stalker') score += 75;
      if (e.tags.includes('boss')) score += 60;
      if (d < 130) score += 120;
      if (e.type === 'electrode' && sim.enemies.some((o) => o.type !== 'electrode')) score -= 180; // ignore mines while real enemies remain
      if (score > bestScore) {
        bestScore = score;
        best = e;
      }
    }
    return best;
  }

  private pickBestWeaponSlot(sim: GameSim, target: EnemyState): number | null {
    const p = sim.player;
    let bestIdx: number | null = null;
    let bestScore = -Infinity;
    const d = Math.hypot(target.x - p.x, target.y - p.y);
    const enemyTags = ENEMY_DEFS[target.type].tags;

    for (let i = 0; i < MAX_SLOTS; i++) {
      const slot = p.slots[i];
      if (!slot) continue;
      const def = WEAPON_DEFS[slot.weaponId];
      let score = def.botScore;
      if (slot.reloadTimer > 0) score -= 28;

      // Elemental synergy & counter bonuses (respect biological vs mechanical immunities)
      if (def.damageType === 'poison' && !canBePoisoned(enemyTags)) score -= 42;
      if (def.damageType === 'poison' && enemyTags.includes('bio')) score += 18;
      if (def.damageType === 'emp' && !canBeEmpStunned(enemyTags)) score -= 38;
      if (def.damageType === 'acid' && enemyTags.includes('armored') && target.acidTimer <= 0) score += 28;
      if (def.damageType === 'emp' && canBeEmpStunned(enemyTags) && target.empStunTimer <= 0) score += 26;
      if (def.damageType === 'laser' && (enemyTags.includes('shielded') || target.empStunTimer > 0)) score += 32;
      if (def.damageType === 'lightning' && target.acidTimer > 0) score += 30;
      if (def.damageType === 'fire' && (enemyTags.includes('bio') || target.poisonStacks > 0)) score += 26;
      if (def.damageType === 'explosion' && (enemyTags.includes('armored') || target.acidTimer > 0 || target.burnTimer > 0) && d >= 140) score += 12;
      if ((def.special === 'mortar' || def.special === 'cluster_mortar') && d < 140) score -= 32;
      if (def.special === 'grenade' && d < 110) score -= 24;
      if (def.damageType === 'bullet' && target.slowTimer > 0) score += 20;
      if (def.special === 'flame' && d > 210) score -= 45;
      if (def.id === 'scattergun' && d > 260) score -= 25;

      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  private pickBestPickup(sim: GameSim): PickupState | null {
    const p = sim.player;
    let best: PickupState | null = null;
    let bestScore = 0;

    for (const pk of sim.pickups) {
      if (pk.pickupDelay > 0 || pk.volatileTimer !== undefined) continue;
      const d = Math.hypot(pk.x - p.x, pk.y - p.y);
      if (d > 420) continue;

      let score = 0;
      if (pk.kind === 'powerup') {
        if (pk.powerupId === 'medkit') {
          score = p.hp < p.maxHp * 0.78 ? 220 - d * 0.35 : 0;
        } else {
          score = 160 - d * 0.3;
        }
      } else if (pk.kind === 'weapon' && pk.weaponId && this.profile.optimizesWeapons && !this.profile.pistolOnly) {
        const alreadyHas = p.slots.some((s) => s && s.weaponId === pk.weaponId);
        const hasEmpty = p.slots.some((s) => s === null);
        const minOwned = Math.min(
          ...p.slots.filter((s) => s !== null).map((s) => WEAPON_DEFS[s!.weaponId].botScore)
        );
        const val = WEAPON_DEFS[pk.weaponId].botScore;
        if (!alreadyHas && (hasEmpty || val > minOwned + 6)) {
          score = 135 + val * 0.6 - d * 0.25;
        }
      } else if (pk.kind === 'xp' && d < 180) {
        score = 60 - d * 0.25;
      }

      if (score > bestScore) {
        bestScore = score;
        best = pk;
      }
    }
    return best;
  }
}
