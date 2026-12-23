import { describe, expect, it, vi } from 'vitest';
import { GameSim } from '../src/sim/GameSim';
import { ALL_WEAPON_IDS } from '../src/sim/data/weapons';
import {
  FIXED_DT,
  emptyInput,
  type EnemyId,
  type EnemyState,
  type InputFrame,
  type PickupState,
  type PowerupId,
  type WeaponId,
} from '../src/sim/types';

/** Private GameSim methods the tests use to set up a scene. */
interface Internals {
  updateEnemies(dt: number): void;
  spawnXpGem(x: number, y: number, value: number): void;
  spawnPowerup(id: PowerupId, x: number, y: number): PickupState;
  spawnWeaponPickup(id: WeaponId, x: number, y: number, delay: number): PickupState;
}
const internals = (sim: GameSim): Internals => sim as unknown as Internals;

/** An empty arena with the player at (300, 420) and one spawn far in the future, so the level never clears. */
function arena(config: Partial<ConstructorParameters<typeof GameSim>[0]> = {}): GameSim {
  const sim = new GameSim({ seed: 7, ...config });
  sim.spawns = [{ ...sim.spawns[0]!, count: 1, spawned: 0, timer: 1e6 }];
  sim.enemies = [];
  sim.pickups = [];
  sim.survivors = [];
  sim.player.x = 300;
  sim.player.y = 420;
  return sim;
}

function giveWeapons(sim: GameSim, ...ids: (WeaponId | null)[]): void {
  sim.player.slots = [0, 1, 2].map((i) => (ids[i] ? sim.makeWeaponSlot(ids[i]) : null));
  sim.player.activeSlot = 0;
}

function addDummy(sim: GameSim, type: EnemyId, x: number, y: number, hp = 1e6): EnemyState {
  const e = sim.spawnEnemy(type, 'any', x, y);
  e.hp = e.maxHp = hp;
  return e;
}

/** Keeps enemies still so that only projectiles move. */
function freezeEnemies(sim: GameSim): void {
  vi.spyOn(internals(sim), 'updateEnemies').mockImplementation(() => {});
}

const step = (sim: GameSim, input: Partial<InputFrame> = {}) =>
  sim.step(FIXED_DT, { ...emptyInput(), aimX: 1, aimY: 0, ...input });

describe('Player shots hit everything on their path (#24)', () => {
  function shotHits(weapon: WeaponId, enemy: EnemyId, distance: number): boolean {
    const sim = arena();
    freezeEnemies(sim);
    giveWeapons(sim, weapon);
    sim.player.perks.sharpshooter = 1; // no spread
    sim.player.perks.barrel_greaser = 1; // fastest shots
    const target = addDummy(sim, enemy, 300 + distance, 420);
    step(sim, { fire: true });
    for (let i = 0; i < 30 && target.hp === target.maxHp; i++) step(sim);
    return target.hp < target.maxHp;
  }

  it.each<WeaponId>(['pulse_pistol', 'assault_rifle', 'gauss_shotgun'])(
    '%s never misses a small enemy straight ahead, from contact range outwards',
    (weapon) => {
      const missed: string[] = [];
      for (const enemy of ['swarmer', 'grunt'] as const) {
        for (let d = 4; d <= 240; d += 4) if (!shotHits(weapon, enemy, d)) missed.push(`${enemy}@${d}`);
      }
      expect(missed).toEqual([]);
    }
  );

  it('stops a non-piercing shot at the nearest enemy', () => {
    const sim = arena();
    freezeEnemies(sim);
    giveWeapons(sim, 'pulse_pistol');
    sim.player.perks.sharpshooter = 1;
    const far = addDummy(sim, 'grunt', 330, 420);
    const near = addDummy(sim, 'grunt', 318, 420);
    step(sim, { fire: true });
    expect(near.hp).toBeLessThan(near.maxHp);
    expect(far.hp).toBe(far.maxHp);
  });

  it('does not hit enemies behind the player', () => {
    const sim = arena();
    freezeEnemies(sim);
    giveWeapons(sim, 'pulse_pistol');
    sim.player.perks.sharpshooter = 1;
    const behind = addDummy(sim, 'grunt', 260, 420);
    step(sim, { fire: true });
    for (let i = 0; i < 30; i++) step(sim);
    expect(behind.hp).toBe(behind.maxHp);
  });
});

