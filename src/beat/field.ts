import {contrast,mix} from './palette';
import type {Point} from './hands';
import type {Resolved,Session} from './session';
import {ENTER_RADIUS,targetIds,targets} from './targets';
import type {Hand,Palette,TargetId} from './types';

export type Cursor = Point & {stale:boolean;inside?:boolean};
type Burst = {x:number;y:number;at:number;hand:Hand;result:Resolved};
type Spark = {x:number;y:number;vx:number;vy:number;at:number;life:number;size:number;color:string;spin:number};
const SPARKS=160, BURSTS=12, TRAIL=14;
const words={perfect:'PERFECT',great:'GREAT',good:'GOOD',miss:'MISS'};
const ease=(t:number)=>1-(1-Math.max(0,Math.min(1,t)))**3;

/**
 * The readable layer above the stage: pads, closing rings, hands and hit feedback on one 2D canvas.
 * Left is a diamond and right is a circle, so hands never depend on colour.
 */
export class Playfield {
  readonly canvas:HTMLCanvasElement;
  private context:CanvasRenderingContext2D;
  private width=1; private height=1; private unit=100; private centre:Point={x:0,y:0};
  private colors:Record<Hand,string>={L:'#ff3d9a',R:'#1deef2'}; private ink='#120c14'; private light='#ffffff';
  private bursts:Burst[]=[]; private sparks:Spark[]=[]; private trails:Record<Hand,(Point&{at:number})[]>={L:[],R:[]};
  private pressed:Partial<Record<TargetId,number>>={};
  reduced=false;
  /** Letters on the pads: keys in keyboard mode, hands otherwise. */
  keys=false;

  constructor(canvas:HTMLCanvasElement) {
    this.canvas=canvas;
    this.context=canvas.getContext('2d')!;
  }
  setPalette(palette:Palette) {
    this.ink='#120c14';
    const visible=(color:string)=>contrast(color,this.ink)<4.6 ? mix(color,'#ffffff',.4) : color, L=visible(palette.primary);
    // Right takes the first palette colour that is bright and clearly different from left. Shape still separates them.
    const R=[palette.secondary,palette.accent,palette.light].find(color=>contrast(color,this.ink)>5.5 && contrast(color,L)>1.4) ?? '#ffffff';
    this.colors={L,R};
    this.light=palette.light;
  }
  resize(width:number,height:number,ratio=Math.min(2,devicePixelRatio || 1)) {
    this.width=width;this.height=height;
    this.canvas.width=Math.round(width*ratio);
    this.canvas.height=Math.round(height*ratio);
    this.context.setTransform(ratio,0,0,ratio,0,0);
    // Room for the widest target plus its ring on each side, and the HUD above.
    this.unit=Math.min(width/3.62,height/3.35,230);
    this.centre={x:width/2,y:height*.535-.24*this.unit};
  }
  place(point:Point):Point {return {x:this.centre.x+point.x*this.unit,y:this.centre.y+point.y*this.unit};}
  get radius() {return ENTER_RADIUS*this.unit;}
  /** Finds the pad under a touch, with a forgiving margin. */
  hitTest(x:number,y:number):TargetId|null {
    let best:TargetId|null=null, distance=this.radius*1.35;
    for (const id of targetIds) {
      const p=this.place(targets[id]), away=Math.hypot(p.x-x,p.y-y);
      if (away<distance) {best=id;distance=away;}
    }
    return best;
  }
  press(id:TargetId,now:number) {this.pressed[id]=now;}
  resolve(result:Resolved,now:number) {
    const p=this.place(targets[result.note.targetId]), hand=result.note.hand;
    this.bursts.push({...p,at:now,hand,result});
    if (this.bursts.length>BURSTS) this.bursts.shift();
    if (this.reduced || result.judgment==='miss') return;
    const count=(result.judgment==='perfect' ? 12 : result.judgment==='great' ? 8 : 5)+Math.min(8,Math.floor(result.combo/12));
    for (let i=0;i<count;i++) {
      const a=i/count*Math.PI*2+(result.combo%7)*.3, speed=this.radius*(3.2+(i%3)*1.1);
      this.sparks.push({x:p.x+Math.cos(a)*this.radius*.8,y:p.y+Math.sin(a)*this.radius*.8,vx:Math.cos(a)*speed,vy:Math.sin(a)*speed,at:now,life:340+(i%4)*60,
        size:this.radius*(.12+(i%3)*.04),color:i%3 ? this.colors[hand] : this.light,spin:a*3});
    }
    if (this.sparks.length>SPARKS) this.sparks.splice(0,this.sparks.length-SPARKS);
  }
  clear() {this.bursts=[];this.sparks=[];this.trails={L:[],R:[]};this.pressed={};this.context.clearRect(0,0,this.width,this.height);}

