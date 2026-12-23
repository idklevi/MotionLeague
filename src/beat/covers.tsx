import {useEffect,useState,type ReactNode} from 'react';
import {paletteOf} from './library';
import {star} from './shapes';
import {themeOf,type Focal} from './themes';
import type {Palette,Track} from './types';

const path=(points:number[][],x:number,y:number)=>'M'+points.map(([px,py])=>(x+px).toFixed(1)+' '+(y-py).toFixed(1)).join('L')+'Z';
const spin=(count:number,make:(i:number)=>ReactNode)=>Array.from({length:count},(_,i)=><g key={i} transform={'rotate('+i*360/count+' 100 100)'}>{make(i)}</g>);
/** One original drawing per venue, coloured by the track's palette. */
const drawings:Record<Focal,(p:Palette)=>ReactNode> = {
  rose:p=><><path d="M-10 200 40-10h28L22 210Zm220 0L160-10h-28l46 220Z" fill={p.primary}/>
    {spin(9,i=><path d="M100 100q-31-39 0-83 31 44 0 83Z" fill={i%2 ? p.secondary : p.deep}/>)}{spin(6,()=><path d="M100 100q-22-26 0-56 22 30 0 56Z" fill={p.primary}/>)}<circle cx="100" cy="100" r="15" fill={p.light}/></>,
  gyro:p=><>{[92,78,64].map((r,i)=><path key={r} d={`M${100-r} 210V120a${r} ${r} 0 0 1 ${2*r} 0v90`} fill="none" stroke={i%2 ? p.secondary : p.primary} strokeWidth="9"/>)}
    <ellipse cx="100" cy="116" rx="46" ry="17" fill="none" stroke={p.light} strokeWidth="8" transform="rotate(-28 100 116)"/><ellipse cx="100" cy="116" rx="46" ry="17" fill="none" stroke={p.secondary} strokeWidth="8" transform="rotate(38 100 116)"/>
    <path d="m100 96 18 10v20l-18 10-18-10v-20Z" fill={p.light}/></>,
  totem:p=><><path d="M0 150h200v50H0Z" fill={p.light}/>{[0,1,2,3].map(i=><path key={i} d={`M${i*50+(i%2)*0} 150h25v25H${i*50}Zm25 25h25v25h-25Z`} fill={p.deep}/>)}
    <rect x="12" y="66" width="52" height="84" fill={p.secondary}/><circle cx="38" cy="112" r="19" fill={p.base}/><circle cx="38" cy="112" r="8" fill={p.light}/>
    <rect x="138" y="88" width="50" height="62" fill={p.accent}/><circle cx="163" cy="119" r="17" fill={p.base}/><circle cx="163" cy="119" r="7" fill={p.light}/>
    <path d={path(star(5,52,26),100,72)} fill={p.accent}/><path d={path(star(5,30,15),100,72)} fill={p.primary}/><rect x="76" y="126" width="48" height="24" fill={p.primary}/></>,
  ribbon:p=><><path d="M60-10q90 34 44 66T62 118t74 92" fill="none" stroke={p.primary} strokeWidth="26"/><path d="M140-10Q50 24 96 56t42 62-74 92" fill="none" stroke={p.light} strokeWidth="12"/>
    <path d="M-10 40q70 60 0 130M210 40q-70 60 0 130" fill={p.secondary}/></>,
  portal:p=><>{[92,72,52,32].map((r,i)=><path key={r} d={`M${100-r*.62} ${100+r}h${r*1.24}l${r*.38} ${-r*.55}-${r*.22} ${-r*1.45}h${-r*1.56}l${-r*.22} ${r*1.45}Z`} fill={[p.primary,p.base,p.secondary,p.deep][i]}/>)}<path d="M100 78 82 122h36Z" fill={p.light}/></>,
  crystal:p=><><path d="M-6 200 30 60l30 140Zm212 0-36-140-30 140Z" fill={p.secondary}/><path d="M100 14 134 96l-34 92-34-92Z" fill={p.primary}/><path d="m100 14 12 82-12 92-34-92Z" fill={p.light}/><path d="m54 120 14 28-14 32-14-32Zm92 0 14 28-14 32-14-32Z" fill={p.accent}/></>,
  monoliths:p=><>{[70,120,90,160,108,136,80].map((h,i)=><g key={i}><rect x={14+i*25} y={186-h} width="21" height={h} fill={i%3===1 ? p.secondary : p.primary}/><rect x={29+i*25} y={186-h} width="6" height={h} fill={i%2 ? p.accent : p.light}/></g>)}<path d="M60 200 82 186h36l22 14Z" fill={p.light}/></>,
  diamond:p=><>{spin(8,i=><path d="m100 4 17 27H83Z" fill={i%2 ? p.secondary : p.primary}/>)}<path d="M60 74h80l24 28-64 66-64-66Z" fill={p.primary}/><path d="m60 74 18 28H36Zm80 0-18 28h42Z" fill={p.light}/><path d="M78 102h44l-22 66Z" fill={p.secondary}/></>,
  mirrorball:p=><><path d="M0 200v-70a50 50 0 0 1 100 0v70Zm100 0v-70a50 50 0 0 1 100 0v70Z" fill={p.accent}/><path d="M20 200v-66a30 30 0 0 1 60 0v66Zm100 0v-66a30 30 0 0 1 60 0v66Z" fill={p.secondary}/>
    <path d="M98 0h4v34h-4Z" fill={p.light}/><circle cx="100" cy="80" r="48" fill={p.primary}/><path d="M100 32v96M52 80h96M60 54h80M60 106h80M78 36q-18 44 0 88M122 36q18 44 0 88" fill="none" stroke={p.base} strokeWidth="4"/><path d="M80 57h18v20H80Zm23 26h17v20h-17Z" fill={p.light}/></>,
  halo:p=><>{[88,68,48,28].map((r,i)=><path key={r} d={`M${100-r} 210V104a${r} ${r} 0 0 1 ${2*r} 0v106`} fill={[p.primary,p.deep,p.secondary,p.base][i]}/>)}<circle cx="100" cy="104" r="14" fill={p.light}/></>,
};

export function StageArt({theme,palette}:{theme:string;palette:Palette}) {
  return <svg className="beat-cover" viewBox="0 0 200 200" aria-hidden="true" stroke="#18151b" strokeWidth="4" strokeLinejoin="round">
    <rect x="-4" y="-4" width="208" height="208" fill={palette.base} stroke="none"/><circle cx="100" cy="96" r="86" fill={palette.deep} stroke="none"/>
    {drawings[themeOf(theme).focal](palette)}</svg>;
}
/** Covers become data URLs because the public site's security policy does not allow object URLs. */
const pictures=new WeakMap<Blob,string>();
export function Cover({track}:{track:Track}) {
  const {cover}=track, [,ready]=useState(0);
  useEffect(()=>{
    if (!cover || pictures.has(cover)) return;
    const reader=new FileReader();
    reader.onload=()=>{pictures.set(cover,String(reader.result));ready(n=>n+1);};
    reader.readAsDataURL(cover);
    return ()=>{reader.onload=null;};
  },[cover]);
  const url=cover && pictures.get(cover);
  return url ? <img className="beat-cover" src={url} alt=""/> : <StageArt theme={track.themeId} palette={paletteOf(track)}/>;
}
