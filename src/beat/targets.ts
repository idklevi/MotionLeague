import type {Hand,TargetId} from './types';

/**
 * Six reach positions in body space. The unit is one shoulder width, the origin is the middle of the
 * shoulders, x grows toward the right of the mirrored screen and y grows downward.
 * Every point is within about three quarters of an average arm's length from its own shoulder.
 */
export const targets:Record<TargetId,{hand:Hand;x:number;y:number;key:string;code:string;name:string}> = {
  LH:{hand:'L',x:-1.02,y:-.5,key:'Q',code:'KeyQ',name:'left high'},
  LM:{hand:'L',x:-1.42,y:.24,key:'A',code:'KeyA',name:'left middle'},
  LL:{hand:'L',x:-1.02,y:.98,key:'Z',code:'KeyZ',name:'left low'},
  RH:{hand:'R',x:1.02,y:-.5,key:'P',code:'KeyP',name:'right high'},
  RM:{hand:'R',x:1.42,y:.24,key:'L',code:'KeyL',name:'right middle'},
  RL:{hand:'R',x:1.02,y:.98,key:'M',code:'KeyM',name:'right low'},
};
export const targetIds = Object.keys(targets) as TargetId[];
export const sideTargets:Record<Hand,TargetId[]> = {L:['LH','LM','LL'],R:['RH','RM','RL']};
export const ENTER_RADIUS = .34;
export const EXIT_RADIUS = .44;
export const targetDistance = (a:TargetId,b:TargetId) => Math.hypot(targets[a].x-targets[b].x,targets[a].y-targets[b].y);
