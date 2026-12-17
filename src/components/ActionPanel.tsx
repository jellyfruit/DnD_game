import type { GameState } from '../engine/core';
import type { AvailableAction } from '../engine/core/available';
import { t } from '../i18n/t';
import { ActionButton } from './ActionButton';
import type { Ctx } from './actions';

const HANDLED_ELSEWHERE = [
  'move',
  'revealTile',
  'breach',
  'rotatePreview',
  'placeTile',
  'redrawPreview',
  'cancelPreview',
  'setDiceMode',
];
const ORDER = ['acknowledgeKo', 'engage', 'retreat', 'rescue', 'cheer', 'useSkill', 'useItem'];

const rank = (a: AvailableAction): number => {
  const i = ORDER.indexOf(a.type);
  if (a.type === 'endTurn') return 100;
  return i < 0 ? 50 : i;
};

type Props = {
  state: GameState;
  avail: AvailableAction[];
  c: Ctx;
  onRun: (a: AvailableAction) => void;
};

/** Everything that is not on the map: skills, items, rescue, cheer, end turn. */
export function ActionPanel({ state, avail, c, onRun }: Props) {
  const player = state.players[state.turn.current];
  const list = avail
    .filter((a) => !HANDLED_ELSEWHERE.includes(a.type))
    .sort((a, b) => rank(a) - rank(b));
  const ko = state.turn.koNotice && player?.ko;
  return (
    <section class="panel actions">
      <h2>{t('panel.title', { name: player?.name ?? '' })}</h2>
      {ko && (
        <p class="ko-note">
          {t('ko.notice', { name: player.name, n: player.ko?.turnsRemaining ?? 0 })}
        </p>
      )}
      {!ko && <p class="hint">{t('panel.moves', { n: state.turn.movesLeft })}</p>}
      <div class="buttons">
        {list.map((a) => (
          <ActionButton
            key={`${a.type}-${a.targetId ?? ''}-${a.itemId ?? ''}-${a.source ?? ''}`}
            a={a}
            c={c}
            onRun={onRun}
          />
        ))}
      </div>
    </section>
  );
}
