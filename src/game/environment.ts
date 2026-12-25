import { HEIGHT, RING_SPEED, WIDTH } from './constants';
import { createRng, normalizeAngleDiff } from './geometry';
import type {
  BlackPool,
  CaveLayer,
  CaveScene,
  CaveWave,
  DustMote,
  Ember,
  FungusSite,
  GravelPatch,
  LooseBeam,
  MistBand,
  Obstacle,
  Point2D,
  Ring,
  WaterDrop,
  WaterRipple,
  WetPrint,
} from './types';

function hash2D(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function valueNoise2D(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);

  const a = hash2D(ix, iy, seed);
  const b = hash2D(ix + 1, iy, seed);
  const c = hash2D(ix, iy + 1, seed);
  const d = hash2D(ix + 1, iy + 1, seed);

  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm2D(x: number, y: number, seed: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise2D(x * freq, y * freq, seed + i * 97) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.02;
  }
  return sum / norm;
}

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function fillRockNoiseLayer(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  seed: number,
  baseR: number,
  baseG: number,
  baseB: number,
  contrast: number,
  scale: number,
  alpha: number
): void {
  const step = 4;
  const sw = Math.ceil(w / step);
  const sh = Math.ceil(h / step);
  const small = makeCanvas(sw, sh);
  const sctx = small.getContext('2d')!;
  const img = sctx.createImageData(sw, sh);
  const data = img.data;

  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      const n1 = fbm2D(x * scale, y * scale, seed, 4);
      const strata = Math.sin((y * 0.24 + n1 * 4.5) * 1.15) * 0.5 + 0.5;
      const ridge = 1 - Math.abs(n1 * 2 - 1);
      const shade = 0.45 + n1 * 0.55 * contrast + strata * 0.16 + ridge * 0.1;
      const idx = (y * sw + x) * 4;
      data[idx] = Math.max(0, Math.min(255, Math.round(baseR * shade)));
      data[idx + 1] = Math.max(0, Math.min(255, Math.round(baseG * shade)));
      data[idx + 2] = Math.max(0, Math.min(255, Math.round(baseB * shade)));
      data[idx + 3] = Math.round(255 * alpha);
    }
  }
  sctx.putImageData(img, 0, 0);

  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(small, 0, 0, w, h);
  ctx.restore();
}

function drawRockWallPolygon(
  ctx: CanvasRenderingContext2D,
  pts: Array<[number, number]>,
  texture: HTMLCanvasElement,
  fillTint: string,
  rimStroke: string,
  lineWidth: number,
  rand: () => number
): void {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i][0], pts[i][1]);
  }
  ctx.closePath();

  const pat = ctx.createPattern(texture, 'repeat');
  if (pat) {
    ctx.fillStyle = pat;
    ctx.fill();
  }

  ctx.fillStyle = fillTint;
  ctx.fill();

  ctx.save();
  ctx.clip();

  // Subtle uneven inner rock cracks & mineral veins along the wall surface
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);

  const veinCount = Math.max(3, Math.floor((maxX - minX + (maxY - minY)) / 180));
  for (let v = 0; v < veinCount; v++) {
    let vx = minX + rand() * (maxX - minX);
    let vy = minY + rand() * (maxY - minY);
    const isMineral = rand() < 0.45;
    ctx.strokeStyle = isMineral ? 'rgba(132, 168, 178, 0.22)' : 'rgba(6, 12, 16, 0.48)';
    ctx.lineWidth = isMineral ? 0.8 + rand() * 0.7 : 1.1 + rand() * 1.1;
    ctx.beginPath();
    ctx.moveTo(vx, vy);
    const segs = 3 + Math.floor(rand() * 4);
    for (let s = 0; s < segs; s++) {
      vx += (rand() - 0.5) * 24;
      vy += 10 + rand() * 18;
      ctx.lineTo(vx, vy);
    }
    ctx.stroke();
  }

  // Glossy wet seepage streaks
  const wetCount = Math.max(2, Math.floor((maxX - minX) / 140));
  for (let s = 0; s < wetCount; s++) {
    const sx = minX + rand() * (maxX - minX);
    const sy = minY + rand() * Math.max(20, (maxY - minY) * 0.45);
    const len = 24 + rand() * 52;
    const wg = ctx.createLinearGradient(sx, sy, sx + 2, sy + len);
    wg.addColorStop(0, 'rgba(120, 188, 202, 0)');
    wg.addColorStop(0.32, 'rgba(128, 198, 212, 0.18)');
    wg.addColorStop(0.75, 'rgba(72, 138, 152, 0.1)');
    wg.addColorStop(1, 'rgba(72, 138, 152, 0)');
    ctx.strokeStyle = wg;
    ctx.lineWidth = 1.2 + rand() * 2.2;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.quadraticCurveTo(sx + (rand() - 0.5) * 8, sy + len * 0.5, sx + (rand() - 0.5) * 5, sy + len);
    ctx.stroke();
  }

  ctx.restore();

  ctx.strokeStyle = rimStroke;
  ctx.lineWidth = lineWidth;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();
}

