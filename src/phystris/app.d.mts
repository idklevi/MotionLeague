export function mount(root: HTMLElement, ui: {
  playing: (active:boolean)=>void;
  score: (score:number)=>void;
  points: (points:number)=>void;
  record: ()=>void;
  clear: ()=>void;
  error: (error: {message:string;retry:()=>void;back:()=>void})=>void;
}): () => void;
