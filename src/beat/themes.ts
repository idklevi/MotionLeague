import type {Palette,SectionKind} from './types';
import {seedOf} from './chart';

export type Sides = 'fins'|'ribs'|'blocks'|'blades'|'gates'|'shards'|'rig'|'pyramids'|'domes'|'arcades';
export type Focal = 'rose'|'gyro'|'totem'|'ribbon'|'portal'|'crystal'|'monoliths'|'diamond'|'mirrorball'|'halo';
/** Everything one section changes on stage. Values are blended, so every transition is continuous. */
export type Preset = {
  open:number; lift:number; glow:number; beams:number; led:number; push:number; tilt:number; shift:number; haze:number; crowd:number; confetti:number;
};
/** A venue is data: geometry modules, materials, lights and section behaviour. Adding one needs no engine change. */
export type Theme = {
  id:string; name:string; note:string; palette:Palette;
  sides:Sides; focal:Focal; floor:number; led:number; deck:'angular'|'round'|'steps'|'runway'; ink:string; brightness:number;
  lightRig:{count:number;spread:number;sway:number}; particles:'petals'|'sparks'|'confetti'|'embers'|'glimmer';
  sectionPresets:Partial<Record<SectionKind,Partial<Preset>>>;
};
export const basePresets:Record<SectionKind,Preset> = {
  intro:{open:.08,lift:.1,glow:.55,beams:.35,led:.5,push:-.35,tilt:0,shift:0,haze:.7,crowd:.35,confetti:0},
  verse:{open:.34,lift:.34,glow:.8,beams:.5,led:.75,push:0,tilt:.15,shift:0,haze:.5,crowd:.5,confetti:0},
  build:{open:.52,lift:.72,glow:.82,beams:.72,led:.8,push:.35,tilt:.5,shift:.35,haze:.6,crowd:.75,confetti:.1},
  chorus:{open:1,lift:1,glow:1.12,beams:1,led:1,push:.65,tilt:1,shift:1,haze:.45,crowd:1,confetti:1},
  bridge:{open:.16,lift:.55,glow:.6,beams:.4,led:.6,push:-.15,tilt:-.5,shift:.6,haze:.9,crowd:.4,confetti:.12},
  outro:{open:.55,lift:.25,glow:.6,beams:.5,led:.5,push:-.55,tilt:0,shift:.2,haze:.7,crowd:.7,confetti:.35},
};
const palette=(base:string,deep:string,primary:string,secondary:string,accent:string,light:string):Palette=>({base,deep,primary,secondary,accent,light});

