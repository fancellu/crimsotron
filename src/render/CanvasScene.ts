import { WEAPON_DEFS } from '../sim/data/weapons';
import { ENEMY_DEFS } from '../sim/data/enemies';
import { DAMAGE_TYPE_DEFS } from '../sim/data/damageTypes';
import { ARENA_MARGIN, type GameSim } from '../sim/GameSim';
import { WORLD_H, WORLD_W, type DamageType, type InputDevice, type PlayerAvatar, type SimEvent } from '../sim/types';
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

const hexRgbCache = new Map<string, readonly [number, number, number]>();
function hexToRgb01(hex: string): readonly [number, number, number] {
  let cached = hexRgbCache.get(hex);
  if (!cached) {
    const clean = hex.charCodeAt(0) === 35 ? hex.slice(1) : hex;
    const n = parseInt(clean, 16);
    cached = [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
    hexRgbCache.set(hex, cached);
  }
  return cached;
}

const TELEGRAPH_DASH: number[] = [4, 3];
const MAX_PARTICLES = 260;
const MAX_TEXTS = 40;
const MAX_LIGHTS = 16;
const MAX_SHOCKWAVES = 8;
const FLOYD_RAINBOW = ['#ff2a6d', '#ff6a1a', '#ffe875', '#4ade80', '#22f3ff', '#c084fc'] as const;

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
  private particleCursor = 0;
  private texts: FloatingText[] = [];
  private readonly fontCache = new Map<number, string>();
  private readonly lightsPool: PointLight[] = Array.from({ length: MAX_LIGHTS }, () => ({
    uvX: 0,
    uvY: 0,
    radius: 0,
    intensity: 0,
    r: 0,
    g: 0,
    b: 0,
  }));
  private readonly shockwavesPool: ShockwaveUniform[] = Array.from({ length: MAX_SHOCKWAVES }, () => ({
    uvX: 0,
    uvY: 0,
    radius: 0,
    strength: 0,
  }));
  private lightCount = 0;
  private shockwaveCount = 0;
  private originX = 0;
  private originY = 0;
  private camX = WORLD_W * 0.5;
  private camY = WORLD_H * 0.5;
  private shake = 0;
  private recoilX = 0;
  private recoilY = 0;
  public damageFlash = 0;
  public hitstopTimer = 0;
  private hitstopCooldown = 0;
  public playerAvatar: PlayerAvatar = 'soldier';
  /** Blood quantity multiplier: 1 normally, more with the Bloody Mess perk (synced each render). */
  private goreScale = 1;
  private chromaStrobeTimer = 0;

  public triggerChromaStrobe(duration: number): void {
    this.chromaStrobeTimer = Math.max(this.chromaStrobeTimer, duration);
  }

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
    this.particles.length = 0;
    this.particleCursor = 0;
    this.texts.length = 0;
  }

  private pushText(
    x: number,
    y: number,
    vy: number,
    text: string,
    color: string,
    life: number,
    scale: number
  ): void {
    if (this.texts.length >= MAX_TEXTS) {
      this.texts.shift();
    }
    this.texts.push({ x, y, vy, text, color, life, maxLife: life, scale });
  }

  private toScreenX(wx: number): number {
    return Math.round((wx - this.originX) * this.worldScale);
  }

  private toScreenY(wy: number): number {
    return Math.round((wy - this.originY) * this.worldScale);
  }

  private addLight(wx: number, wy: number, radiusWorld: number, hex: string, intensity: number): void {
    if (this.lightCount >= MAX_LIGHTS) return;
    const vw = this.viewW / this.worldScale;
    const vh = this.viewH / this.worldScale;
    const uvX = (wx - this.originX) / vw;
    const uvY = 1 - (wy - this.originY) / vh;
    if (uvX < -0.25 || uvX > 1.25 || uvY < -0.25 || uvY > 1.25) return;
    const rgb = hexToRgb01(hex);
    const slot = this.lightsPool[this.lightCount++]!;
    slot.uvX = uvX;
    slot.uvY = uvY;
    slot.radius = radiusWorld / vh;
    slot.intensity = intensity;
    slot.r = rgb[0];
    slot.g = rgb[1];
    slot.b = rgb[2];
  }

  private drawArcPath(
    ctx: CanvasRenderingContext2D,
    points: Array<{ x: number; y: number }>,
    color: string,
    width: number,
    fade: number
  ): void {
    ctx.globalAlpha = fade;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(this.toScreenX(points[0]!.x), this.toScreenY(points[0]!.y));
    for (let k = 1; k < points.length; k++) {
      ctx.lineTo(this.toScreenX(points[k]!.x), this.toScreenY(points[k]!.y));
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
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
          if (ev.resisted) {
            this.spawnBurst(ev.x, ev.y, 2, '#94a3b8', 75, 0.18, false);
            if (Math.random() < 0.45) {
              this.pushText(
                ev.x + (Math.random() - 0.5) * 14,
                ev.y - 10,
                -36,
                ev.damageType === 'poison' ? 'IMMUNE' : 'RESIST',
                '#94a3b8',
                0.48,
                0.8
              );
            }
            break;
          }
          const col = DAMAGE_TYPE_DEFS[ev.damageType].color;
          this.spawnBurst(ev.x, ev.y, ev.isDot ? 1 : 3, col, ev.isDot ? 65 : 110, ev.isDot ? 0.16 : 0.2, ev.isCrit);
          const tags = ENEMY_DEFS[ev.targetType].tags;
          if (tags.includes('bio')) {
            // Crimsonland blood: red spray on every direct hit, drips on the floor; DoT bleeds occasionally
            if (!ev.isDot) {
              this.spawnBurst(ev.x, ev.y, 3, '#c1121f', 90, 0.22, false);
              this.terrain.stampBloodDrip(ev.x, ev.y, ev.dirX ?? 0, ev.dirY ?? 0, this.goreScale);
            } else if (Math.random() < 0.35 * this.goreScale) {
              this.terrain.stampBloodDrip(ev.x, ev.y, 0, 0, 0.5);
            }
          } else if (!ev.isDot && tags.includes('robot')) {
            this.spawnBurst(ev.x, ev.y, 2, '#e2e8f0', 115, 0.14, true);
          }
          if (ev.isCrit || ev.amount >= 30) {
            this.pushText(
              ev.x + (Math.random() - 0.5) * 14,
              ev.y - 10,
              -42,
              ev.isCrit ? `${ev.amount}!` : `${ev.amount}`,
              ev.isCrit ? '#ffe875' : '#f8fafc',
              0.48,
              ev.isCrit ? 1.2 : 0.9
            );
          }
          break;
        }
        case 'kill': {
          this.terrain.stampKillDecal(
            ev.x,
            ev.y,
            ev.enemyType,
            ev.radius,
            ev.damageType,
            ev.dirX ?? 0,
            ev.dirY ?? 0,
            this.goreScale
          );
          if (ENEMY_DEFS[ev.enemyType].tags.includes('bio')) {
            this.spawnBurst(ev.x, ev.y, Math.round((ev.isBoss ? 30 : 10) * this.goreScale), '#9d0208', 150, 0.4, false);
          }
          const col = DAMAGE_TYPE_DEFS[ev.damageType].color;
          this.spawnBurst(ev.x, ev.y, ev.isBoss ? 48 : 12, col, ev.isBoss ? 260 : 145, ev.isBoss ? 0.75 : 0.38, true);
          this.spawnBurst(ev.x, ev.y, ev.isBoss ? 24 : 6, '#f8fafc', 120, 0.26, false);
          this.shake = Math.min(18, this.shake + (ev.isBoss ? 15 : 2.2));
          if (ev.isBoss) {
            this.hitstopTimer = 0.14;
            this.hitstopCooldown = 0.35;
          } else if (ev.radius >= 19 && this.hitstopCooldown <= 0) {
            this.hitstopTimer = 0.035;
            this.hitstopCooldown = 0.28;
          }
          break;
        }
        case 'combo': {
          this.pushText(ev.x, ev.y - 18, -36, ev.label, ev.color, 0.95, 1.25);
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
          if (this.playerAvatar === 'llama') {
            this.spawnBurst(ev.x, ev.y, 6, '#ff2a6d', 110, 0.3, true);
          }
          break;
        }
        case 'rescue': {
          const isBeastie = ev.kind !== 'human';
          const label =
            ev.kind === 'llama'
              ? 'LLAMA!'
              : ev.kind === 'sheep'
                ? 'BAA!'
                : ev.kind === 'goat'
                  ? 'GOAT!'
                  : ev.kind === 'camel'
                    ? 'CAMEL!'
                    : 'SAVED!';
          const flair = isBeastie ? (ev.combo >= 5 ? ' GROOVY!' : ev.combo >= 3 ? ' MINT!' : '') : '';
          if (isBeastie && ev.combo >= 4) {
            this.triggerChromaStrobe(1.2);
          }
          this.spawnBurst(ev.x, ev.y, 16, isBeastie ? '#ff2a6d' : '#4ade80', 130, 0.45, true);
          this.pushText(
            ev.x,
            ev.y - 16,
            -40,
            `${label}${flair} +${ev.points}`,
            isBeastie ? '#ff79c6' : '#80ed99',
            1.05,
            ev.combo >= 5 ? 1.3 : 1.15
          );
          break;
        }
        case 'abduct_start': {
          this.spawnBurst(ev.x, ev.y, 10, ev.byBrain ? '#e879f9' : '#ff4d6d', 95, 0.35, true);
          this.pushText(
            ev.x,
            ev.y - 20,
            -32,
            ev.byBrain ? 'CAPTURED!' : 'GRABBED!',
            ev.byBrain ? '#f0abfc' : '#ff4d6d',
            0.9,
            1.05
          );
          break;
        }
        case 'abduct_freed': {
          this.spawnBurst(ev.x, ev.y, 12, '#22f3ff', 110, 0.35, true);
          this.pushText(ev.x, ev.y - 18, -36, 'FREED!', '#22f3ff', 0.9, 1.1);
          break;
        }
        case 'abduct_lost': {
          this.spawnBurst(ev.x, ev.y, 14, '#ff2a6d', 120, 0.42, true);
          this.pushText(ev.x, ev.y - 18, -34, 'ABDUCTED!', '#ff2a6d', 1.05, 1.15);
          break;
        }
        case 'convert': {
          this.spawnBurst(ev.x, ev.y, 18, '#ff1e56', 145, 0.48, true);
          this.pushText(ev.x, ev.y - 18, -36, 'MUTATED!', '#ff1e56', 1.05, 1.2);
          break;
        }
        case 'shatter': {
          this.spawnBurst(ev.x, ev.y, 16, '#7dd3fc', 165, 0.45, true);
          this.spawnBurst(ev.x, ev.y, 8, '#e0f2fe', 140, 0.38, true);
          break;
        }
        case 'energizer_eat': {
          this.spawnBurst(ev.x, ev.y, 14, '#ffe875', 145, 0.38, true);
          this.pushText(ev.x, ev.y - 14, -36, `CHOMP! +${ev.points}`, '#ffe875', 0.85, 1.1);
          break;
        }
        case 'shrink_pop': {
          this.spawnBurst(ev.x, ev.y, 12, '#c084fc', 135, 0.36, true);
          this.pushText(ev.x, ev.y - 14, -42, 'SHRUNK!', '#d8b4fe', 0.85, 1.0);
          break;
        }
        case 'pickup': {
          if (ev.label.startsWith('FLOYD')) {
            this.triggerChromaStrobe(3.2);
            const rainbow = ['#ff2a6d', '#ffe875', '#4ade80', '#22f3ff', '#c084fc'];
            for (const c of rainbow) {
              this.spawnBurst(ev.x, ev.y, 6, c, 155, 0.55, true);
            }
            this.pushText(ev.x, ev.y - 16, -44, 'FLOYD! GROOVY! +2500', '#ffe875', 1.25, 1.3);
          } else if (ev.label.includes('SMART BOMB') || ev.label.includes('NUKE')) {
            this.triggerChromaStrobe(2.2);
            this.pushText(ev.x, ev.y - 14, -38, ev.label, ev.color, 0.95, 1.15);
            this.pushText(ev.x, ev.y - 30, -48, 'ZAP-O-RAMA!', '#22f3ff', 1.1, 1.25);
            this.spawnBurst(ev.x, ev.y, 12, ev.color, 130, 0.4, true);
          } else {
            this.pushText(ev.x, ev.y - 14, -38, ev.label, ev.color, 0.85, 1.05);
            this.spawnBurst(ev.x, ev.y, 8, ev.color, 95, 0.3, true);
          }
          break;
        }
        case 'player_hurt': {
          this.damageFlash = 1.0;
          this.shake = Math.min(18, this.shake + (ev.shielded ? 4.5 : 8.5));
          this.hitstopTimer = 0.04;
          this.spawnBurst(ev.x, ev.y, 12, ev.shielded ? '#38bdf8' : '#ff2a6d', 150, 0.32, true);
          break;
        }
        case 'mset_shriek': {
          this.spawnBurst(ev.x, ev.y, 8, '#e879f9', 120, 0.28, true);
          this.pushText(ev.x, ev.y - 16, -34, 'M-SET!', '#e879f9', 0.65, 0.9);
          break;
        }
        case 'weight_slam': {
          this.shake = Math.min(18, this.shake + 9);
          this.terrain.stampExplosion(ev.x, ev.y, ev.radius * 1.4, 'bullet');
          this.spawnBurst(ev.x, ev.y, 22, '#facc15', 180, 0.45, true);
          this.pushText(ev.x, ev.y - 22, -40, '16 TONS!', '#facc15', 1.05, 1.3);
          break;
        }
        case 'baiter_warp': {
          this.spawnBurst(ev.x, ev.y, 16, '#22f3ff', 155, 0.42, true);
          this.pushText(ev.x, ev.y - 18, -36, 'BAITER!', '#22f3ff', 1.0, 1.15);
          break;
        }
        case 'wave_start': {
          this.resetForNewLevel(ev.themeIndex ?? ((ev.level - 1) % 8));
          if (ev.isHerdWave) {
            this.triggerChromaStrobe(2.6);
            this.pushText(WORLD_W * 0.5, WORLD_H * 0.42, -24, 'HERD WAVE! GROOVY!', '#ff79c6', 1.4, 1.35);
          }
          break;
        }
        case 'level_up': {
          this.spawnBurst(ev.x, ev.y, 20, '#ffe875', 165, 0.55, true);
          this.pushText(ev.x, ev.y - 24, -34, `LEVEL ${ev.level}!`, '#ffe875', 1.2, 1.35);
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
      const a = Math.random() * Math.PI * 2;
      const spd = speed * (0.25 + Math.random() * 0.85);
      const ptLife = life * (0.55 + Math.random() * 0.55);
      const ptSize = Math.random() > 0.5 ? 3 : 2;
      if (this.particles.length >= MAX_PARTICLES) {
        const pt = this.particles[this.particleCursor]!;
        pt.x = x;
        pt.y = y;
        pt.vx = Math.cos(a) * spd;
        pt.vy = Math.sin(a) * spd;
        pt.size = ptSize;
        pt.color = color;
        pt.life = ptLife;
        pt.maxLife = life;
        pt.glow = glow;
        this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
      } else {
        this.particles.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          size: ptSize,
          color,
          life: ptLife,
          maxLife: life,
          glow,
        });
      }
    }
  }

  public updateEffects(dt: number, sim: GameSim): void {
    if (this.hitstopTimer > 0) this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
    if (this.hitstopCooldown > 0) this.hitstopCooldown = Math.max(0, this.hitstopCooldown - dt);
    if (this.damageFlash > 0) this.damageFlash = Math.max(0, this.damageFlash - dt * 3.4);
    if (this.chromaStrobeTimer > 0) this.chromaStrobeTimer = Math.max(0, this.chromaStrobeTimer - dt);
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

    // Particles (swap-and-pop O(1) removal)
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i]!;
      pt.life -= dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      const drag = Math.pow(0.08, dt);
      pt.vx *= drag;
      pt.vy *= drag;
      if (pt.life <= 0) {
        const last = this.particles.length - 1;
        if (i !== last) this.particles[i] = this.particles[last]!;
        this.particles.pop();
        if (this.particleCursor >= this.particles.length) this.particleCursor = 0;
      }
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
    activeDevice: InputDevice = 'kbm',
    alpha = 1
  ): {
    lights: PointLight[];
    lightCount: number;
    shockwaves: ShockwaveUniform[];
    shockwaveCount: number;
  } {
    this.goreScale = 1 + (sim.player.perks.bloody_mess ?? 0) * 0.75;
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
    this.originX = this.camX + sx - w / (2 * scale);
    this.originY = this.camY + sy - h / (2 * scale);
    const originX = this.originX;
    const originY = this.originY;
    this.lightCount = 0;
    this.shockwaveCount = 0;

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

    // 1b. Track J: Psychedelic chroma-cycling arena border strobes
    if (this.chromaStrobeTimer > 0) {
      const fade = Math.min(1, this.chromaStrobeTimer / 0.5);
      const hue = (sim.time * 420) % 360;
      const hue2 = (hue + 140) % 360;
      const m = ARENA_MARGIN - 2;
      const bx = this.toScreenX(m);
      const by = this.toScreenY(m);
      const bw = (WORLD_W - m * 2) * scale;
      const bh = (WORLD_H - m * 2) * scale;
      sCtx.save();
      sCtx.globalAlpha = 0.85 * fade;
      sCtx.strokeStyle = `hsl(${hue.toFixed(0)}, 100%, 60%)`;
      sCtx.lineWidth = 3;
      sCtx.strokeRect(bx, by, bw, bh);
      sCtx.strokeStyle = `hsl(${hue2.toFixed(0)}, 100%, 65%)`;
      sCtx.lineWidth = 1.5;
      sCtx.strokeRect(bx + 3, by + 3, bw - 6, bh - 6);
      sCtx.restore();

      eCtx.save();
      eCtx.globalAlpha = 0.9 * fade;
      eCtx.strokeStyle = `hsl(${hue.toFixed(0)}, 100%, 58%)`;
      eCtx.lineWidth = 5;
      eCtx.strokeRect(bx, by, bw, bh);
      eCtx.restore();
    }

    // 2. Ground hazard zones (fire, acid, poison, chrono time-slow bubble)
    for (const hz of sim.hazards) {
      const px = this.toScreenX(hz.x);
      const py = this.toScreenY(hz.y);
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

      this.addLight(hz.x, hz.y, hz.radius * 1.45, col, 0.5 * fade);
    }

    // 3. Pickups (XP gems, powerup orbs, weapon crates with elemental glow)
    for (const pk of sim.pickups) {
      const bob = Math.sin(pk.bobPhase) * 2.2;
      const px = this.toScreenX(pk.x);
      const py = this.toScreenY(pk.y + bob);

      if (pk.kind === 'xp') {
        sCtx.fillStyle = '#38bdf8';
        sCtx.fillRect(px - 2, py - 2, 4, 4);
        eCtx.fillStyle = '#22f3ff';
        eCtx.fillRect(px - 1, py - 1, 2, 2);
      } else if (pk.kind === 'powerup' && pk.powerupId) {
        const sp = this.sprites.powerups[pk.powerupId];
        const sz = 14;
        sCtx.drawImage(sp.canvas, px - sz / 2, py - sz / 2, sz, sz);
        eCtx.fillStyle =
          pk.powerupId === 'medkit'
            ? '#4ade80'
            : pk.powerupId === 'emp_nuke' || pk.powerupId === 'three_way' || pk.powerupId === 'buddy_droid'
              ? '#22f3ff'
              : pk.powerupId === 'love_potion'
                ? '#ff79c6'
                : pk.powerupId === 'floyd_prism'
                  ? FLOYD_RAINBOW[Math.floor(sim.time * 12) % FLOYD_RAINBOW.length]!
                  : '#ffe875';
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

        this.addLight(pk.x, pk.y, 75, drawCol, isVolatile ? 1.1 : 0.45);
      }
    }

    // 4. Rescuable humans & cyber-llamas
    for (const s of sim.survivors) {
      const swx = s.prevX + (s.x - s.prevX) * alpha;
      const swy = s.prevY + (s.y - s.prevY) * alpha;
      const px = this.toScreenX(swx);
      const py = this.toScreenY(swy);
      const frame = Math.floor(s.animPhase) & 1;
      const sp =
        s.kind === 'llama'
          ? this.sprites.llamaFrames[frame]!
          : s.kind === 'sheep'
            ? this.sprites.sheepFrames[frame]!
            : s.kind === 'goat'
              ? this.sprites.goatFrames[frame]!
              : s.kind === 'camel'
                ? this.sprites.camelFrames[frame]!
                : this.sprites.humanFrames[frame]!;
      const dw = sp.w * 1.45;
      const dh = sp.h * 1.45;
      sCtx.fillStyle = 'rgba(0,0,0,0.38)';
      sCtx.beginPath();
      sCtx.ellipse(px, py + dh * 0.42, 6, 3, 0, 0, Math.PI * 2);
      sCtx.fill();
      sCtx.drawImage(sp.canvas, Math.round(px - dw / 2), Math.round(py - dh / 2), dw, dh);
      if (s.kind !== 'human') {
        eCtx.fillStyle = '#ff2a6d';
        eCtx.fillRect(px - 2, py - dh * 0.3, 3, 2);
      }
      if (sim.player.lovePotionTimer > 0 && s.capturedByEnemyId === null) {
        const hy = py - dh * 0.72 + Math.sin(sim.time * 12 + s.id) * 1.5;
        sCtx.fillStyle = '#ff79c6';
        sCtx.fillRect(px - 2, hy, 2, 2);
        sCtx.fillRect(px + 1, hy, 2, 2);
        sCtx.fillRect(px - 1, hy + 1, 3, 2);
        sCtx.fillRect(px, hy + 3, 1, 1);
        eCtx.fillStyle = '#ff2a6d';
        eCtx.fillRect(px - 1, hy, 3, 3);
      }
      // Show unmistakable tether, progress ring, and HELP! callout when carried by an enemy
      if (s.capturedByEnemyId !== null) {
        const carrier = sim.enemies.find((e) => e.id === s.capturedByEnemyId);
        const isBrain = carrier?.type === 'brain';
        const maxT = isBrain ? 2.8 : 4.5;
        const pct = Math.min(1, s.captureTimer / maxT);
        const ringCol = isBrain ? '#e879f9' : '#ff2a6d';

        if (carrier) {
          const cx = this.toScreenX(carrier.prevX + (carrier.x - carrier.prevX) * alpha);
          const cy = this.toScreenY(carrier.prevY + (carrier.y - carrier.prevY) * alpha);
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
        this.addLight(swx, swy, 70, ringCol, 0.75);
      }
    }

    // 5. Enemies & Bosses (with status indicators + telegraph lines)
    for (const e of sim.enemies) {
      const ewx = e.prevX + (e.x - e.prevX) * alpha;
      const ewy = e.prevY + (e.y - e.prevY) * alpha;
      const px = this.toScreenX(ewx);
      const py = this.toScreenY(ewy);
      const isBoss = e.tags.includes('boss');

      // Dash/laser telegraph line
      if (e.telegraphTimer > 0) {
        const len = isBoss ? 220 : 120;
        const tx = this.toScreenX(ewx + Math.cos(e.telegraphAngle) * len);
        const ty = this.toScreenY(ewy + Math.sin(e.telegraphAngle) * len);
        sCtx.save();
        sCtx.strokeStyle = 'rgba(255, 42, 109, 0.85)';
        sCtx.lineWidth = 2;
        sCtx.setLineDash(TELEGRAPH_DASH);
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

      const isRobot = e.tags.includes('robot');
      const isBio = e.tags.includes('bio');

      // Ground shadow (replaced by bright yellow tactical halo with Monster Vision)
      if ((sim.player.perks.monster_vision ?? 0) > 0) {
        const mvR = e.radius * scale + 4;
        sCtx.fillStyle = 'rgba(255, 232, 117, 0.32)';
        sCtx.beginPath();
        sCtx.arc(px, py, mvR, 0, Math.PI * 2);
        sCtx.fill();
        sCtx.strokeStyle = '#ffe875';
        sCtx.lineWidth = 1;
        sCtx.stroke();
        eCtx.strokeStyle = 'rgba(255, 232, 117, 0.45)';
        eCtx.lineWidth = 1.5;
        eCtx.beginPath();
        eCtx.arc(px, py, mvR, 0, Math.PI * 2);
        eCtx.stroke();
      } else if (isRobot) {
        // Crisp angular shadow bar for mechanical enemies
        const sw = Math.max(8, Math.round(e.radius * scale * 1.65));
        const sh = Math.max(3, Math.round(e.radius * scale * 0.42));
        sCtx.fillStyle = 'rgba(0, 0, 0, 0.48)';
        sCtx.fillRect(Math.round(px - sw / 2), Math.round(py + e.radius * scale * 0.56), sw, sh);
      } else {
        // Soft organic elliptical shadow for bio enemies
        sCtx.fillStyle = 'rgba(0, 0, 0, 0.42)';
        sCtx.beginPath();
        sCtx.ellipse(px, py + e.radius * scale * 0.72, e.radius * scale * 0.85, e.radius * scale * 0.35, 0, 0, Math.PI * 2);
        sCtx.fill();
      }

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
        this.addLight(e.x, e.y, 95, vCol, 0.55);
      }

      if (isBio && !isBoss) {
        // Subtle organic breathing squash-and-stretch
        const breath = Math.sin(sim.time * 6.5 + e.id * 1.3) * 0.065;
        const bw = Math.round(dw * (1 + breath));
        const bh = Math.round(dh * (1 - breath));
        sCtx.drawImage(sprite.canvas, Math.round(px - bw / 2), Math.round(py - bh / 2), bw, bh);
      } else {
        sCtx.drawImage(sprite.canvas, Math.round(px - dw / 2), Math.round(py - dh / 2), dw, dh);
        // Periodic cyber-LED blink pip on mechanical chassis
        if (isRobot && Math.floor(sim.time * 4 + e.id) % 5 === 0) {
          const ledCol = e.tags.includes('shielded') ? '#22f3ff' : '#ffe875';
          const lx = Math.round(px + dw * 0.28);
          const ly = Math.round(py - dh * 0.34);
          sCtx.fillStyle = ledCol;
          sCtx.fillRect(lx, ly, 2, 2);
          eCtx.fillStyle = ledCol;
          eCtx.fillRect(lx, ly, 2, 2);
        }
      }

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

      // Doctor perk: crisp HP bar + BOT/BIO/ARM/SHD micro-tag right below the aimed enemy
      if ((sim.player.perks.doctor ?? 0) > 0 && sim.player.doctorTargetId === e.id) {
        const bw = Math.max(18, Math.round(e.radius * scale * 2.0));
        const by = Math.round(py + dh / 2 + 4);
        sCtx.fillStyle = '#09090b';
        sCtx.fillRect(px - bw / 2 - 1, by - 1, bw + 2, 4);
        sCtx.fillStyle = '#52b788';
        sCtx.fillRect(px - bw / 2, by, Math.max(1, Math.round(bw * Math.max(0, e.hp / Math.max(1, e.maxHp)))), 2);
        let tagLabel = isRobot ? 'BOT' : isBio ? 'BIO' : 'TGT';
        if (e.tags.includes('armored')) tagLabel += '·ARM';
        if (e.tags.includes('shielded')) tagLabel += '·SHD';
        sCtx.font = 'bold 5px monospace';
        sCtx.textAlign = 'center';
        sCtx.fillStyle = '#07080f';
        sCtx.fillText(tagLabel, px + 1, by + 9);
        sCtx.fillStyle = isRobot ? '#38bdf8' : '#4ade80';
        sCtx.fillText(tagLabel, px, by + 8);
      }

      if (isBoss) {
        this.addLight(e.x, e.y, 160, e.type === 'boss_omegatron' ? '#ff6a1a' : '#ff2a6d', 0.75);
      }
    }

    // 6. Player sprite + active weapon barrel + shield + dash ghost
    // 5b. Track I: 16-Ton Falling Weights (telegraphed overhead shadow + slam)
    if (sim.fallingWeights.length > 0) {
      const wSp = this.sprites.weight16Sprite;
      for (const fw of sim.fallingWeights) {
        const fx = this.toScreenX(fw.x);
        const fy = this.toScreenY(fw.y);
        const fr = Math.max(8, fw.radius * scale);
        if (fw.timer > 0) {
          const frac = Math.max(0, Math.min(1, fw.timer / Math.max(0.01, fw.maxTimer)));
          const progress = 1 - frac;
          // Growing dark ground shadow
          sCtx.fillStyle = `rgba(0, 0, 0, ${0.22 + progress * 0.48})`;
          sCtx.beginPath();
          sCtx.ellipse(fx, fy, fr * (0.28 + progress * 0.72), fr * (0.14 + progress * 0.34), 0, 0, Math.PI * 2);
          sCtx.fill();
          // Pulsing danger ring
          const ringCol = frac < 0.35 && Math.floor(sim.time * 24) % 2 === 0 ? '#ff2a6d' : '#facc15';
          sCtx.strokeStyle = ringCol;
          sCtx.lineWidth = 2;
          sCtx.beginPath();
          sCtx.arc(fx, fy, fr, 0, Math.PI * 2);
          sCtx.stroke();
          eCtx.strokeStyle = ringCol;
          eCtx.lineWidth = 1.5;
          eCtx.beginPath();
          eCtx.arc(fx, fy, fr, 0, Math.PI * 2);
          eCtx.stroke();
          // Descending iron weight
          const dropY = fy - frac * frac * 320 * scale;
          const dw = Math.round(wSp.w * 1.45 * scale);
          const dh = Math.round(wSp.h * 1.45 * scale);
          sCtx.drawImage(wSp.canvas, Math.round(fx - dw / 2), Math.round(dropY - dh), dw, dh);
        } else if (fw.impactTimer > 0) {
          const fade = Math.max(0, Math.min(1, fw.impactTimer / 0.65));
          const dw = Math.round(wSp.w * 1.6 * scale);
          const dh = Math.round(wSp.h * 1.2 * scale);
          sCtx.save();
          sCtx.globalAlpha = fade;
          sCtx.drawImage(wSp.canvas, Math.round(fx - dw / 2), Math.round(fy - dh * 0.75), dw, dh);
          sCtx.restore();
        }
      }
    }

    const p = sim.player;
    const pwx = p.prevX + (p.x - p.prevX) * alpha;
    const pwy = p.prevY + (p.y - p.prevY) * alpha;
    const ppx = this.toScreenX(pwx);
    const ppy = this.toScreenY(pwy);
    const pFrames = this.playerAvatar === 'llama' ? this.sprites.playerLlamaFrames : this.sprites.playerFrames;
    const pFlash = this.playerAvatar === 'llama' ? this.sprites.playerLlamaFlash : this.sprites.playerFlash;
    if (p.dashTimer > 0) {
      sCtx.globalAlpha = 0.4;
      sCtx.drawImage(pFlash.canvas, ppx - p.dashDirX * 8 - 9, ppy - p.dashDirY * 8 - 8, 18, 16);
      sCtx.globalAlpha = 1;
      eCtx.fillStyle = this.playerAvatar === 'llama' ? '#ff2a6d' : '#22f3ff';
      eCtx.fillRect(ppx - 6, ppy - 6, 12, 12);
    }

    sCtx.fillStyle = 'rgba(0,0,0,0.45)';
    sCtx.beginPath();
    sCtx.ellipse(ppx, ppy + 7, 7, 3, 0, 0, Math.PI * 2);
    sCtx.fill();

    const pBlink = p.invulnTimer > 0 && Math.floor(sim.time * 18) % 2 === 0;
    if (!pBlink || p.dashTimer > 0) {
      const pFrame = Math.floor(p.walkCycle) & 1;
      const pSp = p.hitFlash > 0 ? pFlash : pFrames[pFrame]!;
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

    // Living Fortress charge arc
    if (p.livingFortressBonus > 0.05) {
      const pct = Math.min(1, p.livingFortressBonus / 1.5);
      sCtx.strokeStyle = '#ffe875';
      sCtx.lineWidth = 1.5;
      sCtx.beginPath();
      sCtx.arc(ppx, ppy, 19, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2);
      sCtx.stroke();
    }

    // Death Clock countdown arc
    if (p.deathClockTimer > 0) {
      const pct = Math.min(1, p.deathClockTimer / 30);
      const col = Math.floor(sim.time * 8) % 2 === 0 ? '#ff006e' : '#ff4d6d';
      sCtx.strokeStyle = col;
      sCtx.lineWidth = 2;
      sCtx.beginPath();
      sCtx.arc(ppx, ppy, 22, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2);
      sCtx.stroke();
      eCtx.strokeStyle = col;
      eCtx.lineWidth = 1.5;
      eCtx.beginPath();
      eCtx.arc(ppx, ppy, 22, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2);
      eCtx.stroke();
    }

    // Telekinetic tractor beam & charge ring
    if (p.telekineticTargetId !== null) {
      const tkPk = sim.pickups.find((pk) => pk.id === p.telekineticTargetId);
      if (tkPk) {
        const tx = this.toScreenX(tkPk.x);
        const ty = this.toScreenY(tkPk.y);
        const pct = Math.min(1, p.telekineticTimer / 0.55);
        sCtx.strokeStyle = '#22f3ff';
        sCtx.lineWidth = 1.5;
        sCtx.beginPath();
        sCtx.moveTo(ppx, ppy);
        sCtx.lineTo(tx, ty);
        sCtx.stroke();
        sCtx.beginPath();
        sCtx.arc(tx, ty, 9, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2);
        sCtx.stroke();
        eCtx.strokeStyle = '#22f3ff';
        eCtx.lineWidth = 1.2;
        eCtx.beginPath();
        eCtx.moveTo(ppx, ppy);
        eCtx.lineTo(tx, ty);
        eCtx.stroke();
      }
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
        const sx2 = this.toScreenX(pk.x);
        const sy2 = this.toScreenY(pk.y - 26);
        sCtx.font = 'bold 7px monospace';
        sCtx.textAlign = 'center';
        sCtx.fillStyle = '#07080f';
        sCtx.fillRect(sx2 - 24, sy2 - 7, 48, 9);
        sCtx.fillStyle = activeDevice === 'gamepad' ? '#22f3ff' : '#ffe875';
        sCtx.fillText(label, sx2, sy2);
      }
    }

    this.addLight(pwx, pwy, 130, p.overdriveTimer > 0 ? '#ffe875' : '#22f3ff', 0.42);

    // Track H: Llamatron Buddy Droid helper companion
    if (p.buddyDroidTimer > 0 || (p.perks.buddy_droid ?? 0) > 0) {
      const bdx = this.toScreenX(p.buddyDroidX);
      const bdy = this.toScreenY(p.buddyDroidY) + Math.sin(sim.time * 8) * 1.5;
      const bdFrame = Math.floor(sim.time * 8) & 1;
      const bdSp = this.sprites.buddyDroidFrames[bdFrame]!;
      sCtx.drawImage(bdSp.canvas, Math.round(bdx - bdSp.w * 0.75), Math.round(bdy - bdSp.h * 0.75), bdSp.w * 1.5, bdSp.h * 1.5);
      eCtx.strokeStyle = '#22f3ff';
      eCtx.lineWidth = 1.2;
      eCtx.beginPath();
      eCtx.arc(bdx, bdy, 7, 0, Math.PI * 2);
      eCtx.stroke();
      this.addLight(p.buddyDroidX, p.buddyDroidY, 65, '#22f3ff', 0.5);
    }

    // 7. Projectiles (glowing core + crisp shape, interpolated for 120/144Hz monitors)
    for (const pr of sim.projectiles) {
      if (pr.dead) continue;
      const prx = pr.prevX + (pr.x - pr.prevX) * alpha;
      const pry = pr.prevY + (pr.y - pr.prevY) * alpha;
      const px = this.toScreenX(prx);
      const py = this.toScreenY(pry);
      const rad = Math.max(2, Math.round(pr.size * scale * 0.95));

      if (pr.isCruiseMissile) {
        const ang = Math.atan2(pr.vy, pr.vx);
        const pulse = Math.floor(sim.time * 16) % 2 === 0 ? '#ffffff' : '#ffe875';
        const r = rad + 1.5;
        sCtx.fillStyle = '#ff2a6d';
        sCtx.beginPath();
        sCtx.moveTo(px + Math.cos(ang) * r * 1.4, py + Math.sin(ang) * r * 1.4);
        sCtx.lineTo(px + Math.cos(ang + Math.PI * 0.5) * r * 0.85, py + Math.sin(ang + Math.PI * 0.5) * r * 0.85);
        sCtx.lineTo(px - Math.cos(ang) * r * 1.2, py - Math.sin(ang) * r * 1.2);
        sCtx.lineTo(px + Math.cos(ang - Math.PI * 0.5) * r * 0.85, py + Math.sin(ang - Math.PI * 0.5) * r * 0.85);
        sCtx.closePath();
        sCtx.fill();
        sCtx.fillStyle = pulse;
        sCtx.fillRect(px - 1, py - 1, 2, 2);
        eCtx.strokeStyle = '#ff2a6d';
        eCtx.lineWidth = 2.2;
        eCtx.beginPath();
        eCtx.moveTo(px - Math.cos(ang) * 11, py - Math.sin(ang) * 11);
        eCtx.lineTo(px, py);
        eCtx.stroke();
        eCtx.fillStyle = pulse;
        eCtx.beginPath();
        eCtx.arc(px, py, rad, 0, Math.PI * 2);
        eCtx.fill();
      } else if (pr.damageType === 'laser' && pr.owner === 'player') {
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
      } else if (pr.isLobbed) {
        const t = Math.max(0, Math.min(1, 1 - pr.life / Math.max(0.01, pr.maxLife)));
        const peak = pr.size >= 7 ? 74 : 32;
        const arcH = 4 * t * (1 - t) * peak * scale;
        // Landing danger ring for heavy mortars
        if (pr.size >= 7) {
          const lx = this.toScreenX(pr.x + pr.vx * pr.life);
          const ly = this.toScreenY(pr.y + pr.vy * pr.life);
          const lr = Math.max(6, Math.round((pr.explodeRadius ?? 110) * scale * 0.42));
          sCtx.save();
          sCtx.strokeStyle = Math.floor(sim.time * 18) % 2 === 0 ? '#ff6b1a' : '#ffe875';
          sCtx.globalAlpha = 0.4 + 0.35 * t;
          sCtx.lineWidth = 1.5;
          sCtx.beginPath();
          sCtx.arc(lx, ly, lr * (1 - t * 0.25), 0, Math.PI * 2);
          sCtx.stroke();
          sCtx.restore();
        }
        // Ground shadow ellipse
        sCtx.fillStyle = 'rgba(0, 0, 0, 0.45)';
        sCtx.beginPath();
        sCtx.ellipse(px, py, Math.max(3, rad * 0.9), Math.max(2, rad * 0.45), 0, 0, Math.PI * 2);
        sCtx.fill();
        // Elevated glowing mortar shell
        sCtx.fillStyle = pr.color;
        sCtx.beginPath();
        sCtx.arc(px, py - arcH, rad + 1, 0, Math.PI * 2);
        sCtx.fill();
        sCtx.fillStyle = '#ffe875';
        sCtx.beginPath();
        sCtx.arc(px, py - arcH, Math.max(1.5, rad * 0.45), 0, Math.PI * 2);
        sCtx.fill();
        eCtx.fillStyle = pr.color;
        eCtx.beginPath();
        eCtx.arc(px, py - arcH, rad + 1.8, 0, Math.PI * 2);
        eCtx.fill();
      } else if (pr.drag && pr.drag > 0) {
        const hop = Math.abs(Math.sin((pr.maxLife - pr.life) * 14)) * 6 * scale;
        sCtx.fillStyle = 'rgba(0, 0, 0, 0.42)';
        sCtx.beginPath();
        sCtx.ellipse(px, py + 2, rad * 0.85, rad * 0.4, 0, 0, Math.PI * 2);
        sCtx.fill();
        sCtx.fillStyle = '#334155';
        sCtx.beginPath();
        sCtx.arc(px, py - hop, rad, 0, Math.PI * 2);
        sCtx.fill();
        // Color-coded elemental stripe/band so Frag, Incendiary, Acid & EMP read clearly mid-bounce
        sCtx.strokeStyle = pr.color;
        sCtx.lineWidth = 1.2;
        sCtx.beginPath();
        sCtx.arc(px, py - hop, Math.max(1.5, rad - 0.6), 0, Math.PI * 2);
        sCtx.stroke();
        const sparkCol = Math.floor(sim.time * 22) % 2 === 0 ? '#ff2a6d' : '#ffe875';
        sCtx.fillStyle = sparkCol;
        sCtx.beginPath();
        sCtx.arc(px, py - hop - rad * 0.7, Math.max(1.5, rad * 0.4), 0, Math.PI * 2);
        sCtx.fill();
        eCtx.fillStyle = pr.color;
        eCtx.beginPath();
        eCtx.arc(px, py - hop, rad * 0.85, 0, Math.PI * 2);
        eCtx.fill();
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
        this.addLight(prx, pry, 95, pr.color, 0.72);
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
      const x1 = this.toScreenX(bm.x1);
      const y1 = this.toScreenY(bm.y1);
      const x2 = this.toScreenX(bm.x2);
      const y2 = this.toScreenY(bm.y2);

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
      this.drawArcPath(sCtx, arc.points, '#e0f2fe', 1.5, fade);
      this.drawArcPath(eCtx, arc.points, arc.color, 3, fade);
      const mid = arc.points[Math.floor(arc.points.length / 2)]!;
      this.addLight(mid.x, mid.y, 110, arc.color, 0.85 * fade);
    }

    // 10. Particles
    for (const pt of this.particles) {
      const fade = Math.max(0, pt.life / pt.maxLife);
      const px = this.toScreenX(pt.x);
      const py = this.toScreenY(pt.y);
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
    for (const sw of sim.shockwaves) {
      const fade = Math.max(0, sw.life / sw.maxLife);
      const px = this.toScreenX(sw.x);
      const py = this.toScreenY(sw.y);
      const pr = Math.max(2, sw.radius * scale);

      eCtx.globalAlpha = fade * 0.85;
      eCtx.strokeStyle = sw.color;
      eCtx.lineWidth = 2.5;
      eCtx.beginPath();
      eCtx.arc(px, py, pr, 0, Math.PI * 2);
      eCtx.stroke();

      const effStrength = sw.strength * fade;
      if (this.shockwaveCount < MAX_SHOCKWAVES) {
        const slot = this.shockwavesPool[this.shockwaveCount++]!;
        slot.uvX = (sw.x - originX) / (w / scale);
        slot.uvY = 1 - (sw.y - originY) / (h / scale);
        slot.radius = sw.radius / (h / scale);
        slot.strength = effStrength;
      } else {
        let minIdx = 0;
        let minStrength = this.shockwavesPool[0]!.strength;
        for (let k = 1; k < MAX_SHOCKWAVES; k++) {
          const s = this.shockwavesPool[k]!.strength;
          if (s < minStrength) {
            minStrength = s;
            minIdx = k;
          }
        }
        if (effStrength > minStrength) {
          const slot = this.shockwavesPool[minIdx]!;
          slot.uvX = (sw.x - originX) / (w / scale);
          slot.uvY = 1 - (sw.y - originY) / (h / scale);
          slot.radius = sw.radius / (h / scale);
          slot.strength = effStrength;
        }
      }
    }
    eCtx.globalAlpha = 1;

    // 12. Floating damage & synergy combo text (cached font strings, zero save/restore churn)
    sCtx.textAlign = 'center';
    let lastFontPx = -1;
    for (const ft of this.texts) {
      const fade = Math.max(0, ft.life / ft.maxLife);
      const fontPx = Math.round(7 * ft.scale);
      if (fontPx !== lastFontPx) {
        lastFontPx = fontPx;
        let f = this.fontCache.get(fontPx);
        if (!f) {
          f = `bold ${fontPx}px monospace`;
          this.fontCache.set(fontPx, f);
        }
        sCtx.font = f;
      }
      sCtx.globalAlpha = fade;
      const fx = this.toScreenX(ft.x);
      const fy = this.toScreenY(ft.y);
      sCtx.fillStyle = '#07080f';
      sCtx.fillText(ft.text, fx + 1, fy + 1);
      sCtx.fillStyle = ft.color;
      sCtx.fillText(ft.text, fx, fy);
    }
    sCtx.globalAlpha = 1;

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
        const lx = this.toScreenX(pwx + ax * bestT);
        const ly = this.toScreenY(pwy + ay * bestT);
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

      const rx = this.toScreenX(pwx + Math.cos(p.aimAngle) * 115);
      const ry = this.toScreenY(pwy + Math.sin(p.aimAngle) * 115);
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

    return {
      lights: this.lightsPool,
      lightCount: this.lightCount,
      shockwaves: this.shockwavesPool,
      shockwaveCount: this.shockwaveCount,
    };
  }
}

export type { DamageType };
