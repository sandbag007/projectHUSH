import { CREATURE_EDGE_LIGHT_MAX, CREATURE_PROXIMITY_FULL, CREATURE_PROXIMITY_MAX } from './constants';
import { createRng, solveIK } from './geometry';
import type { Hunter, HunterLimb, Point2D } from './types';

let cachedSkinTexture: HTMLCanvasElement | null = null;

function getSkinTexture(): HTMLCanvasElement {
  if (cachedSkinTexture) return cachedSkinTexture;
  const size = 96;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rand = createRng(624811);

  ctx.fillStyle = '#aeb6bd';
  ctx.fillRect(0, 0, size, size);

  // Stretched pale/ash skin blotches and translucent bruising tones
  for (let i = 0; i < 65; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rx = 2.5 + rand() * 8;
    const ry = 2 + rand() * 6;
    const kind = rand();
    ctx.fillStyle =
      kind < 0.42
        ? 'rgba(72, 78, 86, 0.26)'
        : kind < 0.78
          ? 'rgba(218, 224, 228, 0.22)'
          : 'rgba(84, 92, 102, 0.18)';
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine stretched pore/vein striations
  for (let v = 0; v < 24; v++) {
    let x = rand() * size;
    let y = rand() * size;
    ctx.strokeStyle = 'rgba(66, 74, 84, 0.24)';
    ctx.lineWidth = 0.55;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let s = 0; s < 3; s++) {
      x += (rand() - 0.5) * 14;
      y += (rand() - 0.5) * 12;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  cachedSkinTexture = c;
  return c;
}

export function drawHookedFingersDetailed(
  ctx: CanvasRenderingContext2D,
  hx: number,
  hy: number,
  dirAngle: number,
  tapAmount: number,
  alpha: number,
  isGripping: boolean
): void {
  if (alpha <= 0.01) return;

  // Knobby pale palm heel
  ctx.fillStyle = `rgba(116, 124, 132, ${(0.88 * alpha).toFixed(4)})`;
  ctx.beginPath();
  ctx.arc(hx, hy, 1.35, 0, Math.PI * 2);
  ctx.fill();

  const spreads = [-0.62, -0.22, 0.18, 0.58];
  const lengths = [2.6, 3.6, 3.4, 2.8];

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (let f = 0; f < spreads.length; f++) {
    const twitch = isGripping
      ? Math.sin(tapAmount * 1.9 + f * 2.1) * 0.05
      : Math.sin(tapAmount + f * 1.55) * 0.28 + Math.sin(tapAmount * 2.7 + f) * 0.09;
    const a1 = dirAngle + spreads[f] + twitch * 0.48;
    const l1 = lengths[f];
    const midX = hx + Math.cos(a1) * l1;
    const midY = hy + Math.sin(a1) * l1;
    const curlSign = f < 2 ? -1 : 1;
    const hookAngle = a1 + (isGripping ? 0.8 : 0.52) * curlSign;
    const tipX = midX + Math.cos(hookAngle) * (l1 * 0.78);
    const tipY = midY + Math.sin(hookAngle) * (l1 * 0.78);

    // Dark finger contour
    ctx.strokeStyle = `rgba(30, 34, 40, ${(0.9 * alpha).toFixed(4)})`;
    ctx.lineWidth = 1.45;
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.lineTo(midX, midY);
    ctx.lineTo(tipX, tipY);
    ctx.stroke();

    // Pale bony finger phalanges
    ctx.strokeStyle = `rgba(176, 184, 190, ${(0.92 * alpha).toFixed(4)})`;
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.lineTo(midX, midY);
    ctx.stroke();

    // Hooked dark claw tip
    ctx.strokeStyle = `rgba(218, 224, 228, ${(0.88 * alpha).toFixed(4)})`;
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(midX, midY);
    ctx.lineTo(tipX, tipY);
    ctx.stroke();

    // Tiny knuckle highlight
    ctx.fillStyle = `rgba(212, 220, 224, ${(0.72 * alpha).toFixed(4)})`;
    ctx.beginPath();
    ctx.arc(midX, midY, 0.55, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawLimbDetailed(
  ctx: CanvasRenderingContext2D,
  hunter: Hunter,
  limb: HunterLimb,
  shoulderShiftForward: number,
  alpha: number,
  lanternRimAlpha: number,
  towardLX: number,
  towardLY: number
): void {
  const cos = Math.cos(hunter.angle);
  const sin = Math.sin(hunter.angle);
  const fwd = limb.rootForward + (limb.isArm ? shoulderShiftForward * limb.side : 0);
  const rx = hunter.x + fwd * cos - limb.rootSide * sin;
  const ry = hunter.y + fwd * sin + limb.rootSide * cos;

  const liftY = limb.stepping ? -Math.sin(limb.stepT * Math.PI) * 3.8 : 0;
  const ik = solveIK(rx, ry, limb.wx, limb.wy + liftY, limb.len1, limb.len2, limb.bend);

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Soft cast shadow on stone floor beneath limb
  ctx.strokeStyle = `rgba(4, 6, 9, ${(0.52 * alpha).toFixed(4)})`;
  ctx.lineWidth = limb.isArm ? 3.8 : 3.4;
  ctx.beginPath();
  ctx.moveTo(rx + 1.0, ry + 2.2);
  ctx.lineTo(ik.jx + 0.8, ik.jy + 2.5 - liftY * 0.25);
  ctx.lineTo(ik.ex, ik.ey + 1.2);
  ctx.stroke();

  // Outer silhouette contour
  ctx.strokeStyle = `rgba(30, 34, 40, ${(0.94 * alpha).toFixed(4)})`;
  ctx.lineWidth = limb.isArm ? 3.1 : 2.9;
  ctx.beginPath();
  ctx.moveTo(rx, ry);
  ctx.lineTo(ik.jx, ik.jy);
  ctx.stroke();
  ctx.lineWidth = limb.isArm ? 2.4 : 2.2;
  ctx.beginPath();
  ctx.moveTo(ik.jx, ik.jy);
  ctx.lineTo(ik.ex, ik.ey);
  ctx.stroke();

  // Upper gaunt flesh tone
  ctx.strokeStyle = `rgba(126, 134, 142, ${(0.96 * alpha).toFixed(4)})`;
  ctx.lineWidth = limb.isArm ? 2.15 : 2.05;
  ctx.beginPath();
  ctx.moveTo(rx, ry);
  ctx.lineTo(ik.jx, ik.jy);
  ctx.stroke();

  // Lower bony tapered limb
  ctx.strokeStyle = `rgba(154, 162, 170, ${(0.96 * alpha).toFixed(4)})`;
  ctx.lineWidth = limb.isArm ? 1.55 : 1.45;
  ctx.beginPath();
  ctx.moveTo(ik.jx, ik.jy);
  ctx.lineTo(ik.ex, ik.ey);
  ctx.stroke();

  // Pale bone ridge along upper edge
  ctx.strokeStyle = `rgba(202, 210, 214, ${(0.45 * alpha).toFixed(4)})`;
  ctx.lineWidth = 0.65;
  ctx.beginPath();
  ctx.moveTo(rx + towardLX * 0.4, ry + towardLY * 0.4);
  ctx.lineTo(ik.jx + towardLX * 0.4, ik.jy + towardLY * 0.4);
  ctx.lineTo(ik.ex + towardLX * 0.35, ik.ey + towardLY * 0.35);
  ctx.stroke();

  // Jointed elbow/knee knob
  ctx.fillStyle = `rgba(176, 184, 190, ${(0.95 * alpha).toFixed(4)})`;
  ctx.strokeStyle = `rgba(34, 38, 44, ${(0.88 * alpha).toFixed(4)})`;
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.arc(ik.jx, ik.jy, limb.isArm ? 1.35 : 1.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Warm rim highlight from the lantern
  if (lanternRimAlpha > 0.04) {
    ctx.strokeStyle = `rgba(255, 206, 128, ${(0.46 * lanternRimAlpha * alpha).toFixed(4)})`;
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(rx + towardLX * 0.85, ry + towardLY * 0.85);
    ctx.lineTo(ik.jx + towardLX * 0.85, ik.jy + towardLY * 0.85);
    ctx.lineTo(ik.ex + towardLX * 0.75, ik.ey + towardLY * 0.75);
    ctx.stroke();
  }

  if (limb.isArm) {
    let fingerAngle = Math.atan2(ik.ey - ik.jy, ik.ex - ik.jx);
    if (limb.grippedObstacle) {
      fingerAngle = Math.atan2(limb.grippedObstacle.y - ik.ey, limb.grippedObstacle.x - ik.ex);
    }
    drawHookedFingersDetailed(
      ctx,
      ik.ex,
      ik.ey,
      fingerAngle,
      hunter.fingerTapPhase,
      alpha,
      Boolean(limb.grippedObstacle)
    );
  }
}

function drawTornEarTopDown(
  ctx: CanvasRenderingContext2D,
  side: number,
  twitch: number,
  alpha: number
): void {
  ctx.save();
  ctx.translate(-1.3, side * 3.1);
  ctx.rotate(side * (0.86 + twitch));

  // Outer pale notched cartilage membrane
  ctx.fillStyle = `rgba(128, 136, 144, ${(0.95 * alpha).toFixed(4)})`;
  ctx.strokeStyle = `rgba(42, 46, 52, ${(0.88 * alpha).toFixed(4)})`;
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(2.4, side * 2.8);
  ctx.lineTo(3.7, side * 5.2);
  ctx.lineTo(2.3, side * 6.0); // torn notch
  ctx.lineTo(2.6, side * 7.6);
  ctx.lineTo(0.9, side * 9.5);
  ctx.lineTo(-1.1, side * 7.4);
  ctx.lineTo(-0.5, side * 5.8); // jagged rip
  ctx.lineTo(-2.4, side * 4.4);
  ctx.lineTo(-1.8, side * 1.1);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Dark inner ear hollow
  ctx.fillStyle = `rgba(54, 52, 58, ${(0.86 * alpha).toFixed(4)})`;
  ctx.beginPath();
  ctx.ellipse(0.35, side * 4.3, 1.05, 2.9, side * 0.14, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawCreatureHeadTopDown(
  ctx: CanvasRenderingContext2D,
  hunter: Hunter,
  alpha: number,
  lanternRimAlpha: number,
  towardLX: number,
  towardLY: number,
  visualTime: number
): void {
  const cos = Math.cos(hunter.angle);
  const sin = Math.sin(hunter.angle);
  const neckBaseX = hunter.x + cos * 6.8;
  const neckBaseY = hunter.y + sin * 6.8;
  const headAnchorX = hunter.x + cos * 10.2;
  const headAnchorY = hunter.y + sin * 10.2;

  // Gaunt tendon neck column connecting hunched shoulders to turning skull
  ctx.strokeStyle = `rgba(38, 42, 48, ${(0.92 * alpha).toFixed(4)})`;
  ctx.lineWidth = 4.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(neckBaseX, neckBaseY);
  ctx.lineTo(headAnchorX, headAnchorY);
  ctx.stroke();

  ctx.strokeStyle = `rgba(142, 150, 158, ${(0.95 * alpha).toFixed(4)})`;
  ctx.lineWidth = 3.0;
  ctx.beginPath();
  ctx.moveTo(neckBaseX, neckBaseY);
  ctx.lineTo(headAnchorX, headAnchorY);
  ctx.stroke();

  ctx.save();
  ctx.translate(headAnchorX, headAnchorY);
  ctx.rotate(hunter.headAngle + hunter.headTilt * 0.55);

  for (const side of [-1, 1]) {
    const earTwitch =
      Math.sin(hunter.earPhase * 1.9 + side * 1.7) * 0.2 +
      Math.sin(hunter.earPhase * 4.3 + side * 0.8) * 0.14;
    drawTornEarTopDown(ctx, side, earTwitch, alpha);
  }

  // Wide jaw opening with uneven teeth & thin saliva strands
  const jawReach = 3.4 + hunter.jawOpen * 5.2;
  if (hunter.jawOpen > 0.08) {
    ctx.fillStyle = `rgba(12, 11, 15, ${(0.96 * alpha).toFixed(4)})`;
    ctx.beginPath();
    ctx.ellipse(3.6 + jawReach * 0.25, 0, 2.5 + jawReach * 0.42, 2.8 + hunter.jawOpen * 1.6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Uneven teeth inside wide jaw
    ctx.strokeStyle = `rgba(226, 230, 232, ${(0.92 * alpha).toFixed(4)})`;
    ctx.lineWidth = 0.62;
    const toothOffsets = [-2.2, -1.2, -0.25, 0.75, 1.85];
    for (let i = 0; i < toothOffsets.length; i++) {
      const ty = toothOffsets[i];
      const len = 1.05 + (i % 2 === 0 ? 0.68 : 0.25);
      ctx.beginPath();
      ctx.moveTo(4.1 + jawReach * 0.42, ty);
      ctx.lineTo(4.1 + jawReach * 0.42 - len, ty + ty * 0.1);
      ctx.stroke();
    }

    // Glistening saliva strands
    ctx.strokeStyle = `rgba(218, 228, 232, ${(0.44 * alpha).toFixed(4)})`;
    ctx.lineWidth = 0.45;
    for (const sy of [-1.4, 0.9]) {
      const sway = Math.sin(visualTime * 6 + sy * 2) * 0.4;
      ctx.beginPath();
      ctx.moveTo(3.6, sy);
      ctx.quadraticCurveTo(3.9 + jawReach * 0.22, sy + sway, 4.3 + jawReach * 0.36, sy * 0.7);
      ctx.stroke();
    }
  }

  // Smooth eyeless cranium with layered shading
  const headGrad = ctx.createRadialGradient(-1.1, -1.4, 0.6, 0.8, 0, 6.6);
  headGrad.addColorStop(0, `rgba(196, 204, 210, ${(0.98 * alpha).toFixed(4)})`);
  headGrad.addColorStop(0.5, `rgba(136, 144, 152, ${(0.98 * alpha).toFixed(4)})`);
  headGrad.addColorStop(1, `rgba(60, 66, 74, ${(0.98 * alpha).toFixed(4)})`);

  ctx.fillStyle = headGrad;
  ctx.strokeStyle = `rgba(36, 40, 46, ${(0.92 * alpha).toFixed(4)})`;
  ctx.lineWidth = 0.85;

  ctx.beginPath();
  ctx.moveTo(-4.4, -3.2);
  ctx.bezierCurveTo(1.6, -4.6, 6.0, -2.8, 6.5, 0);
  ctx.bezierCurveTo(6.0, 2.8, 1.6, 4.6, -4.4, 3.2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Subtle cranial seam line
  ctx.strokeStyle = `rgba(74, 82, 90, ${(0.36 * alpha).toFixed(4)})`;
  ctx.lineWidth = 0.55;
  ctx.beginPath();
  ctx.moveTo(-3.2, 0);
  ctx.lineTo(3.8, 0);
  ctx.stroke();

  // Warm rim light from lantern
  if (lanternRimAlpha > 0.04) {
    const localAngle = Math.atan2(towardLY, towardLX) - (hunter.headAngle + hunter.headTilt * 0.55);
    ctx.strokeStyle = `rgba(255, 208, 132, ${(0.64 * lanternRimAlpha * alpha).toFixed(4)})`;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(0.8, 0, 4.4, localAngle - 0.9, localAngle + 0.9);
    ctx.stroke();
  }

  ctx.restore();
}

export function renderHunterLongShadowDetailed(
  ctx: CanvasRenderingContext2D,
  hunter: Hunter,
  lanternPos: Point2D,
  oilScale: number
): void {
  const dist = Math.hypot(hunter.x - lanternPos.x, hunter.y - lanternPos.y);
  if (dist < 18 || dist > 260) return;

  const angle = Math.atan2(hunter.y - lanternPos.y, hunter.x - lanternPos.x);
  const prox = 1 - (dist - 18) / 242;
  const alpha = Math.min(0.48, prox * 0.52 * (0.45 + 0.55 * oilScale));
  if (alpha < 0.03) return;

  const len = 36 + prox * 74;
  ctx.save();
  ctx.translate(hunter.x, hunter.y);
  ctx.rotate(angle);

  // Soft outer penumbra + gaunt hunched core silhouette
  const grad = ctx.createLinearGradient(0, 0, len, 0);
  grad.addColorStop(0, `rgba(2, 4, 7, ${alpha.toFixed(4)})`);
  grad.addColorStop(0.62, `rgba(2, 4, 7, ${(alpha * 0.42).toFixed(4)})`);
  grad.addColorStop(1, 'rgba(2, 4, 7, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, -6.5);
  ctx.quadraticCurveTo(len * 0.45, -14, len, -20);
  ctx.lineTo(len, 20);
  ctx.quadraticCurveTo(len * 0.45, 14, 0, 6.5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function renderHunterDetailed(
  ctx: CanvasRenderingContext2D,
  hunter: Hunter,
  playerPos: Point2D,
  lanternPos: Point2D,
  oilScale: number,
  fadeDuration: number,
  visualTime: number
): void {
  const distToPlayer = Math.hypot(hunter.x - playerPos.x, hunter.y - playerPos.y);
  const litAlpha = hunter.litTimer / fadeDuration;
  let proxFullAlpha = 0;
  if (distToPlayer <= CREATURE_PROXIMITY_FULL) {
    proxFullAlpha = 1;
  } else if (distToPlayer < CREATURE_PROXIMITY_MAX) {
    proxFullAlpha =
      1 - (distToPlayer - CREATURE_PROXIMITY_FULL) / (CREATURE_PROXIMITY_MAX - CREATURE_PROXIMITY_FULL);
  }

  const fullAlpha = Math.max(litAlpha, proxFullAlpha);

  const edgeLimit = CREATURE_PROXIMITY_MAX + (CREATURE_EDGE_LIGHT_MAX - CREATURE_PROXIMITY_MAX) * oilScale;
  const edgeLightFactor =
    distToPlayer < edgeLimit
      ? Math.max(
          0,
          Math.min(1, 1 - (distToPlayer - CREATURE_PROXIMITY_MAX) / Math.max(1, edgeLimit - CREATURE_PROXIMITY_MAX))
        )
      : 0;

  const distLantern = Math.hypot(hunter.x - lanternPos.x, hunter.y - lanternPos.y);
  const towardLX = (lanternPos.x - hunter.x) / Math.max(1, distLantern);
  const towardLY = (lanternPos.y - hunter.y) / Math.max(1, distLantern);
  const lanternRimAlpha = Math.max(0, Math.min(1, 1 - (distLantern - 38) / Math.max(1, 188 * oilScale)));

  const armL = hunter.limbs[0];
  const armR = hunter.limbs[1];
  const shoulderShiftForward =
    ((armL?.stepping ? Math.sin(armL.stepT * Math.PI) : 0) -
      (armR?.stepping ? Math.sin(armR.stepT * Math.PI) : 0)) *
    1.6;

  // Partial darkness reveal: gripped fingers, shoulder hunch, and listening head
  if (fullAlpha <= 0.02) {
    for (const limb of hunter.limbs) {
      if (!limb.isArm || !limb.grippedObstacle) continue;
      const obLit = limb.grippedObstacle.litTimer / fadeDuration;
      const handDist = Math.hypot(limb.wx - lanternPos.x, limb.wy - lanternPos.y);
      const handNearLight = Math.max(0, 1 - (handDist - 40) / Math.max(1, 140 * oilScale));
      const fingerAlpha = Math.max(obLit * 0.92, handNearLight * 0.78);
      if (fingerAlpha > 0.04) {
        const fingerAngle = Math.atan2(limb.grippedObstacle.y - limb.wy, limb.grippedObstacle.x - limb.wx);
        drawLimbDetailed(ctx, hunter, limb, shoulderShiftForward, fingerAlpha * 0.82, lanternRimAlpha, towardLX, towardLY);
        drawHookedFingersDetailed(ctx, limb.wx, limb.wy, fingerAngle, hunter.fingerTapPhase, fingerAlpha, true);
      }
    }

    if (edgeLightFactor > 0.04) {
      const shapeAlpha = edgeLightFactor * 0.58;
      ctx.save();
      ctx.translate(hunter.x, hunter.y);
      ctx.rotate(hunter.angle);
      ctx.fillStyle = `rgba(34, 38, 44, ${(0.88 * shapeAlpha).toFixed(4)})`;
      ctx.beginPath();
      ctx.ellipse(-2, 0, 13.2, 4.8, 0, 0, Math.PI * 2);
      ctx.fill();

      if (lanternRimAlpha > 0.05) {
        ctx.strokeStyle = `rgba(255, 202, 118, ${(0.5 * shapeAlpha * lanternRimAlpha).toFixed(4)})`;
        ctx.lineWidth = 1.15;
        ctx.beginPath();
        ctx.ellipse(-2, 0, 13.2, 4.8, 0, -0.85, 0.85);
        ctx.stroke();
      }
      ctx.restore();
    }

    const headListenAlpha = hunter.listenTimer > 0 && distToPlayer < 215 ? 0.58 : 0;
    const headPartialAlpha = Math.max(edgeLightFactor * 0.68, headListenAlpha);
    if (headPartialAlpha > 0.04) {
      drawCreatureHeadTopDown(ctx, hunter, headPartialAlpha, lanternRimAlpha, towardLX, towardLY, visualTime);
    }
    return;
  }

  const alpha = fullAlpha;
  const breathExpand = 1 + Math.sin(hunter.breathPhase) * 0.16;
  const weightDrop = Math.sin(hunter.breathPhase * 0.5) * 0.45;

  // Ground ambient occlusion shadow under gaunt torso
  ctx.save();
  ctx.translate(hunter.x, hunter.y);
  ctx.rotate(hunter.angle);
  const bodyShadow = ctx.createRadialGradient(-2, 2.0, 2, -2, 2.0, 19);
  bodyShadow.addColorStop(0, `rgba(0, 0, 0, ${(0.72 * alpha).toFixed(4)})`);
  bodyShadow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = bodyShadow;
  ctx.beginPath();
  ctx.ellipse(-2, 2.0, 18, 9.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Jointed weighted limbs
  for (const limb of hunter.limbs) {
    drawLimbDetailed(ctx, hunter, limb, shoulderShiftForward, alpha, lanternRimAlpha, towardLX, towardLY);
  }

  // Gaunt, hunched, pale torso with layered skin shading, visible ribs & knobby spine
  ctx.save();
  ctx.translate(hunter.x, hunter.y + weightDrop * 0.4);
  ctx.rotate(hunter.angle);

  const bodyW = 4.5 * breathExpand;
  const localLightSide = Math.sin(Math.atan2(towardLY, towardLX) - hunter.angle) >= 0 ? 1 : -1;

  // Shifting shoulder blades beneath stretched skin
  for (const side of [-1, 1]) {
    const sx = 4.6 + shoulderShiftForward * side * 0.9;
    const sy = side * (3.6 * breathExpand);
    ctx.fillStyle = `rgba(116, 124, 132, ${(0.9 * alpha).toFixed(4)})`;
    ctx.strokeStyle = `rgba(38, 42, 48, ${(0.8 * alpha).toFixed(4)})`;
    ctx.lineWidth = 0.65;
    ctx.beginPath();
    ctx.ellipse(sx, sy, 3.0, 1.9, side * 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Torso path
  const defineTorsoPath = () => {
    ctx.beginPath();
    ctx.moveTo(8.9, 0);
    ctx.bezierCurveTo(7.8, -bodyW * 1.2, 1.8, -bodyW * 1.32, -4.6, -2.35);
    ctx.bezierCurveTo(-9.6, -3.1, -14.8, -2.1, -16.0, 0);
    ctx.bezierCurveTo(-14.8, 2.1, -9.6, 3.1, -4.6, 2.35);
    ctx.bezierCurveTo(1.8, bodyW * 1.32, 7.8, bodyW * 1.2, 8.9, 0);
    ctx.closePath();
  };

  defineTorsoPath();
  const torsoGrad = ctx.createLinearGradient(0, -bodyW * localLightSide, 0, bodyW * localLightSide);
  torsoGrad.addColorStop(0, `rgba(66, 72, 80, ${(0.98 * alpha).toFixed(4)})`);
  torsoGrad.addColorStop(0.42, `rgba(154, 162, 170, ${(0.98 * alpha).toFixed(4)})`);
  torsoGrad.addColorStop(0.75, `rgba(182, 190, 196, ${(0.98 * alpha).toFixed(4)})`);
  torsoGrad.addColorStop(1, `rgba(92, 100, 108, ${(0.98 * alpha).toFixed(4)})`);
  ctx.fillStyle = torsoGrad;
  ctx.fill();

  // Clip stretched blotchy skin texture & creature mottles
  ctx.save();
  defineTorsoPath();
  ctx.clip();

  const skinTex = getSkinTexture();
  ctx.save();
  ctx.globalAlpha = 0.28 * alpha;
  ctx.drawImage(skinTex, -18, -8, 30, 16);
  ctx.restore();

  for (const mot of hunter.mottles) {
    ctx.fillStyle = mot.dark
      ? `rgba(44, 48, 56, ${(0.42 * alpha).toFixed(4)})`
      : `rgba(206, 214, 218, ${(0.28 * alpha).toFixed(4)})`;
    ctx.beginPath();
    ctx.ellipse(mot.x, mot.y, mot.rx, mot.ry, 0.3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Deep shadow troughs beneath breathing ribs
  for (let r = 0; r < 5; r++) {
    const rx = 5.8 - r * 2.25;
    const rw = (3.85 - r * 0.36) * breathExpand;
    for (const side of [-1, 1]) {
      ctx.strokeStyle = `rgba(38, 42, 48, ${(0.58 * alpha).toFixed(4)})`;
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      ctx.moveTo(rx, side * 0.75);
      ctx.quadraticCurveTo(rx - 0.75, side * rw, rx - 2.2, side * (rw * 0.85));
      ctx.stroke();

      ctx.strokeStyle = `rgba(206, 214, 220, ${(0.48 * alpha).toFixed(4)})`;
      ctx.lineWidth = 0.55;
      ctx.beginPath();
      ctx.moveTo(rx + 0.35, side * 0.8);
      ctx.quadraticCurveTo(rx - 0.4, side * (rw * 0.92), rx - 1.75, side * (rw * 0.78));
      ctx.stroke();
    }
  }
  ctx.restore();

  defineTorsoPath();
  ctx.strokeStyle = `rgba(32, 36, 42, ${(0.92 * alpha).toFixed(4)})`;
  ctx.lineWidth = 0.95;
  ctx.stroke();

  // Prominent protruding spine ridge & individual vertebrae
  ctx.strokeStyle = `rgba(42, 46, 52, ${(0.72 * alpha).toFixed(4)})`;
  ctx.lineWidth = 1.9;
  ctx.beginPath();
  ctx.moveTo(7.4, 0);
  ctx.lineTo(-14.2, 0);
  ctx.stroke();

  for (let v = 0; v < 7; v++) {
    const vx = 6.2 - v * 3.0;
    const vr = v < 3 ? 1.15 : 0.9;
    ctx.fillStyle = `rgba(204, 212, 218, ${(0.9 * alpha).toFixed(4)})`;
    ctx.strokeStyle = `rgba(46, 50, 56, ${(0.75 * alpha).toFixed(4)})`;
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.ellipse(vx, 0, vr, vr * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Warm rim highlight from lantern across hunched back edge
  if (lanternRimAlpha > 0.04) {
    ctx.strokeStyle = `rgba(255, 206, 126, ${(0.58 * lanternRimAlpha * alpha).toFixed(4)})`;
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.moveTo(7.8, localLightSide * 1.3);
    ctx.quadraticCurveTo(1.6, localLightSide * (bodyW * 1.24), -13.2, localLightSide * 1.4);
    ctx.stroke();
  }

  ctx.restore();
  drawCreatureHeadTopDown(ctx, hunter, alpha, lanternRimAlpha, towardLX, towardLY, visualTime);
}

export function renderCreatureFaceDetailed(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rotation: number,
  scale: number,
  alpha: number,
  jawOpenAmount: number,
  visualTime: number
): void {
  if (alpha <= 0.005) return;

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.scale(scale, scale);

  const jawDrop = jawOpenAmount * 13.5;
  const earTwitchL = Math.sin(visualTime * 11.5) * 0.14 + Math.sin(visualTime * 21.1) * 0.04;
  const earTwitchR = Math.sin(visualTime * 13.2 + 1.4) * 0.14 + Math.sin(visualTime * 18.7) * 0.04;

  // Gaunt stretched neck tendons behind the unhinged jaw
  ctx.strokeStyle = `rgba(52, 58, 66, ${(0.88 * alpha).toFixed(4)})`;
  ctx.lineWidth = 3.2;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 4.2, -1.0);
    ctx.quadraticCurveTo(side * 6.8, 6.5 + jawDrop * 0.4, side * 5.2, 13.5 + jawDrop * 0.65);
    ctx.stroke();
  }

  // Torn ear membranes
  for (const [side, twitch] of [
    [-1, earTwitchL],
    [1, earTwitchR],
  ] as Array<[number, number]>) {
    ctx.save();
    ctx.translate(side * 7.8, -3.5);
    ctx.rotate(side * (0.38 + twitch));

    const earGrad = ctx.createLinearGradient(0, -4, side * 12, 4);
    earGrad.addColorStop(0, `rgba(142, 150, 158, ${(0.96 * alpha).toFixed(4)})`);
    earGrad.addColorStop(0.6, `rgba(104, 112, 120, ${(0.96 * alpha).toFixed(4)})`);
    earGrad.addColorStop(1, `rgba(68, 74, 82, ${(0.94 * alpha).toFixed(4)})`);

    ctx.fillStyle = earGrad;
    ctx.strokeStyle = `rgba(38, 42, 48, ${(0.92 * alpha).toFixed(4)})`;
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(side * 4.8, -4.1);
    ctx.lineTo(side * 8.2, -3.2);
    ctx.lineTo(side * 7.1, -1.6); // torn upper notch
    ctx.lineTo(side * 12.8, -1.8);
    ctx.lineTo(side * 10.6, 1.4);
    ctx.lineTo(side * 8.4, 1.2); // jagged tear
    ctx.lineTo(side * 7.6, 3.8);
    ctx.lineTo(side * 3.4, 4.2);
    ctx.lineTo(0, 3.6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Inner dark membrane recess + thin cartilage lines
    ctx.fillStyle = `rgba(48, 46, 54, ${(0.88 * alpha).toFixed(4)})`;
    ctx.beginPath();
    ctx.ellipse(side * 5.8, 0.1, 3.9, 1.75, side * -0.14, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = `rgba(168, 176, 184, ${(0.34 * alpha).toFixed(4)})`;
    ctx.lineWidth = 0.45;
    ctx.beginPath();
    ctx.moveTo(side * 1.4, 0.4);
    ctx.quadraticCurveTo(side * 5.2, -0.6, side * 9.8, -0.9);
    ctx.stroke();
    ctx.restore();
  }

  // Lower jaw frame
  const jawGrad = ctx.createRadialGradient(0, 4 + jawDrop * 0.4, 1, 0, 5 + jawDrop * 0.5, 11);
  jawGrad.addColorStop(0, `rgba(128, 136, 144, ${(0.98 * alpha).toFixed(4)})`);
  jawGrad.addColorStop(1, `rgba(60, 66, 74, ${(0.98 * alpha).toFixed(4)})`);

  ctx.fillStyle = jawGrad;
  ctx.strokeStyle = `rgba(34, 38, 44, ${(0.92 * alpha).toFixed(4)})`;
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.moveTo(-7.4, 1.3);
  ctx.bezierCurveTo(-7.8, 7.6 + jawDrop * 0.78, -4.4, 11.4 + jawDrop, 0, 12.1 + jawDrop);
  ctx.bezierCurveTo(4.4, 11.4 + jawDrop, 7.8, 7.6 + jawDrop * 0.78, 7.4, 1.3);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Dark mouth interior cavity
  ctx.fillStyle = `rgba(9, 8, 12, ${(0.98 * alpha).toFixed(4)})`;
  ctx.beginPath();
  ctx.moveTo(-6.0, 1.6);
  ctx.bezierCurveTo(-5.8, 5.4 + jawDrop * 0.72, -3.4, 9.4 + jawDrop * 0.92, 0, 9.8 + jawDrop * 0.92);
  ctx.bezierCurveTo(3.4, 9.4 + jawDrop * 0.92, 5.8, 5.4 + jawDrop * 0.72, 6.0, 1.6);
  ctx.quadraticCurveTo(0, 0.0, -6.0, 1.6);
  ctx.closePath();
  ctx.fill();

  // Stretched pale inner cheek tendons
  ctx.strokeStyle = `rgba(132, 136, 142, ${(0.45 * alpha).toFixed(4)})`;
  ctx.lineWidth = 0.75;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 5.6, 1.8);
    ctx.quadraticCurveTo(side * 4.4, 4.5 + jawDrop * 0.45, side * 5.0, 6.6 + jawDrop * 0.72);
    ctx.stroke();
  }

  // Translucent strands of saliva spanning the open mouth
  if (jawOpenAmount > 0.14) {
    const strands: Array<[number, number, number]> = [
      [-3.8, -3.3, 0.55],
      [-1.9, -1.6, 0.75],
      [-0.2, 0.25, 0.45],
      [1.8, 2.1, 0.85],
      [3.7, 3.3, 0.5],
    ];
    for (const [tx, bx, w] of strands) {
      const sway = Math.sin(visualTime * 5.2 + tx * 1.4) * 0.55;
      ctx.strokeStyle = `rgba(218, 228, 232, ${(0.36 * alpha).toFixed(4)})`;
      ctx.lineWidth = w * 0.55;
      ctx.beginPath();
      ctx.moveTo(tx, 1.9);
      ctx.quadraticCurveTo((tx + bx) * 0.5 + sway, 4.6 + jawDrop * 0.44, bx, 6.8 + jawDrop * 0.74);
      ctx.stroke();
    }
  }

  // Uneven crooked upper teeth with slight base-to-tip shading
  const upperTeeth: Array<[number, number, number, number, number]> = [
    [-5.1, 1.7, 0.58, 2.5, -0.18],
    [-3.6, 1.2, 0.68, 3.5, 0.12],
    [-2.0, 0.9, 0.52, 2.2, -0.08],
    [-0.4, 0.8, 0.72, 3.8, 0.05],
    [1.3, 0.9, 0.56, 2.7, -0.14],
    [2.8, 1.1, 0.68, 3.4, 0.1],
    [4.5, 1.5, 0.58, 2.3, 0.22],
  ];
  for (const [tx, ty, hw, len, skew] of upperTeeth) {
    const tg = ctx.createLinearGradient(tx, ty, tx, ty + len);
    tg.addColorStop(0, `rgba(176, 178, 172, ${(0.96 * alpha).toFixed(4)})`);
    tg.addColorStop(1, `rgba(232, 236, 234, ${(0.96 * alpha).toFixed(4)})`);
    ctx.fillStyle = tg;
    ctx.beginPath();
    ctx.moveTo(tx - hw, ty);
    ctx.lineTo(tx + skew, ty + len);
    ctx.lineTo(tx + hw, ty);
    ctx.closePath();
    ctx.fill();
  }

  // Uneven crooked lower teeth
  const lowerTeeth: Array<[number, number, number, number, number]> = [
    [-4.5, 6.6 + jawDrop * 0.76, 0.58, 2.2, 0.12],
    [-2.8, 8.0 + jawDrop * 0.85, 0.64, 3.2, -0.15],
    [-1.0, 8.8 + jawDrop * 0.89, 0.52, 2.1, 0.08],
    [0.8, 8.8 + jawDrop * 0.89, 0.68, 3.4, -0.08],
    [2.6, 8.0 + jawDrop * 0.85, 0.58, 2.4, 0.14],
    [4.3, 6.6 + jawDrop * 0.76, 0.62, 2.6, -0.16],
  ];
  for (const [tx, ty, hw, len, skew] of lowerTeeth) {
    const tg = ctx.createLinearGradient(tx, ty, tx, ty - len);
    tg.addColorStop(0, `rgba(170, 172, 166, ${(0.96 * alpha).toFixed(4)})`);
    tg.addColorStop(1, `rgba(230, 234, 232, ${(0.96 * alpha).toFixed(4)})`);
    ctx.fillStyle = tg;
    ctx.beginPath();
    ctx.moveTo(tx - hw, ty);
    ctx.lineTo(tx + skew, ty - len);
    ctx.lineTo(tx + hw, ty);
    ctx.closePath();
    ctx.fill();
  }

  // Smooth eyeless upper skull dome with layered blotchy skin shading
  const defineSkull = () => {
    ctx.beginPath();
    ctx.moveTo(-8.0, 1.9);
    ctx.bezierCurveTo(-8.6, -7.4, -4.7, -12.1, 0, -12.1);
    ctx.bezierCurveTo(4.7, -12.1, 8.6, -7.4, 8.0, 1.9);
    ctx.quadraticCurveTo(0, -0.5, -8.0, 1.9);
    ctx.closePath();
  };

  defineSkull();
  const headGrad = ctx.createRadialGradient(-2.2, -6.5, 1.4, 0, -2.0, 14.5);
  headGrad.addColorStop(0, `rgba(202, 210, 216, ${(0.98 * alpha).toFixed(4)})`);
  headGrad.addColorStop(0.55, `rgba(134, 142, 150, ${(0.98 * alpha).toFixed(4)})`);
  headGrad.addColorStop(1, `rgba(58, 64, 72, ${(0.98 * alpha).toFixed(4)})`);
  ctx.fillStyle = headGrad;
  ctx.fill();

  // Subtle clipped blotchy skin texture on the face
  ctx.save();
  defineSkull();
  ctx.clip();
  ctx.globalAlpha = 0.24 * alpha;
  ctx.drawImage(getSkinTexture(), -10, -13, 20, 16);
  ctx.restore();

  // Subtle smooth eyeless cheek/brow hollows (no eyes)
  for (const side of [-1, 1]) {
    const hollow = ctx.createRadialGradient(side * 3.4, -4.2, 0.3, side * 3.4, -4.2, 2.8);
    hollow.addColorStop(0, `rgba(48, 54, 62, ${(0.34 * alpha).toFixed(4)})`);
    hollow.addColorStop(1, 'rgba(48, 54, 62, 0)');
    ctx.fillStyle = hollow;
    ctx.beginPath();
    ctx.ellipse(side * 3.4, -4.2, 2.8, 1.8, side * 0.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Faint temple veins / stretched brow ridges
  ctx.strokeStyle = `rgba(68, 74, 82, ${(0.48 * alpha).toFixed(4)})`;
  ctx.lineWidth = 0.65;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 1.6, -4.9);
    ctx.quadraticCurveTo(side * 4.7, -5.8, side * 6.7, -3.2);
    ctx.stroke();

    ctx.strokeStyle = `rgba(218, 224, 228, ${(0.28 * alpha).toFixed(4)})`;
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(side * 1.8, -5.5);
    ctx.quadraticCurveTo(side * 4.5, -6.5, side * 6.2, -4.3);
    ctx.stroke();
    ctx.strokeStyle = `rgba(68, 74, 82, ${(0.48 * alpha).toFixed(4)})`;
    ctx.lineWidth = 0.65;
  }

  // Outer contour + warm lantern brow rim
  defineSkull();
  ctx.strokeStyle = `rgba(34, 38, 44, ${(0.92 * alpha).toFixed(4)})`;
  ctx.lineWidth = 0.9;
  ctx.stroke();

  ctx.strokeStyle = `rgba(255, 210, 140, ${(0.24 * alpha).toFixed(4)})`;
  ctx.lineWidth = 0.95;
  ctx.beginPath();
  ctx.moveTo(-6.2, -5.4);
  ctx.quadraticCurveTo(-2.4, -11.4, 2.4, -10.8);
  ctx.stroke();

  ctx.restore();
}
