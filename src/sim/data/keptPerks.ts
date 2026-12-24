import type { Rng } from '../rng';
import type { PerkId } from '../types';
import { ALL_PERK_IDS, PERK_DEFS } from './perks';

/**
 * Quest Mode builds: each quest lets you keep exactly one perk for good, however often it is replayed,
 * and a quest only starts with the perks kept in the quests before it.
 */
export const KEEP_OPTION_COUNT = 4;

/** One-shot perks have nothing left to keep, and My Favourite Weapon would trap you with the starting pistol. */
export function isKeepablePerk(id: PerkId): boolean {
  const def = PERK_DEFS[id];
  return !def.isOneShot && !def.noQuest && id !== 'my_favourite_weapon';
}

const count = (perks: readonly PerkId[], id: PerkId): number => perks.filter((p) => p === id).length;

/** Whether `id` can join a build. `earlier` is what earlier quests kept, `all` includes later quests too. */
export function canKeepPerk(id: PerkId, earlier: readonly PerkId[], all: readonly PerkId[]): boolean {
  const { requires, maxStacks } = PERK_DEFS[id];
  return isKeepablePerk(id) && count(all, id) < maxStacks && (!requires || earlier.includes(requires));
}

/** The perks picked during the quest that can be kept, or a random handful if there were none. */
export function getKeepOptions(
  picked: readonly PerkId[],
  unlocked: ReadonlySet<PerkId>,
  earlier: readonly PerkId[],
  all: readonly PerkId[],
  rng: Rng
): PerkId[] {
  const fromRun = picked.filter((id) => canKeepPerk(id, earlier, all));
  if (fromRun.length > 0) return fromRun;
  const pool = ALL_PERK_IDS.filter((id) => unlocked.has(id) && canKeepPerk(id, earlier, all));
  const options: PerkId[] = [];
  while (options.length < KEEP_OPTION_COUNT && pool.length > 0) {
    options.push(...pool.splice(rng.int(0, pool.length - 1), 1));
  }
  return options;
}
