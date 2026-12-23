import {CasualResult,useCasualScore} from '../casual';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {PhysTrisCover} from '../arcade-art';
import {CameraRecovery,PreviewGuide,SetupStatus} from '../game-entry';
import {ScoreFeedback,ScoreValue,useScoreFeedback} from '../score-feedback';
import {mount} from './app.mjs';
import shell from './shell.html?raw';
import '../duel.css';
import './style.css';

const markup={__html:shell};

const gestures = [
  {id:'left',move:'Lean left',action:'Move left',head:19,arms:'M14 25L8 36 M27 27L31 39'},
  {id:'right',move:'Lean right',action:'Move right',head:35,arms:'M26 27L21 39 M40 25L46 36'},
  {id:'ccw',move:'Raise left hand',action:'Rotate left',head:27,arms:'M18 25L11 29L8 14 M36 25L40 39'},
  {id:'cw',move:'Raise right hand',action:'Rotate right',head:27,arms:'M18 25L14 39 M36 25L43 29L46 14'},
  {id:'drop',move:'Raise both hands',action:'Hard drop',head:27,arms:'M18 25L11 29L8 14 M36 25L43 29L46 14'},
];
function MotionGuide({check=false}:{check?:boolean}) {
  return <ul className="phystris-gesture-guide" aria-label="Motion controls">
    {gestures.map(({id,move,action,head,arms})=><li key={id}>
      <svg viewBox="0 0 54 48" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
        <circle cx={head} cy="12" r="6" fill="var(--lime)"/>
        <path d={`M${head} 20L27 37M${head-9} 25h18 ${arms}`}/>
      </svg>
      <strong>{move}</strong><span>{action}</span>
      {check && <span data-gesture={id} className="phystris-gesture-check">Try it</span>}
    </li>)}
  </ul>;
}

export default function PhysTris({chrome}:{chrome:ReactNode}) {
  const root=useRef<HTMLElement>(null);
  const sequence=useRef(0);
  const [host,setHost]=useState<HTMLElement>();
  const [playing,setPlaying]=useState(false);
  const [score,setScore]=useState(0);
  const [setup,setSetup]=useState<{loaded:boolean;waiting:boolean;tracking:boolean;ready:boolean;cue:string}>();
  const [error,setError]=useState<{message:string;retry:()=>void;back:()=>void}>();
  const {emit,clear,events}=useScoreFeedback();
  const casual=useCasualScore(()=>void emit(String(sequence.current++),'record'));
  useEffect(()=>{
    const current=root.current;
    if (!current) return;
    setHost(current);
    return mount(current,{
      setup:setSetup,score:setScore,playing:setPlaying,clear,
      startCasual:(mode,input)=>casual.start(mode?'casual-phystris-'+mode+'-'+input+'-v1':undefined),
      finishCasual:(mode,input,score)=>casual.finish(score,undefined,'casual-phystris-'+mode+'-'+input+'-v1'),
      points:points=>void emit(String(sequence.current++),'points',false,points),
      record:()=>void emit(String(sequence.current++),'record'),
      error:setError,
    });
  },[clear,emit]);
  const portal=(id:string,element:ReactNode)=>{
    const target=host?.querySelector('#phystris-'+id);
    return target ? createPortal(element,target) : null;
  };
  return <>{!playing && !setup && chrome}<main ref={root} className={'phystris '+(playing?'phystris-playing':setup?'game-preparing':'wrap challenge')} tabIndex={-1} dangerouslySetInnerHTML={markup}/>
    {setup && portal('setup-view',<SetupStatus {...setup} kicker={setup.ready?'Practice':'Get ready'} readyText="Try each move."
      guide="Face the camera with your shoulders and hands in view."/>)}
    {setup && portal('guide',<PreviewGuide live={setup.loaded} waiting={setup.waiting} tracking={setup.tracking} ready={setup.ready} stance="upper"/>)}
    {portal('art',<PhysTrisCover/>)}
    {portal('instructions',<MotionGuide/>)}
    {portal('tutorial-instructions',<MotionGuide check/>)}
    {portal('score-view',<ScoreValue value={score}/>)}
    {portal('feedback',<ScoreFeedback events={events.filter(event=>event.kind==='points')}/>)}
    {portal('casual-result',<CasualResult result={casual.result} game="phystris"/>)}
    {portal('record-feedback',<ScoreFeedback events={events.filter(event=>event.kind==='record')} result/>)}
    {error && <CameraRecovery error={error.message} retry={()=>{setError(undefined);error.retry();}}
      back={()=>{setError(undefined);error.back();}}/>}
  </>;
}
