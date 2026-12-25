import { HEIGHT, OBSTACLE_TYPES, WIDTH } from './constants';
import type {
  BlackPool,
  CaveScene,
  ExitDoor,
  FungusSite,
  GravelPatch,
  LooseBeam,
  Obstacle,
  ObstacleDetails,
  ObstacleType,
  Point2D,
} from './types';

export function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function drawRoundedRect(
  targetCtx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  if (typeof targetCtx.roundRect === 'function') {
    targetCtx.beginPath();
    targetCtx.roundRect(x, y, w, h, r);
    return;
  }
  targetCtx.beginPath();
  targetCtx.moveTo(x + r, y);
  targetCtx.lineTo(x + w - r, y);
  targetCtx.quadraticCurveTo(x + w, y, x + w, y + r);
  targetCtx.lineTo(x + w, y + h - r);
  targetCtx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  targetCtx.lineTo(x + r, y + h);
  targetCtx.quadraticCurveTo(x, y + h, x, y + h - r);
  targetCtx.lineTo(x, y + r);
  targetCtx.quadraticCurveTo(x, y, x + r, y);
  targetCtx.closePath();
}

export function normalizeAngleDiff(target: number, current: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

export function closestPointOnSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): Point2D {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  if (lenSq < 1e-8) return { x: ax, y: ay };
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / lenSq));
  return { x: ax + abx * t, y: ay + aby * t };
}

export function closestPointOnPolygon(
  px: number,
  py: number,
  poly: Point2D[]
): { x: number; y: number; dist: number } {
  let bestX = poly[0].x;
  let bestY = poly[0].y;
  let bestDistSq = Infinity;

  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const cp = closestPointOnSegment(px, py, a.x, a.y, b.x, b.y);
    const dx = px - cp.x;
    const dy = py - cp.y;
    const dSq = dx * dx + dy * dy;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestX = cp.x;
      bestY = cp.y;
    }
  }
  return { x: bestX, y: bestY, dist: Math.sqrt(bestDistSq) };
}

