import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameSession, type GameSessionDeps, type RunResult } from '../src/game/GameSession';
import { FIXED_DT, emptyInput } from '../src/sim/types';
import { HighScoreStore } from '../src/ui/HighScores';
import { ProgressionStore } from '../src/ui/ProgressionStore';

function setup(overrides: Partial<GameSessionDeps> = {}) {
  const highScores = new HighScoreStore(false);
  const progression = new ProgressionStore(false);
  const results: RunResult[] = [];
  const session = new GameSession({
    sampleInput: () => emptyInput(),
    dispatchEvents: () => {},
    setMusicPlaying: () => {},
    resetVisuals: () => {},
    showRunResult: (r) => results.push(r),
    highScores,
    progression,
    ...overrides,
  });
  return { session, highScores, progression, results };
}

/** Leaves the player one hit from death with an enemy on top of them. */
function doomPlayer(session: GameSession): void {
  const { sim } = session;
  sim.player.hp = 1;
  sim.player.invulnTimer = 0;
  sim.spawnEnemy('grunt', 'any', sim.player.x, sim.player.y);
}

// 1, 2 and 3 simulation steps per rendered frame (60, 30 and 20 fps)
const STEPS_PER_FRAME = [1, 2, 3];

describe('GameSession', () => {
  it.each(STEPS_PER_FRAME)('records a death once with %i steps per frame (#22)', (steps) => {
    const { session, highScores, results } = setup();
    session.startRun({ mode: 'survival', withBot: false });
    session.sim.player.score = 5000;
    doomPlayer(session);
    results.length = 0;

    for (let i = 0; i < 5; i++) session.advance(FIXED_DT * steps + 1e-6);

    expect(session.screen).toBe('game_over');
    expect(highScores.getModeScores('survival')).toHaveLength(1);
    expect(results).toEqual([{ botAssisted: false, isNewBest: true, questResult: null }]);
  });

  it.each(STEPS_PER_FRAME)('reports quest unlocks and the new best time with %i steps per frame (#22)', (steps) => {
    const { session, results } = setup();
    session.startRun({ mode: 'quest', withBot: false, questId: '1.1' });
    session.sim.spawns = [];
    results.length = 0;

    for (let i = 0; i < 5; i++) session.advance(FIXED_DT * steps + 1e-6);

    expect(session.screen).toBe('keep');
    session.closeKeepScreen();
    expect(session.screen).toBe('victory');
    expect(results).toHaveLength(1);
    expect(results[0]!.isNewBest).toBe(true);
    expect(results[0]!.questResult?.newlyUnlockedWeapon).toBe('prism_laser');
  });

  it('stops the frame when reading input pauses the game, and does not hand control to the bot (#22)', () => {
    const { session } = setup({
      sampleInput: () => {
        session.pause(); // Gamepad Start does this from inside InputManager.sample()
        return { ...emptyInput(), fire: true, dash: true };
      },
    });
    session.startRun({ mode: 'survival', withBot: false });
    const step = vi.spyOn(session.sim, 'step');

    session.advance(0.05);

    expect(session.screen).toBe('paused');
    expect(step).not.toHaveBeenCalled();
  });

  it('does not replay unspent steps after a pause', () => {
    const { session } = setup();
    session.startRun({ mode: 'survival', withBot: false });
    session.pause();
    session.advance(0.05);
    session.resume();
    const step = vi.spyOn(session.sim, 'step');
    session.advance(0);
    expect(step.mock.calls.length).toBeLessThanOrEqual(1);
  });

  it('never records a run the bot has played part of, even after a takeover (#31)', () => {
    const { session, highScores, results } = setup();
    session.startRun({ mode: 'survival', withBot: false });
    session.toggleBot();
    session.toggleBot();
    expect(session.botDemoActive).toBe(false);

    doomPlayer(session);
    session.advance(0.05);

    expect(session.screen).toBe('game_over');
    expect(highScores.getModeScores('survival')).toHaveLength(0);
    expect(results.at(-1)).toEqual({ botAssisted: true, isNewBest: false, questResult: null });

    // The next run starts clean
    session.startRun({ mode: 'survival', withBot: false });
    expect(session.botAssisted).toBe(false);
  });

  it('does not unlock quest rewards on a bot-assisted clear (#31)', () => {
    const { session, progression } = setup();
    session.startRun({ mode: 'quest', withBot: false, questId: '1.1' });
    session.toggleBot();
    session.toggleBot();
    session.sim.spawns = [];
    session.advance(FIXED_DT * 1.01);
    expect(session.screen).toBe('victory');
    expect(progression.getBestTime('1.1')).toBeNull();
  });

  it('shows the game-over screen when a perk picked in the menu kills the player', () => {
    const { session, highScores } = setup();
    session.startRun({ mode: 'survival', withBot: false });
    session.sim.player.pendingPerks = 1;
    session.sim.player.perkChoices = ['grim_deal'];
    expect(session.openPerkMenu()).toBe(true);
    expect(session.canStep()).toBe(false);

    session.sim.applyPerkChoice(0);
    session.syncScreenToSimPhase();

    expect(session.screen).toBe('game_over');
    expect(highScores.getModeScores('survival')).toHaveLength(1);
  });

  it('restarts the attract-mode demo on the title screen when the bot dies', () => {
    const { session, highScores } = setup();
    const first = session.sim;
    first.phase = 'game_over';
    session.syncScreenToSimPhase();
    expect(session.screen).toBe('title');
    expect(session.sim).not.toBe(first);
    expect(highScores.getModeScores('campaign')).toHaveLength(0);
  });
});

describe('HighScoreStore', () => {
  afterEach(() => vi.unstubAllGlobals());

  function loadFrom(stored: string): HighScoreStore {
    vi.stubGlobal('localStorage', { getItem: () => stored, setItem: () => {} });
    return new HighScoreStore(true);
  }
  const entry = { mode: 'survival', score: 900, duration: 60, level: 2, kills: 10, rescues: 1, date: '2026-01-01' } as const;

  it('drops damaged entries and keeps the good ones (#34)', () => {
    const store = loadFrom(JSON.stringify({ campaign: 'oops', survival: [null, 7, { score: 'x' }, entry] }));
    expect(store.getModeScores('campaign')).toEqual([]);
    expect(store.getModeScores('survival')).toEqual([entry]);
    expect(store.record({ ...entry, score: 1000 })).toBe(true);
  });

  it.each(['null', '[]', '{', '"text"'])('starts empty when the stored value is %s', (stored) => {
    expect(loadFrom(stored).getBoard()).toEqual({ campaign: [], survival: [] });
  });
});
