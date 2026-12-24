export type Hand = 'L'|'R';
export type TargetId = 'LH'|'LM'|'LL'|'RH'|'RM'|'RL';
export type Difficulty = 'beginner'|'standard'|'advanced';
export type InputMode = 'camera'|'camera-comfort'|'keyboard'|'touch';
export type SectionKind = 'intro'|'verse'|'build'|'chorus'|'bridge'|'outro';
export type Section = {startMs:number; endMs:number; kind:SectionKind; transitionMs:number};
/** `beats` is an explicit tempo map for recordings whose tempo moves. Without it the tempo is constant. */
export type Timing = {bpm:number; firstBeatMs:number; downbeat:number; beats?:number[]};
export type Note = {id:string; hitTimeMs:number; hand:Hand; targetId:TargetId; type:'tap'|'double'; pairId?:string};
export type Chart = {
  trackId:string; fingerprint:string; chartVersion:string; difficulty:Difficulty;
  approachMs:number; durationMs:number; notes:Note[];
};
/** Compact onset curves kept with a track, so charts can be rebuilt without the audio. */
export type Curves = {rate:number; onset:Uint8Array; low:Uint8Array; peaks:Uint8Array; level:Uint8Array};
export type Palette = {base:string; deep:string; primary:string; secondary:string; accent:string; light:string};
export type Excerpt = {startMs:number; endMs:number};
export type Track = {
  id:string; fingerprint:string; title:string; artist:string; album:string; durationMs:number;
  origin:'original'|'local'; timing:Timing; sections:Section[]; curves:Curves;
  themeId:string; palette?:Palette; cover?:Blob; excerpt?:Excerpt;
  /** Hand edits replace the generated notes for one difficulty. */
  edits:Partial<Record<Difficulty,Note[]>>; reviewed:Partial<Record<Difficulty,string>>;
  confidence:number; addedAt:number; fileName?:string; bytes?:number;
};
export const difficulties:Difficulty[] = ['beginner','standard','advanced'];
export const difficultyNames:Record<Difficulty,string> = {beginner:'Beginner',standard:'Standard',advanced:'Advanced'};
export const modeNames:Record<InputMode,string> = {camera:'Camera','camera-comfort':'Camera, short reach',keyboard:'Keyboard',touch:'Touch'};
