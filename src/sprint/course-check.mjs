// Independent checks for Obstacle Run courses. It reads obstacle boxes only and knows nothing about the generator's
// intended route, so it can also measure the previous generator. Simulated input: this is not evidence of camera play.

export const LANES=[-2.2,0,2.2];
const JUMP_UP=.07, JUMP_DOWN=.71, SLIDE=.75, SWITCH=.25; // Seconds, from the shipped player physics.
const REACH=.35-.2; // Half the runner's depth, less the engine's collision tolerance.

/** Turns engine obstacles into spans of runner distance that a lane is dangerous for. */
export function spans(obstacles){
  return obstacles.map(o=>{
    const kind=o.type==='high_girder'?'high':o.type==='train'||o.type==='block'?'solid':'low';
    const lanes=LANES.flatMap((x,i)=>x+.4>o.minX+.18&&x-.4<o.maxX-.18?[i]:[]);
    let from=-o.maxZ,to=-o.minZ;
    if(o.meet!==undefined){from=o.meet;to=o.meet+(to-from)/(1+o.ratio);}
    return {kind,lanes,from:from-REACH,to:to+REACH,type:o.type};
  }).sort((a,b)=>a.from-b.from);
}

/** Fewest actions that clear the course, or null when no route exists.
 *  settle: least time between two actions. jitter: the action may land any time within this window and must still work. */
export function solve(hazards,speedAt,distance,{settle,jitter,rate=20,lane=1}){
  const dt=1/rate, busy=Math.max(settle,SLIDE+jitter,JUMP_DOWN+jitter), slots=Math.ceil(busy*rate)+1, ready=Math.ceil(settle*rate);
  const size=3*4*slots, NONE=1e6;
  let now=new Int32Array(size).fill(NONE), next=new Int32Array(size);
  const at=(l,type,t)=>(l*4+type)*slots+t;
  now[at(lane,0,slots-1)]=0;
  let d=0,time=0,first=0,firstDead=-1;
  const danger=new Uint8Array(9);
  while(d<distance){
    const v=speedAt(d),step=v*dt;
    danger.fill(0);
    while(first<hazards.length&&hazards[first].to<d)first++;
    for(let i=first;i<hazards.length&&hazards[i].from<d+step+60;i++){
      const h=hazards[i];
      if(h.from<=d+step&&h.to>=d)for(const l of h.lanes)danger[l*3+(h.kind==='solid'?0:h.kind==='low'?1:2)]=1;
    }
    next.fill(NONE);
    let alive=false;
    for(let l=0;l<3;l++)for(let type=0;type<4;type++)for(let t=0;t<slots;t++){
      const cost=now[at(l,type,t)];
      if(cost>=NONE)continue;
      const age=t*dt, settled=t===slots-1;
      // type 0 left, 1 right, 2 jump, 3 slide. While changing lanes both lanes must be safe.
      const moving=!settled&&type<2&&age<SWITCH+jitter, other=type===0?l+1:l-1;
      const air=!settled&&type===2&&age>=JUMP_UP+jitter&&age<=JUMP_DOWN;
      const low=!settled&&type===3&&age>=jitter&&age<=SLIDE;
      const up=!settled&&type===2&&age<=JUMP_DOWN+.07+jitter;
      const hit=k=>danger[k*3]||danger[k*3+1]&&!air||danger[k*3+2]&&(!low||up);
      if(hit(l)||moving&&hit(other))continue;
      alive=true;
      const to=at(l,type,Math.min(t+1,slots-1));
      if(cost<next[to])next[to]=cost;
      // The engine ignores a jump in mid-air. Holding every action until landing is stricter still.
      if(t>=ready&&!(type===2&&!settled&&age<JUMP_DOWN+.07)&&!(type===3&&!settled&&age<SLIDE)){
        if(l>0&&cost+1<next[at(l-1,0,0)])next[at(l-1,0,0)]=cost+1;
        if(l<2&&cost+1<next[at(l+1,1,0)])next[at(l+1,1,0)]=cost+1;
        for(const k of [2,3])if(cost+1<next[at(l,k,0)])next[at(l,k,0)]=cost+1;
      }
    }
    if(!alive){firstDead=d;break;}
    [now,next]=[next,now];d+=step;time+=dt;
  }
  if(firstDead>=0)return {ok:false,at:firstDead,time};
  return {ok:true,actions:Math.min(...now),time};
}

/** Density figures for the part of a course between two times. */
export function measure(hazards,speedAt,fromTime,toTime){
  const place=[];let d=0;
  for(let t=0;t<=toTime+.05;t+=.05){place.push(d);d+=speedAt(d)*.05;}
  const distanceAt=t=>place[Math.min(place.length-1,Math.round(t/.05))];
  const a=distanceAt(fromTime),b=distanceAt(toTime),minutes=(toTime-fromTime)/60;
  const inside=hazards.filter(h=>h.from>=a&&h.from<b);
  let groups=0,edge=a,empty=0,longest=0,gaps=0;
  for(const h of inside){
    const v=speedAt(h.from),gap=(h.from-edge)/v;
    if(gap>.6||!groups)groups++;
    if(gap>0){empty+=gap;gaps++;longest=Math.max(longest,gap);}
    edge=Math.max(edge,h.to);
  }
  let seen=0,samples=0,occupied=0,cells=0;
  for(let t=fromTime;t<toTime;t+=.5){
    const p=distanceAt(t);samples++;
    seen+=hazards.filter(h=>h.to>p&&h.from<p+120).length;
  }
  for(let x=a;x<b;x+=1){cells+=3;const on=new Set();for(const h of inside)if(h.from<=x&&h.to>=x)h.lanes.forEach(l=>on.add(l));occupied+=on.size;}
  return {obstaclesPerMinute:inside.length/minutes,groupsPerMinute:groups/minutes,averageGap:gaps?empty/gaps:toTime-fromTime,longestGap:longest,
    visible:seen/samples,occupancy:occupied/cells*100};
}
