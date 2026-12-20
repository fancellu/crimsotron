import { describe, expect, it } from 'vitest';
import { GameSim } from '../src/sim/GameSim';
import { BOT_PROFILES, BalanceBot } from '../src/sim/bot/BalanceBot';
import { QUESTS, STARTER_PERKS, STARTER_WEAPONS, getUnlockQuestForPerk, getUnlockQuestForWeapon } from '../src/sim/data/quests';
import { ALL_PERK_IDS, PERK_DEFS, getPerkChoiceCount, rollPerkChoices } from '../src/sim/data/perks';
import { ALL_WEAPON_IDS, WEAPON_DEFS } from '../src/sim/data/weapons';
import { ENEMY_DEFS } from '../src/sim/data/enemies';
import { LEVELS, getLevelDef } from '../src/sim/data/levels';
import { CAMPAIGN_LEVELS, FIXED_DT, emptyInput } from '../src/sim/types';
import { HighScoreStore, formatTime } from '../src/ui/HighScores';
import { ProgressionStore } from '../src/ui/ProgressionStore';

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

  it('applies all 8 damage types and triggers all 12 elemental synergies', () => {
    const sim = new GameSim({ seed: 101 });
    sim.enemies = [];
    sim.spawns = [];

    const dummy = sim.spawnEnemy('boss_omegatron', 'any', 640, 420);
    dummy.hp = 50000;
    dummy.maxHp = 50000;
    const bioDummy = sim.spawnEnemy('spitter', 'any', 640, 500);
    bioDummy.hp = 50000;
    bioDummy.maxHp = 50000;
    const neighbor = sim.spawnEnemy('hulk', 'any', 690, 420);
    neighbor.hp = 5000;
    neighbor.maxHp = 5000;
    // Step once to populate the spatial grid before triggering AoE/arc synergies
    sim.step(FIXED_DT, emptyInput());

    const resetStatuses = (): void => {
      for (const t of [dummy, bioDummy]) {
        t.burnTimer = 0;
        t.acidTimer = 0;
        t.poisonTimer = 0;
        t.poisonStacks = 0;
        t.empStunTimer = 0;
        t.slowTimer = 0;
        t.synergyCooldown = 0;
      }
    };

    // 1. Poison + Fire => TOXIC BLAST (on bio target — robots are immune to Poison!)
    resetStatuses();
    sim.damageEnemy(bioDummy, 20, 'poison', 0, 0);
    expect(bioDummy.poisonStacks).toBe(1);
    sim.damageEnemy(bioDummy, 25, 'fire', 0, 0);
    expect(bioDummy.burnTimer).toBeGreaterThan(0);

    // 2. Acid + Lightning => ELECTROLYSIS
    resetStatuses();
    sim.damageEnemy(dummy, 20, 'acid', 0, 0);
    expect(dummy.acidTimer).toBeGreaterThan(0);
    sim.damageEnemy(dummy, 25, 'lightning', 0, 0);

    // 3. EMP + Laser => SHATTER BEAM
    resetStatuses();
    sim.damageEnemy(dummy, 20, 'emp', 0, 0);
    expect(dummy.empStunTimer).toBeGreaterThan(0);
    sim.damageEnemy(dummy, 25, 'laser', 0, 0);

    // 4. Time-Slow + Bullet => EXECUTION
    resetStatuses();
    sim.damageEnemy(dummy, 20, 'timeslow', 0, 0);
    expect(dummy.slowTimer).toBeGreaterThan(0);
    sim.damageEnemy(dummy, 25, 'bullet', 0, 0);

    // 5. Acid + Fire => THERMITE MELT
    resetStatuses();
    sim.damageEnemy(dummy, 20, 'acid', 0, 0);
    sim.damageEnemy(dummy, 25, 'fire', 0, 0);

    // 6. Time-Slow + Fire => THERMAL SHOCK
    resetStatuses();
    sim.damageEnemy(dummy, 20, 'timeslow', 0, 0);
    sim.damageEnemy(dummy, 25, 'fire', 0, 0);

    // 7. Fire + Lightning => PLASMA OVERLOAD (arcs to neighbor)
    resetStatuses();
    sim.damageEnemy(dummy, 20, 'fire', 0, 0);
    const arcsBefore = sim.lightningArcs.length;
    sim.damageEnemy(dummy, 25, 'lightning', 0, 0);
    expect(sim.lightningArcs.length).toBeGreaterThan(arcsBefore);

    // 8. Poison + EMP => NEUROTOXIN (on bio target)
    resetStatuses();
    sim.damageEnemy(bioDummy, 20, 'poison', 0, 0);
    sim.damageEnemy(bioDummy, 25, 'emp', 0, 0);

    // 9. Time-Slow + EMP => STASIS LOCK (spawns free timeslow bubble)
    resetStatuses();
    sim.damageEnemy(dummy, 20, 'timeslow', 0, 0);
    sim.damageEnemy(dummy, 25, 'emp', 0, 0);
    expect(sim.hazards.some((h) => h.kind === 'timeslow')).toBe(true);

    // 10. Acid + Bullet => ARMOR SHRED
    resetStatuses();
    sim.damageEnemy(dummy, 20, 'acid', 0, 0);
    sim.damageEnemy(dummy, 25, 'bullet', 0, 0);

    // 11. Time-Slow + Lightning => SUPERCONDUCTOR
    resetStatuses();
    sim.damageEnemy(dummy, 20, 'timeslow', 0, 0);
    sim.damageEnemy(dummy, 25, 'lightning', 0, 0);

    // 12. Poison + Acid => PLAGUE MELT (on bio target)
    resetStatuses();
    sim.damageEnemy(bioDummy, 20, 'poison', 0, 0);
    sim.damageEnemy(bioDummy, 25, 'acid', 0, 0);
    expect(bioDummy.poisonStacks).toBeGreaterThanOrEqual(3);

    // 13. Acid + Explosion => SHRAPNEL BURST (6 shrapnel shards)
    resetStatuses();
    sim.projectiles = [];
    sim.damageEnemy(dummy, 20, 'acid', 0, 0);
    sim.damageEnemy(dummy, 25, 'explosion', 0, 0);
    expect(sim.projectiles.length).toBe(6);

    // 14. Fire + Explosion => FUEL-AIR BLAST
    resetStatuses();
    sim.damageEnemy(dummy, 20, 'fire', 0, 0);
    sim.damageEnemy(dummy, 25, 'explosion', 0, 0);

    expect(sim.telemetry.combos).toBe(14);
    // Cooldown prevents rapid-fire synergy spam on the very next hit
    expect(dummy.synergyCooldown).toBeGreaterThan(0);
    sim.damageEnemy(dummy, 25, 'acid', 0, 0);
    expect(sim.telemetry.combos).toBe(14);

    expect(sim.getDamageTypesUsed().sort()).toEqual([
      'acid',
      'bullet',
      'emp',
      'explosion',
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

  it('banks level-up perks non-blockingly until player opens the perk menu, and preserves choices on defer', () => {
    const sim = new GameSim({ seed: 99 });
    // Grant enough XP for 2 level-ups
    sim.grantXp(sim.player.nextXp);
    sim.grantXp(sim.player.nextXp);
    sim.step(FIXED_DT, emptyInput());

    // Must NOT auto-pause gameplay!
    expect(sim.phase).toBe('playing');
    expect(sim.player.pendingPerks).toBe(2);

    // Opening perk menu via input transitions cleanly
    sim.step(FIXED_DT, { ...emptyInput(), openPerkMenu: true });
    expect(sim.phase).toBe('awaiting_perk');
    expect(sim.player.perkChoices.length).toBe(4);
    const initialChoices = [...sim.player.perkChoices];

    // Closing perk menu defers without losing banked perks or rerolling choices
    sim.closePerkMenu();
    expect(sim.phase).toBe('playing');
    expect(sim.player.pendingPerks).toBe(2);
    expect(sim.openPerkMenu()).toBe(true);
    expect(sim.player.perkChoices).toEqual(initialChoices);

    // Picking one perk decrements pendingPerks and keeps menu open for the next banked pick
    const pick = emptyInput();
    pick.perkChoice = 0;
    sim.step(FIXED_DT, pick);
    expect(sim.player.pendingPerks).toBe(1);
    expect(Object.keys(sim.telemetry.perksPicked).length).toBe(1);
    expect(sim.phase).toBe('awaiting_perk');

    // Picking the second perk returns to playing
    sim.step(FIXED_DT, pick);
    expect(sim.player.pendingPerks).toBe(0);
    expect(sim.phase).toBe('playing');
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
        prevX: 640,
        prevY: 300,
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

  it('Track B: executes all 6 legendary Crimsonland power-ups', () => {
    const sim = new GameSim({ seed: 401 });
    sim.enemies = [];
    sim.spawns = [];

    // 1. Reflex Boost: free ammo + timeSlowFactor active + duration stacking
    const slot = sim.getActiveSlot();
    slot.clip = 2;
    sim.collectPowerup('reflex_boost', sim.player.x, sim.player.y);
    expect(slot.clip).toBe(slot.maxClip);
    sim.step(FIXED_DT, { ...emptyInput(), fire: true });
    expect(slot.clip).toBe(slot.maxClip); // free ammo!
    expect(sim.timeSlowFactor).toBeGreaterThan(0.5);

    // 2. Fireblast: 16 radial shots
    const beforeProj = sim.projectiles.length;
    sim.collectPowerup('fireblast', sim.player.x, sim.player.y);
    expect(sim.projectiles.length).toBeGreaterThanOrEqual(beforeProj + 16);

    // 3. Shock Chain: hits enemies
    const e1 = sim.spawnEnemy('hulk', 'any', 200, 200);
    const e2 = sim.spawnEnemy('hulk', 'any', 900, 600);
    const hp1 = e1.hp;
    const hp2 = e2.hp;
    sim.collectPowerup('shock_chain', sim.player.x, sim.player.y);
    expect(e1.hp).toBeLessThan(hp1);
    expect(e2.hp).toBeLessThan(hp2);

    // 4. Freeze: immobilizes enemy and emits shatter on kill
    sim.collectPowerup('freeze', sim.player.x, sim.player.y);
    expect(sim.player.freezeTimer).toBeGreaterThan(0);

    // 5. Energizer: touching non-boss eats it instantly (clear perk modal from earlier XP)
    sim.player.pendingPerks = 0;
    sim.phase = 'playing';
    sim.player.invulnTimer = 0;
    const victim = sim.spawnEnemy('grunt', 'any', sim.player.x + 8, sim.player.y);
    const startKills = sim.player.kills;
    sim.collectPowerup('energizer', sim.player.x, sim.player.y);
    sim.step(FIXED_DT, emptyInput());
    expect(sim.player.kills).toBeGreaterThan(startKills);
    void victim;

    // 6. Nuke: deals radial blast + stray shrapnel
    const nukeTarget = sim.spawnEnemy('hulk', 'any', sim.player.x + 80, sim.player.y);
    const preNukeHp = nukeTarget.hp;
    sim.collectPowerup('nuke', sim.player.x, sim.player.y);
    expect(nukeTarget.hp).toBeLessThan(preNukeHp);
  });

  it('Track C: Shrinkifier shrinks & pops, Splitter splits (bounded gen 2), Seeker homes, Rail snowballs', () => {
    const sim = new GameSim({ seed: 501 });
    sim.enemies = [];
    sim.spawns = [];

    // 1. Shrinkifier 5K shrinks a Hulk until it pops
    const hulk = sim.spawnEnemy('hulk', 'any', sim.player.x + 120, sim.player.y);
    hulk.hp = 5000;
    hulk.maxHp = 5000;
    sim.player.slots[0] = sim.makeWeaponSlot('shrinkifier');
    sim.player.activeSlot = 0;
    const origScale = hulk.scale;
    for (let i = 0; i < 40; i++) {
      if (!sim.enemies.includes(hulk)) break;
      sim.step(FIXED_DT, { ...emptyInput(), fire: true, aimWorldX: hulk.x, aimWorldY: hulk.y });
    }
    expect(!sim.enemies.includes(hulk) || hulk.scale < origScale).toBe(true);

    // 2. Splitter Gun spawns 2 daughter projectiles on hit
    sim.phase = 'playing';
    sim.player.pendingPerks = 0;
    sim.enemies = [];
    sim.projectiles = [];
    sim.player.spreadBloom = 0;
    sim.player.slots[0] = sim.makeWeaponSlot('splitter_gun');
    sim.player.activeSlot = 0;
    const spTarget = sim.spawnEnemy('hulk', 'any', sim.player.x + 80, sim.player.y);
    spTarget.hp = 500;
    sim.step(FIXED_DT, { ...emptyInput(), fire: true, aimWorldX: spTarget.x, aimWorldY: spTarget.y });
    for (let i = 0; i < 20; i++) sim.step(FIXED_DT, emptyInput());
    expect(sim.projectiles.some((pr) => (pr.splitGen ?? 0) === 1)).toBe(true);

    // 3. Seeker Swarm launches 3 homing rockets
    sim.projectiles = [];
    sim.player.slots[0] = sim.makeWeaponSlot('seeker_swarm');
    sim.player.activeSlot = 0;
    sim.step(FIXED_DT, { ...emptyInput(), fire: true, aimWorldX: spTarget.x, aimWorldY: spTarget.y });
    expect(sim.projectiles.filter((pr) => pr.homing).length).toBe(3);

    // 4. Helios Rail snowballs damage across lined-up enemies
    sim.enemies = [];
    sim.projectiles = [];
    sim.player.slots[0] = sim.makeWeaponSlot('helios_rail');
    sim.player.activeSlot = 0;
    const g1 = sim.spawnEnemy('grunt', 'any', sim.player.x + 90, sim.player.y);
    g1.hp = 10;
    const h2 = sim.spawnEnemy('hulk', 'any', sim.player.x + 190, sim.player.y);
    h2.hp = 500;
    sim.step(FIXED_DT, { ...emptyInput(), fire: true, aimWorldX: h2.x, aimWorldY: h2.y });
    expect(g1.hp).toBeLessThanOrEqual(0);
    expect(h2.hp).toBeLessThan(500);
  });

  it('Track D: executes Radioactive, Plaguebearer, Evil Eyes, Pyrokinetic, LDR, Mr. Melee, and Man Bomb', () => {
    const sim = new GameSim({ seed: 601 });
    sim.enemies = [];
    sim.spawns = [];

    // 1. Radioactive aura melts nearby enemy
    sim.player.perks.radioactive = 1;
    const radTarget = sim.spawnEnemy('hulk', 'any', sim.player.x + 60, sim.player.y);
    const radHp = radTarget.hp;
    for (let i = 0; i < 30; i++) sim.step(FIXED_DT, emptyInput());
    expect(radTarget.hp).toBeLessThan(radHp);

    // 2. Evil Eyes + Pyrokinetic freeze and flare aimed enemy
    sim.player.perks.evil_eyes = 1;
    sim.player.perks.pyrokinetic = 1;
    const eyeTarget = sim.spawnEnemy('hulk', 'any', sim.player.x + 220, sim.player.y);
    const eyeHp = eyeTarget.hp;
    for (let i = 0; i < 40; i++) {
      sim.step(FIXED_DT, { ...emptyInput(), aimWorldX: eyeTarget.x, aimWorldY: eyeTarget.y });
    }
    expect(eyeTarget.evilEyeFrozen).toBe(true);
    expect(eyeTarget.hp).toBeLessThan(eyeHp);

    // 3. Long Distance Runner builds momentum while moving
    sim.player.perks.long_distance_runner = 1;
    for (let i = 0; i < 30; i++) sim.step(FIXED_DT, { ...emptyInput(), moveX: 1 });
    expect(sim.player.runMomentum).toBeGreaterThan(0.4);

    // 4. Plaguebearer + Mr. Melee trigger on melee contact
    sim.player.perks.plaguebearer = 1;
    sim.player.perks.mr_melee = 1;
    sim.player.invulnTimer = 0;
    const biter = sim.spawnEnemy('grunt', 'any', sim.player.x + 5, sim.player.y);
    biter.hp = 120;
    biter.maxHp = 120;
    sim.step(FIXED_DT, emptyInput());
    expect(biter.plagueTimer).toBeGreaterThan(0);
    expect(biter.hp).toBeLessThan(120);

    // 5. Man Bomb triggers 12-bolt plasma ring after standing still 3s
    sim.player.perks.man_bomb = 1;
    sim.projectiles = [];
    sim.player.standStillTimer = 2.95;
    sim.step(FIXED_DT * 4, emptyInput());
    expect(sim.projectiles.length).toBeGreaterThanOrEqual(12);
  });

  it('Track E: Survival spawns continuously and HighScoreStore sorts properly', () => {
    // 1. Survival mode spawns continuously without wave clear
    const surv = new GameSim({ seed: 701, mode: 'survival' });
    for (let i = 0; i < 120; i++) surv.step(FIXED_DT, emptyInput());
    expect(surv.phase).toBe('playing');
    expect(surv.enemies.length).toBeGreaterThan(0);

    // 2. HighScoreStore sorting & time formatting
    const store = new HighScoreStore(false);
    expect(store.record({ mode: 'campaign', score: 1000, duration: 30, level: 2, kills: 10, rescues: 1 })).toBe(true);
    expect(store.record({ mode: 'campaign', score: 2500, duration: 60, level: 4, kills: 30, rescues: 2 })).toBe(true);
    expect(store.record({ mode: 'campaign', score: 500, duration: 10, level: 1, kills: 4, rescues: 0 })).toBe(false);
    expect(store.getModeScores('campaign')[0]!.score).toBe(2500);

    expect(store.record({ mode: 'survival', score: 3000, duration: 42.5, level: 2, kills: 20, rescues: 0 })).toBe(true);
    expect(store.record({ mode: 'survival', score: 8500, duration: 95.25, level: 5, kills: 55, rescues: 0 })).toBe(true);
    expect(store.getModeScores('survival')[0]!.score).toBe(8500);
    expect(formatTime(95.25)).toBe('01:35.25');
  });

  it('Quest Mode: enforces starter unlock gates, unlocks weapons/perks on clear, and accelerates idle waves', () => {
    // 1. Fresh ProgressionStore starts with 3 weapons, 15 perks, and only Quest 1.1 unlocked
    const prog = new ProgressionStore(false);
    expect(QUESTS.length).toBe(30);
    expect(prog.getUnlockedWeapons().size).toBe(STARTER_WEAPONS.length);
    expect(prog.getUnlockedPerks().size).toBe(STARTER_PERKS.length);
    expect(prog.isQuestUnlocked('1.1')).toBe(true);
    expect(prog.isQuestUnlocked('1.2')).toBe(false);

    // 2. Survival respects locked perk pool
    const surv = new GameSim({
      seed: 801,
      mode: 'survival',
      unlockedWeapons: prog.getUnlockedWeapons(),
      unlockedPerks: prog.getUnlockedPerks(),
    });
    const choices = rollPerkChoices(surv.player, surv.rng, 4, surv.unlockedPerks ?? undefined);
    for (const c of choices) {
      expect(prog.getUnlockedPerks().has(c)).toBe(true);
    }

    // 3. Clearing Quest 1.1 with BalanceBot unlocks 1.2 + prism_laser
    const qSim = new GameSim({
      seed: 802,
      mode: 'quest',
      questId: '1.1',
      unlockedWeapons: prog.getUnlockedWeapons(),
      unlockedPerks: prog.getUnlockedPerks(),
    });
    const bot = new BalanceBot(BOT_PROFILES.expert!, 802);
    for (let i = 0; i < 60 * 90 && qSim.phase !== 'victory' && qSim.phase !== 'game_over'; i++) {
      qSim.step(FIXED_DT, bot.decide(qSim, FIXED_DT));
    }
    expect(qSim.phase).toBe('victory');

    // Verify unspent banked-perk time bonus formula (-1.0s per unspent perk)
    const bonusSim = new GameSim({ seed: 804, mode: 'quest', questId: '1.1' });
    bonusSim.spawns = [{ enemy: 'grunt', count: 1, delay: 0, interval: 1, spawned: 1, timer: 0, edge: 'sides' }];
    bonusSim.enemies = [];
    const target = bonusSim.spawnEnemy('grunt', 'any', bonusSim.player.x + 60, bonusSim.player.y);
    bonusSim.player.pendingPerks = 2;
    bonusSim.levelTime = 12;
    bonusSim.damageEnemy(target, 999, 'bullet', 0, 0);
    bonusSim.step(FIXED_DT, emptyInput());
    expect(bonusSim.phase).toBe('victory');
    expect(bonusSim.telemetry.questTimeBonus).toBeGreaterThanOrEqual(2.0);
    expect(bonusSim.telemetry.questFinalTime).toBeLessThan(bonusSim.levelTime);

    const res = prog.recordQuestClear('1.1', qSim.telemetry.questFinalTime ?? qSim.levelTime);
    expect(res.newlyUnlockedWeapon).toBe('prism_laser');
    expect(res.nextQuestId).toBe('1.2');
    expect(prog.isQuestUnlocked('1.2')).toBe(true);
    expect(prog.getUnlockedWeapons().has('prism_laser')).toBe(true);

    // 4. Early wave acceleration: clearing arena pulls next wave forward after ~2s
    const accelSim = new GameSim({ seed: 803, mode: 'quest', questId: '1.1' });
    accelSim.spawns = [
      { enemy: 'grunt', count: 1, delay: 0, interval: 1, spawned: 1, timer: 0, edge: 'sides' },
      { enemy: 'grunt', count: 3, delay: 12, interval: 0.5, spawned: 0, timer: 12, edge: 'sides' },
    ];
    accelSim.enemies = [];
    accelSim.levelTime = 2.0;
    for (let i = 0; i < 140; i++) accelSim.step(FIXED_DT, emptyInput());
    expect(accelSim.spawns[1]!.timer).toBeLessThan(2);
  });

  it('continues moving and expiring in-flight projectiles during level_clear phase', () => {
    const sim = new GameSim({ seed: 901, mode: 'campaign' });
    sim.spawns = [];
    sim.enemies = [];
    sim.phase = 'level_clear';
    sim.levelClearTimer = 2.0;
    sim.projectiles = [
      {
        id: 1,
        owner: 'player',
        weaponId: 'pulse_pistol',
        damageType: 'bullet',
        x: 640,
        y: 420,
        prevX: 640,
        prevY: 420,
        vx: 500,
        vy: 0,
        radius: 4,
        damage: 20,
        life: 0.25,
        maxLife: 0.25,
        pierce: 0,
        bounces: 0,
        knockback: 0,
        hitIds: [],
        color: '#ffe875',
        size: 4,
        dead: false,
      },
    ];

    sim.step(FIXED_DT, emptyInput());
    expect(sim.projectiles.length).toBe(1);
    expect(sim.projectiles[0]!.x).toBeGreaterThan(645);

    // Advance past projectile lifetime — projectile should expire cleanly
    for (let i = 0; i < 20; i++) sim.step(FIXED_DT, emptyInput());
    expect(sim.projectiles.length).toBe(0);
  });

  it('Pass 3: EMP shockwave marks enemy shots dead without skipping remaining projectiles and snapshots prevX/prevY', () => {
    const sim = new GameSim({ seed: 902, mode: 'campaign' });
    sim.spawns = [];
    sim.enemies = [];
    const target = sim.spawnEnemy('grunt', 'any', 640, 420);
    target.hp = 500;
    const startPlayerX = sim.player.x;

    // Enemy shot right at EMP blast center + player EMP orb hitting target + unrelated player bullet
    sim.projectiles = [
      {
        id: 1,
        owner: 'enemy',
        damageType: 'acid',
        x: 645,
        y: 420,
        prevX: 645,
        prevY: 420,
        vx: 0,
        vy: 100,
        radius: 5,
        damage: 10,
        life: 2,
        maxLife: 2,
        pierce: 0,
        bounces: 0,
        knockback: 0,
        hitIds: [],
        color: '#a3e635',
        size: 5,
        dead: false,
      },
      {
        id: 2,
        owner: 'player',
        weaponId: 'emp_disruptor',
        damageType: 'emp',
        x: 640,
        y: 420,
        prevX: 640,
        prevY: 420,
        vx: 100,
        vy: 0,
        radius: 8,
        damage: 30,
        life: 1,
        maxLife: 1,
        pierce: 0,
        bounces: 0,
        knockback: 0,
        hitIds: [],
        color: '#22f3ff',
        size: 8,
        explodeRadius: 120,
        empPulse: true,
        dead: false,
      },
      {
        id: 3,
        owner: 'player',
        weaponId: 'pulse_pistol',
        damageType: 'bullet',
        x: 300,
        y: 300,
        prevX: 300,
        prevY: 300,
        vx: 600,
        vy: 0,
        radius: 4,
        damage: 20,
        life: 1,
        maxLife: 1,
        pierce: 0,
        bounces: 0,
        knockback: 0,
        hitIds: [],
        color: '#ffe875',
        size: 4,
        dead: false,
      },
    ];

    sim.step(FIXED_DT, { ...emptyInput(), moveX: 1 });
    // Enemy bullet & EMP orb removed cleanly; unrelated bullet still stepped!
    expect(sim.projectiles.length).toBe(1);
    expect(sim.projectiles[0]!.id).toBe(3);
    expect(sim.projectiles[0]!.prevX).toBe(300);
    expect(sim.projectiles[0]!.x).toBeGreaterThan(305);
    // Player prevX/prevY snapshot captured before movement
    expect(sim.player.prevX).toBe(startPlayerX);
    expect(sim.player.x).toBeGreaterThan(startPlayerX);
  });

  it('Follow-up #13: Shrinkifier pop sets hp=0 so trailing projectile cannot hit removed enemy', () => {
    const sim = new GameSim({ seed: 913 });
    sim.enemies = [];
    sim.spawns = [];

    const target = sim.spawnEnemy('grunt', 'any', 640, 420);
    target.hp = 200;
    target.maxHp = 200;
    target.scale = 0.5; // One Shrinkifier hit (0.5 * 0.74 = 0.37 < 0.45) pops it while hp > 0

    sim.projectiles = [
      {
        id: 1,
        owner: 'player',
        weaponId: 'shrinkifier',
        damageType: 'timeslow',
        x: 640,
        y: 420,
        prevX: 640,
        prevY: 420,
        vx: 100,
        vy: 0,
        radius: 6,
        damage: 10,
        life: 1,
        maxLife: 1,
        pierce: 0,
        bounces: 0,
        knockback: 0,
        hitIds: [],
        color: '#a78bfa',
        size: 6,
        isShrink: true,
        dead: false,
      },
      {
        id: 2,
        owner: 'player',
        weaponId: 'pulse_pistol',
        damageType: 'bullet',
        x: 640,
        y: 420,
        prevX: 640,
        prevY: 420,
        vx: 100,
        vy: 0,
        radius: 6,
        damage: 25,
        life: 1,
        maxLife: 1,
        pierce: 0,
        bounces: 0,
        knockback: 0,
        hitIds: [],
        color: '#ffe875',
        size: 5,
        dead: false,
      },
    ];

    const events = sim.step(FIXED_DT, emptyInput());
    expect(events.some((ev) => ev.type === 'shrink_pop')).toBe(true);
    expect(events.filter((ev) => ev.type === 'hit').length).toBe(1);
    expect(target.hp).toBe(0);
    expect(sim.enemies.length).toBe(0);
    expect(sim.projectiles.length).toBe(1);
    expect(sim.projectiles[0]!.id).toBe(2);
  });

  it('Crimsonland 57-perk parity: 69 perks total, unlocks, prerequisites, choice counts, and exclusions', () => {
    expect(ALL_PERK_IDS.length).toBe(69);
    expect(STARTER_PERKS.length).toBe(33);

    // Every non-starter perk is unlockable by a quest
    const starterSet = new Set(STARTER_PERKS);
    for (const id of ALL_PERK_IDS) {
      if (!starterSet.has(id)) {
        expect(getUnlockQuestForPerk(id), `missing unlock quest for ${id}`).toBeDefined();
      }
    }

    // Choice counts: base 4, Perk Expert 5, Perk Master 6
    const sim = new GameSim({ seed: 1001 });
    expect(getPerkChoiceCount(sim.player)).toBe(4);
    sim.player.perks.perk_expert = 1;
    expect(getPerkChoiceCount(sim.player)).toBe(5);
    sim.player.perks.perk_master = 1;
    expect(getPerkChoiceCount(sim.player)).toBe(6);

    // Prerequisites gate ninja, perk_master, and greater_regeneration
    const fresh = new GameSim({ seed: 1002 });
    for (let i = 0; i < 40; i++) {
      const rolled = rollPerkChoices(fresh.player, fresh.rng, 68);
      expect(rolled.includes('ninja')).toBe(false);
      expect(rolled.includes('perk_master')).toBe(false);
      expect(rolled.includes('greater_regeneration')).toBe(false);
    }
    fresh.player.perks.dodger = 1;
    fresh.player.perks.perk_expert = 1;
    fresh.player.perks.regeneration = 1;
    const unlockedPool = rollPerkChoices(fresh.player, fresh.rng, 68);
    expect(unlockedPool.includes('ninja')).toBe(true);
    expect(unlockedPool.includes('perk_master')).toBe(true);
    expect(unlockedPool.includes('greater_regeneration')).toBe(true);

    // Quest exclusions (noQuest)
    const questPool = rollPerkChoices(fresh.player, fresh.rng, 68, undefined, {
      mode: 'quest',
      score: 5000,
    });
    for (const id of questPool) {
      expect(PERK_DEFS[id].noQuest).toBeFalsy();
    }

    // Death Clock exclusions (blockedByDeathClock)
    fresh.player.perks.death_clock = 1;
    fresh.player.deathClockTimer = 30;
    const dcPool = rollPerkChoices(fresh.player, fresh.rng, 68, undefined, {
      mode: 'survival',
      score: 5000,
    });
    for (const id of dcPool) {
      expect(PERK_DEFS[id].blockedByDeathClock).toBeFalsy();
    }
  });

  it('Crimsonland combat & reload perks: anxious, stationary, angry, regression, ammo within, tough, poison, damage', () => {
    const sim = new GameSim({ seed: 1003 });
    sim.enemies = [];
    sim.spawns = [];

    // 1. Anxious Loader shaves reload time on fresh fire tap
    sim.player.perks.anxious_loader = 1;
    const slot = sim.getActiveSlot();
    slot.reloadDuration = 1.25;
    slot.reloadTimer = 1.0;
    sim.step(FIXED_DT, { ...emptyInput(), fire: true });
    expect(slot.reloadTimer).toBeLessThan(1.0 - FIXED_DT - 0.04);

    // 2. Stationary Reloader triples reload speed while standing still
    const srSim = new GameSim({ seed: 1004 });
    srSim.enemies = [];
    srSim.spawns = [];
    srSim.player.perks.stationary_reloader = 1;
    const srSlot = srSim.getActiveSlot();
    srSlot.reloadDuration = 1.25;
    srSlot.reloadTimer = 1.0;
    srSim.step(FIXED_DT, emptyInput());
    expect(srSlot.reloadTimer).toBeCloseTo(1.0 - FIXED_DT * 3, 2);

    // 3. Angry Reloader bursts plasma ring halfway through reload (>0.5s)
    const arSim = new GameSim({ seed: 1005 });
    arSim.enemies = [];
    arSim.spawns = [];
    arSim.projectiles = [];
    arSim.player.perks.angry_reloader = 1;
    const arSlot = arSim.getActiveSlot();
    arSlot.reloadDuration = 1.25;
    arSlot.reloadTimer = 0.64;
    arSlot.angryReloadTriggered = false;
    arSim.step(FIXED_DT * 2, emptyInput());
    expect(arSim.projectiles.length).toBeGreaterThanOrEqual(7);

    // 4. Regression Bullets fires during reload by spending XP
    const rbSim = new GameSim({ seed: 1006 });
    rbSim.enemies = [];
    rbSim.spawns = [];
    rbSim.projectiles = [];
    rbSim.player.perks.regression_bullets = 1;
    rbSim.player.xp = 200;
    const rbSlot = rbSim.getActiveSlot();
    rbSlot.reloadDuration = 1.25;
    rbSlot.reloadTimer = 1.0;
    rbSlot.fireCooldown = 0;
    rbSim.step(FIXED_DT, { ...emptyInput(), fire: true });
    expect(rbSim.projectiles.length).toBe(1);
    expect(rbSim.player.xp).toBeLessThan(200);

    // 5. Ammunition Within fires during reload by spending HP
    const awSim = new GameSim({ seed: 1007 });
    awSim.enemies = [];
    awSim.spawns = [];
    awSim.projectiles = [];
    awSim.player.perks.ammunition_within = 1;
    awSim.player.hp = 80;
    const awSlot = awSim.getActiveSlot();
    awSlot.reloadDuration = 1.25;
    awSlot.reloadTimer = 1.0;
    awSlot.fireCooldown = 0;
    awSim.step(FIXED_DT, { ...emptyInput(), fire: true });
    expect(awSim.projectiles.length).toBe(1);
    expect(awSim.player.hp).toBeLessThan(80);

    // 6. Uranium + Barrel Greaser + Doctor + Living Fortress boost damage & projectile speed
    const baseSim = new GameSim({ seed: 1008 });
    baseSim.enemies = [];
    baseSim.spawns = [];
    baseSim.projectiles = [];
    baseSim.step(FIXED_DT, { ...emptyInput(), fire: true });
    const baseDmg = baseSim.projectiles[0]!.damage;
    const baseSpd = Math.hypot(baseSim.projectiles[0]!.vx, baseSim.projectiles[0]!.vy);

    const dmgSim = new GameSim({ seed: 1008 });
    dmgSim.enemies = [];
    dmgSim.spawns = [];
    dmgSim.projectiles = [];
    dmgSim.player.perks.uranium_bullets = 1;
    dmgSim.player.perks.barrel_greaser = 1;
    dmgSim.player.perks.doctor = 1;
    dmgSim.player.livingFortressBonus = 0.5;
    dmgSim.step(FIXED_DT, { ...emptyInput(), fire: true });
    expect(dmgSim.projectiles[0]!.damage).toBeGreaterThan(baseDmg * 2.5);
    expect(Math.hypot(dmgSim.projectiles[0]!.vx, dmgSim.projectiles[0]!.vy)).toBeGreaterThan(baseSpd * 1.4);

    // 7. Veins of Poison poisons unshielded melee attackers & Tough Reloader halves reload damage
    const vSim = new GameSim({ seed: 1009 });
    vSim.enemies = [];
    vSim.spawns = [];
    vSim.player.perks.veins_of_poison = 1;
    vSim.player.perks.tough_reloader = 1;
    vSim.player.invulnTimer = 0;
    vSim.player.shield = 0;
    vSim.getActiveSlot().reloadTimer = 1.0;
    const attacker = vSim.spawnEnemy('swarmer', 'any', vSim.player.x + 4, vSim.player.y);
    attacker.hp = 100;
    attacker.damage = 20;
    vSim.step(FIXED_DT, emptyInput());
    expect(attacker.poisonTimer).toBeGreaterThan(0);
    expect(vSim.player.hp).toBe(90); // 20 * 0.5 = 10 dmg taken while reloading

    // 8. My Favourite Weapon boosts clip size
    const mfSim = new GameSim({ seed: 1010 });
    const beforeClip = mfSim.getActiveSlot().maxClip;
    mfSim.player.perkChoices = ['my_favourite_weapon'];
    mfSim.player.pendingPerks = 1;
    mfSim.applyPerkChoice(0);
    expect(mfSim.getActiveSlot().maxClip).toBeGreaterThan(beforeClip);
  });

  it('Crimsonland timer, one-shot & survival perks: lean mean, instant winner, bandage, breathing room, lifeline, death clock, final revenge, hot tempered, fire cough, telekinetic, bonus economist', () => {
    // 1. Lean Mean Exp. Machine grants raw XP over time
    const lmSim = new GameSim({ seed: 1011 });
    lmSim.enemies = [];
    lmSim.spawns = [];
    lmSim.player.perks.lean_mean_exp = 1;
    lmSim.player.leanMeanTimer = 0.01;
    lmSim.step(FIXED_DT, emptyInput());
    expect(lmSim.player.xp).toBeGreaterThanOrEqual(10);

    // 2. Instant Winner grants +2500 XP
    const iwSim = new GameSim({ seed: 1012 });
    iwSim.player.perkChoices = ['instant_winner'];
    iwSim.player.pendingPerks = 1;
    iwSim.applyPerkChoice(0);
    expect(iwSim.player.xpLevel).toBeGreaterThan(1);

    // 3. Bandage heals 15-50 HP
    const bSim = new GameSim({ seed: 1013 });
    bSim.player.hp = 20;
    bSim.player.perkChoices = ['bandage'];
    bSim.player.pendingPerks = 1;
    bSim.applyPerkChoice(0);
    expect(bSim.player.hp).toBeGreaterThanOrEqual(35);
    expect(bSim.player.hp).toBeLessThanOrEqual(70);

    // 4. Breathing Room drops HP to ~1/3, vaporizes non-bosses & frees carried survivors cleanly
    const brSim = new GameSim({ seed: 1014 });
    brSim.enemies = [];
    brSim.spawns = [];
    const carrier = brSim.spawnEnemy('grunt', 'any', brSim.player.x + 120, brSim.player.y);
    const captive = brSim.survivors[0]!;
    if (captive) {
      carrier.carryingSurvivorId = captive.id;
      captive.capturedByEnemyId = carrier.id;
    }
    brSim.spawnEnemy('grunt', 'any', brSim.player.x + 200, brSim.player.y);
    brSim.player.hp = 90;
    brSim.player.perkChoices = ['breathing_room'];
    brSim.player.pendingPerks = 1;
    brSim.applyPerkChoice(0);
    expect(brSim.player.hp).toBe(30);
    expect(brSim.enemies.length).toBe(0);
    if (captive) {
      expect(captive.capturedByEnemyId).toBeNull();
    }

    // 5. Lifeline 50-50 vaporizes roughly half of non-boss enemies <=500 HP
    const llSim = new GameSim({ seed: 1015 });
    llSim.enemies = [];
    llSim.spawns = [];
    for (let i = 0; i < 6; i++) {
      const g = llSim.spawnEnemy('grunt', 'any', 300 + i * 40, 300);
      g.maxHp = 100;
      g.hp = 100;
    }
    llSim.player.perkChoices = ['lifeline_50_50'];
    llSim.player.pendingPerks = 1;
    llSim.applyPerkChoice(0);
    expect(llSim.enemies.length).toBe(3);

    // 6. Death Clock grants hit immunity and kills player when timer hits 0
    const dcSim = new GameSim({ seed: 1016 });
    dcSim.enemies = [];
    dcSim.spawns = [];
    dcSim.player.perks.regeneration = 1;
    dcSim.player.perkChoices = ['death_clock'];
    dcSim.player.pendingPerks = 1;
    dcSim.applyPerkChoice(0);
    expect(dcSim.player.deathClockTimer).toBe(30);
    expect(dcSim.player.perks.regeneration).toBe(0);
    dcSim.player.invulnTimer = 0;
    const hitter = dcSim.spawnEnemy('grunt', 'any', dcSim.player.x + 4, dcSim.player.y);
    hitter.damage = 50;
    dcSim.step(FIXED_DT, emptyInput());
    expect(dcSim.player.hp).toBeGreaterThan(95);
    dcSim.player.deathClockTimer = 0.01;
    dcSim.step(FIXED_DT, emptyInput());
    expect(dcSim.phase).toBe('game_over');

    // 7. Final Revenge detonates 512px blast on melee death
    const frSim = new GameSim({ seed: 1017 });
    frSim.enemies = [];
    frSim.spawns = [];
    frSim.player.perks.final_revenge = 1;
    frSim.player.invulnTimer = 0;
    frSim.player.hp = 5;
    const killer = frSim.spawnEnemy('grunt', 'any', frSim.player.x + 4, frSim.player.y);
    killer.damage = 50;
    const bystander = frSim.spawnEnemy('grunt', 'any', frSim.player.x + 200, frSim.player.y);
    bystander.hp = 100;
    frSim.step(FIXED_DT, emptyInput());
    expect(frSim.phase).toBe('game_over');
    expect(bystander.hp).toBe(0);

    // 8. Hot Tempered & Fire Cough fire periodic projectiles
    const htSim = new GameSim({ seed: 1018 });
    htSim.enemies = [];
    htSim.spawns = [];
    htSim.projectiles = [];
    htSim.player.perks.hot_tempered = 1;
    htSim.player.hotTemperedTimer = 0.01;
    htSim.player.perks.fire_cough = 1;
    htSim.player.fireCoughTimer = 0.01;
    htSim.step(FIXED_DT, emptyInput());
    expect(htSim.projectiles.length).toBeGreaterThanOrEqual(9);

    // 9. Telekinetic snatches XP pickup from afar after 0.55s aim hold
    const tkSim = new GameSim({ seed: 1019 });
    tkSim.enemies = [];
    tkSim.spawns = [];
    tkSim.player.perks.telekinetic = 1;
    tkSim.pickups.push({
      id: 9999,
      kind: 'xp',
      x: tkSim.player.x + 260,
      y: tkSim.player.y,
      vx: 0,
      vy: 0,
      radius: 7,
      life: 16,
      maxLife: 16,
      bobPhase: 0,
      xpValue: 50,
      pickupDelay: 0,
    });
    const xpBefore = tkSim.player.xp;
    for (let i = 0; i < 40; i++) {
      tkSim.step(FIXED_DT, {
        ...emptyInput(),
        aimWorldX: tkSim.player.x + 260,
        aimWorldY: tkSim.player.y,
      });
    }
    expect(tkSim.player.xp).toBeGreaterThanOrEqual(xpBefore + 50);

    // 10. Bonus Economist extends timed powerup durations by +50%
    const beBase = new GameSim({ seed: 1020 });
    beBase.collectPowerup('overdrive', beBase.player.x, beBase.player.y);
    const beSim = new GameSim({ seed: 1020 });
    beSim.player.perks.bonus_economist = 1;
    beSim.collectPowerup('overdrive', beSim.player.x, beSim.player.y);
    expect(beSim.player.overdriveTimer).toBeCloseTo(beBase.player.overdriveTimer * 1.5, 2);
  });

  it('Crimsonland 31-weapon parity: 44 weapons total, unlocks, and new weapon specials', () => {
    expect(ALL_WEAPON_IDS.length).toBe(44);
    expect(STARTER_WEAPONS.length).toBe(4);

    // Every non-starter weapon is unlockable via Quest Mode
    const starterSet = new Set(STARTER_WEAPONS);
    for (const id of ALL_WEAPON_IDS) {
      if (!starterSet.has(id)) {
        expect(getUnlockQuestForWeapon(id), `missing unlock quest for ${id}`).toBeDefined();
      }
    }

    // 1. Multi-Plasma fires a 5-bolt fan
    const mpSim = new GameSim({ seed: 2001 });
    mpSim.enemies = [];
    mpSim.spawns = [];
    mpSim.projectiles = [];
    mpSim.player.slots[0] = mpSim.makeWeaponSlot('multi_plasma');
    mpSim.player.activeSlot = 0;
    mpSim.step(FIXED_DT, { ...emptyInput(), fire: true });
    expect(mpSim.projectiles.length).toBe(5);

    // 2. Plasma Cannon bursts into a 12-bolt radial ring on impact
    const pcSim = new GameSim({ seed: 2002 });
    pcSim.enemies = [];
    pcSim.spawns = [];
    pcSim.projectiles = [];
    pcSim.player.slots[0] = pcSim.makeWeaponSlot('plasma_cannon');
    pcSim.player.activeSlot = 0;
    const pcTarget = pcSim.spawnEnemy('hulk', 'any', pcSim.player.x + 40, pcSim.player.y);
    pcTarget.hp = 500;
    pcSim.step(FIXED_DT, { ...emptyInput(), fire: true, aimWorldX: pcTarget.x, aimWorldY: pcTarget.y });
    for (let i = 0; i < 15 && pcSim.projectiles.length < 10; i++) {
      pcSim.step(FIXED_DT, emptyInput());
    }
    expect(pcSim.projectiles.length).toBeGreaterThanOrEqual(10);

    // 3. Blade Gun pierces and deals a 3.2x finisher on its final hit (pierce === 0)
    const bgSim = new GameSim({ seed: 2003 });
    bgSim.enemies = [];
    bgSim.spawns = [];
    const bgTarget = bgSim.spawnEnemy('grunt', 'any', 640, 420);
    bgTarget.hp = 500;
    bgTarget.maxHp = 500;
    bgSim.projectiles = [
      {
        id: 1,
        owner: 'player',
        weaponId: 'blade_gun',
        damageType: 'bullet',
        x: 640,
        y: 420,
        prevX: 640,
        prevY: 420,
        vx: 200,
        vy: 0,
        radius: 6,
        damage: 40,
        life: 1,
        maxLife: 1,
        pierce: 0,
        bounces: 0,
        knockback: 0,
        hitIds: [],
        color: '#e2e8f0',
        size: 6,
        isBlade: true,
        dead: false,
      },
    ];
    bgSim.step(FIXED_DT, emptyInput());
    expect(bgTarget.hp).toBeLessThanOrEqual(500 - 40 * 3.0);

    // 4. Ion Cannon deals splash damage and erases nearby enemy bullets
    const icSim = new GameSim({ seed: 2004 });
    icSim.enemies = [];
    icSim.spawns = [];
    const icPrimary = icSim.spawnEnemy('hulk', 'any', 640, 420);
    icPrimary.hp = 500;
    const icSplash = icSim.spawnEnemy('grunt', 'any', 700, 420);
    icSplash.hp = 200;
    icSim.projectiles = [
      {
        id: 1,
        owner: 'player',
        weaponId: 'ion_cannon',
        damageType: 'emp',
        x: 640,
        y: 420,
        prevX: 640,
        prevY: 420,
        vx: 200,
        vy: 0,
        radius: 9,
        damage: 100,
        life: 1,
        maxLife: 1,
        pierce: 0,
        bounces: 0,
        knockback: 0,
        hitIds: [],
        color: '#22f3ff',
        size: 9,
        ionBlastRadius: 135,
        dead: false,
      },
      {
        id: 2,
        owner: 'enemy',
        damageType: 'acid',
        x: 690,
        y: 420,
        prevX: 690,
        prevY: 420,
        vx: 0,
        vy: 0,
        radius: 5,
        damage: 10,
        life: 2,
        maxLife: 2,
        pierce: 0,
        bounces: 0,
        knockback: 0,
        hitIds: [],
        color: '#a3e635',
        size: 5,
        dead: false,
      },
    ];
    icSim.step(FIXED_DT, emptyInput());
    expect(icSplash.hp).toBeLessThan(200);
    expect(icSim.projectiles.some((pr) => pr.owner === 'enemy')).toBe(false);

    // 5. Rocket Launcher accelerates in flight
    const rlSim = new GameSim({ seed: 2005 });
    rlSim.enemies = [];
    rlSim.spawns = [];
    rlSim.projectiles = [];
    rlSim.player.slots[0] = rlSim.makeWeaponSlot('rocket_launcher');
    rlSim.player.activeSlot = 0;
    rlSim.step(FIXED_DT, { ...emptyInput(), fire: true });
    const startSpd = Math.hypot(rlSim.projectiles[0]!.vx, rlSim.projectiles[0]!.vy);
    for (let i = 0; i < 15; i++) rlSim.step(FIXED_DT, emptyInput());
    const laterSpd = Math.hypot(rlSim.projectiles[0]!.vx, rlSim.projectiles[0]!.vy);
    expect(laterSpd).toBeGreaterThan(startSpd + 80);

    // 6. Mean Minigun slows player movement speed while held
    const normSim = new GameSim({ seed: 2006 });
    const slowSim = new GameSim({ seed: 2006 });
    normSim.enemies = [];
    slowSim.enemies = [];
    normSim.spawns = [];
    slowSim.spawns = [];
    slowSim.player.slots[0] = slowSim.makeWeaponSlot('mean_minigun');
    slowSim.player.activeSlot = 0;
    const normStartX = normSim.player.x;
    const slowStartX = slowSim.player.x;
    for (let i = 0; i < 20; i++) {
      normSim.step(FIXED_DT, { ...emptyInput(), moveX: 1 });
      slowSim.step(FIXED_DT, { ...emptyInput(), moveX: 1 });
    }
    expect(slowSim.player.x - slowStartX).toBeLessThan((normSim.player.x - normStartX) * 0.7);

    // 7. Pulse Gun reloads in ~0.15s and skips Angry Reloader (<= 0.5s)
    const pgSim = new GameSim({ seed: 2007 });
    pgSim.enemies = [];
    pgSim.spawns = [];
    pgSim.projectiles = [];
    pgSim.player.perks.angry_reloader = 1;
    pgSim.player.slots[0] = pgSim.makeWeaponSlot('pulse_gun');
    pgSim.player.activeSlot = 0;
    const pgSlot = pgSim.getActiveSlot();
    pgSlot.clip = 0;
    pgSlot.reloadDuration = 0.15;
    pgSlot.reloadTimer = 0.15;
    for (let i = 0; i < 12; i++) pgSim.step(FIXED_DT, emptyInput());
    expect(pgSlot.reloadTimer).toBe(0);
    expect(pgSlot.clip).toBe(pgSlot.maxClip);
    expect(pgSim.projectiles.length).toBe(0);
  });

  it('Track G: Spheroid/Quark factories, bouncing Tank/Enforcer shots, Brain Cruise Missiles, Grunt march/trampling, and Robotron rescue ladder', () => {
    // 1. Spheroid spawns up to 3 Enforcers; Quark spawns up to 2 Tanks
    const facSim = new GameSim({ seed: 3001 });
    facSim.enemies = [];
    facSim.spawns = [];
    facSim.survivors = [];
    const sph = facSim.spawnEnemy('spheroid', 'any', 200, 200);
    sph.specialTimer = 0.01;
    const qrk = facSim.spawnEnemy('quark', 'any', 1080, 640);
    qrk.specialTimer = 0.01;
    for (let i = 0; i < 60 * 16; i++) {
      facSim.step(FIXED_DT, emptyInput());
    }
    expect(facSim.enemies.filter((e) => e.type === 'enforcer').length).toBe(3);
    expect(facSim.enemies.filter((e) => e.type === 'tank').length).toBe(2);

    // 2. Tank fires wall-bouncing shells (bounces: 2) & Enforcer fires wall-bouncing sparks (bounces: 1)
    const bounceSim = new GameSim({ seed: 3002 });
    bounceSim.enemies = [];
    bounceSim.spawns = [];
    bounceSim.projectiles = [];
    const tank = bounceSim.spawnEnemy('tank', 'any', 400, 400);
    tank.fireTimer = 0.01;
    const enf = bounceSim.spawnEnemy('enforcer', 'any', 800, 400);
    enf.fireTimer = 0.01;
    bounceSim.step(FIXED_DT, emptyInput());
    const tankShot = bounceSim.projectiles.find((pr) => pr.enemySource === 'tank');
    const enfShot = bounceSim.projectiles.find((pr) => pr.enemySource === 'enforcer');
    expect(tankShot?.bounces).toBe(2);
    expect(enfShot?.bounces).toBe(1);

    // 3. Brain launches zigzagging Cruise Missile that player bullets can shoot down for +50 score
    const cmSim = new GameSim({ seed: 3003 });
    cmSim.enemies = [];
    cmSim.spawns = [];
    cmSim.survivors = [];
    cmSim.projectiles = [];
    const br = cmSim.spawnEnemy('brain', 'any', 640, 200);
    br.fireTimer = 0.01;
    cmSim.step(FIXED_DT, emptyInput());
    const cm = cmSim.projectiles.find((pr) => pr.isCruiseMissile);
    expect(cm).toBeDefined();
    const scoreBefore = cmSim.player.score;
    cmSim.projectiles.push({
      id: 9999,
      owner: 'player',
      weaponId: 'pulse_pistol',
      damageType: 'bullet',
      x: cm!.x,
      y: cm!.y,
      prevX: cm!.x,
      prevY: cm!.y,
      vx: 0,
      vy: 0,
      radius: 8,
      damage: 25,
      life: 1,
      maxLife: 1,
      pierce: 0,
      bounces: 0,
      knockback: 0,
      hitIds: [],
      color: '#ffe875',
      size: 4,
      dead: false,
    });
    cmSim.step(FIXED_DT, emptyInput());
    expect(cmSim.projectiles.some((pr) => pr.isCruiseMissile)).toBe(false);
    expect(cmSim.player.score).toBe(scoreBefore + 50);

    // 4. Accelerating Grunt march & Electrode trampling (neutralizes mine cleanly)
    const earlySim = new GameSim({ seed: 3004 });
    const lateSim = new GameSim({ seed: 3004 });
    earlySim.enemies = [];
    lateSim.enemies = [];
    earlySim.spawns = [];
    lateSim.spawns = [];
    earlySim.survivors = [];
    lateSim.survivors = [];
    earlySim.levelTime = 0;
    lateSim.levelTime = 35;
    const gEarly = earlySim.spawnEnemy('grunt', 'any', 300, 420);
    const gLate = lateSim.spawnEnemy('grunt', 'any', 300, 420);
    for (let i = 0; i < 20; i++) {
      earlySim.step(FIXED_DT, emptyInput());
      lateSim.step(FIXED_DT, emptyInput());
    }
    expect(Math.hypot(gLate.vx, gLate.vy)).toBeGreaterThan(Math.hypot(gEarly.vx, gEarly.vy) * 1.25);

    const trSim = new GameSim({ seed: 3005 });
    trSim.enemies = [];
    trSim.spawns = [];
    trSim.survivors = [];
    trSim.spawnEnemy('grunt', 'any', 300, 420);
    trSim.spawnEnemy('electrode', 'any', 305, 420);
    trSim.step(FIXED_DT, emptyInput());
    expect(trSim.enemies.some((e) => e.type === 'electrode')).toBe(false);
    expect(trSim.player.hp).toBe(trSim.player.maxHp);

    // 5. Classic Robotron rescue ladder: 1000 -> 2000 -> 3000 -> 4000 -> 5000
    const resSim = new GameSim({ seed: 3006 });
    resSim.enemies = [];
    resSim.spawns = [];
    resSim.survivors = [];
    resSim.spawnEnemy('hulk', 'any', 80, 80); // keep wave active while testing rescues
    const expectedPts = [1000, 2000, 3000, 4000, 5000];
    let total = 0;
    for (let i = 0; i < expectedPts.length; i++) {
      resSim.survivors.push({
        id: 5000 + i,
        kind: 'human',
        x: resSim.player.x,
        y: resSim.player.y,
        prevX: resSim.player.x,
        prevY: resSim.player.y,
        vx: 0,
        vy: 0,
        radius: 11,
        animPhase: 0,
        panicTimer: 0,
        capturedByEnemyId: null,
        captureTimer: 0,
        freeGraceTimer: 0,
      });
      resSim.step(FIXED_DT, emptyInput());
      total += expectedPts[i]!;
      expect(resSim.player.score).toBe(total);
    }
  });

  it('Track H: Llamatron Beasties, Love Potion, 3-Way overlay, Buddy Droid, and Floyd Prism', () => {
    // 1. All 4 Beastie kinds rescue cleanly (+250 Beastie bonus on top of ladder)
    const beastSim = new GameSim({ seed: 4001 });
    beastSim.enemies = [];
    beastSim.spawns = [];
    beastSim.survivors = [];
    beastSim.spawnEnemy('hulk', 'any', 80, 80);
    const beasties = ['llama', 'sheep', 'goat', 'camel'] as const;
    for (let i = 0; i < beasties.length; i++) {
      beastSim.survivors.push({
        id: 6000 + i,
        kind: beasties[i]!,
        x: beastSim.player.x,
        y: beastSim.player.y,
        prevX: beastSim.player.x,
        prevY: beastSim.player.y,
        vx: 0,
        vy: 0,
        radius: 13,
        animPhase: 0,
        panicTimer: 0,
        capturedByEnemyId: null,
        captureTimer: 0,
        freeGraceTimer: 0,
      });
      beastSim.step(FIXED_DT, emptyInput());
    }
    expect(beastSim.player.rescueCount).toBe(4);
    expect(beastSim.player.score).toBe((1000 + 2000 + 3000 + 4000) + 4 * 250);

    // 2. Love Potion pulls uncaptured Beastie toward the player
    const lpSim = new GameSim({ seed: 4002 });
    lpSim.enemies = [];
    lpSim.spawns = [];
    lpSim.survivors = [];
    lpSim.spawnEnemy('hulk', 'any', 80, 80);
    lpSim.survivors.push({
      id: 6100,
      kind: 'sheep',
      x: lpSim.player.x + 200,
      y: lpSim.player.y,
      prevX: lpSim.player.x + 200,
      prevY: lpSim.player.y,
      vx: 0,
      vy: 0,
      radius: 13,
      animPhase: 0,
      panicTimer: 0,
      capturedByEnemyId: null,
      captureTimer: 0,
      freeGraceTimer: 0,
    });
    const startX = lpSim.survivors[0]!.x;
    lpSim.collectPowerup('love_potion', lpSim.player.x, lpSim.player.y);
    for (let i = 0; i < 20; i++) lpSim.step(FIXED_DT, emptyInput());
    expect(lpSim.survivors[0]!.x).toBeLessThan(startX - 30);

    // 3. Three-Way overlay fires 3 bolts per Pulse Pistol shot
    const twSim = new GameSim({ seed: 4003 });
    twSim.enemies = [];
    twSim.spawns = [];
    twSim.projectiles = [];
    twSim.collectPowerup('three_way', twSim.player.x, twSim.player.y);
    twSim.step(FIXED_DT, { ...emptyInput(), fire: true });
    expect(twSim.projectiles.length).toBe(3);

    // 4. Buddy Droid shoots nearby enemies & auto-rescues nearby Beasties
    const bdSim = new GameSim({ seed: 4004 });
    bdSim.enemies = [];
    bdSim.spawns = [];
    bdSim.survivors = [];
    bdSim.projectiles = [];
    bdSim.player.perks.buddy_droid = 1;
    bdSim.player.buddyDroidX = bdSim.player.x + 40;
    bdSim.player.buddyDroidY = bdSim.player.y;
    bdSim.player.buddyDroidFireTimer = 0.01;
    const bdTarget = bdSim.spawnEnemy('grunt', 'any', bdSim.player.x + 260, bdSim.player.y);
    bdTarget.hp = 500;
    bdSim.survivors.push({
      id: 6200,
      kind: 'camel',
      x: bdSim.player.x + 48,
      y: bdSim.player.y,
      prevX: bdSim.player.x + 48,
      prevY: bdSim.player.y,
      vx: 0,
      vy: 0,
      radius: 13,
      animPhase: 0,
      panicTimer: 0,
      capturedByEnemyId: null,
      captureTimer: 0,
      freeGraceTimer: 0,
    });
    bdSim.step(FIXED_DT, emptyInput());
    expect(bdSim.player.rescueCount).toBe(1);
    expect(bdSim.projectiles.length).toBeGreaterThanOrEqual(1);

    // 5. Floyd Prism awards +2500 score and XP
    const fpSim = new GameSim({ seed: 4005 });
    const fpScore = fpSim.player.score;
    const fpXpLvl = fpSim.player.xpLevel;
    const fpXp = fpSim.player.xp;
    fpSim.collectPowerup('floyd_prism', fpSim.player.x, fpSim.player.y);
    expect(fpSim.player.score).toBe(fpScore + 2500);
    expect(fpSim.player.xpLevel > fpXpLvl || fpSim.player.xp > fpXp).toBe(true);
  });

  it('defines a 30-sector campaign with continuous Endless Overdrive past Sector 30', () => {
    expect(CAMPAIGN_LEVELS).toBe(30);
    expect(LEVELS.length).toBe(30);

    for (let i = 0; i < LEVELS.length; i++) {
      const def = LEVELS[i]!;
      expect(def.level).toBe(i + 1);
      for (const g of def.groups) {
        expect(ENEMY_DEFS[g.enemy]).toBeDefined();
      }
      if (def.starterWeaponDrop) {
        expect(WEAPON_DEFS[def.starterWeaponDrop]).toBeDefined();
      }
      const expectedBoss = (i + 1) % 5 === 0;
      expect(def.isBoss).toBe(expectedBoss);
    }

    const od31 = getLevelDef(31);
    expect(od31.name).toBe('OVERDRIVE 31');
    expect(od31.hpScale).toBeGreaterThan(5.0);

    // Clearing Sector 10 advances to level_clear (then Sector 11), NOT victory
    const s10 = new GameSim({ seed: 5010, mode: 'campaign', startLevel: 10 });
    s10.spawns = [];
    s10.enemies = [];
    s10.step(FIXED_DT, emptyInput());
    expect(s10.phase).toBe('level_clear');
    for (let i = 0; i < 200 && s10.phase === 'level_clear'; i++) {
      s10.step(FIXED_DT, emptyInput());
    }
    expect(s10.levelNumber).toBe(11);
    expect(s10.phase).toBe('playing');

    // Clearing Sector 30 triggers victory, continueEndless enters Sector 31, and clearing 31 loops to level_clear
    const s30 = new GameSim({ seed: 5030, mode: 'campaign', startLevel: 30 });
    s30.spawns = [];
    s30.enemies = [];
    s30.step(FIXED_DT, emptyInput());
    expect(s30.phase).toBe('victory');

    s30.continueEndless();
    expect(s30.levelNumber).toBe(31);
    expect(s30.phase).toBe('playing');
    s30.spawns = [];
    s30.enemies = [];
    s30.step(FIXED_DT, emptyInput());
    expect(s30.phase).toBe('level_clear');
  });

  it('implements Track I surreal enemies (Spiker, Mandelbrot, 16-Ton Weight, Baiter)', () => {
    // 1. Spike Hedgehog shatters into 8 radial spikes on death, suppressed when EMP-stunned
    const spSim = new GameSim({ seed: 6001 });
    spSim.enemies = [];
    spSim.spawns = [];
    spSim.projectiles = [];
    const sp = spSim.spawnEnemy('spiker', 'any', spSim.player.x + 180, spSim.player.y);
    sp.hp = 10;
    spSim.damageEnemy(sp, 50, 'bullet', 0, 0, false);
    const spikerSpikes = spSim.projectiles.filter((p) => p.owner === 'enemy' && p.enemySource === 'spiker');
    expect(spikerSpikes.length).toBe(8);

    spSim.projectiles = [];
    const spStunned = spSim.spawnEnemy('spiker', 'any', spSim.player.x + 180, spSim.player.y);
    spStunned.hp = 10;
    spStunned.empStunTimer = 1.5;
    spSim.damageEnemy(spStunned, 50, 'bullet', 0, 0, false);
    expect(spSim.projectiles.filter((p) => p.enemySource === 'spiker').length).toBe(0);

    // 2. Mandelbrot counter-fires an aimed bolt + mset_shriek on direct non-lethal hit, obeying cooldown
    const mSim = new GameSim({ seed: 6002 });
    mSim.enemies = [];
    mSim.spawns = [];
    mSim.projectiles = [];
    const m = mSim.spawnEnemy('mandelbrot', 'any', mSim.player.x + 220, mSim.player.y);
    m.hp = 200;
    mSim.damageEnemy(m, 15, 'bullet', 0, 0, false);
    expect(mSim.projectiles.filter((p) => p.owner === 'enemy' && p.enemySource === 'mandelbrot').length).toBe(1);
    // Immediate second hit should be blocked by fireTimer cooldown
    mSim.damageEnemy(m, 15, 'bullet', 0, 0, false);
    expect(mSim.projectiles.filter((p) => p.owner === 'enemy' && p.enemySource === 'mandelbrot').length).toBe(1);
    // Confirm mset_shriek event emits when struck after cooldown expires
    m.fireTimer = 0;
    m.x = mSim.player.x + 80;
    m.y = mSim.player.y;
    let sawShriek = false;
    for (let i = 0; i < 20; i++) {
      const evs = mSim.step(FIXED_DT, { ...emptyInput(), aimX: 1, aimY: 0, fire: true });
      if (evs.some((ev) => ev.type === 'mset_shriek')) {
        sawShriek = true;
        break;
      }
    }
    expect(sawShriek).toBe(true);
    expect(mSim.projectiles.filter((p) => p.owner === 'enemy' && p.enemySource === 'mandelbrot').length).toBeGreaterThanOrEqual(2);

    // 3. 16-Ton Weight slams after 1.45s, crushes enemy underneath, and hurts stationary player
    const wSim = new GameSim({ seed: 6003, startLevel: 1 });
    wSim.enemies = [];
    wSim.spawns = [];
    wSim.player.invulnTimer = 0;
    const victim = wSim.spawnEnemy('grunt', 'any', wSim.player.x + 34, wSim.player.y);
    victim.hp = 120;
    victim.speed = 0;
    wSim.spawnFallingWeight(wSim.player.x, wSim.player.y);
    let sawWeightSlam = false;
    let sawWeightHurt = false;
    for (let i = 0; i < 100; i++) {
      const evs = wSim.step(FIXED_DT, emptyInput());
      for (const ev of evs) {
        if (ev.type === 'weight_slam') sawWeightSlam = true;
        if (ev.type === 'player_hurt' && ev.source === 'weight16') sawWeightHurt = true;
      }
      if (sawWeightSlam) break;
    }
    expect(sawWeightSlam).toBe(true);
    expect(sawWeightHurt).toBe(true);
    expect(wSim.enemies.some((e) => e.id === victim.id)).toBe(false);

    // 4. Baiter warps in if a non-boss Campaign wave drags past 50s
    const bSim = new GameSim({ seed: 6004, mode: 'campaign', startLevel: 1 });
    bSim.enemies = [];
    bSim.spawns = [];
    const anchor = bSim.spawnEnemy('hulk', 'any', bSim.player.x + 500, bSim.player.y);
    anchor.hp = 9999;
    anchor.speed = 0;
    let sawBaiterWarp = false;
    for (let i = 0; i < Math.ceil(52 / FIXED_DT); i++) {
      const evs = bSim.step(FIXED_DT, emptyInput());
      if (evs.some((ev) => ev.type === 'baiter_warp')) {
        sawBaiterWarp = true;
        break;
      }
    }
    expect(sawBaiterWarp).toBe(true);
    expect(bSim.enemies.some((e) => e.type === 'baiter')).toBe(true);
  });

  it('defers Quest Baiter warp-in until all scripted spawns finish', () => {
    const qSim = new GameSim({ seed: 6005, mode: 'quest', questId: '1.1' });
    qSim.enemies = [];
    qSim.spawns = [
      { enemy: 'grunt', count: 1, delay: 999, interval: 1, spawned: 0, timer: 999, edge: 'sides' },
    ];
    const anchor = qSim.spawnEnemy('hulk', 'any', qSim.player.x + 500, qSim.player.y);
    anchor.hp = 99999;
    anchor.speed = 0;

    // While scripted spawns are pending, 52s elapses with no Baiter warp-in
    let sawEarlyWarp = false;
    for (let i = 0; i < Math.ceil(52 / FIXED_DT); i++) {
      const evs = qSim.step(FIXED_DT, emptyInput());
      if (evs.some((ev) => ev.type === 'baiter_warp')) {
        sawEarlyWarp = true;
        break;
      }
    }
    expect(sawEarlyWarp).toBe(false);
    expect(qSim.enemies.some((e) => e.type === 'baiter')).toBe(false);

    // Once all spawns finish, stalling past 45s triggers a Baiter warp-in
    qSim.spawns[0]!.spawned = qSim.spawns[0]!.count;
    let sawLateWarp = false;
    for (let i = 0; i < Math.ceil(46 / FIXED_DT); i++) {
      const evs = qSim.step(FIXED_DT, emptyInput());
      if (evs.some((ev) => ev.type === 'baiter_warp')) {
        sawLateWarp = true;
        break;
      }
    }
    expect(sawLateWarp).toBe(true);
    expect(qSim.enemies.some((e) => e.type === 'baiter')).toBe(true);
  });

  it('emits themeIndex and isHerdWave metadata on wave_start for Track J chroma strobes', () => {
    // Sector 1 has only 1 Beastie -> not a herd wave
    const s1 = new GameSim({ seed: 7001, mode: 'campaign', startLevel: 1 });
    s1.spawns = [];
    s1.enemies = [];
    let ev1: { themeIndex?: number; isHerdWave?: boolean } | null = null;
    s1.step(FIXED_DT, emptyInput()); // level_clear
    for (let i = 0; i < 200 && !ev1; i++) {
      const evs = s1.step(FIXED_DT, emptyInput());
      const ws = evs.find((e) => e.type === 'wave_start');
      if (ws && ws.type === 'wave_start') ev1 = ws;
    }
    expect(ev1).not.toBeNull();
    // Advancing past Sector 1 starts Sector 2 (themeIndex 1, llamas: 1 -> false)
    expect(ev1!.themeIndex).toBe(1);
    expect(ev1!.isHerdWave).toBe(false);

    // Clearing Sector 10 starts Sector 11 (LLAMA STAMPEDE: themeIndex 5, llamas: 7 -> true)
    const s10 = new GameSim({ seed: 7010, mode: 'campaign', startLevel: 10 });
    s10.spawns = [];
    s10.enemies = [];
    let ev11: { themeIndex?: number; isHerdWave?: boolean } | null = null;
    s10.step(FIXED_DT, emptyInput());
    for (let i = 0; i < 200 && !ev11; i++) {
      const evs = s10.step(FIXED_DT, emptyInput());
      const ws = evs.find((e) => e.type === 'wave_start');
      if (ws && ws.type === 'wave_start') ev11 = ws;
    }
    expect(ev11).not.toBeNull();
    expect(ev11!.themeIndex).toBe(5);
    expect(ev11!.isHerdWave).toBe(true);
  });

  it('supports explosion damage type weapons: Frag Grenade, Siege Mortar, Cluster Mortar & Concussion Cannon', () => {
    // 1. Frag Grenade decelerates with drag and detonates in splash damage
    const gSim = new GameSim({ seed: 8001 });
    gSim.enemies = [];
    gSim.spawns = [];
    gSim.projectiles = [];
    gSim.player.slots[0] = gSim.makeWeaponSlot('frag_grenade');
    gSim.player.activeSlot = 0;
    gSim.step(FIXED_DT, { ...emptyInput(), aimX: 1, aimY: 0, fire: true });
    expect(gSim.projectiles.length).toBe(1);
    const gren = gSim.projectiles[0]!;
    expect(gren.damageType).toBe('explosion');
    expect(gren.drag).toBeGreaterThan(0);
    const initialSpd = Math.hypot(gren.vx, gren.vy);
    for (let i = 0; i < 15; i++) gSim.step(FIXED_DT, emptyInput());
    expect(Math.hypot(gren.vx, gren.vy)).toBeLessThan(initialSpd * 0.8);

    // 2. Siege Mortar is lobbed, flies OVER an intervening grunt, and detonates at aim distance
    const mSim = new GameSim({ seed: 8002 });
    mSim.enemies = [];
    mSim.spawns = [];
    mSim.projectiles = [];
    mSim.player.slots[0] = mSim.makeWeaponSlot('siege_mortar');
    mSim.player.activeSlot = 0;
    const passerby = mSim.spawnEnemy('grunt', 'any', mSim.player.x + 110, mSim.player.y);
    passerby.speed = 0;
    passerby.hp = 200;
    const target = mSim.spawnEnemy('hulk', 'any', mSim.player.x + 260, mSim.player.y);
    target.speed = 0;
    target.hp = 500;
    mSim.step(FIXED_DT, {
      ...emptyInput(),
      aimX: 1,
      aimY: 0,
      aimWorldX: target.x,
      aimWorldY: target.y,
      fire: true,
    });
    expect(mSim.projectiles[0]!.isLobbed).toBe(true);
    // Advance halfway: shell should fly right over passerby without hurting it
    for (let i = 0; i < 18; i++) mSim.step(FIXED_DT, emptyInput());
    expect(passerby.hp).toBe(200);
    // Advance to impact: target takes heavy explosion splash damage
    for (let i = 0; i < 45; i++) mSim.step(FIXED_DT, emptyInput());
    expect(target.hp).toBeLessThan(500);
    expect(mSim.telemetry.damageByType.explosion).toBeGreaterThan(0);

    // 3. Cluster Mortar scatters 5 secondary lobbed bomblets on detonation
    const cSim = new GameSim({ seed: 8003 });
    cSim.enemies = [];
    cSim.spawns = [];
    cSim.projectiles = [];
    cSim.player.slots[0] = cSim.makeWeaponSlot('cluster_mortar');
    cSim.player.activeSlot = 0;
    cSim.step(FIXED_DT, {
      ...emptyInput(),
      aimX: 1,
      aimY: 0,
      aimWorldX: cSim.player.x + 180,
      aimWorldY: cSim.player.y,
      fire: true,
    });
    expect(cSim.projectiles[0]!.clusterCount).toBe(5);
    let maxBomblets = 0;
    for (let i = 0; i < 65; i++) {
      cSim.step(FIXED_DT, emptyInput());
      const bomblets = cSim.projectiles.filter((p) => p.isLobbed && !p.clusterCount).length;
      if (bomblets > maxBomblets) maxBomblets = bomblets;
    }
    expect(maxBomblets).toBe(5);

    // 4. Concussion Cannon applies strong knockback and brief stagger slow
    const ccSim = new GameSim({ seed: 8004 });
    ccSim.enemies = [];
    ccSim.spawns = [];
    ccSim.projectiles = [];
    ccSim.player.slots[0] = ccSim.makeWeaponSlot('concussion_cannon');
    ccSim.player.activeSlot = 0;
    const hulk = ccSim.spawnEnemy('hulk', 'any', ccSim.player.x + 120, ccSim.player.y);
    hulk.speed = 1;
    hulk.hp = 600;
    const startX = hulk.x;
    ccSim.step(FIXED_DT, { ...emptyInput(), aimX: 1, aimY: 0, fire: true });
    for (let i = 0; i < 30; i++) ccSim.step(FIXED_DT, emptyInput());
    expect(hulk.slowTimer).toBeGreaterThan(0);
    expect(hulk.x).toBeGreaterThan(startX + 10);

    // 5. Elemental grenades: Incendiary (fire hazard), Acid (acid hazard), EMP (bullet-clearing on fuse)
    const incSim = new GameSim({ seed: 8005 });
    incSim.enemies = [];
    incSim.spawns = [];
    incSim.projectiles = [];
    incSim.hazards = [];
    incSim.player.slots[0] = incSim.makeWeaponSlot('incendiary_grenade');
    incSim.player.activeSlot = 0;
    incSim.step(FIXED_DT, { ...emptyInput(), aimX: 1, aimY: 0, fire: true });
    for (let i = 0; i < 65; i++) incSim.step(FIXED_DT, emptyInput());
    expect(incSim.hazards.some((h) => h.kind === 'fire')).toBe(true);

    const acSim = new GameSim({ seed: 8006 });
    acSim.enemies = [];
    acSim.spawns = [];
    acSim.projectiles = [];
    acSim.hazards = [];
    acSim.player.slots[0] = acSim.makeWeaponSlot('acid_grenade');
    acSim.player.activeSlot = 0;
    acSim.step(FIXED_DT, { ...emptyInput(), aimX: 1, aimY: 0, fire: true });
    for (let i = 0; i < 65; i++) acSim.step(FIXED_DT, emptyInput());
    expect(acSim.hazards.some((h) => h.kind === 'acid')).toBe(true);

    const empSim = new GameSim({ seed: 8007 });
    empSim.enemies = [];
    empSim.spawns = [];
    empSim.projectiles = [];
    empSim.player.slots[0] = empSim.makeWeaponSlot('emp_grenade');
    empSim.player.activeSlot = 0;
    empSim.step(FIXED_DT, { ...emptyInput(), aimX: 1, aimY: 0, fire: true });
    const empG = empSim.projectiles[0]!;
    expect(empG.empPulse).toBe(true);
    // Place an enemy bullet right next to the grenade just before fuse pops
    empG.life = FIXED_DT * 0.5;
    empSim.projectiles.push({
      id: 9999,
      owner: 'enemy',
      damageType: 'laser',
      x: empG.x + 25,
      y: empG.y,
      prevX: empG.x + 25,
      prevY: empG.y,
      vx: 0,
      vy: 0,
      radius: 5,
      damage: 10,
      life: 3,
      maxLife: 3,
      pierce: 0,
      bounces: 0,
      knockback: 0,
      hitIds: [],
      color: '#38bdf8',
      size: 5,
      dead: false,
    });
    empSim.step(FIXED_DT, emptyInput());
    expect(empSim.projectiles.some((p) => p.owner === 'enemy' && !p.dead)).toBe(false);
  });

  it('enforces biological vs mechanical elemental immunities (no poison on robots, no EMP stun on pure bios)', () => {
    // 1. Robots take 0.2x poison dmg, gain 0 poison stacks, and ignore poison_bullets / veins_of_poison
    const rSim = new GameSim({ seed: 9001 });
    rSim.enemies = [];
    rSim.spawns = [];
    const bot = rSim.spawnEnemy('hulk', 'any', 640, 420);
    bot.hp = 500;
    bot.maxHp = 500;
    rSim.damageEnemy(bot, 100, 'poison', 0, 0);
    expect(bot.hp).toBeCloseTo(480, 1); // 100 * 0.2 = 20 dmg
    expect(bot.poisonStacks).toBe(0);
    expect(bot.poisonTimer).toBe(0);

    // Veins of Poison melee contact does not poison a robot
    rSim.player.perks.veins_of_poison = 1;
    rSim.player.shield = 0;
    rSim.player.invulnTimer = 0;
    bot.x = rSim.player.x;
    bot.y = rSim.player.y;
    rSim.step(FIXED_DT, emptyInput());
    expect(bot.poisonStacks).toBe(0);

    // 2. Pure bio enemies take 0.2x EMP dmg & 0 EMP stun (direct + EMP grenade explosion), while bullets still clear
    const bSim = new GameSim({ seed: 9002 });
    bSim.enemies = [];
    bSim.spawns = [];
    bSim.projectiles = [];
    const bio = bSim.spawnEnemy('spitter', 'any', bSim.player.x + 80, bSim.player.y);
    bio.hp = 500;
    bio.maxHp = 500;
    bSim.damageEnemy(bio, 100, 'emp', 0, 0);
    expect(bio.hp).toBeCloseTo(480, 1); // 100 * 0.2 = 20 dmg
    expect(bio.empStunTimer).toBe(0);

    // Confirm resisted: true emits on hit event for both poison->robot and emp->bio
    const robotHulk = bSim.spawnEnemy('hulk', 'any', bSim.player.x + 220, bSim.player.y);
    robotHulk.hp = 500;
    robotHulk.maxHp = 500;
    bSim.player.slots[0] = bSim.makeWeaponSlot('emp_grenade');
    bSim.player.activeSlot = 0;
    bSim.step(FIXED_DT, { ...emptyInput(), aimX: 1, aimY: 0, fire: true });
    const empG = bSim.projectiles[0]!;
    empG.x = bio.x;
    empG.y = bio.y;
    empG.life = FIXED_DT * 0.5;
    bSim.projectiles.push({
      id: 9500,
      owner: 'enemy',
      damageType: 'laser',
      x: bio.x + 15,
      y: bio.y,
      prevX: bio.x + 15,
      prevY: bio.y,
      vx: 0,
      vy: 0,
      radius: 5,
      damage: 10,
      life: 3,
      maxLife: 3,
      pierce: 0,
      bounces: 0,
      knockback: 0,
      hitIds: [],
      color: '#38bdf8',
      size: 5,
      dead: false,
    });
    const evs = bSim.step(FIXED_DT, emptyInput());
    expect(bio.empStunTimer).toBe(0);
    expect(bSim.projectiles.some((p) => p.owner === 'enemy' && !p.dead)).toBe(false);
    expect(evs.some((ev) => ev.type === 'hit' && ev.targetType === 'spitter' && ev.resisted === true)).toBe(true);

    // Contrast: EMP DOES stun robots
    bSim.damageEnemy(robotHulk, 50, 'emp', 0, 0);
    expect(robotHulk.empStunTimer).toBeGreaterThan(0);
  });

  it('drains UI perk events and attributes Grim Deal / Death Clock deaths to self (#16, #17, #20, #21)', () => {
    // 1. Grim Deal applied through UI path (applyPerkChoice + takeEvents)
    const gSim = new GameSim({ seed: 9101 });
    gSim.clearEvents();
    gSim.player.pendingPerks = 1;
    gSim.player.perkChoices = ['grim_deal'];
    gSim.phase = 'awaiting_perk';
    expect(gSim.applyPerkChoice(0)).toBe(true);
    expect(gSim.phase).toBe('game_over');
    const gEvs = gSim.takeEvents();
    expect(gEvs.some((ev) => ev.type === 'perk_pick' && ev.perkId === 'grim_deal')).toBe(true);
    expect(gEvs.some((ev) => ev.type === 'game_over')).toBe(true);
    expect(gSim.takeEvents()).toHaveLength(0);
    expect(gSim.telemetry.levels[0]?.killedBy).toBe('self');

    // 2. Breathing Room applied through UI path emits kill & pickup events
    const bSim = new GameSim({ seed: 9102 });
    bSim.clearEvents();
    bSim.enemies = [];
    bSim.spawnEnemy('grunt', 'any', bSim.player.x + 120, bSim.player.y);
    bSim.spawnEnemy('swarmer', 'any', bSim.player.x - 120, bSim.player.y);
    bSim.player.pendingPerks = 1;
    bSim.player.perkChoices = ['breathing_room'];
    bSim.phase = 'awaiting_perk';
    expect(bSim.applyPerkChoice(0)).toBe(true);
    const bEvs = bSim.takeEvents();
    expect(bEvs.filter((ev) => ev.type === 'kill').length).toBe(2);
    expect(bEvs.some((ev) => ev.type === 'pickup' && ev.label === 'BREATHING ROOM!')).toBe(true);

    // 3. Death Clock zeroes regen perks instead of deleting them, and attributes expiry to self
    const dSim = new GameSim({ seed: 9103 });
    dSim.clearEvents();
    dSim.player.perks.regeneration = 2;
    dSim.player.perks.greater_regeneration = 1;
    dSim.player.pendingPerks = 1;
    dSim.player.perkChoices = ['death_clock'];
    dSim.phase = 'awaiting_perk';
    expect(dSim.applyPerkChoice(0)).toBe(true);
    expect(dSim.player.perks.regeneration).toBe(0);
    expect(dSim.player.perks.greater_regeneration).toBe(0);
    expect('regeneration' in dSim.player.perks).toBe(true);
    dSim.player.deathClockTimer = FIXED_DT * 0.5;
    dSim.enemies = [];
    dSim.spawns = [];
    dSim.step(FIXED_DT, emptyInput());
    expect(dSim.phase).toBe('game_over');
    expect(dSim.telemetry.levels[0]?.killedBy).toBe('self');
  });

  it('shoots down enemy cruise missiles using the pre-collected scratch list (#18)', () => {
    const sim = new GameSim({ seed: 9104 });
    sim.enemies = [];
    sim.spawns = [];
    // Keep a distant stationary enemy so the sector doesn't clear on the same step
    const anchor = sim.spawnEnemy('hulk', 'any', sim.player.x + 500, sim.player.y);
    anchor.hp = 99999;
    anchor.speed = 0;
    sim.projectiles = [];
    const startScore = sim.player.score;
    const x = sim.player.x + 120;
    const y = sim.player.y;
    sim.projectiles.push(
      {
        id: 1,
        owner: 'enemy',
        enemySource: 'brain',
        damageType: 'bullet',
        isCruiseMissile: true,
        x,
        y,
        prevX: x,
        prevY: y,
        vx: 0,
        vy: 0,
        radius: 6,
        damage: 14,
        life: 3,
        maxLife: 3,
        pierce: 0,
        bounces: 0,
        knockback: 0,
        hitIds: [],
        color: '#ff2a6d',
        size: 6,
        dead: false,
      },
      {
        id: 2,
        owner: 'player',
        damageType: 'bullet',
        x: x - 4,
        y,
        prevX: x - 4,
        prevY: y,
        vx: 200,
        vy: 0,
        radius: 5,
        damage: 20,
        life: 2,
        maxLife: 2,
        pierce: 0,
        bounces: 0,
        knockback: 0,
        hitIds: [],
        color: '#ffe875',
        size: 5,
        dead: false,
      }
    );
    sim.step(FIXED_DT, emptyInput());
    expect(sim.player.score).toBe(startScore + 50);
    expect(sim.projectiles.some((p) => p.isCruiseMissile && !p.dead)).toBe(false);
  });
});
