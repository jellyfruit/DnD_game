import { t } from '../i18n/t';

/** The acting player seen from behind: a simple shape in their colour until real art exists. */
export function HeroFigure({ name, color }: { name: string; color: string }) {
  return (
    <svg class="hero" viewBox="0 0 100 120" role="img" aria-label={t('stage.hero', { name })}>
      <ellipse cx="50" cy="114" rx="44" ry="6" fill="#0005" />
      <path
        d="M10 116 C10 78 26 66 50 66 C74 66 90 78 90 116 Z"
        fill={color}
        stroke="#0006"
        stroke-width="2"
      />
      <path d="M36 70 Q50 82 64 70" fill="none" stroke="#0004" stroke-width="3" />
      <circle cx="50" cy="44" r="24" fill="#6b4a2e" stroke="#0006" stroke-width="2" />
      <path d="M28 40 Q50 18 72 40" fill="none" stroke="#8a6440" stroke-width="4" />
    </svg>
  );
}
