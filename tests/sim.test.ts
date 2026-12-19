import { describe, expect, it } from 'vitest';
import { GameSim } from '../src/sim/GameSim';
import { BOT_PROFILES, BalanceBot } from '../src/sim/bot/BalanceBot';
import { FIXED_DT, emptyInput } from '../src/sim/types';

describe('GameSim core mechanics', () => {
  it('normalizes diagonal W+D movement to exact unit speed (no sqrt(2) exploit)', () => {
    const simDiag = new GameSim({ seed: 42 });
    const simRight = new GameSim({ seed: 42 });
    simDiag.enemies = [];
    simRight.enemies = [];
    simDiag.spawns = [];
    simRight.spawns = [];

    const startX = simDiag.player.x;
    const startY = simDiag.player.y;

    for (let i = 0; i < 30; i++) {
      const dIn = emptyInput();
      dIn.moveX = 1;
      dIn.moveY = -1; // W + D raw unnormalized input
      simDiag.step(FIXED_DT, dIn);

      const rIn = emptyInput();
      rIn.moveX = 1;
      rIn.moveY = 0;
      simRight.step(FIXED_DT, rIn);
    }

    const dx = simDiag.player.x - startX;
    const dy = simDiag.player.y - startY;
    const diagDist = Math.hypot(dx, dy);
    const rightDist = simRight.player.x - startX;

    // Speed matches straight movement within 1%
    expect(diagDist).toBeCloseTo(rightDist, 0);
    // Exact 45-degree angle (dx === -dy)
    expect(dx).toBeCloseTo(-dy, 1);
  });

  it('applies all 8 damage types and triggers all 4 elemental synergies', () => {
    const sim = new GameSim({ seed: 101 });
    sim.enemies = [];
    sim.spawns = [];

    const dummy = sim.spawnEnemy('boss_omegatron', 'any', 640, 420);
    dummy.hp = 50000;
    dummy.maxHp = 50000;

    // 1. Poison + Fire => TOXIC BLAST
    sim.damageEnemy(dummy, 20, 'poison', 0, 0);
    expect(dummy.poisonStacks).toBe(1);
    const evFire = sim.step(FIXED_DT, emptyInput());
    void evFire;
    sim.damageEnemy(dummy, 25, 'fire', 0, 0);
    expect(dummy.burnTimer).toBeGreaterThan(0);

    // 2. Acid + Lightning => ELECTROLYSIS
    sim.damageEnemy(dummy, 20, 'acid', 0, 0);
    expect(dummy.acidTimer).toBeGreaterThan(0);
    sim.damageEnemy(dummy, 25, 'lightning', 0, 0);

    // 3. EMP + Laser => SHATTER BEAM
    sim.damageEnemy(dummy, 20, 'emp', 0, 0);
    expect(dummy.empStunTimer).toBeGreaterThan(0);
    sim.damageEnemy(dummy, 25, 'laser', 0, 0);

    // 4. Time-Slow + Bullet => EXECUTION
    sim.damageEnemy(dummy, 20, 'timeslow', 0, 0);
    expect(dummy.slowTimer).toBeGreaterThan(0);
    sim.damageEnemy(dummy, 25, 'bullet', 0, 0);

    expect(sim.telemetry.combos).toBe(4);
    expect(sim.getDamageTypesUsed().sort()).toEqual([
      'acid',
      'bullet',
      'emp',
      'fire',
      'laser',
      'lightning',
      'poison',
      'timeslow',
    ]);
  });

  it('drops weapons with pickup grace delay and keeps fallback pistol equipped', () => {
    const sim = new GameSim({ seed: 7 });
    sim.player.slots[0] = sim.makeWeaponSlot('prism_laser');
    sim.player.slots[1] = sim.makeWeaponSlot('scattergun');
    sim.player.activeSlot = 0;

    const dropped = sim.dropActiveWeapon();
    expect(dropped).toBe(true);
    expect(sim.player.slots[0]).toBeNull();
    expect(sim.player.activeSlot).toBe(1);

    const crate = sim.pickups.find((p) => p.kind === 'weapon' && p.weaponId === 'prism_laser');
    expect(crate).toBeDefined();
    expect(crate!.pickupDelay).toBeGreaterThan(0.5);

    // Drop the last remaining gun -> auto-equips fallback pulse_pistol
    const droppedLast = sim.dropActiveWeapon();
    expect(droppedLast).toBe(true);
    expect(sim.getActiveSlot().weaponId).toBe('pulse_pistol');
  });

  it('arms dropped weapons as grenades when volatile_toss perk is owned', () => {
    const sim = new GameSim({ seed: 13 });
    sim.player.perks.volatile_toss = 1;
    sim.player.slots[0] = sim.makeWeaponSlot('napalm_launcher');
    sim.player.activeSlot = 0;

    const enemy = sim.spawnEnemy('grunt', 'any', sim.player.x + 66, sim.player.y);
    const startHp = enemy.hp;

    sim.dropActiveWeapon();
    const crate = sim.pickups.find((p) => p.volatileTimer !== undefined);
    expect(crate).toBeDefined();

    // Advance until grenade detonates
    for (let i = 0; i < 90; i++) {
      sim.step(FIXED_DT, emptyInput());
    }
    expect(enemy.hp).toBeLessThan(startHp);
  });

  it('pauses on level-up perk selection and applies chosen perk', () => {
    const sim = new GameSim({ seed: 99 });
    sim.grantXp(200);
    sim.step(FIXED_DT, emptyInput());
    expect(sim.phase).toBe('awaiting_perk');
    expect(sim.player.perkChoices.length).toBe(4);

    const pick = emptyInput();
    pick.perkChoice = 0;
    sim.step(FIXED_DT, pick);
    expect(sim.phase).toBe('playing');
    expect(Object.keys(sim.telemetry.perksPicked).length).toBe(1);
  });

  it('runs deterministically with identical seed and bot inputs', () => {
    const run = (): { score: number; kills: number; x: number; y: number } => {
      const sim = new GameSim({ seed: 2026 });
      const bot = new BalanceBot(BOT_PROFILES.expert!, 2026);
      for (let i = 0; i < 900; i++) {
        sim.step(FIXED_DT, bot.decide(sim, FIXED_DT));
      }
      return {
        score: sim.player.score,
        kills: sim.player.kills,
        x: sim.player.x,
        y: sim.player.y,
      };
    };

    expect(run()).toEqual(run());
  });

  it('allows direct weapon slot switching (0, 1, 2) and prev/next cycling', () => {
    const sim = new GameSim({ seed: 55 });
    sim.enemies = [];
    sim.spawns = [];
    sim.player.slots[0] = sim.makeWeaponSlot('pulse_pistol');
    sim.player.slots[1] = sim.makeWeaponSlot('prism_laser');
    sim.player.slots[2] = sim.makeWeaponSlot('arc_tesla');
    sim.player.activeSlot = 0;

    sim.step(FIXED_DT, { ...emptyInput(), weaponSlot: 2 });
    expect(sim.player.activeSlot).toBe(2);

    sim.step(FIXED_DT, { ...emptyInput(), weaponSlot: 1 });
    expect(sim.player.activeSlot).toBe(1);

    sim.step(FIXED_DT, { ...emptyInput(), prevWeapon: true });
    expect(sim.player.activeSlot).toBe(0);

    sim.step(FIXED_DT, { ...emptyInput(), prevWeapon: true });
    expect(sim.player.activeSlot).toBe(2);

    sim.step(FIXED_DT, { ...emptyInput(), nextWeapon: true });
    expect(sim.player.activeSlot).toBe(0);
  });

  it('lets Grunts pick up humans, frees them when killed, and lets Brains abduct & mutate them', () => {
    const sim = new GameSim({ seed: 77 });
    sim.enemies = [];
    sim.spawns = [];
    sim.survivors = [
      {
        id: 9001,
        kind: 'human',
        x: 640,
        y: 300,
        vx: 0,
        vy: 0,
        radius: 11,
        animPhase: 0,
        panicTimer: 0,
        capturedByEnemyId: null,
        captureTimer: 0,
        freeGraceTimer: 0,
      },
    ];
    // Keep player far away so survivor isn't auto-rescued
    sim.player.x = 180;
    sim.player.y = 700;

    const grunt = sim.spawnEnemy('grunt', 'any', 640, 316);
    sim.step(FIXED_DT, emptyInput());
    expect(grunt.carryingSurvivorId).toBe(9001);
    expect(sim.survivors[0]!.capturedByEnemyId).toBe(grunt.id);

    // Killing the kidnapper frees the human!
    sim.damageEnemy(grunt, 999, 'bullet', 0, 0);
    expect(sim.survivors[0]!.capturedByEnemyId).toBeNull();

    // Wait out freeGraceTimer, then spawn a Brain right next to the human
    sim.survivors[0]!.freeGraceTimer = 0;
    const brain = sim.spawnEnemy('brain', 'any', sim.survivors[0]!.x, sim.survivors[0]!.y + 12);
    sim.step(FIXED_DT, emptyInput());
    expect(brain.carryingSurvivorId).toBe(9001);

    // Advance past Brain mutation timer (2.8s)
    for (let i = 0; i < 200; i++) {
      sim.step(FIXED_DT, emptyInput());
    }
    expect(sim.survivors.length).toBe(0);
    expect(sim.enemies.some((e) => e.type === 'prog')).toBe(true);
  });

  it('Track A: builds accuracy bloom on sustained fire and locks it with Sharpshooter', () => {
    const sim = new GameSim({ seed: 301 });
    sim.player.slots[0] = sim.makeWeaponSlot('rapid_smg');
    sim.player.activeSlot = 0;
    sim.spawnEnemy('hulk', 'any', 900, 420);

    for (let i = 0; i < 25; i++) {
      sim.step(FIXED_DT, { ...emptyInput(), fire: true });
    }
    expect(sim.player.spreadBloom).toBeGreaterThan(0.04);

    // Sharpshooter pins bloom immediately to 0
    sim.player.perks.sharpshooter = 1;
    sim.step(FIXED_DT, { ...emptyInput(), fire: true });
    expect(sim.player.spreadBloom).toBe(0);
  });

  it('Track A: spawns flanking curl-in bearings and rare elite variants on Sector 2+', () => {
    const sim = new GameSim({ seed: 302, startLevel: 2 });
    sim.enemies = [];
    sim.spawns = [];
    let elites = 0;
    for (let i = 0; i < 120; i++) {
      const e = sim.spawnEnemy('swarmer', 'any', 300, 300);
      expect(e.flankBearing).toBeGreaterThanOrEqual(0);
      expect(e.flankBearing).toBeLessThanOrEqual(Math.PI * 2);
      if (e.variant) {
        elites++;
        expect(e.scale).toBeGreaterThan(1.1);
      }
    }
    expect(elites).toBeGreaterThan(0);

    // Verify flanking curves a distant chaser slightly off the straight line to the player
    const chaser = sim.spawnEnemy('swarmer', 'any', sim.player.x + 300, sim.player.y);
    chaser.flankBearing = Math.PI * 0.5; // curl downward
    chaser.vx = 0;
    chaser.vy = 0;
    for (let i = 0; i < 10; i++) sim.step(FIXED_DT, emptyInput());
    expect(chaser.vy).toBeGreaterThan(5);
  });
});
