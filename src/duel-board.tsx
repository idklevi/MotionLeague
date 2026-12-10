import type {DuelGame} from './duel-client';
export function DuelBoard({game}: {game: DuelGame}) {
  const arcade = game.snapshot.rules === 'obstacle-run-v1';
  return <aside className="duel-board" aria-label="Confirmed match scores">
    <span><b>{game.snapshot.me}</b><strong>{game.snapshot.myScore}</strong>{arcade && <meter aria-label="Your obstacles cleared" min={0} max={17} value={game.snapshot.myScore / 100}/>}</span>
    <span className="duel-vs">VS</span>
    <span><b>{game.snapshot.other ?? 'Waiting for player'}</b><strong>{game.snapshot.otherScore}</strong>{arcade && <meter aria-label="Opponent obstacles cleared" min={0} max={17} value={game.snapshot.otherScore / 100}/>}</span>
    {(game.network || !game.snapshot.connected) && <p role="status">{game.network || 'Opponent disconnected. Waiting for reconnection…'}</p>}
  </aside>;
}
