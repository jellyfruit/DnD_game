import type { AllSave, TitlePuppet, TitleSave } from '../store/gameStore';
import { t } from '../ui-text/en';

export function PuppetBadges({ puppets }: { puppets: TitlePuppet[] }) {
  return (
    <span className="save-badges" aria-hidden>
      {puppets.map((p) => (
        <i key={p.id} style={{ background: `linear-gradient(135deg, ${p.primary}, ${p.secondary})` }}>{p.badge}</i>
      ))}
    </span>
  );
}

export const lastPlayed = (iso: string): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
};

/** Summary body shared by the cover picker and library save cards. */
export function SaveSummary({ save, showStory }: { save: TitleSave & Partial<AllSave>; showStory: boolean }) {
  return (
    <span className="save-text">
      <strong>{save.heroNames.join(', ') || '—'}</strong>
      {showStory && save.shortTitle && <span>{save.shortTitle}</span>}
      {save.chapterTitle && <span className="muted">{t.chapter}: {save.chapterTitle}</span>}
      <small>{t.lastPlayed}: {lastPlayed(save.updatedAt)}</small>
    </span>
  );
}
