import {CasualResult,useCasualScore} from '../casual';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {PhysTrisCover} from '../arcade-art';
import {CameraRecovery,PreviewGuide,SetupStatus} from '../game-entry';
import {ScoreValue} from '../score-feedback';
import {mount} from './app.mjs';
import {KeyGuide,Pads,PoseGuide,TouchGuide} from './guide';
import shell from './shell.html?raw';
import '../duel.css';
import './style.css';

const markup={__html:shell};
// A record is already marked on the result ticket and in the leaderboard line.
const ignore=()=>{};

export default function PhysTris({chrome}:{chrome:ReactNode}) {
  const root=useRef<HTMLElement>(null);
  const [host,setHost]=useState<HTMLElement>();
  const [playing,setPlaying]=useState(false);
  const [score,setScore]=useState(0);
  const [setup,setSetup]=useState<{loaded:boolean;waiting:boolean;tracking:boolean;ready:boolean;cue:string}>();
  const [error,setError]=useState<{message:string;retry:()=>void;back:()=>void}>();
  const casual=useCasualScore(ignore);
  const online=useRef(casual);
  online.current=casual;
  useEffect(()=>{
    const current=root.current;
    if (!current) return;
    setHost(current);
    return mount(current,{
      setup:setSetup,score:setScore,playing:setPlaying,
      startCasual:(mode,input)=>online.current.start(mode?'casual-phystris-'+mode+'-'+input+'-v1':undefined),
      finishCasual:(mode,input,score)=>online.current.finish(score,undefined,'casual-phystris-'+mode+'-'+input+'-v1'),
      error:setError,
    });
  },[]);
  const portal=(id:string,element:ReactNode)=>{
    const target=host?.querySelector('#phystris-'+id);
    return target ? createPortal(element,target) : null;
  };
  return <>{!playing && !setup && chrome}<main ref={root} className={'phystris '+(playing?'phystris-playing':setup?'game-preparing':'wrap challenge')} tabIndex={-1} dangerouslySetInnerHTML={markup}/>
    {setup && portal('setup-view',<SetupStatus {...setup} kicker={setup.ready?'Practice':'Get ready'} readyText="Try each move."
      guide="Face the camera with your shoulders and hands in view."/>)}
    {setup && portal('guide',<PreviewGuide live={setup.loaded} waiting={setup.waiting} tracking={setup.tracking} ready={setup.ready} stance="upper"/>)}
    {portal('art',<PhysTrisCover/>)}
    {host && Array.from(host.querySelectorAll('[data-guides]')).map((target,index)=>createPortal(<><PoseGuide/><KeyGuide/><TouchGuide/></>,target,'guide'+index))}
    {portal('tutorial-instructions',<PoseGuide check/>)}
    {portal('pads-left',<Pads actions={['left','right','hold','down']}/>)}
    {portal('pads-right',<Pads actions={['ccw','cw','drop']}/>)}
    {portal('score-view',<ScoreValue value={score}/>)}
    {portal('casual-result',<CasualResult result={casual.result} game="phystris"/>)}
    {error && <CameraRecovery error={error.message} retry={()=>{setError(undefined);error.retry();}}
      back={()=>{setError(undefined);error.back();}}/>}
  </>;
}
