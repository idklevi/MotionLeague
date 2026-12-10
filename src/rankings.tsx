import {useEffect, useState, type FormEvent} from 'react';
import {competition, fetchCategories, readBoard, readHistory, readPlayer, saveDisplayName, watchBoard,
  type Category, type OnlineResult, type Standing} from './competition';

export function Trophy() {
  return <svg className="trophy" viewBox="0 0 120 105" fill="none" stroke="#18151b" strokeWidth="5" strokeLinejoin="round" aria-hidden="true">
    <path fill="#f50092" d="M38 16H14v17q0 18 28 20m40-37h24v17q0 18-28 20"/>
    <path fill="#ffd900" d="M33 11h54v29q0 19-20 25v16h18v14H35V81h18V65Q33 59 33 40Z"/>
    <path fill="#a7d82e" d="m60 23 5 11 12 1-9 8 3 12-11-6-10 6 2-12-9-8 12-1Z"/>
    <path stroke="#fff9ed" d="m6 72 9 5m99-5-9 5"/>
  </svg>;
}

export function Rankings() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [selected, setSelected] = useState('');
  const [rows, setRows] = useState<Standing[]>([]);
  const [boardState, setBoardState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [retry, setRetry] = useState(0);
  const [profile, setProfile] = useState<{display_name: string; public_id: string} | null>(null);
  const [name, setName] = useState('');
  const [history, setHistory] = useState<OnlineResult[]>([]);
  const [saving, setSaving] = useState(false);
  const [profileMessage, setProfileMessage] = useState('');
  const [ownBest, setOwnBest] = useState<number>();

  useEffect(() => {
    if (!competition) return;
    let alive = true;
    setBoardState('loading');
    fetchCategories().then(list => {
      if (!alive) return;
      setCategories(list);
      setSelected(id => list.some(category => category.id === id) ? id : list[0]?.id ?? '');
      if (!list.length) setBoardState('ready');
    }).catch(() => { if (alive) setBoardState('error'); });
    readPlayer().then(player => {
      if (alive && player) { setProfile(player); setName(player.display_name); }
    }).catch(() => { if (alive) setProfileMessage('Profile unavailable. Try again when connected.'); });
    return () => { alive = false; };
  }, [retry]);

  useEffect(() => {
    if (!selected) return;
    let alive = true;
    let request = 0;
    setRows([]);
    setBoardState('loading');
    const refresh = () => {
      const id = ++request;
      readBoard(selected).then(result => {
        if (!alive || id !== request) return;
        setRows(result);
        setBoardState('ready');
      }).catch(() => { if (alive && id === request) setBoardState('error'); });
    };
    const stop = watchBoard(selected, refresh);
    refresh();
    return () => { alive = false; stop(); };
  }, [selected, retry]);

  useEffect(() => {
    if (!profile) return;
    let alive = true;
    readHistory().then(results => { if (alive) setHistory(results); })
      .catch(() => { if (alive) setProfileMessage('Round history is temporarily unavailable.'); });
    return () => { alive = false; };
  }, [profile, retry]);

  useEffect(() => {
    setOwnBest(undefined);
    if (!competition || !profile || !selected || boardState !== 'ready') return;
    let alive = true;
    void competition.from('competition_bests').select('score').eq('rules_id', selected)
      .eq('public_id', profile.public_id).maybeSingle().then(({data}) => {
        if (alive && data) setOwnBest(data.score);
      });
    return () => { alive = false; };
  }, [profile, selected, rows, boardState]);

  async function updateName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setProfileMessage('');
    try {
      await saveDisplayName(name.trim());
      setProfile(await readPlayer());
      setName(name.trim());
      setProfileMessage('Display name saved.');
    } catch {
      setProfileMessage('Could not save your profile. Check the connection and retry.');
    } finally { setSaving(false); }
  }

  const ownRank = rows.find(row => row.public_id === profile?.public_id);
  return <section className="catalogue board" aria-labelledby="board-title">
    <header className="board-header"><div><span className="chip">MotionLeague rankings</span>
      <h1 id="board-title">Hall of Fame</h1><p>Casual competition · Server checked game rules</p></div><Trophy/></header>
    <div className="board-paper">
      {!competition ? <p>Online rankings are unavailable. Squat sessions are unranked.</p> : <>
        {categories.length > 0 && <label>Challenge <select value={selected} onChange={event => setSelected(event.target.value)}>
          {categories.map(category => <option key={category.id} value={category.id}>{category.label}</option>)}
        </select></label>}
        {boardState === 'loading' && <p role="status">Loading rankings…</p>}
        {boardState === 'error' && <p role="status">{rows.length ? 'Connection lost. Showing the last loaded rankings.' : 'Rankings could not load.'} <button onClick={() => setRetry(n => n + 1)}>Retry</button></p>}
        {boardState === 'ready' && !selected && <p>Ranked categories are not enabled yet. Play locally in Fitness Arena.</p>}
        {boardState === 'ready' && !!selected && !rows.length && <p>Be the first to set a score.</p>}
        {rows.length >= 3 && <div className="podium" aria-label="Leading scores">
          {[rows[1], rows[0], rows[2]].map(row => <div key={row.public_id}><strong>{row.score}</strong>
            <span>#{row.position} {row.display_name}</span></div>)}
        </div>}
        {!!rows.length && <ol className="board-rows">{rows.map(row => <li key={row.public_id}>
          <span>#{row.position}</span><span>{row.display_name}{row.public_id === profile?.public_id ? ' (you)' : ''}</span>
          <strong>{row.score}</strong></li>)}</ol>}
        {(ownRank || ownBest !== undefined) && <p>Your best in this category: <strong>{ownRank?.score ?? ownBest}</strong></p>}
      </>}
      <a className="button primary" href="#fitness">Go to Fitness Arena</a>
    </div>
    {competition && <div className="board-paper">
      <h2>Player profile</h2>
      <form onSubmit={updateName} className="profile-form">
        <label>Display name <input required minLength={2} maxLength={24} value={name} onChange={event => setName(event.target.value)} /></label>
        <button className="primary" disabled={saving}>{saving ? 'Saving…' : 'Save display name'}</button>
      </form>
      <p role="status">{profileMessage}</p>
      <p>Play without email. Your identity is stored in this browser.</p>
      {profile && <><h3>Recent rounds</h3>{history.length ? <ul className="board-rows">
        {history.map(result => <li key={result.session_id}><span>{new Date(result.completed_at).toLocaleDateString()}</span>
          <span>{categories.find(category => category.id === result.rules_id)?.label ?? result.rules_id} · {result.state}</span><strong>{result.score}</strong></li>)}
      </ul> : <p>No saved rounds.</p>}</>}
    </div>}
  </section>;
}
