import { ALL_DAMAGE_TYPES } from '../src/sim/types';
import { runBalanceSuite } from '../src/sim/bot/Runner';
import { EXPERT_GATE_SEEDS, measureExpertWinRate } from './expertWinRate';

const seeds = Number(process.argv[2] ?? 10);
console.log(`\n=== CRIMSOTRON BalanceBot Suite (${seeds} seeds/profile) ===\n`);

const { summaries, results, totalDamageByType } = runBalanceSuite(seeds);

const header =
  'Profile     | Win % | L1 Clr | Avg Lvl | Avg Score | Kills | Combos | Rescues | Invariants';
console.log(header);
console.log('-'.repeat(header.length));

for (const name of ['casual', 'solid', 'expert', 'noPerks', 'pistolOnly']) {
  const s = summaries[name]!;
  console.log(
    `${name.padEnd(11)} | ${(s.winRate * 100).toFixed(0).padStart(4)}% | ${(s.level1ClearRate * 100)
      .toFixed(0)
      .padStart(5)}% | ${s.avgMaxLevel.toFixed(2).padStart(7)} | ${Math.round(s.avgScore)
      .toString()
      .padStart(9)} | ${s.avgKills.toFixed(0).padStart(5)} | ${s.avgCombos
      .toFixed(1)
      .padStart(6)} | ${s.avgRescues.toFixed(1).padStart(7)} | ${s.invariantErrors
      .toString()
      .padStart(10)}`
  );
}

for (const name of ['solid', 'expert']) {
  const s = summaries[name]!;
  console.log(`\n--- Level Breakdown: ${name} ---`);
  console.log('Lvl | Att | Clr % | Avg Dur | End HP % | Top Killer');
  for (const ls of s.levelStats) {
    console.log(
      `${String(ls.level).padStart(3)} | ${String(ls.attempts).padStart(3)} | ${(ls.clearRate * 100)
        .toFixed(0)
        .padStart(4)}% | ${ls.avgDuration.toFixed(1).padStart(6)}s | ${(ls.avgEndHpPct * 100)
        .toFixed(0)
        .padStart(7)}% | ${ls.topKiller}`
    );
  }
}

console.log('\n--- Total Damage By Type ---');
for (const dt of ALL_DAMAGE_TYPES) {
  console.log(`  ${dt.padEnd(10)}: ${Math.round(totalDamageByType[dt]).toLocaleString()}`);
}

const errors: string[] = [];
const invariantList = results.flatMap((r) => r.invariantErrors);
if (invariantList.length > 0) {
  errors.push(`Invariant violations: ${invariantList.length} (first: ${invariantList[0]})`);
}
if (summaries.casual!.level1ClearRate < 0.9) {
  errors.push(`casual L1 clear rate ${(summaries.casual!.level1ClearRate * 100).toFixed(0)}% < 90%`);
}
const expertWinRate = await measureExpertWinRate(EXPERT_GATE_SEEDS);
console.log(`\nExpert win rate over ${EXPERT_GATE_SEEDS} seeds: ${(expertWinRate * 100).toFixed(1)}%`);
if (expertWinRate < 0.7) {
  errors.push(`expert win rate ${(expertWinRate * 100).toFixed(1)}% < 70%`);
}
if (!(summaries.expert!.avgScore > summaries.casual!.avgScore && summaries.solid!.avgScore > summaries.casual!.avgScore)) {
  errors.push('Skill gradient check failed (solid/expert should outperform casual)');
}
if (!(summaries.expert!.avgScore > summaries.noPerks!.avgScore)) {
  errors.push('Perks ablation failed (expert should outperform noPerks)');
}
if (!(summaries.expert!.avgScore > summaries.pistolOnly!.avgScore)) {
  errors.push('Weapon progression ablation failed (expert should outperform pistolOnly)');
}
const missingTypes = ALL_DAMAGE_TYPES.filter((dt) => totalDamageByType[dt] <= 0);
if (missingTypes.length > 0) {
  errors.push(`Damage types with 0 damage: ${missingTypes.join(', ')}`);
}

console.log('');
if (errors.length > 0) {
  console.error('BALANCE GATE FAILED:');
  for (const e of errors) console.error('  - ' + e);
  process.exit(1);
} else {
  console.log('ALL BALANCE & INVARIANT GATES PASSED!\n');
}
