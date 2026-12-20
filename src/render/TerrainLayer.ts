import { ARENA_MARGIN } from '../sim/GameSim';
import { WORLD_H, WORLD_W, type DamageType, type EnemyId } from '../sim/types';

interface FloorTheme {
  bg: string;
  tileA: string;
  tileB: string;
  grid: string;
  circuit: string;
  border: string;
  hazardA: string;
  hazardB: string;
}

const FLOOR_THEMES: readonly FloorTheme[] = [
  // 0: Boot Sector (deep indigo cyber-lab)
  {
    bg: '#101426',
    tileA: '#131930',
    tileB: '#11162a',
    grid: '#1e2747',
    circuit: '#243a5e',
    border: '#22f3ff',
    hazardA: '#22f3ff',
    hazardB: '#0f172a',
  },
  // 1: Neon Swarm (plum synthwave deck)
  {
    bg: '#171024',
    tileA: '#1d142d',
    tileB: '#191127',
    grid: '#2d1e47',
    circuit: '#422058',
    border: '#ff2a6d',
    hazardA: '#ff2a6d',
    hazardB: '#110a1a',
  },
  // 2: Heavy Metal (rust-industrial steel)
  {
    bg: '#15181c',
    tileA: '#1b1f25',
    tileB: '#171b20',
    grid: '#2b313a',
    circuit: '#3a424d',
    border: '#f59e0b',
    hazardA: '#f59e0b',
    hazardB: '#111317',
  },
  // 3: Mind Games (deep teal mainframe)
  {
    bg: '#0c191f',
    tileA: '#102129',
    tileB: '#0d1c23',
    grid: '#1a3642',
    circuit: '#1d4b59',
    border: '#42e66a',
    hazardA: '#42e66a',
    hazardB: '#0a1419',
  },
  // 4: Boss Core (crimson volcanic reactor)
  {
    bg: '#1d0d14',
    tileA: '#24111a',
    tileB: '#1f0e16',
    grid: '#3d1c2a',
    circuit: '#542130',
    border: '#ff6a1a',
    hazardA: '#ff6a1a',
    hazardB: '#16090e',
  },
  // 5: Cryo Vault (arctic azure containment)
  {
    bg: '#0d1624',
    tileA: '#111d30',
    tileB: '#0f1929',
    grid: '#1d304d',
    circuit: '#224066',
    border: '#38bdf8',
    hazardA: '#38bdf8',
    hazardB: '#09111c',
  },
  // 6: Acid Foundry (bio-hazard toxic vat)
  {
    bg: '#111a12',
    tileA: '#162217',
    tileB: '#131d14',
    grid: '#243825',
    circuit: '#2f4c2f',
    border: '#a3e635',
    hazardA: '#a3e635',
    hazardB: '#0b120c',
  },
  // 7: Omega Sanctum (royal singularity chamber)
  {
    bg: '#160e24',
    tileA: '#1d1230',
    tileB: '#190f29',
    grid: '#311f4f',
    circuit: '#452669',
    border: '#facc15',
    hazardA: '#facc15',
    hazardB: '#10091a',
  },
];

/**
 * Persistent offscreen terrain canvas supporting Crimsonland-style battle carnage:
 * scorch craters, alien ichor, oil burns, acid stains, EMP rings, and brass shells.
 */
