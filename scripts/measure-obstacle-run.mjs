// Measures obstacle density in the real game scripts, without a browser. Usage:
//   node scripts/measure-obstacle-run.mjs [folder containing public/sprint] [seeds]
// Point it at an older checkout to get comparable "before" figures. Simulation only: no camera or player is involved.
import {boot, passing} from '../src/sprint/engine-fixture.mjs';
import {measure, solve} from '../src/sprint/course-check.mjs';

const root=(process.argv[2]??'.').replace(/\/$/,'')+'/public/sprint/', seeds=Number(process.argv[3]??12);
const game=await boot(false,root), {Course}=game.sandbox;
const old={keyboard:[13,38,.4],touch:[13,38,.4],motion:[11,20,.4],'low-impact':[11,20,.4]};
const limits={keyboard:[.3,.08],touch:[.38,.14],motion:[1.5,.4],'low-impact':[2,.5]};
const windows={starting:[0,30],intermediate:[45,75],advanced:[120,150]}, report={};
for(const mode of Object.keys(limits)){
  const [low,high,ramp]=Course?[...Course.MODES[mode].speed,Course.MODES[mode].ramp]:old[mode];
  const speedAt=d=>Math.min(high,low+d/100*ramp), sums={}, [settle,jitter]=limits[mode];
  let blocked=0,strict=0,actions=0,minutes=0;
  for(let seed=1;seed<=seeds;seed++){
    let s=seed*2654435761>>>0||1;
    game.setRandom(()=>{s^=s<<13;s>>>=0;s^=s>>>17;s^=s<<5;s>>>=0;return s/4294967296;});
    game.collectibles.clear();
    const {hazards,distance}=passing(game,speedAt,151,()=>{game.world.mode=mode;game.world.seed=seed;game.world.bodyControls=mode==='motion'||mode==='low-impact';});
    const quick=solve(hazards,speedAt,distance-60,{settle:.2,jitter:0}), route=solve(hazards,speedAt,distance-60,{settle,jitter});
    if(!quick.ok)blocked++;
    if(route.ok){actions+=route.actions;minutes+=route.time/60;}else strict++;
    for(const [name,[a,b]] of Object.entries(windows))for(const [key,value] of Object.entries(measure(hazards,speedAt,a,b)))((sums[name]??={})[key]??=[]).push(value);
  }
  report[mode]={seeds,impossible:blocked,failsModeLimits:strict,requiredActionsPerMinute:minutes?+(actions/minutes).toFixed(1):null,
    ...Object.fromEntries(Object.entries(sums).map(([name,row])=>[name,Object.fromEntries(Object.entries(row).map(([key,list])=>[key,+(list.reduce((x,y)=>x+y)/list.length).toFixed(1)]))]))};
}
console.log(JSON.stringify(report,null,1));
process.exit(0);
