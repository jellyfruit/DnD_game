import type { CartridgeThemeConfig } from '../../types/engine';
import { t } from '../../ui-text/en';

/**
 * Grid maps: leaving early (SPEC §9.4) or ending an Uncharted run (SPEC §5.3).
 * early = chapter grid; safe = expedition with supply left; emergency = expedition with no supply.
 */
export function RetreatModal({ theme, mode = 'early', onConfirm, onCancel }: {
  theme: CartridgeThemeConfig; mode?: 'early' | 'safe' | 'emergency'; onConfirm(): void; onCancel(): void;
}) {
  const expedition = mode !== 'early';
  return (
    <div className="mb-modal" role="dialog" aria-modal="true" data-testid="retreat-modal" data-mode={mode}>
      <div className="mb-modal-box">
        <h2>{expedition ? t.extractTitle : t.retreat}</h2>
        <p>{mode === 'emergency' ? t.extractEmergency : mode === 'safe' ? t.extractSafe : t.retreatAsk}</p>
        <p className="muted">{theme.hubLabel}</p>
        <div className="row">
          <button onClick={onCancel} className="big" data-testid="retreat-no">{t.retreatNo}</button>
          <button onClick={onConfirm} className="primary big" data-testid="retreat-yes">
            {mode === 'emergency' ? t.extractEmergencyYes : expedition ? t.extractYes : t.retreatYes}
          </button>
        </div>
      </div>
    </div>
  );
}
