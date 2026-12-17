import type { CartridgeError } from '../engine/cartridge';
import { t } from '../i18n/t';

/** A readable list of everything wrong with a cartridge. */
export function BootError({ errors }: { errors: CartridgeError[] }) {
  return (
    <main class="boot">
      <h1>{t('boot.invalid')}</h1>
      <ul class="errors">
        {errors.map((e) => (
          <li key={`${e.file}|${e.path}|${e.message}`}>
            <strong>{e.file}</strong>
            {e.path && <code> {e.path}</code>}
            <div>{e.message}</div>
          </li>
        ))}
      </ul>
    </main>
  );
}
