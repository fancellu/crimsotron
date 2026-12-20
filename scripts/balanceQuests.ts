import { runQuestBalanceSuite, type QuestRunSummary } from '../src/sim/bot/QuestRunner';

const seeds = Number(process.argv[2] ?? 5);
console.log(`\n=== CRIMSOTRON Quest BalanceBot Suite (${seeds} seeds/quest, progressive unlocks) ===\n`);

const summaries = runQuestBalanceSuite(seeds, ['solid', 'expert']);
const solid = summaries.solid!;
const expert = summaries.expert!;

function fmtStats(q: QuestRunSummary): string {
  const pct = `${(q.clearRate * 100).toFixed(0)}%`.padStart(4);
  if (q.clears === 0) return `${pct}   --   (   --  -  --  )`;
  const avg = `${q.avgClearTime.toFixed(1)}s`.padStart(6);
  const min = `${q.minClearTime.toFixed(1)}`.padStart(5);
  const max = `${q.maxClearTime.toFixed(1)}`.padStart(5);
  return `${pct} ${avg} (${min}s-${max}s)`;
}

const header =
  'ID   | Title              | Solid Clr / Avg (Min-Max)   | Expert Clr / Avg (Min-Max)  | Top Killer';
console.log(header);
console.log('-'.repeat(header.length));

for (let i = 0; i < solid.quests.length; i++) {
  const sq = solid.quests[i]!;
  const eq = expert.quests[i]!;
  const killer = eq.topKiller !== '-' ? eq.topKiller : sq.topKiller;
  console.log(
    `${sq.questId.padEnd(4)} | ${sq.title.slice(0, 18).padEnd(18)} | ${fmtStats(sq)} | ${fmtStats(eq)} | ${killer}`
  );
  if (sq.minor === 10 && sq.major < 3) {
    console.log('-'.repeat(header.length));
  }
}

console.log('\n--- Tier & Overall Summaries ---');
console.log('Scope   | Solid Clr / Avg (Min-Max)   | Expert Clr / Avg (Min-Max)');
console.log('-'.repeat(68));
for (let i = 0; i < 3; i++) {
  const st = solid.tiers[i]!;
  const et = expert.tiers[i]!;
  const sf =
    st.clears > 0
      ? `${(st.clearRate * 100).toFixed(0).padStart(3)}% ${st.avgClearTime.toFixed(1).padStart(5)}s (${st.minClearTime.toFixed(1).padStart(5)}s-${st.maxClearTime.toFixed(1).padStart(5)}s)`
      : '  0%   --';
  const ef =
    et.clears > 0
      ? `${(et.clearRate * 100).toFixed(0).padStart(3)}% ${et.avgClearTime.toFixed(1).padStart(5)}s (${et.minClearTime.toFixed(1).padStart(5)}s-${et.maxClearTime.toFixed(1).padStart(5)}s)`
      : '  0%   --';
  console.log(`Tier ${st.tier}  | ${sf.padEnd(27)} | ${ef}`);
}
console.log(
  `Overall | ${(solid.clearRate * 100).toFixed(0).padStart(3)}% ${solid.avgClearTime.toFixed(1).padStart(5)}s (${solid.minClearTime.toFixed(1).padStart(5)}s-${solid.maxClearTime.toFixed(1).padStart(5)}s) | ${(expert.clearRate * 100).toFixed(0).padStart(3)}% ${expert.avgClearTime.toFixed(1).padStart(5)}s (${expert.minClearTime.toFixed(1).padStart(5)}s-${expert.maxClearTime.toFixed(1).padStart(5)}s)`
);

const errors: string[] = [];
for (const s of [solid, expert]) {
  if (s.invariantErrors > 0) {
    errors.push(`${s.profile} invariant violations: ${s.invariantErrors} (first: ${s.firstInvariantError})`);
  }
}

const s11 = solid.quests[0]!;
const e11 = expert.quests[0]!;
if (s11.clearRate < 1.0) errors.push(`solid Q1.1 clear rate ${(s11.clearRate * 100).toFixed(0)}% < 100%`);
if (e11.clearRate < 1.0) errors.push(`expert Q1.1 clear rate ${(e11.clearRate * 100).toFixed(0)}% < 100%`);

if (expert.clearRate < 0.8) {
  errors.push(`expert overall clear rate ${(expert.clearRate * 100).toFixed(0)}% < 80%`);
}
for (const eq of expert.quests) {
  if (eq.clearRate < 0.4) {
    errors.push(`expert Q${eq.questId} (${eq.title}) clear rate ${(eq.clearRate * 100).toFixed(0)}% < 40%`);
  }
}

const [t1, t2, t3] = expert.tiers as [
  (typeof expert.tiers)[number],
  (typeof expert.tiers)[number],
  (typeof expert.tiers)[number],
];
if (t1.avgClearTime < 38 || t1.avgClearTime > 68) {
  errors.push(`expert Tier 1 avg ${t1.avgClearTime.toFixed(1)}s outside 38s-68s`);
}
if (t2.avgClearTime < 55 || t2.avgClearTime > 95) {
  errors.push(`expert Tier 2 avg ${t2.avgClearTime.toFixed(1)}s outside 55s-95s`);
}
if (t3.avgClearTime < 70 || t3.avgClearTime > 125) {
  errors.push(`expert Tier 3 avg ${t3.avgClearTime.toFixed(1)}s outside 70s-125s`);
}
if (!(t1.avgClearTime < t2.avgClearTime && t2.avgClearTime < t3.avgClearTime)) {
  errors.push(
    `expert tier averages not strictly increasing: T1=${t1.avgClearTime.toFixed(1)}s T2=${t2.avgClearTime.toFixed(1)}s T3=${t3.avgClearTime.toFixed(1)}s`
  );
}

console.log('');
if (errors.length > 0) {
  console.error('QUEST BALANCE GATE FAILED:');
  for (const e of errors) console.error('  - ' + e);
  process.exit(1);
} else {
  console.log('ALL QUEST BALANCE & INVARIANT GATES PASSED!\n');
}