export class TerrainLayer {
  public readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private currentTheme = -1;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = WORLD_W;
    this.canvas.height = WORLD_H;
    this.ctx = this.canvas.getContext('2d')!;
    this.ctx.imageSmoothingEnabled = false;
    this.reset(0);
  }

  public reset(themeIndex: number): void {
    this.currentTheme = ((themeIndex % FLOOR_THEMES.length) + FLOOR_THEMES.length) % FLOOR_THEMES.length;
    const t = FLOOR_THEMES[this.currentTheme]!;
    const ctx = this.ctx;

    ctx.fillStyle = t.bg;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // Checkerboard retro sci-fi floor tiles (64x64)
    const tile = 64;
    for (let y = 0; y < WORLD_H; y += tile) {
      for (let x = 0; x < WORLD_W; x += tile) {
        const alt = ((x / tile + y / tile) & 1) === 0;
        ctx.fillStyle = alt ? t.tileA : t.tileB;
        ctx.fillRect(x, y, tile, tile);

        // Tile bevel lines
        ctx.fillStyle = t.grid;
        ctx.fillRect(x, y, tile, 1);
        ctx.fillRect(x, y, 1, tile);

        // Subtle pixel rivet / corner dot
        ctx.fillRect(x + 4, y + 4, 2, 2);
        ctx.fillRect(x + tile - 6, y + tile - 6, 2, 2);

        // Occasional subtle floor circuit traces
        if (((x * 13 + y * 7) % 11) === 0) {
          ctx.fillStyle = t.circuit;
          ctx.fillRect(x + 12, y + 28, 40, 2);
          ctx.fillRect(x + 30, y + 12, 2, 34);
          ctx.fillRect(x + 28, y + 26, 6, 6);
        }
      }
    }

    // Center arena ring emblem
    ctx.save();
    ctx.strokeStyle = t.circuit;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(WORLD_W * 0.5, WORLD_H * 0.5, 118, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = t.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(WORLD_W * 0.5, WORLD_H * 0.5, 140, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Arena outer wall + hazard chevrons
    ctx.fillStyle = '#07080f';
    ctx.fillRect(0, 0, WORLD_W, ARENA_MARGIN);
    ctx.fillRect(0, WORLD_H - ARENA_MARGIN, WORLD_W, ARENA_MARGIN);
    ctx.fillRect(0, 0, ARENA_MARGIN, WORLD_H);
    ctx.fillRect(WORLD_W - ARENA_MARGIN, 0, ARENA_MARGIN, WORLD_H);

    // Striped chevron warning border
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, WORLD_W, ARENA_MARGIN - 4);
    ctx.rect(0, WORLD_H - ARENA_MARGIN + 4, WORLD_W, ARENA_MARGIN - 4);
    ctx.rect(0, 0, ARENA_MARGIN - 4, WORLD_H);
    ctx.rect(WORLD_W - ARENA_MARGIN + 4, 0, ARENA_MARGIN - 4, WORLD_H);
    ctx.clip();
    ctx.fillStyle = t.hazardB;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);
    ctx.fillStyle = t.hazardA;
    for (let i = -WORLD_H; i < WORLD_W + WORLD_H; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 12, 0);
      ctx.lineTo(i + 12 - WORLD_H, WORLD_H);
      ctx.lineTo(i - WORLD_H, WORLD_H);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Crisp neon inner rim
    ctx.strokeStyle = t.border;
    ctx.lineWidth = 2;
    ctx.strokeRect(
      ARENA_MARGIN - 2,
      ARENA_MARGIN - 2,
      WORLD_W - (ARENA_MARGIN - 2) * 2,
      WORLD_H - (ARENA_MARGIN - 2) * 2
    );
  }

  public stampKillDecal(x: number, y: number, enemyType: EnemyId, radius: number, damageType: DamageType): void {
    const ctx = this.ctx;
    const isBio =
      enemyType === 'swarmer' ||
      enemyType === 'spitter' ||
      enemyType === 'prog' ||
      enemyType === 'splitter' ||
      enemyType === 'nest' ||
      enemyType === 'spiker';

    // Splat / scorch base
    if (damageType === 'fire' || damageType === 'explosion') {
      ctx.fillStyle = damageType === 'explosion' ? 'rgba(10, 8, 8, 0.68)' : 'rgba(15, 10, 8, 0.55)';
      ctx.beginPath();
      ctx.arc(x, y, radius * (damageType === 'explosion' ? 1.35 : 1.15), 0, Math.PI * 2);
      ctx.fill();
    } else if (damageType === 'acid') {
      ctx.fillStyle = 'rgba(72, 185, 25, 0.25)';
      ctx.beginPath();
      ctx.arc(x, y, radius * 1.1, 0, Math.PI * 2);
      ctx.fill();
    } else if (isBio) {
      ctx.fillStyle = 'rgba(42, 165, 65, 0.28)';
      ctx.beginPath();
      ctx.arc(x, y, radius * 0.9, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(12, 14, 22, 0.45)';
      ctx.beginPath();
      ctx.arc(x, y, radius * 0.85, 0, Math.PI * 2);
      ctx.fill();
    }

    // Small pixel splatter droplets
    for (let i = 0; i < 6; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = radius * (0.4 + Math.random() * 1.1);
      const s = 2 + Math.floor(Math.random() * 3);
      ctx.fillStyle = isBio
        ? 'rgba(84, 215, 92, 0.34)'
        : damageType === 'emp'
          ? 'rgba(34, 243, 255, 0.22)'
          : 'rgba(20, 22, 32, 0.42)';
      ctx.fillRect(Math.round(x + Math.cos(a) * d), Math.round(y + Math.sin(a) * d), s, s);
    }
  }

  public stampExplosion(x: number, y: number, radius: number, damageType: DamageType): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = damageType === 'emp' ? 0.16 : 0.34;
    ctx.fillStyle =
      damageType === 'emp'
        ? '#22f3ff'
        : damageType === 'acid'
          ? '#65a30d'
          : '#09090b';
    ctx.beginPath();
    ctx.arc(x, y, radius * 0.62, 0, Math.PI * 2);
    ctx.fill();

    if (damageType === 'emp') {
      ctx.strokeStyle = '#22f3ff';
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.2;
      ctx.beginPath();
      ctx.arc(x, y, radius * 0.85, 0, Math.PI * 2);
      ctx.stroke();
    } else if (damageType === 'explosion') {
      ctx.fillStyle = '#09090b';
      ctx.globalAlpha = 0.42;
      ctx.beginPath();
      ctx.arc(x, y, radius * 0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ff5400';
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.22;
      ctx.beginPath();
      ctx.arc(x, y, radius * 0.68, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  public stampShellCasing(x: number, y: number): void {
    this.ctx.fillStyle = 'rgba(245, 197, 66, 0.55)';
    this.ctx.fillRect(Math.round(x), Math.round(y), 3, 2);
  }
}
