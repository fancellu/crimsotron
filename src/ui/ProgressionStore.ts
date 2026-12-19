import { ALL_PERK_IDS } from '../sim/data/perks';
import {
  QUESTS,
  STARTER_PERKS,
  STARTER_WEAPONS,
  getNextQuest,
  getQuestById,
} from '../sim/data/quests';
import { ALL_WEAPON_IDS } from '../sim/data/weapons';
import type { PerkId, WeaponId } from '../sim/types';

export interface ProgressionData {
  completedQuests: Record<string, number>;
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

const STORAGE_KEY = 'crimsotron_progression_v1';

function emptyData(): ProgressionData {
  return {
    completedQuests: {},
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
    const completedQuests: Record<string, number> = {};
    if (raw?.completedQuests && typeof raw.completedQuests === 'object') {
      for (const [k, v] of Object.entries(raw.completedQuests)) {
        if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
          completedQuests[k] = v;
          const q = getQuestById(k);
          if (q?.unlockWeapon) weaponSet.add(q.unlockWeapon);
          if (q?.unlockBonusWeapon) weaponSet.add(q.unlockBonusWeapon);
          if (q?.unlockPerk) perkSet.add(q.unlockPerk);
          if (q?.unlockBonusPerk) perkSet.add(q.unlockBonusPerk);
        }
      }
    }
    return {
      completedQuests,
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

  public getBestTime(questId: string): number | null {
    const val = this.data.completedQuests[questId];
    return typeof val === 'number' ? val : null;
  }

  public recordQuestClear(questId: string, finalTime: number): QuestClearResult {
    const q = getQuestById(questId);
    if (!q) return { isNewBest: false };

    const safeTime = Math.max(0.1, finalTime);
    const prevBest = this.data.completedQuests[questId];
    const isNewBest = prevBest === undefined || safeTime < prevBest;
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

  public resetProgress(): void {
    this.data = emptyData();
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
