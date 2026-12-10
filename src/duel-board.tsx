import {DUEL_ACTIVITIES, type DuelGame} from './duel-client';
export function DuelBoard({game}: {game: DuelGame}) {
  const slots = DUEL_ACTIVITIES[game.snapshot.rules].slots;
  return <aside className="duel-board" aria-label="Confirmed match scores">
    <span><b>{game.snapshot.me}</b><strong>{game.snapshot.myScore}</strong>{!!slots && <meter aria-label="Your obstacles cleared" min={0} max={slots} value={game.snapshot.myScore / 100}/>}</span>
    <span className="duel-vs">VS</span>
    <span><b>{game.snapshot.other ?? 'Waiting for player'}</b><strong>{game.snapshot.otherScore}</strong>{!!slots && <meter aria-label="Opponent obstacles cleared" min={0} max={slots} value={game.snapshot.otherScore / 100}/>}</span>
    {(game.network || !game.snapshot.connected) && <p role="status">{game.network || 'Opponent disconnected. Waiting for reconnection…'}</p>}
  </aside>;
}
