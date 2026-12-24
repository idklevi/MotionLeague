// Large fairness run: node scripts/check-obstacle-courses.mjs <mode> [first seed] [last seed]
// Generates a 3 km course per seed and proves that a route exists within the mode's own movement limits.
// Simulation only. It is not evidence that a camera player can do it.
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {LANES, spans, solve} from '../src/sprint/course-check.mjs';

const [mode='motion',first='1',last='1000']=process.argv.slice(2), window={};
window.window=window;
vm.runInContext(readFileSync(new URL('../public/sprint/js/course.js',import.meta.url),'utf8'),vm.createContext(window));
const {Course}=window, zones=Object.keys(Course.SKINS), distance=3000, blocked=[];
let obstacles=0, actions=0, minutes=0, vertical=0, count=0;
for(let seed=Number(first);seed<=Number(last);seed++){
  const course=new Course({mode,seed,zoneAt:at=>zones[Math.floor(at/180+seed)%zones.length]}), list=[];
  while(course.end<distance+120){
    const pattern=course.next();
    list.push(...pattern.obstacles);
    vertical+=pattern.route.filter(step=>step.at<distance&&/jump|duck/.test(step.action)).length;
  }
  const boxes=list.map(o=>{const half=o.kind==='l'?.95:1;return {type:{l:'low_barrier',h:'high_girder',b:'block'}[o.kind]??'train',
    minX:LANES[o.lane]-half,maxX:LANES[o.lane]+half,maxZ:-o.at,minZ:-(o.at+o.length),...(o.kind==='x'?{meet:o.at,ratio:.6}:{})};});
  const result=solve(spans(boxes),at=>course.speedAt(at),distance,course.config);
  count++;obstacles+=list.length;
  if(result.ok){actions+=result.actions;minutes+=result.time/60;}else blocked.push({seed,at:Math.round(result.at)});
}
console.log(JSON.stringify({mode,courses:count,obstacles,blocked,requiredActionsPerMinute:+(actions/minutes).toFixed(1),forcedJumpsAndDucksPerMinute:+(vertical/minutes).toFixed(1)}));
if(blocked.length)process.exitCode=1;
