import { GameSim } from '../GameSim';
import { getKeepOptions } from '../data/keptPerks';
import { PERK_DEFS } from '../data/perks';
import { QUESTS, STARTER_PERKS, STARTER_WEAPONS, type QuestDef } from '../data/quests';
import { FIXED_DT, type DamageSource, type PerkId, type WeaponId } from '../types';
import { createRng } from '../rng';
import { BOT_PROFILES, BalanceBot, type BotProfile } from './BalanceBot';
import { checkInvariants } from './Invariants';

export interface QuestRunSummary {
  questId: string;
  major: 1 | 2 | 3;
  minor: number;
  title: string;
  attempts: number;
  clears: number;
  clearRate: number;
  avgClearTime: number;
  minClearTime: number;
  maxClearTime: number;
  avgFinalTime: number;
  avgKills: number;
  topKiller: DamageSource | '-';
  invariantErrors: number;
  firstInvariantError: string | null;
}

export interface TierSummary {
  tier: 1 | 2 | 3;
  attempts: number;
  clears: number;
  clearRate: number;
  avgClearTime: number;
  minClearTime: number;
  maxClearTime: number;
}

export interface QuestProfileSummary {
  profile: string;
  quests: QuestRunSummary[];
  tiers: TierSummary[];
  attempts: number;
  clears: number;
  clearRate: number;
  avgClearTime: number;
  minClearTime: number;
  maxClearTime: number;
  invariantErrors: number;
  firstInvariantError: string | null;
}

/** Plays the choosing half of Quest Mode: one kept perk for each quest before `quest`. */
function buildKeptPerks(profile: BotProfile, quest: QuestDef, seed: number): PerkId[] {
  if (profile.perksDisabled) return [];
  const rng = createRng(seed ^ 0x51ed270b);
  const unlocked = new Set<PerkId>(STARTER_PERKS);
  const kept: PerkId[] = [];
  for (const q of QUESTS.slice(0, quest.index)) {
    if (q.unlockPerk) unlocked.add(q.unlockPerk);
    if (q.unlockBonusPerk) unlocked.add(q.unlockBonusPerk);
    const options = getKeepOptions([], unlocked, kept, kept, rng);
    if (options.length === 0) continue;
    kept.push(
      profile.smartPerks
        ? options.reduce((a, b) => (PERK_DEFS[b].botPriority > PERK_DEFS[a].botPriority ? b : a))
        : rng.pick(options)
    );
  }
  return kept;
}

function runSingleQuest(
  profile: BotProfile,
  quest: QuestDef,
  seed: number,
  unlockedWeapons: ReadonlySet<WeaponId>,
  unlockedPerks: ReadonlySet<PerkId>,
  maxSimSeconds: number
): {
  cleared: boolean;
  clearTime: number;
  finalTime: number;
  kills: number;
  killedBy: DamageSource | null;
  invariantErrors: string[];
} {
  const sim = new GameSim({
    seed,
    mode: 'quest',
    questId: quest.id,
    unlockedWeapons: new Set(unlockedWeapons),
    unlockedPerks: new Set(unlockedPerks),
    startPerks: buildKeptPerks(profile, quest, seed),
    perksDisabled: profile.perksDisabled,
    pistolOnly: profile.pistolOnly,
  });
  const bot = new BalanceBot(profile, seed);
  const invariantErrors: string[] = [];
  const maxSteps = Math.ceil(maxSimSeconds / FIXED_DT);

  for (let tick = 0; tick < maxSteps; tick++) {
    if (sim.phase === 'victory' || sim.phase === 'game_over') break;
    const input = bot.decide(sim, FIXED_DT);
    sim.step(FIXED_DT, input);

    if (tick % 10 === 0) {
      const errs = checkInvariants(sim);
      if (errs.length > 0) {
        invariantErrors.push(
          ...errs.map((e) => `[Q${quest.id} seed=${seed} t=${sim.levelTime.toFixed(1)}s] ${e}`)
        );
        break;
      }
    }
  }

  const cleared = sim.phase === 'victory';
  const levelStat = sim.telemetry.levels[0];
  const killedBy = !cleared ? (levelStat?.killedBy ?? null) : null;
  return {
    cleared,
    clearTime: sim.levelTime,
    finalTime: sim.telemetry.questFinalTime ?? sim.levelTime,
    kills: sim.telemetry.kills,
    killedBy,
    invariantErrors,
  };
}

function computeStats(times: number[]): { avg: number; min: number; max: number } {
  if (times.length === 0) return { avg: 0, min: 0, max: 0 };
  let sum = 0;
  let min = Infinity;
  let max = -Infinity;
  for (const t of times) {
    sum += t;
    if (t < min) min = t;
    if (t > max) max = t;
  }
  return { avg: sum / times.length, min, max };
}

