import type { EnemyId, PowerupId } from '../sim/types';

export interface SpriteEntry {
  canvas: HTMLCanvasElement;
  w: number;
  h: number;
}

const OUTLINE = '#0a0a14';

function buildSprite(rows: readonly string[], palette: Record<string, string>, addOutline = true): SpriteEntry {
  const srcH = rows.length;
  const srcW = rows.reduce((m, r) => Math.max(m, r.length), 0);
  const pad = addOutline ? 1 : 0;
  const w = srcW + pad * 2;
  const h = srcH + pad * 2;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  const filled = (x: number, y: number): boolean => {
    if (y < 0 || y >= srcH || x < 0 || x >= srcW) return false;
    const ch = rows[y]![x];
    return ch !== undefined && ch !== '.' && ch !== ' ' && palette[ch] !== undefined;
  };

  if (addOutline) {
    ctx.fillStyle = OUTLINE;
    for (let y = 0; y < srcH; y++) {
      for (let x = 0; x < srcW; x++) {
        if (!filled(x, y)) continue;
        const ox = x + pad;
        const oy = y + pad;
        if (!filled(x - 1, y)) ctx.fillRect(ox - 1, oy, 1, 1);
        if (!filled(x + 1, y)) ctx.fillRect(ox + 1, oy, 1, 1);
        if (!filled(x, y - 1)) ctx.fillRect(ox, oy - 1, 1, 1);
        if (!filled(x, y + 1)) ctx.fillRect(ox, oy + 1, 1, 1);
      }
    }
  }

  for (let y = 0; y < srcH; y++) {
    const row = rows[y]!;
    for (let x = 0; x < row.length; x++) {
      const ch = row[x]!;
      if (ch === '.' || ch === ' ') continue;
      const col = palette[ch];
      if (!col) continue;
      ctx.fillStyle = col;
      ctx.fillRect(x + pad, y + pad, 1, 1);
    }
  }

  return { canvas, w, h };
}

function buildFlashSprite(src: SpriteEntry, color = '#ffffff'): SpriteEntry {
  const canvas = document.createElement('canvas');
  canvas.width = src.w;
  canvas.height = src.h;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(src.canvas, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, src.w, src.h);
  return { canvas, w: src.w, h: src.h };
}

function scalePixelArt(baseRows: readonly string[], scale: number): string[] {
  const out: string[] = [];
  for (const r of baseRows) {
    let scaled = '';
    for (const ch of r) scaled += ch.repeat(scale);
    for (let k = 0; k < scale; k++) out.push(scaled);
  }
  return out;
}

export class PixelSprites {
  public readonly playerFrames: SpriteEntry[];
  public readonly playerFlash: SpriteEntry;
  public readonly playerLlamaFrames: SpriteEntry[];
  public readonly playerLlamaFlash: SpriteEntry;
  public readonly enemies: Record<EnemyId, SpriteEntry[]>;
  public readonly enemyFlashes: Record<EnemyId, SpriteEntry[]>;
  public readonly humanFrames: SpriteEntry[];
  public readonly llamaFrames: SpriteEntry[];
  public readonly sheepFrames: SpriteEntry[];
  public readonly goatFrames: SpriteEntry[];
  public readonly camelFrames: SpriteEntry[];
  public readonly buddyDroidFrames: SpriteEntry[];
  public readonly weight16Sprite: SpriteEntry;
  public readonly crate: SpriteEntry;
  public readonly powerups: Record<PowerupId, SpriteEntry>;