export function pointInPolygon(px: number, py: number, poly: Point2D[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi || 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function solveIK(
  ax: number,
  ay: number,
  tx: number,
  ty: number,
  len1: number,
  len2: number,
  bendDir: number
): { jx: number; jy: number; ex: number; ey: number } {
  let dx = tx - ax;
  let dy = ty - ay;
  let d = Math.hypot(dx, dy);
  const maxReach = (len1 + len2) * 0.98;
  const minReach = Math.abs(len1 - len2) + 0.5;
  if (d < 0.001) {
    dx = 1;
    dy = 0;
    d = 1;
  }
  if (d > maxReach) {
    dx = (dx / d) * maxReach;
    dy = (dy / d) * maxReach;
    d = maxReach;
  } else if (d < minReach) {
    dx = (dx / d) * minReach;
    dy = (dy / d) * minReach;
    d = minReach;
  }

  const cosA = Math.max(-1, Math.min(1, (len1 * len1 + d * d - len2 * len2) / (2 * len1 * d)));
  const baseAng = Math.atan2(dy, dx);
  const offsetAng = Math.acos(cosA) * bendDir;
  return {
    jx: ax + Math.cos(baseAng + offsetAng) * len1,
    jy: ay + Math.sin(baseAng + offsetAng) * len1,
    ex: ax + dx,
    ey: ay + dy,
  };
}

function makeLayerCanvas(padX: number, padY: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = WIDTH + padX * 2;
  c.height = HEIGHT + padY * 2;
  return c;
}

function drawWallShape(
  bctx: CanvasRenderingContext2D,
  points: Array<[number, number]>,
  fill: string,
  stroke: string,
  lineWidth: number
): void {
  bctx.fillStyle = fill;
  bctx.strokeStyle = stroke;
  bctx.lineWidth = lineWidth;
  bctx.beginPath();
  bctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    bctx.lineTo(points[i][0], points[i][1]);
  }
  bctx.closePath();
  bctx.fill();
  bctx.stroke();
}

function drawWetStoneTexture(
  bctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  rand: () => number,
  streakCount: number,
  speckCount: number
): void {
  for (let i = 0; i < streakCount; i++) {
    const sx = 20 + rand() * (w - 40);
    const sy = 10 + rand() * (h - 60);
    const len = 26 + rand() * 58;
    const grad = bctx.createLinearGradient(sx, sy, sx + 4, sy + len);
    grad.addColorStop(0, 'rgba(74, 140, 154, 0)');
    grad.addColorStop(0.35, 'rgba(86, 162, 174, 0.16)');
    grad.addColorStop(0.7, 'rgba(64, 128, 142, 0.11)');
    grad.addColorStop(1, 'rgba(64, 128, 142, 0)');

    bctx.strokeStyle = grad;
    bctx.lineWidth = 1.2 + rand() * 1.8;
    bctx.beginPath();
    bctx.moveTo(sx, sy);
    bctx.quadraticCurveTo(sx + (rand() - 0.5) * 6, sy + len * 0.5, sx + (rand() - 0.5) * 5, sy + len);
    bctx.stroke();
  }

  for (let i = 0; i < speckCount; i++) {
    const gx = rand() * w;
    const gy = rand() * h;
    const r = 0.6 + rand() * 1.3;
    bctx.fillStyle = rand() > 0.45 ? 'rgba(88, 156, 168, 0.14)' : 'rgba(18, 34, 44, 0.35)';
    bctx.beginPath();
    bctx.arc(gx, gy, r, 0, Math.PI * 2);
    bctx.fill();
  }
}

function drawStalactite(
  bctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  halfW: number,
  len: number,
  rand: () => number,
  bodyColor: string,
  edgeColor: string,
  sheenColor: string
): void {
  const tipX = sx + (rand() - 0.5) * 4;
  const tipY = sy + len;

  bctx.fillStyle = bodyColor;
  bctx.strokeStyle = edgeColor;
  bctx.lineWidth = 1;
  bctx.beginPath();
  bctx.moveTo(sx - halfW, sy);
  bctx.lineTo(sx - halfW * 0.36, sy + len * 0.55);
  bctx.lineTo(tipX, tipY);
  bctx.lineTo(sx + halfW * 0.42, sy + len * 0.5);
  bctx.lineTo(sx + halfW, sy);
  bctx.closePath();
  bctx.fill();
  bctx.stroke();

  bctx.strokeStyle = sheenColor;
  bctx.lineWidth = 0.85;
  bctx.beginPath();
  bctx.moveTo(sx - halfW * 0.15, sy + 2);
  bctx.lineTo(tipX, tipY - 1);
  bctx.stroke();
}

function drawStalagmite(
  bctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  halfW: number,
  len: number,
  rand: () => number,
  bodyColor: string,
  edgeColor: string,
  sheenColor: string
): void {
  const tipX = sx + (rand() - 0.5) * 4;
  const tipY = sy - len;

  bctx.fillStyle = bodyColor;
  bctx.strokeStyle = edgeColor;
  bctx.lineWidth = 1;
  bctx.beginPath();
  bctx.moveTo(sx - halfW, sy);
  bctx.lineTo(sx - halfW * 0.42, sy - len * 0.52);
  bctx.lineTo(tipX, tipY);
  bctx.lineTo(sx + halfW * 0.36, sy - len * 0.56);
  bctx.lineTo(sx + halfW, sy);
  bctx.closePath();
  bctx.fill();
  bctx.stroke();

  bctx.strokeStyle = sheenColor;
  bctx.lineWidth = 0.85;
  bctx.beginPath();
  bctx.moveTo(sx - halfW * 0.12, sy - 2);
  bctx.lineTo(tipX, tipY + 1);
  bctx.stroke();
}

function drawFungusCluster(bctx: CanvasRenderingContext2D, fx: number, fy: number, rand: () => number): void {
  const haloR = 14 + rand() * 12;
  const halo = bctx.createRadialGradient(fx, fy, 1, fx, fy, haloR);
  halo.addColorStop(0, 'rgba(56, 198, 178, 0.36)');
  halo.addColorStop(0.45, 'rgba(38, 152, 146, 0.14)');
  halo.addColorStop(1, 'rgba(38, 152, 146, 0)');
  bctx.fillStyle = halo;
  bctx.beginPath();
  bctx.arc(fx, fy, haloR, 0, Math.PI * 2);
  bctx.fill();

  const caps = 3 + Math.floor(rand() * 3);
  for (let c = 0; c < caps; c++) {
    const ox = fx + (rand() - 0.5) * 9;
    const oy = fy + (rand() - 0.5) * 7;
    const capR = 1.4 + rand() * 1.8;

    bctx.strokeStyle = 'rgba(44, 134, 128, 0.55)';
    bctx.lineWidth = 0.7;
    bctx.beginPath();
    bctx.moveTo(ox, oy + 2.5);
    bctx.lineTo(ox, oy);
    bctx.stroke();

    bctx.fillStyle = 'rgba(104, 232, 212, 0.85)';
    bctx.beginPath();
    bctx.arc(ox, oy, capR, Math.PI, 0, false);
    bctx.closePath();
    bctx.fill();
  }
}

export function createCaveParallaxLayers(): CaveScene {
  const rand = createRng(910427);
  const stalactiteDrops: Point2D[] = [];
  const fungusSites: FungusSite[] = [];

  const farPadX = 24;
  const farPadY = 20;
  const farCanvas = makeLayerCanvas(farPadX, farPadY);
  const fctx = farCanvas.getContext('2d')!;
  const fw = farCanvas.width;
  const fh = farCanvas.height;

  for (let i = 0; i < 18; i++) {
    const baseY = 20 + i * 35 + (rand() - 0.5) * 10;
    const tilt = (rand() - 0.5) * 28;
    fctx.strokeStyle = i % 2 === 0 ? 'rgba(52, 94, 110, 0.24)' : 'rgba(36, 66, 82, 0.18)';
    fctx.lineWidth = 1 + rand() * 1.4;
    fctx.beginPath();
    fctx.moveTo(0, baseY);
    for (let x = 60; x <= fw; x += 60) {
      const wave = Math.sin(x * 0.011 + i * 0.9) * 5 + (rand() - 0.5) * 4;
      fctx.lineTo(x, baseY + (x / fw) * tilt + wave);
    }
    fctx.stroke();
  }

  fctx.strokeStyle = 'rgba(42, 76, 92, 0.2)';
  fctx.lineWidth = 1;
  for (let i = 0; i < 14; i++) {
    let fx = 35 + rand() * (fw - 70);
    let fy = 25 + rand() * (fh - 130);
    fctx.beginPath();
    fctx.moveTo(fx, fy);
    const segs = 3 + Math.floor(rand() * 4);
    for (let s = 0; s < segs; s++) {
      fx += (rand() - 0.5) * 18;
      fy += 14 + rand() * 20;
      fctx.lineTo(fx, fy);
    }
    fctx.stroke();
  }

  const topFar: Array<[number, number]> = [[0, 0], [fw, 0]];
  for (let x = fw; x >= 0; x -= 42) {
    topFar.push([x, farPadY + 46 + Math.sin(x * 0.014) * 12 + (rand() - 0.5) * 10]);
  }
  drawWallShape(fctx, topFar, 'rgba(11, 22, 30, 0.85)', 'rgba(48, 88, 104, 0.28)', 1.1);

  const bottomFar: Array<[number, number]> = [[0, fh], [fw, fh]];
  for (let x = fw; x >= 0; x -= 42) {
    bottomFar.push([x, fh - (farPadY + 48 + Math.cos(x * 0.013) * 14 + (rand() - 0.5) * 11)]);
  }
  drawWallShape(fctx, bottomFar, 'rgba(11, 22, 30, 0.85)', 'rgba(48, 88, 104, 0.28)', 1.1);

  for (let i = 0; i < 14; i++) {
    const sx = 30 + i * 58 + (rand() - 0.5) * 20;
    if (Math.abs(sx - (WIDTH / 2 + farPadX)) < 46) continue;
    drawStalactite(
      fctx,
      sx,
      farPadY + 26 + rand() * 14,
      3.5 + rand() * 4,
      14 + rand() * 20,
      rand,
      'rgba(15, 30, 40, 0.85)',
      'rgba(52, 98, 112, 0.3)',
      'rgba(72, 134, 148, 0.2)'
    );
  }
  for (let i = 0; i < 12; i++) {
    const sx = 36 + i * 64 + (rand() - 0.5) * 22;
    drawStalagmite(
      fctx,
      sx,
      fh - (farPadY + 26 + rand() * 14),
      4 + rand() * 4.5,
      14 + rand() * 18,
      rand,
      'rgba(15, 30, 40, 0.85)',
      'rgba(52, 98, 112, 0.3)',
      'rgba(72, 134, 148, 0.2)'
    );
  }

  const midPadX = 42;
  const midPadY = 34;
  const midCanvas = makeLayerCanvas(midPadX, midPadY);
  const mctx = midCanvas.getContext('2d')!;
  const mw = midCanvas.width;
  const mh = midCanvas.height;

  drawWetStoneTexture(mctx, mw, mh, rand, 32, 160);

  const topMid: Array<[number, number]> = [[0, 0], [mw, 0]];
  for (let x = mw; x >= 0; x -= 34) {
    const dip = Math.abs(x - (WIDTH / 2 + midPadX)) < 50 ? 14 : 28;
    topMid.push([x, midPadY + dip + (rand() - 0.5) * 11]);
  }
  drawWallShape(mctx, topMid, 'rgba(16, 31, 42, 0.88)', 'rgba(66, 118, 134, 0.36)', 1.25);

  const bottomMid: Array<[number, number]> = [[0, mh], [mw, mh]];
  for (let x = mw; x >= 0; x -= 34) {
    bottomMid.push([x, mh - (midPadY + 28 + Math.sin(x * 0.02 + 1) * 10 + (rand() - 0.5) * 10)]);
  }
  drawWallShape(mctx, bottomMid, 'rgba(16, 31, 42, 0.88)', 'rgba(66, 118, 134, 0.36)', 1.25);

  const leftMid: Array<[number, number]> = [[0, 0], [0, mh]];
  for (let y = mh; y >= 0; y -= 34) {
    leftMid.push([midPadX + 24 + (rand() - 0.5) * 12, y]);
  }
  drawWallShape(mctx, leftMid, 'rgba(15, 29, 40, 0.88)', 'rgba(62, 112, 128, 0.34)', 1.2);

  const rightMid: Array<[number, number]> = [[mw, 0], [mw, mh]];
  for (let y = mh; y >= 0; y -= 34) {
    rightMid.push([mw - (midPadX + 24 + (rand() - 0.5) * 12), y]);
  }
  drawWallShape(mctx, rightMid, 'rgba(15, 29, 40, 0.88)', 'rgba(62, 112, 128, 0.34)', 1.2);

  for (let i = 0; i < 15; i++) {
    const sx = midPadX + 28 + i * 50 + (rand() - 0.5) * 18;
    if (Math.abs(sx - (WIDTH / 2 + midPadX)) < 48) continue;
    const sy = midPadY + 14 + rand() * 14;
    const len = 18 + rand() * 26;
    drawStalactite(
      mctx,
      sx,
      sy,
      4.5 + rand() * 5,
      len,
      rand,
      'rgba(20, 39, 51, 0.92)',
      'rgba(74, 134, 148, 0.42)',
      'rgba(104, 178, 190, 0.34)'
    );
    if (i % 2 === 0) {
      stalactiteDrops.push({ x: sx - midPadX, y: sy - midPadY + len });
    }
  }

  for (let i = 0; i < 13; i++) {
    const sx = midPadX + 34 + i * 56 + (rand() - 0.5) * 20;
    const sy = mh - (midPadY + 14 + rand() * 14);
    drawStalagmite(
      mctx,
      sx,
      sy,
      5 + rand() * 5.5,
      16 + rand() * 24,
      rand,
      'rgba(20, 39, 51, 0.92)',
      'rgba(74, 134, 148, 0.42)',
      'rgba(104, 178, 190, 0.34)'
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

  const nearPadX = 64;
  const nearPadY = 50;
  const nearCanvas = makeLayerCanvas(nearPadX, nearPadY);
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
    drawWallShape(nctx, pts, 'rgba(10, 20, 28, 0.96)', 'rgba(82, 146, 160, 0.45)', 1.3);
  }

  const nearStalactiteXs = [72, 146, 232, 568, 654, 728];
  for (const sxWorld of nearStalactiteXs) {
    const sx = nearPadX + sxWorld;
    const sy = nearPadY + 8 + rand() * 10;
    const len = 24 + rand() * 26;
    drawStalactite(
      nctx,
      sx,
      sy,
      6 + rand() * 4.5,
      len,
      rand,
      'rgba(14, 28, 38, 0.96)',
      'rgba(88, 158, 172, 0.48)',
      'rgba(128, 206, 214, 0.4)'
    );
  }

  drawWetStoneTexture(nctx, nw, nh, rand, 18, 90);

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
    speckGlow.addColorStop(0, 'rgba(110, 226, 218, 0.78)');
    speckGlow.addColorStop(0.5, 'rgba(64, 182, 176, 0.28)');
    speckGlow.addColorStop(1, 'rgba(64, 182, 176, 0)');
    nctx.fillStyle = speckGlow;
    nctx.beginPath();
    nctx.arc(gx, gy, haloR, 0, Math.PI * 2);
    nctx.fill();

    nctx.fillStyle = 'rgba(182, 246, 242, 0.92)';
    nctx.beginPath();
    nctx.arc(gx, gy, 0.9 + rand() * 0.6, 0, Math.PI * 2);
    nctx.fill();
  }

  return {
    layers: [
      { canvas: farCanvas, padX: farPadX, padY: farPadY, factor: -0.035, baseAlpha: 0.08, litAlpha: 0.52 },
      { canvas: midCanvas, padX: midPadX, padY: midPadY, factor: -0.075, baseAlpha: 0.09, litAlpha: 0.68 },
      { canvas: nearCanvas, padX: nearPadX, padY: nearPadY, factor: -0.125, baseAlpha: 0.1, litAlpha: 0.78 },
    ],
    stalactiteDrops,
    fungusSites,
  };
}

export function createBlackWaterPools(flooded = false): BlackPool[] {
  const rand = createRng(flooded ? 88421 : 44192);
  const defs = flooded
    ? [
        { x: 205, y: 225, rx: 145, ry: 78 },
        { x: 585, y: 205, rx: 150, ry: 72 },
        { x: 410, y: 315, rx: 165, ry: 74 },
        { x: 215, y: 468, rx: 142, ry: 72 },
        { x: 585, y: 460, rx: 150, ry: 76 },
      ]
    : [
        { x: 205, y: 468, rx: 54, ry: 23 },
        { x: 572, y: 482, rx: 64, ry: 26 },
        { x: 604, y: 158, rx: 46, ry: 20 },
      ];
  return defs.map((d) => {
    const pts: Point2D[] = [];
    const count = flooded ? 24 : 18;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const rMod = 0.84 + Math.sin(a * 3 + 0.6) * 0.12 + (rand() - 0.5) * 0.1;
      pts.push({
        x: d.x + Math.cos(a) * d.rx * rMod,
        y: d.y + Math.sin(a) * d.ry * rMod,
      });
    }
    const mossSpots: Array<{ x: number; y: number; r: number }> = [];
    const mossCount = flooded ? 6 : 4;
    for (let m = 0; m < mossCount; m++) {
      const idx = Math.floor(rand() * count);
      mossSpots.push({ x: pts[idx].x, y: pts[idx].y, r: 2.5 + rand() * 3 });
    }
    return { x: d.x, y: d.y, rx: d.rx, ry: d.ry, pts, mossSpots, litTimer: 0 };
  });
}

