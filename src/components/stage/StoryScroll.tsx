import { useEffect, useState } from 'react';
import { setDucked } from './sfx';
import { choiceAvailability } from '../../engine/clues';
import { difficultyStars, itemsGrantingAdvantage } from '../../engine/diceEngine';
import { isEnding } from '../../engine/adventure';
import type { Outcome } from '../../store/adventure';
import type { ChoiceSpec, HeroInstance, SaveSlotState, SceneSpec, StoryCartridge } from '../../types/engine';
import { t } from '../../ui-text/en';

function outcomeLine(o: Outcome, cartridge: StoryCartridge, targetName: string | undefined): string {
  const parts: string[] = [];
  const e = o.effect;
  if (o.result) parts.push(`${o.heroName}: ${o.result.roll.kept}${o.result.totalModifier >= 0 ? '+' : '−'}${Math.abs(o.result.totalModifier)} = ${o.result.total} (${t.target} ${o.result.dc})`);
  if (e.kind === 'fail') parts.push(t.failLine + (o.vitalityLost ? ` −${o.vitalityLost} ${cartridge.manifest.theme.vitalityLabel}` : ''));
  else if (e.kind === 'shield_hit') parts.push(e.broken ? t.shieldBroke : t.shieldCracked);
  else if (e.kind === 'target_hit') parts.push(e.defeated ? `${targetName ?? ''} ${t.cleared}` : `${targetName ?? ''} −${e.damage}`);
  else if (e.kind === 'deflected') parts.push(t.deflected);
  if (o.clueGranted) parts.push(t.clueFound);
  if (o.xpGained) parts.push(`+${o.xpGained} XP`);
  return parts.join(' · ');
}

/** Bottom 35%: storyteller scroll, cues, outcome line and the big choice buttons (SPEC §4.1). */
export function StoryScroll({ cartridge, scene, slot, outcome, hero, pendingNext, locked, onChoose, onNext, onMenu, onRestart }: {
  cartridge: StoryCartridge; scene: SceneSpec; slot: SaveSlotState; outcome: Outcome | null; hero: HeroInstance;
  pendingNext: boolean; locked: boolean;
  onChoose(c: ChoiceSpec): void; onNext(): void; onMenu(): void; onRestart(): void;
}) {
  const [open, setOpen] = useState(true);
  // Storyteller ducking (spec §5): sound effects drop to 30% while the scroll is open and nothing is animating; any tap that starts play restores them first.
  useEffect(() => { setDucked(open && !locked); return () => setDucked(false); }, [open, locked]);
  const act = (fn: () => void) => () => { setDucked(false); fn(); };
  const stats = cartridge.manifest.stats;
  return (
    <section className={`scroll${open ? '' : ' collapsed'}`} data-testid="scroll">
      <button className="scroll-toggle" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? '▾' : '▴'} {scene.title}</button>
      {open && (
        <div className="scroll-body">
          <div className="prose">
            {scene.proseParagraphs.map((para, i) => <p key={i}>{para}</p>)}
            {scene.cues.length > 0 && (
              <div className="cues">
                {scene.cues.map((c, i) => <span key={i} className={`cue cue-${c.type}`}>{t.cue[c.type]}: {c.text}</span>)}
              </div>
            )}
          </div>
          <div className={`actions${locked ? ' action-lock' : ''}`}>
            {outcome && <div className="outcome" role="status" data-testid="outcome">{outcomeLine(outcome, cartridge, scene.targetEntity?.name)}</div>}
            {pendingNext ? (
              <button className="primary big choice" onClick={act(onNext)} data-testid="next-scene">{t.next} ▶</button>
            ) : isEnding(scene) ? (
              <div className="ending">
                <strong>{t.theEnd}</strong>
                {slot.unlockedStickerIds.length > 0 && <div className="muted">{t.stickersWon}: {slot.unlockedStickerIds.map((id) => cartridge.stickers.find((s) => s.id === id)?.title ?? id).join(', ')}</div>}
                <div className="row"><button className="primary" onClick={onRestart}>{t.playAgain}</button><button onClick={onMenu}>{t.backToMenu}</button></div>
              </div>
            ) : (
              scene.choices.map((c) => {
                const avail = choiceAvailability(c, scene, slot.discoveredClueIds);
                const stat = c.stat ? stats[c.stat] : null;
                const gear = c.stat ? itemsGrantingAdvantage(hero, c.tags ?? []) : [];
                return (
                  <button key={c.id} className="choice" disabled={locked || !avail.available} onClick={act(() => onChoose(c))} data-testid={`choice-${c.id}`}>
                    {stat ? <span className="stat-badge" style={{ background: stat.colorHex }}>{stat.shortCode}</span> : <span className="stat-badge story">→</span>}
                    <span className="choice-label">{c.label}</span>
                    {c.dc !== undefined && c.stat && <span className="stars" title={`${t.target} ${c.dc}`}>{'★'.repeat(difficultyStars(c.dc))}</span>}
                    {gear.length > 0 && <span className="chip equipped">▲ {gear.map((g) => g.name).join(', ')}</span>}
                    {!avail.available && <span className="chip">{t.cluesMissing(avail.cluesMissing)}</span>}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </section>
  );
}
