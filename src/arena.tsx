import {lazy, Suspense, useEffect, useRef, useState} from 'react';
import {AdvancedCameraSettings} from './game-entry';
import {AudioSettings} from './audio-settings';
import {ArcadeCover,BeatStrikeCover,PhysTrisCover} from './arcade-art';

const Sprint=lazy(()=>import('./sprint'));
const PhysTris=lazy(()=>import('./phystris'));
const BeatStrike=lazy(()=>import('./beat'));
const LIVE_RIVAL=import.meta.env.VITE_LIVE_RIVAL_VALIDATION === 'true';
const PRIVATE_DUEL = import.meta.env.VITE_PRIVATE_DUEL_VALIDATION === 'true';
const Duel = lazy(() => import('./duel').then(module => ({default: module.Duel})));
const Fitness = lazy(() => import('./fitness'));
const Arcade = lazy(() => import('./arcade').then(module => ({default: module.Arcade})));
const Rankings = lazy(() => import('./rankings').then(module => ({default: module.Rankings})));

type ArtKind = 'controller' | 'bolt' | 'watch' | 'weight';
function Sticker({kind, className = ''}: {kind: ArtKind; className?: string}) {
  return <svg className={'sticker ' + className} viewBox="0 0 140 112" aria-hidden="true" fill="none" stroke="#18151b" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round">
    {kind === 'controller' && <>
      <path d="M69 36c0-17 6-22 21-22h8" />
      <path fill="#6900c8" d="M39 40h61q22 0 26 23l4 21q2 16-13 17-8 0-23-16H49Q33 105 24 101 9 99 13 82l6-22q5-20 20-20Z"/>
      <path fill="#f50092" d="M39 34h61q22 0 26 23l4 21q2 16-13 17-8 0-23-16H49Q33 99 24 95 9 93 13 76l6-22q5-20 20-20Z"/>
      <path fill="#ffd900" d="M37 49h9v8h8v9h-8v8h-9v-8h-8v-9h8Z"/>
      <circle cx="103" cy="53" r="5" fill="#00d4e8"/><circle cx="113" cy="64" r="5" fill="#ffd900"/>
      <path d="M64 62h12M64 69h8"/>
    </>}
    {kind === 'bolt' && <><path fill="#6900c8" d="M83 8 31 63h35l-10 44 56-60H76Z"/><path fill="#00d4e8" d="M76 4 23 57h36l-11 43 56-59H70Z"/><path d="m14 26 9 5m90 47 13 4m-11-66 7-7"/></>}
    {kind === 'watch' && <><circle cx="70" cy="63" r="39" fill="#6900c8"/><circle cx="67" cy="57" r="38" fill="#fff9ed"/><path fill="#f50092" d="M58 9h19v11H58Z"/><path d="m92 27 7-8"/><circle cx="67" cy="57" r="27" fill="#00d4e8"/><path d="M67 37v20l13 8m-35-8h5m34 0h5m-22 18v5"/></>}
    {kind === 'weight' && <><path fill="#fff9ed" d="M24 47h92v20H24Z"/><rect x="12" y="35" width="22" height="44" rx="6" fill="#00d4e8"/><rect x="31" y="24" width="23" height="66" rx="7" fill="#6900c8"/><rect x="86" y="24" width="23" height="66" rx="7" fill="#6900c8"/><rect x="108" y="35" width="20" height="44" rx="6" fill="#00d4e8"/><path d="M41 38v32m55-32v32"/></>}
  </svg>;
}

export function PushupArt() {
  return <svg className="squat-art" viewBox="0 0 320 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true" strokeLinejoin="round" strokeLinecap="round">
    <rect width="320" height="240" fill="#6900c8"/>
    <circle cx="214" cy="108" r="70" fill="#ffd900" stroke="#18151b" strokeWidth="4"/>
    <path d="M22 192h276" stroke="#18151b" strokeWidth="7"/>
    <path d="M72 182l31-47 59-14 73-13 32 14-10 64" fill="none" stroke="#18151b" strokeWidth="30"/>
    <path d="M72 182l31-47 60-14" fill="none" stroke="#b7ed2f" strokeWidth="20"/>
    <path d="M163 121l72-13 32 14-10 64" fill="none" stroke="#fff9ed" strokeWidth="20"/>
    <circle cx="257" cy="93" r="22" fill="#b7ed2f" stroke="#18151b" strokeWidth="5"/>
    <path d="M255 92h9M50 51h22M61 40v22M110 75h19M119 66v19" fill="none" stroke="#fff9ed" strokeWidth="4"/>
  </svg>;
}

