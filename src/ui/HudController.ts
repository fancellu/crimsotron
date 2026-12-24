import { DAMAGE_TYPE_DEFS } from '../sim/data/damageTypes';
import { ENEMY_DEFS } from '../sim/data/enemies';
import { ALL_PERK_IDS, PERK_DEFS } from '../sim/data/perks';
import {
  QUESTS,
  QUEST_TIERS,
  getUnlockQuestForPerk,
  getUnlockQuestForWeapon,
} from '../sim/data/quests';
import { ALL_WEAPON_IDS, WEAPON_DEFS } from '../sim/data/weapons';
import { CAMPAIGN_LEVELS, MAX_SLOTS, type GameMode, type InputDevice, type PerkId, type PlayerAvatar } from '../sim/types';
import type { GameSim } from '../sim/GameSim';
import type { CrtMode } from '../render/WebGLRenderer';
import { formatTime, type HighScoreStore, type ScoreMode } from './HighScores';
import type { RunResult } from '../game/GameSession';
import type { KeepChoice, ProgressionStore, QuestClearResult } from './ProgressionStore';

/** How long a new 'keep' screen ignores picks. */
const KEEP_LOCK_MS = 600;

export type ScreenState =
  | 'title'
  | 'playing'
  | 'paused'
  | 'perk'
  | 'victory'
  | 'game_over'
  | 'scores'
  | 'quests'
  | 'unlocks'
  | 'keep'
  | 'reset';

export interface HudCallbacks {
  onStartGame(mode: GameMode): void;
  onWatchBot(): void;
  onOpenQuests(): void;
  onCloseQuests(): void;
  onStartQuest(questId: string): void;
  onNextQuest(): void;
  onToggleSandbox(): void;
  onKeepPerk(perkId: PerkId): void;
  onKeepLater(): void;
  onOpenReset(): void;
  onCloseReset(): void;
  onConfirmReset(): void;
  onOpenRepo(): void;
  onOpenUnlocks(): void;
  onCloseUnlocks(): void;
  onOpenScores(): void;
  onCloseScores(): void;
  onOpenPerkMenu(): void;
  onClosePerkMenu(): void;
  onResume(): void;
  onRestart(): void;
  onReturnTitle(): void;
  onContinueEndless(): void;
  onSelectPerk(idx: number): void;
  onSelectWeaponSlot(idx: number): void;
  onDropWeapon(): void;
  onToggleTouch(): void;
  onCycleCrt(): void;
  onToggleBot(): void;
  onToggleAutoFire(): void;
  onToggleMute(): void;
  onToggleAvatar(): void;
  onSfxVolume(v: number): void;
  onMusicVolume(v: number): void;
}

export class HudController {
  private readonly hudEl: HTMLElement;
  private readonly titleEl: HTMLElement;
  private readonly perkEl: HTMLElement;
  private readonly pauseEl: HTMLElement;
  private readonly endEl: HTMLElement;
  private readonly scoresEl: HTMLElement;
  private readonly scoresListEl: HTMLElement;
  private readonly questEl: HTMLElement;
  private readonly questGridEl: HTMLElement;
  private readonly questSummaryEl: HTMLElement;
  private readonly questSandboxBtn: HTMLButtonElement;
  private readonly unlocksEl: HTMLElement;
  private readonly unlocksGridEl: HTMLElement;
  private readonly keepEl: HTMLElement;
  private readonly keepGridEl: HTMLElement;
  private readonly keepTitleEl: HTMLElement;
  private readonly resetEl: HTMLElement;
  private lastKeepChoice: KeepChoice | null = null;
  private readonly unlocksSummaryEl: HTMLElement;
  private readonly pauseUnlocksEl: HTMLElement;
  private readonly questUnlockBannerEl: HTMLElement;
  private readonly nextQuestBtn: HTMLButtonElement;
  private readonly questSelectBtn: HTMLButtonElement;
  private readonly perkReadyBtn: HTMLButtonElement;
  private readonly audioHintEl: HTMLElement;
  private readonly perkModalTitleEl: HTMLElement;
  private readonly perkModalSubEl: HTMLElement;
  private readonly perkLaterBtn: HTMLButtonElement;
  private readonly newRecordEl: HTMLElement;
  private readonly bannerEl: HTMLElement;

  private readonly hpFill: HTMLElement;
  private readonly shieldFill: HTMLElement;
  private readonly hpText: HTMLElement;
  private readonly xpFill: HTMLElement;
  private readonly levelBadge: HTMLElement;
  private readonly scoreText: HTMLElement;
  private readonly comboText: HTMLElement;
  private readonly sectorText: HTMLElement;
  private readonly sectorSub: HTMLElement;
  private readonly enemyCount: HTMLElement;
  private readonly botBadge: HTMLElement;
  private readonly bossBar: HTMLElement;
  private readonly bossName: HTMLElement;
  private readonly bossFill: HTMLElement;
  private readonly buffsEl: HTMLElement;
  private readonly perksRowEl: HTMLElement;
  private readonly pausePerksEl: HTMLElement;
  private readonly slotsEl: HTMLElement;
  private readonly lbHintEl: HTMLElement;
  private readonly rbHintEl: HTMLElement;
  private readonly dropBtnEl: HTMLButtonElement;
  private readonly perkGrid: HTMLElement;
  private readonly endTitle: HTMLElement;
  private readonly endStats: HTMLElement;
  private readonly endContinueBtn: HTMLButtonElement;
  private readonly takeOverBtn: HTMLButtonElement;
  private readonly crtBtn: HTMLButtonElement;
  private readonly touchBtn: HTMLButtonElement;
  private readonly autoFireBtn: HTMLButtonElement;
  private readonly muteBtn: HTMLButtonElement;
  private readonly titleAvatarBtn: HTMLButtonElement;
  private readonly avatarBtn: HTMLButtonElement;

  private lastPerkSignature = '';
  private lastOwnedPerksSim: GameSim | null = null;
  private lastOwnedPerksKeyCount = -1;
  private lastOwnedPerksTotal = -1;
  private lastPauseUnlocksSignature = '';
  private lastEndSignature = '';
  private lastScreen: ScreenState | null = null;
  private lastBotDemoBadgeText = '';
  private lastTakeOverVisible = false;
  private lastHpPct = -1;
  private lastShPct = -1;
  private lastHpText = '';
  private lastXpPct = -1;
  private lastLvlText = '';
  private lastScoreText = '';
  private lastPerkReadyVisible = false;
  private lastPerkReadyText = '';
  private lastAudioHintVisible = false;
  private lastComboVisible = false;
  private lastComboText = '';
  private lastSectorText = '';
  private lastSectorSub = '';
  private lastEnemyCountText = '';
  private lastBossVisible = false;
  private lastBossName = '';
  private lastBossPct = -1;
  private lastDropBtnText = '';
  private lastPerkModalTitle = '';
  private lastPerkModalSub = '';
  private lastPerkLaterText = '';
  private lastActiveDevice: InputDevice | null = null;
  public menuVersion = 0;

