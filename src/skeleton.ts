import {DrawingUtils, PoseLandmarker} from '@mediapipe/tasks-vision';
import type {PoseFrame} from './squat';

export class SkeletonPreview {
  private context: CanvasRenderingContext2D;
  private drawing: DrawingUtils;
  private points: (PoseFrame['joints'][number] & {z: number})[] = [];
  private time = -Infinity;

  constructor(private canvas: HTMLCanvasElement, private minVisibility=0) {
    const context = canvas.getContext('2d');
    if (!context) throw Error('Could not open skeleton canvas');
    this.context = context;
    this.drawing = new DrawingUtils(context);
  }

  clear() {
    this.context.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.points = [];
    this.time = -Infinity;
  }

  /** `reached` recolors the body once the movement has gone far enough. */
  draw(frame: PoseFrame, reached=false) {
    const {canvas, context} = this;
    if (canvas.width !== frame.width || canvas.height !== frame.height) {
      canvas.width = frame.width;
      canvas.height = frame.height;
      this.clear();
    }
    if (frame.joints.length !== 33) { this.clear(); return; }
    const elapsed = frame.time - this.time;
    const alpha = elapsed > 150 ? 1 : -Math.expm1(-elapsed / 30);
    this.points = frame.joints.map((joint, index) => {
      const old = this.points[index];
      return {...joint, z: 0,
        x: old ? old.x + alpha * (joint.x - old.x) : joint.x,
        y: old ? old.y + alpha * (joint.y - old.y) : joint.y};
    });
    this.time = frame.time;
    const points = this.points;
    context.clearRect(0, 0, canvas.width, canvas.height);
    // Body joints only: face landmarks add clutter without helping anyone position themselves.
    const visible=(index:number)=>index>10 && points[index].visibility>=this.minVisibility;
    const connections=PoseLandmarker.POSE_CONNECTIONS.filter(({start,end})=>visible(start)&&visible(end));
    const unit=Math.max(1,Math.max(frame.width,frame.height)/640);
    this.drawing.drawConnectors(points, connections, {color: '#18151b', lineWidth: 9*unit});
    this.drawing.drawConnectors(points, connections, {color: reached ? '#00d4e8' : '#a7d82e', lineWidth: 5*unit});
    this.drawing.drawLandmarks(points.filter((_,index)=>visible(index)&&(index<17||index>22&&index<29)),
      {color: '#18151b', fillColor: '#ffd900', lineWidth: 2*unit, radius: 5*unit});
  }
}
