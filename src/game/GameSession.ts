import { BOT_PROFILES, BalanceBot } from '../sim/bot/BalanceBot';
import { GameSim } from '../sim/GameSim';
import { FIXED_DT, type GameMode, type InputFrame, type PerkId, type SimEvent } from '../sim/types';
import type { HighScoreStore } from '../ui/HighScores';
import type { ScreenState } from '../ui/HudController';
import type { KeepChoice, ProgressionStore, QuestClearResult } from '../ui/ProgressionStore';

export interface RunResult {
  /** The bot played part of this run, so nothing was recorded. */
  botAssisted: boolean;
  isNewBest: boolean;
  questResult: QuestClearResult | null;
}

export interface GameSessionDeps {
  /** Reads the human player's input for one step. May pause the session (gamepad Start). */
  sampleInput(dt: number): InputFrame;
  dispatchEvents(events: readonly SimEvent[]): void;
  setMusicPlaying(playing: boolean): void;
  resetVisuals(themeIndex: number): void;
  showRunResult(result: RunResult): void;
  highScores: Pick<HighScoreStore, 'record'>;
  progression: Pick<
    ProgressionStore,
    | 'recordQuestClear'
    | 'getUnlockedWeapons'
    | 'getUnlockedPerks'
    | 'getStartPerks'
    | 'getMissingPerkCount'
    | 'getKeepChoice'
    | 'getOwedKeepChoice'
    | 'keepPerk'
  >;
}

export interface RunOptions {
  mode: GameMode;
  withBot: boolean;
  startLevel?: number;
  questId?: string;
}

