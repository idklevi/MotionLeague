import {shapes} from './engine.mjs';

// Fill, light edge and dark edge for each block, from the MotionLeague palette. Index 8 is a risen row.
const palette=[null,['#00d4e8','#8ff3fb','#0093b8'],['#ffd900','#fff29a','#d99a00'],['#a855ff','#d9b3ff','#7318d6'],['#a7d82e','#dcf79a','#6f9e0c'],
  ['#ff3fae','#ffb0dd','#c4006f'],['#4c86ff','#b0caff','#1f4fd1'],['#ff8a1f','#ffc98f','#cc5800'],['#8f86a3','#bdb6cc','#635a78']];
const INK='#18151b', WELL=['#1d1730','#221b38'];
const CLEAR_MS=300, LOCK_MS=170, TRAIL_MS=190, SHAKE_MS=130;
const clamp=t=>Math.max(0,Math.min(1,t));

function tile(ctx,x,y,s,id) {
  const [fill,light,dark]=palette[id], edge=Math.max(1,s*.065), bevel=Math.max(1,s*.13);
  ctx.fillStyle=INK;ctx.fillRect(x,y,s,s);
  const a=x+edge,b=y+edge,w=s-edge*2;
  ctx.fillStyle=fill;ctx.fillRect(a,b,w,w);
  ctx.fillStyle=dark;ctx.fillRect(a,b+w-bevel,w,bevel);
  ctx.fillStyle=light;ctx.fillRect(a,b,w,bevel*.8);ctx.fillRect(a,b,bevel*.8,w-bevel);
  if (id===8) {
    ctx.strokeStyle=dark;ctx.lineWidth=bevel;
    ctx.beginPath();ctx.moveTo(a+w*.32,b+w*.68);ctx.lineTo(a+w*.68,b+w*.32);ctx.stroke();
  }
}
/** Strokes only the outside of a shape, so the landing spot reads as one outline. */
function outline(ctx,cells,ox,oy,u,width) {
  const has=(x,y)=>cells.some(cell=>cell[0]===x&&cell[1]===y), i=width/2;
  ctx.lineWidth=width;ctx.lineCap='square';ctx.beginPath();
  for (const [x,y] of cells) {
    const l=(x+ox)*u+i,t=(y+oy)*u+i,r=(x+ox+1)*u-i,b=(y+oy+1)*u-i;
    if (!has(x,y-1)) {ctx.moveTo(l,t);ctx.lineTo(r,t);}
    if (!has(x,y+1)) {ctx.moveTo(l,b);ctx.lineTo(r,b);}
    if (!has(x-1,y)) {ctx.moveTo(l,t);ctx.lineTo(l,b);}
    if (!has(x+1,y)) {ctx.moveTo(r,t);ctx.lineTo(r,b);}
  }
  ctx.stroke();
}

/**
 * Where each settled row was before the last lock, so rows can fall into place after a clear.
 * Returns the old row number for every current row.
 */
export function rowOrigins(height,cleared,risen=0) {
  const kept=[];
  for (let row=0;row<height;row++) if (!cleared.includes(row)) kept.push(row);
  const origins=[...cleared.map((_,index)=>index-cleared.length),...kept];
  return [...origins.slice(risen),...Array.from({length:risen},(_,index)=>height+index)];
}