  constructor() {
    // Player cyber-commando (retro top-down arcade hero with glowing visor)
    const pPal = {
      a: '#00f5d4', // visor glow
      b: '#e0fbfc', // highlight
      c: '#3a86ff', // armor
      d: '#1d3557', // dark suit
      e: '#ffbe0b', // belt/pack
    };
    const p0 = buildSprite(
      [
        '...cccc...',
        '..cbbbbcc.',
        '..caaaacc.',
        '..cdddddc.',
        '.ccceeecc.',
        '.c.cccc.c.',
        '...d..d...',
        '..dd..dd..',
      ],
      pPal
    );
    const p1 = buildSprite(
      [
        '...cccc...',
        '..cbbbbcc.',
        '..caaaacc.',
        '..cdddddc.',
        '.ccceeecc.',
        '.c.cccc.c.',
        '..d...dd..',
        '.dd...d...',
      ],
      pPal
    );
    this.playerFrames = [p0, p1];
    this.playerFlash = buildFlashSprite(p0);

    // Playable Llamatron Cyber-Llama hero!
    const plPal = {
      w: '#fff8eb', // fluffy white wool
      c: '#22f3ff', // electric cyan cyber-visor
      p: '#ff2a6d', // hot-pink combat bandana/saddle
      g: '#ffe875', // gold buckle
      d: '#1e1b2e', // dark hooves/eye
    };
    const l0 = buildSprite(
      [
        '.w.w......',
        '.www......',
        '.wdcc.....',
        '.www......',
        '.ppw......',
        '.wwppppw..',
        '.wwpgppw..',
        '.w.w..w...',
        '.d.d..d...',
      ],
      plPal
    );
    const l1 = buildSprite(
      [
        '.w.w......',
        '.www......',
        '.wdcc.....',
        '.www......',
        '.ppw......',
        '.wwppppw..',
        '.wwpgppw..',
        'w..w...w..',
        'd..d...d..',
      ],
      plPal
    );
    this.playerLlamaFrames = [l0, l1];
    this.playerLlamaFlash = buildFlashSprite(l0);

    // Build all 13 enemies + bosses (2-frame animations)
    this.enemies = {
      grunt: [
        buildSprite(
          [
            '..rrrrrr..',
            '.ryryyryr.',
            '.rrrrrrrr.',
            'rr.rrrr.rr',
            'r..r..r..r',
            '..dd..dd..',
            '.dd....dd.',
          ],
          { r: '#ff4d6d', y: '#ffe875', d: '#7f1d1d' }
        ),
        buildSprite(
          [
            '..rrrrrr..',
            '.ryryyryr.',
            '.rrrrrrrr.',
            '.r.rrrr.r.',
            'r..r..r..r',
            '.dd....dd.',
            '..dd..dd..',
          ],
          { r: '#ff4d6d', y: '#ffe875', d: '#7f1d1d' }
        ),
      ],
      swarmer: [
        buildSprite(
          [
            'g..gg..g',
            '.gGGGGg.',
            'gGeyyeGg',
            '.GGGGGG.',
            'g.g..g.g',
          ],
          { g: '#16a34a', G: '#7ae582', e: '#ff006e', y: '#ffe875' }
        ),
        buildSprite(
          [
            '.g.gg.g.',
            '.gGGGGg.',
            'gGeyyeGg',
            '.GGGGGG.',
            '.g.gg.g.',
          ],
          { g: '#16a34a', G: '#7ae582', e: '#ff006e', y: '#ffe875' }
        ),
      ],
      hulk: [
        buildSprite(
          [
            '..mmmmmmmm..',
            '.mMMMMMMMMm.',
            'mMMrrMMrrMMm',
            'mMMMMMMMMMMm',
            'mMMddddddMMm',
            'mMm.mmmm.mMm',
            'mm..mmmm..mm',
            '...mm..mm...',
            '..dd....dd..',
          ],
          { m: '#64748b', M: '#cbd5e1', d: '#334155', r: '#ff2a6d' }
        ),
        buildSprite(
          [
            '..mmmmmmmm..',
            '.mMMMMMMMMm.',
            'mMMrrMMrrMMm',
            'mMMMMMMMMMMm',
            'mMMddddddMMm',
            'mMm.mmmm.mMm',
            'mm..mmmm..mm',
            '..mm....mm..',
            '...dd..dd...',
          ],
          { m: '#64748b', M: '#cbd5e1', d: '#334155', r: '#ff2a6d' }
        ),
      ],
      electrode: [
        buildSprite(
          [
            '...y...',
            '..yry..',
            '.yrrry.',
            'yrryrry',
            '.yrrry.',
            '..yry..',
            '...y...',
          ],
          { y: '#ffde59', r: '#ff3b30' }
        ),
        buildSprite(
          [
            'y..r..y',
            '.yryry.',
            '..rrr..',
            'rrryrrr',
            '..rrr..',
            '.yryry.',
            'y..r..y',
          ],
          { y: '#fff3a0', r: '#ff2a6d' }
        ),
      ],
      spitter: [
        buildSprite(
          [
            '..pppp..',
            '.pGGGGp.',
            'pGeeeeGp',
            'pGggggGp',
            '.g.gg.g.',
            'g..gg..g',
          ],
          { p: '#d946ef', G: '#a3e635', g: '#4d7c0f', e: '#fff75e' }
        ),
        buildSprite(
          [
            '..pppp..',
            '.pGGGGp.',
            'pGeeeeGp',
            'pGggggGp',
            'g..gg..g',
            '.g.gg.g.',
          ],
          { p: '#d946ef', G: '#a3e635', g: '#4d7c0f', e: '#fff75e' }
        ),
      ],
      brain: [
        buildSprite(
          [
            '..BBBBBB..',
            '.BppppppB.',
            'BpBBBBBBpB',
            'BppcyycppB',
            '.BppppppB.',
            '..c.cc.c..',
            '.c..c...c.',
          ],
          { B: '#f5d0fe', p: '#c026d3', c: '#22f3ff', y: '#ffe875' }
        ),
        buildSprite(
          [
            '..BBBBBB..',
            '.BppppppB.',
            'BpBBBBBBpB',
            'BppcyycppB',
            '.BppppppB.',
            '.c..cc..c.',
            '..c...c...',
          ],
          { B: '#f0abfc', p: '#a21caf', c: '#69c8ff', y: '#ff2a6d' }
        ),
      ],
      prog: [
        buildSprite(
          [
            '..rrrr..',
            '.rryyrr.',
            'rr.rr.rr',
            '..rrrr..',
            '.r.rr.r.',
            'r......r',
          ],
          { r: '#ff1e56', y: '#ffac41' }
        ),
        buildSprite(
          [
            '..rrrr..',
            '.ryyyyr.',
            '.r.rr.r.',
            '..rrrr..',
            'r..rr..r',
            '..r..r..',
          ],
          { r: '#ff1e56', y: '#ffe875' }
        ),
      ],
      enforcer: [
        buildSprite(
          [
            '.ccBBBBcc.',
            'cBddddddBc',
            'cBdccccdBc',
            'cBddddddBc',
            '.ccBBBBcc.',
            '..d.dd.d..',
            '.dd....dd.',
          ],
          { c: '#0284c7', B: '#38bdf8', d: '#0f172a' }
        ),
        buildSprite(
          [
            '.ccBBBBcc.',
            'cBddddddBc',
            'cBdwwwwdBc',
            'cBddddddBc',
            '.ccBBBBcc.',
            '.d..dd..d.',
            '..dd..dd..',
          ],
          { c: '#0284c7', B: '#7dd3fc', d: '#0f172a', w: '#e0f2fe' }
        ),
      ],
      splitter: [
        buildSprite(
          [
            '.pp..pp.',
            'pPPggPPp',
            'pPgeegPp',
            'pPPggPPp',
            '.pp..pp.',
            'p..pp..p',
          ],
          { p: '#9333ea', P: '#c084fc', g: '#4ade80', e: '#ffe875' }
        ),
        buildSprite(
          [
            'pp....pp',
            'pPPggPPp',
            'pPgeegPp',
            '.PPggPP.',
            '.pp..pp.',
            '.p.pp.p.',
          ],
          { p: '#9333ea', P: '#d8b4fe', g: '#4ade80', e: '#ffe875' }
        ),
      ],
      stalker: [
        buildSprite(
          [
            '...cc...',
            '..cCCc..',
            '.cCrrCc.',
            'cCCCCCCc',
            '.c.cc.c.',
            'r......r',
          ],
          { c: '#0891b2', C: '#22d3ee', r: '#ff2a6d' }
        ),
        buildSprite(
          [
            '...cc...',
            '..cCCc..',
            '.cCwwCc.',
            'cCCCCCCc',
            'c..cc..c',
            '.r....r.',
          ],
          { c: '#0891b2', C: '#67e8f9', r: '#ff2a6d', w: '#ffffff' }
        ),
      ],
      nest: [
        buildSprite(
          scalePixelArt(
            [
              '..pppp..',
              '.pPyyPp.',
              'pPyyyyPp',
              'pPyeeyPp',
              'pPyyyyPp',
              '.pPyyPp.',
              '..pppp..',
            ],
            2
          ),
          { p: '#581c87', P: '#a855f7', y: '#facc15', e: '#ff006e' }
        ),
        buildSprite(
          scalePixelArt(
            [
              '..pppp..',
              '.pPeePp.',
              'pPyyyyPp',
              'pPyeeyPp',
              'pPyyyyPp',
              '.pPeePp.',
              '..pppp..',
            ],
            2
          ),
          { p: '#6b21a8', P: '#c084fc', y: '#facc15', e: '#ff4d6d' }
        ),
      ],
      spheroid: [
        buildSprite(
          [
            '...rrrr...',
            '.rryyyyrr.',
            'ryr.rr.ryr',
            'ryrrwwrryr',
            'ryrrwwrryr',
            'ryr.rr.ryr',
            '.rryyyyrr.',
            '...rrrr...',
          ],
          { r: '#ff2a6d', y: '#ffe875', w: '#ffffff' }
        ),
        buildSprite(
          [
            '..yyyyyy..',
            '.yr.rr.ry.',
            'yr.rrrr.ry',
            'yrrywwyrry',
            'yrrywwyrry',
            'yr.rrrr.ry',
            '.yr.rr.ry.',
            '..yyyyyy..',
          ],
          { r: '#ff2a6d', y: '#ffe875', w: '#22f3ff' }
        ),
      ],
      quark: [
        buildSprite(
          [
            'cc..cc..cc',
            '.cpppppcc.',
            '.pccccccp.',
            'cpccwwccpc',
            'cpccwwccpc',
            '.pccccccp.',
            '.ccpppppc.',
            'cc..cc..cc',
          ],
          { c: '#22f3ff', p: '#c084fc', w: '#ffffff' }
        ),
        buildSprite(
          [
            'pp..cc..pp',
            '.cpccccpc.',
            'ccppppppcc',
            '.pccyyccp.',
            '.pccyyccp.',
            'ccppppppcc',
            '.cpccccpc.',
            'pp..cc..pp',
          ],
          { c: '#22f3ff', p: '#c084fc', y: '#ffe875' }
        ),
      ],
      tank: [
        buildSprite(
          [
            '.ddd..ddd.',
            'dOOddddOOd',
            'dOOOOOOOOd',
            'dOyyyyyyOd',
            'dOOooooOOd',
            'dOO.oo.OOd',
            '.ddd..ddd.',
          ],
          { d: '#475569', O: '#fb923c', o: '#c2410c', y: '#ffe875' }
        ),
        buildSprite(
          [
            'ddd....ddd',
            'dOOddddOOd',
            'dOOOOOOOOd',
            'dOywwwwyOd',
            'dOOooooOOd',
            'dOO.oo.OOd',
            'ddd....ddd',
          ],
          { d: '#64748b', O: '#fb923c', o: '#9a3412', y: '#ffe875', w: '#ffffff' }
        ),
      ],
      boss_overseer: [
        buildSprite(
          scalePixelArt(
            [
              'r...cccccc...r',
              '.r.cCCCCCCc.r.',
              '..cCddddddCc..',
              '.cCdRRRRRRdCc.',
              'cCCdRwwwwRdCCc',
              'cCCdRRRRRRdCCc',
              '.cCddddddddCc.',
              '..cCrr..rrCc..',
              '.r..cC..Cc..r.',
              'r...r....r...r',
            ],
            2
          ),
          { c: '#0e7490', C: '#22f3ff', d: '#0f172a', R: '#ff2a6d', w: '#ffffff', r: '#ff4d6d' }
        ),
        buildSprite(
          scalePixelArt(
            [
              '.r..cccccc..r.',
              '..rcCCCCCCcr..',
              '..cCddddddCc..',
              '.cCdRRRRRRdCc.',
              'cCCdRyyyyRdCCc',
              'cCCdRRRRRRdCCc',
              '.cCddddddddCc.',
              '..cCrr..rrCc..',
              'r...cC..Cc...r',
              '.r..r....r..r.',
            ],
            2
          ),
          { c: '#0e7490', C: '#67e8f9', d: '#0f172a', R: '#ff2a6d', y: '#ffe875', r: '#ff6a1a' }
        ),
      ],
      boss_omegatron: [
        buildSprite(
          scalePixelArt(
            [
              'yy..mmmmmmmm..yy',
              '.y.mOOOOOOOOm.y.',
              'mm.mOddddddOm.mm',
              'mOmmOdRRRRdOmmOm',
              'mOOOdRyyyyRdOOOm',
              'mOOOdRRRRRRdOOOm',
              'mOmmOddddddOmmOm',
              'mm.mOyy..yyOm.mm',
              '.y.mOmm..mmOm.y.',
              'yy.rr..mm..rr.yy',
              '...r...rr...r...',
            ],
            2
          ),
          { m: '#475569', O: '#ff6a1a', d: '#111827', R: '#ff0044', y: '#ffe875', r: '#ff9f1c' }
        ),
        buildSprite(
          scalePixelArt(
            [
              '.y..mmmmmmmm..y.',
              'yy.mOOOOOOOOm.yy',
              'mm.mOddddddOm.mm',
              'mOmmOdRRRRdOmmOm',
              'mOOOdRwwwwRdOOOm',
              'mOOOdRRRRRRdOOOm',
              'mOmmOddddddOmmOm',
              'mm.mOyy..yyOm.mm',
              'y..mOmm..mmOm..y',
              '.y.rr..mm..rr.y.',
              '..r....rr....r..',
            ],
            2
          ),
          { m: '#64748b', O: '#ff8811', d: '#111827', R: '#ff2a6d', y: '#ffe875', w: '#ffffff', r: '#ffe875' }
        ),
      ],
      spiker: [
        buildSprite(
          [
            '..y..y..',
            '.yprrpy.',
            'ypRRRRpy',
            '.pRwwRp.',
            '.pRddRp.',
            'ypRRRRpy',
            '.yprrpy.',
            '..y..y..',
          ],
          { y: '#fde047', p: '#fb7185', R: '#e11d48', r: '#fda4af', w: '#ffffff', d: '#1e1b2e' }
        ),
        buildSprite(
          [
            'y..yy..y',
            '.ppRRpp.',
            'yRprrpRy',
            'yRwRRwRy',
            'yRddddRy',
            'yRprrpRy',
            '.ppRRpp.',
            'y..yy..y',
          ],
          { y: '#fde047', p: '#fb7185', R: '#e11d48', r: '#fda4af', w: '#ffffff', d: '#1e1b2e' }
        ),
      ],
      mandelbrot: [
        buildSprite(
          [
            '....cc....',
            '...cggc...',
            '..cpddpc..',
            'cccddddccc',
            'cgpddddpgc',
            'cccddddccc',
            '..cpddpc..',
            '...cggc...',
            '....cc....',
          ],
          { c: '#22f3ff', g: '#ffe875', p: '#c084fc', d: '#0f0720' }
        ),
        buildSprite(
          [
            '....pp....',
            '...pccp...',
            '..pgddgp..',
            'pppddddppp',
            'pcgddddgcp',
            'pppddddppp',
            '..pgddgp..',
            '...pccp...',
            '....pp....',
          ],
          { c: '#22f3ff', g: '#ffe875', p: '#e879f9', d: '#0f0720' }
        ),
      ],
      baiter: [
        buildSprite(
          [
            '..cccccc..',
            '.cmggggmc.',
            'ccwmmmmwcc',
            'gmmmmmmmmg',
            'ccwmmmmwcc',
            '.c.c..c.c.',
          ],
          { c: '#22f3ff', m: '#ff2a6d', g: '#ffe875', w: '#ffffff' }
        ),
        buildSprite(
          [
            '..mmmmmm..',
            '.gcwwwwcg.',
            'mmgccccgmm',
            'cggggggggc',
            'mmgccccgmm',
            '.m.m..m.m.',
          ],
          { c: '#22f3ff', m: '#ff2a6d', g: '#ffe875', w: '#ffffff' }
        ),
      ],
    };

    this.weight16Sprite = buildSprite(
      scalePixelArt(
        [
          '....yyyy....',
          '...y....y...',
          '..dddddddd..',
          '.dsmmmmmmsd.',
          '.dmyymyyymd.',
          '.dmyymydymd.',
          '.dmyymyyymd.',
          '.dmyymydymd.',
          '.dmyymyyymd.',
          'dsmmmmmmmmsd',
          'dddddddddddd',
        ],
        2
      ),
      { d: '#09090b', s: '#64748b', m: '#334155', y: '#facc15' }
    );

    this.enemyFlashes = {} as Record<EnemyId, SpriteEntry[]>;
    for (const id of Object.keys(this.enemies) as EnemyId[]) {
      this.enemyFlashes[id] = this.enemies[id].map((s) => buildFlashSprite(s));
    }

    // Rescuable waving human
    const hPal = { s: '#ffcdb2', b: '#4cc9f0', d: '#1d3557', h: '#f4a261' };
    this.humanFrames = [
      buildSprite(
        [
          '..hh..',
          '..ss..',
          's.bb.s',
          '.bbbb.',
          '..dd..',
          '.d..d.',
        ],
        hPal
      ),
      buildSprite(
        [
          's.hh.s',
          '.sss..',
          '..bb..',
          '.bbbb.',
          '..dd..',
          '..d.d.',
        ],
        hPal
      ),
    ];

    // Iconic Llamatron cyber-llama!
    const lPal = { w: '#fff8eb', c: '#22f3ff', p: '#ff2a6d', d: '#3d2c2e' };
    this.llamaFrames = [
      buildSprite(
        [
          '.w.w....',
          '.www....',
          '.wpc....',
          '.ww.....',
          '.wwwwww.',
          '.wwwwww.',
          '.w.w..w.',
          '.d.d..d.',
        ],
        lPal
      ),
      buildSprite(
        [
          '.w.w....',
          '.www....',
          '.wpc....',
          '.ww.....',
          '.wwwwww.',
          '.wwwwww.',
          '.w..w.w.',
          '.d..d.d.',
        ],
        lPal
      ),
    ];

    // Llamatron Beasties: Sheep, Goat & Camel!
    const shPal = { w: '#f8fafc', c: '#cbd5e1', d: '#334155', p: '#ff79c6' };
    this.sheepFrames = [
      buildSprite(
        [
          '.wwww...',
          'wwwwwdd.',
          'wwcwwpd.',
          'wwwwwd..',
          '.d...d..',
        ],
        shPal
      ),
      buildSprite(
        [
          '.wwww...',
          'wwwwwdd.',
          'wwcwwpd.',
          'wwwwwd..',
          '..d.d...',
        ],
        shPal
      ),
    ];
    const gtPal = { g: '#d6d3d1', d: '#44403c', y: '#ffe875', c: '#22f3ff' };
    this.goatFrames = [
      buildSprite(
        [
          'd..d....',
          '.gg.....',
          'gygc....',
          '.gggggg.',
          '.g.g..g.',
          '.d.d..d.',
        ],
        gtPal
      ),
      buildSprite(
        [
          'd..d....',
          '.gg.....',
          'gygc....',
          '.gggggg.',
          '..g..g..',
          '..d..d..',
        ],
        gtPal
      ),
    ];
    const cmPal = { t: '#fbbf24', o: '#d97706', d: '#451a03', c: '#22f3ff' };
    this.camelFrames = [
      buildSprite(
        [
          'tt......',
          'tc.ttt..',
          't.tooot.',
          'ttttttt.',
          't..t..t.',
          'd..d..d.',
        ],
        cmPal
      ),
      buildSprite(
        [
          'tt......',
          'tc.ttt..',
          't.tooot.',
          'ttttttt.',
          '.t.t.t..',
          '.d.d.d..',
        ],
        cmPal
      ),
    ];

    // Llamatron Buddy Droid helper companion
    const bdPal = { c: '#22f3ff', w: '#ffffff', y: '#ffe875', d: '#1e293b' };
    this.buddyDroidFrames = [
      buildSprite(
        [
          '..yy..',
          '.cccc.',
          'ccwwcc',
          'cdyydc',
          '.cccc.',
          '..cc..',
        ],
        bdPal
      ),
      buildSprite(
        [
          '..cc..',
          '.cccc.',
          'cdwwdc',
          'ccyycc',
          '.cccc.',
          '..yy..',
        ],
        bdPal
      ),
    ];

    // Weapon crate base (tinted border added dynamically when drawing)
    this.crate = buildSprite(
      [
        'bbbbbbbb',
        'bddddddB',
        'bdwwwwdB',
        'bdwddwdB',
        'bdwwwwdB',
        'bddddddB',
        'bBBBBBBB',
      ],
      { b: '#94a3b8', B: '#e2e8f0', d: '#1e293b', w: '#f8fafc' }
    );

    // Powerup icons
    this.powerups = {
      medkit: buildSprite(
        [
          '.wwwwww.',
          'wwrrrrww',
          'wwrrrrww',
          'rrrrrrrr',
          'wwrrrrww',
          'wwrrrrww',
          '.wwwwww.',
        ],
        { w: '#f8fafc', r: '#22c55e' }
      ),
      overdrive: buildSprite(
        [
          '..yyyy..',
          '.yywwyy.',
          'yyywwyyy',
          'yyyyyyyy',
          '..yyy...',
          '.yy.....',
          'y.......',
        ],
        { y: '#facc15', w: '#ffffff' }
      ),
      shield: buildSprite(
        [
          '.cccccc.',
          'ccwwwwcc',
          'cwwbbwwc',
          'cwbwwbwc',
          '.ccbbcc.',
          '..cccc..',
          '...cc...',
        ],
        { c: '#38bdf8', w: '#e0f2fe', b: '#0284c7' }
      ),
      fire_bullets: buildSprite(
        [
          '...rr...',
          '..roor..',
          '.roYYor.',
          'roYwwYor',
          'rooYYoor',
          '.roooir.',
          '..rrrr..',
        ],
        { r: '#dc2626', o: '#ff6a1a', Y: '#ffe875', w: '#ffffff', i: '#ff3b00' }
      ),
      double_xp: buildSprite(
        [
          '.pppppp.',
          'ppwwwwpp',
          'pwpwwpwp',
          'ppwwwwpp',
          'pwpwwpwp',
          'ppwwwwpp',
          '.pppppp.',
        ],
        { p: '#c084fc', w: '#ffffff' }
      ),
      emp_nuke: buildSprite(
        [
          '..cccc..',
          '.cwwwwc.',
          'cwccccwc',
          'cwcwwcwc',
          'cwccccwc',
          '.cwwwwc.',
          '..cccc..',
        ],
        { c: '#22f3ff', w: '#ffffff' }
      ),
      reflex_boost: buildSprite(
        [
          'pppppppp',
          '.pwbbwp.',
          '..pwwp..',
          '...bb...',
          '..pwwp..',
          '.pwbbwp.',
          'pppppppp',
        ],
        { p: '#b46cff', w: '#ffffff', b: '#22f3ff' }
      ),
      freeze: buildSprite(
        [
          '...cc...',
          'c.cwwc.c',
          '.cwbbwc.',
          'cwbwwbwc',
          '.cwbbwc.',
          'c.cwwc.c',
          '...cc...',
        ],
        { c: '#7dd3fc', w: '#e0f2fe', b: '#38bdf8' }
      ),
      fireblast: buildSprite(
        [
          'r..oo..r',
          '.oyyyyo.',
          '.oywwyo.',
          'ooywwyoo',
          '.oywwyo.',
          '.oyyyyo.',
          'r..oo..r',
        ],
        { r: '#dc2626', o: '#ff6a1a', y: '#ffe875', w: '#ffffff' }
      ),
      shock_chain: buildSprite(
        [
          '..cccc..',
          '..cwwc..',
          '.cwwcc..',
          'cwwwwwwc',
          '..ccwwc.',
          '..cwwc..',
          '..cccc..',
        ],
        { c: '#69c8ff', w: '#ffffff' }
      ),
      energizer: buildSprite(
        [
          '..yyyy..',
          '.yywwyy.',
          'yyyyyyy.',
          'yyyyy...',
          'yyyyyyy.',
          '.yywwyy.',
          '..yyyy..',
        ],
        { y: '#ffe875', w: '#ffffff' }
      ),
      nuke: buildSprite(
        [
          '.rrrrrr.',
          'ryyyyyyr',
          'ryryyryr',
          'ryywwyyr',
          'ryryyryr',
          'ryyyyyyr',
          '.rrrrrr.',
        ],
        { r: '#ff2a6d', y: '#ff9f1c', w: '#ffffff' }
      ),
      love_potion: buildSprite(
        [
          '.pp..pp.',
          'pwwppppp',
          'pwpppppp',
          'pppppppp',
          '.pppppp.',
          '..pppp..',
          '...pp...',
        ],
        { p: '#ff2a6d', w: '#ffffff' }
      ),
      three_way: buildSprite(
        [
          'c..yy..c',
          '.c.yy.c.',
          '..cyyc..',
          '...ww...',
          '..cyyc..',
          '...yy...',
          '...cc...',
        ],
        { c: '#22f3ff', y: '#ffe875', w: '#ffffff' }
      ),
      buddy_droid: buildSprite(
        [
          '..yyyy..',
          '.cccccc.',
          'ccwwwwcc',
          'cdyccydc',
          '.cccccc.',
          '..c..c..',
          '..y..y..',
        ],
        { c: '#22f3ff', y: '#ffe875', w: '#ffffff', d: '#1e293b' }
      ),
      floyd_prism: buildSprite(
        [
          '...ww...',
          '..w..w..',
          '..w..wr.',
          '.w.cc.yo',
          '.w.pp.gg',
          'w.yyyy.b',
          'wwwwwwww',
        ],
        { w: '#ffffff', r: '#ff2a6d', o: '#ff6a1a', y: '#ffe875', g: '#4ade80', b: '#38bdf8', c: '#22f3ff', p: '#c084fc' }
      ),
    };
  }
}
