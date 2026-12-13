import { useEffect, useRef, useState } from 'react';
import { playSfx } from '../../engine/soundEngine';
import type { CheckBreakdown, D20Roll } from '../../engine/diceEngine';
import { computeCheckBreakdown, difficultyStars, canFreeReroll } from '../../engine/diceEngine';
import type { CheckSession } from '../../store/adventure';
import type { ChoiceSpec, HeroInstance, StoryCartridge } from '../../types/engine';
import { t } from '../../ui-text/en';

const TUMBLE_MS = 900;
const SETTLE_MS = 250;
const HITSTOP_MS = 150;

/** game_feel_spec §3: tumble (900ms) -> advantage/disadvantage settle (250ms) -> nat 20 / nat 1 drama. */
export function Dice({ roll, rollKey, onSettled }: { roll: D20Roll; rollKey: string; onSettled?(): void }) {
  const [stage, setStage] = useState<'tumble' | 'settle' | 'done'>('tumble');
  const [face, setFace] = useState(() => 1 + Math.floor(Math.random() * 20));
  const multi = roll.dice.length > 1;
  const nat = roll.kept === 20 ? 'nat20' : roll.kept === 1 ? 'nat1' : '';
  useEffect(() => {
    setStage('tumble');
    const timers: ReturnType<typeof setTimeout>[] = [];
    const spin = setInterval(() => setFace(1 + Math.floor(Math.random() * 20)), 80);
    timers.push(setTimeout(() => { clearInterval(spin); setStage(multi ? 'settle' : 'done'); }, TUMBLE_MS));
    let at = TUMBLE_MS;
    if (multi) { at += SETTLE_MS; timers.push(setTimeout(() => setStage('done'), at)); }
    if (nat === 'nat20') { timers.push(setTimeout(() => playSfx('crit'), at)); at += HITSTOP_MS; }
    if (nat === 'nat1') timers.push(setTimeout(() => playSfx('fumble'), at));
    timers.push(setTimeout(() => onSettled?.(), at));
    return () => { clearInterval(spin); timers.forEach(clearTimeout); };
  }, [rollKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const tumbling = stage === 'tumble';
  return (
    <div className={`dice${nat && stage === 'done' ? ` ${nat}` : ''}`} aria-label={`${t.rolled} ${roll.kept}`}>
      {roll.dice.map((d, i) => (
        <div key={`${rollKey}-${i}`}
          className={`die${tumbling ? ' tumbling' : ''}${multi && !tumbling ? (i === roll.keptIndex ? ' kept' : ' dropped') : ''}`}
          style={tumbling ? { animationDelay: `${i * 60}ms` } : undefined} data-testid="die">
          {tumbling ? face : d}
        </div>
      ))}
      {roll.mode !== 'normal' && !tumbling && <span className="die-note">{roll.mode === 'advantage' ? t.advantage : t.disadvantage}</span>}
      {!tumbling && nat === 'nat20' && <span className="crit-burst" aria-hidden />}
      {!tumbling && nat === 'nat1' && <span className="fumble-icon" aria-hidden>💦</span>}
    </div>
  );
}

export const modText = (n: number) => (n >= 0 ? `+${n}` : `${n}`);

function sourceName(src: string, cartridge: StoryCartridge): string {
  if (src === 'focus') return cartridge.manifest.theme.focusPoolLabel;
  if (src === 'assist') return t.assist;
  if (src.startsWith('item:')) return cartridge.items.find((i) => i.id === src.slice(5))?.name ?? src;
  if (src.startsWith('world:')) return cartridge.worldModifiers.find((m) => m.id === src.slice(6))?.title ?? src;
  return src;
}

/** The roll flow: get ready (focus, helpers) -> roll -> math quiz or auto total -> result (SPEC §5.1). */
export function CheckPanel({ cartridge, hero, choice, session, onRoll, onCancel, onFocus, onQuiz, onReroll, onContinue }: {
  cartridge: StoryCartridge; hero: HeroInstance; choice: ChoiceSpec; session: CheckSession;
  onRoll(): void; onCancel(): void; onFocus(): void; onQuiz(n: number): void; onReroll(): void; onContinue(): void;
}) {
  const stat = cartridge.manifest.stats[choice.stat!];
  const dc = choice.dc ?? 11;
  const preview: CheckBreakdown = session.breakdown ?? computeCheckBreakdown({
    hero, stat: choice.stat!, dc, choiceTags: choice.tags ?? [], assists: session.assists, focusBoost: session.focusBoost,
  });
  const result = session.result;
  const sources = [...preview.advantageSources.map((s) => `▲ ${sourceName(s, cartridge)}`), ...preview.disadvantageSources.map((s) => `▼ ${sourceName(s, cartridge)}`)];
  const { focusPoolLabel } = cartridge.manifest.theme;
  const rollKey = `${session.rerolled}`;
  // Controls stay locked until the dice have landed; a right answer flashes green for 250ms before the check moves on.
  const [settledKey, setSettledKey] = useState<string | null>(null);
  const [okPick, setOkPick] = useState<number | null>(null);
  const locked = session.phase !== 'prepare' && settledKey !== rollKey;
  // Math-to-action chain: a right answer that wins the check hands straight to the action animation after the
  // sum snaps (~450ms). A failed check keeps the reveal so the free re-roll stays reachable.
  const committed = useRef(false);
  const autoGo = session.phase === 'reveal' && !!session.quiz && !!result?.success;
  useEffect(() => {
    if (!autoGo) return;
    const id = setTimeout(() => { if (!committed.current) { committed.current = true; onContinue(); } }, 450);
    return () => clearTimeout(id);
  }, [autoGo]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (n: number) => {
    if (n === session.quiz?.target) {
      setOkPick(n);
      setTimeout(() => { setOkPick(null); onQuiz(n); }, 250);
    } else onQuiz(n);
  };

  return (
    <div className="check-panel" data-testid="check-panel" data-phase={session.phase}>
      <div className="check-head">
        <span className="stat-badge" style={{ background: stat.colorHex }}>{stat.shortCode}</span>
        <strong>{choice.label}</strong>
        <span className="muted">{hero.name} · {t.target} {dc} {'★'.repeat(difficultyStars(dc))}</span>
      </div>

      {session.phase === 'prepare' && (
        <div className="check-body">
          <div className="check-mods">
            <div>{stat.label} {modText(preview.statModifier)}{preview.equipmentBonus ? ` · ${t.gear} ${modText(preview.equipmentBonus)}` : ''}{preview.assistBonus ? ` · ${t.assist} ${modText(preview.assistBonus)}` : ''}{preview.windedPenalty ? ` · ${t.winded} ${modText(preview.windedPenalty)}` : ''}</div>
            {sources.map((s) => <div key={s} className="chip">{s}</div>)}
            <div className="muted">{t.assistHint}</div>
          </div>
          <div className="check-actions">
            {choice.focusBoostAllowed !== false && (
              <button className={session.focusBoost ? 'primary' : ''} disabled={!session.focusBoost && hero.focusPool < 1} onClick={onFocus}>
                {t.boost} ({focusPoolLabel} {hero.focusPool})
              </button>
            )}
            <button className="primary big" onClick={onRoll} data-testid="roll">{t.roll}</button>
            <button onClick={onCancel}>{t.back}</button>
          </div>
        </div>
      )}

      {session.phase !== 'prepare' && result && (
        <div className="check-body">
          <Dice roll={result.roll} rollKey={rollKey} onSettled={() => setSettledKey(rollKey)} />
          {session.phase === 'quiz' && session.quiz && (
            <div className={`quiz${locked ? ' action-lock' : ''}`} data-testid="quiz">
              <div className="equation">{result.roll.kept} <span className="mod-fly" key={rollKey}>{modText(session.quiz.modifier).replace('+', '+ ').replace('-', '− ')}</span> = ?</div>
              <div className="quiz-options">
                {session.quiz.options.map((n) => (
                  <button key={n} className={`quiz-option${session.wrongAnswers.includes(n) ? ' wrong' : ''}${okPick === n ? ' ok' : ''}`} disabled={session.wrongAnswers.includes(n) || okPick !== null} onClick={() => pick(n)}>{n}</button>
                ))}
              </div>
              <div className="muted">{session.wrongAnswers.length ? t.tryAgain : t.pickSum}</div>
            </div>
          )}
          {session.phase === 'reveal' && (
            <div className={`reveal ${result.success ? 'win' : 'lose'}`} data-testid="reveal">
              <span className="energy-beam" aria-hidden />
              <div className="equation">{result.roll.kept} {modText(preview.totalModifier)} = <b className="snap">{result.total}</b> · {t.target} {dc}</div>
              <div className="verdict">
                {result.miracleTriumph ? t.miracle : result.success ? t.success : t.notYet}
                {result.sillyMishap && <span className="token">{t.silly}</span>}
              </div>
              <div className={`check-actions${locked ? ' action-lock' : ''}`}>
                {!session.rerolled && canFreeReroll(hero) && <button onClick={onReroll}>{t.freeReroll}</button>}
                <button className="primary big" onClick={() => { if (!committed.current) { committed.current = true; onContinue(); } }} data-testid="continue">{t.next} ▶</button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
