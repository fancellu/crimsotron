import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameSession } from '../src/game/GameSession';
import { GameSim } from '../src/sim/GameSim';
import { isKeepablePerk } from '../src/sim/data/keptPerks';
import { PERK_DEFS } from '../src/sim/data/perks';
import { QUESTS } from '../src/sim/data/quests';
import { FIXED_DT, emptyInput, type PerkId } from '../src/sim/types';
import { ProgressionStore } from '../src/ui/ProgressionStore';

afterEach(() => vi.unstubAllGlobals());

function clearAndKeep(store: ProgressionStore, questId: string): PerkId {
  store.recordQuestClear(questId, 60);
  const perk = store.getKeepChoice(questId)!.options[0]!;
  expect(store.keepPerk(questId, perk)).toBe(true);
  return perk;
}

function storeWith(saved: object): ProgressionStore {
  vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(saved), setItem: () => {} });
  return new ProgressionStore(true);
}

function setup(progression = new ProgressionStore(false)) {
  const session = new GameSession({
    sampleInput: () => emptyInput(),
    dispatchEvents: () => {},
    setMusicPlaying: () => {},
    resetVisuals: () => {},
    showRunResult: () => {},
    highScores: { record: () => false },
    progression,
  });
  return { session, progression };
}

function winQuest(session: GameSession, picked: PerkId[] = []): void {
  for (const id of picked) session.sim.telemetry.perksPicked[id] = 1;
  session.sim.spawns = [];
  session.sim.enemies = [];
  session.advance(FIXED_DT * 1.01);
}

describe('Kept perks', () => {
  it('gives one perk per quest however often it is replayed', () => {
    const store = new ProgressionStore(false);
    clearAndKeep(store, '1.1');
    for (let i = 0; i < 50; i++) {
      store.recordQuestClear('1.1', 60 - i);
      expect(store.getKeepChoice('1.1', ['dodger', 'vampiric'])).toBeNull();
      expect(store.keepPerk('1.1', 'dodger')).toBe(false);
    }
    expect(store.getStartPerks('1.2')).toHaveLength(1);
  });

  it('cannot keep a perk from a quest that was never cleared', () => {
    const store = new ProgressionStore(false);
    expect(store.keepPerk('1.1', 'dodger')).toBe(false);
  });

  it('starts each quest with exactly the perks kept before it, all the way to 3.10', () => {
    const store = new ProgressionStore(false);
    for (const q of QUESTS) {
      expect(store.getStartPerks(q.id)).toHaveLength(q.index);
      clearAndKeep(store, q.id);
    }
    expect(store.getStartPerks('1.1')).toEqual([]);
    expect(store.getStartPerks('1.2')).toHaveLength(1);
    const build = store.getStartPerks('3.10');
    for (const id of build) {
      expect(isKeepablePerk(id)).toBe(true);
      expect(build.filter((p) => p === id).length).toBeLessThanOrEqual(PERK_DEFS[id].maxStacks);
    }
  });

  it('offers the perks picked in the quest, without one-shot perks or missing prerequisites', () => {
    const store = new ProgressionStore(false);
    store.recordQuestClear('1.1', 60);
    const picked: PerkId[] = ['bandage', 'dodger', 'ninja', 'my_favourite_weapon', 'vampiric'];
    expect(store.getKeepChoice('1.1', picked)!.options).toEqual(['dodger', 'vampiric']);
    // Nothing keepable was picked: a fixed random handful that reopening doesn't reroll
    const fallback = store.getKeepChoice('1.1', ['bandage'])!.options;
    expect(fallback).toHaveLength(4);
    expect(store.getKeepChoice('1.1')!.options).toEqual(fallback);
  });

  it('keeps quests cleared before this update, clears their times, and owes their perks', () => {
    const store = storeWith({ completedQuests: { '1.1': 40, '1.2': 41 }, unlockedWeapons: [], unlockedPerks: [] });
    expect(store.isQuestCleared('1.2')).toBe(true);
    expect(store.isQuestUnlocked('1.3')).toBe(true);
    expect(store.getBestTime('1.1')).toBeNull();
    expect(store.getOwedKeepChoice('1.3')!.questId).toBe('1.1');
    expect(store.getOwedKeepChoice('1.1')).toBeNull();
    expect(store.recordQuestClear('1.1', 99).isNewBest).toBe(true);
    expect(store.getBestTime('1.1')).toBe(99);
  });

  it('drops kept perks that break the rules in an edited save', () => {
    const store = storeWith({
      questVersion: 2,
      completedQuests: { '1.1': 40, '1.2': 41, '1.3': 42 },
      keptPerks: { '1.1': 'vampiric', '1.2': 'vampiric', '1.3': 'nonsense', '2.1': 'dodger' },
    });
    expect(store.getStartPerks('3.10')).toEqual(['vampiric']);
    expect(store.getBestTime('1.1')).toBe(40);
  });

  it('reset wipes everything', () => {
    const store = new ProgressionStore(false);
    clearAndKeep(store, '1.1');
    store.setSandboxUnlockAll(true);
    store.reset();
    const fresh = new ProgressionStore(false);
    expect(store.getStats()).toEqual(fresh.getStats());
    expect(store.isQuestCleared('1.1')).toBe(false);
    expect(store.getStartPerks('3.10')).toEqual([]);
    expect(store.isSandboxUnlockAll()).toBe(false);
  });
});

