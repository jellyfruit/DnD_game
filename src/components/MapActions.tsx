import { useEffect, useRef } from 'preact/hooks';
import type { GameState } from '../engine/core';
import type { AvailableAction } from '../engine/core/available';
import { t } from '../i18n/t';
import { ActionButton } from './ActionButton';
import type { Ctx } from './actions';

const PREVIEW_TYPES = ['rotatePreview', 'placeTile', 'redrawPreview'];

type Props = {
  state: GameState;
  avail: AvailableAction[];
  c: Ctx;
  onRun: (a: AvailableAction) => void;
};

/** Rotate / Place / Redraw while a tile is previewed; direction buttons when stuck. */
export function MapActions({ state, avail, c, onRun }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const previewing = state.preview !== null;
  useEffect(() => {
    if (previewing) ref.current?.scrollIntoView({ block: 'nearest' });
  }, [previewing]);
  const preview = avail.filter((a) => PREVIEW_TYPES.includes(a.type));
  const breaches = avail.filter((a) => a.type === 'breach');
  if (!previewing && breaches.length === 0) return null;
  const list = previewing ? preview : breaches;
  return (
    <div class="panel" ref={ref}>
      <p>{t(previewing ? 'map.previewHint' : 'map.stuck')}</p>
      <div class="buttons">
        {list.map((a) => (
          <ActionButton key={`${a.type}-${a.dir ?? ''}`} a={a} c={c} onRun={onRun} />
        ))}
      </div>
    </div>
  );
}