function buildObstacleGeometry(
  type: ObstacleType,
  x: number,
  y: number,
  r: number,
  rand: () => number
): { localPoly: Point2D[]; worldPoly: Point2D[]; boundR: number; details: ObstacleDetails } {
  const localPoly: Point2D[] = [];
  const angleRot = rand() * Math.PI * 2;
  const details: ObstacleDetails = {
    cracks: [],
    moss: [],
    wetSpots: [],
    spires: [],
    boneParts: [],
  };

  if (type === 'boulder') {
    const count = 10 + Math.floor(rand() * 4);
    for (let i = 0; i < count; i++) {
      const baseA = (i / count) * Math.PI * 2;
      const a = baseA + (rand() - 0.5) * ((Math.PI * 2) / count) * 0.4;
      const rad = r * (0.82 + rand() * 0.24);
      localPoly.push({ x: Math.cos(a) * rad, y: Math.sin(a) * rad });
    }
    for (let c = 0; c < 3; c++) {
      const a = rand() * Math.PI * 2;
      const pts: Point2D[] = [{ x: Math.cos(a) * r * 0.72, y: Math.sin(a) * r * 0.72 }];
      pts.push({ x: pts[0].x * 0.4 + (rand() - 0.5) * 5, y: pts[0].y * 0.4 + (rand() - 0.5) * 5 });
      pts.push({ x: (rand() - 0.5) * r * 0.45, y: (rand() - 0.5) * r * 0.45 });
      details.cracks.push(pts);
    }
  } else if (type === 'stalagmite') {
    const count = 9 + Math.floor(rand() * 3);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + (rand() - 0.5) * 0.18;
      const rad = r * (0.76 + rand() * 0.28);
      localPoly.push({ x: Math.cos(a) * rad, y: Math.sin(a) * rad });
    }
    const spireCount = 2 + Math.floor(rand() * 2);
    for (let s = 0; s < spireCount; s++) {
      const ox = s === 0 ? 0 : (rand() - 0.5) * r * 0.65;
      const oy = s === 0 ? 0 : (rand() - 0.5) * r * 0.55;
      details.spires.push({
        x: ox,
        y: oy,
        baseR: r * (s === 0 ? 0.48 : 0.3),
        tipX: ox + (rand() - 0.5) * 4,
        tipY: oy - r * (s === 0 ? 0.65 : 0.45),
      });
    }
  } else if (type === 'pillar') {
    const halfLen = r * 1.25;
    const halfW = r * 0.52;
    const cos = Math.cos(angleRot);
    const sin = Math.sin(angleRot);
    const rawPts: Array<[number, number]> = [
      [-halfLen, -halfW * 0.85],
      [-halfLen * 0.4, -halfW],
      [halfLen * 0.45, -halfW * 0.96],
      [halfLen, -halfW * 0.72],
      [halfLen * 0.88, 0],
      [halfLen, halfW * 0.82],
      [halfLen * 0.4, halfW],
      [-halfLen * 0.45, halfW * 0.94],
      [-halfLen, halfW * 0.74],
      [-halfLen * 0.86, 0.15],
    ];
    for (const [lx, ly] of rawPts) {
      const jx = lx + (rand() - 0.5) * 2.5;
      const jy = ly + (rand() - 0.5) * 2.0;
      localPoly.push({ x: jx * cos - jy * sin, y: jx * sin + jy * cos });
    }
    details.axisCos = cos;
    details.axisSin = sin;
    details.halfLen = halfLen;
    details.halfW = halfW;
  } else if (type === 'beam') {
    const halfLen = r * 1.3;
    const halfW = r * 0.36;
    const cos = Math.cos(angleRot);
    const sin = Math.sin(angleRot);
    const rawPts: Array<[number, number]> = [
      [-halfLen, -halfW],
      [0, -halfW * 0.94],
      [halfLen * 0.92, -halfW],
      [halfLen, -halfW * 0.35],
      [halfLen * 0.82, 0.1],
      [halfLen * 0.98, halfW * 0.85],
      [0, halfW * 0.95],
      [-halfLen * 0.95, halfW],
      [-halfLen * 0.84, 0.2],
    ];
    for (const [lx, ly] of rawPts) {
      const jx = lx + (rand() - 0.5) * 2;
      const jy = ly + (rand() - 0.5) * 1.8;
      localPoly.push({ x: jx * cos - jy * sin, y: jx * sin + jy * cos });
    }
    details.axisCos = cos;
    details.axisSin = sin;
    details.halfLen = halfLen;
    details.halfW = halfW;
  } else {
    const count = 9;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + (rand() - 0.5) * 0.22;
      const rad = r * (0.78 + rand() * 0.24);
      localPoly.push({ x: Math.cos(a) * rad, y: Math.sin(a) * rad });
    }
    for (let b = 0; b < 3; b++) {
      details.boneParts.push({
        x: (rand() - 0.5) * r * 0.7,
        y: (rand() - 0.5) * r * 0.7,
        angle: rand() * Math.PI,
        len: r * (0.45 + rand() * 0.25),
      });
    }
  }

  const mossCount = 2 + Math.floor(rand() * 3);
  for (let m = 0; m < mossCount; m++) {
    const v = localPoly[Math.floor(rand() * localPoly.length)];
    details.moss.push({
      x: v.x * (0.72 + rand() * 0.2),
      y: v.y * (0.72 + rand() * 0.2),
      rx: 2.8 + rand() * 3.5,
      ry: 2.0 + rand() * 2.5,
    });
  }

  for (let w = 0; w < 2; w++) {
    details.wetSpots.push({
      x: (rand() - 0.5) * r * 0.7,
      y: (rand() - 0.5) * r * 0.7,
      r: 2 + rand() * 3.5,
    });
  }

  const worldPoly = localPoly.map((p) => ({ x: x + p.x, y: y + p.y }));
  let boundR = 0;
  for (const p of localPoly) {
    const d = Math.hypot(p.x, p.y);
    if (d > boundR) boundR = d;
  }

  return { localPoly, worldPoly, boundR, details };
}