describe('Quest runs', () => {
  it('asks which perk to keep after a win, then uses it in the next quest', () => {
    const { session } = setup();
    session.startRun({ mode: 'quest', withBot: false, questId: '1.1' });
    winQuest(session, ['thick_skinned', 'dodger']);
    expect(session.screen).toBe('keep');
    expect(session.keepChoice!.options).toEqual(['thick_skinned', 'dodger']);
    expect(session.chooseKeptPerk('uranium_bullets')).toBeNull(); // not on offer
    session.chooseKeptPerk('thick_skinned');
    expect(session.screen).toBe('victory');

    session.startRun({ mode: 'quest', withBot: false, questId: '1.2' });
    expect(session.sim.player.perks).toEqual({ thick_skinned: 1 });
    expect(session.sim.player.maxHp).toBe(120);
    expect(session.sim.player.hp).toBe(120);

    // Replaying 1.1 starts from nothing and offers nothing more
    session.startRun({ mode: 'quest', withBot: false, questId: '1.1' });
    expect(session.sim.player.perks).toEqual({});
    winQuest(session, ['dodger']);
    expect(session.screen).toBe('victory');
  });

  it('asks for every owed perk before starting, and lets you back out', () => {
    const progression = new ProgressionStore(false);
    progression.recordQuestClear('1.1', 40);
    progression.recordQuestClear('1.2', 40);
    const { session } = setup(progression);
    session.screen = 'quests';
    const run = { mode: 'quest', withBot: false, questId: '1.3' } as const;

    expect(session.startRun(run)).toBe(false);
    session.closeKeepScreen();
    expect(session.screen).toBe('quests');

    expect(session.startRun(run)).toBe(false);
    for (const questId of ['1.1', '1.2']) {
      expect(session.keepChoice!.questId).toBe(questId);
      const next = session.chooseKeptPerk(session.keepChoice!.options[0]!)!;
      session.startRun(next);
    }
    expect(session.screen).toBe('playing');
    expect(session.sim.questDef!.id).toBe('1.3');
  });

  it('does not apply builds to Survival or give perks for bot-assisted wins', () => {
    const { session, progression } = setup();
    clearAndKeep(progression, '1.1');
    session.startRun({ mode: 'survival', withBot: false });
    expect(session.sim.player.perks).toEqual({});

    session.startRun({ mode: 'quest', withBot: false, questId: '1.2' });
    session.toggleBot();
    session.toggleBot();
    winQuest(session);
    expect(session.screen).toBe('victory');
    expect(progression.isQuestCleared('1.2')).toBe(false);
  });

  it('banks a pick for each quest skipped with Sandbox Unlock, without a free time bonus', () => {
    const { session, progression } = setup();
    progression.setSandboxUnlockAll(true);
    session.startRun({ mode: 'quest', withBot: false, questId: '2.1' });
    expect(session.sim.player.pendingPerks).toBe(10);
    session.sim.player.pendingPerks += 2; // earned during the quest
    winQuest(session);
    expect(session.sim.telemetry.questTimeBonus).toBe(2);
  });
});

describe('Quest difficulty ramp', () => {
  it('sends more, tougher enemies as quests go on', () => {
    const pressure = QUESTS.map((q) => {
      const count = q.groups.reduce((n, g) => n + g.count, 0);
      const span = Math.max(...q.groups.map((g) => g.delay + g.count * g.interval));
      return (count / span) * q.hpScale;
    });
    const tier = (t: number) => pressure.slice(t * 10, t * 10 + 10).reduce((a, b) => a + b, 0) / 10;
    expect(tier(1)).toBeGreaterThan(tier(0) * 2);
    expect(tier(2)).toBeGreaterThan(tier(1) * 2);
  });

  it('leaves bosses single', () => {
    for (const q of QUESTS) {
      for (const g of q.groups) if (g.enemy.startsWith('boss')) expect(g.count).toBe(1);
    }
    expect(new GameSim({ seed: 1, mode: 'quest', questId: '3.10' }).levelDef.isBoss).toBe(true);
  });
});
