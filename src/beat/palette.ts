import type {Palette} from './types';

type Rgb = [number,number,number];
export const hexToRgb = (hex:string):Rgb => [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16) || 0) as Rgb;
export const rgbToHex = (rgb:number[]) => '#'+rgb.map(v=>Math.max(0,Math.min(255,Math.round(v))).toString(16).padStart(2,'0')).join('');
export const isHex = (value:unknown):value is string => typeof value==='string' && /^#[0-9a-f]{6}$/i.test(value);
export function luminance(hex:string) {
  const [r,g,b]=hexToRgb(hex).map(v=>{const c=v/255;return c<=.04045 ? c/12.92 : ((c+.055)/1.055)**2.4;});
  return .2126*r+.7152*g+.0722*b;
}
export function contrast(a:string,b:string) {
  const [x,y]=[luminance(a),luminance(b)].sort((p,q)=>q-p);
  return (x+.05)/(y+.05);
}
export const mix = (a:string,b:string,t:number) => {const x=hexToRgb(a), y=hexToRgb(b);return rgbToHex(x.map((v,i)=>v+(y[i]-v)*t));};
const distance=(a:number[],b:number[])=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
const vivid=(rgb:number[])=>{const high=Math.max(...rgb), low=Math.min(...rgb);return high ? (high-low)/high*(high/255)**.5 : 0;};

/** Finds up to six dominant colours in RGBA pixels. The same pixels always give the same colours. */
export function dominantColors(pixels:Uint8ClampedArray,count=6):string[] {
  const boxes=new Map<number,{sum:Rgb;size:number}>();
  for (let i=0;i<pixels.length;i+=4) {
    if (pixels[i+3]<128) continue;
    const key=(pixels[i]>>4)<<8|(pixels[i+1]>>4)<<4|pixels[i+2]>>4;
    const box=boxes.get(key) ?? {sum:[0,0,0],size:0};
    for (let c=0;c<3;c++) box.sum[c]+=pixels[i+c];
    box.size++;
    boxes.set(key,box);
  }
  const colors=[...boxes.values()].map(box=>({rgb:box.sum.map(v=>v/box.size),size:box.size}));
  // Small saturated areas matter on a cover, so they get extra weight.
  const weight=(color:typeof colors[number])=>color.size**.6*(.25+vivid(color.rgb));
  colors.sort((a,b)=>weight(b)-weight(a) || a.rgb[0]-b.rgb[0] || a.rgb[1]-b.rgb[1] || a.rgb[2]-b.rgb[2]);
  const chosen:number[][]=[];
  for (const gap of [70,42,24]) for (const {rgb} of colors) {
    if (chosen.length>=count) break;
    if (chosen.every(other=>distance(other,rgb)>gap)) chosen.push(rgb);
  }
  return chosen.map(rgbToHex);
}

/** Lightens or darkens a colour only as far as needed to stand out from the background. */
export function ensureContrast(color:string,background:string,ratio:number) {
  const toward=luminance(background)<.3 ? '#ffffff' : '#08060a';
  for (let t=0;t<=1;t+=.05) {const next=mix(color,toward,t);if (contrast(next,background)>=ratio) return next;}
  return toward;
}
/** Arranges cover colours into stage roles that keep both hands' targets readable. */
export function stagePalette(colors:string[],fallback:Palette):Palette {
  if (!colors.length) return fallback;
  const byLight=[...colors].sort((a,b)=>luminance(a)-luminance(b));
  const base=mix(byLight[0],'#08060a',luminance(byLight[0])>.03 ? .78 : .3);
  const bright=colors.filter(color=>color!==byLight[0]).sort((a,b)=>vivid(hexToRgb(b))-vivid(hexToRgb(a)));
  const primary=ensureContrast(bright[0] ?? fallback.primary,base,3.4);
  const far=(from:string[])=>[...bright,fallback.secondary,fallback.accent].filter(c=>!from.includes(c))
    .sort((a,b)=>Math.min(...from.map(f=>distance(hexToRgb(b),hexToRgb(f))))*(.5+vivid(hexToRgb(b)))-Math.min(...from.map(f=>distance(hexToRgb(a),hexToRgb(f))))*(.5+vivid(hexToRgb(a))));
  const secondary=ensureContrast(far([primary])[0] ?? fallback.secondary,base,3.4);
  const accent=ensureContrast(far([primary,secondary])[0] ?? fallback.accent,base,3.4);
  return {base,deep:mix(base,primary,.24),primary,secondary,accent,light:mix(byLight[byLight.length-1],'#ffffff',.72)};
}
/** Repairs a hand-picked palette rather than refusing it. */
export function safePalette(palette:Palette):Palette {
  const base=luminance(palette.base)>.08 ? mix(palette.base,'#08060a',.75) : palette.base;
  return {base,deep:palette.deep,primary:ensureContrast(palette.primary,base,3.2),secondary:ensureContrast(palette.secondary,base,3.2),
    accent:ensureContrast(palette.accent,base,3),light:ensureContrast(palette.light,base,9)};
}
export async function coverColors(cover:Blob) {
  const image=await createImageBitmap(cover,{resizeWidth:64,resizeHeight:64});
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=64;
  const context=canvas.getContext('2d',{willReadFrequently:true})!;
  context.drawImage(image,0,0);
  image.close();
  return dominantColors(context.getImageData(0,0,64,64).data);
}
