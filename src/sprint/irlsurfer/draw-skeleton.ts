// Adapted from IRLSurfer web/src/hud.ts (MIT, Om Jadhav).
import type {Landmark} from './landmarks';

export function drawSkeleton(
  ctx: CanvasRenderingContext2D,
  landmarks: Landmark[],
  w: number,
  h: number,
): void {
  const getCoords = (idx: number): { x: number; y: number } | null => {
    const lm = landmarks[idx];
    if (!lm || (lm.visibility ?? 1.0) < 0.4) return null;
    return {
      x: (1.0 - lm.x) * w,
      y: lm.y * h,
    };
  };

  const connections: [number, number][] = [
    [11, 12], // Shoulders
    [12, 24], // Right torso
    [24, 23], // Hips
    [23, 11], // Left torso
    [11, 13], // Left upper arm
    [13, 15], // Left forearm
    [12, 14], // Right upper arm
    [14, 16], // Right forearm
  ];

  // MotionLeague styling: ink outline, lime bones, yellow joints, pink wrists. No blur, so drawing stays cheap.
  const unit = Math.max(1, Math.max(w, h) / 640);
  const bones = connections.map(([i, j]) => [getCoords(i), getCoords(j)] as const);
  ctx.save();
  ctx.lineCap = 'round';
  for (const [color, width] of [['#18151b', 9], ['#a7d82e', 5]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width * unit;
    ctx.beginPath();
    for (const [from, to] of bones) if (from && to) {
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
    }
    ctx.stroke();
  }
  ctx.strokeStyle = '#18151b';
  ctx.lineWidth = 2 * unit;
  for (const joint of [11, 12, 23, 24, 13, 14, 15, 16]) {
    const p = getCoords(joint);
    if (!p) continue;
    const wrist = joint === 15 || joint === 16;
    ctx.fillStyle = wrist ? '#f50092' : '#ffd900';
    ctx.beginPath();
    ctx.arc(p.x, p.y, (wrist ? 7.5 : 5.5) * unit, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}
