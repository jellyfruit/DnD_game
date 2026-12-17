import { useState } from 'preact/hooks';
import { t } from '../i18n/t';

/** "New game" needs a second tap to confirm; the autosave is cleared only then. */
export function NewGameButton({ onConfirm }: { onConfirm: () => void }) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button type="button" class="btn" onClick={() => setAsking(true)}>
        {t('menu.newGame')}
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
