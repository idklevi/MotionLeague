import {avatarTransform, projectTrack} from './runner-perspective';
import {TACTICAL_RULES} from './tactical';
import {RAPID_RULES, type Lane, type ObstacleRun} from './obstacle-run';

type Art = {lane: number; atlas?: HTMLImageElement};
export type StagePose = {lane: Lane | null; lateral?: number; duck: boolean};
// Bottom opaque row of each baked 160-pixel animation frame.
const footRows = [[137,137,137,137,137,137,137,137],[138,123,111,124,137,124,111,123],[142,142,142,142,142,142,142,142]];
const ink = '#18151b', pink = '#f50092', cyan = '#00d4e8', yellow = '#ffd900', lime = '#a7d82e';

export function drawCourse(canvas: HTMLCanvasElement, now: number, run: ObstacleRun | null,
  pose: StagePose, motion: boolean, art?: Art) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width, h = canvas.height;
  const elapsed = run ? now - run.start : 0;
  const rapid = run?.profile.id === RAPID_RULES;
  const screenDepth = (depth: number) => 1 / (.19 + depth * .81);
  const laneX = (lane: number, depth: number) => art ?
    projectTrack(lane*.52,screenDepth(depth),w,h).x : w / 2 + lane * w * (.053 + depth * .208);
  const floorY = (depth: number) => art ?
    projectTrack(0,screenDepth(depth),w,h).y : h * (.29 + depth * .58);
  ctx.fillStyle = art ? (rapid ? '#102a31' : '#20123a') : '#30205b';
  ctx.fillRect(0, 0, w, h);
  function polygon(points: number[][], fill: string, edge?: string, width = 2) {
    ctx!.beginPath();
    points.forEach(([x, y], i) => i ? ctx!.lineTo(x, y) : ctx!.moveTo(x, y));
    ctx!.closePath();
    ctx!.fillStyle = fill;
    ctx!.fill();
    if (edge) { ctx!.strokeStyle = edge; ctx!.lineWidth = width; ctx!.stroke(); }
  }
  if (art && rapid) {
    for (let i = 1; i < 6; i++) {
      ctx.strokeStyle = i%2 ? '#14535b' : '#1a7178';
      ctx.lineWidth = 2;
      ctx.strokeRect(w*i*.065,h*i*.024,w*(1-i*.13),h*.46-i*h*.024);
    }
  } else {
    if (art) {
      ctx.fillStyle='#f50092';
      ctx.beginPath(); ctx.arc(w*.5,h*.23,h*.15,0,Math.PI*2); ctx.fill();
      for(let i=0;i<6;i++){
        ctx.fillStyle='#20123a';
        ctx.fillRect(w*.5-h*.15,h*(.25+i*.02),h*.3,h*.005*(i+1));
      }
    }
    for (let x = 0; x < 16; x++) {
      const width = w / 16;
      const top = h * (.11 + ((x * 37) % 15) / 100);
      const height = h * (art ? .425 : .29) - top;
      if (art && x>=6 && x<=9) continue;
      ctx.fillStyle = x % 3 ? '#261744' : '#443077';
      ctx.fillRect(x * width, top, width - 3, height);
      ctx.fillStyle = x % 2 ? pink : cyan;
      for(let row=0;row<(art?4:1);row++)
        ctx.fillRect(x * width + width * .25, top + h * (.02+row*.034), width * .17, 2);
    }
  }
  for (const lane of [-1, 0, 1]) {
    polygon([[laneX(lane-.5,0),floorY(0)],[laneX(lane+.5,0),floorY(0)],
      [laneX(lane+.5,1.2),floorY(1.2)],[laneX(lane-.5,1.2),floorY(1.2)]],
    art && rapid ? (lane === 0 ? '#184f56' : '#113d46') : lane === 0 ? '#58418e' : '#49347b', art && rapid ? cyan : '#a491da', 2);
  }
  for (let line = 0; line < 10; line++) {
    const depth = ((line / 10 + (motion && run && elapsed >= 0 ? elapsed / (rapid ? 850 : 1400) : 0)) % 1) ** 2;
    ctx.beginPath(); ctx.moveTo(laneX(-1.5, depth), floorY(depth)); ctx.lineTo(laneX(1.5, depth), floorY(depth));
    ctx.strokeStyle = art && rapid ? '#34848d' : '#7663aa'; ctx.lineWidth = 1; ctx.stroke();
  }
  const slot = run?.next;
  const cue = slot && elapsed >= slot.cue && elapsed < slot.impact;
  const upcoming = run ? run.profile.course.slice(run.results.length).map(slot => run.slotAt(slot.id) ?? slot).filter(x => (run.profile.id === TACTICAL_RULES ? elapsed >= x.cue : x.impact - elapsed <= 1900) && x.impact > elapsed) : [];
  for (const item of upcoming.reverse()) {
    const depth = motion ? Math.max(0, 1 - (item.impact - elapsed) / 1900) ** 1.25 : .64;
    const y = floorY(depth);
    const incoming = !!art && run?.profile.id === TACTICAL_RULES && item.id === slot?.id && run.hasReplacement(item.id);
    const hazard = incoming ? '#ff8f3d' : art && rapid ? '#ffd900' : pink;
    const width = w * (.045 + depth * .105);
    const height = width * .52;
    for (const lane of [-1, 0, 1]) {
      const x = laneX(lane, depth);
      if (item.action === 'step' && lane === item.lane) {
        polygon([[x-width/2,y],[x+width/2,y],[x+width*.42,y-height*.58],[x-width*.42,y-height*.58]], '#54743c', lime, 3);
        ctx.fillStyle = yellow;
        ctx.font = '900 ' + Math.max(14, width*.31) + 'px system-ui';
        ctx.textAlign = 'center'; ctx.fillText(lane === -1 ? '←' : lane === 1 ? '→' : '↑', x, y-5);
      } else if (item.action === 'step' || lane === item.lane) {
        const bottom = item.action === 'duck' ? y - height*.92 : y;
        if (art?.atlas && !rapid && item.action === 'step') {
          // Two baked versions of Kenney's crate retain the ordinary/incoming palette.
          ctx.drawImage(art.atlas,(incoming ? 160 : 0)+28,509,104,102,
            x-width*.5,bottom-height*1.42,width,height*1.42);
          ctx.fillStyle = hazard;
          ctx.fillRect(x-width*.17,bottom-height*.61,width*.34,height*.5);
        } else {
          polygon([[x-width/2,bottom],[x+width/2,bottom],[x+width/2,bottom-height],[x-width/2,bottom-height]], hazard, ink, 3);
          polygon([[x-width/2,bottom-height],[x+width/2,bottom-height],[x+width*.62,bottom-height*1.16],[x-width*.38,bottom-height*1.16]], '#ff8bd0', ink, 2);
        }
        ctx.fillStyle = ink; ctx.textAlign = 'center';
        ctx.font = '900 ' + Math.max(12, width*.28) + 'px system-ui';
        ctx.fillText(item.action === 'duck' ? '↓' : '×', x, bottom-height*.23);
      }
    }
  }
  if (cue) {
    const x = laneX(slot.lane, 1);
    polygon([[x-w*.105,h*.91],[x+w*.105,h*.91],[x+w*.09,h*.82],[x-w*.09,h*.82]],
      '#30205b', lime, 4);
  }
  if (pose.lane !== null || (art && pose.lateral !== undefined)) {
    const x = laneX(art?.lane ?? pose.lane ?? 0, 1), y = h*.92, size = Math.min(w*.055,h*.1);
    const head = y - size * (pose.duck ? .75 : 1.55);
    ctx.fillStyle = '#18151b88';
    ctx.beginPath(); ctx.ellipse(x, y, size, size*.24, 0, 0, Math.PI*2); ctx.fill();
    if (art?.atlas) {
      const sprite = Math.min(h*.48,w*.36);
      const phase = pose.duck ? 2 : elapsed>=0 ? 1 : 0;
      const frame = motion ? (phase===2 ? 3 : Math.floor(now/(phase===1?65:140))%8) : 0;
      const squash = pose.duck ? .89 : 1;
      const padding = 1 - footRows[phase][frame]/160;
      const transform = avatarTransform(x,y+sprite*squash*padding,sprite,squash);
      ctx.drawImage(art.atlas,frame*160,phase*160,160,160,transform.x-sprite/2,transform.y,sprite,sprite*transform.scaleY);
    } else {
      ctx.lineWidth = Math.max(3, size * .15); ctx.strokeStyle = ink;
      ctx.fillStyle = yellow;
      ctx.beginPath(); ctx.roundRect(x-size*.58, head, size*1.16, pose.duck ? size*.66 : size*1.45, size*.25);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = cyan;
      ctx.fillRect(x-size*.45, head+size*.22, size*.9, size*.24);
    }
  }
  const result = run?.results.at(-1);
  if (result && !result.success && elapsed - result.slot.impact < 640) {
    ctx.fillStyle = '#ff8bd0';
    ctx.textAlign = 'center'; ctx.font = '900 ' + Math.min(w*.09, h*.18) + 'px system-ui';
    ctx.strokeStyle = ink; ctx.lineWidth = 5;
    const label = 'MISS';
    ctx.strokeText(label,w/2,h*.27); ctx.fillText(label,w/2,h*.27);
  }
}
