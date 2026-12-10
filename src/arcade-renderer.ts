import {drawCourse, type StagePose} from './arcade-canvas';
import type {ObstacleRun} from './obstacle-run';

export type RenderQuality = 'auto' | 'high' | 'lite';

export interface ArcadeRenderer {
  draw(canvas: HTMLCanvasElement, now: number, run: ObstacleRun, pose: StagePose,
    reducedMotion: boolean, quality: RenderQuality): void;
}

export function createArcadeRenderer(): ArcadeRenderer {
  let atlas: HTMLImageElement | undefined;
  let lane = 0;
  let previous: number | undefined;
  let slowFor = 0;
  let enriched = true;
  let activeRun: ObstacleRun | undefined;
  return {
    draw(canvas, now, run, pose, reducedMotion, quality) {
      if (run !== activeRun) {
        activeRun = run;
        lane = pose.lane ?? 0;
        previous = undefined;
        slowFor = 0;
        enriched = true;
      }
      const dt = previous === undefined ? 0 : now - previous;
      previous = now;
      if (quality === 'auto' && dt > 0 && dt < 250) {
        slowFor = dt > 28 ? slowFor + dt : Math.max(0, slowFor - 2 * dt);
        if (slowFor > 1400) enriched = false;
      }
      if (quality === 'lite' || (quality === 'auto' && !enriched)) {
        drawCourse(canvas,now,run,pose,!reducedMotion);
        return;
      }
      if (!atlas) {
        const image = new Image();
        atlas = image;
        void import('./art/kenney-oopi.webp?url').then(({default:url}) => { image.src = url; }).catch(() => {});
      }
      const target = pose.lateral ?? pose.lane;
      if (target !== null) {
        lane = reducedMotion ? target : lane + (target - lane) * -Math.expm1(-Math.min(dt,100) / 62);
      }
      drawCourse(canvas,now,run,pose,!reducedMotion,{
        lane, atlas: atlas.complete && atlas.naturalWidth ? atlas : undefined,
      });
    },
  };
}
