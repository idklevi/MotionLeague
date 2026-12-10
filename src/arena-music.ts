export type MusicTheme = 'arcade'|'fitness'|'lobby'|'results'|'victory'|'defeat'|'draw';

const songs: Record<MusicTheme,{tempo:number; roots:number[]; lead:number[]; drums:boolean; loop:boolean}> = {
  arcade:{tempo:144,roots:[45,41,48,43],lead:[12,19,15,22,12,24,19,15],drums:true,loop:true},
  fitness:{tempo:126,roots:[48,45,41,43],lead:[12,16,19,16,14,17,21,17],drums:true,loop:true},
  lobby:{tempo:90,roots:[45,48,41,43],lead:[7,12,15,12,7,14,17,14],drums:false,loop:true},
  results:{tempo:116,roots:[48,55],lead:[12,16,19,24],drums:false,loop:false},
  victory:{tempo:138,roots:[48,55],lead:[12,16,19,24,28,24,31,36],drums:true,loop:false},
  defeat:{tempo:90,roots:[48,45],lead:[19,15,12,7],drums:false,loop:false},
  draw:{tempo:106,roots:[48,50],lead:[12,19,14,17],drums:false,loop:false},
};

export function musicBuffer(context:AudioContext,theme:MusicTheme) {
  const song=songs[theme], rate=22050, beat=60/song.tempo;
  const buffer=context.createBuffer(1,Math.round(rate*beat*4*song.roots.length),rate);
  const data=buffer.getChannelData(0);
  const angular=(midi:number)=>2*Math.PI*440*2**((midi-69)/12);
  const note=(time:number,length:number,attack=.012)=>Math.max(0,Math.min(1,time/attack,(length-time)/.08));
  for(let step=0;step<song.roots.length*8;step++){
    const root=song.roots[Math.floor(step/8)], from=Math.round(step*beat*rate/2);
    const end=Math.min(data.length,Math.round((step+1)*beat*rate/2));
    const base=angular(root), octave=angular(root+12), fifth=angular(root+19);
    const double=angular(root+24), tune=angular(root+song.lead[step%song.lead.length]);
    for(let i=from;i<end;i++){
      const t=(i-from)/rate, barTime=(step%8)*beat/2+t;
      const pad=note(barTime,4*beat,.18)*.045*
        (Math.sin(barTime*octave)+.55*Math.sin(barTime*fifth)+.35*Math.sin(barTime*double));
      const bass=note(t,beat*.45)*.14*(Math.sin(t*base)+.25*Math.sin(t*octave));
      const melody=note(t,beat*.42)*.10*Math.sin(t*tune);
      const kick=song.drums && step%2===0 ? .18*Math.sin(2*Math.PI*(53*t+3*(1-Math.exp(-24*t))))*
        Math.min(1,t*700)*Math.exp(-26*t)*note(t,beat*.48) : 0;
      const hat=song.drums && step%2===1 ? .027*Math.sin(i*2.507)*Math.sin(i*.127)*
        Math.exp(-48*t)*note(t,beat*.35) : 0;
      data[i]=pad+bass+melody+kick+hat;
    }
  }
  return {buffer,loop:song.loop};
}
