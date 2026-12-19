export type ScoreMode = keyof HighScoreBoard;

export interface HighScoreEntry {
  mode: ScoreMode;
  score: number; // Campaign/Survival = points, Rush = centiseconds (or ms)
  duration: number; // seconds
  level: number;
  kills: number;
  rescues: number;
  date: string;
}

export interface HighScoreBoard {
  campaign: HighScoreEntry[];
  survival: HighScoreEntry[];
  rush: HighScoreEntry[];
}

const STORAGE_KEY = 'crimsotron_highscores_v1';
const MAX_ENTRIES = 5;

function emptyBoard(): HighScoreBoard {
  return { campaign: [], survival: [], rush: [] };
}

export function formatRushTime(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const cs = Math.floor((safe % 1) * 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

export class HighScoreStore {
  private board: HighScoreBoard;

  constructor(private readonly useStorage = typeof localStorage !== 'undefined') {
    this.board = this.load();
  }

  private load(): HighScoreBoard {
    if (!this.useStorage) return emptyBoard();
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return emptyBoard();
      const parsed = JSON.parse(raw) as Partial<HighScoreBoard>;
      return {
        campaign: Array.isArray(parsed.campaign) ? parsed.campaign.slice(0, MAX_ENTRIES) : [],
        survival: Array.isArray(parsed.survival) ? parsed.survival.slice(0, MAX_ENTRIES) : [],
        rush: Array.isArray(parsed.rush) ? parsed.rush.slice(0, MAX_ENTRIES) : [],
      };
    } catch {
      return emptyBoard();
    }
  }

  private save(): void {
    if (!this.useStorage) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.board));
    } catch {
      // Safe no-op if storage quota exceeded or blocked
    }
  }

  public getBoard(): HighScoreBoard {
    return this.board;
  }

  public getModeScores(mode: ScoreMode): HighScoreEntry[] {
    return this.board[mode];
  }

  /**
   * Records a finished run and returns true if it made #1 (new record) for that mode.
   */
  public record(entry: Omit<HighScoreEntry, 'date'>): boolean {
    const full: HighScoreEntry = {
      ...entry,
      date: new Date().toISOString().slice(0, 10),
    };
    const list = [...this.board[entry.mode], full];
    list.sort((a, b) =>
      entry.mode === 'rush' ? b.duration - a.duration : b.score - a.score
    );
    const trimmed = list.slice(0, MAX_ENTRIES);
    const prevTop = this.board[entry.mode][0];
    const isNewBest =
      !prevTop ||
      (entry.mode === 'rush' ? full.duration > prevTop.duration : full.score > prevTop.score);
    this.board[entry.mode] = trimmed;
    this.save();
    return isNewBest;
  }
}
