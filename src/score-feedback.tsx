import {useCallback, useEffect, useRef, useState} from 'react';

export type FeedbackKind = 'obstacle' | 'rep' | 'counter' | 'bonus' | 'ready' | 'incoming' | 'record' | 'points';
const labels: Record<FeedbackKind,string> = {
  obstacle:'+100', rep:'+1 REP', counter:'+150 COUNTERED', bonus:'+50 ATTACK BONUS',
  ready:'ATTACK READY', incoming:'INCOMING COUNTER', record:'NEW RECORD', points:'',
};
type Event = {id:string; kind:FeedbackKind; pending:boolean; expires:number; points?:number};

export class FeedbackLedger {
  private seen = new Set<string>();
  private confirmed = new Set<string>();
  private events: Event[] = [];

  push(id:string,kind:FeedbackKind,pending:boolean,now:number,points?:number) {
    if (this.seen.has(id)) return false;
    this.seen.add(id);
    this.events = [...this.active(now),{id,kind,pending,expires:now+820,points}].slice(-2);
    return true;
  }

  confirm(id:string,kind:FeedbackKind,now:number) {
    if (this.confirmed.has(id)) return false;
    this.confirmed.add(id);
    if (!this.seen.has(id)) return this.push(id,kind,false,now);
    this.events = this.active(now).map(event=>event.id===id ? {...event,pending:false} : event);
    return true;
  }

  active(now:number) {
    this.events = this.events.filter(event=>event.expires>now);
    return this.events;
  }

  clear() {
    this.seen.clear();
    this.confirmed.clear();
    this.events = [];
  }
}

export function useScoreFeedback() {
  const ledger = useRef(new FeedbackLedger());
  const [events,setEvents] = useState<Event[]>([]);
  const emit = useCallback((id:string,kind:FeedbackKind,pending=false,points?:number) => {
    const now=performance.now();
    if (!ledger.current.push(id,kind,pending,now,points)) return false;
    setEvents(ledger.current.active(now));
    return true;
  },[]);
  const confirm = useCallback((id:string,kind:FeedbackKind) => {
    const now=performance.now();
    if (!ledger.current.confirm(id,kind,now)) return false;
    setEvents(ledger.current.active(now));
    return true;
  },[]);
  const clear = useCallback(() => {
    ledger.current.clear();
    setEvents([]);
  },[]);
  useEffect(() => {
    if (!events.length) return;
    const handle = window.setTimeout(()=>setEvents(ledger.current.active(performance.now())),
      Math.max(1,events[0].expires-performance.now()+2));
    return ()=>window.clearTimeout(handle);
  },[events]);
  return {events,emit,confirm,clear};
}

export function ScoreFeedback({events,result=false}:{events:Event[];result?:boolean}) {
  return <div className={'score-feedback' + (result ? ' score-feedback-result' : '')} aria-live="polite" aria-atomic="false">
    {events.map(event=><div key={event.id} className={'score-popup score-popup-'+event.kind} data-feedback={event.kind}>
      {event.kind==='points' ? '+'+event.points : labels[event.kind]}{event.pending && <small>Detected · Pending</small>}
    </div>)}
  </div>;
}

export function ScoreValue({value}:{value:number}) {
  const element=useRef<HTMLElement>(null);
  const previous=useRef(value);
  useEffect(()=>{
    const grew=value>previous.current;
    previous.current=value;
    if (!grew || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const animation=element.current?.animate([{transform:'scale(1)'},{transform:'scale(1.16)',offset:.35},{transform:'scale(1)'}],
      {duration:260,easing:'ease-out'});
    return ()=>animation?.cancel();
  },[value]);
  return <strong ref={element}>{value}</strong>;
}

export function isNewRecord(score:number,best:number) {
  return score>0 && score>best;
}
