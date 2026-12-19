import { DAMAGE_TYPE_DEFS } from '../sim/data/damageTypes';
import { ENEMY_DEFS } from '../sim/data/enemies';
import { PERK_DEFS } from '../sim/data/perks';
import { WEAPON_DEFS } from '../sim/data/weapons';
import { MAX_SLOTS, type GameMode, type InputDevice, type PerkId } from '../sim/types';
import type { GameSim } from '../sim/GameSim';
import type { CrtMode } from '../render/WebGLRenderer';
import { formatRushTime, type HighScoreStore } from './HighScores';

export type ScreenState = 'title' | 'playing' | 'paused' | 'perk' | 'victory' | 'game_over' | 'scores';

export interface HudCallbacks {
  onStartGame(mode: GameMode): void;
  onWatchBot(): void;
  onOpenScores(): void;
  onCloseScores(): void;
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

  private lastPerkSignature = '';
  private lastOwnedPerksSignature = '';
  private lastSlotsSignature = '';
  private bannerTimer = 0;
  private scoresTab: GameMode = 'campaign';
  private isNewBest = false;

  constructor(
    private readonly cb: HudCallbacks,
    private readonly highScores?: HighScoreStore
  ) {
    this.hudEl = document.getElementById('hud')!;
    this.titleEl = document.getElementById('title-screen')!;
    this.perkEl = document.getElementById('perk-screen')!;
    this.pauseEl = document.getElementById('pause-screen')!;
    this.endEl = document.getElementById('end-screen')!;
    this.scoresEl = document.getElementById('scores-screen')!;
    this.scoresListEl = document.getElementById('scores-list')!;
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

    this.bindButtons();
  }

