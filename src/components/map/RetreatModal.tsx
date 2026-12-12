import type { CartridgeThemeConfig } from '../../types/engine';
import { t } from '../../ui-text/en';

/** Grid maps: Early Retreat (SPEC §9.4). Two big buttons, no walls of text. */
export function RetreatModal({ theme, onConfirm, onCancel }: { theme: CartridgeThemeConfig; onConfirm(): void; onCancel(): void }) {
  return (
    <div className="mb-modal" role="dialog" aria-modal="true" data-testid="retreat-modal">
      <div className="mb-modal-box">
        <h2>{t.retreat}</h2>
        <p>{t.retreatAsk}</p>
        <p className="muted">{theme.hubLabel}</p>
        <div className="row">
          <button onClick={onCancel} className="big" data-testid="retreat-no">{t.retreatNo}</button>
          <button onClick={onConfirm} className="primary big" data-testid="retreat-yes">{t.retreatYes}</button>
        </div>
      </div>
    </div>
  );
}
