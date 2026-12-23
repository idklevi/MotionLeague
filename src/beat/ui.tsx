import {useEffect,useRef,type ReactNode} from 'react';

export function Icon({d}:{d:string}) {return <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d={d}/></svg>;}
export function Dialog({title,children,close,className=''}:{title:string;children:ReactNode;close:()=>void;className?:string}) {
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const dialog=ref.current;dialog?.showModal();return ()=>dialog?.close();},[]);
  return <dialog ref={ref} className={'beat-dialog '+className} aria-label={title} onCancel={event=>{if (event.target!==ref.current) return;event.preventDefault();close();}}>
    <header><h2>{title}</h2><button className="quiet beat-icon" aria-label="Close" onClick={close}><Icon d="M6 6l12 12M18 6 6 18"/></button></header>
    {children}</dialog>;
}
