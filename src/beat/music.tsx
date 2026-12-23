import {useEffect,useMemo,useRef,useState,type Dispatch,type SetStateAction} from 'react';
import {beatAt,beatGrid,chartAlignment,notesPerMinute,sectionAt,validateChart,validateSections} from './chart';
import {Cover,StageArt} from './covers';
import {analyzeBuffer} from './jobs';
import {ImportError,LOCAL_BUILD,applyCharts,chartFor,chartStatus,deleteTrack,exportCharts,fingerprintOf,forgetAllFiles,forgetFile,importSong,paletteOf,roomFor,saveFile,saveTrack,storesSongs} from './library';
import {coverColors,isHex,stagePalette} from './palette';
import {deleteScores} from './scores';
import type {BeatSettings} from './settings';
import type {Show} from './show';
import {sideTargets,targetIds,targets} from './targets';
import {themeOf,themes} from './themes';
import {difficulties,difficultyNames,type Difficulty,type Note,type Palette,type SectionKind,type TargetId,type Track} from './types';
import {Dialog} from './ui';

type Props={
  show:Show;tracks:Track[];setTracks:Dispatch<SetStateAction<Track[]>>;files:Map<string,Blob>;kept:Set<string>;setKept:(ids:Set<string>)=>void;
  settings:BeatSettings;change:(value:Partial<BeatSettings>)=>void;buffer:(track:Track)=>Promise<AudioBuffer>;forget:(id:string)=>void;select:(id:string)=>void;close:()=>void;
};
type Job={name:string;state:'waiting'|'working'|'done'|'failed';message:string};
const kinds:SectionKind[]=['intro','verse','build','chorus','bridge','outro'];
const slots:[keyof Palette,string][]=[['base','Background'],['deep','Set'],['primary','Left hand'],['secondary','Right hand'],['accent','Accent'],['light','Light']];
const clockText=(ms:number)=>Math.floor(ms/60000)+':'+(ms/1000%60).toFixed(1).padStart(4,'0');
const audioFile=(file:File)=>/\.(mp3|m4a|aac|mp4|wav|flac|ogg|oga|opus)$/i.test(file.name) || file.type.startsWith('audio/');

