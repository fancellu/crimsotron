import { describe, expect, it } from 'vitest';
import { ALL_DAMAGE_TYPES } from '../src/sim/types';
import { runBalanceSuite } from '../src/sim/bot/Runner';
import { EXPERT_GATE_SEEDS, measureExpertWinRate } from '../scripts/expertWinRate';

describe('BalanceBot regression gates', () => {
  it('passes invariants, L1 accessibility, skill gradient, ablations, and damage coverage', () => {
    const { summaries, results, totalDamageByType } = runBalanceSuite(8);

    const invariantViolations = results.flatMap((r) => r.invariantErrors);
    expect(invariantViolations).toEqual([]);

    expect(summaries.casual!.level1ClearRate).toBeGreaterThanOrEqual(0.9);
    expect(summaries.solid!.avgScore).toBeGreaterThan(summaries.casual!.avgScore);
    expect(summaries.expert!.avgScore).toBeGreaterThan(summaries.noPerks!.avgScore);
    expect(summaries.expert!.avgScore).toBeGreaterThan(summaries.pistolOnly!.avgScore);

    for (const dt of ALL_DAMAGE_TYPES) {
      expect(totalDamageByType[dt]).toBeGreaterThan(0);
    }
  }, 60000);

  it('keeps the expert campaign win rate at 70% or better', async () => {
    expect(await measureExpertWinRate(EXPERT_GATE_SEEDS)).toBeGreaterThanOrEqual(0.7);
  }, 240000);
});
