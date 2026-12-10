import {useEffect,useRef,useState,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {PhysTrisCover} from '../arcade-art';
import {CameraRecovery} from '../game-entry';
import {ScoreFeedback,ScoreValue,useScoreFeedback} from '../score-feedback';
import {mount} from './app.mjs';
import shell from './shell.html?raw';
import '../duel.css';
import './style.css';

const markup={__html:shell};

export default function PhysTris({chrome}:{chrome:ReactNode}) {
  const root=useRef<HTMLElement>(null);
  const sequence=useRef(0);
  const [host,setHost]=useState<HTMLElement>();
  const [playing,setPlaying]=useState(false);
  const [score,setScore]=useState(0);
  const [error,setError]=useState<{message:string;retry:()=>void;back:()=>void}>();
  const {emit,clear,events}=useScoreFeedback();
  useEffect(()=>{
    const current=root.current;
    if (!current) return;
    setHost(current);
    return mount(current,{
      score:setScore,playing:setPlaying,clear,
      points:points=>void emit(String(sequence.current++),'points',false,points),
      record:()=>void emit(String(sequence.current++),'record'),
      error:setError,
    });
  },[clear,emit]);
  const portal=(id:string,element:ReactNode)=>{
    const target=host?.querySelector('#phystris-'+id);
    return target ? createPortal(element,target) : null;
  };
  return <>{!playing && chrome}<main ref={root} className="wrap challenge phystris" tabIndex={-1} dangerouslySetInnerHTML={markup}/>
    {portal('art',<PhysTrisCover/>)}
    {portal('score-view',<ScoreValue value={score}/>)}
    {portal('feedback',<ScoreFeedback events={events.filter(event=>event.kind==='points')}/>)}
    {portal('record-feedback',<ScoreFeedback events={events.filter(event=>event.kind==='record')} result/>)}
    {error && <CameraRecovery error={error.message} retry={()=>{setError(undefined);error.retry();}}
      back={()=>{setError(undefined);error.back();}}/>}
  </>;
}