  private shape(hand:Hand,x:number,y:number,r:number) {
    const c=this.context;
    c.beginPath();
    if (hand==='R') {c.arc(x,y,Math.max(0,r),0,Math.PI*2);return;}
    const d=Math.max(0,r*1.2), k=d*.2;
    c.moveTo(x-k,y-d+k);c.quadraticCurveTo(x,y-d,x+k,y-d+k);
    c.lineTo(x+d-k,y-k);c.quadraticCurveTo(x+d,y,x+d-k,y+k);
    c.lineTo(x+k,y+d-k);c.quadraticCurveTo(x,y+d,x-k,y+d-k);
    c.lineTo(x-d+k,y+k);c.quadraticCurveTo(x-d,y,x-d+k,y-k);
    c.closePath();
  }
  private text(value:string,x:number,y:number,size:number,fill:string,stroke=this.ink,weight=.22) {
    const c=this.context;
    c.font='900 '+size+'px "Arial Black", system-ui, sans-serif';
    c.textAlign='center';c.textBaseline='middle';c.lineJoin='round';
    if (weight) {c.strokeStyle=stroke;c.lineWidth=size*weight;c.strokeText(value,x,y);}
    c.fillStyle=fill;
    c.fillText(value,x,y);
  }

  draw(now:number,songMs:number,{session,pulse=0,cursors,hands,idle=false}:{
    session?:Session;pulse?:number;cursors?:Partial<Record<Hand,Cursor|null>>;hands?:Hand[];idle?:boolean;
  }) {
    const c=this.context, r=this.radius, still=this.reduced;
    c.clearRect(0,0,this.width,this.height);
    c.globalAlpha=1;
    // Resting pads: always in the same place and quiet, so eyes learn them.
    for (const id of targetIds) {
      if (hands && !hands.includes(targets[id].hand)) continue;
      const {hand,key}=targets[id], p=this.place(targets[id]), pressed=this.pressed[id];
      const dip=pressed!==undefined ? Math.max(0,1-(now-pressed)/140) : 0, size=r*(1+(still ? 0 : .035*pulse)-.08*dip);
      this.shape(hand,p.x,p.y,size);
      c.fillStyle='rgba(14,9,18,'+(.66+.2*dip)+')';c.fill();
      c.lineWidth=Math.max(2,r*.075);c.strokeStyle=this.ink;c.stroke();
      c.lineWidth=Math.max(1.5,r*.045);c.globalAlpha=.78+.2*dip;c.strokeStyle=this.colors[hand];c.stroke();
      this.text(this.keys ? key : hand,p.x,p.y,r*.62,this.colors[hand],this.ink,0);
      c.globalAlpha=1;
    }
    if (session && !idle) this.notes(songMs,session);
    this.effects(now);
    if (cursors) for (const hand of ['L','R'] as const) this.cursor(now,hand,cursors[hand] ?? null);
  }