export default function Music(props:Props) {
  const {show,tracks,setTracks,files,kept,setKept,settings,change,forget,select,close}=props, stores=LOCAL_BUILD && storesSongs();
  const [jobs,setJobs]=useState<Job[]>([]);
  const [editing,setEditing]=useState('');
  const [removing,setRemoving]=useState('');
  const [message,setMessage]=useState('');
  const busy=useRef(false), alive=useRef(true);
  useEffect(()=>{alive.current=true;return ()=>{alive.current=false;};},[]);

  const store=(track:Track)=>{
    setTracks(old=>old.some(item=>item.id===track.id) ? old.map(item=>item.id===track.id ? track : item) : [...old,track]);
    if (LOCAL_BUILD && stores) void saveTrack(track).catch(()=>setMessage('This browser could not save the change. It lasts until you close the page.'));
  };
  async function keep(id:string,file:Blob) {
    if (!LOCAL_BUILD) return;
    if (!await roomFor(file.size)) {setMessage('There is not enough browser storage to keep this file. It still plays until you close the page.');return;}
    try {await saveFile(id,file);setKept(new Set([...kept,id]));kept.add(id);} catch {setMessage('This browser could not keep the file. It still plays until you close the page.');}
  }
  async function add(list:FileList|null) {
    if (!list?.length || busy.current) return;
    const chosen=Array.from(list).filter(audioFile), skipped=list.length-chosen.length;
    if (!chosen.length) {setMessage('No audio files were found in your selection.');return;}
    busy.current=true;
    setMessage(skipped ? `${skipped} other file${skipped>1 ? 's were' : ' was'} skipped.` : '');
    const work:Job[]=chosen.map(file=>({name:file.name,state:'waiting',message:''}));
    const update=(i:number,value:Partial<Job>)=>{Object.assign(work[i],value);if (alive.current) setJobs(work.map(job=>({...job})));};
    update(0,{});
    let known=tracks;
    // One at a time: a decoded song needs a lot of memory.
    for (let i=0;i<chosen.length && alive.current;i++) {
      const file=chosen[i];
      update(i,{state:'working',message:'Reading'});
      try {
        await show.audio.open();
        const fingerprint=file.size && file.size<=150*1024*1024 ? await fingerprintOf(await file.arrayBuffer()) : '';
        let track=known.find(item=>item.fingerprint===fingerprint);
        if (track) update(i,{state:'done',message:'Already added. Audio connected again.'});
        else {
          update(i,{message:'Finding the beat'});
          track=(await importSong(file,data=>show.audio.decode(data))).track;
          known=[...known,track];
          store(track);
          update(i,{state:'done',message:`${Math.round(track.timing.bpm)} BPM. Check the beat in Edit.`});
        }
        files.set(track.id,file);
        forget(track.id);
        if (LOCAL_BUILD && stores && settings.keepFiles) await keep(track.id,file);
        if (i===0) select(track.id);
      } catch (error) {update(i,{state:'failed',message:error instanceof ImportError ? error.message : 'This file could not be added.'});}
    }
    busy.current=false;
  }
  async function toggleKeep(on:boolean) {
    change({keepFiles:on});
    if (on) for (const [id,file] of files) await keep(id,file);
  }
  const track=tracks.find(item=>item.id===editing);
  if (track) return <Editor {...props} track={track} store={store} back={()=>{show.quit();setEditing('');}}/>;
  return <Dialog title="My Music" close={close} className="beat-wide">
    <p>{stores ? 'Songs stay on this computer. Nothing is uploaded.' : 'Songs play on this device and are never uploaded. They are gone when you close or reload the page.'}</p>
    <div className="controls">
      <label className="button primary beat-file">Add songs<input type="file" multiple accept="audio/*,.mp3,.m4a,.aac,.wav,.flac,.ogg,.opus" onChange={event=>{void add(event.currentTarget.files);event.currentTarget.value='';}}/></label>
      <label className="button beat-file">Add a folder<input type="file" multiple ref={input=>{input?.setAttribute('webkitdirectory','');}} onChange={event=>{void add(event.currentTarget.files);event.currentTarget.value='';}}/></label>
    </div>
    {LOCAL_BUILD && stores && <><label className="beat-switch"><input type="checkbox" checked={settings.keepFiles} onChange={event=>void toggleKeep(event.currentTarget.checked)}/> Keep audio files in this browser</label>
    <p className="beat-hint">{settings.keepFiles ? 'Songs are ready the next time you open the game.' : 'Song details and charts are remembered. Audio files need to be added again after you close the page.'}</p></>}
    {message && <p className="beat-note" role="status">{message}</p>}
    {jobs.length>0 && <ul className="beat-jobs" aria-live="polite">{jobs.map((job,i)=><li key={i} data-state={job.state}><strong>{job.name}</strong><span>{job.message || 'Waiting'}</span></li>)}</ul>}
    {tracks.length>0 && <ul className="beat-library">{tracks.map(item=><li key={item.id}><Cover track={item}/><span><strong>{item.title}</strong>
      <small>{[item.artist,Math.round(item.timing.bpm)+' BPM',themeOf(item.themeId).name,kept.has(item.id) ? 'kept' : files.has(item.id) ? 'loaded' : 'audio missing'].filter(Boolean).join(' · ')}</small></span>
      {removing===item.id ? <span className="controls"><button onClick={()=>{setRemoving('');files.delete(item.id);forget(item.id);kept.delete(item.id);setKept(new Set(kept));setTracks(old=>old.filter(other=>other.id!==item.id));
          if (!LOCAL_BUILD || !stores) deleteScores(item.id);else void deleteTrack(item.id).catch(()=>setMessage('The song could not be deleted from storage.'));}}>Delete song and scores</button><button className="quiet" onClick={()=>setRemoving('')}>Keep</button></span> :
        <span className="controls"><button onClick={()=>setEditing(item.id)}>Edit</button><button className="quiet" onClick={()=>setRemoving(item.id)}>Delete</button></span>}</li>)}</ul>}
    {LOCAL_BUILD && kept.size>0 && <button className="quiet" onClick={()=>{void forgetAllFiles().then(()=>{setKept(new Set());kept.clear();change({keepFiles:false});setMessage('Kept audio files were removed. Song details and charts remain.');});}}>Remove all kept audio files</button>}
  </Dialog>;
}