export function createObstaclesForLevel(
  levelIndex: number,
  targetCount: number,
  playerRadius: number,
  exitDoor: ExitDoor
): Obstacle[] {
  const rand = createRng(20261225 + levelIndex * 9973);
  const generated: Obstacle[] = [];
  const minGap = playerRadius * 2 + 18;
  const spawnClearance = 70;
  const exitClearance = 68;

  for (let attempt = 0; attempt < 1000 && generated.length < targetCount; attempt++) {
    const type = OBSTACLE_TYPES[(generated.length + attempt) % OBSTACLE_TYPES.length];
    const baseR =
      type === 'bones'
        ? 17 + rand() * 8
        : type === 'pillar' || type === 'beam'
          ? 20 + rand() * 14
          : 18 + rand() * 30;
    const pad = type === 'pillar' || type === 'beam' ? baseR * 1.4 : baseR + 14;
    const x = pad + rand() * (WIDTH - pad * 2);
    const y = pad + rand() * (HEIGHT - pad * 2);

    if (Math.hypot(x - WIDTH / 2, y - HEIGHT / 2) < baseR * 1.3 + spawnClearance) continue;
    if (Math.hypot(x - exitDoor.x, y - exitDoor.y) < baseR * 1.3 + exitClearance) continue;

    const geom = buildObstacleGeometry(type, x, y, baseR, rand);

    let overlaps = false;
    for (const ob of generated) {
      if (Math.hypot(x - ob.x, y - ob.y) < geom.boundR + ob.boundR + minGap) {
        overlaps = true;
        break;
      }
    }

    if (!overlaps) {
      generated.push({
        type,
        x,
        y,
        r: baseR,
        boundR: geom.boundR,
        localPoly: geom.localPoly,
        worldPoly: geom.worldPoly,
        details: geom.details,
        litTimer: 0,
      });
    }
  }

  return generated;
}

