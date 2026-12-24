import {getAudioPreferences,subscribeAudioPreferences} from './audio-preferences';
import type {MusicTheme} from './arena-music';

const sounds = {
  obstacle:[420,630], rep:[620,830], counter:[440,660,880], bonus:[560,840],
  ready:[480,720,960], incoming:[300,220], countdown:[440], finish:[360,480,600], record:[660,880,1170],
  start:[620,930], final:[540], miss:[205,133], charge:[700,780], streak:[750,1000,1250],
  lost:[330,245], recovered:[375,525], opponent:[250,330],
} as const;

export class ArenaAudio {
  private context?: AudioContext;
  private musicGain?: GainNode;
  private effectsGain?: GainNode;
  private theme?: MusicTheme;
  private track?: {source:AudioBufferSourceNode; gain:GainNode};
  private sounds = new Set<OscillatorNode>();
  private seen = new Set<string>();
  private unsubscribe?: ()=>void;
  private generation=0;
  private sync = () => {
    const context=this.context;
    if (!context || !this.musicGain || !this.effectsGain) return;
    const prefs=getAudioPreferences();
    const playing=prefs.enabled && !prefs.muted && !document.hidden;
    this.musicGain.gain.setTargetAtTime(playing ? prefs.music*.46 : 0,context.currentTime,.05);
    this.effectsGain.gain.setTargetAtTime(playing ? prefs.effects : 0,context.currentTime,.025);
    if (!playing) {
      this.stopMusic();
      this.stopEffects();
    } else if (!this.track) void this.startMusic();
  };

  async enable() {
    try {
      if (!this.context) {
        const context=this.context=new AudioContext();
        this.musicGain=context.createGain();
        this.effectsGain=context.createGain();
        const limiter=context.createDynamicsCompressor();
        limiter.threshold.value=-12;
        limiter.ratio.value=8;
        this.musicGain.gain.value=0;
        this.effectsGain.gain.value=0;
        this.musicGain.connect(limiter);
        this.effectsGain.connect(limiter);
        limiter.connect(context.destination);
        this.unsubscribe=subscribeAudioPreferences(this.sync);
        document.addEventListener('visibilitychange',this.sync);
      }
      await this.context.resume();
      this.sync();
      return this.context.state==='running';
    } catch {
      return false;
    }
  }

  setTheme(theme?:MusicTheme) {
    if (theme===this.theme) return;
    this.theme=theme;
    this.stopMusic();
    this.sync();
  }

  private async startMusic() {
    const context=this.context, output=this.musicGain, theme=this.theme;
    if (!context || !output || !theme || context.state!=='running') return;
    const generation=++this.generation;
    try {
      const {musicBuffer}=await import('./arena-music');
      if (generation!==this.generation || this.track || document.hidden) return;
      const {buffer,loop}=musicBuffer(context,theme);
      const source=context.createBufferSource(), gain=context.createGain();
      source.buffer=buffer;
      source.loop=loop;
      source.connect(gain);
      gain.connect(output);
      gain.gain.setValueAtTime(0,context.currentTime);
      gain.gain.linearRampToValueAtTime(1,context.currentTime+.25);
      source.onended=()=>{source.disconnect();gain.disconnect();};
      this.track={source,gain};
      source.start();
    } catch { /* Sound effects and gameplay remain usable. */ }
  }

  private stopMusic() {
    this.generation++;
    const track=this.track;
    this.track=undefined;
    if (!track || !this.context) return;
    const time=this.context.currentTime;
    track.gain.gain.setTargetAtTime(0,time,.045);
    track.source.stop(time+.24);
  }

  feedback(kind: keyof typeof sounds, delay = 0, id?:string) {
    if (id && this.seen.has(id)) return;
    if (id) {
      this.seen.add(id);
      if(this.seen.size>192) this.seen.delete(this.seen.values().next().value!);
    }
    if (kind==='incoming' || kind==='lost' || kind==='final') {
      const context=this.context, gain=this.musicGain?.gain, prefs=getAudioPreferences();
      if (context?.state==='running' && gain && prefs.enabled && !prefs.muted && !document.hidden) {
        const t=context.currentTime;
        gain.cancelScheduledValues(t);
        gain.setTargetAtTime(prefs.music*.15,t,.025);
        gain.setTargetAtTime(prefs.music*.46,t+.48,.15);
      }
    }
    sounds[kind].forEach((frequency,index)=>this.play(frequency,delay+index*.067));
  }

  /** `to` slides the pitch, for thuds and rises. */
  play(frequency: number, delay = 0, {length=.17,level=.11,to}:{length?:number;level?:number;to?:number} = {}) {
    const context=this.context, output=this.effectsGain, prefs=getAudioPreferences();
    if (context?.state!=='running' || !output || !prefs.enabled || prefs.muted || document.hidden || this.sounds.size>=12) return;
    const start=context.currentTime+delay, oscillator=context.createOscillator(), gain=context.createGain();
    oscillator.type='triangle';
    oscillator.frequency.value=frequency;
    if (to) {
      oscillator.frequency.setValueAtTime(frequency,start);
      oscillator.frequency.exponentialRampToValueAtTime(to,start+length);
    }
    gain.gain.setValueAtTime(.001,start);
    gain.gain.linearRampToValueAtTime(level,start+.009);
    gain.gain.exponentialRampToValueAtTime(.001,start+length);
    oscillator.connect(gain);
    gain.connect(output);
    this.sounds.add(oscillator);
    oscillator.onended=()=>{this.sounds.delete(oscillator);oscillator.disconnect();gain.disconnect();};
    oscillator.start(start);
    oscillator.stop(start+length+.01);
  }

  resetEvents() {this.seen.clear();}

  private stopEffects() {
    for (const oscillator of this.sounds) oscillator.stop();
    this.sounds.clear();
  }

  close() {
    this.stopMusic();
    this.stopEffects();
    this.resetEvents();
    this.unsubscribe?.();
    this.unsubscribe=undefined;
    if (this.context) document.removeEventListener('visibilitychange',this.sync);
    const context=this.context;
    this.context=undefined;
    this.musicGain=this.effectsGain=undefined;
    if (context && context.state!=='closed') void context.close().catch(()=>{});
  }
}
