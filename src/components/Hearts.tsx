import { t } from '../i18n/t';
import { heartPips } from './heartPips';

type Props = { icon: string; label: string; value: number; max: number };

/** Health as hearts (D2): one per point, lost ones empty; over 10, one heart and the number. */
export function Hearts({ icon, label, value, max }: Props) {
  const view = heartPips(value, max);
  const n = view.kind === 'pips' ? view.full : view.value;
  const aria = t('hearts.aria', { n, max: Math.max(0, max), label });
  if (view.kind === 'count') {
    return (
      <span class="hearts hearts-count" role="img" aria-label={aria}>
        <span class="heart" aria-hidden="true">
          {icon}
        </span>
        <span class="hearts-num" aria-hidden="true">
          {view.value}/{view.max}
        </span>
      </span>
    );
  }
  return (
    <span class="hearts" role="img" aria-label={aria}>
      {Array.from({ length: view.full + view.empty }, (_, i) => (
        <span key={i} class={`heart ${i < view.full ? '' : 'heart-empty'}`} aria-hidden="true">
          {icon}
        </span>
      ))}
    </span>
  );
}
