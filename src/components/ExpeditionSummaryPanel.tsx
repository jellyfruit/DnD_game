import type { ExpeditionSummary, StoryCartridge } from '../types/engine';
import { t } from '../ui-text/en';

/** DESIGN §13.5: what the party brought home (or dropped) when an expedition ended. */
export function ExpeditionSummaryPanel({ cartridge, summary, onAgain, onMenu }: {
  cartridge: StoryCartridge; summary: ExpeditionSummary; onAgain(): void; onMenu(): void;
}) {
  const title = summary.kind === 'victory' ? t.victoryTitle : summary.kind === 'safe' ? t.safeTitle : t.emergencyTitle;
  const names = (items: { name: string }[]) => (items.length ? items.map((i) => i.name).join(', ') : t.nothing);
  const stickers = summary.stickersWon.map((id) => cartridge.stickers.find((s) => s.id === id)?.title).filter(Boolean);
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label={t.expeditionOver} data-testid="expedition-summary" data-kind={summary.kind}>
      <div className="overlay-card">
        <header><h2>{title}</h2></header>
        <div className="overlay-body">
          <p>{t.tilesExplored}: <b>{summary.tilesFlipped}</b></p>
          <p>{t.xpEarned}: <b>{summary.xpGained}</b></p>
          <p>{t.treasureKept}: <b data-testid="summary-kept">{names(summary.bankedItems)}</b></p>
          {summary.lostItems.length > 0 && <p>{t.treasureLost}: <b data-testid="summary-lost">{names(summary.lostItems)}</b></p>}
          {stickers.length > 0 && <p>{t.stickersWon}: <b>{stickers.join(', ')}</b></p>}
          <div className="row">
            <button className="primary big" onClick={onAgain} data-testid="summary-again">{t.anotherExpedition}</button>
            <button className="big" onClick={onMenu} data-testid="summary-menu">{t.back}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