  private readonly buffNodes: Array<{
    el: HTMLSpanElement;
    prefix: string;
    lastText: string;
    visible: boolean;
  }> = [];

  private readonly slotViews: Array<{
    btn: HTMLButtonElement;
    keyEl: HTMLSpanElement;
    tagEl: HTMLSpanElement;
    nameEl: HTMLDivElement;
    ammoBarEl: HTMLDivElement;
    ammoFillEl: HTMLDivElement;
    ammoTextEl: HTMLDivElement;
    emptyEl: HTMLSpanElement;
    lastSig: string;
    lastScale: string;
    lastAmmoText: string;
    lastReloading: boolean;
    lastActive: boolean;
  }> = [];

  private bannerTimer = 0;
  private scoresTab: ScoreMode = 'campaign';
  private questTier: 1 | 2 | 3 = 1;
  private unlocksTab: 'weapons' | 'perks' = 'weapons';
  private lastQuestResult: QuestClearResult | null = null;
  private isNewBest = false;
  private botAssisted = false;

  constructor(
    private readonly cb: HudCallbacks,
    private readonly highScores?: HighScoreStore,
    private readonly progression?: ProgressionStore
  ) {
    this.hudEl = document.getElementById('hud')!;
    this.titleEl = document.getElementById('title-screen')!;
    this.perkEl = document.getElementById('perk-screen')!;
    this.pauseEl = document.getElementById('pause-screen')!;
    this.endEl = document.getElementById('end-screen')!;
    this.scoresEl = document.getElementById('scores-screen')!;
    this.scoresListEl = document.getElementById('scores-list')!;
    this.questEl = document.getElementById('quest-screen')!;
    this.questGridEl = document.getElementById('quest-grid')!;
    this.questSummaryEl = document.getElementById('quest-progress-summary')!;
    this.questSandboxBtn = document.getElementById('btn-quest-sandbox') as HTMLButtonElement;
    this.unlocksEl = document.getElementById('unlocks-screen')!;
    this.unlocksGridEl = document.getElementById('unlocks-grid')!;
    this.keepEl = document.getElementById('keep-screen')!;
    this.keepGridEl = document.getElementById('keep-grid')!;
    this.keepTitleEl = document.getElementById('keep-title')!;
    this.resetEl = document.getElementById('reset-screen')!;
    this.unlocksSummaryEl = document.getElementById('unlocks-summary')!;
    this.pauseUnlocksEl = document.getElementById('pause-unlocks')!;
    this.questUnlockBannerEl = document.getElementById('quest-unlock-banner')!;
    this.nextQuestBtn = document.getElementById('btn-next-quest') as HTMLButtonElement;
    this.questSelectBtn = document.getElementById('btn-quest-select') as HTMLButtonElement;
    this.perkReadyBtn = document.getElementById('btn-perk-ready') as HTMLButtonElement;
    this.audioHintEl = document.getElementById('audio-hint')!;
    this.perkModalTitleEl = document.getElementById('perk-modal-title')!;
    this.perkModalSubEl = document.getElementById('perk-modal-sub')!;
    this.perkLaterBtn = document.getElementById('btn-perk-later') as HTMLButtonElement;
    this.newRecordEl = document.getElementById('new-record-badge')!;
    this.bannerEl = document.getElementById('wave-banner')!;

    this.hpFill = document.getElementById('hp-fill')!;
    this.shieldFill = document.getElementById('shield-fill')!;
    this.hpText = document.getElementById('hp-text')!;
    this.xpFill = document.getElementById('xp-fill')!;
    this.levelBadge = document.getElementById('lvl-badge')!;
    this.scoreText = document.getElementById('score-text')!;
    this.comboText = document.getElementById('combo-text')!;
    this.sectorText = document.getElementById('sector-text')!;
    this.sectorSub = document.getElementById('sector-sub')!;
    this.enemyCount = document.getElementById('enemy-count')!;
    this.botBadge = document.getElementById('bot-badge')!;
    this.bossBar = document.getElementById('boss-bar')!;
    this.bossName = document.getElementById('boss-name')!;
    this.bossFill = document.getElementById('boss-fill')!;
    this.buffsEl = document.getElementById('buffs-row')!;
    this.perksRowEl = document.getElementById('perks-row')!;
    this.pausePerksEl = document.getElementById('pause-perks')!;
    this.slotsEl = document.getElementById('weapon-slots')!;
    this.lbHintEl = document.getElementById('lb-hint')!;
    this.rbHintEl = document.getElementById('rb-hint')!;
    this.dropBtnEl = document.getElementById('btn-hud-drop') as HTMLButtonElement;
    this.perkGrid = document.getElementById('perk-grid')!;
    this.endTitle = document.getElementById('end-title')!;
    this.endStats = document.getElementById('end-stats')!;
    this.endContinueBtn = document.getElementById('btn-endless-continue') as HTMLButtonElement;
    this.takeOverBtn = document.getElementById('btn-take-over') as HTMLButtonElement;
    this.crtBtn = document.getElementById('btn-crt') as HTMLButtonElement;
    this.touchBtn = document.getElementById('btn-touch') as HTMLButtonElement;
    this.autoFireBtn = document.getElementById('btn-autofire') as HTMLButtonElement;
    this.muteBtn = document.getElementById('btn-mute') as HTMLButtonElement;
    this.titleAvatarBtn = document.getElementById('btn-title-avatar') as HTMLButtonElement;
    this.avatarBtn = document.getElementById('btn-avatar') as HTMLButtonElement;

    this.initPersistentBuffs();
    this.initPersistentWeaponSlots();
    this.bindButtons();
  }

  private initPersistentBuffs(): void {
    const defs: Array<{ cls: string; prefix: string }> = [
      { cls: 'buff gold hidden', prefix: 'OVERDRIVE' },
      { cls: 'buff fire hidden', prefix: 'FIRE AMMO' },
      { cls: 'buff purple hidden', prefix: '2X XP' },
      { cls: 'buff cyan hidden', prefix: 'HOT SWAP' },
      { cls: 'buff green hidden', prefix: 'SHEPHERD' },
      { cls: 'buff purple hidden', prefix: 'REFLEX' },
      { cls: 'buff cyan hidden', prefix: 'FREEZE' },
      { cls: 'buff gold hidden', prefix: 'ENERGIZER' },
      { cls: 'buff fire hidden', prefix: 'DEATH CLOCK' },
      { cls: 'buff fire hidden', prefix: 'LOVE POTION' },
      { cls: 'buff cyan hidden', prefix: '3-WAY SHOT' },
      { cls: 'buff cyan hidden', prefix: 'BUDDY DROID' },
    ];
    this.buffsEl.innerHTML = '';
    for (const d of defs) {
      const el = document.createElement('span');
      el.className = d.cls;
      this.buffsEl.appendChild(el);
      this.buffNodes.push({ el, prefix: d.prefix, lastText: '', visible: false });
    }
  }