function randomSeed(): number {
  return (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0;
}

/**
 * Owns the current run and which screen it is on, and advances the simulation in fixed steps.
 * DOM-free: rendering, audio and input arrive through `GameSessionDeps`.
 */
export class GameSession {
  public screen: ScreenState = 'title';
  public paused = false;
  public botDemoActive = true; // Title screen runs Live Bot Attract Mode!
  /** Sticky for the whole run: set as soon as the bot has played any part of it. */
  public botAssisted = true;
  public mode: GameMode = 'campaign';
  public questId = '1.1';
  public sim: GameSim;
  /** The perk choice shown on the 'keep' screen. */
  public keepChoice: KeepChoice | null = null;

  private demoBot: BalanceBot;
  private accumulator = 0;
  private screenBeforeKeep: ScreenState = 'title';
  /** The quest run waiting for owed perk choices to be made. */
  private runAfterKeep: RunOptions | null = null;

  constructor(
    private readonly deps: GameSessionDeps,
    /** Screenshot helper (`?holdPerk=1`): keep the perk screen open during bot runs. */
    private readonly holdPerk = false
  ) {
    const seed = randomSeed();
    this.sim = new GameSim({ seed, mode: 'campaign' });
    this.demoBot = new BalanceBot(BOT_PROFILES.expert!, seed);
  }

  /** How far rendering should interpolate towards the next step, 0..1. */
  public get renderAlpha(): number {
    return Math.max(0, Math.min(1, this.accumulator / FIXED_DT));
  }

  public canStep(): boolean {
    if (this.paused) return false;
    if (this.screen === 'title' || this.screen === 'playing') return true;
    return this.screen === 'perk' && this.botDemoActive && !this.holdPerk;
  }

  /**
   * Runs as many fixed steps as `dt` covers. A step can end the run and reading input can pause it,
   * so `canStep()` is re-checked each time: otherwise a slow frame would record a run repeatedly.
   */
  public advance(dt: number): void {
    this.accumulator += dt;
    while (this.accumulator >= FIXED_DT && this.canStep()) {
      const botDrives = this.screen === 'title' || this.botDemoActive;
      const input = botDrives
        ? this.demoBot.decide(this.sim, FIXED_DT)
        : this.deps.sampleInput(FIXED_DT);
      if (!this.canStep()) break;

      this.accumulator -= FIXED_DT;
      this.deps.dispatchEvents(this.sim.step(FIXED_DT, input));
      this.sim.clearEvents();
      this.syncScreenToSimPhase();
    }
    // Don't carry a burst of unspent steps into the next screen
    this.accumulator = Math.min(this.accumulator, FIXED_DT);
  }

  /** Returns false if perks owed from earlier quests must be chosen first (on the 'keep' screen). */
  public startRun(options: RunOptions): boolean {
    const { mode, withBot, startLevel = 1, questId = this.questId } = options;
    const { progression } = this.deps;
    const usesBuild = mode === 'quest' && !withBot;
    const owed = usesBuild ? progression.getOwedKeepChoice(questId) : null;
    if (owed) {
      this.runAfterKeep = options;
      this.openKeepScreen(owed);
      return false;
    }

    this.mode = mode;
    if (mode === 'quest') this.questId = questId;
    this.botDemoActive = withBot;
    this.botAssisted = withBot;
    this.paused = false;
    this.replaceSim(
      new GameSim({
        seed: randomSeed(),
        mode,
        startLevel,
        questId: mode === 'quest' ? this.questId : undefined,
        unlockedWeapons: withBot ? undefined : progression.getUnlockedWeapons(),
        unlockedPerks: withBot ? undefined : progression.getUnlockedPerks(),
        startPerks: usesBuild ? progression.getStartPerks(this.questId) : undefined,
        bonusPicks: usesBuild ? progression.getMissingPerkCount(this.questId) : undefined,
      })
    );
    this.screen = 'playing';
    this.deps.setMusicPlaying(true);
    this.deps.showRunResult({ botAssisted: withBot, isNewBest: false, questResult: null });
    return true;
  }

  /** Keeps the chosen perk. Returns the run to start now, if one was waiting for this choice. */
  public chooseKeptPerk(perkId: PerkId): RunOptions | null {
    if (this.screen !== 'keep' || !this.keepChoice?.options.includes(perkId)) return null;
    this.deps.progression.keepPerk(this.keepChoice.questId, perkId);
    const next = this.runAfterKeep;
    this.closeKeepScreen();
    return next;
  }

  /** Leaves the choice for later. It is asked again before the next quest that needs it. */
  public closeKeepScreen(): void {
    if (this.screen !== 'keep') return;
    this.screen = this.screenBeforeKeep;
    this.keepChoice = null;
    this.runAfterKeep = null;
  }

  private openKeepScreen(choice: KeepChoice): void {
    if (this.screen !== 'keep') this.screenBeforeKeep = this.screen;
    this.keepChoice = choice;
    this.screen = 'keep';
  }

  public returnToTitle(): void {
    this.paused = false;
    this.botDemoActive = true;
    this.botAssisted = true;
    this.replaceSim(new GameSim({ seed: randomSeed(), mode: 'campaign' }));
    this.screen = 'title';
    this.deps.setMusicPlaying(false);
  }

  public pause(): void {
    this.paused = true;
    this.screen = 'paused';
    this.deps.setMusicPlaying(false);
  }

  public resume(): void {
    this.paused = false;
    this.screen = 'playing';
    this.deps.setMusicPlaying(true);
  }

  public openPerkMenu(): boolean {
    if (this.screen !== 'playing' || !this.sim.openPerkMenu()) return false;
    this.screen = 'perk';
    this.deps.setMusicPlaying(false);
    return true;
  }

  public closePerkMenu(): void {
    this.sim.closePerkMenu();
    this.screen = 'playing';
    this.deps.setMusicPlaying(true);
  }

  public toggleBot(): void {
    this.botDemoActive = !this.botDemoActive;
    if (this.botDemoActive) this.botAssisted = true;
  }

  /** Moves to the screen that matches the sim's phase, recording the run if it just ended. */
  public syncScreenToSimPhase(): void {
    const { sim } = this;
    const ended = sim.phase === 'game_over' || sim.phase === 'victory';

    if (this.screen === 'title') {
      // Loop attract mode seamlessly when the bot finishes or dies
      if (ended) this.replaceSim(new GameSim({ seed: randomSeed(), mode: 'campaign' }));
    } else if (sim.phase === 'awaiting_perk') {
      this.screen = 'perk';
      this.deps.setMusicPlaying(false);
    } else if (sim.phase === 'victory' || sim.phase === 'game_over') {
      this.screen = sim.phase;
      this.deps.setMusicPlaying(false);
      this.deps.showRunResult(this.recordRun(sim.phase === 'victory'));
      if (sim.phase === 'victory' && sim.mode === 'quest' && !this.botAssisted) {
        const picked = Object.keys(sim.telemetry.perksPicked) as PerkId[];
        const choice = this.deps.progression.getKeepChoice(this.questId, picked);
        if (choice) this.openKeepScreen(choice);
      }
    } else if (this.screen === 'perk' && sim.phase === 'playing') {
      this.screen = 'playing';
      this.deps.setMusicPlaying(true);
    }
  }

  private recordRun(won: boolean): RunResult {
    const { sim } = this;
    if (this.botAssisted) return { botAssisted: true, isNewBest: false, questResult: null };

    if (sim.mode === 'quest') {
      const questResult = won
        ? this.deps.progression.recordQuestClear(
            this.questId,
            sim.telemetry.questFinalTime ?? sim.levelTime
          )
        : null;
      return { botAssisted: false, isNewBest: questResult?.isNewBest ?? false, questResult };
    }

    const isNewBest = this.deps.highScores.record({
      mode: sim.mode,
      score: sim.telemetry.score,
      duration: sim.telemetry.duration,
      level: sim.telemetry.maxLevel,
      kills: sim.telemetry.kills,
      rescues: sim.telemetry.rescues,
    });
    return { botAssisted: false, isNewBest, questResult: null };
  }

  private replaceSim(sim: GameSim): void {
    this.sim = sim;
    this.sim.clearEvents();
    this.accumulator = 0;
    this.demoBot = new BalanceBot(BOT_PROFILES.expert!, randomSeed());
    this.deps.resetVisuals(sim.levelDef.themeIndex);
  }
}
