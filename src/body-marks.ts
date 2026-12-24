import type {PoseFrame} from './squat';

type Point = {x:number;y:number};
// Where the camera has found the parts of the body each game watches. A pair is drawn once, halfway between the two.
const watched = {
  squats:[[23,24],[25,26]], jacks:[[15],[16],[27],[28]], pushups:[[11],[12],[15],[16]], arcade:[[11],[12],[15],[16]],
};
const TRAIL=220; // milliseconds

/** Glowing marks with short trails, drawn over the live camera picture. Tracking never reads them. */
export class BodyMarks {
  private context: CanvasRenderingContext2D;
  private groups: number[][];
  private trails: (Point & {time:number})[][];
  private time = -Infinity;

  constructor(private canvas: HTMLCanvasElement, game: keyof typeof watched = 'arcade', private minVisibility=.35) {
    const context = canvas.getContext('2d');
    if (!context) throw Error('Could not open the camera overlay');
    this.context = context;
    this.groups = watched[game];
    this.trails = this.groups.map(()=>[]);
  }

  clear() {
    this.context.clearRect(0,0,this.canvas.width,this.canvas.height);
    this.trails = this.groups.map(()=>[]);
    this.time = -Infinity;
  }

  /** `reached` recolors the marks once the movement has gone far enough. `mirror` is for a canvas that CSS does not flip. */
  draw(frame: PoseFrame, reached=false, mirror=false) {
    const {canvas,context:c} = this;
    if (canvas.width !== frame.width || canvas.height !== frame.height) {
      canvas.width = frame.width;
      canvas.height = frame.height;
      this.clear();
    }
    if (frame.joints.length !== 33) { this.clear(); return; }
    const elapsed = frame.time-this.time, alpha = elapsed>150 ? 1 : -Math.expm1(-elapsed/30);
    this.time = frame.time;
    c.clearRect(0,0,canvas.width,canvas.height);
    const unit = Math.max(1,Math.max(frame.width,frame.height)/640), color = reached ? '#00d4e8' : '#a7d82e';
    c.save();
    c.lineCap = 'round';
    this.groups.forEach((group,index)=>{
      const seen = group.map(joint=>frame.joints[joint]).filter(joint=>joint.visibility>=this.minVisibility), trail = this.trails[index];
      if (!seen.length) { trail.length = 0; return; }
      const middle = (axis:'x'|'y')=>seen.reduce((sum,joint)=>sum+joint[axis],0)/seen.length, last = trail[trail.length-1];
      const x = (mirror ? 1-middle('x') : middle('x'))*frame.width, y = middle('y')*frame.height;
      const at = last && alpha<1 ? {x:last.x+alpha*(x-last.x),y:last.y+alpha*(y-last.y),time:frame.time} : {x,y,time:frame.time};
      if (alpha===1) trail.length = 0;
      trail.push(at);
      while (frame.time-trail[0].time>TRAIL) trail.shift();
      c.strokeStyle = color;
      for (let i=1;i<trail.length;i++) {
        const fresh = 1-(frame.time-trail[i].time)/TRAIL;
        c.globalAlpha = .7*fresh;
        c.lineWidth = (3+13*fresh)*unit;
        c.beginPath();c.moveTo(trail[i-1].x,trail[i-1].y);c.lineTo(trail[i].x,trail[i].y);c.stroke();
      }
      const disc = (radius:number,fill:string,opacity:number)=>{c.globalAlpha=opacity;c.fillStyle=fill;c.beginPath();c.arc(at.x,at.y,radius*unit,0,Math.PI*2);c.fill();};
      disc(21,color,.28);disc(13,'#18151b',1);disc(10,color,1);disc(4.5,'#fff9ed',1);
    });
    c.restore();
  }
}
