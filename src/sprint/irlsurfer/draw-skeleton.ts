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

  ctx.save();
  ctx.strokeStyle = '#0284c7';
  ctx.lineWidth = 4;
  ctx.shadowColor = 'rgba(56, 189, 248, 0.6)';
  ctx.shadowBlur = 10;
  ctx.lineCap = 'round';

  for (const [i, j] of connections) {
    const p1 = getCoords(i);
    const p2 = getCoords(j);
    if (p1 && p2) {
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    }
  }

  // Inner bright bone highlight
  ctx.strokeStyle = '#7dd3fc';
  ctx.lineWidth = 2;
  ctx.shadowBlur = 0;
  for (const [i, j] of connections) {
    const p1 = getCoords(i);
    const p2 = getCoords(j);
    if (p1 && p2) {
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    }
  }

  // Key joint points with warm coastal accents
  const keyJoints = [11, 12, 23, 24, 13, 14, 15, 16];
  for (const j of keyJoints) {
    const p = getCoords(j);
    if (p) {
      const isWrist = j === 15 || j === 16;
      const isElbow = j === 13 || j === 14;

      if (isWrist) {
        // Luminous golden wrists (Gesture triggers)
        ctx.fillStyle = '#fbbf24';
        ctx.shadowColor = 'rgba(245, 158, 11, 0.8)';
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 7.5, 0, Math.PI * 2);
        ctx.fill();

        // Concentric outer ring
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 12, 0, Math.PI * 2);
        ctx.stroke();
      } else if (isElbow) {
        // Seafoam elbow joints
        ctx.fillStyle = '#34d399';
        ctx.shadowColor = 'rgba(52, 211, 153, 0.6)';
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 5.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Coral shoulder & hip anchors
        ctx.fillStyle = '#fb7185';
        ctx.shadowColor = 'rgba(251, 113, 133, 0.6)';
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 8.5, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  ctx.restore();
}
