import {Suspense, lazy, useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode} from 'react';
import {competition, readPlayer, saveDisplayName} from './competition';
import {command, DUEL_ACTIVITIES, duelAccess, newestSnapshot, type ClockSample, type DuelGame, type DuelRules, type DuelSnapshot} from './duel-client';
import {ArenaAudio} from './arena-audio';
import {getAudioPreferences,subscribeAudioPreferences,updateAudioPreferences} from './audio-preferences';
import {Trophy} from './trophy';
import {DuelBoard} from './duel-board';
import './duel.css';

const Fitness = lazy(() => import('./fitness'));
const Arcade = lazy(() => import('./arcade').then(module => ({default: module.Arcade})));

function invite() {
  return new URLSearchParams(location.hash.split('?')[1]).get('invite') ?? '';
}

export function Duel({chrome,rival=false}: {chrome: ReactNode;rival?:boolean}) {
  const roomKey=rival ? 'motionleague.rival-room' : 'motionleague.private-room';
  const lobbyAudio=useRef<ArenaAudio>(null!);
  lobbyAudio.current ??= new ArenaAudio();
  const audioEnabled=useSyncExternalStore(subscribeAudioPreferences,getAudioPreferences).enabled;
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [name, setName] = useState('');
  const [rules, setRules] = useState<DuelRules>(() => {
    const selection = new URLSearchParams(location.hash.split('?')[1]).get('activity');
    return selection && Object.hasOwn(DUEL_ACTIVITIES,selection) ? selection as DuelRules : 'fitness-squat-standard-45s-solo-v1';
  });
  const [code, setCode] = useState('');
  const [snapshot, setSnapshot] = useState<DuelSnapshot | null>(null);
  const [link, setLink] = useState('');
  const [qr, setQr] = useState('');
  const [error, setError] = useState('');
  const [network, setNetwork] = useState('');
  const [ready, setReady] = useState(false);
  const [localStart, setLocalStart] = useState<number | null>(null);
  const roomEpoch = useRef(0);
  const latest = useRef<DuelSnapshot | null>(null);
  const clocks = useRef<ClockSample[]>([]);
  const roundClock = useRef<string | null>(null);
  const seenRounds = useRef(new Set<string>());
  const queue = useRef(Promise.resolve());
  const acknowledgements = useRef(new Set<string>());
  const sendingAttack = useRef(false);
  const claims = useRef(0);
  const rejected = useRef(false);
  const finished = useRef(false);
  const tracking = useRef({time: 0, valid: false, covered: 0, lastValid: 0, gap: 0});
  const readyRef = useRef(false);
  const mounting = useRef(true);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const inviteToken = useRef(invite());

  const receive = useCallback((value: Awaited<ReturnType<typeof command>>) => {
    if (!mounting.current) return;
    const next = newestSnapshot(latest.current, value.snapshot);
    if (next !== value.snapshot) return;
    clocks.current = [...clocks.current, value.clock].slice(-8);
    const best = [...clocks.current].filter(c => Number.isFinite(c.offset) && c.rtt <= 300).sort((a,b) => a.rtt-b.rtt)[0];
    if (latest.current?.round !== next.round) {
      acknowledgements.current.clear();
      sendingAttack.current = false;
      claims.current = 0;
      rejected.current = false;
      finished.current = false;
      tracking.current = {time: 0, valid: false, covered: 0, lastValid: 0, gap: 0};
      readyRef.current = false;
      setReady(false);
      roundClock.current = null;
      setLocalStart(null);
    }
    latest.current = next;
    setSnapshot(next);
    if (!rejected.current) setNetwork('');
    if (next.token) {
      const url = new URL(location.origin);
      url.hash = (rival ? 'rival?invite=' : 'duel?invite=') + encodeURIComponent(next.token);
      setLink(url.href);
    }
    if (next.state === 'scheduled' && next.start && roundClock.current !== next.round && best) {
      const start = Date.parse(next.start) - best.offset;
      if (start > performance.now() + 120 && readyRef.current && next.meReady && !seenRounds.current.has(next.round)) {
        roundClock.current = next.round;
        seenRounds.current.add(next.round);
        setLocalStart(start);
      } else if (start < performance.now() + 120) {
        setNetwork('Synchronized start missed. Cancel and rematch.');
      }
    }
    if (next.state === 'complete' || next.state === 'cancelled') setLocalStart(null);
  }, [rival]);

  const send = useCallback(async (action: string, data: Record<string, unknown> = {}, room = latest.current?.room ?? null) => {
    const epoch = roomEpoch.current;
    const value = await command(action, room, data, rival);
    if (epoch === roomEpoch.current && (!room || !latest.current || latest.current.room === room)) receive(value);
    return value.snapshot;
  }, [receive,rival]);

  useEffect(() => {
    mounting.current = true;
    duelAccess().then(async ok => {
      if (!mounting.current) return;
      setAllowed(ok);
      if (!ok) return;
      const profile = await readPlayer();
      if (mounting.current && profile) setName(profile.display_name);
      const saved = sessionStorage.getItem(roomKey);
      if (inviteToken.current) {
        await send('join', {token: inviteToken.current}, null);
        history.replaceState(null, '', rival ? '#rival' : '#duel');
      } else if (saved) await send('snapshot', {}, saved);
    }).catch(e => setError(e.message));
    return () => { mounting.current = false; clearTimeout(timer.current); };
  }, [send]);

  useEffect(() => {
    if (!link) return;
    let alive = true;
    void import('qrcode').then(module => module.toDataURL(link, {width: 180, margin: 2}))
      .then(url => { if (alive) setQr(url); }).catch(() => {});
    return () => { alive = false; };
  }, [link]);

  useEffect(() => {
    const room = snapshot?.room;
    if (!competition || !room) return;
    sessionStorage.setItem(roomKey, room);
    let running = false;
    let alive = true;
    const refresh = async () => {
      if (running || !alive) return;
      running = true;
      try {
        const current = latest.current;
        if (current?.state==='lobby'&&current.rules==='pushups-v1'&&current.meReady!==readyRef.current) {
          await send('ready',{ready:readyRef.current},room);
        } else if(current?.state==='lobby'&&current.rules==='pushups-v1'&&current.host&&
          current.meReady&&readyRef.current&&current.otherReady&&current.connected) {
          await send('start',{},room);
        } else if (current?.state === 'lobby' && current.meReady && readyRef.current) await send('ready', {ready: true}, room);
        else await send('snapshot', {}, room);
      } catch { if (alive) setNetwork('Connection interrupted. Recovering match…'); }
      finally { running = false; }
    };
    const channel = competition.channel('duel:' + room)
      .on('postgres_changes', {event:'UPDATE', schema:'public', table:'duel_signals', filter:'room_id=eq.' + room}, () => {
        clearTimeout(timer.current);
        timer.current = setTimeout(() => void send('snapshot', {}, room).catch(() => {}), 75);
      })
      .subscribe(status => { if (status === 'SUBSCRIBED') void refresh(); });
    const interval = setInterval(() => void refresh(), 2000);
    window.addEventListener('online', refresh);
    return () => {
      alive = false;
      clearTimeout(timer.current);
      clearInterval(interval);
      window.removeEventListener('online', refresh);
      void competition?.removeChannel(channel);
    };
  }, [snapshot?.room, send]);

  const audioOutcome=snapshot?.outcome;
  useEffect(()=>{
    lobbyAudio.current.setTheme(snapshot?.state==='complete' ? audioOutcome ?? 'results' :
      !snapshot || snapshot.state==='lobby' ? 'lobby' : undefined);
  },[snapshot?.state,audioOutcome]);
  useEffect(()=>()=>lobbyAudio.current.close(),[]);

  function perform(action: string, data: Record<string, unknown> = {}, room?: string | null) {
    if (getAudioPreferences().enabled) void lobbyAudio.current.enable();
    setError('');
    if (action === 'cancel' && latest.current) data = {round:latest.current.round};
    void send(action, data, room).catch(e => setError(e.message));
  }

  const activity = DUEL_ACTIVITIES[snapshot?.rules ?? rules];
  const game: DuelGame | undefined = snapshot ? {
    snapshot, localStart, network, rival,
    cameraReady(value) {
      if (readyRef.current === value) return;
      readyRef.current = value;
      setReady(value);
      if (!value && latest.current?.state === 'lobby' && latest.current.meReady) perform('ready', {ready: false});
    },
    observe(time, valid) {
      if (localStart === null || time < localStart || time >= localStart + activity.duration) return;
      const previous = tracking.current;
      const interval = time - previous.time;
      if (interval <= 0) return;
      if (previous.valid && valid && interval <= 150) previous.covered += interval;
      previous.gap = Math.max(previous.gap, time - (previous.lastValid || localStart));
      if (valid) previous.lastValid = time;
      previous.time = time;
      previous.valid = valid;
    },
    attack() {
      if (sendingAttack.current || !snapshot.connected || (snapshot.charge ?? 0)<3) return;
      sendingAttack.current = true;
      const payload = {round:snapshot.round,attack:crypto.randomUUID()};
      void send('attack',payload).catch(error => setNetwork(error.message))
        .finally(() => { sendingAttack.current = false; });
    },
    acknowledge(phase, attack) {
      const key = phase + attack;
      if (acknowledgements.current.has(key)) return;
      acknowledgements.current.add(key);
      void send(phase,{round:snapshot.round,attack}).catch(() => acknowledgements.current.delete(key));
    },
    missedCounter(attack, observed) {
      queue.current = queue.current.then(async () => { await send('counter_miss',{round:snapshot.round,attack,observed}); })
        .catch(() => { rejected.current = true; });
    },
    claim(start, end, slot, attack, confirmed) {
      if (!snapshot || finished.current || rejected.current) return;
      const round = snapshot.round;
      const order = ++claims.current;
      const payload = {round, event: crypto.randomUUID(), objective: slot ?? order, start: Math.round(start), end: Math.round(end), ...(attack ? {attack} : {})};
      queue.current = queue.current.then(async () => {
        if (latest.current?.round !== round || rejected.current) return;
        for (let n = 0; n < 2; n++) {
          try {
            const receipt = await send('claim',payload);
            if (latest.current?.round===round && typeof receipt.accepted==='number') confirmed?.();
            return;
          }
          catch { if (!n) await new Promise(resolve => setTimeout(resolve, 100)); }
        }
        rejected.current = true;
        setNetwork('A score could not be confirmed.');
      });
    },
    finish(complete) {
      if (finished.current) return;
      finished.current = true;
      const round = snapshot.round;
      const qualified = complete && tracking.current.covered >= activity.duration * .95 && tracking.current.gap <= 500;
      void queue.current.then(async () => {
        await new Promise(resolve => setTimeout(resolve, 160));
        if (latest.current?.round === round) await send('finish', {round, complete: qualified && !rejected.current, claims: claims.current});
      }).catch(() => setNetwork('Result confirmation unavailable. Waiting for the server.'));
    },
    cancel() { perform('cancel'); },
  } : undefined;

  const lobby = <>{chrome}<section className="duel-lobby wrap" aria-labelledby="duel-title">
    <span className="chip">Private validation · Unranked</span>
    <h1 id="duel-title">{rival ? "Live Rival · " : ""}{activity.title}</h1>
    <button aria-pressed={audioEnabled} onClick={()=>{
      const enabled=!getAudioPreferences().enabled;
      updateAudioPreferences({enabled,...(enabled ? {muted:false} : {})});
      if(enabled) void lobbyAudio.current.enable();
    }}>Game audio {audioEnabled ? 'on' : 'off'}</button>
    {game ? <>
      <div className="duel-players"><div><b>{snapshot!.me}</b><p>{snapshot!.meReady ? 'Ready' : 'Calibrating'}</p></div>
        <strong>VS</strong><div><b>{snapshot!.other ?? 'Open seat'}</b><p>{snapshot!.other ? snapshot!.connected ? snapshot!.otherReady ? 'Connected · Ready' : 'Connected' : 'Disconnected' : 'Invite a player'}</p></div></div>
      {snapshot!.state === 'lobby' && <>
        {snapshot!.host && <div className="duel-invite">
          <p>Room code <strong>{snapshot!.code}</strong></p>
          {qr && <img src={qr} width="150" height="150" alt="QR code for the invitation"/>}
          {link && <><input aria-label="Invitation link" readOnly value={link} onFocus={e => e.target.select()}/>
            <button onClick={() => void navigator.clipboard.writeText(link).catch(() => setError('Select and copy the invitation link.'))}>Copy invitation</button></>}
        </div>}
        <div className="controls">
          {snapshot!.rules==='pushups-v1'?<p>Starts when both players hold the raised push-up position.</p>:<>
            <button disabled={!ready || snapshot!.meReady} onClick={() => perform('ready', {ready:true})}>Confirm ready</button>
            {snapshot!.host && <button className="primary" disabled={!snapshot!.meReady || !snapshot!.otherReady || !snapshot!.connected}
              onClick={() => perform('start')}>Start duel</button>}
          </>}
          <button onClick={() => perform('cancel')}>Cancel match</button>
        </div>
      </>}
      {snapshot!.state === 'scheduled' && localStart === null && <button onClick={() => perform('cancel')}>Cancel unsynchronized match</button>}
      {(snapshot!.state === 'complete' || snapshot!.state === 'cancelled') && <div className={'duel-result ' + (snapshot!.outcome ?? '')}>
        {snapshot!.outcome === 'defeat' ? <svg width="150" height="150" viewBox="0 0 150 150" aria-hidden="true">
          <path d="m74 11 20 42 47 7-34 33 8 46-41-21-41 21 8-46L7 60l47-7z" fill="#bda9ff" stroke="#151122" strokeWidth="5"/>
          <path d="m81 34-16 36 19 1-17 37" fill="none" stroke="#151122" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round"/>
        </svg> : <Trophy/>}<h2>{snapshot!.outcome === 'victory' ? 'Victory!' : snapshot!.outcome === 'defeat' ? 'Defeat' : snapshot!.outcome === 'draw' ? 'Draw' : 'Match cancelled'}</h2>
        <DuelBoard game={game}/>
        {snapshot!.host && snapshot!.other && Date.parse(snapshot!.expiresAt) > Date.now() && <button className="primary" onClick={() => perform('rematch')}>Rematch</button>}
        <button onClick={() => {roomEpoch.current++; latest.current=null; setSnapshot(null); setLink(''); setQr(''); sessionStorage.removeItem(roomKey);}}>Back to rooms</button>
      </div>}
    </> : allowed === null ? <p role="status">Checking validation access…</p> : allowed ? <>
      <label>Display name <input value={name} maxLength={24} onChange={e => setName(e.target.value)}/></label>
      <button onClick={() => void saveDisplayName(name.trim()).then(() => setError('Display name saved.')).catch(e => setError(e.message))}>Save name</button>
      <label>Game <select value={rules} onChange={e => setRules(e.target.value as DuelRules)}>{Object.entries(DUEL_ACTIVITIES).filter(([id])=>!rival || id!=='obstacle-duel-v1').map(([id, mode]) => <option key={id} value={id}>{mode.title}</option>)}</select></label>
      <button className="primary" onClick={() => perform('create', {rules}, null)}>Create private room</button>
      {!rival && <form onSubmit={e => {e.preventDefault(); perform('join', {code}, null);}}>
        <label>Room code <input required minLength={8} maxLength={8} value={code} onChange={e => setCode(e.target.value.toUpperCase())}/></label>
        <button>Join room</button></form>}
    </> : <p>Private duels are available only to authorized validation accounts. Set up your player name in <a href="#rankings">Rankings</a> first.</p>}
    {(error || network) && <p role="status">{error || network}</p>}
  </section></>;
  if (!game || snapshot?.state === 'complete' || snapshot?.state === 'cancelled') return lobby;
  return <Suspense fallback={lobby}>{activity.slots > 0
    ? <Arcade key={snapshot?.round} chrome={lobby} duel={game} rapid={snapshot?.rules === 'rapid-dodge-v1'} tactical={snapshot?.rules === 'obstacle-duel-v1'}/>
    : <Fitness key={snapshot?.round} chrome={lobby} duel={game} jacks={snapshot?.rules === 'jumping-jacks-v2'} pushups={snapshot?.rules === 'pushups-v1'}/>}</Suspense>;
}