export function renderer(canvas) {
  const ctx=canvas.getContext('2d');
  let clear,lock,trail,shakeAt=-Infinity,slide=0,slideAt=0,bits=[],until=0;
  const extend=(now,ms)=>{until=Math.max(until,now+ms);};
  return {
    reset() {clear=lock=trail=undefined;shakeAt=-Infinity;slide=0;bits=[];until=0;},
    busy:now=>now<until,
    /** Eases a sideways step so the eye can follow it. The rules have already moved the piece. */
    moved(dx,now) {slide=slide*Math.exp(-(now-slideAt)/26)-dx;slideAt=now;extend(now,140);},
    /** `from` is the piece as it was before a drop. */
    locked(last,cleared,from,now,reduced) {
      lock={cells:last.cells,cleared,at:now};extend(now,LOCK_MS);
      slide=0;
      if (cleared.length || last.risen) {
        clear={rows:cleared.map((y,i)=>({y,cells:last.rows[i]})),at:now,risen:last.risen};
        extend(now,CLEAR_MS);
      }
      if (reduced) return;
      if (from) {
        const tops=new Map(),fall=last.cells[0][1]-from.cells[0][1]-from.y;
        for (const [x,y] of last.cells) tops.set(x,Math.min(tops.get(x)??Infinity,y));
        if (fall>1) {trail={id:last.id+1,tops,fall,at:now};shakeAt=now;extend(now,TRAIL_MS);}
      }
      for (const {y,cells} of clear?.at===now ? clear.rows : []) cells.forEach((id,x)=>{
        for (let i=0;i<2;i++) bits.push({x:x+.5,y:y+.5,vx:(Math.random()-.5)*11,vy:-Math.random()*9-1,size:.14+Math.random()*.2,id,at:now});
      });
      if (cleared.length) extend(now,620);
    },
    /** `over` runs from 0 to 1 as the board fills after a loss. */
    draw(game,now,{reduced=false,over=0}={}) {
      const {width,height}=game, w=Math.max(80,Math.round(canvas.clientWidth*(devicePixelRatio||1))), h=Math.round(w*height/width);
      if (canvas.width!==w || canvas.height!==h) {canvas.width=w;canvas.height=h;}
      const u=w/width, px=v=>Math.round(v*u);
      const block=(x,y,id)=>{if (y>-1) tile(ctx,px(x),px(y),px(x+1)-px(x),id);};
      ctx.setTransform(1,0,0,1,0,0);
      for (let x=0;x<width;x++) {ctx.fillStyle=WELL[x%2];ctx.fillRect(px(x),0,px(x+1)-px(x),h);}
      ctx.fillStyle='#ffffff0d';
      for (let y=1;y<height;y++) ctx.fillRect(0,px(y),w,Math.max(1,u*.03));
      const shake=1-(now-shakeAt)/SHAKE_MS;
      if (shake>0 && !reduced) ctx.translate(0,Math.round(Math.sin(shake*Math.PI)*u*.12));

      const t=clear ? (now-clear.at)/CLEAR_MS : 1;
      const origins=t<1 ? rowOrigins(height,clear.rows.map(row=>row.y),clear.risen) : null;
      const settle=reduced ? (t<.5?0:1) : clamp((t-.45)/.55)**2;
      game.board.forEach((row,y)=>{
        const at=origins ? origins[y]+(y-origins[y])*settle : y;
        row.forEach((id,x)=>{if (id) block(x,at,id);});
      });
      if (t<1) for (const {y,cells} of clear.rows) {
        // The row lights up once, then opens from the middle.
        const open=reduced ? 0 : clamp((t-.12)/.5)*width/2;
        if (reduced && t>=.5) break;
        cells.forEach((id,x)=>{
          if (Math.abs(x+.5-width/2)<open) return;
          ctx.fillStyle=t<.3||reduced?'#fff9ed':palette[id][1];
          ctx.fillRect(px(x),px(y)+u*.08,px(x+1)-px(x),u*.84);
        });
      }

      if (game.state==='playing') {
        const {piece}=game,[fill]=palette[piece.id+1],ghost=game.ghost();
        const columns=new Map();
        for (const [x,y] of piece.cells) columns.set(x,Math.max(columns.get(x)??-9,y));
        if (ghost.y>piece.y) {
          ctx.globalAlpha=.09;ctx.fillStyle=fill;
          for (const [x,bottom] of columns) {
            const land=Math.min(...ghost.cells.filter(cell=>cell[0]===x).map(cell=>cell[1]))+ghost.y, top=bottom+piece.y+1;
            if (land>top) ctx.fillRect(px(x+piece.x),px(top),px(x+piece.x+1)-px(x+piece.x),px(land)-px(top));
          }
          ctx.globalAlpha=.24;ctx.fillStyle=fill;
          for (const [x,y] of ghost.cells) ctx.fillRect(px(x+ghost.x),px(y+ghost.y),px(1),px(1));
          ctx.globalAlpha=1;ctx.strokeStyle=fill;
          outline(ctx,ghost.cells,ghost.x,ghost.y,u,Math.max(2,u*.1));
        }
        const shift=reduced?0:slide*Math.exp(-(now-slideAt)/26);
        for (const [x,y] of piece.cells) block(x+piece.x+(Math.abs(shift)<.03?0:shift),y+piece.y,piece.id+1);
      }
      if (trail && now-trail.at<TRAIL_MS) {
        const fade=1-(now-trail.at)/TRAIL_MS;
        ctx.fillStyle=palette[trail.id][1];ctx.globalAlpha=.42*fade;
        for (const [x,y] of trail.tops) {const tall=Math.min(trail.fall,y)*fade;ctx.fillRect(px(x)+u*.12,px(y-tall),u*.76,px(tall));}
        ctx.globalAlpha=1;
      }
      if (lock && now-lock.at<LOCK_MS && !lock.cleared.length && !clear?.risen) {
        ctx.fillStyle='#fff9ed';ctx.globalAlpha=.7*(1-(now-lock.at)/LOCK_MS);
        for (const [x,y] of lock.cells) if (y>=0) ctx.fillRect(px(x),px(y),px(1),px(1));
        ctx.globalAlpha=1;
      }
      bits=reduced ? [] : bits.filter(bit=>now-bit.at<600);
      for (const bit of bits) {
        const s=(now-bit.at)/1000, size=bit.size*(1-s/.62);
        ctx.fillStyle=palette[bit.id][0];
        ctx.fillRect(px(bit.x+bit.vx*s),px(bit.y+bit.vy*s+17*s*s),size*u,size*u);
      }
      if (over>0) for (let y=height-1;y>=height-Math.round(height*over);y--) for (let x=0;x<width;x++) if (game.board[y][x]) block(x,y,8);
      if (t>=1) clear=undefined;
    }
  };
}

/** Draws one piece centred in a small panel. */
export function preview(canvas,id) {
  const ctx=canvas.getContext('2d'), w=Math.round((canvas.clientWidth||90)*(devicePixelRatio||1)), h=Math.round(w*.56);
  if (canvas.width!==w || canvas.height!==h) {canvas.width=w;canvas.height=h;}
  ctx.clearRect(0,0,w,h);
  if (id == null) return;
  const cells=shapes[id], xs=cells.map(c=>c[0]), ys=cells.map(c=>c[1]), left=Math.min(...xs), top=Math.min(...ys);
  const s=Math.floor(Math.min(w/4.2,h/2.2)), x0=(w-(Math.max(...xs)-left+1)*s)/2, y0=(h-(Math.max(...ys)-top+1)*s)/2;
  for (const [x,y] of cells) tile(ctx,Math.round(x0+(x-left)*s),Math.round(y0+(y-top)*s),s,id+1);
}
