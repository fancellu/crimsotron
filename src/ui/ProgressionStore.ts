import { canKeepPerk, getKeepOptions } from '../sim/data/keptPerks';
import { ALL_PERK_IDS } from '../sim/data/perks';
import {
  QUESTS,
  STARTER_PERKS,
  STARTER_WEAPONS,
  getNextQuest,
  getQuestById,
} from '../sim/data/quests';
import { ALL_WEAPON_IDS } from '../sim/data/weapons';
import { createRng } from '../sim/rng';
import type { PerkId, WeaponId } from '../sim/types';

export interface ProgressionData {
  /** Bumped when quests change enough that old best times stop being comparable. */
  questVersion: number;
  /** Best time per cleared quest, or null if it was only cleared under an older quest version. */
  completedQuests: Record<string, number | null>;
  /** The one perk kept from each cleared quest. Keyed by quest, so replays can never add more. */
  keptPerks: Record<string, PerkId>;
  unlockedWeapons: WeaponId[];
  unlockedPerks: PerkId[];
  sandboxUnlockAll: boolean;
}

export interface QuestClearResult {
  isNewBest: boolean;
  newlyUnlockedWeapon?: WeaponId;
  newlyUnlockedBonusWeapon?: WeaponId;
  newlyUnlockedPerk?: PerkId;
  newlyUnlockedBonusPerk?: PerkId;
  nextQuestId?: string;
}

/** A cleared quest whose perk is still to be chosen. */
export interface KeepChoice {
  questId: string;
  options: PerkId[];
}

const STORAGE_KEY = 'crimsotron_progression_v1';
const QUEST_VERSION = 2;

function emptyData(): ProgressionData {
  return {
    questVersion: QUEST_VERSION,
    completedQuests: {},
    keptPerks: {},
    unlockedWeapons: [...STARTER_WEAPONS],
    unlockedPerks: [...STARTER_PERKS],
    sandboxUnlockAll: false,
  };
}

/**
 * Persistent progression tracker for Quest Mode unlocks.
 * Always guarantees STARTER_WEAPONS and STARTER_PERKS are unlocked.
 */
export class ProgressionStore {
  private data: ProgressionData;

  constructor(private readonly useStorage = typeof localStorage !== 'undefined') {
    this.data = this.load();
  }

  private normalize(raw: Partial<ProgressionData> | null | undefined): ProgressionData {
    const weaponSet = new Set<WeaponId>(STARTER_WEAPONS);
    if (Array.isArray(raw?.unlockedWeapons)) {
      for (const w of raw.unlockedWeapons) {
        if ((ALL_WEAPON_IDS as readonly string[]).includes(w)) weaponSet.add(w);
      }
    }
    const perkSet = new Set<PerkId>(STARTER_PERKS);
    if (Array.isArray(raw?.unlockedPerks)) {
      for (const pk of raw.unlockedPerks) {
        if ((ALL_PERK_IDS as readonly string[]).includes(pk)) perkSet.add(pk);
      }
    }
    const timesAreCurrent = raw?.questVersion === QUEST_VERSION;
    const completedQuests: Record<string, number | null> = {};
    if (raw?.completedQuests && typeof raw.completedQuests === 'object') {
      for (const [k, v] of Object.entries(raw.completedQuests)) {
        const q = getQuestById(k);
        if (q && (v === null || (typeof v === 'number' && Number.isFinite(v) && v > 0))) {
          completedQuests[k] = timesAreCurrent ? v : null;
          if (q?.unlockWeapon) weaponSet.add(q.unlockWeapon);
          if (q?.unlockBonusWeapon) weaponSet.add(q.unlockBonusWeapon);
          if (q?.unlockPerk) perkSet.add(q.unlockPerk);
          if (q?.unlockBonusPerk) perkSet.add(q.unlockBonusPerk);
        }
      }
    }
    // Rebuilt in quest order through the same rules as choosing, so a damaged save can't break them
    const keptPerks: Record<string, PerkId> = {};
    const build: PerkId[] = [];
    for (const { id } of QUESTS) {
      const perk = raw?.keptPerks?.[id];
      if (completedQuests[id] === undefined || !perk || !ALL_PERK_IDS.includes(perk)) continue;
      if (!canKeepPerk(perk, build, build)) continue;
      keptPerks[id] = perk;
      build.push(perk);
    }
    return {
      questVersion: QUEST_VERSION,
      completedQuests,
      keptPerks,
      unlockedWeapons: [...weaponSet],
      unlockedPerks: [...perkSet],
      sandboxUnlockAll: Boolean(raw?.sandboxUnlockAll),
    };
  }

