type Props = { icon: string; label: string; value: number; max: number; kind: string };

/** A labelled bar: icon, name and value/max. */
export function Meter({ icon, label, value, max, kind }: Props) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div class={`meter meter-${kind}`} title={label}>
      <span class="meter-icon" aria-hidden="true">
        {icon}
      </span>
      <span class="meter-track" role="img" aria-label={`${label} ${value}/${max}`}>
        <span class="meter-fill" style={{ width: `${pct}%` }} />
      </span>
      <span class="meter-num">
        {value}/{max}
      </span>
    </div>
  );
}
