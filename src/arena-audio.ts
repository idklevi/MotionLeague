const sounds = {
  obstacle:[420,630], rep:[620], counter:[440,660,880], bonus:[560,840],
  ready:[480,720,960], incoming:[300,220], countdown:[440], finish:[360,480,600], record:[660,880,1170],
} as const;

export class ArenaAudio {
  private context?: AudioContext;

  async enable() {
    try {
      this.context ??= new AudioContext();
      await this.context.resume();
      return this.context.state === 'running';
    } catch {
      return false;
    }
  }

  feedback(kind: keyof typeof sounds, delay = 0) {
    sounds[kind].forEach((frequency,index)=>this.play(frequency,delay+index*.075));
  }

  play(frequency: number, delay = 0) {
    const context = this.context;
    if (context?.state !== 'running') return;
    const start = context.currentTime + delay;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = 'triangle';
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(.06, start);
    gain.gain.exponentialRampToValueAtTime(.001, start + .13);
    oscillator.connect(gain).connect(context.destination);
    oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
    oscillator.start(start);
    oscillator.stop(start + .14);
  }

  close() {
    const context = this.context;
    this.context = undefined;
    if (context && context.state !== 'closed') void context.close().catch(() => {});
  }
}