export const themes:Theme[] = [
  {id:'crimson-rose',name:'Crimson Rose',note:'Black fins around a steel rose that opens at the chorus',
    palette:palette('#111111','#3a0a1c','#ff3d9a','#e0284a','#ffacd4','#fff1f7'),sides:'fins',focal:'rose',floor:0,led:0,deck:'angular',ink:'#050305',brightness:1,
    lightRig:{count:10,spread:1,sway:.5},particles:'petals',sectionPresets:{bridge:{shift:1}}},
  {id:'chrome-current',name:'Chrome Current',note:'A tunnel of curved ribs with spinning chrome rings',
    palette:palette('#151036','#2a1c74','#7d52ff','#1deef2','#f4f7ff','#f4f7ff'),sides:'ribs',focal:'gyro',floor:3,led:3,deck:'round',ink:'#080518',brightness:1.1,
    lightRig:{count:8,spread:.7,sway:1},particles:'sparks',sectionPresets:{verse:{tilt:.35},chorus:{haze:.7}}},
  {id:'candy-riot',name:'Candy Riot',note:'Giant speaker toys, discs and stars on a checker floor',
    palette:palette('#2b1440','#7a3fa8','#ff99c8','#9af0d3','#ffe574','#fffaf0'),sides:'blocks',focal:'totem',floor:4,led:4,deck:'steps',ink:'#1a0c28',brightness:1.75,
    lightRig:{count:6,spread:1.2,sway:.8},particles:'confetti',sectionPresets:{intro:{glow:.6,led:.55},verse:{glow:.8,confetti:.12},bridge:{glow:.7}}},
  {id:'serpent-neon',name:'Serpent Neon',note:'A coiled ribbon of light between curved blades',
    palette:palette('#0c090d','#4a0730','#ff2e93','#b3123d','#d9c7d4','#fff0f8'),sides:'blades',focal:'ribbon',floor:1,led:1,deck:'round',ink:'#030203',brightness:1,
    lightRig:{count:8,spread:.8,sway:1.3},particles:'embers',sectionPresets:{verse:{tilt:-.3}}},
  {id:'iron-monument',name:'Iron Monument',note:'Monumental gates and nested frames that spread with the drums',
    palette:palette('#141011','#4d0b10','#e8202f','#e3b04b','#ffe9c9','#fff6e8'),sides:'gates',focal:'portal',floor:2,led:2,deck:'steps',ink:'#060404',brightness:1.05,
    lightRig:{count:12,spread:1.3,sway:.25},particles:'embers',sectionPresets:{build:{lift:1},chorus:{push:.35}}},
  {id:'crystal-arena',name:'Crystal Arena',note:'Floating crystals above split ice, cool then warm',
    palette:palette('#150d22','#38205c','#39d5f0','#a274ff','#ffb27a','#f3f8ff'),sides:'shards',focal:'crystal',floor:5,led:5,deck:'angular',ink:'#08040f',brightness:1.1,
    lightRig:{count:8,spread:1,sway:.6},particles:'glimmer',sectionPresets:{chorus:{haze:.8}}},
  {id:'chrome-catwalk',name:'Chrome Catwalk',note:'An industrial runway with sliding chrome slabs',
    palette:palette('#131315','#3a3a44','#c9ced8','#8a4be0','#ff4f9e','#ffffff'),sides:'rig',focal:'monoliths',floor:6,led:6,deck:'runway',ink:'#050506',brightness:1.05,
    lightRig:{count:12,spread:.9,sway:.15},particles:'sparks',sectionPresets:{verse:{beams:.7}}},
  {id:'gold-geometry',name:'Gold Geometry',note:'Faceted panels turning around a giant cut diamond',
    palette:palette('#0d0c0f','#40143a','#ff4fa3','#f6c445','#ffffff','#ffffff'),sides:'pyramids',focal:'diamond',floor:7,led:7,deck:'angular',ink:'#040305',brightness:1.1,
    lightRig:{count:10,spread:1.1,sway:.7},particles:'glimmer',sectionPresets:{}},
  {id:'retro-disco',name:'Retro Disco',note:'A mirror ball, rounded arches and a lit dance floor',
    palette:palette('#2a1530','#8b3a4a','#ffb526','#2fd3c6','#ff8f7a','#fff3dc'),sides:'domes',focal:'mirrorball',floor:8,led:8,deck:'round',ink:'#170a1b',brightness:1.6,
    lightRig:{count:10,spread:1.2,sway:1.1},particles:'glimmer',sectionPresets:{intro:{glow:.6},verse:{glow:.85}}},
  {id:'golden-arches',name:'Golden Arches',note:'Layered glowing arcs with drifting light',
    palette:palette('#0f1433','#2b2f6b','#ffd27a','#ffb3cf','#cfd8ea','#fffaf0'),sides:'arcades',focal:'halo',floor:9,led:9,deck:'round',ink:'#070a1c',brightness:1.2,
    lightRig:{count:8,spread:.6,sway:.4},particles:'glimmer',sectionPresets:{verse:{haze:.8}}},
];
export const themeOf = (id:string) => themes.find(theme=>theme.id===id) ?? themes[0];
export const presetFor = (theme:Theme,kind:SectionKind):Preset => ({...basePresets[kind],...theme.sectionPresets[kind]});

// Stage suggestions from the project brief. Release builds drop this list.
const suggestions:[RegExp,string][] = import.meta.env.MODE==='deployment' ? [] : [
  [/pink\s*venom/i,'serpent-neon'],[/kill\s*this\s*love/i,'iron-monument'],[/how\s*you\s*like\s*that/i,'crystal-arena'],
  [/shut\s*down/i,'chrome-catwalk'],[/ddu.*du/i,'gold-geometry'],[/playing\s*with\s*fire/i,'crimson-rose'],[/dynamite/i,'retro-disco'],[/feel\s*special/i,'golden-arches'],
];
export function suggestTheme(title:string,_artist:string,fingerprint:string) {
  return suggestions.find(([pattern])=>pattern.test(title))?.[1] ?? themes[seedOf(fingerprint)%themes.length].id;
}
export function validateTheme(theme:Theme):string[] {
  const errors:string[]=[];
  if (!theme.id || !theme.name) errors.push('Theme needs an ID and a name.');
  if (Object.values(theme.palette).some(color=>!/^#[0-9a-f]{6}$/i.test(color))) errors.push('Theme palette has an invalid colour.');
  if (!(theme.floor>=0 && theme.floor<=9 && theme.led>=0 && theme.led<=9)) errors.push('Theme uses an unknown surface.');
  if (!(theme.lightRig.count>=0 && theme.lightRig.count<=14)) errors.push('Theme has too many lights.');
  return errors;
}
