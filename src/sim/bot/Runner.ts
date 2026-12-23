import { GameSim } from '../GameSim';
import {
  ALL_DAMAGE_TYPES,
  FIXED_DT,
  type DamageSource,
  type DamageType,
  type RunTelemetry,
} from '../types';
import { BOT_PROFILES, BalanceBot, type BotProfile } from './BalanceBot';
import { checkInvariants } from './Invariants';

export interface RunResult {
  profile: string;
  telemetry: RunTelemetry;
  invariantErrors: string[];
}

export interface ProfileSummary {
  profile: string;
  runs: number;
  winRate: number;
  level1ClearRate: number;
  avgMaxLevel: number;
  avgScore: number;
  avgKills: number;
  avgCombos: number;
  avgRescues: number;
  invariantErrors: number;
  damageByType: Record<DamageType, number>;
  levelStats: Array<{
    level: number;
    attempts: number;
    clearRate: number;
    avgDuration: number;
    avgEndHpPct: number;
    topKiller: DamageSource | '-';
  }>;
}

export function runBotGame(
  profile: BotProfile,
  seed: number,
  maxSimSeconds = 1200
): RunResult {
  const sim = new GameSim({
    seed,
    mode: 'campaign',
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

    // Check invariants every 10 ticks for speed
    if (tick % 10 === 0) {
      const errs = checkInvariants(sim);
      if (errs.length > 0) {
        invariantErrors.push(...errs.map((e) => `[t=${sim.time.toFixed(1)}s L${sim.levelNumber}] ${e}`));
        break;
      }
    }
  }

  return {
    profile: profile.name,
    telemetry: sim.telemetry,
    invariantErrors,
  };
}

export function summarizeProfile(profileName: string, results: RunResult[]): ProfileSummary {
  const runs = results.length || 1;
  let wins = 0;
  let l1Clears = 0;
  let sumLevel = 0;
  let sumScore = 0;
  let sumKills = 0;
  let sumCombos = 0;
  let sumRescues = 0;
  let invariantErrors = 0;
  const damageByType = {} as Record<DamageType, number>;
  for (const dt of ALL_DAMAGE_TYPES) damageByType[dt] = 0;

  const perLevel = new Map<
    number,
    { attempts: number; clears: number; durationSum: number; hpPctSum: number; killers: Map<DamageSource, number> }
  >();

  for (const r of results) {
    const t = r.telemetry;
    if (t.outcome === 'victory') wins++;
    if (t.level1Cleared) l1Clears++;
    sumLevel += t.maxLevel;
    sumScore += t.score;
    sumKills += t.kills;
    sumCombos += t.combos;
    sumRescues += t.rescues;
    invariantErrors += r.invariantErrors.length;
    for (const dt of ALL_DAMAGE_TYPES) {
      damageByType[dt] += t.damageByType[dt];
    }
    for (const ls of t.levels) {
      let bucket = perLevel.get(ls.level);
      if (!bucket) {
        bucket = { attempts: 0, clears: 0, durationSum: 0, hpPctSum: 0, killers: new Map() };
        perLevel.set(ls.level, bucket);
      }
      bucket.attempts++;
      if (ls.cleared) bucket.clears++;
      bucket.durationSum += ls.duration;
      bucket.hpPctSum += ls.endHpPct;
      if (ls.killedBy) {
        bucket.killers.set(ls.killedBy, (bucket.killers.get(ls.killedBy) ?? 0) + 1);
      }
    }
  }

  const levelStats = [...perLevel.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([level, b]) => {
      let topKiller: DamageSource | '-' = '-';
      let topCount = 0;
      for (const [k, c] of b.killers.entries()) {
        if (c > topCount) {
          topCount = c;
          topKiller = k;
        }
      }
      return {
        level,
        attempts: b.attempts,
        clearRate: b.clears / Math.max(1, b.attempts),
        avgDuration: b.durationSum / Math.max(1, b.attempts),
        avgEndHpPct: b.hpPctSum / Math.max(1, b.attempts),
        topKiller,
      };
    });

  return {
    profile: profileName,
    runs: results.length,
    winRate: wins / runs,
    level1ClearRate: l1Clears / runs,
    avgMaxLevel: sumLevel / runs,
    avgScore: sumScore / runs,
    avgKills: sumKills / runs,
    avgCombos: sumCombos / runs,
    avgRescues: sumRescues / runs,
    invariantErrors,
    damageByType,
    levelStats,
  };
}

/** The balance suites' seed list: run `i` always plays the same game. */
export function balanceSeed(i: number): number {
  return 1001 + i * 7919;
}

export function runBalanceSuite(seedsPerProfile = 8): {
  summaries: Record<string, ProfileSummary>;
  results: RunResult[];
  totalDamageByType: Record<DamageType, number>;
} {
  const summaries: Record<string, ProfileSummary> = {};
  const allResults: RunResult[] = [];
  const totalDamageByType = {} as Record<DamageType, number>;
  for (const dt of ALL_DAMAGE_TYPES) totalDamageByType[dt] = 0;

  for (const [name, profile] of Object.entries(BOT_PROFILES)) {
    const profileResults: RunResult[] = [];
    for (let i = 0; i < seedsPerProfile; i++) {
      const res = runBotGame(profile, balanceSeed(i));
      profileResults.push(res);
      allResults.push(res);
      for (const dt of ALL_DAMAGE_TYPES) {
        totalDamageByType[dt] += res.telemetry.damageByType[dt];
      }
    }
    summaries[name] = summarizeProfile(name, profileResults);
  }

  return { summaries, results: allResults, totalDamageByType };
}
