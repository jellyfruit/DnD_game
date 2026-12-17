import type { GameEvent } from '../engine/core';
import type { CheckResult } from '../engine/rules/check';
import { t } from '../i18n/t';
import type { Ctx } from './actions';
import { describe, rollOf } from './logText';

const label = (source: string): string => {
  const text = t(`src.${source}`);
  return text === `src.${source}` ? source : text;
};

/** Dice faces, plus the small breakdown line. */
export function RollCard({ result, who }: { result: CheckResult; who: string }) {
  const parts = result.breakdown.map((b) => `${label(b.source)} ${b.value}`).join(' + ');
  return (
    <div class={`roll ${result.success ? 'roll-ok' : 'roll-bad'}`}>
      <div class="roll-top">
        <span class="roll-who">{t('roll.who', { name: who })}</span>
        <span class="dice">
          {result.rolls.map((r, i) => (
            <span key={`${i}-${r}`} class={`die ${r === result.natural ? 'die-kept' : ''}`}>
              {r}
            </span>
          ))}
        </span>
        <span class="roll-total">{result.total}</span>
      </div>
      <small class="roll-line">
        {parts} = {result.total} ({t('roll.vs', { dc: result.dc })})
      </small>
    </div>
  );
}

/** What just happened: roll cards and narration lines, in order. */
export function FeedView({ feed, c }: { feed: GameEvent[]; c: Ctx }) {
  const items = feed.flatMap((ev, i) => {
    const roll = rollOf(ev, c);
    const text = describe(ev, c);
    const out: preact.JSX.Element[] = [];
    if (roll) out.push(<RollCard key={`r${i}`} result={roll.result} who={roll.who} />);
    if (text && ev.type !== 'turnStarted')
      out.push(
        <p key={`t${i}`} class="feed-line">
          {text}
        </p>,
      );
    return out;
  });
  if (items.length === 0) return null;
  return <div class="feed">{items}</div>;
}
