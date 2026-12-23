import type { GameSim } from '../sim/GameSim';
import type { InputDevice } from '../sim/types';
import { CanvasScene, type PointLight, type ShockwaveUniform } from './CanvasScene';
import { BLOOM_BLUR_FRAG, COMPOSITE_FRAG, FULLSCREEN_VERT } from './shaders';

export type CrtMode = 0 | 1 | 2; // 0 = Raw Clean, 1 = Sharp + Bloom, 2 = CRT Arcade

function compileShader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const sh = gl.createShader(type);
  if (!sh) throw new Error('Failed to create shader');
  gl.shaderSource(sh, source);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(sh) ?? 'unknown shader error';
    gl.deleteShader(sh);
    throw new Error(`Shader compile error: ${info}`);
  }
  return sh;
}

function linkProgram(gl: WebGL2RenderingContext, vertSrc: string, fragSrc: string): WebGLProgram {
  const v = compileShader(gl, gl.VERTEX_SHADER, vertSrc);
  const f = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc);
  const prog = gl.createProgram();
  if (!prog) throw new Error('Failed to create program');
  gl.attachShader(prog, v);
  gl.attachShader(prog, f);
  gl.linkProgram(prog);
  gl.deleteShader(v);
  gl.deleteShader(f);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(prog) ?? 'unknown link error';
    gl.deleteProgram(prog);
    throw new Error(`Program link error: ${info}`);
  }
  return prog;
}

interface BlurUniforms {
  uTex: WebGLUniformLocation | null;
  uTexelSize: WebGLUniformLocation | null;
  uDir: WebGLUniformLocation | null;
}

interface CompUniforms {
  uSceneTex: WebGLUniformLocation | null;
  uBloomTex: WebGLUniformLocation | null;
  uResolution: WebGLUniformLocation | null;
  uSceneSize: WebGLUniformLocation | null;
  uTime: WebGLUniformLocation | null;
  uCrtMode: WebGLUniformLocation | null;
  uTimeSlow: WebGLUniformLocation | null;
  uDamageFlash: WebGLUniformLocation | null;
  uLowHp: WebGLUniformLocation | null;
  uShockwaveCount: WebGLUniformLocation | null;
  uShockwaves: WebGLUniformLocation | null;
  uLightCount: WebGLUniformLocation | null;
  uLightPosRad: WebGLUniformLocation | null;
  uLightCol: WebGLUniformLocation | null;
}

/**
 * Multi-pass WebGL2 GLSL compositor with crisp NEAREST scene upscaling,
 * half-res separable phosphor bloom, shockwave UV distortion, dynamic 2D point lighting,
 * Time-Slow color grading, and toggleable CRT scanlines/curvature.
 * Caches all uniform locations once and updates textures in-place via `texSubImage2D`.
 */
export class WebGLRenderer {
  public readonly canvas: HTMLCanvasElement;
  public readonly scene: CanvasScene;
  public crtMode: CrtMode = 2;
  public readonly usingWebGL: boolean;
  /** Called when the GPU context is lost; drawing resumes by itself once the browser restores it. */
  public onContextLost: (() => void) | null = null;

  private gl: WebGL2RenderingContext | null = null;
  private ctx2d: CanvasRenderingContext2D | null = null;
  private blurProg: WebGLProgram | null = null;
  private compProg: WebGLProgram | null = null;
  private blurLoc: BlurUniforms | null = null;
  private compLoc: CompUniforms | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private sceneTex: WebGLTexture | null = null;
  private emissiveTex: WebGLTexture | null = null;
  private bloomTexA: WebGLTexture | null = null;
  private bloomTexB: WebGLTexture | null = null;
  private fboA: WebGLFramebuffer | null = null;
  private fboB: WebGLFramebuffer | null = null;
  private contextLost = false;
  private bloomW = 240;
  private bloomH = 135;

  private readonly swData = new Float32Array(8 * 4);
  private readonly lightPosData = new Float32Array(16 * 4);
  private readonly lightColData = new Float32Array(16 * 3);