export function createFallingBoulder(x: number, y: number, r: number, seed: number): Obstacle {
  const rand = createRng(seed);
  const geom = buildObstacleGeometry('boulder', x, y, r, rand);
  return {
    type: 'boulder',
    x,
    y,
    r,
    boundR: geom.boundR,
    localPoly: geom.localPoly,
    worldPoly: geom.worldPoly,
    details: geom.details,
    litTimer: 1.8,
  };
}

export function createFloorPatches(
  levelIndex: number,
  solidObstacles: Obstacle[]
): { gravelPatches: GravelPatch[]; looseBeams: LooseBeam[] } {
  const rand = createRng(77113 + levelIndex * 3191);
  const gravelPatches: GravelPatch[] = [];
  const looseBeams: LooseBeam[] = [];

  for (let i = 0; i < 9; i++) {
    const gx = 60 + rand() * (WIDTH - 120);
    const gy = 60 + rand() * (HEIGHT - 120);
    const rx = 18 + rand() * 18;
    const ry = 12 + rand() * 12;
    const pebbles: Array<{ x: number; y: number; r: number }> = [];
    for (let p = 0; p < 14; p++) {
      const a = rand() * Math.PI * 2;
      const d = rand();
      pebbles.push({
        x: gx + Math.cos(a) * rx * d,
        y: gy + Math.sin(a) * ry * d,
        r: 0.9 + rand() * 1.6,
      });
    }
    gravelPatches.push({ x: gx, y: gy, rx, ry, pebbles, litTimer: 0 });
  }

  for (let i = 0; i < 5; i++) {
    for (let attempt = 0; attempt < 40; attempt++) {
      const bx = 75 + rand() * (WIDTH - 150);
      const by = 75 + rand() * (HEIGHT - 150);
      if (Math.hypot(bx - WIDTH / 2, by - HEIGHT / 2) < 60) continue;

      let hitsSolid = false;
      for (const ob of solidObstacles) {
        if (Math.hypot(bx - ob.x, by - ob.y) < ob.boundR + 18) {
          hitsSolid = true;
          break;
        }
      }
      if (!hitsSolid) {
        looseBeams.push({
          x: bx,
          y: by,
          angle: rand() * Math.PI,
          len: 28 + rand() * 16,
          width: 9 + rand() * 4,
          litTimer: 0,
          creakCool: 0,
        });
        break;
      }
    }
  }

  return { gravelPatches, looseBeams };
}
