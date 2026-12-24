import {Camera} from '../camera';
import type {PoseFrame} from '../squat';
import {BeatAudio} from './audio';
import {beatGrid} from './chart';
import {Playfield,type Cursor} from './field';
import {COMFORT,Calibrator,HandTracker,readBody,type Body,type CalibrationState} from './hands';
import {paletteOf} from './library';
import {Session,type Resolved,type Summary} from './session';
import type {BeatSettings} from './settings';
import {StageDirector,type StageState} from './stage/director';
import {StageView} from './stage/view';
import {themeOf} from './themes';
import {targetIds,targets} from './targets';
import type {Chart,Hand,InputMode,Note,Track} from './types';

export type PauseReason = 'user'|'hidden'|'tracking'|'audio';
export type Round = {
  track:Track; chart:Chart; buffer:AudioBuffer; mode:InputMode; save:boolean;
  startMs:number; endMs:number; excerpt:boolean; tutorial:boolean;
};
type Live = Round & {session:Session;from:number;phase:number;beatMs:number;state:'play'|'paused';reason?:PauseReason;at:number;clear:number};
export type ShowEvents = {
  done?:(summary:Summary,round:Round)=>void;
  paused?:(reason:PauseReason|null)=>void;
  calibration?:(state:CalibrationState)=>void;
  camera?:(status:string)=>void;
};
const COUNT_IN=4, LOST_MS=2500, STALE_MS=260, STEADY_MS=800;
const cameraStatuses=['GPU','CPU','Loading pose model','Waiting for camera permission','GPU failed. Loading CPU fallback'];

/**
 * Runs the whole game outside React: one animation loop, one audio clock, one camera and one round.
 * The stage reads song time only, so it can change or be missing without affecting judgment.
 */
export class Show {
  readonly audio=new BeatAudio();
  readonly field:Playfield;
  view:StageView|null=null;
  events:ShowEvents={};
  hud:HTMLElement|null=null;
  settings:BeatSettings;
  reduced=false;
  readonly stats={frameMs:16.7,worstMs:0,inferenceMs:0,cameraFps:0,frames:0,captureTimes:false,ageMs:0};
  private track?:Track; private director?:StageDirector;
  private live?:Live;
  private frame=0; private last=0; private width=0; private height=0;
  private written=new Map<string,string>();
  private camera?:Camera; private overlay?:HTMLCanvasElement|null; private calibrator?:Calibrator; private hands?:HandTracker; private body:Body|null=null;
  private lastFrameAt=0; private previewing=false; private disposed=false; private comfort=false;
  private observer:ResizeObserver;

  constructor(private host:HTMLElement,canvas:HTMLCanvasElement,settings:BeatSettings) {
    this.field=new Playfield(canvas);
    this.settings=settings;
    this.applySettings(settings);
    this.observer=new ResizeObserver(()=>this.resize());
    this.observer.observe(host);
    this.resize();
    this.audio.interrupted=()=>{if (this.live?.state==='play') this.pause('audio');else this.stopPreview();};
    document.addEventListener('visibilitychange',this.visibility);
    this.frame=requestAnimationFrame(this.tick);
  }
  /** Adds the 3D venue. The game stays playable when this fails. */
  async openStage() {
    const view=await StageView.create();
    if (this.disposed) {view.dispose();return;}
    this.view=view;
    this.host.prepend(view.canvas);
    this.applySettings(this.settings);
    this.resize();
    if (this.track) this.setTrack(this.track);
  }
  applySettings(settings:BeatSettings) {
    this.settings=settings;
    this.audio.musicOn=settings.musicOn;
    this.audio.effectsOn=settings.effectsOn;
    this.audio.mix();
    if (this.view) {
      this.view.auto=settings.quality==='auto';
      if (settings.quality!=='auto') this.view.setQuality(settings.quality);
      this.resize();
    }
  }
  private resize() {
    const {clientWidth:w,clientHeight:h}=this.host;
    if (!w || !h) return;
    this.width=w;this.height=h;
    this.field.resize(w,h);
    this.view?.resize(w,h);
  }
  setTrack(track:Track) {
    this.track=track;
    const theme=themeOf(track.themeId), palette=paletteOf(track);
    this.director=new StageDirector(track,theme);
    this.view?.setTheme(theme,palette);
    this.field.setPalette(palette);
    for (const [name,color] of Object.entries(palette)) this.host.style.setProperty('--stage-'+name,color);
  }

  // Preview -------------------------------------------------------------------------------------------
  preview(buffer:AudioBuffer,fromMs:number,seconds=18) {
    this.audio.play(buffer,fromMs,{endMs:fromMs+seconds*1000,fade:true});
    this.previewing=true;
  }
  stopPreview() {if (this.previewing) {this.previewing=false;this.audio.pause();}}
  get isPreviewing() {return this.previewing;}