  constructor(canvas: HTMLCanvasElement) {
    this.scene = new CanvasScene();

    let glOk = false;
    try {
      const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: false });
      if (gl) {
        this.gl = gl;
        this.initGL(gl);
        glOk = true;
      }
    } catch (err) {
      console.warn('WebGL2 initialization failed, falling back to 2D canvas:', err);
      this.gl = null;
      // A canvas that has handed out a WebGL context can never give a 2D one, so swap in a new element
      const replacement = canvas.cloneNode(false) as HTMLCanvasElement;
      canvas.replaceWith(replacement);
      canvas = replacement;
    }

    this.canvas = canvas;
    this.usingWebGL = glOk;
    if (glOk) {
      canvas.addEventListener('webglcontextlost', this.handleContextLost);
      canvas.addEventListener('webglcontextrestored', this.handleContextRestored);
    } else {
      this.ctx2d = canvas.getContext('2d');
    }
    this.resize(window.innerWidth, window.innerHeight);
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault(); // Required, or the browser never restores the context
    this.contextLost = true;
    this.onContextLost?.();
  };

  private handleContextRestored = (): void => {
    if (!this.gl) return;
    try {
      this.initGL(this.gl); // Every GL object died with the old context
      this.contextLost = false;
      this.resize(window.innerWidth, window.innerHeight);
    } catch (err) {
      console.error('Could not rebuild WebGL resources after a context loss:', err);
    }
  };

  private createTex(gl: WebGL2RenderingContext, filter: number, w: number, h: number): WebGLTexture {
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    return tex;
  }

  private initGL(gl: WebGL2RenderingContext): void {
    this.blurProg = linkProgram(gl, FULLSCREEN_VERT, BLOOM_BLUR_FRAG);
    this.compProg = linkProgram(gl, FULLSCREEN_VERT, COMPOSITE_FRAG);

    this.blurLoc = {
      uTex: gl.getUniformLocation(this.blurProg, 'uTex'),
      uTexelSize: gl.getUniformLocation(this.blurProg, 'uTexelSize'),
      uDir: gl.getUniformLocation(this.blurProg, 'uDir'),
    };
    this.compLoc = {
      uSceneTex: gl.getUniformLocation(this.compProg, 'uSceneTex'),
      uBloomTex: gl.getUniformLocation(this.compProg, 'uBloomTex'),
      uResolution: gl.getUniformLocation(this.compProg, 'uResolution'),
      uSceneSize: gl.getUniformLocation(this.compProg, 'uSceneSize'),
      uTime: gl.getUniformLocation(this.compProg, 'uTime'),
      uCrtMode: gl.getUniformLocation(this.compProg, 'uCrtMode'),
      uTimeSlow: gl.getUniformLocation(this.compProg, 'uTimeSlow'),
      uDamageFlash: gl.getUniformLocation(this.compProg, 'uDamageFlash'),
      uLowHp: gl.getUniformLocation(this.compProg, 'uLowHp'),
      uShockwaveCount: gl.getUniformLocation(this.compProg, 'uShockwaveCount'),
      uShockwaves: gl.getUniformLocation(this.compProg, 'uShockwaves'),
      uLightCount: gl.getUniformLocation(this.compProg, 'uLightCount'),
      uLightPosRad: gl.getUniformLocation(this.compProg, 'uLightPosRad'),
      uLightCol: gl.getUniformLocation(this.compProg, 'uLightCol'),
    };

    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const buf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

    const loc = gl.getAttribLocation(this.compProg, 'aPos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    this.vao = vao;

    this.sceneTex = this.createTex(gl, gl.NEAREST, this.scene.viewW, this.scene.viewH);
    this.emissiveTex = this.createTex(gl, gl.LINEAR, this.scene.viewW, this.scene.viewH);

    this.bloomW = Math.max(64, Math.round(this.scene.viewW / 2));
    this.bloomH = Math.max(64, Math.round(this.scene.viewH / 2));
    this.bloomTexA = this.createTex(gl, gl.LINEAR, this.bloomW, this.bloomH);
    this.bloomTexB = this.createTex(gl, gl.LINEAR, this.bloomW, this.bloomH);

    this.fboA = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboA);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.bloomTexA, 0);

    this.fboB = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboB);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.bloomTexB, 0);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  }

  public resize(screenW: number, screenH: number): void {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(320, Math.round(screenW * dpr));
    const h = Math.max(240, Math.round(screenH * dpr));
    this.canvas.width = w;
    this.canvas.height = h;
    this.scene.resize(screenW, screenH);

    if (this.gl && this.sceneTex && this.emissiveTex && this.bloomTexA && this.bloomTexB) {
      const gl = this.gl;
      gl.bindTexture(gl.TEXTURE_2D, this.sceneTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, this.scene.viewW, this.scene.viewH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindTexture(gl.TEXTURE_2D, this.emissiveTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, this.scene.viewW, this.scene.viewH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);

      this.bloomW = Math.max(64, Math.round(this.scene.viewW / 2));
      this.bloomH = Math.max(64, Math.round(this.scene.viewH / 2));
      gl.bindTexture(gl.TEXTURE_2D, this.bloomTexA);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, this.bloomW, this.bloomH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindTexture(gl.TEXTURE_2D, this.bloomTexB);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, this.bloomW, this.bloomH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }
  }

  public cycleCrtMode(): CrtMode {
    this.crtMode = ((this.crtMode + 1) % 3) as CrtMode;
    return this.crtMode;
  }

  public render(
    sim: GameSim,
    showReticle: boolean,
    activeDevice: InputDevice = 'kbm',
    alpha = 1
  ): void {
    const { lights, lightCount, shockwaves, shockwaveCount } = this.scene.render(
      sim,
      showReticle,
      activeDevice,
      alpha
    );
    if (this.contextLost) return;
    if (!this.usingWebGL || !this.gl || !this.blurProg || !this.compProg || !this.blurLoc || !this.compLoc || !this.vao) {
      if (this.ctx2d) {
        this.ctx2d.imageSmoothingEnabled = false;
        this.ctx2d.drawImage(this.scene.sceneCanvas, 0, 0, this.canvas.width, this.canvas.height);
      }
      return;
    }

    const gl = this.gl;
    const blurLoc = this.blurLoc;
    const compLoc = this.compLoc;
    gl.bindVertexArray(this.vao);

    // Upload offscreen scene + emissive canvases in-place (zero texture reallocation)
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sceneTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.scene.sceneCanvas);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.emissiveTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.scene.emissiveCanvas);

    // Pass 1: separable bloom blur (horizontal -> vertical)
    if (this.crtMode >= 1) {
      gl.useProgram(this.blurProg);
      gl.viewport(0, 0, this.bloomW, this.bloomH);
      gl.uniform1i(blurLoc.uTex, 0);
      gl.uniform2f(blurLoc.uTexelSize, 1 / this.bloomW, 1 / this.bloomH);

      // Horizontal pass from emissiveTex -> fboA
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboA);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.emissiveTex);
      gl.uniform2f(blurLoc.uDir, 1, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      // Vertical pass from bloomTexA -> fboB
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboB);
      gl.bindTexture(gl.TEXTURE_2D, this.bloomTexA);
      gl.uniform2f(blurLoc.uDir, 0, 1);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      // Extra soft bloom pass
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboA);
      gl.bindTexture(gl.TEXTURE_2D, this.bloomTexB);
      gl.uniform2f(blurLoc.uDir, 1.8, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboB);
      gl.bindTexture(gl.TEXTURE_2D, this.bloomTexA);
      gl.uniform2f(blurLoc.uDir, 0, 1.8);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    // Pass 2: composite to screen
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.useProgram(this.compProg);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sceneTex);
    gl.uniform1i(compLoc.uSceneTex, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.bloomTexB);
    gl.uniform1i(compLoc.uBloomTex, 1);

    gl.uniform2f(compLoc.uResolution, this.canvas.width, this.canvas.height);
    gl.uniform2f(compLoc.uSceneSize, this.scene.viewW, this.scene.viewH);
    gl.uniform1f(compLoc.uTime, sim.time);
    gl.uniform1i(compLoc.uCrtMode, this.crtMode);
    gl.uniform1f(compLoc.uTimeSlow, sim.timeSlowFactor);
    gl.uniform1f(compLoc.uDamageFlash, this.scene.damageFlash);

    const hpPct = sim.player.hp / Math.max(1, sim.player.maxHp);
    const lowHp = hpPct < 0.32 ? (0.32 - hpPct) / 0.32 : 0;
    gl.uniform1f(compLoc.uLowHp, lowHp);

    this.uploadShockwaves(gl, compLoc, shockwaves, shockwaveCount);
    this.uploadLights(gl, compLoc, lights, lightCount);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  private uploadShockwaves(
    gl: WebGL2RenderingContext,
    loc: CompUniforms,
    list: ShockwaveUniform[],
    count: number
  ): void {
    const n = Math.min(8, count);
    for (let i = 0; i < n; i++) {
      const s = list[i]!;
      this.swData[i * 4 + 0] = s.uvX;
      this.swData[i * 4 + 1] = s.uvY;
      this.swData[i * 4 + 2] = s.radius;
      this.swData[i * 4 + 3] = s.strength;
    }
    gl.uniform1i(loc.uShockwaveCount, n);
    gl.uniform4fv(loc.uShockwaves, this.swData);
  }

  private uploadLights(
    gl: WebGL2RenderingContext,
    loc: CompUniforms,
    list: PointLight[],
    count: number
  ): void {
    const n = Math.min(16, count);
    for (let i = 0; i < n; i++) {
      const l = list[i]!;
      this.lightPosData[i * 4 + 0] = l.uvX;
      this.lightPosData[i * 4 + 1] = l.uvY;
      this.lightPosData[i * 4 + 2] = l.radius;
      this.lightPosData[i * 4 + 3] = l.intensity;
      this.lightColData[i * 3 + 0] = l.r;
      this.lightColData[i * 3 + 1] = l.g;
      this.lightColData[i * 3 + 2] = l.b;
    }
    gl.uniform1i(loc.uLightCount, n);
    gl.uniform4fv(loc.uLightPosRad, this.lightPosData);
    gl.uniform3fv(loc.uLightCol, this.lightColData);
  }
}