describe('Level flow', () => {
  it('brings the next quest wave forward when only mines are left (#27)', () => {
    const sim = arena({ mode: 'quest', questId: '1.3' });
    sim.levelTime = 5;
    sim.spawns[0]!.timer = 60;
    addDummy(sim, 'electrode', 1100, 700);
    for (let i = 0; i < 60 * 2.1; i++) step(sim);
    expect(sim.spawns[0]!.timer).toBeLessThan(1);
  });

  /** Steps a campaign sector into its level_clear breather. */
  function clearSector(sim: GameSim): void {
    sim.spawns = [];
    step(sim);
    expect(sim.phase).toBe('level_clear');
  }

  it('keeps the clock and hit/dash recovery running during level_clear (#29)', () => {
    const sim = arena();
    Object.assign(sim.player, { invulnTimer: 0.3, dashCooldown: 1, hitFlash: 0.2 });
    clearSector(sim);
    const before = sim.time;
    for (let i = 0; i < 90; i++) step(sim);
    expect(sim.phase).toBe('level_clear');
    expect(sim.time - before).toBeCloseTo(90 * FIXED_DT);
    expect(sim.player).toMatchObject({ invulnTimer: 0, dashCooldown: 0, hitFlash: 0 });
  });

  it('pauses regeneration and power-up timers during level_clear', () => {
    const sim = arena();
    sim.player.perks.regeneration = 3;
    sim.player.hp = 50;
    sim.player.overdriveTimer = 5;
    clearSector(sim);
    const { hp, overdriveTimer } = sim.player;
    for (let i = 0; i < 60; i++) step(sim);
    expect(sim.player).toMatchObject({ hp, overdriveTimer });
  });

  it('cannot hit cleared mines, or kill the player, during level_clear (#29)', () => {
    const sim = arena();
    giveWeapons(sim, 'pulse_pistol');
    sim.player.perks.sharpshooter = 1;
    const mine = addDummy(sim, 'electrode', 600, 420);
    sim.spawns = [];
    step(sim, { fire: true });
    expect(sim.phase).toBe('level_clear');
    expect(sim.projectiles.some((pr) => pr.owner === 'player')).toBe(true);

    sim.player.hp = 1;
    sim.player.invulnTimer = 0;
    sim.spawnFallingWeight(sim.player.x, sim.player.y);
    while (sim.phase === 'level_clear') step(sim);

    expect(mine.hp).toBe(mine.maxHp);
    expect(sim.phase).toBe('playing');
    expect(sim.telemetry.levels.filter((l) => l.level === 1)).toHaveLength(1);
  });
});

