import type { DamageType, SimEvent } from '../sim/types';

/**
 * Pure procedural WebAudio API sound synthesizer.
 * Zero external audio files. Uses a DynamicsCompressorNode master bus,
 * separate SFX/Music gain nodes, and voice throttling for dense gunfire.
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
  private lastFireSound = 0;
  private lastHitSound = 0;
  private lastLightningSound = 0;
  private lastExplosionSound = 0;

  public unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      this.ctx = ctx;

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

      // Shared white noise buffer for explosions, flames, snares, clicks
      const len = ctx.sampleRate * 1.2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buf;
    } catch {
      this.ctx = null;
    }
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

  public handleEvents(events: readonly SimEvent[]): void {
    if (!this.ctx || !this.sfxGain || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    for (const ev of events) {
      switch (ev.type) {
        case 'fire':
          if (now - this.lastFireSound >= 0.042) {
            this.lastFireSound = now;
            this.playFire(ev.damageType);
          }
          break;
        case 'hit':
          if (now - this.lastHitSound >= 0.055 && ev.isCrit) {
            this.lastHitSound = now;
            this.playTone(980, 1480, 0.055, 'triangle', 0.14);
          }
          break;
        case 'kill':
          if (ev.isBoss) {
            this.playExplosion(1.6, 'fire');
            this.playArpeggio([220, 277, 330, 440, 554, 659], 0.075, 'sawtooth', 0.2);
          } else if (now - this.lastExplosionSound >= 0.045) {
            this.lastExplosionSound = now;
            this.playPop(ev.damageType);
          }
          break;
        case 'explosion':
          if (now - this.lastExplosionSound >= 0.05) {
            this.lastExplosionSound = now;
            this.playExplosion(Math.min(1.4, ev.radius / 90), ev.damageType);
          }
          break;
        case 'lightning':
          if (now - this.lastLightningSound >= 0.06) {
            this.lastLightningSound = now;
            this.playLightningZap();
          }
          break;
        case 'combo':
          this.playArpeggio([523, 659, 784, 1046], 0.045, 'square', 0.18);
          break;
        case 'dash':
          this.playDash();
          break;
        case 'reload':
          this.playReload();
          break;
        case 'weapon_drop':
          this.playTone(210, 82, 0.12, 'triangle', 0.22);
          break;
        case 'weapon_swap':
          this.playArpeggio([440, 554, 659], 0.04, 'square', 0.15);
          break;
        case 'pickup':
          if (ev.kind === 'xp') {
            this.playTone(760, 1120, 0.05, 'sine', 0.08);
          } else if (ev.kind === 'weapon') {
            this.playArpeggio([440, 554, 659], 0.04, 'square', 0.15);
          } else {
            this.playArpeggio([523, 659, 784, 987], 0.05, 'triangle', 0.18);
          }
          break;
        case 'rescue':
          if (ev.kind === 'llama') {
            this.playLlamaBleat();
          } else {
            this.playArpeggio([587, 784, 1046], 0.048, 'triangle', 0.18);
          }
          break;
        case 'abduct_start':
          this.playArpeggio(ev.byBrain ? [660, 494, 660] : [520, 420], 0.055, 'square', 0.13);
          break;
        case 'abduct_freed':
          this.playArpeggio([440, 587, 880], 0.045, 'triangle', 0.16);
          break;
        case 'abduct_lost':
        case 'convert':
          this.playTone(620, 140, 0.24, 'sawtooth', 0.2);
          break;
        case 'shatter':
          this.playArpeggio([1320, 1760, 2200], 0.025, 'triangle', 0.14);
          this.playNoise(0.09, 4200, 0.14, 'highpass');
          break;
        case 'energizer_eat':
          this.playTone(320, 880, 0.09, 'square', 0.18);
          break;
        case 'shrink_pop':
          this.playTone(900, 2100, 0.12, 'sine', 0.16);
          break;
        case 'player_hurt':
          this.playTone(ev.shielded ? 480 : 190, ev.shielded ? 220 : 65, 0.2, 'sawtooth', 0.28);
          this.playNoise(0.11, ev.shielded ? 1800 : 600, 0.2);
          break;
        case 'level_up':
          this.playArpeggio([392, 494, 587, 784, 988], 0.06, 'square', 0.2);
          break;
        case 'wave_start':
          this.playArpeggio(ev.isBoss ? [146, 174, 220, 146] : [261, 330, 392, 523], 0.085, 'sawtooth', 0.16);
          break;
        case 'level_clear':
          this.playArpeggio([523, 659, 784, 1046, 1318], 0.075, 'triangle', 0.2);
          break;
        case 'victory':
          this.playArpeggio([261, 330, 392, 523, 659, 784, 1046], 0.09, 'square', 0.22);
          break;
        case 'game_over':
          this.playArpeggio([330, 294, 261, 220, 174], 0.14, 'sawtooth', 0.22);
          break;
        default:
          break;
      }
    }
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    volume: number
  ): void {
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(30, freqStart), now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), now + duration);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(this.sfxGain!);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  private playNoise(duration: number, filterFreq: number, volume: number, type: BiquadFilterType = 'lowpass'): void {
    if (!this.noiseBuffer || !this.ctx || !this.sfxGain) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filt = ctx.createBiquadFilter();
    filt.type = type;
    filt.frequency.setValueAtTime(filterFreq, now);
    filt.frequency.exponentialRampToValueAtTime(Math.max(60, filterFreq * 0.25), now + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    src.connect(filt);
    filt.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  private playArpeggio(notes: number[], stepSec: number, type: OscillatorType, volume: number): void {
    const ctx = this.ctx!;
    const start = ctx.currentTime;
    notes.forEach((hz, i) => {
      const t = start + i * stepSec;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(hz, t);
      gain.gain.setValueAtTime(volume, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + stepSec * 1.6);
      osc.connect(gain);
      gain.connect(this.sfxGain!);
      osc.start(t);
      osc.stop(t + stepSec * 1.7);
    });
  }

  private playFire(damageType: DamageType): void {
    const jitter = 0.94 + Math.random() * 0.12;
    switch (damageType) {
      case 'bullet':
        this.playTone(260 * jitter, 75, 0.075, 'square', 0.14);
        this.playNoise(0.045, 2200, 0.1, 'bandpass');
        break;
      case 'fire':
        this.playNoise(0.11, 950 * jitter, 0.14, 'bandpass');
        break;
      case 'laser':
        this.playTone(1350 * jitter, 240, 0.11, 'sawtooth', 0.13);
        break;
      case 'acid':
        this.playTone(440 * jitter, 180, 0.09, 'triangle', 0.14);
        this.playNoise(0.06, 1400, 0.08, 'highpass');
        break;
      case 'emp':
        this.playTone(620 * jitter, 90, 0.22, 'sawtooth', 0.18);
        this.playTone(1240 * jitter, 310, 0.18, 'sine', 0.12);
        break;
      case 'timeslow':
        this.playTone(540 * jitter, 190, 0.16, 'sine', 0.15);
        this.playTone(810 * jitter, 270, 0.16, 'triangle', 0.08);
        break;
      case 'poison':
        this.playTone(580 * jitter, 260, 0.065, 'square', 0.1);
        break;
      case 'lightning':
        this.playLightningZap();
        break;
    }
  }

  private playLightningZap(): void {
    this.playTone(1650 + Math.random() * 400, 260, 0.075, 'sawtooth', 0.12);
    this.playNoise(0.06, 3600, 0.12, 'highpass');
  }

  private playPop(damageType: DamageType): void {
    const pitch = damageType === 'emp' ? 420 : damageType === 'acid' ? 300 : 190;
    this.playTone(pitch * (0.9 + Math.random() * 0.2), 55, 0.09, 'triangle', 0.16);
    this.playNoise(0.06, 900, 0.09);
  }

  private playExplosion(scale: number, damageType: DamageType): void {
    const dur = 0.24 + scale * 0.22;
    this.playNoise(dur, damageType === 'emp' ? 2400 : 520, Math.min(0.32, 0.18 * scale));
    this.playTone(damageType === 'emp' ? 320 : 130, 32, dur * 0.9, 'sawtooth', Math.min(0.26, 0.16 * scale));
  }

  private playDash(): void {
    this.playNoise(0.14, 1600, 0.16, 'bandpass');
    this.playTone(220, 620, 0.1, 'sine', 0.1);
  }

  private playReload(): void {
    this.playTone(520, 310, 0.04, 'square', 0.1);
    setTimeout(() => {
      if (this.ctx && !this.muted && this.ctx.state === 'running') {
        this.playTone(740, 1020, 0.045, 'square', 0.1);
      }
    }, 90);
  }

  /** Cheeky Llamatron-inspired retro synth llama bleat! */
  private playLlamaBleat(): void {
    if (!this.ctx || !this.sfxGain) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.linearRampToValueAtTime(640, now + 0.08);
    osc.frequency.linearRampToValueAtTime(440, now + 0.26);

    lfo.frequency.value = 34;
    lfoGain.gain.value = 55;
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    const filt = ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.value = 1100;
    filt.Q.value = 2.6;

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.22, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

    osc.connect(filt);
    filt.connect(gain);
    gain.connect(this.sfxGain);

    osc.start(now);
    lfo.start(now);
    osc.stop(now + 0.3);
    lfo.stop(now + 0.3);
  }
}