  private notes(songMs:number,session:Session) {
    const c=this.context, r=this.radius, {approachMs,notes}=session.chart;
    const due:{index:number;p:Point;left:number}[]=[];
    for (let i=0;i<notes.length;i++) {
      const left=notes[i].hitTimeMs-songMs;
      if (left>approachMs) break;
      if (left<-260 || session.results[i]) continue;
      due.push({index:i,p:this.place(targets[notes[i].targetId]),left});
    }
    // A bar joins both halves of a double.
    for (const {index,p,left} of due) {
      const note=notes[index], pair=note.pairId && due.find(other=>other.index>index && notes[other.index].pairId===note.pairId);
      if (!pair) continue;
      const seen=ease((approachMs-left)/260);
      c.globalAlpha=.85*seen;
      c.lineCap='round';
      for (const [width,color] of [[r*.34,this.ink],[r*.17,this.light]] as const) {
        c.beginPath();c.moveTo(p.x,p.y);c.lineTo(pair.p.x,pair.p.y);c.lineWidth=width;c.strokeStyle=color;c.stroke();
      }
      c.globalAlpha=1;
    }
    // The next cue for the same hand is hinted by a dotted path, so the eye can travel ahead of the hand.
    for (const hand of ['L','R'] as const) {
      const mine=due.filter(({index})=>notes[index].hand===hand);
      if (mine.length>1 && mine[0].p!==mine[1].p) {
        const a=mine[0].p, b=mine[1].p, length=Math.hypot(b.x-a.x,b.y-a.y);
        if (length>r) {
          c.save();c.globalAlpha=.55;c.setLineDash([r*.05,r*.26]);c.lineCap='round';c.lineWidth=r*.12;c.strokeStyle=this.colors[hand];
          c.beginPath();c.moveTo(a.x+(b.x-a.x)*r*1.15/length,a.y+(b.y-a.y)*r*1.15/length);c.lineTo(b.x-(b.x-a.x)*r*1.15/length,b.y-(b.y-a.y)*r*1.15/length);
          c.stroke();c.restore();
        }
      }
    }
    for (let i=due.length-1;i>=0;i--) {
      const {index,p,left}=due[i], {hand}=notes[index], color=this.colors[hand];
      const progress=1-left/approachMs, seen=ease(progress*5), late=left<0 ? Math.max(0,1+left/240) : 1;
      // Only the next cue for each hand is at full strength.
      const next=!due.slice(0,i).some(other=>notes[other.index].hand===hand);
      c.globalAlpha=seen*late*(next ? 1 : .62);
      // Quiet the stage directly behind an active target.
      const shade=c.createRadialGradient(p.x,p.y,r*.8,p.x,p.y,r*2.1);
      shade.addColorStop(0,'rgba(10,6,14,.55)');shade.addColorStop(1,'rgba(10,6,14,0)');
      c.fillStyle=shade;
      c.beginPath();c.arc(p.x,p.y,r*2.1,0,Math.PI*2);c.fill();
      const size=r*(.55+.45*seen);
      this.shape(hand,p.x+r*.09,p.y+r*.11,size);c.fillStyle=this.ink;c.fill();
      this.shape(hand,p.x,p.y,size);c.fillStyle=color;c.fill();
      c.lineWidth=r*.13;c.strokeStyle=this.ink;c.stroke();
      this.shape(hand,p.x,p.y,size*.72);c.fillStyle=mix(color,'#ffffff',.3);c.fill();
      this.text(this.keys ? targets[notes[index].targetId].key : hand,p.x,p.y+r*.03,r*.86,this.ink,this.ink,0);
      // The ring closes at constant speed and meets the edge exactly on the beat.
      const ring=r*(1+1.5*Math.max(0,left)/approachMs);
      this.shape(hand,p.x,p.y,ring+r*.06);
      c.lineWidth=r*.23;c.strokeStyle=this.ink;c.stroke();
      c.lineWidth=r*.12;c.strokeStyle=left<=90 ? '#ffffff' : this.light;c.stroke();
      c.globalAlpha=1;
    }
  }

