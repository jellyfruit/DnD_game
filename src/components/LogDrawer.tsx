import { useState } from 'preact/hooks';
import type { GameState } from '../engine/core';
import { t } from '../i18n/t';
import type { Ctx } from './actions';
import { describe } from './logText';

const SHOWN = 50;

type Line = { key: string; text: string; group: number };

/** Collapsible log: newest action first; the lines of one action keep their order. */
export function LogDrawer({ state, c }: { state: GameState; c: Ctx }) {
  const [open, setOpen] = useState(false);
  const groups: Line[][] = [];
  for (const entry of state.log.slice(-SHOWN)) {
    const text = describe(entry.event, c);
    if (!text) continue;
    const last = groups[groups.length - 1];
    const line = { key: `${entry.seq}-${entry.event.type}`, text, group: entry.seq };
    if (last && last[0]?.group === entry.seq) last.push(line);
    else groups.push([line]);
  }
  const lines = groups
    .reverse()
    .flatMap((g, gi) => g.map((line) => ({ ...line, fresh: gi === 0 })));
  return (
    <aside class={`log ${open ? 'log-open' : ''}`}>
      <button
        type="button"
        class="btn log-toggle"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {t(open ? 'log.hide' : 'story.open')}
      </button>
      {open && (
        <ol class="log-list">
          {lines.map((l, i) => (
            <li key={`${i}-${l.key}`} class={l.fresh ? 'log-new' : 'log-old'}>
              {l.text}
            </li>
          ))}
        </ol>
      )}
    </aside>
  );
}
