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

  draw(frame: PoseFrame) {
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
    const visible=(index:number)=>points[index].visibility>=this.minVisibility;
    const connections=this.minVisibility
      ? PoseLandmarker.POSE_CONNECTIONS.filter(({start,end})=>visible(start)&&visible(end))
      : PoseLandmarker.POSE_CONNECTIONS;
    this.drawing.drawConnectors(points, connections, {color: '#00ffdc', lineWidth: 3});
    this.drawing.drawLandmarks(this.minVisibility?points.filter((_,index)=>visible(index)):points, {color: '#18151b', fillColor: '#ffff00', lineWidth: 1, radius: 3});
  }
}