  private effects(now:number) {
    const c=this.context, r=this.radius;
    this.bursts=this.bursts.filter(burst=>now-burst.at<620);
    this.sparks=this.sparks.filter(spark=>now-spark.at<spark.life);
    for (const spark of this.sparks) {
      const t=(now-spark.at)/spark.life, out=ease(t);
      c.save();
      c.translate(spark.x+spark.vx*out*.34,spark.y+spark.vy*out*.34+r*.5*t*t);
      c.rotate(spark.spin+t*3);
      c.globalAlpha=1-t*t;
      const size=spark.size*(1-.5*t);
      c.fillStyle=this.ink;c.fillRect(-size*.7,-size*.7,size*1.4,size*1.4);
      c.fillStyle=spark.color;c.fillRect(-size*.5,-size*.5,size,size);
      c.restore();
    }
    for (const {x,y,at,hand,result} of this.bursts) {
      const t=(now-at)/620, miss=result.judgment==='miss', color=this.colors[hand], quick=ease(t*2.4);
      if (miss) {
        c.globalAlpha=(1-t)*.8;
        this.shape(hand,x,y+r*.25*t,r*(.95-.25*t));
        c.lineWidth=r*.1;c.strokeStyle='#a59cab';c.setLineDash([r*.3,r*.2]);c.stroke();c.setLineDash([]);
      } else {
        c.globalAlpha=Math.max(0,1-t*2);
        this.shape(hand,x,y,r*(1.05+.12*(1-quick)));c.fillStyle=result.judgment==='perfect' ? '#ffffff' : mix(color,'#ffffff',.5);c.fill();
        c.globalAlpha=Math.max(0,1-t*1.7);
        const reach=this.reduced ? 1.25 : 1+(result.judgment==='perfect' ? 1.15 : .75)*quick;
        this.shape(hand,x,y,r*reach);
        c.lineWidth=r*.24*(1-t*.8);c.strokeStyle=this.ink;c.stroke();
        c.lineWidth=r*.14*(1-t*.8);c.strokeStyle=color;c.stroke();
      }
      // Labels sit above high pads, below low pads and inside the middle ones, clear of the next cue.
      c.globalAlpha=Math.min(1,(1-t)*2.6);
      const pop=this.reduced ? 1 : 1+.35*(1-ease(t*5)), size=Math.max(13,r*.36)*pop, edge=size*2.6;
      const height=result.note.targetId[1], drift=this.reduced ? 0 : r*.2*ease(t*2);
      const lx=Math.max(edge,Math.min(this.width-edge,height==='M' ? x+(hand==='L' ? 1 : -1)*(r*1.35+size*2.1) : x));
      const ly=height==='H' ? y-r*1.62-drift : height==='L' ? y+r*1.55+drift : y-drift;
      this.text(words[result.judgment],lx,ly,size,miss ? '#d8d1dd' : result.judgment==='perfect' ? '#ffffff' : color);
      if (!miss && result.judgment!=='perfect') this.text(result.deltaMs<0 ? 'EARLY' : 'LATE',lx,ly+size*.95,size*.52,'#ffffff');
      c.globalAlpha=1;
    }
  }

  private cursor(now:number,hand:Hand,cursor:Cursor|null) {
    const c=this.context, trail=this.trails[hand], size=Math.max(15,this.radius*.36);
    if (cursor && !cursor.stale) {
      const p=this.place(cursor), last=trail[trail.length-1];
      if (!last || last.at!==now) trail.push({...p,at:now});
    }
    while (trail.length>TRAIL || trail.length && now-trail[0].at>180) trail.shift();
    if (!cursor) return;
    if (!this.reduced && trail.length>1) for (let i=1;i<trail.length;i++) {
      c.globalAlpha=.6*i/trail.length;
      c.beginPath();c.moveTo(trail[i-1].x,trail[i-1].y);c.lineTo(trail[i].x,trail[i].y);
      c.lineCap='round';c.lineWidth=size*1.1*i/trail.length;c.strokeStyle=this.colors[hand];c.stroke();
    }
    const p=this.place(cursor);
    c.globalAlpha=cursor.stale ? .35 : 1;
    this.shape(hand,p.x,p.y,size);
    c.lineWidth=size*.62;c.strokeStyle=this.ink;c.stroke();
    c.lineWidth=size*.3;c.strokeStyle='#ffffff';c.stroke();
    this.shape(hand,p.x,p.y,size*.42);c.fillStyle=this.colors[hand];c.fill();
    c.globalAlpha=1;
  }
}
