import {TACTICAL_RULES} from './tactical';
import {RAPID_RULES, type Lane, type ObstacleRun} from './obstacle-run';

export type StagePose = {lane: Lane | null; duck: boolean};
const ink = '#18151b', pink = '#f50092', cyan = '#00d4e8', yellow = '#ffd900', lime = '#a7d82e';

export function drawCourse(canvas: HTMLCanvasElement, now: number, run: ObstacleRun | null,
  pose: StagePose, motion: boolean) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width, h = canvas.height;
  const elapsed = run ? now - run.start : 0;
  const laneX = (lane: number, depth: number) => w / 2 + lane * w * (.053 + depth * .208);
  const floorY = (depth: number) => h * (.29 + depth * .58);
  ctx.fillStyle = '#30205b';
  ctx.fillRect(0, 0, w, h);
  function polygon(points: number[][], fill: string, edge?: string, width = 2) {
    ctx!.beginPath();
    points.forEach(([x, y], i) => i ? ctx!.lineTo(x, y) : ctx!.moveTo(x, y));
    ctx!.closePath();
    ctx!.fillStyle = fill;
    ctx!.fill();
    if (edge) { ctx!.strokeStyle = edge; ctx!.lineWidth = width; ctx!.stroke(); }
  }
  for (let x = 0; x < 16; x++) {
    const width = w / 16;
    const top = h * (.11 + ((x * 37) % 15) / 100);
    ctx.fillStyle = x % 3 ? '#261744' : run?.profile.id === RAPID_RULES ? '#00675b' : '#443077';
    ctx.fillRect(x * width, top, width - 3, h * .29 - top);
    ctx.fillStyle = x % 2 ? pink : cyan;
    ctx.fillRect(x * width + width * .25, top + h * .02, width * .17, 2);
  }
  for (const lane of [-1, 0, 1]) {
    polygon([[laneX(lane-.5,0),floorY(0)],[laneX(lane+.5,0),floorY(0)],
      [laneX(lane+.5,1.2),floorY(1.2)],[laneX(lane-.5,1.2),floorY(1.2)]],
    lane === 0 ? '#58418e' : '#49347b', '#a491da', 2);
  }
  for (let line = 0; line < 10; line++) {
    const depth = ((line / 10 + (motion && run && elapsed >= 0 ? elapsed / 1400 : 0)) % 1) ** 2;
    ctx.beginPath(); ctx.moveTo(laneX(-1.5, depth), floorY(depth)); ctx.lineTo(laneX(1.5, depth), floorY(depth));
    ctx.strokeStyle = '#7663aa'; ctx.lineWidth = 1; ctx.stroke();
  }
  const slot = run?.next;
  const cue = slot && elapsed >= slot.cue && elapsed < slot.impact;
  const upcoming = run ? run.profile.course.slice(run.results.length).map(slot => run.slotAt(slot.id) ?? slot).filter(x => (run.profile.id === TACTICAL_RULES ? elapsed >= x.cue : x.impact - elapsed <= 1900) && x.impact > elapsed) : [];
  for (const item of upcoming.reverse()) {
    const depth = motion ? Math.max(0, 1 - (item.impact - elapsed) / 1900) ** 1.25 : .64;
    const y = floorY(depth);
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
        polygon([[x-width/2,bottom],[x+width/2,bottom],[x+width/2,bottom-height],[x-width/2,bottom-height]], pink, ink, 3);
        polygon([[x-width/2,bottom-height],[x+width/2,bottom-height],[x+width*.62,bottom-height*1.16],[x-width*.38,bottom-height*1.16]], '#ff8bd0', ink, 2);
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
  if (pose.lane !== null) {
    const x = laneX(pose.lane, 1), y = h*.92, size = Math.min(w*.055,h*.1);
    const head = y - size * (pose.duck ? .75 : 1.55);
    ctx.fillStyle = '#18151b88';
    ctx.beginPath(); ctx.ellipse(x, y, size, size*.24, 0, 0, Math.PI*2); ctx.fill();
    ctx.lineWidth = Math.max(3, size * .15); ctx.strokeStyle = ink;
    ctx.fillStyle = yellow;
    ctx.beginPath(); ctx.roundRect(x-size*.58, head, size*1.16, pose.duck ? size*.66 : size*1.45, size*.25);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = cyan;
    ctx.fillRect(x-size*.45, head+size*.22, size*.9, size*.24);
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
