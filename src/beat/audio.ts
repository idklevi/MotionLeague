import {getAudioPreferences,subscribeAudioPreferences} from '../audio-preferences';
import {SongClock} from './clock';
import type {Judgment} from './session';

export const LEAD_MS = 120;
/**
 * Owns every sound Beat Strike makes. Songs are part of the game, so they follow the shared volume and
 * mute settings but do not need the background-music opt-in that other games use.
 */
export class BeatAudio {
  readonly clock=new SongClock();
  private context?:AudioContext;
  private music?:GainNode;
  private effects?:GainNode;
  private analyser?:AnalyserNode;
  private bins=new Uint8Array(0);
  private source?:AudioBufferSourceNode;
  private clicks=new Set<AudioScheduledSourceNode>();
  private playing=0;
  private unsubscribe?:()=>void;
  private levels=new Float32Array(16);
  musicOn=true; effectsOn=true;
  /** Called when the system takes the audio device away. */
  interrupted?:()=>void;

  get sources() {return this.playing;}
  get state() {return this.context?.state;}
  get latencyMs() {return Math.round(((this.context?.outputLatency || this.context?.baseLatency || 0))*1000);}

  /** Must be called from a click or key press the first time. */
  async open():Promise<AudioContext> {
    if (!this.context) {
      const context=this.context=new AudioContext({latencyHint:'interactive'});
      this.music=context.createGain();
      this.effects=context.createGain();
      this.analyser=context.createAnalyser();
      this.analyser.fftSize=1024;
      this.analyser.smoothingTimeConstant=.72;
      this.bins=new Uint8Array(this.analyser.frequencyBinCount);
      const limiter=context.createDynamicsCompressor();
      limiter.threshold.value=-3;limiter.ratio.value=12;limiter.attack.value=.002;limiter.release.value=.12;
      this.music.connect(limiter);
      this.effects.connect(limiter);
      limiter.connect(context.destination);
      context.onstatechange=()=>{if (context.state!=='running' && context===this.context && this.source) this.interrupted?.();};
      this.unsubscribe=subscribeAudioPreferences(()=>this.mix());
    }
    await this.context.resume();
    this.mix();
    return this.context;
  }
  mix() {
    const {context,music,effects}=this, prefs=getAudioPreferences();
    if (!context || !music || !effects) return;
    music.gain.setTargetAtTime(this.musicOn && !prefs.muted ? prefs.music*.9 : 0,context.currentTime,.03);
    effects.gain.setTargetAtTime(this.effectsOn && !prefs.muted ? prefs.effects*.75 : 0,context.currentTime,.02);
  }
  decode(data:ArrayBuffer) {return this.context!.decodeAudioData(data);}
  buffer({channels,rate}:{channels:Float32Array<ArrayBuffer>[];rate:number}) {
    const buffer=this.context!.createBuffer(channels.length,channels[0].length,rate);
    channels.forEach((channel,i)=>buffer.copyToChannel(channel,i));
    return buffer;
  }

