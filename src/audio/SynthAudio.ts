import type { DamageType, SimEvent, WeaponId } from '../sim/types';

type VoiceCategory = 'fire' | 'explosion' | 'impact' | 'ui';

interface PooledVoice {
  gain: GainNode;
  source: AudioScheduledSourceNode | null;
  startedAt: number;
}

type SfxKey =
  | 'fire_bullet'
  | 'fire_fire'
  | 'fire_laser'
  | 'fire_acid'
  | 'fire_emp'
  | 'fire_timeslow'
  | 'fire_poison'
  | 'fire_lightning'
  | 'fire_pulse'
  | 'fire_ion_rapid'
  | 'fire_shotgun'
  | 'fire_rocket'
  | 'fire_rail'
  | 'fire_blade'
  | 'fire_grenade'
  | 'fire_mortar'
  | 'pop_default'
  | 'pop_emp'
  | 'pop_acid'
  | 'explosion_fire'
  | 'explosion_emp'
  | 'dash'
  | 'reload'
  | 'crit_hit'
  | 'weapon_drop'
  | 'shrink_pop'
  | 'energizer_eat'
  | 'shatter_noise'
  | 'llama_bleat'
  | 'hurt_hull'
  | 'hurt_shield';

const POOL_SIZES: Record<VoiceCategory, number> = {
  fire: 6,
  explosion: 4,
  impact: 5,
  ui: 4,
};

/**
 * Per-event minimum spacing (seconds) to avoid flooding the WebAudio graph
 * during dense bursts (flamethrowers, explosions, shotgun/splitter chains).
 */
const EVENT_COOLDOWNS: Partial<Record<SimEvent['type'], number>> = {
  fire: 0.045,
  hit: 0.055,
  kill: 0.05,
  explosion: 0.055,
  lightning: 0.065,
  combo: 0.095,
  pickup: 0.045,
  shatter: 0.07,
  energizer_eat: 0.06,
  shrink_pop: 0.06,
  abduct_start: 0.15,
  abduct_freed: 0.1,
  rescue: 0.06,
  weapon_drop: 0.07,
  weapon_swap: 0.06,
};

/**
 * Pure procedural WebAudio API sound synthesizer.
 * Zero external audio files. Features:
 * - Pre-rendered `OfflineAudioContext` SFX buffers (1 `AudioBufferSourceNode` per shot!)
 * - Per-category persistent `GainNode` pools with click-free oldest-voice stealing
 * - Single-voice stepped arpeggios (2 nodes total regardless of length)
 * - Uncapped critical cues (hurt, boss kill, victory, game over) so stingers never truncate
 * - Safari/iOS `interrupted` resume & tab-hide suspend/resume
 */
export class SynthAudio {
  public ctx: AudioContext | null = null;
  public masterGain: GainNode | null = null;
  public sfxGain: GainNode | null = null;
  public musicGain: GainNode | null = null;
  public muted = false;
  public sfxVolume = 0.72;
  public musicVolume = 0.42;

  private noiseBuffer: AudioBuffer | null = null;
  private readonly sfxBuffers = new Map<SfxKey, AudioBuffer>();
  private readonly pools: Record<VoiceCategory, PooledVoice[]> = {
    fire: [],
    explosion: [],
    impact: [],
    ui: [],
  };
  private lastEventTime: Partial<Record<SimEvent['type'], number>> = {};
  private prerenderStarted = false;
  private suspendedByHide = false;

