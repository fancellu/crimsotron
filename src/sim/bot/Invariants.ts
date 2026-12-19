import { WORLD_H, WORLD_W } from '../types';
import type { GameSim } from '../GameSim';

/**
 * Automated per-tick runtime invariant checker.
 * Catches NaN/Infinity leaks, out-of-bounds entities, weapon softlocks, and wave stalls.
 */
export function checkInvariants(sim: GameSim): string[] {
  const errors: string[] = [];
  const p = sim.player;

  if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.vx) || !Number.isFinite(p.vy)) {
    errors.push(`Player has non-finite transform: (${p.x}, ${p.y}) vel(${p.vx}, ${p.vy})`);
  }
  if (!Number.isFinite(p.hp) || !Number.isFinite(p.score) || !Number.isFinite(p.xp)) {
    errors.push(`Player has non-finite stats: hp=${p.hp} score=${p.score} xp=${p.xp}`);
  }
  if (!Number.isFinite(p.spreadBloom) || p.spreadBloom < 0 || p.spreadBloom > 1) {
    errors.push(`Player spreadBloom out of range: ${p.spreadBloom}`);
  }
  if (p.x < -5 || p.x > WORLD_W + 5 || p.y < -5 || p.y > WORLD_H + 5) {
    errors.push(`Player escaped arena: (${p.x.toFixed(1)}, ${p.y.toFixed(1)})`);
  }

  // Player must never be softlocked without a valid weapon
  const hasWeapon = p.slots.some((s) => s !== null);
  if (!hasWeapon) {
    errors.push('Player has zero weapons equipped (softlock)');
  } else {
    const active = p.slots[p.activeSlot];
    if (!active) {
      errors.push(`Player activeSlot=${p.activeSlot} points to empty slot`);
    }
  }

  // Enemy bounds & finite values
  if (sim.enemies.length > 200) {
    errors.push(`Enemy leak detected: count=${sim.enemies.length}`);
  }
  for (const e of sim.enemies) {
    if (!Number.isFinite(e.x) || !Number.isFinite(e.y) || !Number.isFinite(e.hp)) {
      errors.push(`Enemy ${e.id} (${e.type}) has non-finite state`);
      break;
    }
    if (!Number.isFinite(e.scale) || e.scale < 0.25 || e.scale > 3) {
      errors.push(`Enemy ${e.id} (${e.type}) invalid scale: ${e.scale}`);
      break;
    }
    if (e.x < -20 || e.x > WORLD_W + 20 || e.y < -20 || e.y > WORLD_H + 20) {
      errors.push(`Enemy ${e.id} (${e.type}) out of bounds: (${e.x.toFixed(1)}, ${e.y.toFixed(1)})`);
      break;
    }
  }

  // Projectile leak & finite check
  if (sim.projectiles.length > 500) {
    errors.push(`Projectile leak detected: count=${sim.projectiles.length}`);
  }
  for (const pr of sim.projectiles) {
    if (!Number.isFinite(pr.x) || !Number.isFinite(pr.y) || !Number.isFinite(pr.damage)) {
      errors.push(`Projectile ${pr.id} has non-finite state`);
      break;
    }
  }

  // Pickup & hazard leak check
  if (sim.pickups.length > 160) {
    errors.push(`Pickup leak detected: count=${sim.pickups.length}`);
  }
  if (sim.hazards.length > 80) {
    errors.push(`Hazard leak detected: count=${sim.hazards.length}`);
  }
  if (sim.fallingWeights.length > 10) {
    errors.push(`FallingWeight leak detected: count=${sim.fallingWeights.length}`);
  }
  for (const w of sim.fallingWeights) {
    if (!Number.isFinite(w.x) || !Number.isFinite(w.y) || !Number.isFinite(w.timer)) {
      errors.push(`FallingWeight ${w.id} has non-finite state`);
      break;
    }
  }

  // Abduction carrier integrity check (no dangling carrier/survivor references)
  for (const s of sim.survivors) {
    if (s.capturedByEnemyId !== null) {
      const carrier = sim.enemies.find((e) => e.id === s.capturedByEnemyId);
      if (!carrier || carrier.carryingSurvivorId !== s.id) {
        errors.push(`Survivor ${s.id} has dangling capturedByEnemyId=${s.capturedByEnemyId}`);
        break;
      }
    }
  }
  for (const e of sim.enemies) {
    if (e.carryingSurvivorId !== null) {
      const s = sim.survivors.find((sv) => sv.id === e.carryingSurvivorId);
      if (!s || s.capturedByEnemyId !== e.id) {
        errors.push(`Enemy ${e.id} has dangling carryingSurvivorId=${e.carryingSurvivorId}`);
        break;
      }
    }
  }

  // Softlock / progress stall detector
  if (sim.phase === 'playing' && !sim.levelDef.isBoss && sim.levelTime - sim.lastProgressTime > 90) {
    errors.push(`Wave stall detected on level ${sim.levelNumber} (no progress for >90s)`);
  }

  return errors;
}
