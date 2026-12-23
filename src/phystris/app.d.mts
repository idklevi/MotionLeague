export function mount(root: HTMLElement, ui: {
  playing: (active:boolean)=>void;
  setup:(state?:{loaded:boolean;waiting:boolean;tracking:boolean;ready:boolean;cue:string})=>void;
  score: (score:number)=>void;
  points: (points:number)=>void;
  record: ()=>void;
  clear: ()=>void;
  startCasual: (mode:string|undefined,input:string)=>void;
  finishCasual: (mode:string,input:string,score:number)=>void;
  error: (error: {message:string;retry:()=>void;back:()=>void})=>void;
}): () => void;
