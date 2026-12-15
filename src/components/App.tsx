import { ENGINE_VERSION } from '../engine/version';
import { t } from '../i18n/t';

export function App() {
  return (
    <main class="shell">
      <h1>{t('app.title')}</h1>
      <p>{t('app.engineVersion', { version: ENGINE_VERSION })}</p>
    </main>
  );
}