export function runQuestBalanceSuite(
  seedsPerQuest = 5,
  profileNames: readonly string[] = ['solid', 'expert'],
  maxSimSeconds = 300
): Record<string, QuestProfileSummary> {
  const summaries: Record<string, QuestProfileSummary> = {};

  for (const name of profileNames) {
    const profile = BOT_PROFILES[name];
    if (!profile) {
      throw new Error(`Unknown bot profile: ${name}`);
    }

    const unlockedWeapons = new Set<WeaponId>(STARTER_WEAPONS);
    const unlockedPerks = new Set<PerkId>(STARTER_PERKS);
    const questSummaries: QuestRunSummary[] = [];
    const tierTimes: Record<1 | 2 | 3, number[]> = { 1: [], 2: [], 3: [] };
    const tierAttempts: Record<1 | 2 | 3, number> = { 1: 0, 2: 0, 3: 0 };
    const tierClears: Record<1 | 2 | 3, number> = { 1: 0, 2: 0, 3: 0 };
    const allClearTimes: number[] = [];
    let totalAttempts = 0;
    let totalClears = 0;
    let totalInvariantErrors = 0;
    let firstInvariantError: string | null = null;

    for (const q of QUESTS) {
      const clearTimes: number[] = [];
      let finalTimeSum = 0;
      let killSum = 0;
      let clears = 0;
      let invErrors = 0;
      let qFirstInvError: string | null = null;
      const killers = new Map<DamageSource, number>();

      for (let i = 0; i < seedsPerQuest; i++) {
        const seed = 3001 + q.index * 131 + i * 7919;
        const res = runSingleQuest(profile, q, seed, unlockedWeapons, unlockedPerks, maxSimSeconds);
        killSum += res.kills;
        if (res.cleared) {
          clears++;
          clearTimes.push(res.clearTime);
          finalTimeSum += res.finalTime;
          tierTimes[q.major].push(res.clearTime);
          allClearTimes.push(res.clearTime);
        } else if (res.killedBy) {
          killers.set(res.killedBy, (killers.get(res.killedBy) ?? 0) + 1);
        }
        if (res.invariantErrors.length > 0) {
          invErrors += res.invariantErrors.length;
          if (!qFirstInvError) qFirstInvError = res.invariantErrors[0] ?? null;
          if (!firstInvariantError) firstInvariantError = res.invariantErrors[0] ?? null;
        }
      }

      let topKiller: DamageSource | '-' = '-';
      let topCount = 0;
      for (const [k, c] of killers.entries()) {
        if (c > topCount) {
          topCount = c;
          topKiller = k;
        }
      }

      const ct = computeStats(clearTimes);
      questSummaries.push({
        questId: q.id,
        major: q.major,
        minor: q.minor,
        title: q.title,
        attempts: seedsPerQuest,
        clears,
        clearRate: clears / Math.max(1, seedsPerQuest),
        avgClearTime: ct.avg,
        minClearTime: ct.min,
        maxClearTime: ct.max,
        avgFinalTime: clears > 0 ? finalTimeSum / clears : 0,
        avgKills: killSum / Math.max(1, seedsPerQuest),
        topKiller,
        invariantErrors: invErrors,
        firstInvariantError: qFirstInvError,
      });

      tierAttempts[q.major] += seedsPerQuest;
      tierClears[q.major] += clears;
      totalAttempts += seedsPerQuest;
      totalClears += clears;
      totalInvariantErrors += invErrors;

      // Progressive unlocks mirror playing through Quest mode sequentially
      if (q.unlockWeapon) unlockedWeapons.add(q.unlockWeapon);
      if (q.unlockBonusWeapon) unlockedWeapons.add(q.unlockBonusWeapon);
      if (q.unlockPerk) unlockedPerks.add(q.unlockPerk);
      if (q.unlockBonusPerk) unlockedPerks.add(q.unlockBonusPerk);
    }

    const tiers: TierSummary[] = ([1, 2, 3] as const).map((tier) => {
      const ts = computeStats(tierTimes[tier]);
      return {
        tier,
        attempts: tierAttempts[tier],
        clears: tierClears[tier],
        clearRate: tierClears[tier] / Math.max(1, tierAttempts[tier]),
        avgClearTime: ts.avg,
        minClearTime: ts.min,
        maxClearTime: ts.max,
      };
    });

    const overall = computeStats(allClearTimes);
    summaries[name] = {
      profile: name,
      quests: questSummaries,
      tiers,
      attempts: totalAttempts,
      clears: totalClears,
      clearRate: totalClears / Math.max(1, totalAttempts),
      avgClearTime: overall.avg,
      minClearTime: overall.min,
      maxClearTime: overall.max,
      invariantErrors: totalInvariantErrors,
      firstInvariantError,
    };
  }

  return summaries;
}