  /**
   * Schedules the song so that `fromMs` sounds after `beats` count-in clicks. The clock starts at once and
   * runs up to `fromMs`, so rings close normally during the count-in. `phaseMs` is the distance from `fromMs`
   * to the next beat, which keeps the clicks on the song's own beat grid.
   */
  play(buffer:AudioBuffer,fromMs:number,{countIn=0,beatMs=500,phaseMs=0,endMs=Infinity,fade=false,audioDelayMs=0}={}) {
    const context=this.context!;
    this.stop();
    const start=context.currentTime+LEAD_MS/1000+countIn*beatMs/1000;
    const source=context.createBufferSource(), gain=context.createGain();
    source.buffer=buffer;
    source.connect(gain);
    gain.connect(this.music!);
    gain.connect(this.analyser!);
    if (fade) {gain.gain.setValueAtTime(0,start);gain.gain.linearRampToValueAtTime(1,start+.35);}
    const offset=Math.max(0,fromMs/1000);
    const length=Math.min(buffer.duration,endMs/1000)-offset;
    if (length>0) {
      source.start(start,offset,length);
      if (endMs/1000<buffer.duration-.05) {
        gain.gain.setValueAtTime(1,Math.max(start+(fade ? .35 : 0),start+length-.6));
        gain.gain.linearRampToValueAtTime(0,start+length);
      }
      this.source=source;
      this.playing++;
      source.onended=()=>{this.playing--;source.disconnect();gain.disconnect();if (this.source===source) this.source=undefined;};
    }
    for (let i=0;i<countIn;i++) this.tone(i===countIn-1 ? 1320 : 880,start+(phaseMs-(countIn-i)*beatMs)/1000,.09,.5);
    this.clock.map.sample(context,performance.now());
    this.clock.start(start*1000+audioDelayMs,fromMs);
  }
  /** Call once per rendered frame while the song runs. */
  sync(nowMs=performance.now()) {if (this.context) this.clock.map.sample(this.context,nowMs);}
  now(nowMs=performance.now()) {return this.clock.at(nowMs);}
  pause() {
    const at=this.clock.pause(performance.now());
    this.stop();
    return at;
  }
  stop() {
    const source=this.source;
    this.source=undefined;
    if (source) try {source.stop();} catch { /* Already ended. */ }
    for (const click of this.clicks) try {click.stop();} catch { /* Already ended. */ }
    this.clicks.clear();
  }
  private tone(frequency:number,at:number,seconds:number,volume:number,type:OscillatorType='triangle',to=frequency) {
    const context=this.context;
    if (!context || context.state!=='running' || this.clicks.size>=24) return;
    const oscillator=context.createOscillator(), gain=context.createGain();
    oscillator.type=type;
    oscillator.frequency.setValueAtTime(frequency,at);
    if (to!==frequency) oscillator.frequency.exponentialRampToValueAtTime(to,at+seconds);
    gain.gain.setValueAtTime(.0001,at);
    gain.gain.linearRampToValueAtTime(volume,at+.003);
    gain.gain.exponentialRampToValueAtTime(.0001,at+seconds);
    oscillator.connect(gain);
    gain.connect(this.effects!);
    this.clicks.add(oscillator);
    oscillator.onended=()=>{this.clicks.delete(oscillator);oscillator.disconnect();gain.disconnect();};
    oscillator.start(at);
    oscillator.stop(at+seconds+.01);
  }
  click(strong=false,at=0) {if (this.context) this.tone(strong ? 1320 : 880,Math.max(at,this.context.currentTime),.05,.4);}
  /** Schedules an editor click on a song time while the song plays. */
  clickAtSong(songMs:number,strong=false) {
    if (!this.context || !this.clock.running) return;
    const wait=songMs-this.clock.at(performance.now());
    if (wait>=0) this.tone(strong ? 1500 : 1000,this.context.currentTime+Math.max(0,wait-this.latencyMs)/1000,.04,.5,'square');
  }
  hit(judgment:Judgment,combo:number,double=false) {
    const at=this.context?.currentTime ?? 0;
    if (judgment==='miss') {this.tone(150,at,.12,.16,'sine',90);return;}
    const lift=2**(Math.min(12,Math.floor(combo/5))/12);
    this.tone(judgment==='perfect' ? 1175*lift : judgment==='great' ? 988*lift : 784*lift,at,.1,.3,'triangle');
    this.tone(240,at,.05,.26,'square',120);
    if (judgment==='perfect') this.tone(2350*lift,at+.012,.12,.1,'sine');
    if (double) this.tone(1568*lift,at+.03,.16,.2);
    if (combo && combo%25===0) [1,1.25,1.5,2].forEach((ratio,i)=>this.tone(784*ratio,at+.05+i*.06,.14,.18));
  }
  finish() {const at=this.context?.currentTime ?? 0;[523,659,784,1047].forEach((f,i)=>this.tone(f,at+i*.09,.3,.24));}

  /** Sixteen smoothed bands, 0–1, for decoration only. */
  bands() {
    if (this.analyser && this.source) {
      this.analyser.getByteFrequencyData(this.bins);
      for (let i=0;i<16;i++) {
        const from=Math.floor(1.5*1.36**i), to=Math.max(from+1,Math.floor(1.5*1.36**(i+1)));
        let sum=0;
        for (let k=from;k<to;k++) sum+=this.bins[Math.min(k,this.bins.length-1)];
        const value=Math.min(1,Math.max(0,sum/(to-from)/255*1.25-.15));
        this.levels[i]+=(value-this.levels[i])*(value>this.levels[i] ? .5 : .14);
      }
    } else for (let i=0;i<16;i++) this.levels[i]*=.93;
    return this.levels;
  }
  close() {
    this.stop();
    this.unsubscribe?.();
    this.unsubscribe=undefined;
    const context=this.context;
    this.context=this.music=this.effects=this.analyser=undefined;
    this.clock.map.reset();
    if (context && context.state!=='closed') {context.onstatechange=null;void context.close().catch(()=>{});}
  }
}
