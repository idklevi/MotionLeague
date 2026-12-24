export const polygon=(sides:number,radius:number,turn=0)=>Array.from({length:sides},(_,i)=>{
  const a=turn+i/sides*Math.PI*2;
  return [Math.cos(a)*radius,Math.sin(a)*radius];
});
export const star=(points:number,outer:number,inner:number)=>Array.from({length:points*2},(_,i)=>{
  const a=Math.PI/2+i/points*Math.PI, r=i%2 ? inner : outer;
  return [Math.cos(a)*r,Math.sin(a)*r];
});