function drawDetailedStalactite(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  halfW: number,
  len: number,
  rand: () => number,
  darkTone: string,
  midTone: string,
  litTone: string,
  edgeTone: string
): void {
  const tipX = sx + (rand() - 0.5) * 4.5;
  const tipY = sy + len;

  const grad = ctx.createLinearGradient(sx - halfW, sy, sx + halfW, sy);
  grad.addColorStop(0, darkTone);
  grad.addColorStop(0.38, midTone);
  grad.addColorStop(0.76, litTone);
  grad.addColorStop(1, darkTone);

  ctx.fillStyle = grad;
  ctx.strokeStyle = edgeTone;
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(sx - halfW, sy);
  ctx.lineTo(sx - halfW * 0.62, sy + len * 0.28);
  ctx.lineTo(sx - halfW * 0.34, sy + len * 0.62);
  ctx.lineTo(tipX, tipY);
  ctx.lineTo(sx + halfW * 0.38, sy + len * 0.56);
  ctx.lineTo(sx + halfW * 0.68, sy + len * 0.24);
  ctx.lineTo(sx + halfW, sy);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Subtle horizontal growth ridges & wet highlight
  ctx.strokeStyle = 'rgba(128, 194, 208, 0.22)';
  ctx.lineWidth = 0.7;
  for (let r = 0.22; r < 0.72; r += 0.22) {
    const rw = halfW * (1 - r * 0.78);
    ctx.beginPath();
    ctx.moveTo(sx - rw * 0.6, sy + len * r);
    ctx.quadraticCurveTo(sx, sy + len * r + 1.5, sx + rw * 0.6, sy + len * r);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(176, 224, 232, 0.36)';
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.moveTo(sx + halfW * 0.14, sy + 2);
  ctx.lineTo(tipX + 0.4, tipY - 1.5);
  ctx.stroke();
}

function drawDetailedStalagmite(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  halfW: number,
  len: number,
  rand: () => number,
  darkTone: string,
  midTone: string,
  litTone: string,
  edgeTone: string
): void {
  const tipX = sx + (rand() - 0.5) * 4.5;
  const tipY = sy - len;

  const grad = ctx.createLinearGradient(sx - halfW, sy, sx + halfW, sy);
  grad.addColorStop(0, darkTone);
  grad.addColorStop(0.36, midTone);
  grad.addColorStop(0.74, litTone);
  grad.addColorStop(1, darkTone);

  ctx.fillStyle = grad;
  ctx.strokeStyle = edgeTone;
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(sx - halfW, sy);
  ctx.lineTo(sx - halfW * 0.64, sy - len * 0.28);
  ctx.lineTo(sx - halfW * 0.36, sy - len * 0.62);
  ctx.lineTo(tipX, tipY);
  ctx.lineTo(sx + halfW * 0.34, sy - len * 0.56);
  ctx.lineTo(sx + halfW * 0.66, sy - len * 0.26);
  ctx.lineTo(sx + halfW, sy);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = 'rgba(168, 218, 228, 0.3)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(sx + halfW * 0.12, sy - 2);
  ctx.lineTo(tipX + 0.3, tipY + 1.5);
  ctx.stroke();
}

function drawFungusCluster(ctx: CanvasRenderingContext2D, fx: number, fy: number, rand: () => number): void {
  const haloR = 16 + rand() * 12;
  const halo = ctx.createRadialGradient(fx, fy, 1, fx, fy, haloR);
  halo.addColorStop(0, 'rgba(56, 198, 178, 0.32)');
  halo.addColorStop(0.45, 'rgba(38, 152, 146, 0.12)');
  halo.addColorStop(1, 'rgba(38, 152, 146, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(fx, fy, haloR, 0, Math.PI * 2);
  ctx.fill();

  const caps = 3 + Math.floor(rand() * 3);
  for (let c = 0; c < caps; c++) {
    const ox = fx + (rand() - 0.5) * 9;
    const oy = fy + (rand() - 0.5) * 7;
    const capR = 1.4 + rand() * 1.9;

    ctx.strokeStyle = 'rgba(46, 134, 128, 0.6)';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(ox, oy + 2.8);
    ctx.lineTo(ox, oy);
    ctx.stroke();

    ctx.fillStyle = 'rgba(104, 232, 212, 0.82)';
    ctx.beginPath();
    ctx.arc(ox, oy, capR, Math.PI, 0, false);
    ctx.closePath();
    ctx.fill();
  }
}

export class CaveEnvironmentRenderer {
  private rockPatternCanvas: HTMLCanvasElement;
  private floorCanvas: HTMLCanvasElement;
  private mistSprite: HTMLCanvasElement;
  private caveScene: CaveScene;
  private caveMaskCanvas: HTMLCanvasElement;
  private caveMaskCtx: CanvasRenderingContext2D;
  private waveAlphaCanvas: HTMLCanvasElement;
  private waveAlphaCtx: CanvasRenderingContext2D;
  private obstacleSprites = new Map<Obstacle, HTMLCanvasElement>();

  constructor() {
    this.rockPatternCanvas = this.buildRockTextureCanvas(256, 256);
    this.floorCanvas = this.buildFloorTextureCanvas();
    this.mistSprite = this.buildMistSprite();
    this.caveScene = this.buildRealisticCaveScene();

    this.caveMaskCanvas = makeCanvas(WIDTH, HEIGHT);
    this.caveMaskCtx = this.caveMaskCanvas.getContext('2d')!;
    this.waveAlphaCanvas = makeCanvas(WIDTH, HEIGHT);
    this.waveAlphaCtx = this.waveAlphaCanvas.getContext('2d')!;
  }

  getCaveScene(): CaveScene {
    return this.caveScene;
  }

  private buildRockTextureCanvas(w: number, h: number): HTMLCanvasElement {
    const c = makeCanvas(w, h);
    const ctx = c.getContext('2d')!;
    const rand = createRng(884211);

    ctx.fillStyle = '#0e1922';
    ctx.fillRect(0, 0, w, h);
    fillRockNoiseLayer(ctx, w, h, 311, 34, 52, 64, 1.25, 0.085, 0.95);
    fillRockNoiseLayer(ctx, w, h, 919, 64, 88, 98, 0.9, 0.22, 0.34);

    // Fine stone grain speckles
    for (let i = 0; i < 650; i++) {
      const gx = rand() * w;
      const gy = rand() * h;
      const r = 0.5 + rand() * 1.4;
      ctx.fillStyle = rand() > 0.48 ? 'rgba(130, 168, 178, 0.14)' : 'rgba(6, 12, 16, 0.38)';
      ctx.beginPath();
      ctx.arc(gx, gy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle mineral veins
    for (let v = 0; v < 12; v++) {
      let vx = rand() * w;
      let vy = rand() * h;
      ctx.strokeStyle = v % 3 === 0 ? 'rgba(150, 186, 192, 0.18)' : 'rgba(84, 118, 130, 0.14)';
      ctx.lineWidth = 0.6 + rand() * 0.9;
      ctx.beginPath();
      ctx.moveTo(vx, vy);
      for (let s = 0; s < 5; s++) {
        vx += (rand() - 0.5) * 28;
        vy += 12 + rand() * 20;
        ctx.lineTo(vx, vy);
      }
      ctx.stroke();
    }

    // Hairline cracks
    for (let k = 0; k < 14; k++) {
      let cx = rand() * w;
      let cy = rand() * h;
      ctx.strokeStyle = 'rgba(4, 8, 12, 0.45)';
      ctx.lineWidth = 0.8 + rand() * 0.7;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      for (let s = 0; s < 4; s++) {
        cx += (rand() - 0.5) * 20;
        cy += (rand() - 0.35) * 22;
        ctx.lineTo(cx, cy);
      }
      ctx.stroke();
    }

    return c;
  }

  private buildFloorTextureCanvas(): HTMLCanvasElement {
    const c = makeCanvas(WIDTH, HEIGHT);
    const ctx = c.getContext('2d')!;
    const rand = createRng(51923);

    // Base rough cave slate
    ctx.fillStyle = '#090e13';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    fillRockNoiseLayer(ctx, WIDTH, HEIGHT, 401, 44, 54, 62, 1.15, 0.055, 0.9);
    fillRockNoiseLayer(ctx, WIDTH, HEIGHT, 709, 68, 72, 68, 0.95, 0.16, 0.28);

    // Soft mud / damp soil depressions
    for (let m = 0; m < 16; m++) {
      const mx = 40 + rand() * (WIDTH - 80);
      const my = 40 + rand() * (HEIGHT - 80);
      const rx = 28 + rand() * 64;
      const ry = 18 + rand() * 44;
      const g = ctx.createRadialGradient(mx, my, 4, mx, my, rx);
      g.addColorStop(0, 'rgba(28, 22, 16, 0.42)');
      g.addColorStop(0.6, 'rgba(20, 19, 17, 0.2)');
      g.addColorStop(1, 'rgba(20, 19, 17, 0)');
      ctx.save();
      ctx.translate(mx, my);
      ctx.scale(1, ry / rx);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Subtle stone slabs & hairline fractures
    for (let k = 0; k < 28; k++) {
      let fx = 24 + rand() * (WIDTH - 48);
      let fy = 24 + rand() * (HEIGHT - 48);
      const isMineral = rand() < 0.28;
      ctx.strokeStyle = isMineral ? 'rgba(136, 158, 168, 0.16)' : 'rgba(6, 9, 12, 0.42)';
      ctx.lineWidth = isMineral ? 0.75 : 0.95 + rand() * 0.5;
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      const segs = 3 + Math.floor(rand() * 4);
      for (let s = 0; s < segs; s++) {
        fx += (rand() - 0.5) * 34;
        fy += (rand() - 0.5) * 28;
        ctx.lineTo(fx, fy);
      }
      ctx.stroke();
    }

    // Scattered rough pebbles with highlight/shadow sides
    for (let p = 0; p < 340; p++) {
      const px = 18 + rand() * (WIDTH - 36);
      const py = 18 + rand() * (HEIGHT - 36);
      const pr = 0.8 + rand() * 2.1;
      ctx.fillStyle = 'rgba(4, 7, 10, 0.55)';
      ctx.beginPath();
      ctx.ellipse(px + 0.6, py + 0.8, pr * 1.05, pr * 0.82, rand() * 3, 0, Math.PI * 2);
      ctx.fill();

      const tone = 68 + Math.floor(rand() * 46);
      ctx.fillStyle = `rgba(${tone}, ${tone + 6}, ${tone + 10}, 0.48)`;
      ctx.beginPath();
      ctx.ellipse(px, py, pr, pr * 0.76, rand() * 3, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(182, 198, 206, 0.22)';
      ctx.beginPath();
      ctx.arc(px - pr * 0.28, py - pr * 0.24, Math.max(0.4, pr * 0.35), 0, Math.PI * 2);
      ctx.fill();
    }

    // Faint old muddy boot footprints trailing quietly across the cave floor
    const trailStarts: Array<[number, number, number]> = [
      [140, 220, 0.2],
      [420, 480, -0.45],
      [620, 320, 2.3],
    ];
    for (const [sx, sy, ang] of trailStarts) {
      const steps = 6 + Math.floor(rand() * 5);
      for (let s = 0; s < steps; s++) {
        const side = s % 2 === 0 ? -1 : 1;
        const fx = sx + Math.cos(ang) * s * 19 + Math.cos(ang + Math.PI * 0.5) * side * 5.2;
        const fy = sy + Math.sin(ang) * s * 19 + Math.sin(ang + Math.PI * 0.5) * side * 5.2;
        if (fx < 30 || fx > WIDTH - 30 || fy < 30 || fy > HEIGHT - 30) continue;
        const fade = (1 - s / steps) * 0.2;
        ctx.save();
        ctx.translate(fx, fy);
        ctx.rotate(ang);
        ctx.fillStyle = `rgba(18, 16, 14, ${fade.toFixed(4)})`;
        ctx.beginPath();
        ctx.ellipse(1.2, 0, 3.0, 1.7, 0, 0, Math.PI * 2);
        ctx.ellipse(-2.1, 0, 1.6, 1.45, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // Damp micro-glints on wet stone
    for (let w = 0; w < 180; w++) {
      ctx.fillStyle = 'rgba(130, 186, 200, 0.14)';
      ctx.beginPath();
      ctx.arc(rand() * WIDTH, rand() * HEIGHT, 0.5 + rand() * 0.9, 0, Math.PI * 2);
      ctx.fill();
    }

    return c;
  }

  private buildMistSprite(): HTMLCanvasElement {
    const size = 256;
    const c = makeCanvas(size, size);
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(size / 2, size / 2, 10, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(132, 168, 186, 0.14)');
    g.addColorStop(0.45, 'rgba(92, 128, 146, 0.065)');
    g.addColorStop(0.8, 'rgba(56, 86, 102, 0.02)');
    g.addColorStop(1, 'rgba(56, 86, 102, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
    ctx.fill();
    return c;
  }

  private buildRealisticCaveScene(): CaveScene {
    const rand = createRng(910427);
    const stalactiteDrops: Point2D[] = [];
    const fungusSites: FungusSite[] = [];

    // Far cave strata layer
    const farPadX = 24;
    const farPadY = 20;
    const farCanvas = makeCanvas(WIDTH + farPadX * 2, HEIGHT + farPadY * 2);
    const fctx = farCanvas.getContext('2d')!;
    const fw = farCanvas.width;
    const fh = farCanvas.height;

    fillRockNoiseLayer(fctx, fw, fh, 101, 28, 48, 60, 1.05, 0.045, 0.52);

    // Subtle geological strata bands
    for (let i = 0; i < 18; i++) {
      const baseY = 20 + i * 35 + (rand() - 0.5) * 10;
      const tilt = (rand() - 0.5) * 28;
      fctx.strokeStyle = i % 2 === 0 ? 'rgba(66, 112, 128, 0.24)' : 'rgba(38, 68, 84, 0.2)';
      fctx.lineWidth = 1.1 + rand() * 1.5;
      fctx.beginPath();
      fctx.moveTo(0, baseY);
      for (let x = 56; x <= fw; x += 56) {
        const wave = Math.sin(x * 0.011 + i * 0.9) * 5.5 + (rand() - 0.5) * 4.5;
        fctx.lineTo(x, baseY + (x / fw) * tilt + wave);
      }
      fctx.stroke();
    }

    const topFar: Array<[number, number]> = [[0, 0], [fw, 0]];
    for (let x = fw; x >= 0; x -= 40) {
      topFar.push([x, farPadY + 46 + Math.sin(x * 0.014) * 12 + (rand() - 0.5) * 12]);
    }
    drawRockWallPolygon(
      fctx,
      topFar,
      this.rockPatternCanvas,
      'rgba(8, 16, 22, 0.62)',
      'rgba(66, 112, 128, 0.34)',
      1.15,
      rand
    );

    const bottomFar: Array<[number, number]> = [[0, fh], [fw, fh]];
    for (let x = fw; x >= 0; x -= 40) {
      bottomFar.push([x, fh - (farPadY + 48 + Math.cos(x * 0.013) * 14 + (rand() - 0.5) * 12)]);
    }
    drawRockWallPolygon(
      fctx,
      bottomFar,
      this.rockPatternCanvas,
      'rgba(8, 16, 22, 0.62)',
      'rgba(66, 112, 128, 0.34)',
      1.15,
      rand
    );

    for (let i = 0; i < 14; i++) {
      const sx = 30 + i * 58 + (rand() - 0.5) * 20;
      if (Math.abs(sx - (WIDTH / 2 + farPadX)) < 46) continue;
      drawDetailedStalactite(
        fctx,
        sx,
        farPadY + 26 + rand() * 14,
        3.5 + rand() * 4.2,
        14 + rand() * 22,
        rand,
        'rgba(10, 20, 28, 0.9)',
        'rgba(22, 42, 54, 0.9)',
        'rgba(52, 92, 108, 0.85)',
        'rgba(66, 118, 134, 0.32)'
      );
    }
    for (let i = 0; i < 12; i++) {
      const sx = 36 + i * 64 + (rand() - 0.5) * 22;
      drawDetailedStalagmite(
        fctx,
        sx,
        fh - (farPadY + 26 + rand() * 14),
        4 + rand() * 4.5,
        14 + rand() * 20,
        rand,
        'rgba(10, 20, 28, 0.9)',
        'rgba(22, 42, 54, 0.9)',
        'rgba(52, 92, 108, 0.85)',
        'rgba(66, 118, 134, 0.32)'
      );
    }

    // Mid rock wall layer
    const midPadX = 42;
    const midPadY = 34;
    const midCanvas = makeCanvas(WIDTH + midPadX * 2, HEIGHT + midPadY * 2);
    const mctx = midCanvas.getContext('2d')!;
    const mw = midCanvas.width;
    const mh = midCanvas.height;

    const topMid: Array<[number, number]> = [[0, 0], [mw, 0]];
    for (let x = mw; x >= 0; x -= 30) {
      const dip = Math.abs(x - (WIDTH / 2 + midPadX)) < 50 ? 14 : 28;
      topMid.push([x, midPadY + dip + (rand() - 0.5) * 12]);
    }
    drawRockWallPolygon(
      mctx,
      topMid,
      this.rockPatternCanvas,
      'rgba(10, 19, 26, 0.56)',
      'rgba(86, 144, 160, 0.42)',
      1.3,
      rand
    );

    const bottomMid: Array<[number, number]> = [[0, mh], [mw, mh]];
    for (let x = mw; x >= 0; x -= 30) {
      bottomMid.push([x, mh - (midPadY + 28 + Math.sin(x * 0.02 + 1) * 10 + (rand() - 0.5) * 11)]);
    }
    drawRockWallPolygon(
      mctx,
      bottomMid,
      this.rockPatternCanvas,
      'rgba(10, 19, 26, 0.56)',
      'rgba(86, 144, 160, 0.42)',
      1.3,
      rand
    );

    const leftMid: Array<[number, number]> = [[0, 0], [0, mh]];
    for (let y = mh; y >= 0; y -= 30) {
      leftMid.push([midPadX + 24 + (rand() - 0.5) * 13, y]);
    }
    drawRockWallPolygon(
      mctx,
      leftMid,
      this.rockPatternCanvas,
      'rgba(9, 18, 25, 0.58)',
      'rgba(80, 136, 152, 0.4)',
      1.25,
      rand
    );

    const rightMid: Array<[number, number]> = [[mw, 0], [mw, mh]];
    for (let y = mh; y >= 0; y -= 30) {
      rightMid.push([mw - (midPadX + 24 + (rand() - 0.5) * 13), y]);
    }
    drawRockWallPolygon(
      mctx,
      rightMid,
      this.rockPatternCanvas,
      'rgba(9, 18, 25, 0.58)',
      'rgba(80, 136, 152, 0.4)',
      1.25,
      rand
    );

    for (let i = 0; i < 15; i++) {
      const sx = midPadX + 28 + i * 50 + (rand() - 0.5) * 18;
      if (Math.abs(sx - (WIDTH / 2 + midPadX)) < 48) continue;
      const sy = midPadY + 14 + rand() * 14;
      const len = 18 + rand() * 28;
      drawDetailedStalactite(
        mctx,
        sx,
        sy,
        4.6 + rand() * 5,
        len,
        rand,
        'rgba(12, 24, 34, 0.94)',
        'rgba(28, 52, 66, 0.94)',
        'rgba(68, 118, 134, 0.92)',
        'rgba(88, 154, 170, 0.46)'
      );
      if (i % 2 === 0) {
        stalactiteDrops.push({ x: sx - midPadX, y: sy - midPadY + len });
      }
    }

    for (let i = 0; i < 13; i++) {
      const sx = midPadX + 34 + i * 56 + (rand() - 0.5) * 20;
      const sy = mh - (midPadY + 14 + rand() * 14);
      drawDetailedStalagmite(
        mctx,
        sx,
        sy,
        5 + rand() * 5.5,
        16 + rand() * 24,
        rand,
        'rgba(12, 24, 34, 0.94)',
        'rgba(28, 52, 66, 0.94)',
        'rgba(68, 118, 134, 0.92)',
        'rgba(88, 154, 170, 0.46)'
      );
    }

    const midFungusSpots: Array<[number, number]> = [
      [midPadX + 24, midPadY + 165],
      [midPadX + 26, midPadY + 390],
      [mw - midPadX - 24, midPadY + 210],
      [mw - midPadX - 28, midPadY + 430],
      [midPadX + 185, mh - midPadY - 26],
      [midPadX + 615, mh - midPadY - 28],
    ];
    for (const [fx, fy] of midFungusSpots) {
      drawFungusCluster(mctx, fx, fy, rand);
      fungusSites.push({ x: fx - midPadX, y: fy - midPadY, phase: rand() * Math.PI * 2 });
    }

    // Foreground cave overhangs
    const nearPadX = 64;
    const nearPadY = 50;
    const nearCanvas = makeCanvas(WIDTH + nearPadX * 2, HEIGHT + nearPadY * 2);
    const nctx = nearCanvas.getContext('2d')!;
    const nw = nearCanvas.width;
    const nh = nearCanvas.height;

    const cornerLedges: Array<Array<[number, number]>> = [
      [
        [0, 0],
        [nearPadX + 124, 0],
        [nearPadX + 94, nearPadY + 28],
        [nearPadX + 46, nearPadY + 54],
        [nearPadX + 20, nearPadY + 102],
        [0, nearPadY + 132],
      ],
      [
        [nw, 0],
        [nw - (nearPadX + 128), 0],
        [nw - (nearPadX + 92), nearPadY + 30],
        [nw - (nearPadX + 48), nearPadY + 58],
        [nw - (nearPadX + 20), nearPadY + 106],
        [nw, nearPadY + 134],
      ],
      [
        [0, nh],
        [nearPadX + 136, nh],
        [nearPadX + 100, nh - (nearPadY + 32)],
        [nearPadX + 52, nh - (nearPadY + 56)],
        [nearPadX + 22, nh - (nearPadY + 98)],
        [0, nh - (nearPadY + 132)],
      ],
      [
        [nw, nh],
        [nw - (nearPadX + 140), nh],
        [nw - (nearPadX + 98), nh - (nearPadY + 30)],
        [nw - (nearPadX + 44), nh - (nearPadY + 60)],
        [nw - (nearPadX + 22), nh - (nearPadY + 106)],
        [nw, nh - (nearPadY + 136)],
      ],
    ];
    for (const pts of cornerLedges) {
      drawRockWallPolygon(
        nctx,
        pts,
        this.rockPatternCanvas,
        'rgba(6, 12, 18, 0.7)',
        'rgba(98, 162, 176, 0.48)',
        1.4,
        rand
      );
    }

    const nearStalactiteXs = [72, 146, 232, 568, 654, 728];
    for (const sxWorld of nearStalactiteXs) {
      const sx = nearPadX + sxWorld;
      const sy = nearPadY + 8 + rand() * 10;
      const len = 24 + rand() * 26;
      drawDetailedStalactite(
        nctx,
        sx,
        sy,
        6 + rand() * 4.5,
        len,
        rand,
        'rgba(8, 16, 24, 0.96)',
        'rgba(22, 42, 54, 0.96)',
        'rgba(74, 132, 146, 0.94)',
        'rgba(104, 176, 190, 0.5)'
      );
    }

    const nearFungusSpots: Array<[number, number]> = [
      [nearPadX + 58, nearPadY + 46],
      [nw - nearPadX - 62, nearPadY + 50],
      [nearPadX + 64, nh - nearPadY - 46],
      [nw - nearPadX - 68, nh - nearPadY - 48],
    ];
    for (const [fx, fy] of nearFungusSpots) {
      drawFungusCluster(nctx, fx, fy, rand);
      fungusSites.push({ x: fx - nearPadX, y: fy - nearPadY, phase: rand() * Math.PI * 2 });
    }

    // Subtle mineral/spore pinpoints along cave walls
    for (let i = 0; i < 20; i++) {
      let gx: number;
      let gy: number;
      if (i < 7) {
        gx = nearPadX + 24 + rand() * (WIDTH - 48);
        gy = nearPadY + 14 + rand() * 42;
      } else if (i < 14) {
        gx = nearPadX + 24 + rand() * (WIDTH - 48);
        gy = nearPadY + HEIGHT - (14 + rand() * 44);
      } else {
        gx = nearPadX + (rand() < 0.5 ? 16 + rand() * 34 : WIDTH - (16 + rand() * 34));
        gy = nearPadY + 60 + rand() * (HEIGHT - 120);
      }
      const haloR = 4.2 + rand() * 3.5;
      const speckGlow = nctx.createRadialGradient(gx, gy, 0.3, gx, gy, haloR);
      speckGlow.addColorStop(0, 'rgba(110, 226, 218, 0.72)');
      speckGlow.addColorStop(0.5, 'rgba(64, 182, 176, 0.24)');
      speckGlow.addColorStop(1, 'rgba(64, 182, 176, 0)');
      nctx.fillStyle = speckGlow;
      nctx.beginPath();
      nctx.arc(gx, gy, haloR, 0, Math.PI * 2);
      nctx.fill();

      nctx.fillStyle = 'rgba(182, 246, 242, 0.9)';
      nctx.beginPath();
      nctx.arc(gx, gy, 0.9 + rand() * 0.6, 0, Math.PI * 2);
      nctx.fill();
    }

    const layers: CaveLayer[] = [
      { canvas: farCanvas, padX: farPadX, padY: farPadY, factor: -0.035, baseAlpha: 0.14, litAlpha: 0.6 },
      { canvas: midCanvas, padX: midPadX, padY: midPadY, factor: -0.075, baseAlpha: 0.16, litAlpha: 0.74 },
      { canvas: nearCanvas, padX: nearPadX, padY: nearPadY, factor: -0.125, baseAlpha: 0.18, litAlpha: 0.84 },
    ];

    return { layers, stalactiteDrops, fungusSites };
  }

  precacheObstacles(obstacles: Obstacle[], clearExisting = true): void {
    if (clearExisting) {
      this.obstacleSprites.clear();
    }

    for (let idx = 0; idx < obstacles.length; idx++) {
      const ob = obstacles[idx];
      const pad = 12;
      const size = Math.ceil((ob.boundR + pad) * 2);
      const half = size / 2;
      const c = makeCanvas(size, size);
      const octx = c.getContext('2d')!;
      const rand = createRng(40009 + idx * 131 + Math.round(ob.x * 7 + ob.y * 13));
      const poly = ob.localPoly;
      const d = ob.details;

      octx.save();
      octx.translate(half, half);

      octx.beginPath();
      octx.moveTo(poly[0].x, poly[0].y);
      for (let i = 1; i < poly.length; i++) {
        octx.lineTo(poly[i].x, poly[i].y);
      }
      octx.closePath();

      octx.save();
      octx.clip();

      if (ob.type === 'beam') {
        octx.fillStyle = '#382619';
        octx.fillRect(-half, -half, size, size);
        // Wood grain & splits
        if (d.axisSin !== undefined && d.axisCos !== undefined && d.halfLen !== undefined && d.halfW !== undefined) {
          octx.rotate(Math.atan2(d.axisSin, d.axisCos));
          for (let g = -d.halfW; g <= d.halfW; g += 2.2) {
            octx.strokeStyle = rand() > 0.5 ? 'rgba(20, 12, 8, 0.52)' : 'rgba(98, 72, 48, 0.34)';
            octx.lineWidth = 0.7 + rand() * 0.6;
            octx.beginPath();
            octx.moveTo(-d.halfLen * 1.05, g + (rand() - 0.5));
            octx.quadraticCurveTo(0, g + (rand() - 0.5) * 2.2, d.halfLen * 1.05, g + (rand() - 0.5));
            octx.stroke();
          }
          // Rusted iron strap
          octx.fillStyle = 'rgba(72, 48, 36, 0.85)';
          octx.fillRect(-d.halfLen * 0.28, -d.halfW * 1.1, 4.2, d.halfW * 2.2);
          octx.fillStyle = 'rgba(130, 92, 68, 0.45)';
          octx.fillRect(-d.halfLen * 0.28, -d.halfW * 1.1, 1.4, d.halfW * 2.2);
        }
      } else if (ob.type === 'bones') {
        octx.fillStyle = '#182026';
        octx.fillRect(-half, -half, size, size);
        octx.save();
        octx.translate(-half, -half);
        fillRockNoiseLayer(octx, size, size, 17 + idx, 36, 44, 48, 0.9, 0.2, 0.55);
        octx.restore();
      } else {
        // Textured stone body from rock noise canvas
        const pat = octx.createPattern(this.rockPatternCanvas, 'repeat');
        if (pat) {
          octx.save();
          octx.translate(-half - ((idx * 37) % 128), -half - ((idx * 53) % 128));
          octx.fillStyle = pat;
          octx.fillRect(0, 0, size + 128, size + 128);
          octx.restore();
        }

        const baseTint =
          ob.type === 'pillar'
            ? 'rgba(42, 58, 66, 0.48)'
            : ob.type === 'stalagmite'
              ? 'rgba(26, 62, 68, 0.44)'
              : 'rgba(30, 44, 52, 0.42)';
        octx.fillStyle = baseTint;
        octx.fillRect(-half, -half, size, size);

        // Chiseled facets & strata
        for (let f = 0; f < 5; f++) {
          const fx = (rand() - 0.5) * ob.boundR * 1.2;
          const fy = (rand() - 0.5) * ob.boundR * 1.2;
          octx.fillStyle = rand() > 0.5 ? 'rgba(138, 176, 184, 0.12)' : 'rgba(6, 10, 14, 0.28)';
          octx.beginPath();
          octx.moveTo(fx, fy);
          octx.lineTo(fx + (rand() - 0.5) * ob.boundR * 0.9, fy + (rand() - 0.5) * ob.boundR * 0.9);
          octx.lineTo(fx + (rand() - 0.5) * ob.boundR * 0.9, fy + (rand() - 0.5) * ob.boundR * 0.9);
          octx.closePath();
          octx.fill();
        }
      }

      // Cracks / fluting / mineral veins
      if (ob.type === 'boulder') {
        for (const pts of d.cracks) {
          octx.strokeStyle = 'rgba(8, 14, 18, 0.8)';
          octx.lineWidth = 1.2;
          octx.beginPath();
          octx.moveTo(pts[0].x, pts[0].y);
          for (let k = 1; k < pts.length; k++) octx.lineTo(pts[k].x, pts[k].y);
          octx.stroke();
          // Pale mineral glint beside crack
          octx.strokeStyle = 'rgba(156, 188, 196, 0.24)';
          octx.lineWidth = 0.65;
          octx.beginPath();
          octx.moveTo(pts[0].x + 0.8, pts[0].y - 0.6);
          for (let k = 1; k < pts.length; k++) octx.lineTo(pts[k].x + 0.8, pts[k].y - 0.6);
          octx.stroke();
        }
      } else if (
        ob.type === 'pillar' &&
        d.axisSin !== undefined &&
        d.axisCos !== undefined &&
        d.halfLen !== undefined &&
        d.halfW !== undefined
      ) {
        octx.save();
        octx.rotate(Math.atan2(d.axisSin, d.axisCos));
        for (const fy of [-d.halfW * 0.5, 0, d.halfW * 0.5]) {
          octx.strokeStyle = 'rgba(12, 20, 26, 0.78)';
          octx.lineWidth = 1.0;
          octx.beginPath();
          octx.moveTo(-d.halfLen * 0.84, fy);
          octx.lineTo(d.halfLen * 0.84, fy);
          octx.stroke();
          octx.strokeStyle = 'rgba(142, 178, 188, 0.24)';
          octx.lineWidth = 0.65;
          octx.beginPath();
          octx.moveTo(-d.halfLen * 0.84, fy - 0.9);
          octx.lineTo(d.halfLen * 0.84, fy - 0.9);
          octx.stroke();
        }
        octx.strokeStyle = 'rgba(8, 12, 16, 0.88)';
        octx.lineWidth = 1.1;
        octx.beginPath();
        octx.moveTo(-2, -d.halfW * 0.95);
        octx.lineTo(3, 0);
        octx.lineTo(-1, d.halfW * 0.95);
        octx.stroke();
        octx.restore();
      } else if (ob.type === 'bones') {
        for (const bp of d.boneParts) {
          octx.save();
          octx.translate(bp.x, bp.y);
          octx.rotate(bp.angle);
          octx.strokeStyle = 'rgba(196, 192, 176, 0.9)';
          octx.lineWidth = 2.1;
          octx.lineCap = 'round';
          octx.beginPath();
          octx.moveTo(-bp.len * 0.5, 0);
          octx.lineTo(bp.len * 0.5, 0);
          octx.stroke();
          octx.fillStyle = 'rgba(208, 204, 188, 0.92)';
          octx.beginPath();
          octx.arc(-bp.len * 0.5, -0.8, 1.35, 0, Math.PI * 2);
          octx.arc(-bp.len * 0.5, 0.8, 1.35, 0, Math.PI * 2);
          octx.arc(bp.len * 0.5, -0.8, 1.35, 0, Math.PI * 2);
          octx.arc(bp.len * 0.5, 0.8, 1.35, 0, Math.PI * 2);
          octx.fill();
          octx.restore();
        }
        octx.fillStyle = 'rgba(192, 188, 172, 0.88)';
        octx.strokeStyle = 'rgba(92, 90, 82, 0.78)';
        octx.lineWidth = 0.75;
        octx.beginPath();
        octx.ellipse(2, -1, 4.3, 3.4, 0.3, 0, Math.PI * 2);
        octx.fill();
        octx.stroke();
      }

      // Moss tufts & damp glossy spots
      for (const m of d.moss) {
        octx.fillStyle = 'rgba(46, 92, 54, 0.68)';
        octx.beginPath();
        octx.ellipse(m.x, m.y, m.rx, m.ry, 0.3, 0, Math.PI * 2);
        octx.fill();
        octx.fillStyle = 'rgba(78, 134, 78, 0.28)';
        octx.beginPath();
        octx.ellipse(m.x - 0.6, m.y - 0.5, m.rx * 0.58, m.ry * 0.52, 0.3, 0, Math.PI * 2);
        octx.fill();
      }

      for (const w of d.wetSpots) {
        const wg = octx.createRadialGradient(w.x, w.y, 0.4, w.x, w.y, w.r);
        wg.addColorStop(0, 'rgba(182, 228, 232, 0.28)');
        wg.addColorStop(1, 'rgba(182, 228, 232, 0)');
        octx.fillStyle = wg;
        octx.beginPath();
        octx.arc(w.x, w.y, w.r, 0, Math.PI * 2);
        octx.fill();
      }

      octx.restore(); // end clip
      octx.restore();
      this.obstacleSprites.set(ob, c);
    }
  }

  drawParallaxLayers(
    targetCtx: CanvasRenderingContext2D,
    useLitAlpha: boolean,
    playerX: number,
    playerY: number,
    camXOverride?: number,
    camYOverride?: number,
    boostScale = 1,
    viewBounds?: { minX: number; minY: number; w: number; h: number }
  ): void {
    const camX = camXOverride !== undefined ? camXOverride : playerX - WIDTH / 2;
    const camY = camYOverride !== undefined ? camYOverride : playerY - HEIGHT / 2;
    const destX = viewBounds ? viewBounds.minX : 0;
    const destY = viewBounds ? viewBounds.minY : 0;
    const destW = viewBounds ? viewBounds.w : WIDTH;
    const destH = viewBounds ? viewBounds.h : HEIGHT;

    for (const layer of this.caveScene.layers) {
      const sx = layer.padX - camX * layer.factor;
      const sy = layer.padY - camY * layer.factor;
      targetCtx.save();
      targetCtx.globalAlpha = Math.min(1, (useLitAlpha ? layer.litAlpha : layer.baseAlpha) * boostScale);
      targetCtx.drawImage(layer.canvas, sx, sy, WIDTH, HEIGHT, destX, destY, destW, destH);
      targetCtx.restore();
    }
  }

  renderOuterCaveSurround(
    ctx: CanvasRenderingContext2D,
    viewMinX: number,
    viewMinY: number,
    viewW: number,
    viewH: number,
    lanternPos: Point2D,
    oilScale: number
  ): void {
    const hasExtra =
      viewMinX < -0.5 || viewMinY < -0.5 || viewMinX + viewW > WIDTH + 0.5 || viewMinY + viewH > HEIGHT + 0.5;
    if (!hasExtra) return;

    // Tile mirrored stone texture seamlessly across the extended cave edges
    const startCol = Math.floor(viewMinX / WIDTH);
    const endCol = Math.floor((viewMinX + viewW) / WIDTH);
    const startRow = Math.floor(viewMinY / HEIGHT);
    const endRow = Math.floor((viewMinY + viewH) / HEIGHT);

    ctx.save();
    // Clip strictly outside the playable 0..WIDTH, 0..HEIGHT chamber so we never overwrite it
    ctx.beginPath();
    ctx.rect(viewMinX - 2, viewMinY - 2, viewW + 4, viewH + 4);
    ctx.rect(0, 0, WIDTH, HEIGHT);
    ctx.clip('evenodd');

    ctx.globalAlpha = 0.42;
    for (let row = startRow; row <= endRow; row++) {
      for (let col = startCol; col <= endCol; col++) {
        if (col === 0 && row === 0) continue;
        const flipX = Math.abs(col) % 2 === 1;
        const flipY = Math.abs(row) % 2 === 1;
        ctx.save();
        ctx.translate(col * WIDTH + (flipX ? WIDTH : 0), row * HEIGHT + (flipY ? HEIGHT : 0));
        ctx.scale(flipX ? -1 : 1, flipY ? -1 : 1);
        ctx.drawImage(this.floorCanvas, 0, 0);
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;

    // Subtle lantern spill reaching slightly onto the bordering cavern ledges
    const spillR = Math.max(90, 240 * oilScale);
    const sg = ctx.createRadialGradient(lanternPos.x, lanternPos.y, 12, lanternPos.x, lanternPos.y, spillR);
    sg.addColorStop(0, 'rgba(218, 168, 96, 0.2)');
    sg.addColorStop(0.55, 'rgba(84, 114, 130, 0.12)');
    sg.addColorStop(1, 'rgba(4, 7, 10, 0)');
    ctx.fillStyle = sg;
    ctx.fillRect(viewMinX, viewMinY, viewW, viewH);

    // Gently shade the outer rock shelf so the reachable chamber reads naturally
    ctx.fillStyle = 'rgba(3, 6, 9, 0.26)';
    ctx.fillRect(viewMinX, viewMinY, viewW, viewH);

    // Soft rock ledge shadow framing the playable chamber perimeter
    ctx.strokeStyle = 'rgba(2, 4, 7, 0.72)';
    ctx.lineWidth = 10;
    ctx.strokeRect(-5, -5, WIDTH + 10, HEIGHT + 10);

    ctx.strokeStyle = 'rgba(116, 148, 162, 0.22)';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(-1, -1, WIDTH + 2, HEIGHT + 2);
    ctx.restore();
  }

  renderCaveBackground(
    ctx: CanvasRenderingContext2D,
    playerX: number,
    playerY: number,
    lanternPos: Point2D,
    oilScale: number,
    visualTime: number,
    caveWaves: CaveWave[],
    fadeDuration: number,
    lowDetail = false
  ): void {
    // 1. Ambient dark floor base so rough stone subtly emerges near lantern
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.drawImage(this.floorCanvas, 0, 0);
    ctx.restore();

    // 2. Warm lantern-revealed floor detail (natural radial falloff into darkness)
    const floorLightR = Math.max(24, 155 * oilScale);
    this.caveMaskCtx.globalCompositeOperation = 'source-over';
    this.caveMaskCtx.clearRect(0, 0, WIDTH, HEIGHT);
    this.caveMaskCtx.drawImage(this.floorCanvas, 0, 0);
    this.caveMaskCtx.globalCompositeOperation = 'destination-in';
    const fg = this.caveMaskCtx.createRadialGradient(
      lanternPos.x,
      lanternPos.y,
      6,
      lanternPos.x,
      lanternPos.y,
      floorLightR
    );
    fg.addColorStop(0, 'rgba(255, 255, 255, 0.96)');
    fg.addColorStop(0.35, 'rgba(255, 255, 255, 0.62)');
    fg.addColorStop(0.7, 'rgba(255, 255, 255, 0.22)');
    fg.addColorStop(1, 'rgba(255, 255, 255, 0)');
    this.caveMaskCtx.fillStyle = fg;
    this.caveMaskCtx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.drawImage(this.caveMaskCanvas, 0, 0);

    // 3. Distant parallax cave rock layers
    this.drawParallaxLayers(ctx, false, playerX, playerY);

    // 4. Soft bioluminescent fungus ambient glow (skipped in low-detail mode)
    if (!lowDetail) {
      for (const f of this.caveScene.fungusSites) {
        const pulse = 0.8 + Math.sin(visualTime * 1.4 + f.phase) * 0.2;
        const g = ctx.createRadialGradient(f.x, f.y, 1, f.x, f.y, 28 * pulse);
        g.addColorStop(0, 'rgba(48, 178, 162, 0.095)');
        g.addColorStop(1, 'rgba(48, 178, 162, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(f.x, f.y, 28 * pulse, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 5. Sonar call wave reveal over both rock floor and layered walls
    if (caveWaves.length === 0) return;

    this.waveAlphaCtx.globalCompositeOperation = 'source-over';
    this.waveAlphaCtx.clearRect(0, 0, WIDTH, HEIGHT);
    this.waveAlphaCtx.globalCompositeOperation = 'lighter';

    let hasVisibleWave = false;
    for (const wave of caveWaves) {
      const R = wave.radius;
      if (R <= 2) continue;

      const rFadeZero = Math.max(0, (wave.age - fadeDuration) * RING_SPEED);
      const rPeak = Math.max(0, R - 20);
      if (rFadeZero >= rPeak) continue;

      const elapsedPeak = Math.max(0, wave.age - rPeak / RING_SPEED);
      const alphaPeak = Math.max(0, 1 - elapsedPeak / fadeDuration);
      if (alphaPeak <= 0.005) continue;

      hasVisibleWave = true;
      const grad = this.waveAlphaCtx.createRadialGradient(wave.x, wave.y, 0, wave.x, wave.y, R);

      if (rFadeZero > 0) {
        grad.addColorStop(0, 'rgba(255, 255, 255, 0)');
        grad.addColorStop(rFadeZero / R, 'rgba(255, 255, 255, 0)');
      } else {
        const alpha0 = Math.max(0, 1 - wave.age / fadeDuration);
        grad.addColorStop(0, `rgba(255, 255, 255, ${alpha0.toFixed(4)})`);
      }

      if (rPeak > 1) {
        grad.addColorStop(rPeak / R, `rgba(255, 255, 255, ${alphaPeak.toFixed(4)})`);
      }
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');

      this.waveAlphaCtx.fillStyle = grad;
      this.waveAlphaCtx.beginPath();
      this.waveAlphaCtx.arc(wave.x, wave.y, R, 0, Math.PI * 2);
      this.waveAlphaCtx.fill();
    }

    if (!hasVisibleWave) return;

    this.caveMaskCtx.globalCompositeOperation = 'source-over';
    this.caveMaskCtx.clearRect(0, 0, WIDTH, HEIGHT);
    this.caveMaskCtx.save();
    this.caveMaskCtx.globalAlpha = 0.72;
    this.caveMaskCtx.drawImage(this.floorCanvas, 0, 0);
    this.caveMaskCtx.restore();
    this.drawParallaxLayers(this.caveMaskCtx, true, playerX, playerY);

    this.caveMaskCtx.globalCompositeOperation = 'destination-in';
    this.caveMaskCtx.drawImage(this.waveAlphaCanvas, 0, 0);
    ctx.drawImage(this.caveMaskCanvas, 0, 0);
  }

  renderDistantMist(
    ctx: CanvasRenderingContext2D,
    mistBands: MistBand[],
    visualTime: number,
    viewBounds?: { minX: number; minY: number; w: number; h: number }
  ): void {
    const minX = viewBounds ? viewBounds.minX : 0;
    const totalW = viewBounds ? viewBounds.w : WIDTH;
    const span = totalW + 320;
    for (const band of mistBands) {
      const mx = minX + (((band.x + visualTime * band.speed + span * 2) % span) - 160);
      const my = band.y + Math.sin(visualTime * 0.35 + band.phase) * 14;
      ctx.save();
      ctx.globalAlpha = 0.58;
      ctx.drawImage(
        this.mistSprite,
        mx - band.rx,
        my - band.ry,
        band.rx * 2,
        band.ry * 2
      );
      ctx.restore();
    }
  }

  renderFloorPatches(
    ctx: CanvasRenderingContext2D,
    gravelPatches: GravelPatch[],
    looseBeams: LooseBeam[],
    lanternPos: Point2D,
    oilScale: number,
    fadeDuration: number
  ): void {
    const reach = 135 * oilScale;

    for (const g of gravelPatches) {
      const distLantern = Math.hypot(g.x - lanternPos.x, g.y - lanternPos.y);
      const nearA = Math.max(0, 1 - distLantern / reach) * 0.65;
      const alpha = Math.max((g.litTimer / fadeDuration) * 0.82, nearA);
      if (alpha <= 0.02) continue;

      const mg = ctx.createRadialGradient(g.x, g.y, 2, g.x, g.y, g.rx);
      mg.addColorStop(0, `rgba(42, 36, 30, ${(0.42 * alpha).toFixed(4)})`);
      mg.addColorStop(1, 'rgba(42, 36, 30, 0)');
      ctx.save();
      ctx.translate(g.x, g.y);
      ctx.scale(1, g.ry / g.rx);
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.arc(0, 0, g.rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      for (const p of g.pebbles) {
        const dx = lanternPos.x - p.x;
        const dy = lanternPos.y - p.y;
        const d = Math.max(1, Math.hypot(dx, dy));
        ctx.fillStyle = `rgba(6, 9, 12, ${(0.55 * alpha).toFixed(4)})`;
        ctx.beginPath();
        ctx.arc(p.x - (dx / d) * 0.7, p.y - (dy / d) * 0.7, p.r * 1.05, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = `rgba(116, 128, 134, ${(0.58 * alpha).toFixed(4)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = `rgba(218, 200, 168, ${(0.28 * alpha).toFixed(4)})`;
        ctx.beginPath();
        ctx.arc(p.x + (dx / d) * p.r * 0.3, p.y + (dy / d) * p.r * 0.3, Math.max(0.4, p.r * 0.4), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    for (const b of looseBeams) {
      const distLantern = Math.hypot(b.x - lanternPos.x, b.y - lanternPos.y);
      const nearA = Math.max(0, 1 - distLantern / reach) * 0.78;
      const alpha = Math.max((b.litTimer / fadeDuration) * 0.88, nearA);
      if (alpha <= 0.02) continue;

      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.angle);

      ctx.fillStyle = `rgba(4, 6, 8, ${(0.52 * alpha).toFixed(4)})`;
      ctx.fillRect(-b.len * 0.5 + 1.5, -b.width * 0.5 + 2.0, b.len, b.width);

      const wg = ctx.createLinearGradient(0, -b.width * 0.5, 0, b.width * 0.5);
      wg.addColorStop(0, `rgba(74, 54, 38, ${(0.92 * alpha).toFixed(4)})`);
      wg.addColorStop(0.5, `rgba(52, 38, 26, ${(0.92 * alpha).toFixed(4)})`);
      wg.addColorStop(1, `rgba(28, 20, 14, ${(0.92 * alpha).toFixed(4)})`);
      ctx.fillStyle = wg;
      ctx.strokeStyle = `rgba(98, 76, 54, ${(0.6 * alpha).toFixed(4)})`;
      ctx.lineWidth = 0.85;
      ctx.fillRect(-b.len * 0.5, -b.width * 0.5, b.len, b.width);
      ctx.strokeRect(-b.len * 0.5, -b.width * 0.5, b.len, b.width);

      ctx.strokeStyle = `rgba(26, 18, 12, ${(0.55 * alpha).toFixed(4)})`;
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(-b.len * 0.44, -1.2);
      ctx.lineTo(b.len * 0.44, -0.8);
      ctx.moveTo(-b.len * 0.44, 1.9);
      ctx.lineTo(b.len * 0.44, 1.5);
      ctx.stroke();

      ctx.fillStyle = `rgba(54, 96, 58, ${(0.58 * alpha).toFixed(4)})`;
      ctx.beginPath();
      ctx.ellipse(-b.len * 0.22, -b.width * 0.25, 4.2, 2.1, 0.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  renderBlackPools(
    ctx: CanvasRenderingContext2D,
    blackPools: BlackPool[],
    embers: Ember[],
    lanternPos: Point2D,
    flicker: number,
    oilScale: number,
    visualTime: number,
    fadeDuration: number
  ): void {
    const reach = 140 * oilScale;

    for (const pool of blackPools) {
      const litAlpha = pool.litTimer / fadeDuration;
      const distLantern = Math.hypot(lanternPos.x - pool.x, lanternPos.y - pool.y);
      const lanternProximity = Math.max(0, 1 - Math.max(0, distLantern - pool.rx) / reach);
      const visibility = Math.max(0.14, litAlpha * 0.9, lanternProximity * 0.74);

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(pool.pts[0].x, pool.pts[0].y);
      for (let i = 1; i < pool.pts.length; i++) {
        const prev = pool.pts[i - 1];
        const curr = pool.pts[i];
        ctx.quadraticCurveTo(prev.x, prev.y, (prev.x + curr.x) * 0.5, (prev.y + curr.y) * 0.5);
      }
      ctx.closePath();

      // Damp muddy rim outside the puddle edge
      ctx.strokeStyle = `rgba(26, 28, 28, ${(0.55 * visibility).toFixed(4)})`;
      ctx.lineWidth = 5.5;
      ctx.stroke();

      const poolGrad = ctx.createRadialGradient(pool.x - 4, pool.y - 2, 4, pool.x, pool.y, pool.rx);
      poolGrad.addColorStop(0, `rgba(2, 5, 9, ${(0.96 * visibility).toFixed(4)})`);
      poolGrad.addColorStop(0.68, `rgba(6, 16, 22, ${(0.9 * visibility).toFixed(4)})`);
      poolGrad.addColorStop(1, `rgba(20, 42, 52, ${(0.62 * visibility).toFixed(4)})`);

      ctx.fillStyle = poolGrad;
      ctx.fill();

      ctx.strokeStyle = `rgba(110, 178, 188, ${(0.4 * visibility).toFixed(4)})`;
      ctx.lineWidth = 1.15;
      ctx.stroke();

      for (const m of pool.mossSpots) {
        ctx.fillStyle = `rgba(48, 88, 54, ${(0.6 * visibility).toFixed(4)})`;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.save();
      ctx.clip();

      // Subtle moving surface sheen across dark water
      ctx.fillStyle = `rgba(108, 176, 186, ${(0.075 * visibility).toFixed(4)})`;
      for (let s = -2; s <= 2; s++) {
        const rx = pool.x + s * 17 + Math.sin(visualTime * 1.1 + s * 1.4) * 3.5;
        const ry = pool.y + Math.cos(visualTime * 0.8 + s) * 2.5;
        ctx.beginPath();
        ctx.ellipse(rx, ry, 10, 1.5, 0.08, 0, Math.PI * 2);
        ctx.fill();
      }

      if (litAlpha > 0.02) {
        ctx.fillStyle = `rgba(112, 206, 208, ${(0.14 * litAlpha).toFixed(4)})`;
        for (let s = -2; s <= 2; s++) {
          const rx = pool.x + s * 16 + Math.sin(visualTime * 1.6 + s) * 2;
          ctx.beginPath();
          ctx.ellipse(rx, pool.y, 5.5, 1.8, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      for (const ember of embers) {
        if (ember.collected) continue;
        const dEmber = Math.hypot(ember.x - pool.x, ember.y - pool.y);
        if (dEmber < pool.rx + 90) {
          const refX = ember.x + Math.sin(visualTime * 2.2 + ember.phase) * 1.8;
          const refY = pool.y + (pool.y - ember.y) * 0.24;
          const refGrad = ctx.createRadialGradient(refX, refY, 1, refX, refY, 22);
          refGrad.addColorStop(0, 'rgba(255, 188, 78, 0.3)');
          refGrad.addColorStop(1, 'rgba(255, 188, 78, 0)');
          ctx.fillStyle = refGrad;
          ctx.beginPath();
          ctx.ellipse(refX, refY, 18, 9, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (lanternProximity > 0.02) {
        const refX = lanternPos.x + Math.sin(visualTime * 3.1) * 1.4;
        const refY = pool.y + (pool.y - lanternPos.y) * 0.16;
        const refR = 32 * flicker * oilScale;
        const lanRef = ctx.createRadialGradient(refX, refY, 1, refX, refY, refR);
        lanRef.addColorStop(0, `rgba(255, 204, 112, ${(0.44 * lanternProximity).toFixed(4)})`);
        lanRef.addColorStop(0.5, `rgba(232, 140, 46, ${(0.18 * lanternProximity).toFixed(4)})`);
        lanRef.addColorStop(1, 'rgba(232, 140, 46, 0)');
        ctx.fillStyle = lanRef;
        ctx.beginPath();
        ctx.ellipse(refX, refY, refR, refR * 0.44, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
      ctx.restore();
    }
  }

  renderWetPrints(
    ctx: CanvasRenderingContext2D,
    wetPrints: WetPrint[],
    lanternPos: Point2D,
    rings: Ring[],
    oilScale: number
  ): void {
    if (wetPrints.length === 0) return;
    const lightR = 128 * oilScale;

    for (const wp of wetPrints) {
      const lifeFade = Math.max(0, 1 - wp.age / wp.maxAge);
      const dist = Math.hypot(wp.x - lanternPos.x, wp.y - lanternPos.y);
      let vis = Math.max(0, 1 - dist / Math.max(1, lightR));

      for (const ring of rings) {
        if (ring.isMimic) continue;
        const rd = Math.abs(Math.hypot(wp.x - ring.x, wp.y - ring.y) - ring.radius);
        if (rd < 26) {
          vis = Math.max(vis, (1 - rd / 26) * 0.68);
        }
      }

      const alpha = vis * lifeFade * 0.5;
      if (alpha < 0.02) continue;

      ctx.save();
      ctx.translate(wp.x, wp.y);
      ctx.rotate(wp.angle);
      ctx.fillStyle = `rgba(8, 15, 20, ${alpha.toFixed(4)})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, wp.isArm ? 2.8 : 2.2, wp.isArm ? 1.5 : 1.35, 0, 0, Math.PI * 2);
      ctx.fill();

      // Subtle glossy wet edge catching light
      ctx.strokeStyle = `rgba(142, 194, 204, ${(alpha * 0.42).toFixed(4)})`;
      ctx.lineWidth = 0.55;
      ctx.stroke();

      if (wp.isArm) {
        ctx.fillStyle = `rgba(10, 18, 24, ${(alpha * 0.9).toFixed(4)})`;
        for (const fy of [-1.4, -0.4, 0.6, 1.5]) {
          ctx.beginPath();
          ctx.arc(2.9, fy, 0.52, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }
  }

  renderLanternGroundPool(
    ctx: CanvasRenderingContext2D,
    lanternPos: Point2D,
    flicker: number,
    oilScale: number,
    lanternOil: number,
    lanternDim: number
  ): void {
    const radius = Math.max(12, 94 * flicker * oilScale);
    const bright = (0.7 + 0.3 * lanternOil) * (1 - lanternDim * 0.62);

    const pool = ctx.createRadialGradient(lanternPos.x, lanternPos.y, 1.5, lanternPos.x, lanternPos.y, radius);
    pool.addColorStop(0, `rgba(255, 224, 154, ${(0.22 * bright).toFixed(4)})`);
    pool.addColorStop(0.22, `rgba(252, 178, 78, ${(0.15 * bright).toFixed(4)})`);
    pool.addColorStop(0.5, `rgba(202, 108, 34, ${(0.07 * bright).toFixed(4)})`);
    pool.addColorStop(0.78, `rgba(104, 48, 18, ${(0.025 * bright).toFixed(4)})`);
    pool.addColorStop(1, 'rgba(42, 18, 8, 0)');

    ctx.fillStyle = pool;
    ctx.beginPath();
    ctx.arc(lanternPos.x, lanternPos.y, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  private renderSoftPolygonShadow(
    ctx: CanvasRenderingContext2D,
    ob: Obstacle,
    sourceX: number,
    sourceY: number,
    alpha: number,
    maxLen: number
  ): void {
    const outer = ob.localPoly;
    const n = outer.length;
    const centerAngle = Math.atan2(ob.y - sourceY, ob.x - sourceX);

    let minIdx = 0;
    let maxIdx = 0;
    let minAng = Infinity;
    let maxAng = -Infinity;

    for (let i = 0; i < n; i++) {
      const wx = ob.x + outer[i].x;
      const wy = ob.y + outer[i].y;
      const rel = normalizeAngleDiff(Math.atan2(wy - sourceY, wx - sourceX), centerAngle);
      if (rel < minAng) {
        minAng = rel;
        minIdx = i;
      }
      if (rel > maxAng) {
        maxAng = rel;
        maxIdx = i;
      }
    }

    const arcFwd: number[] = [];
    for (let idx = minIdx; ; idx = (idx + 1) % n) {
      arcFwd.push(idx);
      if (idx === maxIdx) break;
    }
    const arcBwd: number[] = [];
    for (let idx = minIdx; ; idx = (idx - 1 + n) % n) {
      arcBwd.push(idx);
      if (idx === maxIdx) break;
    }

    const avgDistSq = (indices: number[]): number => {
      let sum = 0;
      for (const idx of indices) {
        const wx = ob.x + outer[idx].x;
        const wy = ob.y + outer[idx].y;
        const dx = wx - sourceX;
        const dy = wy - sourceY;
        sum += dx * dx + dy * dy;
      }
      return sum / indices.length;
    };

    const backArc = avgDistSq(arcFwd) >= avgDistSq(arcBwd) ? arcFwd : arcBwd;

    const startV = outer[minIdx];
    const endV = outer[maxIdx];
    const sx = ob.x + startV.x;
    const sy = ob.y + startV.y;
    const sDist = Math.max(1, Math.hypot(sx - sourceX, sy - sourceY));
    const ex = ob.x + endV.x;
    const ey = ob.y + endV.y;
    const eDist = Math.max(1, Math.hypot(ex - sourceX, ey - sourceY));

    const drawPass = (lenMult: number, spread: number, opacity: number) => {
      const shadowLen = (maxLen + ob.boundR * 0.9) * lenMult;
      const sa = Math.atan2(sy - sourceY, sx - sourceX) - spread;
      const ea = Math.atan2(ey - sourceY, ex - sourceX) + spread;
      const pMinX = sx + Math.cos(sa) * shadowLen;
      const pMinY = sy + Math.sin(sa) * shadowLen;
      const pMaxX = ex + Math.cos(ea) * shadowLen;
      const pMaxY = ey + Math.sin(ea) * shadowLen;

      const gradStartX = ob.x + Math.cos(centerAngle) * (ob.boundR * 0.22);
      const gradStartY = ob.y + Math.sin(centerAngle) * (ob.boundR * 0.22);
      const gradEndX = ob.x + Math.cos(centerAngle) * (ob.boundR + shadowLen * 0.95);
      const gradEndY = ob.y + Math.sin(centerAngle) * (ob.boundR + shadowLen * 0.95);

      const sg = ctx.createLinearGradient(gradStartX, gradStartY, gradEndX, gradEndY);
      sg.addColorStop(0, `rgba(2, 4, 7, ${(opacity * alpha).toFixed(4)})`);
      sg.addColorStop(0.55, `rgba(2, 4, 7, ${(opacity * 0.44 * alpha).toFixed(4)})`);
      sg.addColorStop(1, 'rgba(2, 4, 7, 0)');

      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      for (let i = 1; i < backArc.length; i++) {
        const v = outer[backArc[i]];
        ctx.lineTo(ob.x + v.x, ob.y + v.y);
      }
      ctx.lineTo(pMaxX, pMaxY);
      ctx.lineTo(pMinX, pMinY);
      ctx.closePath();
      ctx.fill();

      // Avoid unused sDist/eDist hints while preserving slight perspective scaling
      void sDist;
      void eDist;
    };

    // Soft penumbra + darker umbra
    drawPass(1.08, 0.14, 0.48);
    drawPass(0.86, 0.03, 0.62);
  }

  renderObstacles(
    ctx: CanvasRenderingContext2D,
    obstacles: Obstacle[],
    embers: Ember[],
    lanternPos: Point2D,
    oilScale: number,
    fadeDuration: number,
    lowDetail = false
  ): void {
    const items = obstacles.map((ob) => {
      const callAlpha = ob.litTimer / fadeDuration;
      const distLantern = Math.hypot(ob.x - lanternPos.x, ob.y - lanternPos.y) - ob.boundR;
      const lanternReach = 148 * oilScale;
      const lanternAlpha = distLantern < lanternReach ? Math.max(0, 1 - distLantern / Math.max(1, lanternReach)) * 0.92 : 0;

      let emberAlpha = 0;
      let nearestEmber: Ember | null = null;
      for (const ember of embers) {
        if (ember.collected) continue;
        const d = Math.hypot(ob.x - ember.x, ob.y - ember.y) - ob.boundR;
        if (d < 92) {
          const a = Math.max(0, 1 - d / 92) * 0.72;
          if (a > emberAlpha) {
            emberAlpha = a;
            nearestEmber = ember;
          }
        }
      }

      return {
        ob,
        callAlpha,
        lanternAlpha,
        emberAlpha,
        nearestEmber,
        totalAlpha: Math.max(callAlpha, lanternAlpha, emberAlpha),
      };
    });

    // Pass 1: Soft directional cast shadows moving with lantern / ember (simplified on slow phones)
    if (!lowDetail) {
      for (const item of items) {
        if (item.totalAlpha <= 0.01) continue;
        if (item.lanternAlpha >= item.emberAlpha && item.totalAlpha > 0.02) {
          this.renderSoftPolygonShadow(
            ctx,
            item.ob,
            lanternPos.x,
            lanternPos.y,
            Math.max(item.lanternAlpha, item.callAlpha * 0.85),
            94 * oilScale
          );
        } else if (item.nearestEmber) {
          this.renderSoftPolygonShadow(
            ctx,
            item.ob,
            item.nearestEmber.x,
            item.nearestEmber.y,
            item.emberAlpha * 0.85,
            62
          );
        }
      }
    }

    // Pass 2: Pre-rendered rock textures + live directional lit/dark shading & rim highlights
    for (const item of items) {
      if (item.totalAlpha <= 0.01) continue;
      const { ob, callAlpha, lanternAlpha, emberAlpha, nearestEmber, totalAlpha } = item;
      const poly = ob.localPoly;
      const d = ob.details;

      const warmSource =
        nearestEmber && emberAlpha >= Math.max(lanternAlpha, callAlpha * 0.6) ? nearestEmber : lanternPos;
      const distWarm = Math.max(1, Math.hypot(warmSource.x - ob.x, warmSource.y - ob.y));
      const lx = (warmSource.x - ob.x) / distWarm;
      const ly = (warmSource.y - ob.y) / distWarm;

      ctx.save();
      ctx.translate(ob.x, ob.y);
      ctx.globalAlpha = Math.min(1, totalAlpha);

      // Ambient contact occlusion base
      const ao = ctx.createRadialGradient(0, 1.5, ob.boundR * 0.3, 0, 1.5, ob.boundR + 5);
      ao.addColorStop(0, 'rgba(0, 0, 0, 0.55)');
      ao.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = ao;
      ctx.beginPath();
      ctx.arc(0, 1.5, ob.boundR + 5, 0, Math.PI * 2);
      ctx.fill();

      // Pre-rendered detailed surface sprite
      const sprite = this.obstacleSprites.get(ob);
      if (sprite) {
        ctx.drawImage(sprite, -sprite.width / 2, -sprite.height / 2);
      }

      // Clip directional lit side / dark side shading strictly to obstacle shape
      ctx.beginPath();
      ctx.moveTo(poly[0].x, poly[0].y);
      for (let i = 1; i < poly.length; i++) {
        ctx.lineTo(poly[i].x, poly[i].y);
      }
      ctx.closePath();

      ctx.save();
      ctx.clip();
      const shadeGrad = ctx.createLinearGradient(
        lx * ob.boundR,
        ly * ob.boundR,
        -lx * ob.boundR,
        -ly * ob.boundR
      );
      const isWarm = warmSource === lanternPos || Boolean(nearestEmber);
      shadeGrad.addColorStop(0, isWarm ? 'rgba(255, 198, 118, 0.24)' : 'rgba(130, 194, 198, 0.18)');
      shadeGrad.addColorStop(0.45, 'rgba(0, 0, 0, 0)');
      shadeGrad.addColorStop(1, 'rgba(2, 5, 8, 0.68)');
      ctx.fillStyle = shadeGrad;
      ctx.fillRect(-ob.boundR - 6, -ob.boundR - 6, (ob.boundR + 6) * 2, (ob.boundR + 6) * 2);
      ctx.restore();

      // Crisp contour outline tinted by light type
      ctx.strokeStyle =
        lanternAlpha >= callAlpha * 0.6 || emberAlpha >= callAlpha * 0.6
          ? 'rgba(128, 142, 148, 0.42)'
          : 'rgba(84, 186, 178, 0.58)';
      ctx.lineWidth = 1.15;
      ctx.lineJoin = 'round';
      ctx.stroke();

      // 3D-shaded stalagmite spires with dynamic lit/dark facets
      if (ob.type === 'stalagmite') {
        for (const sp of d.spires) {
          const spGrad = ctx.createLinearGradient(
            sp.x + lx * sp.baseR,
            sp.y + ly * sp.baseR,
            sp.x - lx * sp.baseR,
            sp.y - ly * sp.baseR
          );
          spGrad.addColorStop(0, 'rgba(116, 172, 178, 0.85)');
          spGrad.addColorStop(0.5, 'rgba(38, 74, 80, 0.92)');
          spGrad.addColorStop(1, 'rgba(10, 20, 24, 0.96)');
          ctx.fillStyle = spGrad;
          ctx.strokeStyle = 'rgba(128, 206, 204, 0.52)';
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.moveTo(sp.x - sp.baseR, sp.y + 3);
          ctx.lineTo(sp.tipX, sp.tipY);
          ctx.lineTo(sp.x + sp.baseR, sp.y + 3);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      }

      // Warm rim edge on the side facing the lantern / ember
      const warmRange = warmSource === lanternPos ? 185 * oilScale : 108;
      if (distWarm < warmRange + ob.boundR) {
        const rimFactor = Math.max(0, 1 - (distWarm - ob.boundR) / Math.max(1, warmRange));
        ctx.strokeStyle = `rgba(255, 198, 108, ${(0.56 * rimFactor).toFixed(4)})`;
        ctx.lineWidth = 1.35;
        for (let i = 0; i < poly.length; i++) {
          const a = poly[i];
          const b = poly[(i + 1) % poly.length];
          const mx = (a.x + b.x) * 0.5;
          const my = (a.y + b.y) * 0.5;
          if (mx * lx + my * ly > ob.boundR * 0.16) {
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
      }

      ctx.restore();
    }
  }

  renderWaterDropsAndRipples(
    ctx: CanvasRenderingContext2D,
    waterDrops: WaterDrop[],
    waterRipples: WaterRipple[],
    lanternPos: Point2D,
    oilScale: number
  ): void {
    const reach = 148 * oilScale;
    for (const rip of waterRipples) {
      const t = rip.age / rip.duration;
      const distLantern = Math.hypot(rip.x - lanternPos.x, rip.y - lanternPos.y);
      const nearBoost = Math.max(0, 1 - distLantern / Math.max(1, reach)) * 0.36;
      const baseVis = rip.inPool ? 0.36 : 0.24;
      const alpha = (1 - t) * (baseVis + nearBoost);

      ctx.strokeStyle = `rgba(148, 214, 222, ${alpha.toFixed(4)})`;
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.ellipse(rip.x, rip.y, rip.radius, rip.radius * 0.45, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    for (const d of waterDrops) {
      if (d.delay > 0) continue;
      const distLantern = Math.hypot(d.x - lanternPos.x, d.y - lanternPos.y);
      const nearBoost = Math.max(0, 1 - distLantern / Math.max(1, reach)) * 0.48;
      const alpha = 0.22 + nearBoost;

      ctx.strokeStyle = `rgba(182, 232, 238, ${alpha.toFixed(4)})`;
      ctx.lineWidth = 1.1;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(d.x, d.y - 5.2);
      ctx.lineTo(d.x, d.y);
      ctx.stroke();

      ctx.fillStyle = `rgba(226, 248, 250, ${(alpha * 0.85).toFixed(4)})`;
      ctx.beginPath();
      ctx.arc(d.x, d.y, 0.9, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  renderDriftingDust(
    ctx: CanvasRenderingContext2D,
    dustMotes: DustMote[],
    embers: Ember[],
    lanternPos: Point2D,
    oilScale: number
  ): void {
    const reach = 132 * oilScale;
    for (const m of dustMotes) {
      const distLantern = Math.hypot(m.x - lanternPos.x, m.y - lanternPos.y);
      const warmLight = Math.max(0, 1 - distLantern / Math.max(1, reach));

      let emberLight = 0;
      for (const e of embers) {
        if (e.collected) continue;
        const de = Math.hypot(m.x - e.x, m.y - e.y);
        if (de < 68) emberLight = Math.max(emberLight, 1 - de / 68);
      }

      const warm = Math.max(warmLight, emberLight * 0.85);
      const alpha = 0.065 + warm * 0.42;

      ctx.fillStyle =
        warm > 0.08
          ? `rgba(255, 212, 134, ${alpha.toFixed(4)})`
          : `rgba(166, 194, 208, ${alpha.toFixed(4)})`;

      ctx.beginPath();
      ctx.arc(m.x, m.y, m.radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  renderLanternVignette(
    ctx: CanvasRenderingContext2D,
    lanternPos: Point2D,
    oilScale: number,
    viewBounds?: { minX: number; minY: number; w: number; h: number }
  ): void {
    const vx = viewBounds ? viewBounds.minX : 0;
    const vy = viewBounds ? viewBounds.minY : 0;
    const vw = viewBounds ? viewBounds.w : WIDTH;
    const vh = viewBounds ? viewBounds.h : HEIGHT;
    const inner = Math.max(42, 74 * oilScale);
    const outer = Math.max(240, Math.max(420, Math.hypot(vw, vh) * 0.52) * Math.max(0.55, oilScale));
    const vig = ctx.createRadialGradient(lanternPos.x, lanternPos.y, inner, lanternPos.x, lanternPos.y, outer);
    vig.addColorStop(0, 'rgba(4, 7, 10, 0)');
    vig.addColorStop(0.52, 'rgba(4, 7, 10, 0.2)');
    vig.addColorStop(1, 'rgba(2, 4, 7, 0.62)');
    ctx.fillStyle = vig;
    ctx.fillRect(vx, vy, vw, vh);
  }
}