  private bindButtons(): void {
    document.getElementById('btn-play-campaign')?.addEventListener('click', () => this.cb.onStartGame('campaign'));
    document.getElementById('btn-play-survival')?.addEventListener('click', () => this.cb.onStartGame('survival'));
    document.getElementById('btn-play-rush')?.addEventListener('click', () => this.cb.onStartGame('rush'));
    document.getElementById('btn-high-scores')?.addEventListener('click', () => this.cb.onOpenScores());
    document.getElementById('btn-end-scores')?.addEventListener('click', () => this.cb.onOpenScores());
    document.getElementById('btn-scores-back')?.addEventListener('click', () => this.cb.onCloseScores());
    document.getElementById('btn-watch-bot')?.addEventListener('click', () => this.cb.onWatchBot());
    (['campaign', 'survival', 'rush'] as const).forEach((m) => {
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

  public updateSettingsLabels(crtMode: CrtMode, touchOn: boolean, autoFire: boolean, muted: boolean): void {
    const crtName = crtMode === 2 ? 'CRT Arcade' : crtMode === 1 ? 'Sharp + Bloom' : 'Raw Pixels';
    this.crtBtn.textContent = `Display: ${crtName}`;
    this.touchBtn.textContent = `Touch Controls: ${touchOn ? 'ON' : 'OFF'}`;
    this.autoFireBtn.textContent = `Gamepad Auto-Fire: ${autoFire ? 'ON' : 'OFF'}`;
    this.muteBtn.textContent = `Audio: ${muted ? 'MUTED' : 'ON'}`;
  }

  public setNewRecord(flag: boolean): void {
    this.isNewBest = flag;
  }

  public setScoresMode(mode: GameMode): void {
    this.scoresTab = mode;
    this.renderScores();
  }

  private renderScores(): void {
    (['campaign', 'survival', 'rush'] as const).forEach((m) => {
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
        const primary =
          this.scoresTab === 'rush' ? formatRushTime(entry.duration) : entry.score.toLocaleString();
        const meta =
          this.scoresTab === 'rush'
            ? `${entry.kills} kills · ${entry.date}`
            : `Sec ${entry.level} · ${entry.kills} kills · ${entry.date}`;
        return `<div class="score-row"><span class="rank">#${idx + 1}</span><span class="val">${primary}</span><span class="meta">${meta}</span></div>`;
      })
      .join('');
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
    activeDevice: InputDevice = 'kbm'
  ): void {
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.bannerEl.classList.add('hidden');
    }

    this.titleEl.classList.toggle('hidden', screen !== 'title');
    this.hudEl.classList.toggle('hidden', screen === 'title' || screen === 'scores');
    this.perkEl.classList.toggle('hidden', screen !== 'perk');
    this.pauseEl.classList.toggle('hidden', screen !== 'paused');
    this.scoresEl.classList.toggle('hidden', screen !== 'scores');
    this.endEl.classList.toggle('hidden', screen !== 'victory' && screen !== 'game_over');

    this.botBadge.classList.toggle('hidden', !botDemoActive);
    if (botDemoActive) {
      this.botBadge.textContent =
        activeDevice === 'gamepad'
          ? 'BOT DEMO · [START] MENU'
          : activeDevice === 'touch'
            ? 'BOT DEMO · TAP ❚❚ MENU'
            : 'BOT DEMO · [ESC] MENU · [F8] TAKE OVER';
    }
    this.takeOverBtn.classList.toggle('hidden', !(screen === 'paused' && botDemoActive));

    const p = sim.player;
    const hpPct = Math.max(0, Math.min(100, (p.hp / Math.max(1, p.maxHp)) * 100));
    const shPct = Math.max(0, Math.min(100, (p.shield / Math.max(1, p.maxShield)) * 100));
    this.hpFill.style.width = `${hpPct}%`;
    this.shieldFill.style.width = `${shPct}%`;
    this.hpText.textContent = `${Math.ceil(p.hp)}/${p.maxHp}${p.shield > 0 ? ` +${Math.ceil(p.shield)}` : ''}`;

    const xpPct = Math.max(0, Math.min(100, (p.xp / Math.max(1, p.nextXp)) * 100));
    this.xpFill.style.width = `${xpPct}%`;
    this.levelBadge.textContent = `LV ${p.xpLevel}`;

    this.scoreText.textContent =
      sim.mode === 'rush' ? formatRushTime(sim.time) : p.score.toLocaleString();
    if (p.rescueCombo > 1 && p.rescueComboTimer > 0) {
      this.comboText.textContent = `RESCUE x${p.rescueCombo}`;
      this.comboText.classList.remove('hidden');
    } else {
      this.comboText.classList.add('hidden');
    }

    if (sim.mode === 'rush') {
      this.sectorText.textContent = 'RUSH MODE';
      this.sectorSub.textContent = 'ENDLESS RIFLE · NO PERKS';
      this.enemyCount.textContent = `${sim.enemies.length} HOSTILES`;
    } else if (sim.mode === 'survival') {
      this.sectorText.textContent = 'SURVIVAL';
      this.sectorSub.textContent = `LV ${p.xpLevel} · ${formatRushTime(sim.time)}`;
      this.enemyCount.textContent = `${sim.enemies.length} HOSTILES`;
    } else {
      this.sectorText.textContent = `SECTOR ${sim.levelNumber}`;
      this.sectorSub.textContent = sim.levelDef.name;
      const remaining =
        sim.enemies.length +
        sim.spawns.reduce((acc, s) => acc + Math.max(0, s.count - s.spawned), 0);
      this.enemyCount.textContent = `${remaining} HOSTILES`;
    }

    // Boss HP bar
    const boss = sim.getActiveBoss();
    if (boss) {
      this.bossBar.classList.remove('hidden');
      this.bossName.textContent = ENEMY_DEFS[boss.type].name;
      this.bossFill.style.width = `${Math.max(0, (boss.hp / Math.max(1, boss.maxHp)) * 100)}%`;
    } else {
      this.bossBar.classList.add('hidden');
    }

    // Active buffs row
    const buffs: string[] = [];
    if (p.overdriveTimer > 0) buffs.push(`<span class="buff gold">OVERDRIVE ${p.overdriveTimer.toFixed(1)}s</span>`);
    if (p.fireBulletsTimer > 0) buffs.push(`<span class="buff fire">FIRE AMMO ${p.fireBulletsTimer.toFixed(1)}s</span>`);
    if (p.doubleXpTimer > 0) buffs.push(`<span class="buff purple">2X XP ${p.doubleXpTimer.toFixed(1)}s</span>`);
    if (p.hotSwapTimer > 0) buffs.push(`<span class="buff cyan">HOT SWAP ${p.hotSwapTimer.toFixed(1)}s</span>`);
    if (p.shepherdTimer > 0) buffs.push(`<span class="buff green">SHEPHERD ${p.shepherdTimer.toFixed(1)}s</span>`);
    if (p.reflexBoostTimer > 0) buffs.push(`<span class="buff purple">REFLEX ${p.reflexBoostTimer.toFixed(1)}s</span>`);
    if (p.freezeTimer > 0) buffs.push(`<span class="buff cyan">FREEZE ${p.freezeTimer.toFixed(1)}s</span>`);
    if (p.energizerTimer > 0) buffs.push(`<span class="buff gold">ENERGIZER ${p.energizerTimer.toFixed(1)}s</span>`);
    this.buffsEl.innerHTML = buffs.join('');

    // Owned perks chips (on HUD + inside Pause menu)
    this.renderOwnedPerks(sim);

    // Input-aware weapon rack hints & drop button
    this.lbHintEl.classList.toggle('hidden', activeDevice !== 'gamepad');
    this.rbHintEl.classList.toggle('hidden', activeDevice !== 'gamepad');
    this.dropBtnEl.textContent =
      activeDevice === 'gamepad' ? '[B] DROP' : activeDevice === 'touch' ? 'DROP' : '[G] DROP';

    // 3-slot weapon rack
    this.renderWeaponSlots(sim, activeDevice);

    // Perk cards when awaiting choice
    if (screen === 'perk') {
      const sig = `${p.perkChoices.join(',')}|${activeDevice}`;
      if (sig !== this.lastPerkSignature) {
        this.lastPerkSignature = sig;
        this.renderPerkCards(p.perkChoices, activeDevice);
      }
    } else {
      this.lastPerkSignature = '';
    }

    // End summary screen
    if (screen === 'victory' || screen === 'game_over') {
      const t = sim.telemetry;
      this.endTitle.textContent = screen === 'victory' ? 'SECTOR SECURED!' : 'SIGNAL LOST';
      this.endTitle.className = `end-title ${screen === 'victory' ? 'win' : 'lose'}`;
      this.endContinueBtn.classList.toggle('hidden', screen !== 'victory' || sim.mode !== 'campaign');
      this.newRecordEl.classList.toggle('hidden', !this.isNewBest);

      const topPerkCount = Object.values(t.perksPicked).reduce((a, b) => a + (b ?? 0), 0);
      const scoreVal = sim.mode === 'rush' ? formatRushTime(t.duration) : t.score.toLocaleString();
      const scoreLabel = sim.mode === 'rush' ? 'TIME' : 'SCORE';
      this.endStats.innerHTML = `
        <div class="stat-box"><span>${scoreLabel}</span><strong>${scoreVal}</strong></div>
        <div class="stat-box"><span>SECTOR</span><strong>${t.maxLevel}</strong></div>
        <div class="stat-box"><span>KILLS</span><strong>${t.kills}</strong></div>
        <div class="stat-box"><span>RESCUES</span><strong>${t.rescues}</strong></div>
        <div class="stat-box"><span>COMBOS</span><strong>${t.combos}</strong></div>
        <div class="stat-box"><span>PERKS</span><strong>${topPerkCount}</strong></div>
      `;
    }
  }

  private renderOwnedPerks(sim: GameSim): void {
    const entries = (Object.entries(sim.player.perks) as Array<[PerkId, number]>).filter(
      ([, count]) => count > 0
    );
    const sig = entries.map(([id, c]) => `${id}:${c}`).join('|');
    if (sig === this.lastOwnedPerksSignature) return;
    this.lastOwnedPerksSignature = sig;

    if (entries.length === 0) {
      this.perksRowEl.innerHTML = '';
      this.pausePerksEl.classList.add('hidden');
      this.pausePerksEl.innerHTML = '';
      return;
    }

    const pills = entries
      .map(([id, count]) => {
        const def = PERK_DEFS[id];
        const stack = count > 1 ? ` ×${count}` : '';
        return `<span class="perk-pill" style="--pcol:${def.color}" title="${def.description}">${def.name}${stack}</span>`;
      })
      .join('');

    this.perksRowEl.innerHTML = pills;
    this.pausePerksEl.classList.remove('hidden');
    this.pausePerksEl.innerHTML = `<div class="pause-perks-title">ACTIVE PERKS (${entries.reduce((a, [, c]) => a + c, 0)})</div><div class="pause-perk-list">${pills}</div>`;
  }

  private renderWeaponSlots(sim: GameSim, activeDevice: InputDevice): void {
    const p = sim.player;
    const sig =
      `${p.activeSlot}|${activeDevice}|` +
      p.slots
        .map((s) => (s ? `${s.weaponId}:${s.clip}/${s.maxClip}:${s.reloadTimer > 0 ? Math.round(s.reloadTimer * 20) : 0}` : 'empty'))
        .join('|');
    if (sig === this.lastSlotsSignature) return;
    this.lastSlotsSignature = sig;

    const parts: string[] = [];
    for (let i = 0; i < MAX_SLOTS; i++) {
      const slot = p.slots[i];
      const active = i === p.activeSlot;
      const keyLabel = activeDevice === 'gamepad' ? `SLOT ${i + 1}` : activeDevice === 'touch' ? '' : `${i + 1}`;
      if (!slot) {
        parts.push(`<div class="w-slot empty"><span class="w-key">${keyLabel}</span><span class="w-empty">EMPTY</span></div>`);
        continue;
      }
      const def = WEAPON_DEFS[slot.weaponId];
      const dtDef = DAMAGE_TYPE_DEFS[def.damageType];
      const ammoPct =
        slot.reloadTimer > 0
          ? (1 - slot.reloadTimer / Math.max(0.01, slot.reloadDuration)) * 100
          : (slot.clip / Math.max(1, slot.maxClip)) * 100;
      const ammoText = slot.reloadTimer > 0 ? 'RELOAD...' : `${slot.clip}/${slot.maxClip}`;

      parts.push(`
        <button type="button" class="w-slot ${active ? 'active' : ''}" data-slot="${i}" style="--wcol: ${def.color}">
          <div class="w-top">
            <span class="w-key">${keyLabel}</span>
            <span class="w-tag" style="background:${dtDef.color}">${dtDef.shortLabel}</span>
          </div>
          <div class="w-name">${def.shortName}</div>
          <div class="w-ammo-bar"><div class="w-ammo-fill ${slot.reloadTimer > 0 ? 'reloading' : ''}" style="width:${ammoPct}%; background:${slot.reloadTimer > 0 ? '#ffe875' : def.color}"></div></div>
          <div class="w-ammo-text">${ammoText}</div>
        </button>
      `);
    }
    this.slotsEl.innerHTML = parts.join('');
    this.slotsEl.querySelectorAll<HTMLButtonElement>('[data-slot]').forEach((btn) => {
      btn.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        this.cb.onSelectWeaponSlot(Number(btn.dataset.slot));
      });
    });
  }

  private renderPerkCards(choices: PerkId[], activeDevice: InputDevice): void {
    this.perkGrid.innerHTML = choices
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
    this.perkGrid.querySelectorAll<HTMLButtonElement>('[data-perk-idx]').forEach((btn) => {
      btn.addEventListener('click', () => this.cb.onSelectPerk(Number(btn.dataset.perkIdx)));
    });
  }
}