  // Rounds --------------------------------------------------------------------------------------------
  start(round:Round) {
    this.stopPreview();
    this.setTrack(round.track);
    this.field.clear();
    this.field.keys=round.mode==='keyboard';
    this.written.clear();
    const session=new Session(round.chart,round.mode);
    this.live={...round,session,from:round.startMs,phase:0,beatMs:500,state:'play',at:round.startMs,clear:0};
    this.cue(round.startMs);
  }
  /** Starts or restarts the recording after a count-in on the song's own beats. */
  private cue(fromMs:number) {
    const live=this.live!, beats=beatGrid(live.track.timing,live.track.durationMs), next=beats.findIndex(beat=>beat>=fromMs-1);
    const i=Math.max(0,Math.min(beats.length-2,next<0 ? beats.length-2 : next));
    live.beatMs=beats[i+1]-beats[i] || 60000/live.track.timing.bpm;
    live.phase=(((beats[i]-fromMs)%live.beatMs)+live.beatMs)%live.beatMs;
    live.from=fromMs;
    live.state='play';
    live.reason=undefined;
    live.session.resumeAt(fromMs-COUNT_IN*live.beatMs);
    this.audio.play(live.buffer,fromMs,{countIn:COUNT_IN,beatMs:live.beatMs,phaseMs:live.phase,endMs:live.endMs,fade:live.excerpt && fromMs===live.startMs,
      audioDelayMs:this.settings.audioDelayMs});
  }
  pause(reason:PauseReason='user') {
    const live=this.live;
    if (!live || live.state==='paused') return;
    live.at=this.audio.pause();
    live.state='paused';
    live.reason=reason;
    live.clear=0;
    this.events.paused?.(reason);
  }
  async resume() {
    const live=this.live;
    if (!live || live.state!=='paused') return;
    await this.audio.open();
    if (this.live!==live || live.state!=='paused') return;
    // Going back to the last beat keeps the count-in in time. Notes already judged stay judged.
    const beats=beatGrid(live.track.timing,live.track.durationMs), before=beats.filter(beat=>beat<=live.at && beat>=live.startMs).pop();
    this.cue(live.at<=live.from && live.from===live.startMs ? live.startMs : before ?? live.startMs);
    this.events.paused?.(null);
  }
  quit() {
    this.live=undefined;
    this.previewing=false;
    this.audio.pause();
    this.field.clear();
  }
  get playing() {return this.live?.state==='play';}
  /** Read-only view of the current round for the interface and tests. */
  get round() {const live=this.live;return live && {songMs:live.state==='play' ? this.audio.now() : live.at,state:live.state,session:live.session,reason:live.reason};}

  press(target:Note['targetId'],timeStamp:number) {
    const live=this.live, now=performance.now();
    this.field.press(target,now);
    if (live?.state!=='play') return;
    // Some browsers report event times on another clock. Fall back to now when the value is not recent.
    const at=now-timeStamp>=0 && now-timeStamp<250 ? timeStamp : now, {hand}=targets[target];
    this.show(live.session.enter(hand,target,this.audio.now(at)));
    live.session.leave(hand);
  }
  touch(x:number,y:number,timeStamp:number) {
    const target=this.field.hitTest(x,y);
    if (target) this.press(target,timeStamp);
    return !!target;
  }
  private show(result:Resolved|null) {
    if (!result) return;
    this.field.resolve(result,performance.now());
    this.audio.hit(result.judgment,result.combo,result.pairDone);
  }

  // Camera --------------------------------------------------------------------------------------------
  startCamera(video:HTMLVideoElement,overlay:HTMLCanvasElement|null,comfort:boolean,forceCpu=false) {
    this.stopCamera();
    this.comfort=comfort;
    this.overlay=overlay;
    overlay?.getContext('2d')?.clearRect(0,0,overlay.width,overlay.height);
    this.calibrator=new Calibrator(comfort);
    const camera=this.camera=new Camera(video);
    void camera.start(forceCpu,(frame,inference)=>{if (this.camera===camera) this.observe(frame,inference);},message=>{
      if (this.camera!==camera) return;
      if (!cameraStatuses.includes(message)) {
        this.stopCamera();
        if (this.live?.state==='play') this.pause('tracking');
      }
      this.events.camera?.(message);
    });
  }
  get cameraOn() {return !!this.camera;}
  static isCameraProblem(message:string) {return !cameraStatuses.includes(message);}
  stopCamera() {
    this.camera?.stop();
    this.camera=undefined;
    this.calibrator=undefined;
    this.hands=undefined;
    this.body=null;
  }
  /** Forgets the current calibration, for example after changing reach. */
  recalibrate(comfort=this.comfort) {this.comfort=comfort;this.hands=undefined;this.calibrator=new Calibrator(comfort);}
  get calibrated() {return !!this.hands;}

