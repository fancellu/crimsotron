import { execFile } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { argv, execPath } from 'node:process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { BOT_PROFILES } from '../src/sim/bot/BalanceBot';
import { balanceSeed, runBotGame } from '../src/sim/bot/Runner';

/**
 * The expert bot wins roughly 75-80% of campaigns, close to the 70% gate, and any gameplay change
 * reshuffles every seeded run. With 8-10 seeds the gate failed about one time in four by chance.
 */
export const EXPERT_GATE_SEEDS = 120;

const run = promisify(execFile);
const self = fileURLToPath(import.meta.url);

/** Plays `seeds` expert campaigns, split over child processes, and returns the share won. */
export async function measureExpertWinRate(seeds: number): Promise<number> {
  const shards = Math.max(1, Math.min(8, availableParallelism() - 1, seeds));
  const wins = await Promise.all(
    Array.from({ length: shards }, async (_, shard) => {
      const { stdout } = await run(execPath, ['--import', 'tsx', self, String(shard), String(shards), String(seeds)]);
      const won = Number(stdout.trim() || NaN);
      if (!Number.isInteger(won)) throw new Error(`Expert shard ${shard} printed: ${stdout}`);
      return won;
    })
  );
  return wins.reduce((sum, n) => sum + n, 0) / seeds;
}

if (argv[1] === self) {
  const [shard, shards, seeds] = argv.slice(2).map(Number) as [number, number, number];
  let wins = 0;
  for (let i = shard; i < seeds; i += shards) {
    const { telemetry } = runBotGame(BOT_PROFILES.expert!, balanceSeed(i));
    if (telemetry.outcome === 'victory') wins++;
  }
  console.log(wins);
}
