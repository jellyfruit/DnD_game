import { useState } from 'preact/hooks';
import type { GameState } from '../engine/core';
import { t } from '../i18n/t';
import type { Ctx } from './actions';
import { describe } from './logText';

const SHOWN = 50;

/** Collapsible list of the newest log entries as short sentences. */
export function LogDrawer({ state, c }: { state: GameState; c: Ctx }) {
  const [open, setOpen] = useState(false);
  const lines = state.log
    .slice(-SHOWN)
    .reverse()
    .flatMap((entry) => {
      const text = describe(entry.event, c);
      return text ? [{ key: `${entry.seq}-${entry.event.type}-${text}`, text }] : [];
    });
  return (
    <aside class={`log ${open ? 'log-open' : ''}`}>
      <button
        type="button"
        class="btn log-toggle"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {t(open ? 'log.hide' : 'log.show')}
      </button>
      {open && (
        <ol class="log-list">
          {lines.map((l, i) => (
            <li key={`${i}-${l.key}`}>{l.text}</li>
          ))}
        </ol>
      )}
    </aside>
  );
}