  private observe(frame:PoseFrame,inference:number) {
    const now=performance.now(), {stats}=this;
    const captured=frame.captured!==undefined && now-frame.captured>=0 && now-frame.captured<400;
    const time=captured ? frame.captured! : frame.time-this.settings.cameraDelayMs;
    const body=this.body=readBody(frame,time);
    if (this.lastFrameAt) stats.cameraFps+=(1000/Math.max(1,now-this.lastFrameAt)-stats.cameraFps)*.08;
    this.lastFrameAt=now;
    stats.inferenceMs+=(inference-stats.inferenceMs)*.1;
    stats.ageMs+=(now-time-stats.ageMs)*.1;
    stats.captureTimes=captured;
    if (!this.hands) {
      const state=this.calibrator!.update(body,time);
      if (state.ready) this.hands=new HandTracker(this.calibrator!.width,this.comfort);
      this.drawSetup(frame,state);
      this.events.calibration?.(state);
      return;
    }
    const arrivals=this.hands.update(body), live=this.live;
    if (live?.state==='play' && live.session.camera) for (const event of arrivals) {
      if (event.kind==='leave') live.session.leave(event.hand);
      else this.show(live.session.enter(event.hand,event.target,this.audio.now(event.time)));
    }
  }
  /** Safe zones and hand markers in the same mirrored coordinates that scoring uses. */
  private drawSetup(frame:PoseFrame,state:CalibrationState) {
    const canvas=this.overlay, c=canvas?.getContext('2d'), body=this.body;
    if (!canvas || !c) return;
    if (canvas.width!==frame.width || canvas.height!==frame.height) {canvas.width=frame.width;canvas.height=frame.height;}
    c.clearRect(0,0,canvas.width,canvas.height);
    if (!body) return;
    const h=frame.height, reach=body.width*(this.comfort ? COMFORT : 1), line=Math.max(2,h/110);
    for (const id of targetIds) {
      const {x,y,hand}=targets[id], px=(body.origin.x+x*reach)*h, py=(body.origin.y+y*reach)*h, r=.3*reach*h, wrist=body.wrists[hand];
      const near=wrist && Math.hypot(wrist.x*h-px,wrist.y*h-py)<r*1.15;
      c.beginPath();
      if (hand==='L') {c.moveTo(px,py-r*1.15);c.lineTo(px+r*1.15,py);c.lineTo(px,py+r*1.15);c.lineTo(px-r*1.15,py);c.closePath();} else c.arc(px,py,r,0,Math.PI*2);
      c.fillStyle=near ? '#a7d82ecc' : '#18151b66';c.fill();
      c.lineWidth=line*1.8;c.strokeStyle='#18151b';c.stroke();
      c.lineWidth=line;c.strokeStyle=near || state.tracking && state.part>0 ? '#a7d82e' : '#ffd900';c.stroke();
    }
    for (const hand of ['L','R'] as const) {
      const wrist=body.wrists[hand];
      if (!wrist) continue;
      const r=Math.max(10,.13*reach*h);
      c.beginPath();c.arc(wrist.x*h,wrist.y*h,r,0,Math.PI*2);
      c.fillStyle='#fff9ed';c.fill();c.lineWidth=line*1.4;c.strokeStyle='#18151b';c.stroke();
      c.fillStyle='#18151b';c.font='900 '+r*1.3+'px system-ui, sans-serif';c.textAlign='center';c.textBaseline='middle';
      c.fillText(hand,wrist.x*h,wrist.y*h+r*.08);
    }
  }
  private guard(now:number,live:Live) {
    if (!live.session.camera) return;
    const missing=now-(this.hands?.bodySeenAt ?? -Infinity);
    this.write('lost',live.state==='play' && missing>600 ? 'on' : '');
    if (live.state==='play') {if (missing>LOST_MS) this.pause('tracking');return;}
    if (live.reason!=='tracking') return;
    if (missing>350) live.clear=0;
    else if (!live.clear) live.clear=now;
    else if (now-live.clear>STEADY_MS) void this.resume();
  }