export function SquatArt() {
  return <svg className="squat-art" viewBox="0 0 320 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true" strokeLinejoin="round" strokeLinecap="round">
    <rect width="320" height="240" fill="#a7d82e"/>
    <path d="M0 35h320M0 70h320M0 105h320M0 140h320M0 175h320M0 210h320M35 0v240M70 0v240M105 0v240M140 0v240M175 0v240M210 0v240M245 0v240M280 0v240" stroke="#18151b" opacity=".16"/>
    <circle cx="222" cy="121" r="79" fill="#ffd900" stroke="#18151b" strokeWidth="3"/>
    <path d="M14 200h291" stroke="#18151b" strokeWidth="4"/>
    <g fill="none" stroke="#18151b" strokeWidth="20">
      <path d="m85 120 3 40-2 29M83 119l-8 40-5 29m22-112 14 23 13-10"/>
      <path d="m212 135 43 11-20 44m-27-54 33 24-19 29m-4-86 25 13 34-19"/>
    </g>
    <g fill="none" strokeWidth="12">
      <path d="m85 120 3 40-2 29M83 119l-8 40-5 29" stroke="#6900c8"/>
      <path d="m212 135 43 11-20 44m-27-54 33 24-19 29" stroke="#6900c8"/>
      <path d="m92 76 14 23 13-10m99 14 25 13 34-19" stroke="#fff9ed"/>
    </g>
    <g stroke="#18151b" strokeWidth="4">
      <path fill="#f50092" d="M77 70q12-7 23 5l-5 49H72Z"/>
      <path fill="#f50092" d="M210 95q12-6 23 5l-12 44-26-8Z"/>
      <circle cx="88" cy="49" r="15" fill="#fff9ed"/><circle cx="231" cy="78" r="15" fill="#fff9ed"/>
      <path fill="#18151b" d="M73 48q1-20 22-15l7 9-13-2-5 8Zm143 27q3-18 22-14l8 10-12-2-6 6Z"/>
      <path fill="#00d4e8" d="M62 185h14l11 7v7H62Zm17 0h14l11 7v7H79Zm134 0h14l11 7v7h-25Zm16 0h14l11 7v7h-25Z"/>
      <path fill="none" d="M135 105q19-15 38-5m-9-11 10 11-13 4m99-52 13-8m-5 20 16-3"/>
    </g>
  </svg>;
}

export function JackArt() {
  return <svg className="squat-art" viewBox="0 0 320 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true" stroke="#18151b" strokeWidth="6" strokeLinecap="round">
    <rect width="320" height="240" fill="#ffd900" stroke="none"/>
    <circle cx="172" cy="121" r="82" fill="#f50092"/>
    <path d="M34 204h252" fill="none"/>
    <path d="m141 114-48-50m81 50 49-51m-82 94-37 44m71-44 38 44" fill="none" strokeWidth="20"/>
    <path d="m141 114-48-50m81 50 49-51m-82 94-37 44m71-44 38 44" fill="none" stroke="#6900c8" strokeWidth="11"/>
    <rect x="133" y="103" width="49" height="58" rx="14" fill="#a7d82e"/>
    <circle cx="157" cy="81" r="19" fill="#fff9ed"/>
    <path d="m62 105-21-11m208 15 20-13M76 36l-13-12m190 14 13-11" fill="none"/>
  </svg>;
}

export type Page = 'home' | 'fitness' | 'squats' | 'arcade' | 'rankings' | 'obstacles' | 'jacks' | 'pushups' | 'beat-strike' | 'duel' | 'settings' | 'rival' | 'phystris';
function currentPage(): Page {
  const hash = location.hash.slice(1).split('?')[0];
  if (PRIVATE_DUEL && hash === 'duel') return 'duel';
  if (PRIVATE_DUEL && LIVE_RIVAL && hash==='rival') return 'rival';
  if (hash === 'settings') return 'settings';
  if (hash === 'phystris') return 'phystris';
  // Rapid Dodge was retired. Old links and bookmarks open its replacement under the new address.
  if (hash === 'rapid-dodge') {history.replaceState(null,'','#beat-strike');return 'beat-strike';}
  return hash === 'fitness' || hash === 'squats' || hash === 'arcade' || hash === 'rankings' || hash === 'obstacles' || hash === 'jacks' || hash === 'pushups' || hash === 'beat-strike' ? hash : 'home';
}