  public unlock(): void {
    if (this.ctx) {
      if (this.ctx.state !== 'running') {
        void this.ctx.resume().catch(() => {
          // Safe no-op if browser requires a real user gesture
        });
      }
      return;
    }
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx({ latencyHint: 'interactive' });
      this.ctx = ctx;

      ctx.addEventListener('statechange', () => {
        if (ctx.state === 'running') {
          this.suspendedByHide = false;
        }
      });

      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 18;
      comp.ratio.value = 8;
      comp.attack.value = 0.004;
      comp.release.value = 0.14;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.85;
      const sfx = ctx.createGain();
      sfx.gain.value = this.sfxVolume;
      const music = ctx.createGain();
      music.gain.value = this.musicVolume;

      sfx.connect(comp);
      music.connect(comp);
      comp.connect(master);
      master.connect(ctx.destination);

      this.masterGain = master;
      this.sfxGain = sfx;
      this.musicGain = music;

      // Persistent per-category gain pools connected directly to sfxGain
      (Object.keys(POOL_SIZES) as VoiceCategory[]).forEach((cat) => {
        const list = this.pools[cat];
        list.length = 0;
        for (let i = 0; i < POOL_SIZES[cat]; i++) {
          const g = ctx.createGain();
          g.gain.value = 1;
          g.connect(sfx);
          list.push({ gain: g, source: null, startedAt: 0 });
        }
      });

      // Compact 0.5s looping white noise buffer for fallback synthesis
      const len = Math.max(1, Math.floor(ctx.sampleRate * 0.5));
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buf;

      // Pre-render all recurring SFX buffers asynchronously
      void this.prerenderSfxBuffers();
    } catch {
      this.ctx = null;
    }
  }

  public suspendForHide(): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    this.suspendedByHide = true;
    void this.ctx.suspend().catch(() => {});
  }

  public resumeFromShow(): void {
    if (!this.ctx || !this.suspendedByHide || this.muted) return;
    this.suspendedByHide = false;
    if (this.ctx.state !== 'running') {
      void this.ctx.resume().catch(() => {});
    }
  }

  public needsUserGesture(): boolean {
    if (this.muted) return false;
    return !this.ctx || this.ctx.state !== 'running';
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(m ? 0 : 0.85, this.ctx.currentTime, 0.02);
    }
  }

  public setSfxVolume(v: number): void {
    this.sfxVolume = Math.max(0, Math.min(1, v));
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(this.sfxVolume, this.ctx.currentTime, 0.02);
    }
  }

  public setMusicVolume(v: number): void {
    this.musicVolume = Math.max(0, Math.min(1, v));
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(this.musicVolume, this.ctx.currentTime, 0.02);
    }
  }

  private acquireSlot(
    cat: VoiceCategory,
    now: number
  ): { slot: PooledVoice; startTime: number } {
    const list = this.pools[cat];
    let oldest = list[0]!;
    for (let i = 0; i < list.length; i++) {
      const s = list[i]!;
      if (s.source === null) {
        return { slot: s, startTime: now + 0.005 };
      }
      if (s.startedAt < oldest.startedAt) {
        oldest = s;
      }
    }
    // Click-free oldest-voice stealing with 8ms fade-out
    const g = oldest.gain.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(Math.max(0.0001, g.value), now);
    g.linearRampToValueAtTime(0.0001, now + 0.008);
    if (oldest.source) {
      try {
        oldest.source.stop(now + 0.009);
      } catch {
        // Already stopped
      }
    }
    return { slot: oldest, startTime: now + 0.01 };
  }

  private canTrigger(type: SimEvent['type'], now: number): boolean {
    const cd = EVENT_COOLDOWNS[type];
    if (cd === undefined) return true;
    const prev = this.lastEventTime[type] ?? -Infinity;
    if (now - prev < cd) return false;
    this.lastEventTime[type] = now;
    return true;
  }

  public handleEvents(events: readonly SimEvent[]): void {
    if (!this.ctx || !this.sfxGain || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    let triggeredThisBatch = 0;
    const maxBatchVoices = 6;

    for (const ev of events) {
      if (ev.type === 'hit' && !ev.isCrit) continue;
      if (ev.type === 'beam' || ev.type === 'shockwave' || ev.type === 'perk_pick') continue;

      const isCritical =
        ev.type === 'player_hurt' ||
        ev.type === 'level_clear' ||
        ev.type === 'level_up' ||
        ev.type === 'victory' ||
        ev.type === 'game_over' ||
        ev.type === 'wave_start' ||
        (ev.type === 'kill' && ev.isBoss);

      if (!isCritical) {
        if (triggeredThisBatch >= maxBatchVoices) continue;
        if (!this.canTrigger(ev.type, now)) continue;
      }

      switch (ev.type) {
        case 'fire':
          this.playFire(ev.damageType, ev.weaponId);
          triggeredThisBatch++;
          break;
        case 'hit':
          if (ev.isCrit) {
            this.playBuffered('crit_hit', 'impact', 0.2, 0.96 + Math.random() * 0.08);
            triggeredThisBatch++;
          }
          break;
        case 'kill':
          if (ev.isBoss) {
            this.playExplosion(1.5, 'fire', true);
            this.playArpeggio([220, 277, 330, 440, 554, 659], 0.075, 'sawtooth', 0.22, true);
          } else {
            this.playPop(ev.damageType);
          }
          triggeredThisBatch++;
          break;
        case 'explosion':
          this.playExplosion(Math.min(1.4, ev.radius / 90), ev.damageType, false);
          triggeredThisBatch++;
          break;
        case 'lightning':
          this.playBuffered('fire_lightning', 'fire', 0.24, 0.9 + Math.random() * 0.22);
          triggeredThisBatch++;
          break;
        case 'combo':
          this.playArpeggio([523, 659, 784, 1046], 0.045, 'square', 0.2);
          triggeredThisBatch++;
          break;
        case 'dash':
          this.playBuffered('dash', 'ui', 0.24, 0.96 + Math.random() * 0.08);
          triggeredThisBatch++;
          break;
        case 'reload':
          this.playBuffered('reload', 'ui', 0.18, 1.0);
          triggeredThisBatch++;
          break;
        case 'weapon_drop':
          this.playBuffered('weapon_drop', 'ui', 0.26, 1.0);
          triggeredThisBatch++;
          break;
        case 'weapon_swap':
          this.playArpeggio([440, 554, 659], 0.04, 'square', 0.15);
          triggeredThisBatch++;
          break;
        case 'pickup':
          if (ev.kind === 'xp') {
            this.playTone('ui', 760, 1120, 0.05, 'sine', 0.08);
          } else if (ev.kind === 'weapon') {
            this.playArpeggio([440, 554, 659], 0.04, 'square', 0.15);
          } else if (ev.label.startsWith('FLOYD')) {
            this.playArpeggio([523, 659, 784, 988, 1175, 1568], 0.04, 'triangle', 0.22, true);
          } else if (ev.label.includes('SMART BOMB') || ev.label.includes('NUKE')) {
            this.playArpeggio([220, 330, 440, 880], 0.035, 'sawtooth', 0.2, true);
          } else {
            this.playArpeggio([523, 659, 784, 987], 0.05, 'triangle', 0.18);
          }
          triggeredThisBatch++;
          break;
        case 'rescue':
          if (ev.kind === 'sheep') {
            this.playBuffered('llama_bleat', 'ui', 0.3, 1.28 + Math.random() * 0.14);
          } else if (ev.kind === 'goat') {
            this.playBuffered('llama_bleat', 'ui', 0.3, 1.12 + Math.random() * 0.1);
            this.playTone('ui', 520, 440, 0.06, 'sawtooth', 0.14);
          } else if (ev.kind === 'camel') {
            this.playBuffered('llama_bleat', 'ui', 0.34, 0.68 + Math.random() * 0.1);
          } else if (ev.kind === 'llama') {
            this.playBuffered('llama_bleat', 'ui', 0.32, 0.95 + Math.random() * 0.13);
          } else {
            this.playArpeggio([587, 784, 1046], 0.048, 'triangle', 0.2);
          }
          triggeredThisBatch++;
          break;
        case 'abduct_start':
          this.playArpeggio(ev.byBrain ? [660, 494, 660] : [520, 420], 0.055, 'square', 0.16);
          triggeredThisBatch++;
          break;
        case 'abduct_freed':
          this.playArpeggio([440, 587, 880], 0.045, 'triangle', 0.18);
          triggeredThisBatch++;
          break;
        case 'abduct_lost':
        case 'convert':
          this.playTone('ui', 620, 140, 0.24, 'sawtooth', 0.22);
          triggeredThisBatch++;
          break;
        case 'shatter':
          this.playArpeggio([1320, 1760, 2200], 0.025, 'triangle', 0.18);
          this.playBuffered('shatter_noise', 'impact', 0.24, 0.95 + Math.random() * 0.12);
          triggeredThisBatch++;
          break;
        case 'energizer_eat':
          this.playBuffered('energizer_eat', 'impact', 0.24, 0.95 + Math.random() * 0.12);
          triggeredThisBatch++;
          break;
        case 'shrink_pop':
          this.playBuffered('shrink_pop', 'impact', 0.22, 0.92 + Math.random() * 0.18);
          triggeredThisBatch++;
          break;
        case 'player_hurt':
          this.playBuffered(ev.shielded ? 'hurt_shield' : 'hurt_hull', 'impact', 0.38, 1.0, true);
          break;
        case 'mset_shriek':
          this.playTone('impact', 1480, 520, 0.08, 'square', 0.16);
          this.playArpeggio([980, 1760], 0.03, 'sawtooth', 0.14);
          triggeredThisBatch++;
          break;
        case 'weight_slam':
          this.playTone('impact', 115, 34, 0.28, 'triangle', 0.36, true);
          this.playNoiseFallback('impact', 0.18, 420, 0.28, true);
          break;
        case 'baiter_warp':
          this.playArpeggio([330, 523, 784, 1175], 0.045, 'sawtooth', 0.18, true);
          break;
        case 'level_up':
          this.playArpeggio([392, 494, 587, 784, 988], 0.06, 'square', 0.2, true);
          break;
        case 'wave_start':
          this.playArpeggio(
            ev.isBoss ? [146, 174, 220, 146] : [261, 330, 392, 523],
            0.085,
            'sawtooth',
            0.16,
            true
          );
          break;
        case 'level_clear':
          this.playArpeggio([523, 659, 784, 1046, 1318], 0.075, 'triangle', 0.2, true);
          break;
        case 'victory':
          this.playArpeggio([261, 330, 392, 523, 659, 784, 1046], 0.09, 'square', 0.22, true);
          break;
        case 'game_over':
          this.playArpeggio([330, 294, 261, 220, 174], 0.14, 'sawtooth', 0.22, true);
          break;
        default:
          break;
      }
    }
  }

  private playBuffered(
    key: SfxKey,
    cat: VoiceCategory,
    volume: number,
    playbackRate = 1.0,
    critical = false
  ): void {
    const ctx = this.ctx;
    const out = this.sfxGain;
    if (!ctx || !out) return;

    const buf = this.sfxBuffers.get(key);
    if (!buf) {
      // Fallback noise+tone synth during the brief initial bake window
      if (
        key.startsWith('explosion') ||
        key === 'fire_fire' ||
        key === 'fire_shotgun' ||
        key === 'fire_rocket' ||
        key === 'shatter_noise'
      ) {
        this.playNoiseFallback(cat, key === 'shatter_noise' ? 0.09 : 0.26, key === 'shatter_noise' ? 3800 : 650, volume, critical);
      } else {
        const startHz = key.includes('laser') ? 1200 : key.startsWith('hurt') ? 190 : 320;
        this.playTone(cat, startHz, 85, 0.09, key.includes('laser') ? 'sawtooth' : 'square', volume, critical);
      }
      return;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = playbackRate;

    if (critical) {
      const g = ctx.createGain();
      g.gain.value = volume;
      src.connect(g);
      g.connect(out);
      src.onended = () => {
        try {
          src.disconnect();
          g.disconnect();
        } catch {}
      };
      src.start(ctx.currentTime + 0.005);
      return;
    }

    const now = ctx.currentTime;
    const { slot, startTime } = this.acquireSlot(cat, now);
    slot.source = src;
    slot.startedAt = startTime;
    if (startTime <= now + 0.006) {
      slot.gain.gain.cancelScheduledValues(now);
    } else {
      slot.gain.gain.cancelScheduledValues(startTime);
    }
    slot.gain.gain.setValueAtTime(volume, startTime);
    src.connect(slot.gain);
    src.onended = () => {
      try {
        src.disconnect();
      } catch {}
      if (slot.source === src) slot.source = null;
    };
    src.start(startTime);
  }

  private playNoiseFallback(
    cat: VoiceCategory,
    duration: number,
    filterFreq: number,
    volume: number,
    critical = false
  ): void {
    const ctx = this.ctx;
    const out = this.sfxGain;
    if (!ctx || !out || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const start = now + 0.005;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(filterFreq, start);
    filt.frequency.exponentialRampToValueAtTime(Math.max(80, filterFreq * 0.25), start + duration);

    if (critical) {
      const g = ctx.createGain();
      g.gain.setValueAtTime(volume, start);
      g.gain.exponentialRampToValueAtTime(0.001, start + duration);
      src.connect(filt);
      filt.connect(g);
      g.connect(out);
      src.onended = () => {
        try {
          src.disconnect();
          filt.disconnect();
          g.disconnect();
        } catch {}
      };
      src.start(start);
      src.stop(start + duration + 0.02);
      return;
    }

    const { slot, startTime } = this.acquireSlot(cat, now);
    slot.source = src;
    slot.startedAt = startTime;
    if (startTime <= now + 0.006) slot.gain.gain.cancelScheduledValues(now);
    else slot.gain.gain.cancelScheduledValues(startTime);
    slot.gain.gain.setValueAtTime(volume, startTime);
    slot.gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
    src.connect(filt);
    filt.connect(slot.gain);
    src.onended = () => {
      try {
        src.disconnect();
        filt.disconnect();
      } catch {}
      if (slot.source === src) slot.source = null;
    };
    src.start(startTime);
    src.stop(startTime + duration + 0.02);
  }

  private playTone(
    cat: VoiceCategory,
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    critical = false
  ): void {
    const ctx = this.ctx;
    const out = this.sfxGain;
    if (!ctx || !out) return;

    const osc = ctx.createOscillator();
    osc.type = type;

    if (critical) {
      const start = ctx.currentTime + 0.005;
      const g = ctx.createGain();
      osc.frequency.setValueAtTime(Math.max(30, freqStart), start);
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), start + duration);
      g.gain.setValueAtTime(volume, start);
      g.gain.exponentialRampToValueAtTime(0.001, start + duration);
      osc.connect(g);
      g.connect(out);
      osc.onended = () => {
        try {
          osc.disconnect();
          g.disconnect();
        } catch {}
      };
      osc.start(start);
      osc.stop(start + duration + 0.015);
      return;
    }

    const now = ctx.currentTime;
    const { slot, startTime } = this.acquireSlot(cat, now);
    slot.source = osc;
    slot.startedAt = startTime;
    osc.frequency.setValueAtTime(Math.max(30, freqStart), startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), startTime + duration);
    if (startTime <= now + 0.006) {
      slot.gain.gain.cancelScheduledValues(now);
    } else {
      slot.gain.gain.cancelScheduledValues(startTime);
    }
    slot.gain.gain.setValueAtTime(volume, startTime);
    slot.gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
    osc.connect(slot.gain);
    osc.onended = () => {
      try {
        osc.disconnect();
      } catch {}
      if (slot.source === osc) slot.source = null;
    };
    osc.start(startTime);
    osc.stop(startTime + duration + 0.015);
  }

  /**
   * Single-voice stepped arpeggio (1 OscillatorNode + 1 GainNode regardless of length).
   * Critical stingers bypass category pools completely so they are never cut short.
   */
  private playArpeggio(
    notes: number[],
    stepSec: number,
    type: OscillatorType,
    volume: number,
    critical = false
  ): void {
    const ctx = this.ctx;
    const out = this.sfxGain;
    if (!ctx || !out || notes.length === 0) return;

    const osc = ctx.createOscillator();
    osc.type = type;

    if (critical) {
      const baseStart = ctx.currentTime + 0.005;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, baseStart);
      for (let i = 0; i < notes.length; i++) {
        const t = baseStart + i * stepSec;
        const isLast = i === notes.length - 1;
        const decayEnd = t + stepSec * (isLast ? 1.45 : 0.9);
        osc.frequency.setValueAtTime(notes[i]!, t);
        g.gain.setValueAtTime(volume, t);
        g.gain.exponentialRampToValueAtTime(0.001, decayEnd);
      }
      osc.connect(g);
      g.connect(out);
      const end = baseStart + notes.length * stepSec + stepSec * 0.6;
      osc.onended = () => {
        try {
          osc.disconnect();
          g.disconnect();
        } catch {}
      };
      osc.start(baseStart);
      osc.stop(end);
      return;
    }

    const now = ctx.currentTime;
    const { slot, startTime } = this.acquireSlot('ui', now);
    slot.source = osc;
    slot.startedAt = startTime;
    const gg = slot.gain.gain;
    if (startTime <= now + 0.006) {
      gg.cancelScheduledValues(now);
    } else {
      gg.cancelScheduledValues(startTime);
    }
    gg.setValueAtTime(0.0001, startTime);
    for (let i = 0; i < notes.length; i++) {
      const t = startTime + i * stepSec;
      const isLast = i === notes.length - 1;
      const decayEnd = t + stepSec * (isLast ? 1.45 : 0.9);
      osc.frequency.setValueAtTime(notes[i]!, t);
      gg.setValueAtTime(volume, t);
      gg.exponentialRampToValueAtTime(0.001, decayEnd);
    }
    osc.connect(slot.gain);
    const end = startTime + notes.length * stepSec + stepSec * 0.6;
    osc.onended = () => {
      try {
        osc.disconnect();
      } catch {}
      if (slot.source === osc) slot.source = null;
    };
    osc.start(startTime);
    osc.stop(end);
  }

  private playFire(damageType: DamageType, weaponId: WeaponId): void {
    const jitter = 0.95 + Math.random() * 0.1;
    let key: SfxKey;
    let rate = 1.0;
    let vol = 0.24;

    switch (weaponId) {
      case 'pulse_gun':
        key = 'fire_pulse';
        rate = 1.0;
        vol = 0.24;
        break;
      case 'ion_minigun':
        key = 'fire_ion_rapid';
        rate = 1.08;
        vol = 0.22;
        break;
      case 'ion_rifle':
        key = 'fire_ion_rapid';
        rate = 0.76;
        vol = 0.28;
        break;
      case 'ion_shotgun':
        key = 'fire_shotgun';
        rate = 1.28;
        vol = 0.28;
        break;
      case 'ion_cannon':
        key = 'fire_emp';
        rate = 0.72;
        vol = 0.34;
        break;
      case 'emp_disruptor':
        key = 'fire_emp';
        rate = 1.0;
        vol = 0.3;
        break;
      case 'pulse_pistol':
        key = 'fire_bullet';
        rate = 0.84;
        vol = 0.26;
        break;
      case 'assault_rifle':
        key = 'fire_bullet';
        rate = 1.08;
        vol = 0.22;
        break;
      case 'rapid_smg':
        key = 'fire_bullet';
        rate = 1.32;
        vol = 0.18;
        break;
      case 'vulcan_minigun':
        key = 'fire_bullet';
        rate = 1.18;
        vol = 0.2;
        break;
      case 'mean_minigun':
        key = 'fire_bullet';
        rate = 0.72;
        vol = 0.28;
        break;
      case 'scattergun':
        key = 'fire_shotgun';
        rate = 1.0;
        vol = 0.3;
        break;
      case 'sawed_off':
        key = 'fire_shotgun';
        rate = 0.86;
        vol = 0.32;
        break;
      case 'jackhammer':
        key = 'fire_shotgun';
        rate = 1.2;
        vol = 0.24;
        break;
      case 'plasma_shotgun':
        key = 'fire_shotgun';
        rate = 1.34;
        vol = 0.26;
        break;
      case 'gauss_shotgun':
        key = 'fire_rail';
        rate = 1.18;
        vol = 0.3;
        break;
      case 'helios_rail':
        key = 'fire_rail';
        rate = 1.0;
        vol = 0.34;
        break;
      case 'plasma_cannon':
        key = 'fire_rail';
        rate = 0.7;
        vol = 0.36;
        break;
      case 'plasma_minigun':
        key = 'fire_laser';
        rate = 1.26;
        vol = 0.19;
        break;
      case 'multi_plasma':
        key = 'fire_laser';
        rate = 0.84;
        vol = 0.26;
        break;
      case 'splitter_gun':
        key = 'fire_laser';
        rate = 1.12;
        vol = 0.24;
        break;
      case 'blade_gun':
        key = 'fire_blade';
        rate = 1.0;
        vol = 0.26;
        break;
      case 'rocket_launcher':
      case 'napalm_launcher':
        key = 'fire_rocket';
        rate = 0.86;
        vol = 0.3;
        break;
      case 'rocket_minigun':
      case 'seeker_rockets':
      case 'seeker_swarm':
        key = 'fire_rocket';
        rate = 1.22;
        vol = 0.24;
        break;
      case 'frag_grenade':
        key = 'fire_grenade';
        rate = 1.05;
        vol = 0.28;
        break;
      case 'incendiary_grenade':
        key = 'fire_grenade';
        rate = 0.96;
        vol = 0.28;
        break;
      case 'acid_grenade':
        key = 'fire_grenade';
        rate = 1.12;
        vol = 0.28;
        break;
      case 'emp_grenade':
        key = 'fire_grenade';
        rate = 1.24;
        vol = 0.3;
        break;
      case 'grenade_launcher':
        key = 'fire_grenade';
        rate = 0.88;
        vol = 0.32;
        break;
      case 'concussion_cannon':
        key = 'fire_grenade';
        rate = 0.72;
        vol = 0.36;
        break;
      case 'siege_mortar':
        key = 'fire_mortar';
        rate = 0.96;
        vol = 0.36;
        break;
      case 'cluster_mortar':
        key = 'fire_mortar';
        rate = 0.82;
        vol = 0.38;
        break;
      case 'blow_torch':
        key = 'fire_fire';
        rate = 1.36;
        vol = 0.18;
        break;
      default:
        key =
          damageType === 'bullet'
            ? 'fire_bullet'
            : damageType === 'fire'
              ? 'fire_fire'
              : damageType === 'laser'
                ? 'fire_laser'
                : damageType === 'acid'
                  ? 'fire_acid'
                  : damageType === 'emp'
                    ? 'fire_emp'
                    : damageType === 'timeslow'
                      ? 'fire_timeslow'
                      : damageType === 'poison'
                        ? 'fire_poison'
                        : damageType === 'explosion'
                          ? 'fire_grenade'
                          : 'fire_lightning';
        vol =
          damageType === 'emp'
            ? 0.3
            : damageType === 'poison'
              ? 0.18
              : damageType === 'laser' || damageType === 'acid'
                ? 0.22
                : 0.24;
        break;
    }

    this.playBuffered(key, 'fire', vol, rate * jitter);
  }

  private playPop(damageType: DamageType): void {
    const key: SfxKey =
      damageType === 'emp' ? 'pop_emp' : damageType === 'acid' ? 'pop_acid' : 'pop_default';
    this.playBuffered(key, 'impact', 0.26, 0.9 + Math.random() * 0.2);
  }

  private playExplosion(scale: number, damageType: DamageType, critical = false): void {
    const key: SfxKey = damageType === 'emp' ? 'explosion_emp' : 'explosion_fire';
    const boost = damageType === 'explosion' ? 1.18 : 1.0;
    const rate = Math.max(0.6, Math.min(1.25, (1.15 - scale * 0.22) * (damageType === 'explosion' ? 0.88 : 1)));
    this.playBuffered(key, 'explosion', Math.min(0.62, 0.34 * scale * boost), rate, critical);
  }

  private async prerenderSfxBuffers(): Promise<void> {
    if (this.prerenderStarted) return;
    this.prerenderStarted = true;
    const OfflineCtx =
      window.OfflineAudioContext ||
      (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext;
    if (!OfflineCtx) return;

    const sr = this.ctx?.sampleRate ?? 44100;
    const bake = async (
      key: SfxKey,
      duration: number,
      build: (ctx: OfflineAudioContext, noiseBuf: AudioBuffer) => void
    ): Promise<void> => {
      try {
        const off = new OfflineCtx(1, Math.max(128, Math.ceil(sr * duration)), sr);
        const nb = off.createBuffer(1, Math.max(128, Math.ceil(sr * duration)), sr);
        const nd = nb.getChannelData(0);
        for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
        build(off, nb);
        const rendered = await off.startRendering();
        // Peak-normalize every baked buffer to ~0.92 so playback volume isn't double-attenuated
        const ch = rendered.getChannelData(0);
        let peak = 0;
        for (let i = 0; i < ch.length; i++) {
          const a = Math.abs(ch[i]!);
          if (a > peak) peak = a;
        }
        if (peak > 0.001) {
          const gainScale = 0.92 / peak;
          for (let i = 0; i < ch.length; i++) {
            ch[i] = Math.max(-1, Math.min(1, ch[i]! * gainScale));
          }
        }
        this.sfxBuffers.set(key, rendered);
      } catch (err) {
        console.warn(`Offline SFX bake failed for ${key}:`, err);
      }
    };

    const addTone = (
      ctx: OfflineAudioContext,
      f0: number,
      f1: number,
      dur: number,
      type: OscillatorType,
      vol: number,
      start = 0
    ): void => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(Math.max(30, f0), start);
      o.frequency.exponentialRampToValueAtTime(Math.max(30, f1), start + dur);
      g.gain.setValueAtTime(vol, start);
      g.gain.exponentialRampToValueAtTime(0.001, start + dur);
      o.connect(g);
      g.connect(ctx.destination);
      o.start(start);
      o.stop(start + dur);
    };

    const addNoise = (
      ctx: OfflineAudioContext,
      nb: AudioBuffer,
      dur: number,
      freq: number,
      vol: number,
      type: BiquadFilterType = 'lowpass'
    ): void => {
      const s = ctx.createBufferSource();
      s.buffer = nb;
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.setValueAtTime(freq, 0);
      f.frequency.exponentialRampToValueAtTime(Math.max(60, freq * 0.25), dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(vol, 0);
      g.gain.exponentialRampToValueAtTime(0.001, dur);
      s.connect(f);
      f.connect(g);
      g.connect(ctx.destination);
      s.start(0);
      s.stop(dur);
    };

    // Render sequentially — Chrome limits concurrent OfflineAudioContexts
    await bake('fire_bullet', 0.09, (c, nb) => {
      addTone(c, 260, 75, 0.075, 'square', 0.72);
      addNoise(c, nb, 0.045, 2200, 0.55, 'bandpass');
    });
    await bake('fire_fire', 0.12, (c, nb) => addNoise(c, nb, 0.11, 950, 0.8, 'bandpass'));
    await bake('fire_laser', 0.12, (c) => addTone(c, 1350, 240, 0.11, 'sawtooth', 0.75));
    await bake('fire_acid', 0.1, (c, nb) => {
      addTone(c, 440, 180, 0.09, 'triangle', 0.72);
      addNoise(c, nb, 0.06, 1400, 0.42, 'highpass');
    });
    await bake('fire_emp', 0.23, (c) => {
      addTone(c, 620, 90, 0.22, 'sawtooth', 0.7);
      addTone(c, 1240, 310, 0.18, 'sine', 0.45);
    });
    await bake('fire_timeslow', 0.17, (c) => {
      addTone(c, 540, 190, 0.16, 'sine', 0.72);
      addTone(c, 810, 270, 0.16, 'triangle', 0.35);
    });
    await bake('fire_poison', 0.075, (c) => addTone(c, 580, 260, 0.065, 'square', 0.7));
    await bake('fire_lightning', 0.085, (c, nb) => {
      addTone(c, 1750, 260, 0.075, 'sawtooth', 0.65);
      addNoise(c, nb, 0.06, 3600, 0.6, 'highpass');
    });
    await bake('fire_pulse', 0.075, (c, nb) => {
      addTone(c, 740, 240, 0.065, 'sine', 0.85);
      addNoise(c, nb, 0.03, 2600, 0.38, 'highpass');
    });
    await bake('fire_grenade', 0.16, (c, nb) => {
      // Hollow launcher "THOOMP!" + crisp mechanical click
      addTone(c, 190, 62, 0.15, 'sine', 0.92);
      addNoise(c, nb, 0.04, 1800, 0.45, 'bandpass');
    });
    await bake('fire_mortar', 0.28, (c, nb) => {
      // Deep artillery "THWUMP!" + rising shell whistle
      addTone(c, 135, 44, 0.24, 'triangle', 0.95);
      addTone(c, 380, 780, 0.18, 'sine', 0.32, 0.04);
      addNoise(c, nb, 0.12, 650, 0.52, 'lowpass');
    });
    await bake('fire_ion_rapid', 0.09, (c, nb) => {
      addTone(c, 1620, 440, 0.08, 'sawtooth', 0.72);
      addNoise(c, nb, 0.065, 3400, 0.55, 'bandpass');
    });
    await bake('fire_shotgun', 0.16, (c, nb) => {
      addNoise(c, nb, 0.14, 1500, 0.85, 'lowpass');
      addTone(c, 175, 46, 0.13, 'triangle', 0.8);
    });
    await bake('fire_rocket', 0.2, (c, nb) => {
      addNoise(c, nb, 0.19, 1100, 0.85, 'bandpass');
      addTone(c, 220, 68, 0.12, 'sawtooth', 0.55);
    });
    await bake('fire_rail', 0.22, (c, nb) => {
      addTone(c, 980, 78, 0.2, 'sawtooth', 0.75);
      addTone(c, 1960, 390, 0.15, 'sine', 0.45);
      addNoise(c, nb, 0.05, 3200, 0.5, 'highpass');
    });
    await bake('fire_blade', 0.11, (c, nb) => {
      addTone(c, 2150, 880, 0.095, 'triangle', 0.75);
      addNoise(c, nb, 0.08, 4200, 0.55, 'bandpass');
    });
    await bake('pop_default', 0.1, (c, nb) => {
      addTone(c, 190, 55, 0.09, 'triangle', 0.75);
      addNoise(c, nb, 0.06, 900, 0.45);
    });
    await bake('pop_emp', 0.1, (c, nb) => {
      addTone(c, 420, 55, 0.09, 'triangle', 0.75);
      addNoise(c, nb, 0.06, 1400, 0.45);
    });
    await bake('pop_acid', 0.1, (c, nb) => {
      addTone(c, 300, 55, 0.09, 'triangle', 0.75);
      addNoise(c, nb, 0.06, 1100, 0.45);
    });
    await bake('explosion_fire', 0.45, (c, nb) => {
      addNoise(c, nb, 0.42, 520, 0.85);
      addTone(c, 130, 32, 0.36, 'sawtooth', 0.75);
    });
    await bake('explosion_emp', 0.45, (c, nb) => {
      addNoise(c, nb, 0.4, 2400, 0.75);
      addTone(c, 320, 38, 0.34, 'sawtooth', 0.7);
    });
    await bake('dash', 0.15, (c, nb) => {
      addNoise(c, nb, 0.14, 1600, 0.78, 'bandpass');
      addTone(c, 220, 620, 0.1, 'sine', 0.48);
    });
    await bake('reload', 0.16, (c) => {
      addTone(c, 520, 310, 0.04, 'square', 0.75, 0);
      addTone(c, 740, 1020, 0.045, 'square', 0.75, 0.095);
    });
    await bake('crit_hit', 0.065, (c) => addTone(c, 980, 1480, 0.055, 'triangle', 0.9));
    await bake('weapon_drop', 0.13, (c) => addTone(c, 210, 82, 0.12, 'triangle', 0.9));
    await bake('shrink_pop', 0.13, (c) => addTone(c, 900, 2100, 0.12, 'sine', 0.85));
    await bake('energizer_eat', 0.1, (c) => addTone(c, 320, 880, 0.09, 'square', 0.85));
    await bake('shatter_noise', 0.1, (c, nb) => addNoise(c, nb, 0.09, 4200, 0.85, 'highpass'));
    await bake('hurt_hull', 0.21, (c, nb) => {
      addTone(c, 190, 65, 0.2, 'sawtooth', 0.85);
      addNoise(c, nb, 0.11, 600, 0.65);
    });
    await bake('hurt_shield', 0.21, (c, nb) => {
      addTone(c, 480, 220, 0.2, 'sawtooth', 0.85);
      addNoise(c, nb, 0.11, 1800, 0.65);
    });
    await bake('llama_bleat', 0.31, (c) => {
      const osc = c.createOscillator();
      const lfo = c.createOscillator();
      const lfoGain = c.createGain();
      const filt = c.createBiquadFilter();
      const g = c.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(520, 0);
      osc.frequency.linearRampToValueAtTime(640, 0.08);
      osc.frequency.linearRampToValueAtTime(440, 0.26);
      lfo.frequency.value = 34;
      lfoGain.gain.value = 55;
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);
      filt.type = 'bandpass';
      filt.frequency.value = 1100;
      filt.Q.value = 2.6;
      g.gain.setValueAtTime(0.001, 0);
      g.gain.linearRampToValueAtTime(0.85, 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, 0.28);
      osc.connect(filt);
      filt.connect(g);
      g.connect(c.destination);
      osc.start(0);
      lfo.start(0);
      osc.stop(0.3);
      lfo.stop(0.3);
    });

    void this.noiseBuffer;
  }
}