  // Frame loop ----------------------------------------------------------------------------------------
  private visibility=()=>{
    if (!document.hidden) return;
    if (this.live?.state==='play') this.pause('hidden');
    this.stopPreview();
  };
  private write(name:string,value:string) {
    if (this.written.get(name)===value) return;
    const element=this.hud?.querySelector<HTMLElement>('[data-hud="'+name+'"]');
    if (!element) return;
    this.written.set(name,value);
    if (name==='progress' || name==='beat') element.style.setProperty('--value',value);
    else if (name==='lost') element.hidden=!value;
    else {
      element.textContent=value;
      element.hidden=!value;
      if (name==='count' || name==='combo') {element.style.animation='none';void element.offsetWidth;element.style.animation='';}
    }
  }
  private tick=(now:number)=>{
    if (this.disposed) return;
    this.frame=requestAnimationFrame(this.tick);
    const gap=now-this.last;
    this.last=now;
    if (gap<500) {this.stats.frameMs+=(gap-this.stats.frameMs)*.05;this.stats.worstMs=Math.max(this.stats.worstMs*.995,gap);}
    this.stats.frames++;
    const live=this.live, clock=performance.now();
    this.audio.sync(clock);
    if (this.previewing && !this.audio.sources) this.stopPreview();
    let songMs=0, state:StageState|undefined;
    if (live) {
      this.guard(clock,live);
      songMs=live.state==='play' ? this.audio.now(clock) : live.at;
      if (live.state==='play') for (const result of live.session.advance(songMs)) this.show(result);
      state=this.director?.at(songMs);
      this.hudFrame(live,songMs,state);
    } else if (this.director && this.track) {
      if (this.previewing) state=this.director.at(songMs=this.audio.now(clock));
      else {
        // Quiet idle movement through the first verse, so a chosen stage is never a still picture.
        const verse=this.track.sections.find(section=>section.kind==='verse') ?? this.track.sections[0];
        const length=Math.max(1,verse.endMs-verse.startMs-verse.transitionMs), t=clock*.6%(length*2);
        state=this.director.at(verse.startMs+verse.transitionMs+(t<length ? t : 2*length-t));
        state.pulse*=.45;state.hit=.2;
      }
    }
    if (state) this.view?.render(state,this.audio.bands(),{reduced:this.reduced,now});
    this.field.reduced=this.reduced;
    if (live) {
      let cursors:Partial<Record<Hand,Cursor|null>>|undefined;
      if (live.session.camera && this.hands) {
        const at=(hand:Hand)=>{const p=this.hands!.position(hand);return p && {...p,stale:clock-this.hands!.seenAt(hand)>STALE_MS};};
        cursors={L:at('L'),R:at('R')};
      }
      this.field.draw(clock,songMs,{session:live.session,pulse:state?.pulse,cursors});
      if (live.state==='play' && songMs>=live.endMs+200 && live.session.finished) this.finish(live);
    }
  };
  private hudFrame(live:Live,songMs:number,state?:StageState) {
    const {session}=live;
    this.write('score',session.score.toLocaleString('en-US'));
    this.write('combo',session.combo>1 ? session.combo+'×' : '');
    this.write('progress',Math.max(0,Math.min(1,(songMs-live.startMs)/(live.endMs-live.startMs))).toFixed(3));
    this.write('beat',(state?.pulse ?? 0).toFixed(1));
    const left=Math.ceil((live.from+live.phase-songMs)/live.beatMs-.02);
    this.write('count',live.state==='play' && left>0 && songMs<live.from+live.phase-10 ? String(Math.min(COUNT_IN,left)) : '');
    if (live.tutorial) this.write('coach',songMs<live.startMs ? '' : coachLine(songMs,live.beatMs));
  }
  private finish(live:Live) {
    const summary=live.session.summary();
    this.live=undefined;
    this.audio.stop();
    this.audio.finish();
    this.field.clear();
    this.events.done?.(summary,live);
  }
  dispose() {
    this.disposed=true;
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    document.removeEventListener('visibilitychange',this.visibility);
    this.live=undefined;
    this.stopCamera();
    this.audio.close();
    this.view?.dispose();
    this.view=null;
  }
}

/** Tutorial cues by beat: one hand, the other hand, taking turns, then both together. */
export const TUTORIAL_BEATS:[number,...Note['targetId'][]][] = [
  [6,'LM'],[9,'LH'],[12,'LL'],[16,'RM'],[19,'RH'],[22,'RL'],[26,'LM'],[28,'RM'],[30,'LH'],[32,'RH'],[36,'LM','RM'],[40,'LH','RH'],[44,'LL','RL'],
];
export const TUTORIAL_END=47;
function coachLine(songMs:number,beatMs:number) {
  const beat=songMs/beatMs;
  return beat<13 ? 'Left hand: hit the diamond as the ring closes' : beat<23 ? 'Right hand: hit the circle' : beat<33 ? 'Take turns' : beat<45 ? 'Both hands together' : '';
}
