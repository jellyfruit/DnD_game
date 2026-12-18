import { useState } from 'preact/hooks';
import { t } from '../i18n/t';

/** "New game" needs a second tap to confirm; the autosave is cleared only then. */
export function NewGameButton({ onConfirm }: { onConfirm: () => void }) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button
        type="button"
        class="btn tb"
        aria-label={t('menu.newGame')}
        onClick={() => setAsking(true)}
      >
        <span class="tb-icon" aria-hidden="true">
          {t('icon.newGame')}
        </span>
        <span class="tb-label">{t('menu.newGame')}</span>
      </button>
    );
  }
  return (
    <span class="confirm">
      <button
        type="button"
        class="btn btn-danger"
        onClick={() => {
          setAsking(false);
          onConfirm();
        }}
      >
        {t('menu.newGameConfirm')}
      </button>
      <button type="button" class="btn" onClick={() => setAsking(false)}>
        {t('menu.cancel')}
      </button>
    </span>
  );
}
