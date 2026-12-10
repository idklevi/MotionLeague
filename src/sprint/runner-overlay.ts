import {drawSkeleton} from './irlsurfer/draw-skeleton';
import {OneEuroFilter2D} from './irlsurfer/filters';
import type {PoseFrame} from '../squat';

const DRAWN=[11,12,13,14,15,16,23,24];

export class RunnerOverlay {
  private context:CanvasRenderingContext2D;
  private filters=DRAWN.map(()=>new OneEuroFilter2D(7,1));
  private lastTime=-Infinity;

  constructor(private canvas:HTMLCanvasElement){
    const context=canvas.getContext('2d');
    if(!context)throw Error('Skeleton preview unavailable');
    this.context=context;
  }

  clear(){
    if(this.lastTime===-Infinity)return;
    this.context.clearRect(0,0,this.canvas.width,this.canvas.height);
    this.lastTime=-Infinity;
    this.filters.forEach(filter=>filter.reset());
  }

  draw(frame:PoseFrame){
    if(!(frame.width>0&&frame.height>0)||!frame.joints.length){this.clear();return;}
    if(this.canvas.width!==frame.width||this.canvas.height!==frame.height){
      this.clear();
      this.canvas.width=frame.width;
      this.canvas.height=frame.height;
    }
    if(frame.time-this.lastTime>180)this.clear();
    this.lastTime=frame.time;
    const points=frame.joints.slice();
    DRAWN.forEach((joint,i)=>{
      const point=points[joint];
      if(point&&point.visibility>=.4)points[joint]={...point,...this.filters[i].filterLandmark(point,frame.time/1000),visibility:point.visibility};
      else this.filters[i].reset();
    });
    this.context.clearRect(0,0,frame.width,frame.height);
    drawSkeleton(this.context,points,frame.width,frame.height);
  }
}
