import {expect,it} from 'vitest';
import {Game,hash,modes} from './engine.mjs';
import {rowOrigins} from './render.mjs';
import {Repeater,Swipe} from './controls.mjs';

/** Fixed pseudo-random play in every mode, on narrow boards so rows clear, from several levels. */
function trace() {
  const result={};
  for (const mode of Object.keys(modes)) {
    let seed=77, log='', lines=0;
    const roll=max=>{seed=(Math.imul(seed,1103515245)+12345)>>>0;return Math.floor(seed/4294967296*max);};
    for (let run=0;run<20;run++) {
      const game=new Game({mode,seed:run*97+5,width:run%4===3?10:5});
      game.lines=run%5*6;game.level=1+run%5;
      for (let step=0;step<1500 && game.state==='playing';step++) {
        if (step%7===0) game.action(['left','right','cw','ccw','down','drop','hold','left','right'][roll(9)],step%2===0);
        game.tick(1000/60);
      }
      lines+=game.lines;
      log+=JSON.stringify([game.board,game.score,game.lines,game.level,game.combo,game.placed,game.elapsed.toFixed(2),game.state,game.held,game.queue,game.seed]);
    }
    result[mode]=hash(log)+':'+lines;
  }
  return result;
}
// end trace

it('plays by the same rules as every score already on the leaderboard',()=>{
  // Recorded from the engine at d8e3e2c. A mismatch means scores are no longer comparable and need a new rules version.
  expect(trace()).toEqual({
    classic:'1132274354:247',
    chill:'4118123921:244',
    sprint:'3688600888:246',
    survival:'3785702247:242',
    daily:'1030629254:241',
    practice:'3288375125:243',
    workout:'3376654858:247',
  });
});

it('describes the last lock for the screen without touching the rules',()=>{
  const game=new Game({mode:'survival',seed:3});
  game.board[19].fill(1);game.board[19].fill(0,3,7);game.placed=4;
  game.piece={id:0,x:3,y:18,cells:[[0,1],[1,1],[2,1],[3,1]]};
  expect(game.action('drop')).toBe('clear');
  expect(game.last).toEqual({id:0,cells:[[3,19],[4,19],[5,19],[6,19]],rows:[expect.any(Array)],risen:1});
});

it('knows where each row came from after clears and rising rows',()=>{
  expect(rowOrigins(6,[])).toEqual([0,1,2,3,4,5]);
  // Rows 3 and 5 cleared: rows 0 to 2 fall two places and row 4 falls one.
  expect(rowOrigins(6,[3,5])).toEqual([-2,-1,0,1,2,4]);
  expect(rowOrigins(6,[],1)).toEqual([1,2,3,4,5,6]);
  expect(rowOrigins(6,[5],1)).toEqual([0,1,2,3,4,6]);
});

it('repeats held moves after a delay and lets the newest direction win',()=>{
  const keys=new Repeater();
  expect(keys.press('a','left','keyboard',0)).toBe(true);
  expect(keys.press('a','left','keyboard',5)).toBe(false);
  expect(keys.due(160)).toEqual([]);
  expect(keys.due(166)).toEqual([['left','keyboard']]);
  keys.press('b','right','keyboard',170);
  expect(keys.due(340)).toEqual([['right','keyboard']]);
  keys.release('b');
  expect(keys.due(400).every(([action])=>action==='left')).toBe(true);
  // One very slow frame cannot throw a piece across the board.
  expect(keys.due(5000).length).toBeLessThanOrEqual(3);
  expect(keys.due(5001)).toEqual([]);
  keys.clear();keys.press('c','cw','keyboard',0);
  expect(keys.due(1000)).toEqual([]);
});

it('reads taps, slides, slow pulls and flicks on the board',()=>{
  const cell=28, swipe=new Swipe(), start=()=>swipe.start(100,100,cell,0);
  start();expect(swipe.end(102,90)).toBe('cw');
  start();expect(swipe.end(100,900)).toBe('');
  start();expect(swipe.move(100+cell*2,110)).toEqual(['right','right']);
  expect(swipe.move(98,110)).toEqual(['left','left']);expect(swipe.end(110,200)).toBe('');
  start();expect(swipe.move(104,100+cell*3)).toEqual(['down','down','down']);expect(swipe.end(100+cell*3,900)).toBe('');
  start();swipe.move(100,100+cell*3);expect(swipe.end(100+cell*4,110)).toBe('drop');
  start();swipe.cancel();expect(swipe.move(300,100)).toEqual([]);expect(swipe.end(100,10)).toBe('');
});
