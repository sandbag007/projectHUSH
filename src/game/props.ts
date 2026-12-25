import { ALCOVE_BREATH_MAX } from './constants';
import type { Alcove, GoldenEmber, OilFlask, Point2D, ThrownStone } from './types';

export function renderAlcoves(
  ctx: CanvasRenderingContext2D,
  alcoves: Alcove[],
  activeAlcove: Alcove | null,
  breathRemaining: number,
  alcoveCooldown: number,
  lanternPos: Point2D,
  oilScale: number,
  visualTime: number,
  fadeDuration: number
): void {
  const reach = 165 * oilScale;

  for (const alcove of alcoves) {
    const isActive = activeAlcove === alcove;
    const dist = Math.hypot(alcove.x - lanternPos.x, alcove.y - lanternPos.y);
    const nearA = Math.max(0, 1 - dist / reach);
    const vis = Math.max(0.24, nearA * 0.96, (alcove.litTimer / fadeDuration) * 0.85, isActive ? 0.95 : 0);

    const dir = alcove.side === 'left' ? 1 : -1;
    const hw = alcove.width * 0.5;
    const hh = alcove.height * 0.5;

    ctx.save();
    ctx.globalAlpha = vis;
    ctx.translate(alcove.x, alcove.y);

    // Carved stone rim frame
    ctx.fillStyle = '#1b242c';
    ctx.strokeStyle = alcoveCooldown > 0 && !isActive ? 'rgba(110, 128, 140, 0.35)' : 'rgba(92, 124, 138, 0.58)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-dir * hw, -hh - 6);
    ctx.lineTo(dir * (hw * 0.35), -hh - 5);
    ctx.quadraticCurveTo(dir * (hw + 6), -hh * 0.45, dir * (hw + 6), 0);
    ctx.quadraticCurveTo(dir * (hw + 6), hh * 0.45, dir * (hw * 0.35), hh + 5);
    ctx.lineTo(-dir * hw, hh + 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Deep dark recess cavity
    const grad = ctx.createLinearGradient(-dir * hw, 0, dir * (hw + 4), 0);
    grad.addColorStop(0, 'rgba(2, 4, 6, 0.96)');
    grad.addColorStop(0.65, 'rgba(6, 10, 14, 0.9)');
    grad.addColorStop(1, 'rgba(28, 40, 48, 0.48)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-dir * hw, -hh);
    ctx.lineTo(dir * (hw * 0.2), -hh);
    ctx.quadraticCurveTo(dir * (hw + 2), -hh * 0.4, dir * (hw + 2), 0);
    ctx.quadraticCurveTo(dir * (hw + 2), hh * 0.4, dir * (hw * 0.2), hh);
    ctx.lineTo(-dir * hw, hh);
    ctx.closePath();
    ctx.fill();

    // Subtle chisel tick marks on stone arch
    ctx.strokeStyle = 'rgba(130, 162, 174, 0.28)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(dir * (hw * 0.15), -hh - 4);
    ctx.lineTo(dir * (hw * 0.15), -hh + 1);
    ctx.moveTo(dir * (hw * 0.15), hh + 4);
    ctx.lineTo(dir * (hw * 0.15), hh - 1);
    ctx.stroke();

    // Subtle inviting shimmer along opening lip when available
    if (!isActive && alcoveCooldown <= 0) {
      const pulse = 0.2 + Math.sin(visualTime * 2.1 + alcove.y * 0.03) * 0.1;
      ctx.strokeStyle = `rgba(142, 198, 206, ${pulse.toFixed(3)})`;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(dir * (hw + 4), -hh * 0.65);
      ctx.lineTo(dir * (hw + 4), hh * 0.65);
      ctx.stroke();
    }

    // Diegetic breath meter while holding breath inside the alcove
    if (isActive) {
      const ratio = Math.max(0, Math.min(1, breathRemaining / ALCOVE_BREATH_MAX));
      const low = ratio < 0.3;
      const startAngle = -Math.PI * 0.5;
      const endAngle = startAngle + Math.PI * 2 * ratio;

      ctx.strokeStyle = 'rgba(18, 28, 36, 0.72)';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(0, 0, hh * 0.85, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = low
        ? `rgba(224, 152, 92, ${(0.7 + Math.sin(visualTime * 7) * 0.2).toFixed(3)})`
        : 'rgba(148, 212, 212, 0.82)';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, hh * 0.85, startAngle, endAngle);
      ctx.stroke();
    }

    ctx.restore();
  }
}

export function renderOilFlasks(
  ctx: CanvasRenderingContext2D,
  flasks: OilFlask[],
  lanternPos: Point2D,
  oilScale: number,
  visualTime: number,
  fadeDuration: number
): void {
  const reach = 155 * oilScale;

  for (const flask of flasks) {
    if (flask.collected) continue;
    const dist = Math.hypot(flask.x - lanternPos.x, flask.y - lanternPos.y);
    const nearA = Math.max(0, 1 - dist / reach) * 0.96;
    const vis = Math.max(0.28, nearA, (flask.litTimer / fadeDuration) * 0.88);
    const pulse = 0.85 + Math.sin(visualTime * 2.6 + flask.phase) * 0.15;

    ctx.save();
    ctx.globalAlpha = vis;
    ctx.translate(flask.x, flask.y);

    // Subtle amber lantern-oil pool aura
    const glowR = 24 * pulse;
    const glow = ctx.createRadialGradient(0, 1, 1, 0, 1, glowR);
    glow.addColorStop(0, 'rgba(248, 192, 88, 0.34)');
    glow.addColorStop(0.55, 'rgba(208, 132, 36, 0.12)');
    glow.addColorStop(1, 'rgba(208, 132, 36, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 1, glowR, 0, Math.PI * 2);
    ctx.fill();

    // Ground contact shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.beginPath();
    ctx.ellipse(0, 5.5, 5.8, 2.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Glass body
    ctx.fillStyle = 'rgba(22, 30, 36, 0.88)';
    ctx.strokeStyle = 'rgba(182, 206, 214, 0.52)';
    ctx.lineWidth = 0.95;
    ctx.beginPath();
    ctx.moveTo(-2.1, -4.5);
    ctx.lineTo(-2.1, -1.8);
    ctx.quadraticCurveTo(-5.2, 0.6, -4.6, 4.4);
    ctx.quadraticCurveTo(-4.2, 6.2, 0, 6.2);
    ctx.quadraticCurveTo(4.2, 6.2, 4.6, 4.4);
    ctx.quadraticCurveTo(5.2, 0.6, 2.1, -1.8);
    ctx.lineTo(2.1, -4.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Amber lamp oil inside bottle
    ctx.fillStyle = '#d98a26';
    ctx.beginPath();
    ctx.moveTo(-3.9, 1.4);
    ctx.quadraticCurveTo(-4.3, 4.4, -3.4, 5.2);
    ctx.quadraticCurveTo(0, 5.8, 3.4, 5.2);
    ctx.quadraticCurveTo(4.3, 4.4, 3.9, 1.4);
    ctx.quadraticCurveTo(0, 2.1, -3.9, 1.4);
    ctx.closePath();
    ctx.fill();

    // Oil sheen
    ctx.fillStyle = 'rgba(255, 224, 148, 0.72)';
    ctx.beginPath();
    ctx.ellipse(-1.4, 2.9, 1.2, 1.8, -0.25, 0, Math.PI * 2);
    ctx.fill();

    // Cork neck stopper
    ctx.fillStyle = '#8b6844';
    ctx.fillRect(-1.8, -6.2, 3.6, 2.1);
    ctx.fillStyle = 'rgba(220, 188, 138, 0.35)';
    ctx.fillRect(-1.8, -6.2, 1.3, 2.1);

    // Glass rim highlight
    ctx.strokeStyle = 'rgba(232, 246, 255, 0.62)';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(-3.1, -0.1);
    ctx.quadraticCurveTo(-3.6, 2.0, -3.1, 3.9);
    ctx.stroke();

    ctx.restore();
  }
}

export function renderGoldenEmber(
  ctx: CanvasRenderingContext2D,
  ember: GoldenEmber | null,
  lanternPos: Point2D,
  oilScale: number,
  visualTime: number,
  fadeDuration: number
): void {
  if (!ember || ember.collected) return;

  const dist = Math.hypot(ember.x - lanternPos.x, ember.y - lanternPos.y);
  const reach = 190 * oilScale;
  const nearA = Math.max(0, 1 - dist / reach);
  const vis = Math.max(0.55, nearA, (ember.litTimer / fadeDuration) * 0.9);
  const pulse = 0.86 + Math.sin(visualTime * 3.1 + ember.phase) * 0.14;

  ctx.save();
  ctx.globalAlpha = vis;

  // Radiant pale-gold aura
  const glowR = 44 * pulse;
  const glow = ctx.createRadialGradient(ember.x, ember.y, 1.5, ember.x, ember.y, glowR);
  glow.addColorStop(0, 'rgba(255, 244, 178, 0.62)');
  glow.addColorStop(0.35, 'rgba(248, 206, 86, 0.28)');
  glow.addColorStop(0.7, 'rgba(218, 166, 44, 0.08)');
  glow.addColorStop(1, 'rgba(218, 166, 44, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(ember.x, ember.y, glowR, 0, Math.PI * 2);
  ctx.fill();

  ctx.translate(ember.x, ember.y);

  // Dark mineral cradle
  ctx.fillStyle = '#201a12';
  ctx.beginPath();
  ctx.moveTo(-6.2, -1.0);
  ctx.lineTo(-2.6, -5.8);
  ctx.lineTo(3.8, -4.4);
  ctx.lineTo(6.4, 1.2);
  ctx.lineTo(2.4, 5.4);
  ctx.lineTo(-4.0, 4.6);
  ctx.closePath();
  ctx.fill();

  // Faceted gold crystal
  ctx.fillStyle = '#f5ca4c';
  ctx.beginPath();
  ctx.moveTo(0, -5.2);
  ctx.lineTo(4.6, 0);
  ctx.lineTo(0, 4.8);
  ctx.lineTo(-4.4, 0);
  ctx.closePath();
  ctx.fill();

  // Lighter facet highlight
  ctx.fillStyle = '#fff3b8';
  ctx.beginPath();
  ctx.moveTo(0, -5.2);
  ctx.lineTo(2.2, -0.4);
  ctx.lineTo(-1.2, 0.8);
  ctx.lineTo(-4.4, 0);
  ctx.closePath();
  ctx.fill();

  // Warm rim glint
  ctx.strokeStyle = 'rgba(255, 250, 224, 0.82)';
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.moveTo(-3.2, -1.1);
  ctx.lineTo(0, -4.6);
  ctx.lineTo(3.0, -0.9);
  ctx.stroke();

  ctx.restore();
}

export function renderThrownStones(
  ctx: CanvasRenderingContext2D,
  stones: ThrownStone[]
): void {
  for (const s of stones) {
    if (!s.landed) {
      const t = Math.min(1, s.age / s.duration);
      const arcH = Math.sin(t * Math.PI) * 28;

      // Ground shadow beneath arc
      ctx.fillStyle = `rgba(0, 0, 0, ${(0.36 * (1 - arcH / 48)).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(s.x, s.y + 2, 3.2, 1.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Flying stone
      ctx.save();
      ctx.translate(s.x, s.y - arcH);
      ctx.rotate(t * 7.5);
      ctx.fillStyle = '#9aa8b4';
      ctx.strokeStyle = '#3c4a56';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(-3, -1);
      ctx.lineTo(0, -2.8);
      ctx.lineTo(3.2, -0.6);
      ctx.lineTo(2.1, 2.5);
      ctx.lineTo(-2.2, 2.1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else {
      const a = Math.max(0, Math.min(1, s.fadeTimer / 2.2));
      ctx.save();
      ctx.globalAlpha = a * 0.72;
      ctx.fillStyle = '#7e8c98';
      ctx.beginPath();
      ctx.ellipse(s.x, s.y, 2.8, 2.0, 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}
