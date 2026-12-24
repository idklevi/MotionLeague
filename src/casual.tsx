import {useRef, useState} from 'react';
import {competition, playerIdentity, type Standing} from './competition';

export const casualGames = [
  ['obstacles','Obstacle Run'], ['rapid-dodge','Rapid Dodge'], ['phystris','PhysTris'],
  ['squats','Squat Challenge'], ['jacks','Jumping Jacks'], ['pushups','Push-up Battle'],
] as const;
export type CasualRule = {id: string; label: string; casual_game: string};
export type Period = 'all' | 'weekly' | 'daily';
type Placement = {position: number; score: number};
type Board = {rows: Standing[]; own: Placement | null; total: number};
type Receipt = {own: Placement; record: boolean};
type Round = {rule: string; started: number; session: Promise<string | null>};

export async function casualRules(): Promise<CasualRule[]> {
  const {data,error} = await competition!.from('competition_rules').select('id,label,casual_game')
    .not('casual_game','is',null).order('label').abortSignal(AbortSignal.timeout(6000));
  if (error) throw error;
  return data as CasualRule[];
}

export async function casualBoard(rule: string, period: Period, offset: number): Promise<Board> {
  const {data,error} = await competition!.rpc('casual_board',{p_rules:rule,p_period:period,p_offset:offset});
  if (error) throw error;
  return data as Board;
}

export async function joinCasual(name: string) {
  await playerIdentity();
  const {error} = await competition!.rpc('join_casual',{p_name:name});
  if (error) throw error;
}

export function useCasualScore(record: () => void) {
  const round = useRef<Round | undefined>(undefined);
  const [result,setResult] = useState<{rule:string; status:string; receipt?:Receipt; share?:string; retry?:()=>void}>();

  function start(rule?: string) {
    setResult(undefined);
    round.current = undefined;
    if (!rule || !competition) return;
    const client = competition;
    const request = crypto.randomUUID();
    const session = (async () => {
      const {data:{session}} = await client.auth.getSession();
      if (!session) return null;
      const {data:profile} = await client.from('player_profiles').select('casual_opt_in').maybeSingle();
      if (!profile?.casual_opt_in) return null;
      const params = {p_rules:rule,p_request:request};
      const {data,error} = await client.rpc('start_casual',params).abortSignal(AbortSignal.timeout(5000));
      if (error || typeof data !== 'string') throw Error('Start could not be registered');
      return data;
    })();
    void session.catch(()=>{});
    round.current = {rule,started:performance.now(),session};
  }

  function finish(score: number, details?: {distance:number; coins:number}, rule?: string) {
    const active = round.current;
    if (!active || score <= 0 || rule && active.rule !== rule) return;
    const elapsed = Math.floor(performance.now() - active.started);
    const send = async () => {
      if (round.current !== active) return;
      setResult({rule:active.rule,status:'Saving casual score…'});
      try {
        // A round that never registered cannot be submitted later, so do not offer a retry for it.
        const id = await active.session.catch(() => undefined);
        if (round.current !== active) return;
        if (id === undefined) { setResult({rule:active.rule,status:'Score saved on this browser. The online leaderboard was not available for this round.'}); return; }
        if (!id) { setResult({rule:active.rule,status:'Score saved on this browser.'}); return; }
        const {data,error} = await competition!.rpc('finish_casual',{
          p_session:id,p_score:score,p_elapsed:elapsed,p_distance:details?.distance ?? null,p_coins:details?.coins ?? null,
        }).abortSignal(AbortSignal.timeout(5000));
        if (round.current !== active) return;
        if (error) throw error;
        const receipt = data as Receipt;
        setResult({rule:active.rule,status:'Casual score saved.',receipt,share:'MotionLeague · '+score.toLocaleString()+' · Casual rank #'+receipt.own.position});
        if (receipt.record) record();
      } catch {
        if (round.current === active) setResult({rule:active.rule,status:'Casual score could not be saved.',retry:()=>void send()});
      }
    };
    void send();
  }

  return {start,finish,result};
}

export function casualHref(game:string,rule?:string) {
  return '#rankings?game='+game+(rule ? '&category='+encodeURIComponent(rule) : '');
}

export function CasualResult({result,game}: {result:ReturnType<typeof useCasualScore>['result'];game:string}) {
  const [shared,setShared] = useState('');
  const href = casualHref(game,result?.rule);
  if (!result) return null;
  return <div className="casual-result">
    <p role="status">{result.status}</p>
    {result.receipt && <p>Global casual rank <strong>#{result.receipt.own.position}</strong> ·
      Casual personal best <strong>{result.receipt.own.score.toLocaleString()}</strong>
      {result.receipt.record && <strong> · New casual record!</strong>}</p>}
    {(result.retry || result.share) && <div className="controls">
      {result.retry && <button onClick={result.retry}>Retry submission</button>}
      {result.share && <button className="quiet" onClick={async ()=>{
        try {
          const text = result.share+' '+new URL(href,location.href).href;
          if (navigator.share) await navigator.share({text});
          else await navigator.clipboard.writeText(text);
          setShared('Score shared.');
        } catch { setShared('Score sharing unavailable or cancelled.'); }
      }}>Share score</button>}
    </div>}
    {shared && <p role="status">{shared}</p>}
  </div>;
}
