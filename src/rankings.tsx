import {useEffect, useState, type FormEvent} from 'react';
import {competition, readHistory, readPlayer, type OnlineResult} from './competition';
import {casualBoard, casualGames, casualRules, joinCasual, type CasualRule, type Period} from './casual';
import {Trophy} from './trophy';

type MatchStats = {format:string;rules_id:string;played:number;wins:number;losses:number;draws:number;best:number;streak:number};
const periods = [['all','All time'], ['weekly','This week'], ['daily','Today']] as const;

export function Rankings() {
  const filters = new URLSearchParams(location.hash.split('?')[1]);
  const requestedGame = filters.get('game');
  const [game,setGame] = useState(casualGames.some(([id])=>id===requestedGame) ? requestedGame! : 'obstacles');
  const [selected,setSelected] = useState(filters.get('category') ?? '');
  const [period,setPeriod] = useState<Period>('all');
  const [offset,setOffset] = useState(0);
  const [rules,setRules] = useState<CasualRule[]>([]);
  const [board,setBoard] = useState<Awaited<ReturnType<typeof casualBoard>>>();
  const [error,setError] = useState(false);
  const [retry,setRetry] = useState(0);
  const [profile,setProfile] = useState<Awaited<ReturnType<typeof readPlayer>>>(null);
  const [name,setName] = useState('');
  const [message,setMessage] = useState('');
  const [saving,setSaving] = useState(false);
  const [history,setHistory] = useState<OnlineResult[]>([]);
  const [matches,setMatches] = useState<MatchStats[]>([]);
  const categories = rules.filter(rule=>rule.casual_game===game);
  const rule = categories.find(category=>category.id===selected) ?? categories.find(category=>category.id==='casual-jacks-motion-v2' || category.id==='casual-runner-standard-motion-v2') ?? categories.find(category=>category.id.endsWith('standard-motion-v1') || category.id.endsWith('classic-motion-v1')) ?? categories[0];

  useEffect(()=>{
    if (!competition) return;
    let active = true;
    casualRules().then(data=>{if(active)setRules(data);}).catch(()=>{if(active)setError(true);});
    readPlayer().then(data=>{if(active && data){setProfile(data);setName(data.display_name);}})
      .catch(()=>{if(active)setMessage('Profile could not load.');});
    return ()=>{active=false;};
  },[retry]);

  useEffect(()=>{
    if (!rule || !competition) return;
    let active = true;
    let request = 0;
    setBoard(undefined);
    setError(false);
    const refresh = () => {
      const current = ++request;
      casualBoard(rule.id,period,offset).then(data=>{
        if(active && request===current){setBoard(data);setError(false);}
      }).catch(()=>{if(active && request===current)setError(true);});
    };
    const visible = ()=>{if(!document.hidden) refresh();};
    refresh();
    const timer = setInterval(visible,8000);
    window.addEventListener('focus',visible);
    return ()=>{active=false;clearInterval(timer);window.removeEventListener('focus',visible);};
  },[rule?.id,period,offset,profile,retry]);

  useEffect(()=>{
    if (!profile || !competition) return;
    let active=true;
    readHistory().then(data=>{if(active)setHistory(data);}).catch(()=>{});
    void competition.rpc('my_match_stats').then(({data})=>{if(active && data)setMatches(data as MatchStats[]);});
    return ()=>{active=false;};
  },[profile,retry]);

  async function join(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setMessage('');
    try {
      await joinCasual(name.trim());
      setProfile(await readPlayer());
      setMessage('You’re in. Eligible future rounds submit automatically.');
    } catch { setMessage('Could not save your profile. Check the connection and retry.'); }
    finally {setSaving(false);}
  }

  return <section className="catalogue board" aria-labelledby="board-title">
    <header className="board-header"><div><span className="chip">Casual scores · Beta</span>
      <h1 id="board-title">Hall of Fame</h1>
    </div><Trophy/></header>
    <div className="board-paper">
      <nav className="controls board-tabs" aria-label="Leaderboard games">
        {casualGames.map(([id,title])=><button key={id} aria-pressed={game===id}
          onClick={()=>{setGame(id);setSelected('');setOffset(0);}}>{title}</button>)}
      </nav>
      <div className="board-filters">{rule && <label>Game mode <select value={rule.id} onChange={event=>{setSelected(event.target.value);setOffset(0);}}>
        {categories.map(category=><option key={category.id} value={category.id}>{category.label}</option>)}
      </select></label>}
      <div className="controls board-tabs" role="group" aria-label="Ranking period">
        {periods.map(([id,label])=><button key={id} aria-pressed={id===period}
          onClick={()=>{setPeriod(id);setOffset(0);}}>{label}</button>)}
      </div></div>
      {!competition ? <p>Online leaderboard unavailable. You can still play locally.</p> : <>
        {error ? <p role="status">Leaderboard could not load. <button onClick={()=>{setError(false);setRetry(retry+1);}}>Retry</button></p>
          : !board && <p role="status">Loading rankings…</p>}
        {board && <><p><strong>{board.total.toLocaleString()}</strong> ranked players
          {board.own && <> · Your rank <strong>#{board.own.position}</strong> · Your best <strong>{board.own.score.toLocaleString()}</strong></>}</p>
          {board.total===0 && <div className="board-empty"><h2>No scores yet</h2><p>Play a round and be the first name here.</p></div>}
          <ol className={'board-rows'+(offset===0?' board-podium':'')} start={offset+1}>
            {board.rows.map((row,index)=><li key={row.public_id} data-place={offset===0 && index<3 ? index+1 : undefined}><span>#{row.position}</span>
              <span>{row.display_name}{row.public_id===profile?.public_id?' (you)':''}</span><strong>{row.score.toLocaleString()}</strong></li>)}
          </ol>
          {board.total>20 && <div className="controls">
            <button disabled={offset===0} onClick={()=>setOffset(offset-20)}>Previous page</button>
            <button disabled={offset+20>=board.total} onClick={()=>setOffset(offset+20)}>Next page</button>
          </div>}
        </>}
      </>}
      {game==='rapid-dodge' ? <><p>Rapid Dodge has been retired. Its scores stay here, separate from every other game.</p><a className="button primary" href="#beat-strike">Play Beat Strike</a></> :
        <a className="button primary" href={'#'+game}>Play {casualGames.find(([id])=>id===game)?.[1] ?? 'a game'}</a>}
      <p className="board-note">Each player’s browser reports its own score, so movement is not independently verified. Days and weeks use UTC.</p>
    </div>
    <details className="board-paper">
      <summary>Local practice bests</summary>
      <ul className="board-rows">{[
        ['obstacle-run-v1','Obstacle Run'], ['rapid-dodge-v1','Rapid Dodge'],
        ['fitness-squat-standard-45s-solo-v1','Squat Challenge'], ['jumping-jacks-v2','Jumping Jacks'],
        ['pushups-v1','Push-up Battle'],
      ].map(([id,title])=>{
        let best=0;
        try { best=Number(localStorage.getItem('motionleague.'+id+'.best')); } catch { /* Storage is optional. */ }
        return <li key={id}><span>{title}</span><strong>{best || '—'}</strong></li>;
      })}</ul>
    </details>
    {competition && <div className="board-paper">
      <h2>Join the casual leaderboard</h2>
      <p>Choose a public display name. Play as a guest to keep scores on this device. Joining submits eligible future rounds from this browser.</p>
      <form onSubmit={join} className="profile-form">
        <label>Display name <input required minLength={2} maxLength={24} value={name} onChange={event=>setName(event.target.value)}/></label>
        <button className="primary" disabled={saving}>{saving?'Saving…':profile?'Join or update name':'Join leaderboard'}</button>
      </form>
      {message && <p role="status">{message}</p>}
      {profile && <><h3>Recent rounds</h3>{history.length ? <ul className="board-rows">
        {history.map(result=><li key={result.session_id}><span>{new Date(result.completed_at).toLocaleDateString()}</span>
          <span>{rules.find(rule=>rule.id===result.rules_id)?.label ?? result.rules_id}</span><strong>{result.score}</strong></li>)}
      </ul> : <p>No saved rounds.</p>}
        <h3>Private match statistics</h3>
        {matches.length ? <ul>{matches.map(row=><li key={row.format+row.rules_id}><strong>{row.format} · {row.rules_id}</strong>
          <p>{row.played} played · {row.wins} wins · {row.losses} losses · {row.draws} draws · {Math.round(100*row.wins/row.played)}% win rate · Best {row.best} · Win streak {row.streak}</p>
        </li>)}</ul> : <p>No finished matches recorded.</p>}
      </>}
    </div>}
  </section>;
}
