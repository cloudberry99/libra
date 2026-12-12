import { playerIcons } from '../../../.generated/player-icons';
import type { PlayerInfo } from '../../shared/players/adapter';

export function PlayerIcon({ player }: { player: PlayerInfo }) {
  return player.icon ? (
    <img className="player-icon" src={playerIcons[player.icon]} alt="" />
  ) : (
    <span className={`player-icon ${player.color}`} aria-hidden="true">
      {player.initial}
    </span>
  );
}