  private initPersistentWeaponSlots(): void {
    this.slotsEl.innerHTML = '';
    for (let i = 0; i < MAX_SLOTS; i++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'w-slot empty';
      btn.dataset.slot = String(i);

      const top = document.createElement('div');
      top.className = 'w-top';
      const keyEl = document.createElement('span');
      keyEl.className = 'w-key';
      const tagEl = document.createElement('span');
      tagEl.className = 'w-tag hidden';
      top.appendChild(keyEl);
      top.appendChild(tagEl);

      const emptyEl = document.createElement('span');
      emptyEl.className = 'w-empty';
      emptyEl.textContent = 'EMPTY';

      const nameEl = document.createElement('div');
      nameEl.className = 'w-name hidden';

      const ammoBarEl = document.createElement('div');
      ammoBarEl.className = 'w-ammo-bar hidden';
      const ammoFillEl = document.createElement('div');
      ammoFillEl.className = 'w-ammo-fill';
      ammoBarEl.appendChild(ammoFillEl);

      const ammoTextEl = document.createElement('div');
      ammoTextEl.className = 'w-ammo-text hidden';

      btn.appendChild(top);
      btn.appendChild(emptyEl);
      btn.appendChild(nameEl);
      btn.appendChild(ammoBarEl);
      btn.appendChild(ammoTextEl);

      btn.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        this.cb.onSelectWeaponSlot(i);
      });

