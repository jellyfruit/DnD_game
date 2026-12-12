import type { CheckBreakdown, D20Roll } from '../../engine/diceEngine';
import { computeCheckBreakdown, difficultyStars, canFreeReroll } from '../../engine/diceEngine';
import type { CheckSession } from '../../store/adventure';
import type { ChoiceSpec, HeroInstance, StoryCartridge } from '../../types/engine';
import { t } from '../../ui-text/en';

export function Dice({ roll, rollKey }: { roll: D20Roll; rollKey: string }) {
  return (
    <div className="dice" aria-label={`${t.rolled} ${roll.kept}`}>
      {roll.dice.map((d, i) => (
        <div key={`${rollKey}-${i}`} className={`die${roll.dice.length > 1 ? (i === roll.keptIndex ? ' kept' : ' dropped') : ''}`} data-testid="die">{d}</div>
      ))}
      {roll.mode !== 'normal' && <span className="die-note">{roll.mode === 'advantage' ? t.advantage : t.disadvantage}</span>}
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
          <Dice roll={result.roll} rollKey={`${session.rerolled}`} />
          {session.phase === 'quiz' && session.quiz && (
            <div className="quiz" data-testid="quiz">
              <div className="equation">{result.roll.kept} {modText(session.quiz.modifier).replace('+', '+ ').replace('-', '− ')} = ?</div>
              <div className="quiz-options">
                {session.quiz.options.map((n) => (
                  <button key={n} className={`quiz-option${session.wrongAnswers.includes(n) ? ' wrong' : ''}`} disabled={session.wrongAnswers.includes(n)} onClick={() => onQuiz(n)}>{n}</button>
                ))}
              </div>
              <div className="muted">{session.wrongAnswers.length ? t.tryAgain : t.pickSum}</div>
            </div>
          )}
          {session.phase === 'reveal' && (
            <div className={`reveal ${result.success ? 'win' : 'lose'}`} data-testid="reveal">
              <div className="equation">{result.roll.kept} {modText(preview.totalModifier)} = <b>{result.total}</b> · {t.target} {dc}</div>
              <div className="verdict">
                {result.miracleTriumph ? t.miracle : result.success ? t.success : t.notYet}
                {result.sillyMishap && <span className="token">{t.silly}</span>}
              </div>
              <div className="check-actions">
                {!session.rerolled && canFreeReroll(hero) && <button onClick={onReroll}>{t.freeReroll}</button>}
                <button className="primary big" onClick={onContinue} data-testid="continue">{t.next} ▶</button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
