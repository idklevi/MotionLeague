/** Delay before a held key repeats, then the gap between repeats, in milliseconds. */
export const repeats={left:[165,42],right:[165,42],down:[0,38]};

/** Turns held keys and buttons into repeated moves. The newest sideways direction wins. */
export class Repeater {
  held=new Map();
  press(id,action,source,now) {
    if (this.held.has(id)) return false;
    const repeat=repeats[action];
    if (repeat) this.held.set(id,{action,source,at:now+(repeat[0] || repeat[1])});
    return true;
  }
  release(id) {this.held.delete(id);}
  clear() {this.held.clear();}
  /** Moves due by `now`. A slow frame catches up by at most three steps. */
  due(now) {
    const moves=[], held=[...this.held.values()];
    const side=held.findLast(({action})=>action!=='down');
    for (const command of held) {
      if (command.action!=='down' && command!==side) {command.at=now+repeats[command.action][1];continue;}
      for (let step=0;step<3 && now>=command.at;step++) {
        moves.push([command.action,command.source]);
        command.at+=repeats[command.action][1];
      }
      if (now>=command.at) command.at=now+repeats[command.action][1];
    }
    return moves;
  }
}

/** Touch play on the board itself: tap to turn, drag sideways to move, drag down to lower, flick down to drop. */
export class Swipe {
  start(x,y,cell,now) {Object.assign(this,{x,y,cell,now,fromY:y,axis:'',live:true});}
  move(x,y) {
    if (!this.live) return [];
    const moves=[], dx=x-this.x, dy=y-this.y;
    if (!this.axis && Math.max(Math.abs(dx),Math.abs(dy))>this.cell*.55) this.axis=Math.abs(dx)>=Math.abs(dy)?'x':'y';
    if (this.axis==='x') for (;Math.abs(x-this.x)>=this.cell*.85;) {
      const side=Math.sign(x-this.x);
      this.x+=side*this.cell*.85;
      moves.push(side<0?'left':'right');
    }
    if (this.axis==='y') for (;y-this.y>=this.cell;) {this.y+=this.cell;moves.push('down');}
    return moves;
  }
  end(y,now) {
    if (!this.live) return '';
    this.live=false;
    const time=now-this.now, fall=y-this.fromY;
    if (!this.axis) return time<350?'cw':'';
    return this.axis==='y' && fall>this.cell*1.5 && fall/Math.max(1,time)>this.cell/45 ? 'drop' : '';
  }
  cancel() {this.live=false;}
}
