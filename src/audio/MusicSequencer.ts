import type { SynthAudio } from './SynthAudio';

// Retro synthwave/arcade minor pentatonic scales (MIDI note numbers)
const BASS_NORMAL = [38, 38, 41, 38, 43, 38, 36, 38, 38, 38, 45, 43, 41, 41, 36, 38];
const BASS_BOSS = [36, 36, 36, 43, 39, 39, 36, 41, 36, 36, 48, 46, 43, 41, 39, 35];
const ARP_NORMAL = [62, 65, 69, 74, 72, 69, 65, 62, 60, 64, 67, 72, 69, 67, 64, 62];
const ARP_BOSS = [60, 63, 67, 72, 75, 72, 67, 63, 65, 68, 72, 77, 74, 71, 67, 62];

function midiToHz(m: number): number {
  return 440 * Math.pow(2, (m - 69) / 12);
}

/**
 * Adaptive lookahead procedural WebAudio step sequencer.
 * Shifts tempo and arrangement for boss fights and smoothly slows during Time-Slow.
 */
export class MusicSequencer {
  private stepIndex = 0;
  private accum = 0;
  private active = false;

  constructor(private readonly audio: SynthAudio) {}

  public setPlaying(playing: boolean): void {
    this.active = playing;
  }

  public update(dt: number, levelNumber: number, isBoss: boolean, timeSlowFactor: number): void {
    if (!this.active || !this.audio.ctx || !this.audio.musicGain || this.audio.muted) return;
    if (this.audio.ctx.state !== 'running') return;

    const baseBpm = isBoss ? 142 : Math.min(138, 118 + levelNumber * 1.8);
    const tempoScale = 1 - timeSlowFactor * 0.42;
    const stepDuration = 60 / (baseBpm * tempoScale) / 4; // 16th notes

    this.accum += dt;
    while (this.accum >= stepDuration) {
      this.accum -= stepDuration;
      this.triggerStep(this.stepIndex, isBoss, timeSlowFactor);
      this.stepIndex = (this.stepIndex + 1) % 16;
    }
  }

  private triggerStep(step: number, isBoss: boolean, timeSlowFactor: number): void {
    const ctx = this.audio.ctx!;
    const out = this.audio.musicGain!;
    const now = ctx.currentTime;

    // 1. Kick drum (4-on-the-floor)
    if (step % 4 === 0) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(145, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.11);
      g.gain.setValueAtTime(isBoss ? 0.34 : 0.26, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      osc.connect(g);
      g.connect(out);
      osc.start(now);
      osc.stop(now + 0.14);
    }

    // 2. Retro synth snare on 4 & 12
    if (step === 4 || step === 12) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(210, now);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.08);
      g.gain.setValueAtTime(0.14, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      osc.connect(g);
      g.connect(out);
      osc.start(now);
      osc.stop(now + 0.11);
    }

    // 3. Sawtooth driving bassline
    if (step % 2 === 0 || isBoss) {
      const note = (isBoss ? BASS_BOSS : BASS_NORMAL)[step]!;
      const osc = ctx.createOscillator();
      const filt = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(midiToHz(note), now);
      filt.type = 'lowpass';
      const cutoff = (isBoss ? 860 : 620) * (1 - timeSlowFactor * 0.55);
      filt.frequency.setValueAtTime(cutoff, now);
      filt.frequency.exponentialRampToValueAtTime(160, now + 0.13);
      g.gain.setValueAtTime(isBoss ? 0.2 : 0.15, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.connect(filt);
      filt.connect(g);
      g.connect(out);
      osc.start(now);
      osc.stop(now + 0.16);
    }

    // 4. Shimmering arpeggio lead
    if (step % 2 === 1 || isBoss) {
      const note = (isBoss ? ARP_BOSS : ARP_NORMAL)[step]!;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = isBoss ? 'square' : 'triangle';
      osc.frequency.setValueAtTime(midiToHz(note) * (1 - timeSlowFactor * 0.06), now);
      g.gain.setValueAtTime(isBoss ? 0.08 : 0.065, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.connect(g);
      g.connect(out);
      osc.start(now);
      osc.stop(now + 0.13);
    }
  }
}
