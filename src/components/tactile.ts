import { playSfx } from '../engine/soundEngine';

let installed = false;

/**
 * game_feel_spec §1: every button squashes on press (CSS `[data-pressed]`) and springs back on release with a tap sound.
 * One delegated listener, so no component has to opt in. Disabled and aria-disabled controls stay still.
 */
export function installTactileFeel(): void {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  let held: Element | null = null;
  const pick = (e: Event) => {
    const el = (e.target as Element | null)?.closest?.('button, [role="button"]') ?? null;
    return el && !(el as HTMLButtonElement).disabled && el.getAttribute('aria-disabled') !== 'true' ? el : null;
  };
  const release = (sound: boolean) => {
    if (!held) return;
    held.removeAttribute('data-pressed');
    held = null;
    if (sound) playSfx('tap');
  };
  document.addEventListener('pointerdown', (e) => {
    release(false);
    held = pick(e);
    held?.setAttribute('data-pressed', '');
  }, { passive: true });
  document.addEventListener('pointerup', () => release(true), { passive: true });
  document.addEventListener('pointercancel', () => release(false), { passive: true });
  document.addEventListener('pointerleave', () => release(false), { passive: true });
}