describe('Pickups and weapons', () => {
  it('uses up a Nuke once even when its kills overflow the pickup list (#28)', () => {
    const sim = arena();
    const p = sim.player;
    for (let i = 0; i < 88; i++) internals(sim).spawnXpGem(60 + (i % 44) * 20, i < 44 ? 60 : 780, 5);
    const nuke = internals(sim).spawnPowerup('nuke', p.x, p.y);
    const bystander = internals(sim).spawnPowerup('medkit', 1200, 60);
    for (const pk of sim.pickups) pk.life = 999;
    for (let i = 0; i < 12; i++) addDummy(sim, 'grunt', p.x + 60 * Math.cos(i), p.y + 60 * Math.sin(i), 1);
    vi.spyOn(sim.rng, 'chance').mockReturnValue(true); // every kill drops something
    const collect = vi.spyOn(sim, 'collectPowerup');

    for (let i = 0; i < 4; i++) step(sim);

    expect(collect.mock.calls.filter(([id]) => id === 'nuke')).toHaveLength(1);
    expect(sim.pickups).not.toContain(nuke);
    expect(sim.pickups).toContain(bystander);
  });

  it.each(['fire', 'poison'] as const)('counts %s damage over time at its real value (#30)', (type) => {
    const sim = arena();
    const target = addDummy(sim, 'spitter', 1000, 700);
    sim.damageEnemy(target, 1, type, 0, 0);
    for (let i = 0; i < 120; i++) step(sim);
    const lost = target.maxHp - target.hp;
    expect(lost).toBeGreaterThan(5);
    expect(sim.telemetry.damageByType[type]).toBeCloseTo(lost, 3);
  });

  /** Drops the active gun and puts it back under the player, ready to collect. */
  function dropAndCollect(sim: GameSim): void {
    expect(sim.dropActiveWeapon()).toBe(true);
    const pk = sim.pickups.find((k) => k.kind === 'weapon')!;
    Object.assign(pk, { pickupDelay: 0, vx: 0, vy: 0, x: sim.player.x, y: sim.player.y });
    step(sim);
  }

  it.each([
    { clip: 3, reloads: false },
    { clip: 0, reloads: true },
  ])('gives a dropped gun back with the $clip rounds it had (#32)', ({ clip, reloads }) => {
    const sim = arena();
    giveWeapons(sim, 'scattergun', 'pulse_pistol');
    sim.player.slots[0]!.clip = clip;
    dropAndCollect(sim);
    const gun = sim.player.slots.find((s) => s?.weaponId === 'scattergun')!;
    expect(gun.clip).toBe(clip);
    expect(gun.reloadTimer > 0).toBe(reloads);
  });

  it('does not offer to swap for a gun the player already carries (#32)', () => {
    const sim = arena();
    giveWeapons(sim, 'pulse_pistol', 'scattergun', 'rapid_smg');
    const owned = internals(sim).spawnWeaponPickup('scattergun', sim.player.x + 40, sim.player.y, 0);
    step(sim);
    expect(sim.player.nearbyWeaponPickupId).toBeNull();

    sim.pickups = sim.pickups.filter((k) => k !== owned);
    const other = internals(sim).spawnWeaponPickup('assault_rifle', sim.player.x + 40, sim.player.y, 0);
    step(sim);
    expect(sim.player.nearbyWeaponPickupId).toBe(other.id);
  });

  it('never rolls an owned gun from the Random Weapon perk (#32)', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const sim = arena({ seed });
      giveWeapons(sim, 'pulse_pistol', 'scattergun', 'rapid_smg');
      sim.player.pendingPerks = 1;
      sim.player.perkChoices = ['random_weapon'];
      sim.phase = 'awaiting_perk';
      sim.applyPerkChoice(0);
      expect(new Set(sim.player.slots.map((s) => s?.weaponId)).size).toBe(3);
    }
  });

  it('limits how often Volatile Toss can throw the free pistol (#32)', () => {
    const sim = arena();
    giveWeapons(sim, 'pulse_pistol');
    sim.player.perks.volatile_toss = 1;
    let thrown = 0;
    for (let i = 0; i < 60 * 3; i++) {
      if (sim.dropActiveWeapon()) thrown++;
      step(sim);
    }
    expect(thrown).toBe(2);
  });
});

