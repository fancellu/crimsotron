import { ARENA_MARGIN } from '../sim/GameSim';
import { ENEMY_DEFS } from '../sim/data/enemies';
import { WORLD_H, WORLD_W, type DamageType, type EnemyId } from '../sim/types';

interface BloodPalette {
  pool: string;
  dark: string;
  drop: string;
  glint: string;
}

const BLOOD_FRESH: BloodPalette = {
  pool: 'rgba(150, 8, 22, 0.55)',
  dark: 'rgba(92, 4, 14, 0.7)',
  drop: 'rgba(178, 14, 30, 0.75)',
  glint: 'rgba(255, 120, 120, 0.35)',
};

const BLOOD_DRIED: BloodPalette = {
  pool: 'rgba(80, 10, 14, 0.5)',
  dark: 'rgba(48, 6, 8, 0.65)',
  drop: 'rgba(96, 12, 16, 0.6)',
  glint: 'rgba(160, 60, 40, 0.25)',
};

/** Derived from enemy tags so new biological enemies bleed automatically. */
const BIO_ENEMIES: ReadonlySet<EnemyId> = new Set(
  (Object.keys(ENEMY_DEFS) as EnemyId[]).filter((id) => ENEMY_DEFS[id].tags.includes('bio'))
);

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
 * scorch craters, blood pools and spray, oil burns, acid stains, EMP rings, and brass shells.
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

  /**
   * Crimsonland-style kill decal. Biological enemies leave crimson blood pools sprayed
   * along the killing blow's direction; mechanical enemies leave oil/scorch marks.
   * `gore` scales blood quantity (1 = normal, higher with the Bloody Mess perk).
   */
  public stampKillDecal(
    x: number,
    y: number,
    enemyType: EnemyId,
    radius: number,
    damageType: DamageType,
    dirX = 0,
    dirY = 0,
    gore = 1
  ): void {
    const ctx = this.ctx;
    const isBio = BIO_ENEMIES.has(enemyType);

    if (isBio) {
      if (damageType === 'fire') {
        // Charred husk with a dark blood fringe
        ctx.fillStyle = 'rgba(15, 10, 8, 0.55)';
        ctx.beginPath();
        ctx.arc(x, y, radius * 1.1, 0, Math.PI * 2);
        ctx.fill();
        this.stampBloodPool(x, y, radius * 0.7, dirX, dirY, 0.6 * gore, BLOOD_DRIED);
      } else if (damageType === 'acid') {
        // Dissolved: acid stain bleeding into red
        ctx.fillStyle = 'rgba(72, 185, 25, 0.25)';
        ctx.beginPath();
        ctx.arc(x, y, radius * 1.1, 0, Math.PI * 2);
        ctx.fill();
        this.stampBloodPool(x, y, radius * 0.8, dirX, dirY, 0.8 * gore, BLOOD_FRESH);
      } else {
        const big = damageType === 'explosion' ? 1.5 : 1;
        this.stampBloodPool(x, y, radius * big, dirX, dirY, big * gore, BLOOD_FRESH);
      }
      return;
    }

    // Mechanical: scorch / oil base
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
    } else {
      ctx.fillStyle = 'rgba(12, 14, 22, 0.45)';
      ctx.beginPath();
      ctx.arc(x, y, radius * 0.85, 0, Math.PI * 2);
      ctx.fill();
    }

    // Small pixel debris droplets
    ctx.fillStyle = damageType === 'emp' ? 'rgba(34, 243, 255, 0.22)' : 'rgba(20, 22, 32, 0.42)';
    for (let i = 0; i < 6; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = radius * (0.4 + Math.random() * 1.1);
      const s = 2 + Math.floor(Math.random() * 3);
      ctx.fillRect(Math.round(x + Math.cos(a) * d), Math.round(y + Math.sin(a) * d), s, s);
    }
  }

  /** A few blood drops thrown behind a non-lethal hit on a biological enemy. */
  public stampBloodDrip(x: number, y: number, dirX: number, dirY: number, gore = 1): void {
    const ctx = this.ctx;
    const len = Math.hypot(dirX, dirY);
    const hasDir = len > 0.001;
    const ux = hasDir ? dirX / len : 0;
    const uy = hasDir ? dirY / len : 0;
    const n = Math.min(8, Math.round((2 + Math.random() * 2) * gore));
    for (let i = 0; i < n; i++) {
      const d = 3 + Math.random() * 16;
      const jitterA = Math.random() * Math.PI * 2;
      const jitter = hasDir ? 3 : 9;
      const px = x + ux * d + Math.cos(jitterA) * jitter * Math.random();
      const py = y + uy * d + Math.sin(jitterA) * jitter * Math.random();
      const s = 1 + Math.floor(Math.random() * 2);
      ctx.fillStyle = Math.random() < 0.5 ? BLOOD_FRESH.drop : BLOOD_FRESH.dark;
      ctx.fillRect(Math.round(px), Math.round(py), s, s);
    }
  }

  private stampBloodPool(
    x: number,
    y: number,
    radius: number,
    dirX: number,
    dirY: number,
    amount: number,
    pal: BloodPalette
  ): void {
    const ctx = this.ctx;
    const len = Math.hypot(dirX, dirY);
    const hasDir = len > 0.001;
    const ux = hasDir ? dirX / len : 0;
    const uy = hasDir ? dirY / len : 0;

    // Irregular pool: overlapping blobs, drifted along the blow direction
    const blobs = 3 + Math.floor(Math.random() * 3);
    for (let i = 0; i < blobs; i++) {
      const a = Math.random() * Math.PI * 2;
      const off = radius * 0.45 * Math.random();
      const drift = hasDir ? radius * 0.5 * Math.random() : 0;
      const bx = x + Math.cos(a) * off + ux * drift;
      const by = y + Math.sin(a) * off + uy * drift;
      const br = radius * (0.45 + Math.random() * 0.4);
      ctx.fillStyle = i === 0 ? pal.dark : pal.pool;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
    }

    // Spray: drops fanned along the blow direction (or radially), shrinking with distance
    const drops = Math.min(40, Math.round((10 + Math.random() * 6) * amount));
    const baseA = hasDir ? Math.atan2(uy, ux) : 0;
    const spread = hasDir ? 0.75 : Math.PI;
    ctx.fillStyle = pal.drop;
    for (let i = 0; i < drops; i++) {
      const a = baseA + (Math.random() * 2 - 1) * spread;
      const t = Math.random();
      const d = radius * (0.8 + t * 2.4 * Math.min(1.6, amount));
      const s = t < 0.35 ? 3 : t < 0.75 ? 2 : 1;
      ctx.fillRect(Math.round(x + Math.cos(a) * d), Math.round(y + Math.sin(a) * d), s, s);
    }

    // Wet highlight glint
    ctx.fillStyle = pal.glint;
    ctx.fillRect(Math.round(x - radius * 0.2), Math.round(y - radius * 0.25), 2, 1);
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