      this.slotsEl.appendChild(btn);
      this.slotViews.push({
        btn,
        keyEl,
        tagEl,
        nameEl,
        ammoBarEl,
        ammoFillEl,
        ammoTextEl,
        emptyEl,
        lastSig: '',
        lastScale: '',
        lastAmmoText: '',
        lastReloading: false,
        lastActive: false,
      });
    }
  }

  private bindButtons(): void {
    document.getElementById('btn-play-quests')?.addEventListener('click', () => this.cb.onOpenQuests());
    document.getElementById('btn-play-campaign')?.addEventListener('click', () => this.cb.onStartGame('campaign'));
    document.getElementById('btn-play-survival')?.addEventListener('click', () => this.cb.onStartGame('survival'));
    document.getElementById('btn-high-scores')?.addEventListener('click', () => this.cb.onOpenScores());
    document.getElementById('btn-end-scores')?.addEventListener('click', () => this.cb.onOpenScores());
    document.getElementById('btn-scores-back')?.addEventListener('click', () => this.cb.onCloseScores());
    document.getElementById('btn-quest-back')?.addEventListener('click', () => this.cb.onCloseQuests());
    document.getElementById('btn-quest-unlocks')?.addEventListener('click', () => this.cb.onOpenUnlocks());
    document.getElementById('btn-pause-unlocks')?.addEventListener('click', () => this.cb.onOpenUnlocks());
    document.getElementById('btn-unlocks-back')?.addEventListener('click', () => this.cb.onCloseUnlocks());
    document.getElementById('tab-unlock-weapons')?.addEventListener('click', () => {
      this.unlocksTab = 'weapons';
      this.renderUnlocks();
    });
    document.getElementById('tab-unlock-perks')?.addEventListener('click', () => {
      this.unlocksTab = 'perks';
      this.renderUnlocks();
    });
    this.questSandboxBtn.addEventListener('click', () => this.cb.onToggleSandbox());
    this.nextQuestBtn.addEventListener('click', () => this.cb.onNextQuest());
    document.getElementById('btn-keep-later')?.addEventListener('click', () => this.cb.onKeepLater());
    document.getElementById('btn-github')?.addEventListener('click', () => this.cb.onOpenRepo());
    document.getElementById('btn-quest-reset')?.addEventListener('click', () => this.cb.onOpenReset());
    document.getElementById('btn-reset-no-1')?.addEventListener('click', () => this.cb.onCloseReset());
    document.getElementById('btn-reset-yes-1')?.addEventListener('click', () => this.showResetStep(2));
    document.getElementById('btn-reset-no-2')?.addEventListener('click', () => this.cb.onCloseReset());
    document.getElementById('btn-reset-yes-2')?.addEventListener('click', () => this.cb.onConfirmReset());
    this.questSelectBtn.addEventListener('click', () => this.cb.onOpenQuests());
    this.perkReadyBtn.addEventListener('click', () => this.cb.onOpenPerkMenu());
    this.perkLaterBtn.addEventListener('click', () => this.cb.onClosePerkMenu());
    document.getElementById('btn-watch-bot')?.addEventListener('click', () => this.cb.onWatchBot());
    ([1, 2, 3] as const).forEach((t) => {
      document.getElementById(`tab-tier-${t}`)?.addEventListener('click', () => {
        this.questTier = t;
        this.renderQuests();
      });
    });
    (['campaign', 'survival'] as const).forEach((m) => {
      document.getElementById(`tab-${m}`)?.addEventListener('click', () => {
        this.scoresTab = m;
        this.renderScores();
      });
    });
    document.getElementById('btn-resume')?.addEventListener('click', () => this.cb.onResume());
    document.getElementById('btn-restart')?.addEventListener('click', () => this.cb.onRestart());
    document.getElementById('btn-title')?.addEventListener('click', () => this.cb.onReturnTitle());
    document.getElementById('btn-end-restart')?.addEventListener('click', () => this.cb.onRestart());
    document.getElementById('btn-end-title')?.addEventListener('click', () => this.cb.onReturnTitle());
    this.endContinueBtn.addEventListener('click', () => this.cb.onContinueEndless());
    document.getElementById('btn-hud-pause')?.addEventListener('click', () => this.cb.onResume());
    document.getElementById('btn-hud-bot')?.addEventListener('click', () => this.cb.onToggleBot());
    this.takeOverBtn.addEventListener('click', () => this.cb.onToggleBot());
    document.getElementById('btn-hud-drop')?.addEventListener('click', () => this.cb.onDropWeapon());

    this.crtBtn.addEventListener('click', () => this.cb.onCycleCrt());
    this.touchBtn.addEventListener('click', () => this.cb.onToggleTouch());
    this.autoFireBtn.addEventListener('click', () => this.cb.onToggleAutoFire());
    this.muteBtn.addEventListener('click', () => this.cb.onToggleMute());
    this.titleAvatarBtn.addEventListener('click', () => this.cb.onToggleAvatar());
    this.avatarBtn.addEventListener('click', () => this.cb.onToggleAvatar());

    const sfxSlider = document.getElementById('slider-sfx') as HTMLInputElement | null;
    sfxSlider?.addEventListener('input', () => this.cb.onSfxVolume(Number(sfxSlider.value) / 100));
    const musicSlider = document.getElementById('slider-music') as HTMLInputElement | null;
    musicSlider?.addEventListener('input', () => this.cb.onMusicVolume(Number(musicSlider.value) / 100));
  }

  public showBanner(title: string, subtitle: string, duration = 2.4, isBoss = false): void {
    this.bannerEl.innerHTML = `<div class="banner-title ${isBoss ? 'boss' : ''}">${title}</div><div class="banner-sub">${subtitle}</div>`;
    this.bannerEl.classList.remove('hidden');
    this.bannerTimer = duration;
  }

  public updateSettingsLabels(
    crtMode: CrtMode,
    touchOn: boolean,
    autoFire: boolean,
    muted: boolean,
    avatar: PlayerAvatar = 'soldier'
  ): void {
    const crtName = crtMode === 2 ? 'CRT Arcade' : crtMode === 1 ? 'Sharp + Bloom' : 'Raw Pixels';
    const isLlama = avatar === 'llama';
    this.crtBtn.textContent = `Display: ${crtName}`;
    this.touchBtn.textContent = `Touch Controls: ${touchOn ? 'ON' : 'OFF'}`;
    this.autoFireBtn.textContent = `Gamepad Auto-Fire: ${autoFire ? 'ON' : 'OFF'}`;
    this.muteBtn.textContent = `Audio: ${muted ? 'MUTED' : 'ON'}`;
    this.titleAvatarBtn.textContent = isLlama ? 'HERO: CYBER-LLAMA' : 'HERO: SOLDIER';
    this.avatarBtn.textContent = isLlama ? 'Hero: Cyber-Llama' : 'Hero: Soldier';
  }

  public setRunResult(result: RunResult): void {
    this.isNewBest = result.isNewBest;
    this.lastQuestResult = result.questResult;
    this.botAssisted = result.botAssisted;
  }

  public showResetStep(step: 1 | 2): void {
    document.getElementById('reset-step-1')?.classList.toggle('hidden', step !== 1);
    document.getElementById('reset-step-2')?.classList.toggle('hidden', step !== 2);
    this.menuVersion++;
  }

  /** Draws the 'keep' screen once for each new choice. */
  public renderKeepChoice(choice: KeepChoice | null): void {
    if (choice === this.lastKeepChoice) return;
    this.lastKeepChoice = choice;
    if (!choice) return;
    this.keepTitleEl.textContent = `QUEST ${choice.questId}: KEEP ONE PERK`;
    const shownAt = performance.now();
    this.renderPerkCards(this.keepGridEl, choice.options, 'kbm', (idx) => {
      // A quest can end mid-click, and this choice is permanent
      if (performance.now() - shownAt >= KEEP_LOCK_MS) this.cb.onKeepPerk(choice.options[idx]!);
    });
  }

  public setQuestTier(tier: 1 | 2 | 3): void {
    this.questTier = tier;
    this.renderQuests();
  }

  public renderQuests(): void {
    for (let t = 1; t <= QUEST_TIERS; t++) {
      document.getElementById(`tab-tier-${t}`)?.classList.toggle('active', t === this.questTier);
    }
    const store = this.progression;
    if (!store) {
      this.questGridEl.innerHTML = '';
      return;
    }
    const stats = store.getStats();
    this.questSummaryEl.textContent = `${stats.questsDone} / ${stats.totalQuests} QUESTS · ${stats.weapons} / ${stats.totalWeapons} WEAPONS · ${stats.perks} / ${stats.totalPerks} PERKS`;
    this.questSandboxBtn.textContent = `SANDBOX UNLOCK: ${store.isSandboxUnlockAll() ? 'ON' : 'OFF'}`;

    const list = QUESTS.filter((q) => q.major === this.questTier);
    this.questGridEl.innerHTML = list
      .map((q) => {
        const unlocked = store.isQuestUnlocked(q.id);
        const best = store.getBestTime(q.id);
        const cleared = store.isQuestCleared(q.id);
        const kept = store.getKeptPerk(q.id);
        const keptHtml = kept ? `<div class="quest-kept">♥ KEPT: ${PERK_DEFS[kept].name}</div>` : '';
        const rewardName = q.unlockWeapon
          ? WEAPON_DEFS[q.unlockWeapon].shortName
          : q.unlockPerk
            ? PERK_DEFS[q.unlockPerk].name
            : '';
        const rewardColor = q.unlockWeapon
          ? WEAPON_DEFS[q.unlockWeapon].color
          : q.unlockPerk
            ? PERK_DEFS[q.unlockPerk].color
            : '#22f3ff';
        const rewardLabel = q.unlockWeapon ? `★ GUN: ${rewardName}` : `★ PERK: ${rewardName}`;
        const bonusParts: string[] = [];
        if (q.unlockBonusWeapon) bonusParts.push(WEAPON_DEFS[q.unlockBonusWeapon].shortName);
        if (q.unlockBonusPerk) bonusParts.push(PERK_DEFS[q.unlockBonusPerk].name);
        const bonusLabel = bonusParts.length > 0 ? ` + ${bonusParts.join(' + ')}` : '';
        const statusHtml = cleared
          ? `<span class="quest-time">✓ ${best !== null ? formatTime(best) : 'CLEARED'}</span>`
          : unlocked
            ? `<span class="quest-num">READY</span>`
            : `<span class="quest-lock">LOCKED</span>`;
        return `
          <button type="button" id="quest-card-${q.major}-${q.minor}" class="quest-card ${cleared ? 'cleared' : ''} ${unlocked ? '' : 'locked'}" data-quest-id="${q.id}" style="--rcol:${rewardColor}" ${unlocked ? '' : 'disabled'}>
            <div class="quest-card-top">
              <span class="quest-num">${q.id}</span>
              ${statusHtml}
            </div>
            <div class="quest-name">${q.title}</div>
            <div class="quest-reward">${rewardLabel}${bonusLabel}</div>
            ${keptHtml}
          </button>
        `;
      })
      .join('');

    this.questGridEl.querySelectorAll<HTMLButtonElement>('[data-quest-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.questId;
        if (id) this.cb.onStartQuest(id);
      });
    });
    this.menuVersion++;
  }

  public renderUnlocks(): void {
    document.getElementById('tab-unlock-weapons')?.classList.toggle('active', this.unlocksTab === 'weapons');
    document.getElementById('tab-unlock-perks')?.classList.toggle('active', this.unlocksTab === 'perks');
    const store = this.progression;
    if (!store) {
      this.unlocksGridEl.innerHTML = '';
      return;
    }
    const stats = store.getStats();
    const sandbox = store.isSandboxUnlockAll();
    this.unlocksSummaryEl.textContent = `${stats.weapons} / ${stats.totalWeapons} WEAPONS · ${stats.perks} / ${stats.totalPerks} PERKS${sandbox ? ' · SANDBOX ON' : ''}`;

    const unlockedWeapons = store.getUnlockedWeapons();
    const unlockedPerks = store.getUnlockedPerks();

    if (this.unlocksTab === 'weapons') {
      this.unlocksGridEl.innerHTML = ALL_WEAPON_IDS.map((id) => {
        const def = WEAPON_DEFS[id];
        const unlocked = unlockedWeapons.has(id);
        const quest = getUnlockQuestForWeapon(id);
        const source = unlocked
          ? quest
            ? `UNLOCKED · QUEST ${quest.id}`
            : 'STARTER'
          : quest
            ? `CLEAR QUEST ${quest.id}: ${quest.title.toUpperCase()}`
            : 'LOCKED';
        const dtDef = DAMAGE_TYPE_DEFS[def.damageType];
        return `
          <div class="unlock-card ${unlocked ? '' : 'locked'}" style="--ucol:${def.color}">
            <div class="unlock-top">
              <span class="unlock-status">${unlocked ? '✓ UNLOCKED' : 'LOCKED'}</span>
              <span class="unlock-tag" style="color:${dtDef.color}">${dtDef.shortLabel}</span>
            </div>
            <div class="unlock-name">${def.name}</div>
            <div class="unlock-desc">${def.description}</div>
            <div class="unlock-source">${source}</div>
          </div>
        `;
      }).join('');
    } else {
      this.unlocksGridEl.innerHTML = ALL_PERK_IDS.map((id) => {
        const def = PERK_DEFS[id];
        const unlocked = unlockedPerks.has(id);
        const quest = getUnlockQuestForPerk(id);
        const source = unlocked
          ? quest
            ? `UNLOCKED · QUEST ${quest.id}`
            : 'STARTER'
          : quest
            ? `CLEAR QUEST ${quest.id}: ${quest.title.toUpperCase()}`
            : 'LOCKED';
        return `
          <div class="unlock-card ${unlocked ? '' : 'locked'}" style="--ucol:${def.color}">
            <div class="unlock-top">
              <span class="unlock-status">${unlocked ? '✓ UNLOCKED' : 'LOCKED'}</span>
              <span class="unlock-tag">${def.tag}</span>
            </div>
            <div class="unlock-name">${def.name}</div>
            <div class="unlock-desc">${def.description}</div>
            <div class="unlock-source">${source}</div>
          </div>
        `;
      }).join('');
    }
    this.menuVersion++;
  }

  public setScoresMode(mode: GameMode): void {
    this.scoresTab = mode === 'quest' ? 'campaign' : mode;
    this.renderScores();
  }

  private renderScores(): void {
    (['campaign', 'survival'] as const).forEach((m) => {
      document.getElementById(`tab-${m}`)?.classList.toggle('active', m === this.scoresTab);
    });
    if (!this.highScores) {
      this.scoresListEl.innerHTML = `<div class="scores-empty">No scores recorded yet.</div>`;
      return;
    }
    const list = this.highScores.getModeScores(this.scoresTab);
    if (list.length === 0) {
      this.scoresListEl.innerHTML = `<div class="scores-empty">No ${this.scoresTab.toUpperCase()} runs yet. Play a round!</div>`;
      return;
    }
    this.scoresListEl.innerHTML = list
      .map((entry, idx) => {
        const primary = entry.score.toLocaleString();
        const meta = `Sec ${entry.level} · ${entry.kills} kills · ${entry.date}`;
        return `<div class="score-row"><span class="rank">#${idx + 1}</span><span class="val">${primary}</span><span class="meta">${meta}</span></div>`;
      })
      .join('');
    this.menuVersion++;
  }

  public getActiveOverlayElement(screen: ScreenState): HTMLElement | null {
    switch (screen) {
      case 'title':
        return this.titleEl;
      case 'perk':
        return this.perkEl;
      case 'paused':
        return this.pauseEl;
      case 'scores':
        return this.scoresEl;
      case 'quests':
        return this.questEl;
      case 'unlocks':
        return this.unlocksEl;
      case 'keep':
        return this.keepEl;
      case 'reset':
        return this.resetEl;
      case 'victory':
      case 'game_over':
        return this.endEl;
      default:
        return null;
    }
  }

  public update(
    sim: GameSim,
    screen: ScreenState,
    botDemoActive: boolean,
    dt: number,
    activeDevice: InputDevice = 'kbm',
    audioLocked = false
  ): void {
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.bannerEl.classList.add('hidden');
    }

    if (screen !== this.lastScreen) {
      this.lastScreen = screen;
      this.titleEl.classList.toggle('hidden', screen !== 'title');
      this.hudEl.classList.toggle(
        'hidden',
        screen === 'title' ||
          screen === 'scores' ||
          screen === 'quests' ||
          screen === 'unlocks' ||
          screen === 'keep' ||
          screen === 'reset'
      );
      this.perkEl.classList.toggle('hidden', screen !== 'perk');
      this.pauseEl.classList.toggle('hidden', screen !== 'paused');
      this.scoresEl.classList.toggle('hidden', screen !== 'scores');
      this.questEl.classList.toggle('hidden', screen !== 'quests');
      this.unlocksEl.classList.toggle('hidden', screen !== 'unlocks');
      this.keepEl.classList.toggle('hidden', screen !== 'keep');
      this.resetEl.classList.toggle('hidden', screen !== 'reset');
      this.endEl.classList.toggle('hidden', screen !== 'victory' && screen !== 'game_over');
      this.botBadge.classList.toggle('hidden', !botDemoActive);
      this.menuVersion++;
      if (screen !== 'victory' && screen !== 'game_over') {
        this.lastEndSignature = '';
      }
    }

    this.botBadge.classList.toggle('hidden', !botDemoActive);
    if (botDemoActive) {
      const badgeTxt =
        activeDevice === 'gamepad'
          ? 'BOT DEMO · [START] MENU'
          : activeDevice === 'touch'
            ? 'BOT DEMO · TAP ❚❚ MENU'
            : 'BOT DEMO · [ESC] MENU · [F8] TAKE OVER';
      if (badgeTxt !== this.lastBotDemoBadgeText) {
        this.lastBotDemoBadgeText = badgeTxt;
        this.botBadge.textContent = badgeTxt;
      }
    }
    const takeOverVisible = screen === 'paused' && botDemoActive;
    if (takeOverVisible !== this.lastTakeOverVisible) {
      this.lastTakeOverVisible = takeOverVisible;
      this.takeOverBtn.classList.toggle('hidden', !takeOverVisible);
      this.menuVersion++;
    }

    const p = sim.player;
    const hpPct = Math.round(Math.max(0, Math.min(100, (p.hp / Math.max(1, p.maxHp)) * 100)) * 2) / 2;
    if (hpPct !== this.lastHpPct) {
      this.lastHpPct = hpPct;
      this.hpFill.style.width = `${hpPct}%`;
    }
    const shPct = Math.round(Math.max(0, Math.min(100, (p.shield / Math.max(1, p.maxShield)) * 100)) * 2) / 2;
    if (shPct !== this.lastShPct) {
      this.lastShPct = shPct;
      this.shieldFill.style.width = `${shPct}%`;
    }
    const hpText = `${Math.ceil(p.hp)}/${p.maxHp}${p.shield > 0 ? ` +${Math.ceil(p.shield)}` : ''}`;
    if (hpText !== this.lastHpText) {
      this.lastHpText = hpText;
      this.hpText.textContent = hpText;
    }

    const xpPct = Math.round(Math.max(0, Math.min(100, (p.xp / Math.max(1, p.nextXp)) * 100)) * 2) / 2;
    if (xpPct !== this.lastXpPct) {
      this.lastXpPct = xpPct;
      this.xpFill.style.width = `${xpPct}%`;
    }
    const lvlText = `LV ${p.xpLevel}`;
    if (lvlText !== this.lastLvlText) {
      this.lastLvlText = lvlText;
      this.levelBadge.textContent = lvlText;
    }

    const scoreText =
      sim.mode === 'quest' ? formatTime(sim.levelTime) : p.score.toLocaleString();
    if (scoreText !== this.lastScoreText) {
      this.lastScoreText = scoreText;
      this.scoreText.textContent = scoreText;
    }

    // Non-blocking Crimsonland-style banked perk badge
    const showPerkReady = screen === 'playing' && !sim.perksDisabled && p.pendingPerks > 0;
    if (showPerkReady !== this.lastPerkReadyVisible) {
      this.lastPerkReadyVisible = showPerkReady;
      this.perkReadyBtn.classList.toggle('hidden', !showPerkReady);
    }
    if (showPerkReady) {
      const count = p.pendingPerks;
      const readyTxt =
        activeDevice === 'gamepad'
          ? count > 1
            ? `★ ${count} PERKS READY · [SELECT]`
            : '★ YOU HAVE A PERK · [SELECT]'
          : activeDevice === 'touch'
            ? count > 1
              ? `★ TAP: ${count} PERKS`
              : '★ TAP FOR PERK'
            : count > 1
              ? `★ ${count} PERKS READY · [TAB]`
              : '★ YOU HAVE A PERK · [TAB]';
      if (readyTxt !== this.lastPerkReadyText) {
        this.lastPerkReadyText = readyTxt;
        this.perkReadyBtn.textContent = readyTxt;
      }
    }

    // Gamepad-only audio unlock hint (browsers require keyboard/pointer gesture)
    const showAudioHint = screen === 'playing' && activeDevice === 'gamepad' && audioLocked;
    if (showAudioHint !== this.lastAudioHintVisible) {
      this.lastAudioHintVisible = showAudioHint;
      this.audioHintEl.classList.toggle('hidden', !showAudioHint);
    }

    const comboVisible = p.rescueCombo > 1 && p.rescueComboTimer > 0;
    if (comboVisible !== this.lastComboVisible) {
      this.lastComboVisible = comboVisible;
      this.comboText.classList.toggle('hidden', !comboVisible);
    }
    if (comboVisible) {
      const comboTxt = `RESCUE x${p.rescueCombo}`;
      if (comboTxt !== this.lastComboText) {
        this.lastComboText = comboTxt;
        this.comboText.textContent = comboTxt;
      }
    }

    let sectorText: string;
    let sectorSub: string;
    let enemyCountText: string;
    if (sim.mode === 'survival') {
      sectorText = 'SURVIVAL';
      sectorSub = `LV ${p.xpLevel} · ${formatTime(sim.time)}`;
      enemyCountText = `${sim.enemies.length} HOSTILES`;
    } else if (sim.mode === 'quest' && sim.questDef) {
      sectorText = `QUEST ${sim.questDef.id}`;
      sectorSub = sim.questDef.title;
      let pending = sim.enemies.length;
      for (let i = 0; i < sim.spawns.length; i++) {
        const s = sim.spawns[i]!;
        if (s.count > s.spawned) pending += s.count - s.spawned;
      }
      enemyCountText = `${pending} HOSTILES`;
    } else {
      sectorText =
        sim.levelNumber <= CAMPAIGN_LEVELS
          ? `SECTOR ${sim.levelNumber} / ${CAMPAIGN_LEVELS}`
          : `OVERDRIVE ${sim.levelNumber}`;
      sectorSub = sim.levelDef.name;
      let pending = sim.enemies.length;
      for (let i = 0; i < sim.spawns.length; i++) {
        const s = sim.spawns[i]!;
        if (s.count > s.spawned) pending += s.count - s.spawned;
      }
      enemyCountText = `${pending} HOSTILES`;
    }
    if (sectorText !== this.lastSectorText) {
      this.lastSectorText = sectorText;
      this.sectorText.textContent = sectorText;
    }
    if (sectorSub !== this.lastSectorSub) {
      this.lastSectorSub = sectorSub;
      this.sectorSub.textContent = sectorSub;
    }
    if (enemyCountText !== this.lastEnemyCountText) {
      this.lastEnemyCountText = enemyCountText;
      this.enemyCount.textContent = enemyCountText;
    }

    // Boss HP bar
    const boss = sim.getActiveBoss();
    const bossVisible = boss !== null;
    if (bossVisible !== this.lastBossVisible) {
      this.lastBossVisible = bossVisible;
      this.bossBar.classList.toggle('hidden', !bossVisible);
    }
    if (boss) {
      let bossCount = 0;
      for (let i = 0; i < sim.enemies.length; i++) {
        if (sim.enemies[i]!.tags.includes('boss')) bossCount++;
      }
      const bName =
        bossCount > 1
          ? `${ENEMY_DEFS[boss.type].name} (×${bossCount})`
          : ENEMY_DEFS[boss.type].name;
      if (bName !== this.lastBossName) {
        this.lastBossName = bName;
        this.bossName.textContent = bName;
      }
      const bPct = Math.round(Math.max(0, (boss.hp / Math.max(1, boss.maxHp)) * 100) * 2) / 2;
      if (bPct !== this.lastBossPct) {
        this.lastBossPct = bPct;
        this.bossFill.style.width = `${bPct}%`;
      }
    }

    // Active buffs row (persistent nodes — zero innerHTML rebuilds per frame!)
    this.updateBuffNode(0, p.overdriveTimer);
    this.updateBuffNode(1, p.fireBulletsTimer);
    this.updateBuffNode(2, p.doubleXpTimer);
    this.updateBuffNode(3, p.hotSwapTimer);
    this.updateBuffNode(4, p.shepherdTimer);
    this.updateBuffNode(5, p.reflexBoostTimer);
    this.updateBuffNode(6, p.freezeTimer);
    this.updateBuffNode(7, p.energizerTimer);
    this.updateBuffNode(8, p.deathClockTimer);
    this.updateBuffNode(9, p.lovePotionTimer);
    this.updateBuffNode(10, p.threeWayTimer);
    this.updateBuffNode(11, p.buddyDroidTimer);

    // Owned perks chips (on HUD + inside Pause menu)
    this.renderOwnedPerks(sim);
    if (screen === 'paused') {
      this.renderPauseUnlocks();
    }

    // Input-aware weapon rack hints & drop button
    if (activeDevice !== this.lastActiveDevice) {
      this.lastActiveDevice = activeDevice;
      this.lbHintEl.classList.toggle('hidden', activeDevice !== 'gamepad');
      this.rbHintEl.classList.toggle('hidden', activeDevice !== 'gamepad');
    }
    const dropTxt =
      activeDevice === 'gamepad' ? '[B] DROP' : activeDevice === 'touch' ? 'DROP' : '[G] DROP';
    if (dropTxt !== this.lastDropBtnText) {
      this.lastDropBtnText = dropTxt;
      this.dropBtnEl.textContent = dropTxt;
    }

    // 3-slot weapon rack (persistent DOM nodes)
    this.renderWeaponSlots(sim, activeDevice);

    // Perk cards when awaiting choice
    if (screen === 'perk') {
      const mTitle = p.pendingPerks > 1 ? `CHOOSE A PERK (${p.pendingPerks} BANKED)` : 'CHOOSE A PERK';
      if (mTitle !== this.lastPerkModalTitle) {
        this.lastPerkModalTitle = mTitle;
        this.perkModalTitleEl.textContent = mTitle;
      }
      const mSub =
        activeDevice === 'gamepad'
          ? 'Pick now or press [B] / [START] to save for later'
          : 'Pick now or press ESC to save for later';
      if (mSub !== this.lastPerkModalSub) {
        this.lastPerkModalSub = mSub;
        this.perkModalSubEl.textContent = mSub;
      }
      const laterTxt = activeDevice === 'gamepad' ? 'SAVE FOR LATER [B]' : 'SAVE FOR LATER [ESC]';
      if (laterTxt !== this.lastPerkLaterText) {
        this.lastPerkLaterText = laterTxt;
        this.perkLaterBtn.textContent = laterTxt;
      }
      const sig = `${p.perkChoices.join(',')}|${activeDevice}`;
      if (sig !== this.lastPerkSignature) {
        this.lastPerkSignature = sig;
        this.renderPerkCards(this.perkGrid, p.perkChoices, activeDevice, (idx) => this.cb.onSelectPerk(idx));
      }
    } else {
      this.lastPerkSignature = '';
    }

    // End summary screen (rendered once on entry, not every frame!)
    if (screen === 'victory' || screen === 'game_over') {
      const t = sim.telemetry;
      const endSig = `${screen}|${sim.mode}|${sim.questDef?.id ?? ''}|${t.score}|${t.kills}|${this.isNewBest}|${this.lastQuestResult?.nextQuestId ?? ''}|${this.botAssisted}`;
      if (endSig !== this.lastEndSignature) {
        this.lastEndSignature = endSig;
        const isQuest = sim.mode === 'quest' && sim.questDef !== null;
        if (isQuest && sim.questDef) {
          this.endTitle.textContent =
            screen === 'victory'
              ? `QUEST ${sim.questDef.id} CLEARED!`
              : `QUEST ${sim.questDef.id} FAILED`;
        } else {
          this.endTitle.textContent =
            screen === 'victory'
              ? sim.mode === 'campaign'
                ? 'ALL 30 SECTORS SECURED!'
                : 'SECTOR SECURED!'
              : 'SIGNAL LOST';
        }
        this.endTitle.className = `end-title ${screen === 'victory' ? 'win' : 'lose'}`;
        this.endContinueBtn.classList.toggle('hidden', screen !== 'victory' || sim.mode !== 'campaign');
        this.nextQuestBtn.classList.toggle(
          'hidden',
          !(isQuest && screen === 'victory' && Boolean(this.lastQuestResult?.nextQuestId))
        );
        this.questSelectBtn.classList.toggle('hidden', !isQuest);
        this.newRecordEl.classList.toggle('hidden', !this.isNewBest);

        let unlockMsg = '';
        if (this.botAssisted) {
          unlockMsg = 'BOT-ASSISTED RUN · NOT RECORDED';
        } else if (isQuest && screen === 'victory' && sim.questDef) {
          const res = this.lastQuestResult;
          const parts: string[] = [];
          if (res?.newlyUnlockedWeapon) {
            parts.push(`WEAPON: ${WEAPON_DEFS[res.newlyUnlockedWeapon].name.toUpperCase()}`);
          }
          if (res?.newlyUnlockedBonusWeapon) {
            parts.push(`WEAPON: ${WEAPON_DEFS[res.newlyUnlockedBonusWeapon].name.toUpperCase()}`);
          }
          if (res?.newlyUnlockedPerk) {
            parts.push(`PERK: ${PERK_DEFS[res.newlyUnlockedPerk].name.toUpperCase()}`);
          }
          if (res?.newlyUnlockedBonusPerk) {
            parts.push(`PERK: ${PERK_DEFS[res.newlyUnlockedBonusPerk].name.toUpperCase()}`);
          }
          if (parts.length > 0) {
            unlockMsg = `UNLOCKED ${parts.join(' + ')}!`;
          } else if (sim.questDef.unlockWeapon) {
            unlockMsg = `REWARD OWNED: ${WEAPON_DEFS[sim.questDef.unlockWeapon].name.toUpperCase()}`;
          } else if (sim.questDef.unlockPerk) {
            unlockMsg = `REWARD OWNED: ${PERK_DEFS[sim.questDef.unlockPerk].name.toUpperCase()}`;
          }
        }
        this.questUnlockBannerEl.classList.toggle('hidden', !unlockMsg);
        this.questUnlockBannerEl.textContent = unlockMsg;

        let topPerkCount = 0;
        for (const k in t.perksPicked) {
          topPerkCount += t.perksPicked[k as PerkId] ?? 0;
        }
        if (isQuest) {
          const finalTime = t.questFinalTime ?? t.duration;
          const bonus = t.questTimeBonus ?? 0;
          this.endStats.innerHTML = `
            <div class="stat-box"><span>FINAL TIME</span><strong>${formatTime(finalTime)}</strong></div>
            <div class="stat-box"><span>TIME BONUS</span><strong>-${bonus.toFixed(1)}s</strong></div>
            <div class="stat-box"><span>KILLS</span><strong>${t.kills}</strong></div>
            <div class="stat-box"><span>RESCUES</span><strong>${t.rescues}</strong></div>
            <div class="stat-box"><span>SCORE</span><strong>${t.score.toLocaleString()}</strong></div>
            <div class="stat-box"><span>PERKS</span><strong>${topPerkCount}</strong></div>
          `;
        } else {
          this.endStats.innerHTML = `
            <div class="stat-box"><span>SCORE</span><strong>${t.score.toLocaleString()}</strong></div>
            <div class="stat-box"><span>SECTOR</span><strong>${t.maxLevel}</strong></div>
            <div class="stat-box"><span>KILLS</span><strong>${t.kills}</strong></div>
            <div class="stat-box"><span>RESCUES</span><strong>${t.rescues}</strong></div>
            <div class="stat-box"><span>COMBOS</span><strong>${t.combos}</strong></div>
            <div class="stat-box"><span>PERKS</span><strong>${topPerkCount}</strong></div>
          `;
        }
        this.menuVersion++;
      }
    }
  }

  private updateBuffNode(idx: number, timer: number): void {
    const node = this.buffNodes[idx]!;
    const vis = timer > 0;
    if (vis !== node.visible) {
      node.visible = vis;
      node.el.classList.toggle('hidden', !vis);
    }
    if (vis) {
      const txt = `${node.prefix} ${timer.toFixed(1)}s`;
      if (txt !== node.lastText) {
        node.lastText = txt;
        node.el.textContent = txt;
      }
    }
  }

  private renderPauseUnlocks(): void {
    const store = this.progression;
    if (!store) {
      this.pauseUnlocksEl.classList.add('hidden');
      return;
    }
    const unlockedWeapons = store.getUnlockedWeapons();
    const stats = store.getStats();
    const sig = `${[...unlockedWeapons].join(',')}|${stats.perks}|${store.isSandboxUnlockAll()}`;
    if (sig === this.lastPauseUnlocksSignature) return;
    this.lastPauseUnlocksSignature = sig;

    const pills = ALL_WEAPON_IDS.filter((id) => unlockedWeapons.has(id))
      .map((id) => {
        const def = WEAPON_DEFS[id];
        return `<span class="perk-pill" style="--pcol:${def.color}" title="${def.description}">${def.shortName}</span>`;
      })
      .join('');

    this.pauseUnlocksEl.classList.remove('hidden');
    this.pauseUnlocksEl.innerHTML = `
      <div class="pause-perks-title">UNLOCKED: ${stats.weapons}/${stats.totalWeapons} GUNS · ${stats.perks}/${stats.totalPerks} PERKS${store.isSandboxUnlockAll() ? ' · SANDBOX' : ''}</div>
      <div class="pause-perk-list">${pills}</div>
      <div class="pause-unlocks-sub">Stored in browser localStorage · Clear Quests to unlock more</div>
    `;
  }

  private renderOwnedPerks(sim: GameSim): void {
    const perks = sim.player.perks;
    let keyCount = 0;
    let total = 0;
    for (const k in perks) {
      const id = k as PerkId;
      if (PERK_DEFS[id].isOneShot) continue;
      const c = perks[id] ?? 0;
      if (c > 0) {
        keyCount++;
        total += c;
      }
    }
    if (
      sim === this.lastOwnedPerksSim &&
      keyCount === this.lastOwnedPerksKeyCount &&
      total === this.lastOwnedPerksTotal
    ) {
      return;
    }
    this.lastOwnedPerksSim = sim;
    this.lastOwnedPerksKeyCount = keyCount;
    this.lastOwnedPerksTotal = total;

    if (keyCount === 0) {
      this.perksRowEl.innerHTML = '';
      this.pausePerksEl.classList.add('hidden');
      this.pausePerksEl.innerHTML = '';
      return;
    }

    const pills: string[] = [];
    for (const k in perks) {
      const id = k as PerkId;
      const def = PERK_DEFS[id];
      if (def.isOneShot) continue;
      const count = perks[id] ?? 0;
      if (count <= 0) continue;
      const stack = count > 1 ? ` ×${count}` : '';
      pills.push(`<span class="perk-pill" style="--pcol:${def.color}" title="${def.description}">${def.name}${stack}</span>`);
    }
    const html = pills.join('');
    this.perksRowEl.innerHTML = html;
    this.pausePerksEl.classList.remove('hidden');
    this.pausePerksEl.innerHTML = `<div class="pause-perks-title">ACTIVE PERKS (${total})</div><div class="pause-perk-list">${html}</div>`;
  }

  private renderWeaponSlots(sim: GameSim, activeDevice: InputDevice): void {
    const p = sim.player;
    for (let i = 0; i < MAX_SLOTS; i++) {
      const view = this.slotViews[i]!;
      const slot = p.slots[i];
      const active = i === p.activeSlot;
      const keyLabel = activeDevice === 'gamepad' ? `SLOT ${i + 1}` : activeDevice === 'touch' ? '' : `${i + 1}`;

      if (!slot) {
        const sig = `empty|${keyLabel}`;
        if (view.lastSig !== sig) {
          view.lastSig = sig;
          view.lastActive = false;
          view.btn.className = 'w-slot empty';
          view.btn.disabled = true;
          view.keyEl.textContent = keyLabel;
          view.tagEl.classList.add('hidden');
          view.emptyEl.classList.remove('hidden');
          view.nameEl.classList.add('hidden');
          view.ammoBarEl.classList.add('hidden');
          view.ammoTextEl.classList.add('hidden');
        }
        continue;
      }

      const def = WEAPON_DEFS[slot.weaponId];
      const sig = `${slot.weaponId}|${keyLabel}`;
      if (view.lastSig !== sig) {
        view.lastSig = sig;
        const dtDef = DAMAGE_TYPE_DEFS[def.damageType];
        view.btn.disabled = false;
        view.btn.style.setProperty('--wcol', def.color);
        view.keyEl.textContent = keyLabel;
        view.tagEl.style.background = dtDef.color;
        view.tagEl.textContent = dtDef.shortLabel;
        view.tagEl.classList.remove('hidden');
        view.emptyEl.classList.add('hidden');
        view.nameEl.textContent = def.shortName;
        view.nameEl.classList.remove('hidden');
        view.ammoBarEl.classList.remove('hidden');
        view.ammoTextEl.classList.remove('hidden');
        view.lastReloading = false;
        view.ammoFillEl.classList.remove('reloading');
        view.ammoFillEl.style.background = def.color;
        view.btn.className = active ? 'w-slot active' : 'w-slot';
        view.lastActive = active;
      } else if (view.lastActive !== active) {
        view.lastActive = active;
        view.btn.classList.toggle('active', active);
      }

      const reloading = slot.reloadTimer > 0;
      if (view.lastReloading !== reloading) {
        view.lastReloading = reloading;
        view.ammoFillEl.classList.toggle('reloading', reloading);
        view.ammoFillEl.style.background = reloading ? '#ffe875' : def.color;
      }

      const ratio = reloading
        ? Math.max(0, Math.min(1, 1 - slot.reloadTimer / Math.max(0.01, slot.reloadDuration)))
        : Math.max(0, Math.min(1, slot.clip / Math.max(1, slot.maxClip)));
      const scaleStr = `scaleX(${ratio.toFixed(3)})`;
      if (view.lastScale !== scaleStr) {
        view.lastScale = scaleStr;
        view.ammoFillEl.style.transform = scaleStr;
      }

      const ammoText = reloading ? 'RELOAD...' : `${slot.clip}/${slot.maxClip}`;
      if (view.lastAmmoText !== ammoText) {
        view.lastAmmoText = ammoText;
        view.ammoTextEl.textContent = ammoText;
      }
    }
  }

  private renderPerkCards(
    grid: HTMLElement,
    choices: readonly PerkId[],
    activeDevice: InputDevice,
    onPick: (idx: number) => void
  ): void {
    grid.innerHTML = choices
      .map((id, idx) => {
        const def = PERK_DEFS[id];
        const keyBadge = activeDevice === 'gamepad' ? 'D-PAD + [A]' : `[${idx + 1}]`;
        return `
          <button type="button" class="perk-card" data-perk-idx="${idx}" style="--pcol:${def.color}">
            <div class="perk-card-top">
              <span class="perk-key">${keyBadge}</span>
              <span class="perk-tag" style="color:${def.color}">${def.tag}</span>
            </div>
            <div class="perk-name">${def.name}</div>
            <div class="perk-desc">${def.description}</div>
          </button>
        `;
      })
      .join('');
    grid.querySelectorAll<HTMLButtonElement>('[data-perk-idx]').forEach((btn) => {
      btn.addEventListener('click', () => onPick(Number(btn.dataset.perkIdx)));
    });
    this.menuVersion++;
  }
}
