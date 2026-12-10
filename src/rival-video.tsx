import {useEffect,useRef,useState} from 'react';
import {competition} from './competition';

type VideoState={generation:number; mutual:boolean; host:boolean; ownConsent:boolean|null; offer:string|null; answer:string|null};
async function signal(room:string,action:string,generation?:number,sdp?:string):Promise<VideoState> {
  if(!competition) throw Error('Online service unavailable');
  const {data,error}=await competition.rpc('live_rival_video',{
    p_room:room,p_action:action,p_generation:generation??null,p_sdp:sdp??null,
  }).abortSignal(AbortSignal.timeout(3000));
  if(error) throw error;
  return data as unknown as VideoState;
}

function gather(peer:RTCPeerConnection,description:RTCSessionDescriptionInit) {
  return peer.setLocalDescription(description).then(()=>new Promise<string>((resolve,reject)=>{
    const done=()=>{
      if(peer.iceGatheringState!=='complete') return;
      clearTimeout(timer);
      peer.removeEventListener('icegatheringstatechange',done);
      resolve(peer.localDescription?.sdp ?? '');
    };
    const timer=setTimeout(()=>{
      peer.removeEventListener('icegatheringstatechange',done);
      reject(Error('Video negotiation timed out.'));
    },3500);
    peer.addEventListener('icegatheringstatechange',done);
    done();
  }));
}

export function RivalVideo({room,round,camera,playing,exit}:{
  room:string;round:string;camera:()=>MediaStream|null;playing:boolean;exit:()=>void;
}) {
  const video=useRef<HTMLVideoElement>(null);
  const peer=useRef<RTCPeerConnection>(null);
  const lease=useRef<number|null>(null);
  const epoch=useRef(0);
  const consent=useRef(false);
  const cameraRef=useRef(camera);
  cameraRef.current=camera;
  const [enabled,setEnabled]=useState(false);
  const [hidden,setHidden]=useState(false);
  const [status,setStatus]=useState('Video is off. Both players must opt in.');

  function close() {
    epoch.current++;
    peer.current?.close();
    peer.current=null;
    if(video.current) video.current.srcObject=null;
  }

  function revoke(action:'stop'|'report'|'block'='stop') {
    consent.current=false;
    lease.current=null;
    close();
    setEnabled(false);
    setStatus('Video is off.');
    return signal(room,action).catch(()=>null);
  }

  useEffect(()=>{
    let alive=true, busy=false;
    const tick=async()=>{
      if(busy || !consent.current) return;
      busy=true;
      const serial=epoch.current;
      try{
        let snapshot=await signal(room,'snapshot');
        if(!alive || serial!==epoch.current) return;
        const track=cameraRef.current()?.getVideoTracks()[0];
        if(snapshot.generation!==lease.current || !snapshot.ownConsent || track?.readyState!=='live' || document.hidden){
          void revoke();
          setStatus('Video stopped. Both players can opt in again.');
          return;
        }
        snapshot=await signal(room,'consent');
        if(!alive || serial!==epoch.current) return;
        if(!snapshot.ownConsent || snapshot.generation!==lease.current) {void revoke();return;}
        if(!snapshot.mutual){setStatus('Waiting for the other player to opt in.');return;}
        let connection=peer.current;
        if(!connection){
          if(!snapshot.host && !snapshot.offer) return;
          connection=new RTCPeerConnection({iceServers:[]});
          peer.current=connection;
          connection.addTrack(track);
          const active=connection;
          active.ontrack=event=>{
            if(peer.current===active && video.current) video.current.srcObject=new MediaStream([event.track]);
          };
          active.onconnectionstatechange=()=>{
            if(peer.current!==active) return;
            if(active.connectionState==='connected') setStatus('Video connected.');
            else if(active.connectionState==='failed' || active.connectionState==='disconnected'){
              void revoke();
              setStatus('Video disconnected. Opt in again to retry.');
            }
          };
          if(snapshot.host){
            const sdp=await gather(active,await active.createOffer());
            if(alive && serial===epoch.current) await signal(room,'offer',snapshot.generation,sdp);
          }else{
            await active.setRemoteDescription({type:'offer',sdp:snapshot.offer!});
            const sdp=await gather(active,await active.createAnswer());
            if(alive && serial===epoch.current) await signal(room,'answer',snapshot.generation,sdp);
          }
        }
        if(snapshot.host && snapshot.answer && !connection.remoteDescription){
          await connection.setRemoteDescription({type:'answer',sdp:snapshot.answer});
        }
      }catch{
        if(alive && serial===epoch.current){void revoke();setStatus('Video unavailable. The match can continue.');}
      }finally{busy=false;}
    };
    const timer=window.setInterval(()=>void tick(),850);
    const visibility=()=>{if(document.hidden && consent.current) void revoke();};
    document.addEventListener('visibilitychange',visibility);
    return ()=>{
      alive=false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange',visibility);
      close();
      if(consent.current) void signal(room,'stop').catch(()=>{});
      consent.current=false;
      lease.current=null;
    };
  },[room,round]);

  async function start() {
    if(!cameraRef.current()?.getVideoTracks().some(track=>track.readyState==='live')){
      setStatus('Enable your game camera first.');
      return;
    }
    const serial=++epoch.current;
    setEnabled(true);
    try{
      const snapshot=await signal(room,'consent');
      if(serial!==epoch.current) return;
      if(!snapshot.ownConsent) throw Error('An opponent must join first.');
      lease.current=snapshot.generation;
      consent.current=true;
      setStatus('Waiting for both players to connect.');
    }catch{
      if(serial===epoch.current){setEnabled(false);setStatus('Video unavailable. Join a private room with an opponent and retry.');}
    }
  }

  return <aside className={'rival-video'+(playing?' rival-playing':'')} aria-label="Live Rival video">
    <video ref={video} aria-label="Opponent video" hidden={hidden || !enabled} playsInline autoPlay muted/>
    <p role="status">{status}</p>
    <div className="controls rival-actions">
      {enabled ? <button onClick={()=>void revoke()}>Stop sharing video</button> :
        <button onClick={()=>void start()}>Share video with opponent</button>}
      <button onClick={()=>{void revoke();exit();}}>Exit Live Rival</button>
      <details><summary>Video options</summary>
        <div className="controls">
          <button aria-pressed={hidden} onClick={()=>setHidden(value=>!value)}>{hidden?'Show opponent':'Hide opponent'}</button>
          <button onClick={()=>void revoke('report').then(result=>setStatus(result?'Report saved. Video stopped.':'Report unavailable. Video stopped.'))}>Report</button>
          <button onClick={()=>void revoke('block').then(result=>{if(result)exit();else setStatus('Block unavailable. Video stopped.');})}>Block</button>
        </div>
      </details>
    </div>
    {!playing && <p>Video only. This pilot shares directly with your invited opponent on a reachable private network.</p>}
  </aside>;
}
