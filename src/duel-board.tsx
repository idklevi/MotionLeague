import {ScoreValue} from './score-feedback';
import {DUEL_ACTIVITIES, type DuelGame} from './duel-client';
export function DuelBoard({game}: {game: DuelGame}) {
  const slots = game.snapshot.rules === 'obstacle-duel-v1' ? 0 : DUEL_ACTIVITIES[game.snapshot.rules].slots;
  return <aside className="duel-board" aria-label="Confirmed match scores">
    <span><b>{game.snapshot.me}</b><ScoreValue value={game.snapshot.myScore}/>{!!slots && <meter aria-label="Your obstacles cleared" min={0} max={slots} value={game.snapshot.myScore / 100}/>}</span>
    <span className="duel-vs">VS<small>Confirmed</small></span>
    <span><b>{game.snapshot.other ?? 'Waiting for player'}</b><ScoreValue value={game.snapshot.otherScore}/>{!!slots && <meter aria-label="Opponent obstacles cleared" min={0} max={slots} value={game.snapshot.otherScore / 100}/>}</span>
    {(game.network || !game.snapshot.connected) && <p role="status">{game.network || 'Opponent disconnected. Waiting for reconnection…'}</p>}
  </aside>;
}