  private load(): ProgressionData {
    if (!this.useStorage) return emptyData();
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return emptyData();
      return this.normalize(JSON.parse(raw) as Partial<ProgressionData>);
    } catch {
      return emptyData();
    }
  }

  private save(): void {
    if (!this.useStorage) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      // Safe no-op if storage unavailable or quota exceeded
    }
  }

  public isQuestUnlocked(questId: string): boolean {
    if (this.data.sandboxUnlockAll) return true;
    const q = getQuestById(questId);
    if (!q) return false;
    if (q.index === 0) return true;
    const prev = QUESTS[q.index - 1];
    return prev ? this.data.completedQuests[prev.id] !== undefined : false;
  }

  public isQuestCleared(questId: string): boolean {
    return this.data.completedQuests[questId] !== undefined;
  }

  public getKeptPerk(questId: string): PerkId | undefined {
    return this.data.keptPerks[questId];
  }

  /** The build a quest starts with: the perks kept in the quests before it, and never any later ones. */
  public getStartPerks(questId: string): PerkId[] {
    return this.questsBefore(questId).flatMap((q) => this.data.keptPerks[q.id] ?? []);
  }

  /** How many quests before this one have no kept perk (only possible after using Sandbox Unlock). */
  public getMissingPerkCount(questId: string): number {
    return this.questsBefore(questId).length - this.getStartPerks(questId).length;
  }

  /** The choice still owed for this quest, or null if it isn't cleared or its perk is already kept. */
  public getKeepChoice(questId: string, picked: readonly PerkId[] = []): KeepChoice | null {
    const q = getQuestById(questId);
    if (!q || !this.isQuestCleared(questId) || this.data.keptPerks[questId]) return null;
    const options = getKeepOptions(
      picked,
      this.getUnlockedPerks(),
      this.getStartPerks(questId),
      Object.values(this.data.keptPerks),
      createRng(7001 + q.index * 131) // Fixed seed: reopening the choice must not reroll it
    );
    return options.length > 0 ? { questId, options } : null;
  }

  /** The first choice still owed from a quest before this one. */
  public getOwedKeepChoice(beforeQuestId: string): KeepChoice | null {
    for (const q of this.questsBefore(beforeQuestId)) {
      const choice = this.getKeepChoice(q.id);
      if (choice) return choice;
    }
    return null;
  }

  /** Keeps one perk for good. Refused if the quest isn't cleared or has already given its perk. */
  public keepPerk(questId: string, perkId: PerkId): boolean {
    if (!this.isQuestCleared(questId) || this.data.keptPerks[questId]) return false;
    if (!canKeepPerk(perkId, this.getStartPerks(questId), Object.values(this.data.keptPerks))) return false;
    this.data.keptPerks[questId] = perkId;
    this.save();
    return true;
  }

  /** Wipes quest clears, best times, kept perks and unlocks. High scores live elsewhere and stay. */
  public reset(): void {
    this.data = emptyData();
    this.save();
  }

  private questsBefore(questId: string): typeof QUESTS {
    return QUESTS.slice(0, getQuestById(questId)?.index ?? 0);
  }

  public getBestTime(questId: string): number | null {
    const val = this.data.completedQuests[questId];
    return typeof val === 'number' ? val : null;
  }

  public recordQuestClear(questId: string, finalTime: number): QuestClearResult {
    const q = getQuestById(questId);
    if (!q) return { isNewBest: false };

    const safeTime = Math.max(0.1, finalTime);
    const prevBest = this.data.completedQuests[questId];
    const isNewBest = prevBest === undefined || prevBest === null || safeTime < prevBest;
    if (isNewBest) {
      this.data.completedQuests[questId] = safeTime;
    }

    let newlyUnlockedWeapon: WeaponId | undefined;
    if (q.unlockWeapon && !this.data.unlockedWeapons.includes(q.unlockWeapon)) {
      this.data.unlockedWeapons.push(q.unlockWeapon);
      newlyUnlockedWeapon = q.unlockWeapon;
    }

    let newlyUnlockedBonusWeapon: WeaponId | undefined;
    if (q.unlockBonusWeapon && !this.data.unlockedWeapons.includes(q.unlockBonusWeapon)) {
      this.data.unlockedWeapons.push(q.unlockBonusWeapon);
      newlyUnlockedBonusWeapon = q.unlockBonusWeapon;
    }

    let newlyUnlockedPerk: PerkId | undefined;
    if (q.unlockPerk && !this.data.unlockedPerks.includes(q.unlockPerk)) {
      this.data.unlockedPerks.push(q.unlockPerk);
      newlyUnlockedPerk = q.unlockPerk;
    }

    let newlyUnlockedBonusPerk: PerkId | undefined;
    if (q.unlockBonusPerk && !this.data.unlockedPerks.includes(q.unlockBonusPerk)) {
      this.data.unlockedPerks.push(q.unlockBonusPerk);
      newlyUnlockedBonusPerk = q.unlockBonusPerk;
    }

    this.save();
    return {
      isNewBest,
      newlyUnlockedWeapon,
      newlyUnlockedBonusWeapon,
      newlyUnlockedPerk,
      newlyUnlockedBonusPerk,
      nextQuestId: getNextQuest(questId)?.id,
    };
  }

  public getUnlockedWeapons(): ReadonlySet<WeaponId> {
    if (this.data.sandboxUnlockAll) return new Set<WeaponId>(ALL_WEAPON_IDS);
    return new Set<WeaponId>(this.data.unlockedWeapons);
  }

  public getUnlockedPerks(): ReadonlySet<PerkId> {
    if (this.data.sandboxUnlockAll) return new Set<PerkId>(ALL_PERK_IDS);
    return new Set<PerkId>(this.data.unlockedPerks);
  }

  public isSandboxUnlockAll(): boolean {
    return this.data.sandboxUnlockAll;
  }

  public setSandboxUnlockAll(on: boolean): void {
    this.data.sandboxUnlockAll = on;
    this.save();
  }

  public getStats(): {
    questsDone: number;
    totalQuests: number;
    weapons: number;
    totalWeapons: number;
    perks: number;
    totalPerks: number;
  } {
    const questsDone = Object.keys(this.data.completedQuests).length;
    return {
      questsDone,
      totalQuests: QUESTS.length,
      weapons: this.getUnlockedWeapons().size,
      totalWeapons: ALL_WEAPON_IDS.length,
      perks: this.getUnlockedPerks().size,
      totalPerks: ALL_PERK_IDS.length,
    };
  }
}