function Editor({show,track,store,back,buffer,files,kept,select,close}:Props & {track:Track;store:(track:Track)=>void;back:()=>void}) {
  const [tab,setTab]=useState<'details'|'chart'>('details');
  const [message,setMessage]=useState('');
  const set=(value:Partial<Track>)=>store({...track,...value});
  const palette=paletteOf(track);
  async function cover(file?:File) {
    if (!file) return;
    try {
      if (file.size>12*1024*1024) throw Error('large');
      set({cover:file,palette:stagePalette(await coverColors(file),themeOf(track.themeId).palette)});
      setMessage('Colors updated from the cover.');
    } catch {setMessage('This image could not be read. Try a JPG or PNG under 12 MB.');}
  }
  return <Dialog title={track.title} close={back} className="beat-wide">
    <div className="beat-pick beat-tabs" role="group" aria-label="Editor"><button aria-pressed={tab==='details'} onClick={()=>{show.quit();setTab('details');}}>Details and stage</button><button aria-pressed={tab==='chart'} onClick={()=>setTab('chart')}>Beat and chart</button></div>
    {tab==='details' ? <>
      <div className="beat-details"><div className="beat-cover-edit"><Cover track={track}/>
        <label className="button quiet beat-file">Choose cover<input type="file" accept="image/*" onChange={event=>{void cover(event.currentTarget.files?.[0]);event.currentTarget.value='';}}/></label>
        {track.cover && <button className="quiet" onClick={()=>set({cover:undefined})}>Remove cover</button>}</div>
        <div className="beat-fields">{([['title','Title'],['artist','Artist'],['album','Album']] as const).map(([key,label])=><label key={key}>{label}<input maxLength={120} defaultValue={track[key]} onBlur={event=>{
          const value=event.currentTarget.value.trim();if (value!==track[key] && (value || key!=='title')) set({[key]:value});}}/></label>)}</div></div>
      <h3>Colors</h3>
      <div className="beat-swatches">{slots.map(([slot,label])=><label key={slot}><input type="color" value={palette[slot]} onChange={event=>{const color=event.currentTarget.value;if (isHex(color)) set({palette:{...palette,[slot]:color}});}}/>{label}</label>)}</div>
      <div className="controls"><button className="quiet" disabled={!track.cover} onClick={()=>void cover(track.cover as File)}>Use cover colors</button><button className="quiet" onClick={()=>set({palette:undefined})}>Use stage colors</button></div>
      <h3>Stage</h3>
      <div className="beat-venues">{themes.map(theme=><button key={theme.id} aria-pressed={theme.id===track.themeId} title={theme.note} onClick={()=>{set({themeId:theme.id});show.setTrack({...track,themeId:theme.id});}}>
        <StageArt theme={theme.id} palette={track.palette ? palette : theme.palette}/><span>{theme.name}</span></button>)}</div>
      {message && <p className="beat-note" role="status">{message}</p>}
    </> : <ChartEditor {...{show,track,store,buffer}} loaded={files.has(track.id) || kept.has(track.id)}/>}
    <div className="controls"><button className="primary" onClick={()=>{select(track.id);close();}}>Done</button><button className="quiet" onClick={back}>All songs</button></div>
  </Dialog>;
}