export function Shell() {
  const [page, setPage] = useState(currentPage);
  const previous = useRef(page);
  useEffect(() => {
    const navigate = () => setPage(currentPage());
    window.addEventListener('hashchange', navigate);
    return () => window.removeEventListener('hashchange', navigate);
  }, []);
  useEffect(() => {
    if (previous.current !== page) {
      previous.current = page;
      window.scrollTo(0, 0);
      document.querySelector<HTMLElement>('main')?.focus({preventScroll: true});
    }
  }, [page]);

  const header = <header className="site-header wrap">
    <a className="brand" href="#home" aria-label="MotionLeague home"><svg viewBox="0 0 40 40" aria-hidden="true"><path d="m6 28 7-16 5 10 8-10-2 15h10" fill="none" stroke="currentColor" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round"/></svg>MotionLeague</a>
    <nav aria-label="Main navigation">
      <a href="#rankings" aria-current={page==='rankings' ? 'page' : undefined}><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round"><path d="M7 4h10v6a5 5 0 0 1-10 0Zm0 2H3q0 5 4.5 5M17 6h4q0 5-4.5 5M12 15v4m-5 2h10"/></svg><span>Hall of Fame</span></a>
      <a href="#settings" aria-current={page==='settings' ? 'page' : undefined}><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M3 7h9m6 0h3M3 17h3m6 0h9"/><circle cx="15" cy="7" r="3"/><circle cx="9" cy="17" r="3"/></svg><span>Settings</span></a>
    </nav>
  </header>;
  const footer = <footer className="wrap site-footer"><strong>MotionLeague</strong><span>Camera processing stays in your browser.</span></footer>;

  const loader = <main className="wrap"><p className="notice-panel" role="status">Loading arena…</p></main>;
  if (page==='obstacles' && import.meta.env.VITE_SPRINT_VALIDATION==='true') return <Suspense fallback={<>{header}{loader}</>}><Sprint chrome={header}/></Suspense>;
  if (page==='phystris') return <Suspense fallback={<>{header}{loader}</>}><PhysTris chrome={header}/></Suspense>;
  if (page==='beat-strike') return <Suspense fallback={<>{header}{loader}</>}><BeatStrike chrome={header}/></Suspense>;
  if (PRIVATE_DUEL && (page==='duel' || page==='rival')) return <Suspense fallback={loader}><Duel key={page} chrome={header} rival={page==='rival'}/></Suspense>;
  if (page === 'obstacles' || page === 'squats' || page === 'jacks' || page === 'pushups') return <Suspense fallback={<>{header}{loader}</>}>
    {page === 'obstacles' ? <Arcade key={page} chrome={header}/> :
      <Fitness key={page} chrome={header} jacks={page === 'jacks'} pushups={page === 'pushups'}/>}
  </Suspense>;
  return <>{header}<main className={page==='home' ? "wrap home-arena" : "wrap"} tabIndex={-1}>
    {page === 'home' && <>
      <section className="poster">
        <Sticker kind="controller" className="poster-pad"/><Sticker kind="bolt" className="poster-bolt"/>
        <Sticker kind="watch" className="poster-watch"/><Sticker kind="weight" className="poster-weight"/>
        <h1 className="hero-type" aria-label="Feeling lazy today?">
          <span aria-hidden="true" className="hero-top">Feeling</span>
          <span aria-hidden="true" className="speech">Lazy</span>
          <span aria-hidden="true" className="hero-bottom">Today?</span>
        </h1>
        <p>Either way, you’re going to move.</p>
      </section>
      <section className="choices" aria-label="Choose your arena">
        <a className="choice choice-arcade" href="#arcade">
          <div><h2>Yes, I’m lazy!</h2><p>Motion Arcade</p></div><Sticker kind="controller"/>
        </a>
        <a className="choice choice-fitness" href="#fitness">
          <div><h2>No, let’s move!</h2><p>Fitness Arena</p></div><Sticker kind="weight"/>
        </a>
      </section>
    </>}
    {page === 'fitness' && <>
      <section className="branch-hero">
        <div><span className="chip">Fitness Arena</span><h1>Make every<br/>rep count.</h1><p>Choose an exercise and move at your own pace.</p></div>
        <SquatArt/>
      </section>
      <Catalogue title="Fitness challenges"/>
    </>}
    {page === 'settings' && <section className="catalogue settings"><h1>Settings</h1>
      <div className="settings-grid"><AudioSettings/>
        <div className="audio-settings"><h2>Camera</h2><p>A game asks for your camera when you press Play. Video is processed on this device and never uploaded.</p>
          <AdvancedCameraSettings/></div></div>
    </section>}
    {page === 'rankings' && <Suspense fallback={<p className="notice-panel" role="status">Loading rankings…</p>}><Rankings/></Suspense>}
    {page === 'arcade' && <>
      <section className="branch-hero arcade-hero">
        <div><span className="chip">Motion Arcade</span><h1>You are the controller.</h1><p>Run, strike and stack with your whole body.</p></div><ArcadeCover/>
      </section>
      <Catalogue title="Arcade challenges" arcade fitness={false}/>
    </>}
  </main>{footer}</>;
}

