import {useEffect,useRef,type ReactNode} from 'react';
import {AudioSettings} from '../audio-settings';

export type Panel='skins'|'boards'|'theme'|'mission'|'achievement'|'settings'|'help';
export const titles:Record<Panel,string>={
  skins:'Characters',boards:'Hoverboards',theme:'Environments',mission:'Goals',achievement:'Achievements',
  settings:'Sound',help:'Controls',
};
type Equipment={id:string;name:string;owned:boolean;selected:boolean;cost:number;colors:number[]};
export type Profile={
  coins:number;best:number;skins:Equipment[];boards:Equipment[];themes:{name:string;colors:number[]}[];theme:number;
  missions:{id:string;title:string;desc:string;current:number;target:number;isCompleted:boolean;isClaimed:boolean;reward:number}[];
  achievements:{id:string;title:string;desc:string;current:number;req:number;isClaimed:boolean;rewardLabel:string}[];
};

const hex=(color:number)=>'#'+color.toString(16).padStart(6,'0');
function Swatch({colors}:{colors:number[]}) {
  return <span className="sprint-swatch" aria-hidden="true">{colors.map((color,index)=><i key={index} style={{background:hex(color)}}/>)}</span>;
}

function Goal({title,desc,value,goal,done,isClaimed,reward,claim}:{title:string;desc:string;value:number;goal:number;done:boolean;isClaimed:boolean;reward:string;claim:()=>void}) {
  const shown=Math.min(value,goal);
  return <li><div><strong>{title}</strong><p>{desc}</p>
    {!isClaimed&&<progress aria-label={title+' progress'} max={goal} value={shown}/>}</div>
    {isClaimed?<span className="chip tracking">Done ✓</span>:done?<button className="primary" onClick={claim}>Claim {reward}</button>:
      <span className="sprint-tally">{Math.floor(shown).toLocaleString()} / {goal.toLocaleString()}</span>}</li>;
}

export function SprintDialog({title,close,children}:{title:string;close:()=>void;children:ReactNode}) {
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const dialog=ref.current;dialog?.showModal();return()=>dialog?.close();},[]);
  return <dialog ref={ref} className="sprint-dialog camera-recovery" aria-labelledby="runner-dialog-title"
    onCancel={event=>{event.preventDefault();close();}}>
    <div className="sprint-dialog-head"><h2 id="runner-dialog-title">{title}</h2>
      <button className="quiet" onClick={close} aria-label="Close dialog">×</button></div>
    {children}
  </dialog>;
}

export function SprintPanel({panel,profile,notice,act,close,children}:{panel:Panel;profile?:Profile;notice:string;
  act:(action:Panel,id?:string)=>void;close:()=>void;children?:ReactNode}) {
  return <SprintDialog title={titles[panel]} close={close}>
    {panel==='settings'?<AudioSettings/>:panel==='help'?children:!profile?<p role="status">Loading gear and records…</p>:<>
      {(panel==='skins'||panel==='boards')&&<><p className="sprint-balance"><span className="chip sprint-coins"><i aria-hidden="true"/> {profile.coins.toLocaleString()} coins</span></p>
        <ul className="sprint-cards">{profile[panel].map(item=><li key={item.id} data-selected={item.selected||undefined}>
          <Swatch colors={item.colors}/><strong>{item.name}</strong>
          <button className={item.selected?'quiet':''} disabled={item.selected||(!item.owned&&profile.coins<item.cost)} onClick={()=>act(panel,item.id)}>
            {item.selected?'Equipped ✓':item.owned?'Equip':`${item.cost.toLocaleString()} coins`}</button></li>)}</ul></>}
      {panel==='theme'&&<ul className="sprint-cards">{profile.themes.map(({name,colors},index)=><li key={name} data-selected={profile.theme===index||undefined}>
        <Swatch colors={colors}/><strong>{name}</strong>
        <button className={profile.theme===index?'quiet':''} disabled={profile.theme===index} onClick={()=>act('theme',String(index))}>{profile.theme===index?'Selected ✓':'Select'}</button></li>)}</ul>}
      {panel==='achievement'&&<>
        <h3>Goals</h3><ul className="sprint-list">{profile.missions.map(item=><Goal key={item.id} {...item} value={item.current} goal={item.target} done={item.isCompleted}
          reward={item.reward+' coins'} claim={()=>act('mission',item.id)}/>)}</ul>
        <h3>Achievements</h3><ul className="sprint-list">{profile.achievements.map(item=><Goal key={item.id} {...item} value={item.current} goal={item.req} done={item.current>=item.req}
          reward={item.rewardLabel} claim={()=>act(panel,item.id)}/>)}</ul></>}
    </>}
    {notice&&<p className="sprint-notice" role="status">{notice}</p>}
  </SprintDialog>;
}