function ChartEditor({show,track,store,buffer,loaded}:{show:Show;track:Track;store:(track:Track)=>void;buffer:Props['buffer'];loaded:boolean}) {
  const [difficulty,setDifficulty]=useState<Difficulty>('beginner');
  const [at,setAt]=useState(track.excerpt?.startMs ?? 0);
  const [playing,setPlaying]=useState(false);
  const [chosen,setChosen]=useState('');
  const [message,setMessage]=useState('');
  const [heard,setHeard]=useState(0);
  const [taps,setTaps]=useState<number[]>([]);
  const wave=useRef<HTMLCanvasElement>(null), overview=useRef<HTMLCanvasElement>(null);
  const position=useRef(at), current=useRef(track);
  current.current=track;
  const full=useMemo(()=>chartFor({...track,excerpt:undefined},difficulty),[track,difficulty]);
  const chart=useMemo(()=>chartFor(track,difficulty),[track,difficulty]);
  const errors=useMemo(()=>validateChart(full),[full]);
  const beats=useMemo(()=>beatGrid(track.timing,track.durationMs),[track.timing,track.durationMs]);
  const fit=useMemo(()=>chartAlignment(full.notes,track.curves),[full,track.curves]);
  const note=full.notes.find(item=>item.id===chosen);
  const WINDOW=9000;

  const paint=(time:number)=>{
    const {curves,sections,durationMs,excerpt}=current.current;
    for (const [canvas,from,span,detail] of [[wave.current,Math.max(-1000,time-WINDOW*.35),WINDOW,true],[overview.current,0,durationMs,false]] as const) {
      if (!canvas) continue;
      const w=canvas.clientWidth, h=canvas.clientHeight, ratio=Math.min(2,devicePixelRatio), c=canvas.getContext('2d')!;
      if (canvas.width!==Math.round(w*ratio)) {canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);}
      c.setTransform(ratio,0,0,ratio,0,0);
      const x=(ms:number)=>(ms-from)/span*w;
      c.fillStyle='#18151b';c.fillRect(0,0,w,h);
      const tints:Record<SectionKind,string>={intro:'#4a4a7a',verse:'#49008c',build:'#a24b00',chorus:'#b0006b',bridge:'#00717d',outro:'#4f4f4f'};
      for (const section of sections) {
        c.fillStyle=tints[section.kind]+'aa';c.fillRect(x(section.startMs),0,x(section.endMs)-x(section.startMs)-1,h);
        if (detail || x(section.endMs)-x(section.startMs)>46) {c.fillStyle='#fff';c.font='700 11px system-ui';c.fillText(section.kind,Math.max(4,x(section.startMs)+4),12);}
      }
      c.fillStyle='#fff9ed99';
      for (let px=0;px<w;px+=2) {
        const ms=from+px/w*span, i=Math.round(ms/1000*curves.rate), step=Math.max(1,Math.round(span/w*2/1000*curves.rate));
        let level=0;
        for (let k=i;k<i+step && k<curves.level.length;k++) level=Math.max(level,curves.level[Math.max(0,k)]);
        const size=ms<0 || ms>durationMs ? 0 : level/255*h*.34;
        c.fillRect(px,h*.5-size,1.5,size*2);
      }
      if (detail) {
        beats.forEach((beat,i)=>{if (beat<from || beat>from+span) return;const bar=((i-current.current.timing.downbeat)%4+4)%4===0;c.fillStyle=bar ? '#ffd900' : '#ffffff55';c.fillRect(x(beat),h*(bar ? .16 : .3),bar ? 2 : 1,h*(bar ? .84 : .5));});
        for (const item of full.notes) {
          if (item.hitTimeMs<from || item.hitTimeMs>from+span) continue;
          const row=(item.hand==='L' ? 0 : 3)+sideTargets[item.hand].indexOf(item.targetId), px=x(item.hitTimeMs), py=h*(.22+row*.135);
          c.beginPath();
          if (item.hand==='L') {c.moveTo(px,py-7);c.lineTo(px+7,py);c.lineTo(px,py+7);c.lineTo(px-7,py);c.closePath();} else c.arc(px,py,6,0,Math.PI*2);
          c.fillStyle=item.hand==='L' ? '#ff5cae' : '#1deef2';c.fill();
          c.lineWidth=item.id===chosen ? 4 : 1.5;c.strokeStyle=item.id===chosen ? '#ffd900' : '#18151b';c.stroke();
        }
      }
      if (excerpt) {c.fillStyle='#000a';c.fillRect(0,0,Math.max(0,x(excerpt.startMs)),h);c.fillRect(x(excerpt.endMs),0,w,h);}
      c.fillStyle='#a7d82e';c.fillRect(x(time)-1.5,0,3,h);
    }
  };
  useEffect(()=>{if (!playing) paint(position.current=at);});
  useEffect(()=>{
    if (!playing) return;
    let frame=0, next=position.current, last=performance.now(), listened=0;
    const marks=[...full.notes.map(item=>({at:item.hitTimeMs,strong:true})),...beats.map(beat=>({at:beat,strong:false}))].sort((a,b)=>a.at-b.at);
    const tick=()=>{
      const now=performance.now(), time=show.audio.now(now);
      show.audio.sync(now);
      if (!show.audio.sources) {setPlaying(false);setAt(Math.max(0,Math.min(track.durationMs,position.current)));return;}
      position.current=Math.max(0,time);
      // Look a little ahead so clicks are scheduled on the audio clock and not on this frame.
      for (const mark of marks) if (mark.at>=next && mark.at<time+180) show.audio.clickAtSong(mark.at,mark.strong);
      next=Math.max(next,time+180);
      listened+=Math.min(100,now-last);last=now;
      paint(time);
      frame=requestAnimationFrame(tick);
    };
    frame=requestAnimationFrame(tick);
    return ()=>{cancelAnimationFrame(frame);setHeard(value=>value+listened);};
  },[playing,full,beats]);
  useEffect(()=>()=>{show.audio.pause();},[show]);

  async function toggle() {
    if (playing) {show.audio.pause();setPlaying(false);setAt(position.current);return;}
    try {
      await show.audio.open();
      show.audio.play(await buffer(track),position.current);
      setPlaying(true);setMessage('');
    } catch {setMessage('Add this song’s audio file again to listen.');}
  }
  const seek=(time:number)=>{if (playing) {show.audio.pause();setPlaying(false);}position.current=Math.max(0,Math.min(track.durationMs-1000,time));setAt(position.current);};
  const save=(value:Partial<Track>)=>{setHeard(0);store({...track,...value});};
  const edit=(notes:Note[])=>save({edits:{...track.edits,[difficulty]:[...notes].sort((a,b)=>a.hitTimeMs-b.hitTimeMs || a.hand.localeCompare(b.hand))}});
  /** Moving the beat also moves every hand-edited note, so an offset fix never undoes chart work. */
  function shift(ms:number) {
    const move=(notes?:Note[])=>notes?.map(item=>({...item,hitTimeMs:item.hitTimeMs+ms})).filter(item=>item.hitTimeMs>0 && item.hitTimeMs<track.durationMs);
    const edits=Object.fromEntries(Object.entries(track.edits).map(([key,notes])=>[key,move(notes)])) as Track['edits'];
    save({timing:{...track.timing,firstBeatMs:Math.round(track.timing.firstBeatMs+ms),...track.timing.beats ? {beats:track.timing.beats.map(beat=>beat+ms)} : {}},edits});
  }
  function tempo(bpm:number) {
    if (!(bpm>=40 && bpm<=260)) return;
    const step=60000/bpm, first=((track.timing.firstBeatMs%step)+step)%step;
    save({timing:{bpm:Math.round(bpm*1000)/1000,firstBeatMs:Math.round(first),downbeat:track.timing.downbeat%4},edits:{}});
  }
  function tap(stamp:number) {
    const time=show.audio.now(stamp), list=taps.length && time-taps[taps.length-1]>2500 ? [time] : [...taps,time].slice(-24);
    setTaps(list);
    if (list.length<8) return;
    // Least squares through the taps gives both tempo and phase.
    const n=list.length, mx=(n-1)/2, my=list.reduce((a,b)=>a+b)/n;
    const step=list.reduce((sum,value,i)=>sum+(i-mx)*(value-my),0)/list.reduce((sum,_v,i)=>sum+(i-mx)**2,0), first=my-step*mx;
    if (step>230 && step<1500) setMessage(`Tapped tempo: ${(60000/step).toFixed(1)} BPM`);
    tapped.current={bpm:60000/step,first};
  }
  const tapped=useRef<{bpm:number;first:number}|undefined>(undefined);
  function split() {
    const time=Math.round(beats[Math.max(0,Math.round(beatAt(beats,position.current)))] ?? position.current), section=sectionAt(track.sections,time);
    if (!section || time-section.startMs<2000 || section.endMs-time<2000) {setMessage('Move the playhead at least two seconds away from other section edges.');return;}
    save({sections:track.sections.flatMap(item=>item===section ? [{...item,endMs:time},{...item,startMs:time,transitionMs:Math.round(60000/track.timing.bpm)}] : [item])});
  }
  function addNote(targetId:TargetId) {
    const near=Math.round(beatAt(beats,position.current)*2)/2, i=Math.floor(near), base=beats[i];
    if (base===undefined) return;
    const time=Math.round(base+(near-i)*((beats[i+1] ?? base+60000/track.timing.bpm)-base)), id='e'+time+targetId;
    edit([...full.notes.filter(item=>item.id!==id),{id,hitTimeMs:time,hand:targets[targetId].hand,targetId,type:'tap'}]);
    setChosen(id);
  }
  const replace=(value:Partial<Note>)=>edit(full.notes.map(item=>item.id===chosen ? {...item,...value,...value.hitTimeMs!==undefined && item.pairId ? {type:'tap' as const,pairId:undefined} : {}} :
    value.hitTimeMs!==undefined && note?.pairId && item.pairId===note.pairId ? {...item,type:'tap' as const,pairId:undefined} : item));
  function remove() {edit(full.notes.filter(item=>item.id!==chosen).map(item=>note?.pairId && item.pairId===note.pairId ? {...item,type:'tap' as const,pairId:undefined} : item));setChosen('');}
  const status=chartStatus(track,chart), sectionErrors=validateSections(track.sections,track.durationMs);
  const enough=heard>20000;

  return <div className="beat-editor">
    <canvas ref={wave} className="beat-wave" aria-label="Song waveform with beats, sections and notes" role="img" onPointerDown={event=>{
      const box=event.currentTarget.getBoundingClientRect(), from=Math.max(-1000,position.current-WINDOW*.35), ms=from+(event.clientX-box.left)/box.width*WINDOW;
      const y=(event.clientY-box.top)/box.height;
      const hit=full.notes.map(item=>({item,away:Math.hypot((item.hitTimeMs-ms)/WINDOW*box.width,(y-(.22+((item.hand==='L' ? 0 : 3)+sideTargets[item.hand].indexOf(item.targetId))*.135))*box.height)})).sort((a,b)=>a.away-b.away)[0];
      if (hit && hit.away<14) setChosen(hit.item.id);else {setChosen('');seek(ms);}
    }}/>
    <canvas ref={overview} className="beat-overview" aria-hidden="true" onPointerDown={event=>{const box=event.currentTarget.getBoundingClientRect();seek((event.clientX-box.left)/box.width*track.durationMs);}}/>
    <div className="controls"><button className="primary" disabled={!loaded} onClick={()=>void toggle()}>{playing ? 'Pause' : 'Listen with clicks'}</button>
      <button className="quiet" onClick={()=>seek(position.current-60000/track.timing.bpm*4)}>Back one bar</button><button className="quiet" onClick={()=>seek(position.current+60000/track.timing.bpm*4)}>Forward one bar</button><output>{clockText(at)}</output></div>
    {message && <p className="beat-note" role="status">{message}</p>}
    <h3>Beat</h3>
    <div className="beat-fields beat-timing"><label>BPM<input key={track.timing.bpm} type="number" min={40} max={260} step={.01} defaultValue={Number(track.timing.bpm.toFixed(2))} onBlur={event=>{const bpm=Number(event.currentTarget.value);if (Math.abs(bpm-track.timing.bpm)>.004) tempo(bpm);}}/></label>
      <label>First beat (ms)<input key={'f'+track.timing.firstBeatMs} type="number" step={1} defaultValue={Math.round(track.timing.firstBeatMs)} onBlur={event=>{const change=Number(event.currentTarget.value)-Math.round(track.timing.firstBeatMs);if (change && Math.abs(change)<5000) shift(change);}}/></label></div>
    <div className="controls"><button className="quiet" onClick={()=>shift(-10)}>10 ms earlier</button><button className="quiet" onClick={()=>shift(10)}>10 ms later</button>
      <button className="quiet" onClick={()=>save({timing:{...track.timing,downbeat:(track.timing.downbeat+1)%4}})}>Move bar line</button>
      <button className="quiet" onClick={()=>tempo(track.timing.bpm/2)}>Half tempo</button><button className="quiet" onClick={()=>tempo(track.timing.bpm*2)}>Double tempo</button>
      <button disabled={!playing} onPointerDown={event=>tap(event.timeStamp)}>Tap the beat</button>
      <button disabled={taps.length<8} onClick={()=>{const found=tapped.current;if (!found) return;const step=60000/found.bpm;setTaps([]);save({timing:{bpm:Math.round(found.bpm*1000)/1000,firstBeatMs:Math.round(((found.first%step)+step)%step),downbeat:0},edits:{}});}}>Use tapped beat</button>
      <button className="quiet" disabled={!loaded} onClick={()=>{setMessage('Finding the beat again');void buffer(track).then(data=>analyzeBuffer(data,track.timing.bpm)).then(result=>{save({timing:result.timing,sections:result.sections,edits:{}});setMessage('Beat found again near this tempo.');}).catch(()=>setMessage('The song could not be analysed.'));}}>Find beat near this BPM</button></div>
    <h3>Sections</h3>
    <ol className="beat-sections">{track.sections.map((section,i)=><li key={section.startMs}><button className="quiet" onClick={()=>seek(section.startMs)}>{clockText(section.startMs)}</button>
      <select aria-label={'Section '+(i+1)+' type'} value={section.kind} onChange={event=>save({sections:track.sections.map((item,k)=>k===i ? {...item,kind:event.target.value as SectionKind} : item)})}>{kinds.map(kind=><option key={kind}>{kind}</option>)}</select>
      {i>0 && <button className="quiet" onClick={()=>save({sections:track.sections.flatMap((item,k)=>k===i ? [] : k===i-1 ? [{...item,endMs:section.endMs}] : [item])})}>Join with previous</button>}</li>)}</ol>
    <div className="controls"><button onClick={split}>Split at playhead</button>
      <button className="quiet" onClick={()=>{const startMs=Math.round(position.current), endMs=Math.min(track.durationMs,Math.max(track.excerpt?.endMs ?? 0,startMs+30000));save({excerpt:{startMs,endMs}});}}>Start song here</button>
      <button className="quiet" onClick={()=>{const endMs=Math.round(position.current), startMs=track.excerpt?.startMs ?? 0;if (endMs-startMs<8000) setMessage('An excerpt needs at least eight seconds.');else save({excerpt:{startMs:startMs,endMs}});}}>End song here</button>
      <button className="quiet" disabled={!track.excerpt} onClick={()=>save({excerpt:undefined})}>Use full song</button></div>
    <h3>Notes</h3>
    <div className="beat-pick beat-tabs" role="group" aria-label="Difficulty">{difficulties.map(value=><button key={value} aria-pressed={value===difficulty} onClick={()=>{setChosen('');setHeard(0);setDifficulty(value);}}>{difficultyNames[value]}</button>)}</div>
    <p>{full.notes.length} notes, {Math.round(notesPerMinute(full))} per minute. {Math.round(fit.matched*100)}% land near a detected sound, typically {Math.abs(Math.round(fit.medianMs))} ms away.</p>
    {note ? <div className="controls"><strong>{clockText(note.hitTimeMs)}</strong><select aria-label="Target" value={note.targetId} onChange={event=>{const targetId=event.target.value as TargetId;replace({targetId,hand:targets[targetId].hand});}}>
        {(note.pairId ? sideTargets[note.hand] : targetIds).map(id=><option key={id} value={id}>{targets[id].name}</option>)}</select>
      <button className="quiet" onClick={()=>replace({hitTimeMs:note.hitTimeMs-10})}>10 ms earlier</button><button className="quiet" onClick={()=>replace({hitTimeMs:note.hitTimeMs+10})}>10 ms later</button><button className="quiet" onClick={remove}>Delete note</button></div> :
      <div className="controls"><span>Add at playhead:</span>{targetIds.map(id=><button className="quiet" key={id} onClick={()=>addNote(id)}>{targets[id].name}</button>)}</div>}
    {[...sectionErrors,...errors].length>0 && <ul className="beat-note" role="alert">{[...sectionErrors,...errors].slice(0,4).map(error=><li key={error}>{error}</li>)}</ul>}
    <div className="controls"><button disabled={status==='reviewed' || !enough || errors.length>0} onClick={()=>store({...track,reviewed:{...track.reviewed,[difficulty]:chart.chartVersion}})}>{status==='reviewed' ? 'Reviewed ✓' : 'Mark reviewed'}</button>
      <button className="quiet" disabled={!track.edits[difficulty]} onClick={()=>save({edits:{...track.edits,[difficulty]:undefined}})}>Rebuild automatic notes</button>
      <button className="quiet" onClick={()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(exportCharts(track))],{type:'application/json'})), link=document.createElement('a');link.href=url;link.download='beat-strike-chart-'+track.fingerprint.slice(0,8)+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}}>Export chart</button>
      <label className="button quiet beat-file">Import chart<input type="file" accept="application/json,.json" onChange={event=>{const file=event.currentTarget.files?.[0];event.currentTarget.value='';
        if (file) void file.text().then(text=>{store(applyCharts(track,JSON.parse(text)));setMessage('Chart imported.');}).catch(error=>setMessage(error instanceof ImportError ? error.message : 'This is not a Beat Strike chart file.'));}}/></label></div>
    {status!=='reviewed' && !enough && <p className="beat-hint">Listen with clicks for at least 20 seconds before marking a chart as reviewed.</p>}
  </div>;
}
