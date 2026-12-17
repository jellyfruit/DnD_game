import { useEffect, useRef, useState } from 'preact/hooks';
import type { GameEvent } from '../engine/core';
import { t } from '../i18n/t';

/** `?debug` only: seconds on the current turn and the average of finished turns. */
export function PlaytestTimer({ feed }: { feed: GameEvent[] }) {
  const started = useRef(performance.now());
  const durations = useRef<number[]>([]);
  const [, setTick] = useState(0);

  useEffect(() => {
    if (!feed.some((e) => e.type === 'turnStarted')) return;
    const now = performance.now();
    // The first turn of a new adventure starts the clock; setup time does not count.
    if (!feed.some((e) => e.type === 'adventureStarted')) {
      durations.current = [...durations.current, (now - started.current) / 1000];
    }
    started.current = now;
  }, [feed]);

  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), 500);
    return () => clearInterval(id);
  }, []);

  const list = durations.current;
  const avg = list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0;
  const now = (performance.now() - started.current) / 1000;
  return (
    <div class="timer" data-testid="timer">
      {t('timer.line', { now: now.toFixed(0), avg: avg.toFixed(0), n: list.length })}
    </div>
  );
}
