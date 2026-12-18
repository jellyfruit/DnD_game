import type { CheckResult } from '../engine/rules/check';
import { t } from '../i18n/t';
import { sumParts } from './RollBeat';
import type { Story } from './story';
import { partLabel } from './text';

/** Dice faces, plus the small breakdown line. */
export function RollCard({
  result,
  who,
  stats,
}: {
  result: CheckResult;
  who: string;
  stats: string[];
}) {
  const parts = sumParts(result.breakdown)
    .map((b) => `${partLabel(b, stats)} ${b.value}`)
    .join(' + ');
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

/**
 * The story: newest line large with the last roll under it, a few older lines fading below.
 * Stacked screens show it as one line with the roll beside it (CSS, layout.css).
 */
export function FeedView({
  story,
  intro,
  stats,
}: {
  story: Story<{ result: CheckResult; who: string }>;
  intro: string | null;
  stats: string[];
}) {
  const [newest, ...older] = story.lines;
  return (
    <div class={`story ${newest ? 'story-told' : ''}`}>
      <h2 class="story-title">{t('story.title')}</h2>
      {intro && <p class="narration story-intro">{intro}</p>}
      {newest && (
        <p key={newest.key} class="story-new">
          {newest.text}
        </p>
      )}
      {story.roll && <RollCard result={story.roll.result} who={story.roll.who} stats={stats} />}
      {older.length > 0 && (
        <ol class="story-old">
          {older.map((l) => (
            <li key={l.key}>{l.text}</li>
          ))}
        </ol>
      )}
    </div>
  );
}