describe('Fire Bullets and 3-Way Shot', () => {
  function armed(weapon: WeaponId, buffs: { fire?: boolean; threeWay?: boolean }): GameSim {
    const sim = arena();
    freezeEnemies(sim);
    giveWeapons(sim, weapon);
    sim.player.perks.sharpshooter = 1;
    if (buffs.fire) sim.player.fireBulletsTimer = 5;
    if (buffs.threeWay) sim.player.threeWayTimer = 5;
    return sim;
  }
  const lost = (e: EnemyState) => e.maxHp - e.hp;

  it.each([
    ['helios_rail', 'laser'],
    ['arc_tesla', 'lightning'],
  ] as const)('%s deals fire damage and ignites with Fire Bullets, and %s without', (weapon, normalType) => {
    for (const fire of [false, true]) {
      const sim = armed(weapon, { fire });
      const target = addDummy(sim, 'grunt', 400, 420);
      step(sim, { fire: true });
      expect(target.lastDamageType).toBe(fire ? 'fire' : normalType);
      expect(target.burnTimer > 0).toBe(fire);
      expect(sim.telemetry.damageByType[normalType] > 0).toBe(!fire);
    }
  });

  it('lets a burning Helios Rail set off fire combos', () => {
    const sim = armed('helios_rail', { fire: true });
    const target = addDummy(sim, 'grunt', 400, 420);
    target.acidTimer = 3;
    const events = step(sim, { fire: true });
    expect(events).toContainEqual(expect.objectContaining({ type: 'combo', synergy: 'thermite_melt' }));
  });

  describe.each(['emp_disruptor', 'emp_grenade'] as const)('%s with Fire Bullets', (weapon) => {
    /** Fires once and returns the target as it was right after the blast. */
    function blast(fire: boolean, enemy: EnemyId, distance: number, acid = false) {
      const sim = armed(weapon, { fire });
      const target = addDummy(sim, enemy, 300 + distance, 420);
      if (acid) target.acidTimer = 5;
      const events = [...step(sim, { fire: true })];
      for (let i = 0; i < 180 && target.hp === target.maxHp; i++) events.push(...step(sim));
      return { target, events, damage: sim.telemetry.damageByType };
    }

    it('adds fire on top of the full EMP blast and stun', () => {
      const plain = blast(false, 'grunt', 100);
      const burning = blast(true, 'grunt', 100);
      expect(plain.target.burnTimer).toBe(0);
      expect(burning.target.burnTimer).toBeGreaterThan(0);
      expect(burning.target.empStunTimer).toBeCloseTo(plain.target.empStunTimer);
      expect(burning.target.empStunTimer).toBeGreaterThan(0);
      expect(burning.damage.emp).toBeCloseTo(plain.damage.emp);
      expect(burning.damage.fire).toBeGreaterThan(0);
    });

    it('sets off fire combos', () => {
      const combo = expect.objectContaining({ type: 'combo', synergy: 'thermite_melt' });
      expect(blast(false, 'grunt', 100, true).events).not.toContainEqual(combo);
      expect(blast(true, 'grunt', 100, true).events).toContainEqual(combo);
    });
  });

  it('EMP Grenade also burns when its fuse runs out without a direct hit', () => {
    const sim = armed('emp_grenade', { fire: true });
    step(sim, { fire: true });
    const [grenade] = sim.projectiles;
    let target: EnemyState | undefined;
    for (let i = 0; i < 240 && !grenade!.dead; i++) {
      if (!target && grenade!.life < 0.1) target = addDummy(sim, 'grunt', grenade!.x, grenade!.y + 60);
      step(sim);
    }
    expect(target!.burnTimer).toBeGreaterThan(0);
    expect(target!.empStunTimer).toBeGreaterThan(0);
  });

  it('Helios Rail fires three beams with 3-Way Shot, the side ones weaker', () => {
    const at = (angle: number) => [300 + Math.cos(angle) * 300, 420 + Math.sin(angle) * 300] as const;
    for (const threeWay of [false, true]) {
      const sim = armed('helios_rail', { threeWay });
      const [centre, left, right] = [0, -0.22, 0.22].map((a) => addDummy(sim, 'grunt', ...at(a)));
      step(sim, { fire: true });
      expect(sim.beams).toHaveLength(threeWay ? 3 : 1);
      expect(lost(centre!)).toBeGreaterThan(0);
      for (const side of [left!, right!]) {
        expect(lost(side) / lost(centre!)).toBeCloseTo(threeWay ? 0.78 : 0);
      }
    }
  });

  it('Arc Tesla 3-Way chains spread through a crowd instead of hitting the same enemies', () => {
    const hitCount = (threeWay: boolean): number => {
      const sim = armed('arc_tesla', { threeWay });
      const crowd = Array.from({ length: 20 }, (_, i) =>
        addDummy(sim, 'grunt', 380 + (i % 5) * 40, 340 + Math.floor(i / 5) * 40)
      );
      step(sim, { fire: true });
      return crowd.filter((e) => lost(e) > 0).length;
    };
    expect(hitCount(false)).toBe(4);
    expect(hitCount(true)).toBe(12);
  });

  it('Arc Tesla 3-Way chains all hit a lone target', () => {
    const damage = (threeWay: boolean): number => {
      const sim = armed('arc_tesla', { threeWay });
      const target = addDummy(sim, 'grunt', 400, 420);
      step(sim, { fire: true });
      return lost(target);
    };
    expect(damage(true) / damage(false)).toBeCloseTo(1 + 2 * 0.78);
  });

  it.each(ALL_WEAPON_IDS)('%s fires two extra shots with 3-Way Shot', (weapon) => {
    const shots = (threeWay: boolean): number => {
      const sim = armed(weapon, { threeWay });
      step(sim, { fire: true });
      return sim.projectiles.length + sim.beams.length + sim.lightningArcs.length;
    };
    expect(shots(true)).toBe(shots(false) + 2);
  });
});
