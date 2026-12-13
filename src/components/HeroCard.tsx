import type { CSSProperties } from 'react';
import type { HeroInstance, StoryCartridge } from '../types/engine';
import { t } from '../ui-text/en';
import { Puppet } from './stage/Puppet';

const badgeOf = (name: string) => name.trim().slice(0, 2).toUpperCase();

/** Read-only layout-A hero card (ui_layout_spec §3 SHEET_VIEW left column): puppet, name, origin · role, badges, quirk, stat gems. */
export function HeroCard({ hero, cartridge, onClose }: { hero: HeroInstance; cartridge: StoryCartridge; onClose?(): void }) {
  const { theme, stats } = cartridge.manifest;
  const origin = cartridge.origins.find((o) => o.id === hero.originId)?.name;
  const role = cartridge.roles.find((r) => r.id === hero.roleId)?.name;
  const style = { '--card-a': theme.accentColorHex, '--card-b': theme.secondaryColorHex } as CSSProperties;
  return (
    <article className="hero-card-ro" style={style} aria-label={`${t.campHeroCard}: ${hero.name}`} data-testid="hero-card">
      {onClose && <button className="hc-close" onClick={onClose} aria-label={t.close}>✕</button>}
      <div className="hc-puppet">
        <Puppet kind="hero" facing="right" motion="idle" motionKey={0} name={hero.name} badge={badgeOf(hero.name)} primary={hero.visuals.primaryColorHex} secondary={hero.visuals.secondaryColorHex} mood="friendly" />
      </div>
      <h3 className="hc-name">{hero.name}</h3>
      <span className="hc-sub">{[origin, role].filter(Boolean).join(' · ') || (hero.isCompanion ? t.campCompanion : '')}</span>
      <div className="hc-badges">
        <span className="hc-badge heart"><b>{hero.vitality}/{hero.maxVitality}</b></span>
        <span className="hc-badge star"><b>{hero.focusPool}/{hero.maxFocusPool}</b></span>
        <small>{theme.vitalityLabel}</small>
        <small>{theme.focusPoolLabel}</small>
      </div>
      <span className="hc-sub">{t.lvl} {hero.level} · {hero.xp} XP</span>
      {hero.quirk && <p className="hc-quirk">{hero.quirk}</p>}
      <ul className="hc-gems">
        {(Object.keys(stats) as (keyof typeof stats)[]).map((k) => (
          <li key={k} style={{ borderColor: stats[k].colorHex }}>
            <span>{stats[k].label}</span>
            <b>{hero.baseStats[k] + (hero.bonusAllocated[k] ?? 0)}</b>
          </li>
        ))}
      </ul>
    </article>
  );
}