const fitnessGames = [
  {route:'squats', title:'Squat Challenge', time:45, cue:'Lower into a squat, then stand tall.', rule:'fitness-squat-standard-45s-solo-v1', art:<SquatArt/>},
  {route:'jacks', title:'Jumping Jacks', time:30, cue:'Arms up, feet apart, then back to standing.', rule:'jumping-jacks-v2', art:<JackArt/>},
  {route:'pushups', title:'Push-up Battle', time:45, cue:'Face a low camera. Lower, then press back up.', rule:'pushups-v1', art:<PushupArt/>},
];
const arcadeGames = [
  {route:'obstacles', title:'Obstacle Run', time:45, cue:'Dodge trains, jump barriers and chase coins.', rule:'obstacle-run-v1', endless:import.meta.env.VITE_SPRINT_VALIDATION==='true', art:<ArcadeCover/>},
];

function Catalogue({title, arcade = false}: {title: string; arcade?: boolean; fitness?: boolean}) {
  return <section className="catalogue">
    <h2>{title}</h2>
    <div className="catalogue-cards">{(arcade ? arcadeGames : fitnessGames).map(game=><article className="activity-card" key={game.route}>
      {game.art}
      <div><h3>{game.title}</h3><p>{game.cue}</p><p className="card-meta"><span className="chip">{'endless' in game && game.endless ? 'Endless' : game.time+' sec'}</span></p>
        <div className="controls mode-links" aria-label={game.title+' modes'}>
          <a className="button primary" href={'#'+game.route} aria-label={'Play '+game.title}>Play</a>
          {PRIVATE_DUEL && <a className="button" href={'#duel?activity='+game.rule}>Private Duel</a>}
          {PRIVATE_DUEL && LIVE_RIVAL && <a className="button" href={'#rival?activity='+game.rule}>Live Rival</a>}
          {PRIVATE_DUEL && game.route==='obstacles' && <a className="button" href="#duel?activity=obstacle-duel-v1">Tactical Duel</a>}
        </div>
      </div>
    </article>)}{arcade && <article className="activity-card">
      <BeatStrikeCover/>
      <div><h3>Beat Strike</h3><p>Hit every target on the beat with your hands.</p><p className="card-meta"><span className="chip">Full songs</span></p>
        <div className="controls mode-links"><a className="button primary" href="#beat-strike" aria-label="Play Beat Strike">Play</a></div>
      </div>
    </article>}{arcade && <article className="activity-card">
      <PhysTrisCover/>
      <div><h3>PhysTris</h3><p>Lean, reach and stack falling blocks.</p><p className="card-meta"><span className="chip">6 modes</span></p>
        <div className="controls mode-links"><a className="button primary" href="#phystris" aria-label="Play PhysTris">Play</a></div>
      </div>
    </article>}</div>
  </section>;
}
