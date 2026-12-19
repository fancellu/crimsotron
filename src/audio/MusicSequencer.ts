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
 * Adaptive WebAudio hardware-clock lookahead step sequencer.
 * Shifts tempo and arrangement for boss fights, smoothly slows during Time-Slow,
 * caps active voices, and explicitly disconnects every finished node.
 */
export class MusicSequencer {
  private stepIndex = 0;
  private nextNoteTime = 0;
  private active = false;
  private activeMusicVoices = 0;
  private readonly maxMusicVoices = 14;

  constructor(private readonly audio: SynthAudio) {}

  public setPlaying(playing: boolean): void {
    this.active = playing;
    if (playing) {
      // Snap cleanly on resume so there is never a catch-up burst after pause/tab switch
      this.nextNoteTime = 0;
    }
  }

  public update(_dt: number, levelNumber: number, isBoss: boolean, timeSlowFactor: number): void {
    if (!this.active || !this.audio.ctx || !this.audio.musicGain || this.audio.muted) return;
    if (this.audio.ctx.state !== 'running') return;

    const now = this.audio.ctx.currentTime;
    const baseBpm = isBoss ? 142 : Math.min(138, 118 + levelNumber * 1.8);
    const tempoScale = 1 - timeSlowFactor * 0.42;
    const stepDuration = 60 / (baseBpm * tempoScale) / 4; // 16th notes

    // Prevent catch-up spirals if the tab lagged or paused
    if (this.nextNoteTime <= 0 || this.nextNoteTime < now - 0.12) {
      this.nextNoteTime = now + 0.05;
    }

    const lookahead = 0.11;
    for (let steps = 0; steps < 2 && this.nextNoteTime < now + lookahead; steps++) {
      this.triggerStep(this.stepIndex, this.nextNoteTime, isBoss, timeSlowFactor);
      this.nextNoteTime += stepDuration;
      this.stepIndex = (this.stepIndex + 1) % 16;
    }
  }

  private reserveVoice(): boolean {
    if (this.activeMusicVoices >= this.maxMusicVoices) return false;
    this.activeMusicVoices++;
    return true;
  }

  private releaseVoice(nodes: AudioNode[]): void {
    for (const n of nodes) {
      try {
        n.disconnect();
      } catch {
        // Already disconnected
      }
    }
    this.activeMusicVoices = Math.max(0, this.activeMusicVoices - 1);
  }

  private triggerStep(step: number, time: number, isBoss: boolean, timeSlowFactor: number): void {
    const ctx = this.audio.ctx!;
    const out = this.audio.musicGain!;

    // 1. Kick drum (4-on-the-floor)
    if (step % 4 === 0 && this.reserveVoice()) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(145, time);
      osc.frequency.exponentialRampToValueAtTime(42, time + 0.11);
      g.gain.setValueAtTime(isBoss ? 0.34 : 0.26, time);
      g.gain.exponentialRampToValueAtTime(0.001, time + 0.13);
      osc.connect(g);
      g.connect(out);
      osc.onended = () => this.releaseVoice([osc, g]);
      osc.start(time);
      osc.stop(time + 0.14);
    }

    // 2. Retro synth snare on 4 & 12
    if ((step === 4 || step === 12) && this.reserveVoice()) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(210, time);
      osc.frequency.exponentialRampToValueAtTime(95, time + 0.08);
      g.gain.setValueAtTime(0.14, time);
      g.gain.exponentialRampToValueAtTime(0.001, time + 0.1);
      osc.connect(g);
      g.connect(out);
      osc.onended = () => this.releaseVoice([osc, g]);
      osc.start(time);
      osc.stop(time + 0.11);
    }

    // 3. Sawtooth driving bassline
    if ((step % 2 === 0 || isBoss) && this.reserveVoice()) {
      const note = (isBoss ? BASS_BOSS : BASS_NORMAL)[step]!;
      const osc = ctx.createOscillator();
      const filt = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(midiToHz(note), time);
      filt.type = 'lowpass';
      const cutoff = (isBoss ? 860 : 620) * (1 - timeSlowFactor * 0.55);
      filt.frequency.setValueAtTime(cutoff, time);
      filt.frequency.exponentialRampToValueAtTime(160, time + 0.13);
      g.gain.setValueAtTime(isBoss ? 0.2 : 0.15, time);
      g.gain.exponentialRampToValueAtTime(0.001, time + 0.14);
      osc.connect(filt);
      filt.connect(g);
      g.connect(out);
      osc.onended = () => this.releaseVoice([osc, filt, g]);
      osc.start(time);
      osc.stop(time + 0.16);
    }

    // 4. Shimmering arpeggio lead
    if ((step % 2 === 1 || isBoss) && this.reserveVoice()) {
      const note = (isBoss ? ARP_BOSS : ARP_NORMAL)[step]!;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = isBoss ? 'square' : 'triangle';
      osc.frequency.setValueAtTime(midiToHz(note) * (1 - timeSlowFactor * 0.06), time);
      g.gain.setValueAtTime(isBoss ? 0.08 : 0.065, time);
      g.gain.exponentialRampToValueAtTime(0.001, time + 0.12);
      osc.connect(g);
      g.connect(out);
      osc.onended = () => this.releaseVoice([osc, g]);
      osc.start(time);
      osc.stop(time + 0.13);
    }
  }
}
