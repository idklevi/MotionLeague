import {useEffect,useRef,type ReactNode} from 'react';
import {AudioSettings} from '../audio-settings';

export type Panel='skins'|'boards'|'theme'|'upgrade'|'mission'|'achievement'|'daily'|'spin'|'mystery'|'settings'|'help';
export const titles:Record<Panel,string>={
  skins:'Characters',boards:'Hoverboards',theme:'Environments',upgrade:'Upgrade shop',
  mission:'Missions',achievement:'Achievements',daily:'Daily rewards',spin:'Lucky spin',mystery:'Mystery boxes',
  settings:'Settings',help:'How to play',
};
type Equipment={id:string;name:string;owned:boolean;selected:boolean;cost:number};
export type Profile={
  coins:number;keys:number;best:number;boxes:number;skins:Equipment[];boards:Equipment[];themes:string[];theme:number;
  upgrades:{id:string;level:number;cost:number}[];
  daily:{streak:number;canClaim:boolean};freeSpin:boolean;
  missions:{id:string;title:string;desc:string;current:number;target:number;isCompleted:boolean;isClaimed:boolean;reward:number}[];
  achievements:{id:string;title:string;desc:string;current:number;req:number;isClaimed:boolean;rewardLabel:string}[];
};

export function SprintDialog({title,close,children}:{title:string;close:()=>void;children:ReactNode}) {
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const dialog=ref.current;dialog?.showModal();return()=>dialog?.close();},[]);
  return <dialog ref={ref} className="sprint-dialog camera-recovery" aria-labelledby="runner-dialog-title"
    onCancel={event=>{event.preventDefault();close();}}>
    <div className="sprint-dialog-head"><h2 id="runner-dialog-title">{title}</h2>
      <button onClick={close} aria-label="Close dialog">×</button></div>
    {children}
  </dialog>;
}

export function SprintPanel({panel,profile,notice,act,close,children}:{panel:Panel;profile?:Profile;notice:string;
  act:(action:Panel,id?:string)=>void;close:()=>void;children?:ReactNode}) {
  return <SprintDialog title={titles[panel]} close={close}>
    {panel==='settings'?<AudioSettings/>:panel==='help'?children:!profile?<p role="status">Loading gear and records…</p>:<>
      <p className="sprint-balance"><span className="chip">{profile.coins.toLocaleString()} coins</span> <span className="chip">{profile.keys} keys</span></p>
      {panel==='skins'||panel==='boards'?<ul className="sprint-list">{profile[panel].map(item=><li key={item.id}>
        <strong>{item.name}</strong>
        <button disabled={item.selected||(!item.owned&&profile.coins<item.cost)} onClick={()=>act(panel,item.id)}>
          {item.selected?'Equipped':item.owned?'Equip':`Unlock · ${item.cost} coins`}</button>
      </li>)}</ul>:null}
      {panel==='theme'&&<ul className="sprint-list">{profile.themes.map((name,index)=><li key={name}><strong>{name}</strong>
        <button disabled={profile.theme===index} onClick={()=>act('theme',String(index))}>{profile.theme===index?'Selected':'Select'}</button></li>)}</ul>}
      {panel==='upgrade'&&<ul className="sprint-list">{profile.upgrades.map(item=><li key={item.id}>
        <strong className="sprint-capitalize">{item.id} · Level {item.level}</strong>
        <button disabled={item.level>=5||profile.coins<item.cost} onClick={()=>act(panel,item.id)}>
          {item.level>=5?'Max level':`Upgrade · ${item.cost} coins`}</button></li>)}</ul>}
      {panel==='upgrade'&&<div className="controls"><span>3 revive keys</span>
        <button disabled={profile.coins<150} onClick={()=>act(panel,'keys')}>Buy · 150 coins</button></div>}
      {panel==='mission'&&<ul className="sprint-list">{profile.missions.map(item=><li key={item.id}>
        <div><strong>{item.title}</strong><p>{item.desc} · {item.current}/{item.target}</p></div>
        <button disabled={!item.isCompleted||item.isClaimed} onClick={()=>act(panel,item.id)}>
          {item.isClaimed?'Claimed':`Claim ${item.reward} coins`}</button></li>)}</ul>}
      {panel==='achievement'&&<ul className="sprint-list">{profile.achievements.map(item=><li key={item.id}>
        <div><strong>{item.title}</strong><p>{item.desc} · {Math.min(item.current,item.req)}/{item.req}</p></div>
        <button disabled={item.current<item.req||item.isClaimed} onClick={()=>act(panel,item.id)}>
          {item.isClaimed?'Claimed':`Claim · ${item.rewardLabel}`}</button></li>)}</ul>}
      {panel==='daily'&&<><p>Day {profile.daily.streak} of the seven-day reward cycle.</p>
        <button className="primary" disabled={!profile.daily.canClaim} onClick={()=>act(panel)}>
          {profile.daily.canClaim?'Claim daily reward':'Claimed today'}</button></>}
      {panel==='spin'&&<><p>Win in-game coins, keys or a mystery box.</p>
        <button className="primary" disabled={!profile.freeSpin&&profile.coins<200} onClick={()=>act(panel)}>
          {profile.freeSpin?'Use daily free spin':'Spin · 200 coins'}</button></>}
      {panel==='mystery'&&<><p>{profile.boxes} {profile.boxes===1?'box':'boxes'} available. Boxes award in-game coins or keys.</p>
        <button className="primary" disabled={!profile.boxes} onClick={()=>act(panel)}>Open mystery box</button></>}
    </>}
    {notice&&<p className="sprint-notice" role="status">{notice}</p>}
  </SprintDialog>;
}
