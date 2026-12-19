import { WEAPON_DEFS } from '../sim/data/weapons';
import { DAMAGE_TYPE_DEFS } from '../sim/data/damageTypes';
import { WORLD_H, WORLD_W, type DamageType, type InputDevice, type SimEvent } from '../sim/types';
import type { GameSim } from '../sim/GameSim';
import { PixelSprites } from './PixelSprites';
import { TerrainLayer } from './TerrainLayer';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  glow: boolean;
}

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

export interface PointLight {
  uvX: number;
  uvY: number;
  radius: number;
  intensity: number;
  r: number;
  g: number;
  b: number;
}

export interface ShockwaveUniform {
  uvX: number;
  uvY: number;
  radius: number;
  strength: number;
}

function hexToRgb01(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/**
 * Renders the game world at crisp retro pixel resolution onto dual offscreen canvases:
 * - sceneCanvas: terrain, persistent decals, pixel sprites, particles, HUD prompts, reticle
 * - emissiveCanvas: glow-only pass fed into the GLSL bloom blur shader
 */
export class CanvasScene {
  public readonly sceneCanvas: HTMLCanvasElement;
  public readonly emissiveCanvas: HTMLCanvasElement;
  private readonly sCtx: CanvasRenderingContext2D;
  private readonly eCtx: CanvasRenderingContext2D;
  private readonly sprites = new PixelSprites();
  public readonly terrain = new TerrainLayer();

  private particles: Particle[] = [];
  private texts: FloatingText[] = [];
  private camX = WORLD_W * 0.5;
  private camY = WORLD_H * 0.5;
  private shake = 0;
  private recoilX = 0;
  private recoilY = 0;
  public damageFlash = 0;
  public hitstopTimer = 0;

  public viewW = 480;
  public viewH = 270;
  // World-to-view scale (lower = chunkier crisp retro pixels)
  private readonly worldScale = 0.58;

  constructor() {
    this.sceneCanvas = document.createElement('canvas');
    this.emissiveCanvas = document.createElement('canvas');
    this.sceneCanvas.width = this.viewW;
    this.sceneCanvas.height = this.viewH;
    this.emissiveCanvas.width = this.viewW;
    this.emissiveCanvas.height = this.viewH;
    this.sCtx = this.sceneCanvas.getContext('2d')!;
    this.eCtx = this.emissiveCanvas.getContext('2d')!;
    this.sCtx.imageSmoothingEnabled = false;
    this.eCtx.imageSmoothingEnabled = false;
  }

  public resize(screenW: number, screenH: number): void {
    const aspect = Math.max(1.1, Math.min(2.4, screenW / Math.max(1, screenH)));
    const targetH = 340;
    this.viewH = targetH;
    this.viewW = Math.round(targetH * aspect);
    this.sceneCanvas.width = this.viewW;
    this.sceneCanvas.height = this.viewH;
    this.emissiveCanvas.width = this.viewW;
    this.emissiveCanvas.height = this.viewH;
    this.sCtx.imageSmoothingEnabled = false;
    this.eCtx.imageSmoothingEnabled = false;
  }

  public resetForNewLevel(themeIndex: number): void {
    this.terrain.reset(themeIndex);
    this.particles = [];
    this.texts = [];
  }

  public worldViewWidth(): number {
    return this.viewW / this.worldScale;
  }

  public worldViewHeight(): number {
    return this.viewH / this.worldScale;
  }

  public screenToWorld(normX: number, normY: number): { x: number; y: number } {
    const vw = this.worldViewWidth();
    const vh = this.worldViewHeight();
    return {
      x: this.camX - vw * 0.5 + normX * vw,
      y: this.camY - vh * 0.5 + normY * vh,
    };
  }

  public ingestEvents(events: readonly SimEvent[]): void {
    for (const ev of events) {
      switch (ev.type) {
        case 'fire': {
          const def = WEAPON_DEFS[ev.weaponId];
          const col = DAMAGE_TYPE_DEFS[ev.damageType].color;
          this.recoilX -= Math.cos(ev.angle) * def.recoil * 0.85;
          this.recoilY -= Math.sin(ev.angle) * def.recoil * 0.85;
          this.shake = Math.min(14, this.shake + def.recoil * 0.35);
          this.spawnBurst(ev.x, ev.y, 3, col, 90, 0.12, true);
          if (ev.damageType === 'bullet') {
            this.terrain.stampShellCasing(
              ev.x - Math.cos(ev.angle) * 10 + (Math.random() - 0.5) * 14,
              ev.y - Math.sin(ev.angle) * 10 + (Math.random() - 0.5) * 14
            );
          }
          break;
        }
        case 'hit': {
          const col = DAMAGE_TYPE_DEFS[ev.damageType].color;
          this.spawnBurst(ev.x, ev.y, 3, col, 110, 0.2, ev.isCrit);
          if (ev.isCrit || ev.amount >= 30) {
            this.texts.push({
              x: ev.x + (Math.random() - 0.5) * 14,
              y: ev.y - 10,
              vy: -42,
              text: ev.isCrit ? `${ev.amount}!` : `${ev.amount}`,
              color: ev.isCrit ? '#ffe875' : '#f8fafc',
              life: 0.48,
              maxLife: 0.48,
              scale: ev.isCrit ? 1.2 : 0.9,
            });
          }
          break;
        }
        case 'kill': {
          this.terrain.stampKillDecal(ev.x, ev.y, ev.enemyType, ev.radius, ev.damageType);
          const col = DAMAGE_TYPE_DEFS[ev.damageType].color;
          this.spawnBurst(ev.x, ev.y, ev.isBoss ? 48 : 12, col, ev.isBoss ? 260 : 145, ev.isBoss ? 0.75 : 0.38, true);
          this.spawnBurst(ev.x, ev.y, ev.isBoss ? 24 : 6, '#f8fafc', 120, 0.26, false);
          this.shake = Math.min(18, this.shake + (ev.isBoss ? 15 : 2.2));
          if (ev.isBoss) {
            this.hitstopTimer = 0.14;
          } else if (ev.radius >= 19) {
            this.hitstopTimer = 0.035;
          }
          break;
        }
        case 'combo': {
          this.texts.push({
            x: ev.x,
            y: ev.y - 18,
            vy: -36,
            text: ev.label,
            color: ev.color,
            life: 0.95,
            maxLife: 0.95,
            scale: 1.25,
          });
          this.spawnBurst(ev.x, ev.y, 14, ev.color, 180, 0.42, true);
          this.shake = Math.min(16, this.shake + 4.5);
          break;
        }
        case 'explosion': {
          this.terrain.stampExplosion(ev.x, ev.y, ev.radius, ev.damageType);
          const col = DAMAGE_TYPE_DEFS[ev.damageType].color;
          this.spawnBurst(ev.x, ev.y, 22, col, Math.max(120, ev.radius * 2.1), 0.45, true);
          this.shake = Math.min(16, this.shake + 5.5);
          break;
        }
        case 'dash': {
          this.spawnBurst(ev.x, ev.y, 10, '#22f3ff', 95, 0.28, true);
          break;
        }
        case 'rescue': {
          this.spawnBurst(ev.x, ev.y, 16, ev.kind === 'llama' ? '#ff2a6d' : '#4ade80', 130, 0.45, true);
          this.texts.push({
            x: ev.x,
            y: ev.y - 16,
            vy: -40,
            text: `${ev.kind === 'llama' ? 'LLAMA!' : 'SAVED!'} +${ev.points}`,
            color: ev.kind === 'llama' ? '#ff79c6' : '#80ed99',
            life: 1.05,
            maxLife: 1.05,
            scale: 1.15,
          });
          break;
        }
        case 'abduct_start': {
          this.spawnBurst(ev.x, ev.y, 10, ev.byBrain ? '#e879f9' : '#ff4d6d', 95, 0.35, true);
          this.texts.push({
            x: ev.x,
            y: ev.y - 20,
            vy: -32,
            text: ev.byBrain ? 'CAPTURED!' : 'GRABBED!',
            color: ev.byBrain ? '#f0abfc' : '#ff4d6d',
            life: 0.9,
            maxLife: 0.9,
            scale: 1.05,
          });
          break;
        }
        case 'abduct_freed': {
          this.spawnBurst(ev.x, ev.y, 12, '#22f3ff', 110, 0.35, true);
          this.texts.push({
            x: ev.x,
            y: ev.y - 18,
            vy: -36,
            text: 'FREED!',
            color: '#22f3ff',
            life: 0.9,
            maxLife: 0.9,
            scale: 1.1,
          });
          break;
        }
        case 'abduct_lost': {
          this.spawnBurst(ev.x, ev.y, 14, '#ff2a6d', 120, 0.42, true);
          this.texts.push({
            x: ev.x,
            y: ev.y - 18,
            vy: -34,
            text: 'ABDUCTED!',
            color: '#ff2a6d',
            life: 1.05,
            maxLife: 1.05,
            scale: 1.15,
          });
          break;
        }
        case 'convert': {
          this.spawnBurst(ev.x, ev.y, 18, '#ff1e56', 145, 0.48, true);
          this.texts.push({
            x: ev.x,
            y: ev.y - 18,
            vy: -36,
            text: 'MUTATED!',
            color: '#ff1e56',
            life: 1.05,
            maxLife: 1.05,
            scale: 1.2,
          });
          break;
        }
        case 'shatter': {
          this.spawnBurst(ev.x, ev.y, 16, '#7dd3fc', 165, 0.45, true);
          this.spawnBurst(ev.x, ev.y, 8, '#e0f2fe', 140, 0.38, true);
          break;
        }
        case 'energizer_eat': {
          this.spawnBurst(ev.x, ev.y, 14, '#ffe875', 145, 0.38, true);
          this.texts.push({
            x: ev.x,
            y: ev.y - 14,
            vy: -36,
            text: `CHOMP! +${ev.points}`,
            color: '#ffe875',
            life: 0.85,
            maxLife: 0.85,
            scale: 1.1,
          });
          break;
        }
        case 'shrink_pop': {
          this.spawnBurst(ev.x, ev.y, 12, '#c084fc', 135, 0.36, true);
          this.texts.push({
            x: ev.x,
            y: ev.y - 14,
            vy: -42,
            text: 'SHRUNK!',
            color: '#d8b4fe',
            life: 0.85,
            maxLife: 0.85,
            scale: 1.0,
          });
          break;
        }
        case 'pickup': {
          this.texts.push({
            x: ev.x,
            y: ev.y - 14,
            vy: -38,
            text: ev.label,
            color: ev.color,
            life: 0.85,
            maxLife: 0.85,
            scale: 1.05,
          });
          this.spawnBurst(ev.x, ev.y, 8, ev.color, 95, 0.3, true);
          break;
        }
        case 'player_hurt': {
          this.damageFlash = 1.0;
          this.shake = Math.min(18, this.shake + (ev.shielded ? 4.5 : 8.5));
          this.hitstopTimer = 0.04;
          this.spawnBurst(ev.x, ev.y, 12, ev.shielded ? '#38bdf8' : '#ff2a6d', 150, 0.32, true);
          break;
        }
        case 'wave_start': {
          this.resetForNewLevel((ev.level - 1) % 5);
          break;
        }
        case 'level_up': {
          this.spawnBurst(ev.x, ev.y, 20, '#ffe875', 165, 0.55, true);
          this.texts.push({
            x: ev.x,
            y: ev.y - 24,
            vy: -34,
            text: `LEVEL ${ev.level}!`,
            color: '#ffe875',
            life: 1.2,
            maxLife: 1.2,
            scale: 1.35,
          });
          break;
        }
        default:
          break;
      }
    }
  }

  private spawnBurst(
    x: number,
    y: number,
    count: number,
    color: string,
    speed: number,
    life: number,
    glow: boolean
  ): void {
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= 260) this.particles.shift();
      const a = Math.random() * Math.PI * 2;
      const spd = speed * (0.25 + Math.random() * 0.85);
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: Math.random() > 0.5 ? 3 : 2,
        color,
        life: life * (0.55 + Math.random() * 0.55),
        maxLife: life,
        glow,
      });
    }
  }

  public updateEffects(dt: number, sim: GameSim): void {
    if (this.hitstopTimer > 0) this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
    if (this.damageFlash > 0) this.damageFlash = Math.max(0, this.damageFlash - dt * 3.4);
    this.shake = Math.max(0, this.shake - dt * 28);
    this.recoilX *= Math.pow(0.001, dt);
    this.recoilY *= Math.pow(0.001, dt);

    // Smooth camera tracking player with gentle aim look-ahead
    const p = sim.player;
    const lookX = Math.cos(p.aimAngle) * 34;
    const lookY = Math.sin(p.aimAngle) * 26;
    let targetX = p.x + lookX;
    let targetY = p.y + lookY;

    const halfW = this.worldViewWidth() * 0.5;
    const halfH = this.worldViewHeight() * 0.5;
    if (halfW * 2 >= WORLD_W) targetX = WORLD_W * 0.5;
    else targetX = Math.max(halfW - 12, Math.min(WORLD_W - halfW + 12, targetX));
    if (halfH * 2 >= WORLD_H) targetY = WORLD_H * 0.5;
    else targetY = Math.max(halfH - 12, Math.min(WORLD_H - halfH + 12, targetY));

    const blend = Math.min(1, dt * 8.5);
    this.camX += (targetX - this.camX) * blend;
    this.camY += (targetY - this.camY) * blend;

    // Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i]!;
      pt.life -= dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= Math.pow(0.08, dt);
      pt.vy *= Math.pow(0.08, dt);
      if (pt.life <= 0) this.particles.splice(i, 1);
    }

    // Floating combat texts
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const ft = this.texts[i]!;
      ft.life -= dt;
      ft.y += ft.vy * dt;
      ft.vy *= Math.pow(0.25, dt);
      if (ft.life <= 0) this.texts.splice(i, 1);
    }
  }

  public render(
    sim: GameSim,
    showReticle: boolean,
    activeDevice: InputDevice = 'kbm'
  ): { lights: PointLight[]; shockwaves: ShockwaveUniform[] } {
    const sCtx = this.sCtx;
    const eCtx = this.eCtx;
    const w = this.viewW;
    const h = this.viewH;
    const scale = this.worldScale;

    sCtx.fillStyle = '#07080f';
    sCtx.fillRect(0, 0, w, h);
    eCtx.fillStyle = '#000000';
    eCtx.fillRect(0, 0, w, h);

    const sx = (Math.random() - 0.5) * this.shake * 1.4 + this.recoilX;
    const sy = (Math.random() - 0.5) * this.shake * 1.4 + this.recoilY;
    const originX = this.camX + sx - w / (2 * scale);
    const originY = this.camY + sy - h / (2 * scale);

    const toScreenX = (wx: number): number => Math.round((wx - originX) * scale);
    const toScreenY = (wy: number): number => Math.round((wy - originY) * scale);

    // 1. Draw persistent terrain floor with carnage decals
    sCtx.drawImage(
      this.terrain.canvas,
      originX,
      originY,
      w / scale,
      h / scale,
      0,
      0,
      w,
      h
    );

    const lights: PointLight[] = [];
    const addLight = (wx: number, wy: number, radiusWorld: number, hex: string, intensity: number): void => {
      if (lights.length >= 16) return;
      const uvX = (wx - originX) / (w / scale);
      const uvY = 1 - (wy - originY) / (h / scale);
      if (uvX < -0.25 || uvX > 1.25 || uvY < -0.25 || uvY > 1.25) return;
      const [r, g, b] = hexToRgb01(hex);
      lights.push({ uvX, uvY, radius: radiusWorld / (h / scale), intensity, r, g, b });
    };

    // 2. Ground hazard zones (fire, acid, poison, chrono time-slow bubble)
    for (const hz of sim.hazards) {
      const px = toScreenX(hz.x);
      const py = toScreenY(hz.y);
      const pr = Math.max(4, Math.round(hz.radius * scale));
      const fade = Math.min(1, hz.life / Math.min(1.0, hz.maxLife));
      const pulse = 0.88 + 0.12 * Math.sin(sim.time * 10 + hz.id);

      const col =
        hz.kind === 'fire'
          ? '#ff6a1a'
          : hz.kind === 'acid'
            ? '#7dff3b'
            : hz.kind === 'poison'
              ? '#42e66a'
              : '#b46cff';

      sCtx.save();
      sCtx.globalAlpha = (hz.kind === 'timeslow' ? 0.18 : 0.28) * fade;
      sCtx.fillStyle = col;
      sCtx.beginPath();
      sCtx.arc(px, py, pr * pulse, 0, Math.PI * 2);
      sCtx.fill();
      sCtx.strokeStyle = col;
      sCtx.lineWidth = hz.kind === 'timeslow' ? 1.5 : 1;
      sCtx.globalAlpha = 0.55 * fade;
      sCtx.stroke();
      sCtx.restore();

      eCtx.save();
      eCtx.globalAlpha = 0.3 * fade;
      eCtx.strokeStyle = col;
      eCtx.lineWidth = 2;
      eCtx.beginPath();
      eCtx.arc(px, py, pr * pulse, 0, Math.PI * 2);
      eCtx.stroke();
      eCtx.restore();

      addLight(hz.x, hz.y, hz.radius * 1.45, col, 0.5 * fade);
    }

    // 3. Pickups (XP gems, powerup orbs, weapon crates with elemental glow)
    for (const pk of sim.pickups) {
      const bob = Math.sin(pk.bobPhase) * 2.2;
      const px = toScreenX(pk.x);
      const py = toScreenY(pk.y + bob);

      if (pk.kind === 'xp') {
        sCtx.fillStyle = '#38bdf8';
        sCtx.fillRect(px - 2, py - 2, 4, 4);
        eCtx.fillStyle = '#22f3ff';
        eCtx.fillRect(px - 1, py - 1, 2, 2);
      } else if (pk.kind === 'powerup' && pk.powerupId) {
        const sp = this.sprites.powerups[pk.powerupId];
        const sz = 14;
        sCtx.drawImage(sp.canvas, px - sz / 2, py - sz / 2, sz, sz);
        eCtx.fillStyle = pk.powerupId === 'medkit' ? '#4ade80' : pk.powerupId === 'emp_nuke' ? '#22f3ff' : '#ffe875';
        eCtx.globalAlpha = 0.45;
        eCtx.beginPath();
        eCtx.arc(px, py, 7, 0, Math.PI * 2);
        eCtx.fill();
        eCtx.globalAlpha = 1;
      } else if (pk.kind === 'weapon' && pk.weaponId) {
        const def = WEAPON_DEFS[pk.weaponId];
        const isVolatile = pk.volatileTimer !== undefined;
        const flash = isVolatile && Math.floor(sim.time * 18) % 2 === 0;
        const drawCol = flash ? '#ffffff' : def.color;

        sCtx.fillStyle = 'rgba(0,0,0,0.45)';
        sCtx.fillRect(px - 7, py + 5, 14, 3);
        sCtx.drawImage(this.sprites.crate.canvas, px - 8, py - 7, 16, 14);
        sCtx.strokeStyle = drawCol;
        sCtx.lineWidth = 1.5;
        sCtx.strokeRect(px - 8, py - 7, 16, 14);

        eCtx.strokeStyle = drawCol;
        eCtx.lineWidth = 1.5;
        eCtx.strokeRect(px - 8, py - 7, 16, 14);

        sCtx.font = 'bold 6px monospace';
        sCtx.textAlign = 'center';
        sCtx.fillStyle = drawCol;
        sCtx.fillText(def.shortName, px, py - 10);

        addLight(pk.x, pk.y, 75, drawCol, isVolatile ? 1.1 : 0.45);
      }
    }

    // 4. Rescuable humans & cyber-llamas
    for (const s of sim.survivors) {
      const px = toScreenX(s.x);
      const py = toScreenY(s.y);
      const frame = Math.floor(s.animPhase) & 1;
      const sp = s.kind === 'llama' ? this.sprites.llamaFrames[frame]! : this.sprites.humanFrames[frame]!;
      const dw = sp.w * 1.45;
      const dh = sp.h * 1.45;
      sCtx.fillStyle = 'rgba(0,0,0,0.38)';
      sCtx.beginPath();
      sCtx.ellipse(px, py + dh * 0.42, 6, 3, 0, 0, Math.PI * 2);
      sCtx.fill();
      sCtx.drawImage(sp.canvas, Math.round(px - dw / 2), Math.round(py - dh / 2), dw, dh);
      if (s.kind === 'llama') {
        eCtx.fillStyle = '#ff2a6d';
        eCtx.fillRect(px - 2, py - dh * 0.3, 3, 2);
      }
      // Show unmistakable tether, progress ring, and HELP! callout when carried by an enemy
      if (s.capturedByEnemyId !== null) {
        const carrier = sim.enemies.find((e) => e.id === s.capturedByEnemyId);
        const isBrain = carrier?.type === 'brain';
        const maxT = isBrain ? 2.8 : 4.5;
        const pct = Math.min(1, s.captureTimer / maxT);
        const ringCol = isBrain ? '#e879f9' : '#ff2a6d';

        if (carrier) {
          const cx = toScreenX(carrier.x);
          const cy = toScreenY(carrier.y);
          eCtx.strokeStyle = ringCol;
          eCtx.lineWidth = 1.5;
          eCtx.beginPath();
          eCtx.moveTo(cx, cy);
          eCtx.lineTo(px, py);
          eCtx.stroke();
        }

        sCtx.strokeStyle = ringCol;
        sCtx.lineWidth = 1.5;
        sCtx.beginPath();
        sCtx.arc(px, py, 9, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2);
        sCtx.stroke();

        if (Math.floor(sim.time * 10) % 2 === 0) {
          sCtx.font = 'bold 6px monospace';
          sCtx.textAlign = 'center';
          sCtx.fillStyle = '#07080f';
          sCtx.fillText('HELP!', px + 1, py - 12);
          sCtx.fillStyle = '#ffe875';
          sCtx.fillText('HELP!', px, py - 13);
        }
        addLight(s.x, s.y, 70, ringCol, 0.75);
      }
    }

    // 5. Enemies & Bosses (with status indicators + telegraph lines)
    for (const e of sim.enemies) {
      const px = toScreenX(e.x);
      const py = toScreenY(e.y);
      const isBoss = e.tags.includes('boss');

      // Dash/laser telegraph line
      if (e.telegraphTimer > 0) {
        const len = isBoss ? 220 : 120;
        const tx = toScreenX(e.x + Math.cos(e.telegraphAngle) * len);
        const ty = toScreenY(e.y + Math.sin(e.telegraphAngle) * len);
        sCtx.save();
        sCtx.strokeStyle = 'rgba(255, 42, 109, 0.85)';
        sCtx.lineWidth = 2;
        sCtx.setLineDash([4, 3]);
        sCtx.beginPath();
        sCtx.moveTo(px, py);
        sCtx.lineTo(tx, ty);
        sCtx.stroke();
        sCtx.restore();
        eCtx.strokeStyle = '#ff2a6d';
        eCtx.beginPath();
        eCtx.moveTo(px, py);
        eCtx.lineTo(tx, ty);
        eCtx.stroke();
      }

      // Ground shadow
      sCtx.fillStyle = 'rgba(0, 0, 0, 0.42)';
      sCtx.beginPath();
      sCtx.ellipse(px, py + e.radius * scale * 0.72, e.radius * scale * 0.85, e.radius * scale * 0.35, 0, 0, Math.PI * 2);
      sCtx.fill();

      const frame = Math.floor(e.animPhase) & 1;
      const sprite =
        e.hitFlash > 0 ? this.sprites.enemyFlashes[e.type][frame]! : this.sprites.enemies[e.type][frame]!;
      const baseScale = isBoss ? 1.15 : e.type === 'nest' ? 1.12 : 1.55;
      const drawScale = baseScale * e.scale;
      const dw = Math.round(sprite.w * drawScale);
      const dh = Math.round(sprite.h * drawScale);

      // Elite variant glowing aura ring
      if (e.variant) {
        const vCol = e.variant === 'gold' ? '#ffe875' : e.variant === 'cobalt' ? '#38bdf8' : '#ff2a6d';
        sCtx.strokeStyle = vCol;
        sCtx.lineWidth = 1.5;
        sCtx.beginPath();
        sCtx.arc(px, py, e.radius * scale + 2, 0, Math.PI * 2);
        sCtx.stroke();
        eCtx.strokeStyle = vCol;
        eCtx.lineWidth = 2;
        eCtx.beginPath();
        eCtx.arc(px, py, e.radius * scale + 2, 0, Math.PI * 2);
        eCtx.stroke();
        addLight(e.x, e.y, 95, vCol, 0.55);
      }

      sCtx.drawImage(sprite.canvas, Math.round(px - dw / 2), Math.round(py - dh / 2), dw, dh);

      // Shield shimmer ring
      if (e.tags.includes('shielded')) {
        sCtx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
        sCtx.lineWidth = 1;
        sCtx.beginPath();
        sCtx.arc(px, py, e.radius * scale + 3, 0, Math.PI * 2);
        sCtx.stroke();
      }

      // Status aura pips
      if (e.burnTimer > 0) {
        eCtx.fillStyle = '#ff6a1a';
        eCtx.fillRect(px - 3, py - dh / 2 - 2, 3, 3);
      }
      if (e.acidTimer > 0) {
        sCtx.strokeStyle = '#7dff3b';
        sCtx.lineWidth = 1;
        sCtx.beginPath();
        sCtx.arc(px, py, e.radius * scale + 2, 0, Math.PI * 2);
        sCtx.stroke();
      }
      if (e.empStunTimer > 0) {
        eCtx.strokeStyle = '#22f3ff';
        eCtx.lineWidth = 1.5;
        eCtx.beginPath();
        eCtx.arc(px, py, e.radius * scale + 3, sim.time * 8, sim.time * 8 + Math.PI * 1.1);
        eCtx.stroke();
      }
      if (e.slowTimer > 0) {
        eCtx.strokeStyle = '#b46cff';
        eCtx.lineWidth = 1;
        eCtx.beginPath();
        eCtx.arc(px, py, e.radius * scale + 4, 0, Math.PI * 2);
        eCtx.stroke();
      }
      if (e.plagueTimer > 0) {
        sCtx.strokeStyle = '#7dff3b';
        sCtx.lineWidth = 1.5;
        sCtx.beginPath();
        sCtx.arc(px, py, e.radius * scale + 5, 0, Math.PI * 2);
        sCtx.stroke();
        eCtx.fillStyle = '#42e66a';
        eCtx.fillRect(px - 2, py - dh / 2 - 4, 4, 3);
      }
      if (e.evilEyeFrozen) {
        sCtx.strokeStyle = '#c084fc';
        sCtx.lineWidth = 1.5;
        sCtx.beginPath();
        sCtx.arc(px, py, e.radius * scale + 6, 0, Math.PI * 2);
        sCtx.stroke();
        eCtx.strokeStyle = '#c084fc';
        eCtx.lineWidth = 1.5;
        eCtx.beginPath();
        eCtx.arc(px, py, e.radius * scale + 6, 0, Math.PI * 2);
        eCtx.stroke();
      }
      if (sim.player.freezeTimer > 0 && !isBoss) {
        sCtx.fillStyle = 'rgba(125, 211, 252, 0.35)';
        sCtx.fillRect(px - dw / 2, py - dh / 2, dw, dh);
        eCtx.strokeStyle = '#7dd3fc';
        eCtx.lineWidth = 1.5;
        eCtx.strokeRect(px - dw / 2, py - dh / 2, dw, dh);
      }
      if (e.poisonStacks > 0) {
        for (let k = 0; k < e.poisonStacks; k++) {
          sCtx.fillStyle = '#42e66a';
          sCtx.fillRect(px - 6 + k * 3, py - dh / 2 - 4, 2, 2);
        }
      }

      // Tiny HP bar for wounded non-boss tough foes
      if (!isBoss && e.hp < e.maxHp && e.maxHp >= 65) {
        const bw = Math.max(12, Math.round(e.radius * scale * 1.6));
        sCtx.fillStyle = '#09090b';
        sCtx.fillRect(px - bw / 2, py - dh / 2 - 5, bw, 2);
        sCtx.fillStyle = '#ff4d6d';
        sCtx.fillRect(px - bw / 2, py - dh / 2 - 5, Math.max(1, Math.round(bw * (e.hp / e.maxHp))), 2);
      }

      if (isBoss) {
        addLight(e.x, e.y, 160, e.type === 'boss_omegatron' ? '#ff6a1a' : '#ff2a6d', 0.75);
      }
    }

    // 6. Player sprite + active weapon barrel + shield + dash ghost
    const p = sim.player;
    const ppx = toScreenX(p.x);
    const ppy = toScreenY(p.y);
    if (p.dashTimer > 0) {
      sCtx.globalAlpha = 0.4;
      sCtx.drawImage(this.sprites.playerFlash.canvas, ppx - p.dashDirX * 8 - 9, ppy - p.dashDirY * 8 - 8, 18, 16);
      sCtx.globalAlpha = 1;
      eCtx.fillStyle = '#22f3ff';
      eCtx.fillRect(ppx - 6, ppy - 6, 12, 12);
    }

    sCtx.fillStyle = 'rgba(0,0,0,0.45)';
    sCtx.beginPath();
    sCtx.ellipse(ppx, ppy + 7, 7, 3, 0, 0, Math.PI * 2);
    sCtx.fill();

    const pBlink = p.invulnTimer > 0 && Math.floor(sim.time * 18) % 2 === 0;
    if (!pBlink || p.dashTimer > 0) {
      const pFrame = Math.floor(p.walkCycle) & 1;
      const pSp = p.hitFlash > 0 ? this.sprites.playerFlash : this.sprites.playerFrames[pFrame]!;
      sCtx.drawImage(pSp.canvas, ppx - 9, ppy - 8, 18, 16);
    }

    // Rotating gun barrel colored by active weapon damage type
    const activeSlot = sim.getActiveSlot();
    const wDef = WEAPON_DEFS[activeSlot.weaponId];
    const gunX = ppx + Math.cos(p.aimAngle) * 11;
    const gunY = ppy + Math.sin(p.aimAngle) * 11;
    sCtx.strokeStyle = '#e2e8f0';
    sCtx.lineWidth = 3;
    sCtx.beginPath();
    sCtx.moveTo(ppx, ppy - 1);
    sCtx.lineTo(gunX, gunY - 1);
    sCtx.stroke();
    sCtx.strokeStyle = wDef.color;
    sCtx.lineWidth = 1.5;
    sCtx.beginPath();
    sCtx.moveTo(ppx + Math.cos(p.aimAngle) * 4, ppy - 1 + Math.sin(p.aimAngle) * 4);
    sCtx.lineTo(gunX, gunY - 1);
    sCtx.stroke();

    // Track D: Radioactive green proximity aura & Man Bomb charge ring
    if ((p.perks.radioactive ?? 0) > 0) {
      const rr = Math.round(115 * scale);
      sCtx.save();
      sCtx.globalAlpha = 0.14;
      sCtx.fillStyle = '#42e66a';
      sCtx.beginPath();
      sCtx.arc(ppx, ppy, rr, 0, Math.PI * 2);
      sCtx.fill();
      sCtx.globalAlpha = 0.45;
      sCtx.strokeStyle = '#42e66a';
      sCtx.lineWidth = 1;
      sCtx.stroke();
      sCtx.restore();
      eCtx.save();
      eCtx.globalAlpha = 0.25;
      eCtx.strokeStyle = '#42e66a';
      eCtx.beginPath();
      eCtx.arc(ppx, ppy, rr, 0, Math.PI * 2);
      eCtx.stroke();
      eCtx.restore();
    }
    if ((p.perks.man_bomb ?? 0) > 0 && p.standStillTimer > 0.15) {
      const pct = Math.min(1, p.standStillTimer / 3.0);
      sCtx.strokeStyle = '#ff2a6d';
      sCtx.lineWidth = 2;
      sCtx.beginPath();
      sCtx.arc(ppx, ppy, 15, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2);
      sCtx.stroke();
      eCtx.strokeStyle = '#ff2a6d';
      eCtx.beginPath();
      eCtx.arc(ppx, ppy, 15, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2);
      eCtx.stroke();
    }

    if (p.shield > 0) {
      sCtx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
      sCtx.lineWidth = 1.5;
      sCtx.beginPath();
      sCtx.arc(ppx, ppy, 12, 0, Math.PI * 2);
      sCtx.stroke();
      eCtx.strokeStyle = '#38bdf8';
      eCtx.beginPath();
      eCtx.arc(ppx, ppy, 12, 0, Math.PI * 2);
      eCtx.stroke();
    }
    if (p.energizerTimer > 0) {
      const pulse = 13 + Math.sin(sim.time * 18) * 2;
      sCtx.strokeStyle = '#ffe875';
      sCtx.lineWidth = 2;
      sCtx.beginPath();
      sCtx.arc(ppx, ppy, pulse, 0, Math.PI * 2);
      sCtx.stroke();
      eCtx.strokeStyle = '#ffe875';
      eCtx.lineWidth = 2.5;
      eCtx.beginPath();
      eCtx.arc(ppx, ppy, pulse, 0, Math.PI * 2);
      eCtx.stroke();
    }

    // Nearby weapon swap prompt (context-aware for Keyboard / Controller / Touch)
    if (p.nearbyWeaponPickupId !== null && p.slots.every((s) => s !== null)) {
      const pk = sim.pickups.find((x) => x.id === p.nearbyWeaponPickupId);
      if (pk?.weaponId) {
        const label =
          activeDevice === 'gamepad' ? '[X] SWAP' : activeDevice === 'touch' ? 'SWAP' : '[E] SWAP';
        const sx2 = toScreenX(pk.x);
        const sy2 = toScreenY(pk.y - 26);
        sCtx.font = 'bold 7px monospace';
        sCtx.textAlign = 'center';
        sCtx.fillStyle = '#07080f';
        sCtx.fillRect(sx2 - 24, sy2 - 7, 48, 9);
        sCtx.fillStyle = activeDevice === 'gamepad' ? '#22f3ff' : '#ffe875';
        sCtx.fillText(label, sx2, sy2);
      }
    }

    addLight(p.x, p.y, 130, p.overdriveTimer > 0 ? '#ffe875' : '#22f3ff', 0.42);

    // 7. Projectiles (glowing core + crisp shape)
    for (const pr of sim.projectiles) {
      const px = toScreenX(pr.x);
      const py = toScreenY(pr.y);
      const rad = Math.max(2, Math.round(pr.size * scale * 0.95));

      if (pr.damageType === 'laser' && pr.owner === 'player') {
        const ang = Math.atan2(pr.vy, pr.vx);
        const tx = px - Math.cos(ang) * 10;
        const ty = py - Math.sin(ang) * 10;
        sCtx.strokeStyle = '#ffffff';
        sCtx.lineWidth = 2;
        sCtx.beginPath();
        sCtx.moveTo(tx, ty);
        sCtx.lineTo(px, py);
        sCtx.stroke();
        eCtx.strokeStyle = pr.color;
        eCtx.lineWidth = 3.5;
        eCtx.beginPath();
        eCtx.moveTo(tx, ty);
        eCtx.lineTo(px, py);
        eCtx.stroke();
      } else {
        sCtx.fillStyle = pr.color;
        sCtx.beginPath();
        sCtx.arc(px, py, rad, 0, Math.PI * 2);
        sCtx.fill();
        if (pr.owner === 'enemy' || pr.isStormOrb || pr.empPulse) {
          sCtx.fillStyle = '#ffffff';
          sCtx.beginPath();
          sCtx.arc(px, py, Math.max(1, rad * 0.45), 0, Math.PI * 2);
          sCtx.fill();
        }
        eCtx.fillStyle = pr.color;
        eCtx.beginPath();
        eCtx.arc(px, py, rad + 1.2, 0, Math.PI * 2);
        eCtx.fill();
      }

      if (pr.empPulse || pr.isStormOrb || pr.explodeRadius) {
        addLight(pr.x, pr.y, 95, pr.color, 0.72);
      }
      if (pr.homing) {
        const ang = Math.atan2(pr.vy, pr.vx);
        eCtx.strokeStyle = '#ff6a1a';
        eCtx.lineWidth = 2;
        eCtx.beginPath();
        eCtx.moveTo(px - Math.cos(ang) * 9, py - Math.sin(ang) * 9);
        eCtx.lineTo(px, py);
        eCtx.stroke();
      }
    }

    // 8. Rail beams
    for (const bm of sim.beams) {
      const fade = Math.max(0, bm.life / bm.maxLife);
      const x1 = toScreenX(bm.x1);
      const y1 = toScreenY(bm.y1);
      const x2 = toScreenX(bm.x2);
      const y2 = toScreenY(bm.y2);

      sCtx.save();
      sCtx.globalAlpha = fade;
      sCtx.strokeStyle = '#ffffff';
      sCtx.lineWidth = Math.max(1, bm.width * fade * 0.55);
      sCtx.beginPath();
      sCtx.moveTo(x1, y1);
      sCtx.lineTo(x2, y2);
      sCtx.stroke();
      sCtx.restore();

      eCtx.save();
      eCtx.globalAlpha = fade;
      eCtx.strokeStyle = bm.color;
      eCtx.lineWidth = Math.max(2, bm.width * fade * 1.15);
      eCtx.beginPath();
      eCtx.moveTo(x1, y1);
      eCtx.lineTo(x2, y2);
      eCtx.stroke();
      eCtx.restore();
    }

    // 9. Lightning arcs
    for (const arc of sim.lightningArcs) {
      if (arc.points.length < 2) continue;
      const fade = Math.max(0, arc.life / arc.maxLife);
      const drawArc = (ctx: CanvasRenderingContext2D, color: string, width: number): void => {
        ctx.save();
        ctx.globalAlpha = fade;
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.moveTo(toScreenX(arc.points[0]!.x), toScreenY(arc.points[0]!.y));
        for (let k = 1; k < arc.points.length; k++) {
          ctx.lineTo(toScreenX(arc.points[k]!.x), toScreenY(arc.points[k]!.y));
        }
        ctx.stroke();
        ctx.restore();
      };
      drawArc(sCtx, '#e0f2fe', 1.5);
      drawArc(eCtx, arc.color, 3);
      const mid = arc.points[Math.floor(arc.points.length / 2)]!;
      addLight(mid.x, mid.y, 110, arc.color, 0.85 * fade);
    }

    // 10. Particles
    for (const pt of this.particles) {
      const fade = Math.max(0, pt.life / pt.maxLife);
      const px = toScreenX(pt.x);
      const py = toScreenY(pt.y);
      sCtx.globalAlpha = fade;
      sCtx.fillStyle = pt.color;
      sCtx.fillRect(px, py, pt.size, pt.size);
      if (pt.glow) {
        eCtx.globalAlpha = fade * 0.9;
        eCtx.fillStyle = pt.color;
        eCtx.fillRect(px, py, pt.size, pt.size);
      }
    }
    sCtx.globalAlpha = 1;
    eCtx.globalAlpha = 1;

    // 11. Shockwave rings
    const shockwaves: ShockwaveUniform[] = [];
    for (const sw of sim.shockwaves) {
      const fade = Math.max(0, sw.life / sw.maxLife);
      const px = toScreenX(sw.x);
      const py = toScreenY(sw.y);
      const pr = Math.max(2, sw.radius * scale);

      eCtx.save();
      eCtx.globalAlpha = fade * 0.85;
      eCtx.strokeStyle = sw.color;
      eCtx.lineWidth = 2.5;
      eCtx.beginPath();
      eCtx.arc(px, py, pr, 0, Math.PI * 2);
      eCtx.stroke();
      eCtx.restore();

      if (shockwaves.length < 8) {
        shockwaves.push({
          uvX: (sw.x - originX) / (w / scale),
          uvY: 1 - (sw.y - originY) / (h / scale),
          radius: sw.radius / (h / scale),
          strength: sw.strength * fade,
        });
      }
    }

    // 12. Floating damage & synergy combo text
    sCtx.textAlign = 'center';
    for (const ft of this.texts) {
      const fade = Math.max(0, ft.life / ft.maxLife);
      sCtx.save();
      sCtx.globalAlpha = fade;
      sCtx.font = `bold ${Math.round(7 * ft.scale)}px monospace`;
      const fx = toScreenX(ft.x);
      const fy = toScreenY(ft.y);
      sCtx.fillStyle = '#07080f';
      sCtx.fillText(ft.text, fx + 1, fy + 1);
      sCtx.fillStyle = ft.color;
      sCtx.fillText(ft.text, fx, fy);
      sCtx.restore();
    }

    // 13. Aim reticle + dynamic accuracy bloom + Sharpshooter laser sight + reload arc
    if (showReticle && sim.phase === 'playing') {
      // Sharpshooter laser sight line terminating at first hit enemy or arena edge
      if ((p.perks.sharpshooter ?? 0) > 0) {
        const ax = Math.cos(p.aimAngle);
        const ay = Math.sin(p.aimAngle);
        let bestT = 560;
        for (const e of sim.enemies) {
          const ex = e.x - p.x;
          const ey = e.y - p.y;
          const proj = ex * ax + ey * ay;
          if (proj <= 10 || proj >= bestT) continue;
          const perpSq = ex * ex + ey * ey - proj * proj;
          const r = e.radius + 4;
          if (perpSq <= r * r) bestT = proj;
        }
        const lx = toScreenX(p.x + ax * bestT);
        const ly = toScreenY(p.y + ay * bestT);
        sCtx.save();
        sCtx.globalAlpha = 0.55;
        sCtx.strokeStyle = '#ff2a6d';
        sCtx.lineWidth = 1;
        sCtx.beginPath();
        sCtx.moveTo(ppx + ax * 10, ppy + ay * 10 - 1);
        sCtx.lineTo(lx, ly);
        sCtx.stroke();
        sCtx.restore();

        eCtx.save();
        eCtx.globalAlpha = 0.6;
        eCtx.strokeStyle = '#ff2a6d';
        eCtx.lineWidth = 1.5;
        eCtx.beginPath();
        eCtx.moveTo(ppx + ax * 10, ppy + ay * 10 - 1);
        eCtx.lineTo(lx, ly);
        eCtx.stroke();
        eCtx.restore();
      }

      const rx = toScreenX(p.x + Math.cos(p.aimAngle) * 115);
      const ry = toScreenY(p.y + Math.sin(p.aimAngle) * 115);
      const gap = 2 + Math.round(p.spreadBloom * 22);
      const tick = 3;
      sCtx.strokeStyle = wDef.color;
      sCtx.lineWidth = 1;
      sCtx.beginPath();
      sCtx.moveTo(rx - gap - tick, ry);
      sCtx.lineTo(rx - gap, ry);
      sCtx.moveTo(rx + gap, ry);
      sCtx.lineTo(rx + gap + tick, ry);
      sCtx.moveTo(rx, ry - gap - tick);
      sCtx.lineTo(rx, ry - gap);
      sCtx.moveTo(rx, ry + gap);
      sCtx.lineTo(rx, ry + gap + tick);
      sCtx.stroke();

      if (activeSlot.reloadTimer > 0) {
        const pct = 1 - activeSlot.reloadTimer / Math.max(0.01, activeSlot.reloadDuration);
        sCtx.strokeStyle = '#ffe875';
        sCtx.lineWidth = 1.5;
        sCtx.beginPath();
        sCtx.arc(rx, ry, gap + 5, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2);
        sCtx.stroke();
      }
    }

    return { lights, shockwaves };
  }
}

export type { DamageType };
