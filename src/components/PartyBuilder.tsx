import { useMemo, useState, type CSSProperties } from 'react';
import { STAT_KEYS } from '../engine/diceEngine';
import { PARTY_MAX, baselineStats, bonusPointsLeft, canAddBonus, canRemoveBonus } from '../engine/heroBuilder';
import type { GameStore, HeroDraft, Traveler } from '../store/gameStore';
import { useGame } from '../store/gameStore';
import { t } from '../ui-text/en';
import type { StoryCartridge } from '../types/engine';
import { createAssetResolver, type AssetResolver } from '../engine/moduleLoader';
import { assetUrlsFor } from '../modules';
import { Puppet } from './stage/Puppet';
import '../styles/sheet.css';

/** Keeps the field above the iPad on-screen keyboard (SPEC §6.5). */
const scrollIntoView = (e: React.FocusEvent<HTMLInputElement>) =>
  setTimeout(() => e.target.scrollIntoView({ block: 'center', behavior: 'smooth' }), 300);

const badgeOf = (name: string) => name.trim().slice(0, 2).toUpperCase();

/** Puppet colours for a draft: saved visuals, else the cartridge theme (same fallback as heroBuilder). */
function puppetColors(c: StoryCartridge, d: HeroDraft) {
  const v = d.visuals ?? d.traveler?.hero.visuals;
  return { primary: v?.primaryColorHex ?? c.manifest.theme.accentColorHex, secondary: v?.secondaryColorHex ?? c.manifest.theme.secondaryColorHex };
}

function DraftPuppet({ cartridge, draft }: { cartridge: StoryCartridge; draft: HeroDraft }) {
  const { primary, secondary } = puppetColors(cartridge, draft);
  return <Puppet kind="hero" facing="right" motion="idle" motionKey={0} name={draft.name} badge={badgeOf(draft.name)} primary={primary} secondary={secondary} mood="friendly" />;
}

function PresetStep({ store, cartridge, draft, onCustomize, travelers, drafts }: {
  store: GameStore; cartridge: StoryCartridge; draft: HeroDraft; onCustomize(): void;
  travelers: Traveler[]; drafts: HeroDraft[];
}) {
  const s = store.getState();
  const { theme } = cartridge.manifest;
  return (
    <section className="sheet-step" aria-label={t.presets}>
      <h2>{t.presets}</h2>
      <p className="sheet-hint">{t.presetsHint}</p>
      <div className="preset-grid">
        {cartridge.presets.map((p) => {
          const origin = cartridge.origins.find((o) => o.id === p.originId);
          const role = cartridge.roles.find((r) => r.id === p.roleId);
          const picked = draft.name === p.name && draft.originId === p.originId && draft.roleId === p.roleId && !draft.traveler;
          return (
            <button key={p.id} className={`preset-card${picked ? ' picked' : ''}`} aria-pressed={picked} data-testid={`preset-${p.id}`}
              onClick={() => s.applyPreset(draft.id, p.id)}>
              <span className="preset-puppet"><Puppet kind="hero" facing="right" motion="idle" motionKey={0} name={p.name} badge={badgeOf(p.name)} primary={p.visuals.primaryColorHex} secondary={p.visuals.secondaryColorHex} /></span>
              <strong>{p.name}</strong>
              <span className="preset-sub">{origin?.name} · {role?.name}</span>
              <span className="preset-desc">{role?.summary}</span>
              {picked && <em className="preset-picked">✓ {t.heroPicked}</em>}
            </button>
          );
        })}
        {travelers.map((tr) => {
          const used = drafts.some((d) => d.traveler?.key === tr.key);
          return (
            <button key={tr.key} className="preset-card traveler" disabled={used || drafts.length >= PARTY_MAX} data-testid={`bring-${tr.key}`}
              onClick={() => s.addTraveler(tr.key)}>
              <span className="preset-puppet"><Puppet kind="hero" facing="right" motion="idle" motionKey={0} name={tr.hero.name} badge={badgeOf(tr.hero.name)} primary={tr.hero.visuals.primaryColorHex} secondary={tr.hero.visuals.secondaryColorHex} /></span>
              <strong>{tr.hero.name}</strong>
              <span className="preset-sub">{t.traveler} · {t.lvl} {tr.hero.level} · {tr.fromTitle}</span>
              <span className="preset-desc">{t.bringTraveler}</span>
            </button>
          );
        })}
      </div>
      <p className="sheet-hint">{theme.originLabel} · {theme.roleLabel}</p>
      <button className="primary big" onClick={onCustomize} data-testid="customize">✎ {t.customize}</button>
    </section>
  );
}

/** Icon from the cartridge asset resolver; falls back to the label's first letter in a coloured circle. */
function IconOrLetter({ resolver, iconId, label, color }: { resolver: AssetResolver; iconId: string; label: string; color?: string }) {
  const img = resolver.image(iconId);
  if (img.kind === 'image') return <img className="gem-icon" src={img.url} alt="" aria-hidden />;
  return <span className="gem-icon letter" style={color ? ({ '--ic': color } as CSSProperties) : undefined} aria-hidden>{label.trim().charAt(0).toUpperCase()}</span>;
}

function SheetStep({ store, cartridge, draft, onPresets }: { store: GameStore; cartridge: StoryCartridge; draft: HeroDraft; onPresets(): void }) {
  const s = store.getState();
  const { theme, stats } = cartridge.manifest;
  const resolver = useMemo(() => createAssetResolver(assetUrlsFor(cartridge.manifest.id)), [cartridge]);
  const origin = cartridge.origins.find((o) => o.id === draft.originId)!;
  const role = cartridge.roles.find((r) => r.id === draft.roleId)!;
  const base = draft.traveler ? draft.traveler.hero.baseStats : baselineStats(origin, role);
  const left = bonusPointsLeft(draft.bonusAllocated);
  return (
    <section className="sheet-full" aria-label={t.hero}>
      <div className="hero-card" aria-label={t.heroPreview}>
        <button className="link-btn" onClick={onPresets}>← {t.presets}</button>
        <div className="hero-puppet"><DraftPuppet cartridge={cartridge} draft={draft} /></div>
        <div className="hero-name-row">
          <input className="hero-name" aria-label={t.name} value={draft.name} maxLength={20} enterKeyHint="done" onFocus={scrollIntoView}
            onChange={(e) => s.patchDraft(draft.id, { name: e.target.value })} />
          <button className="icon-btn" aria-label={t.randomName} title={t.randomName} onClick={() => s.rerollName(draft.id)}>🎲</button>
          <button className="icon-btn" aria-label={t.randomize} title={t.randomize} onClick={() => s.randomizeDraft(draft.id)}>🔀</button>
        </div>
        <span className="hero-sub">{origin.name} · {role.name}</span>
        <div className="hero-badges">
          <span className="hero-badge heart"><b>{role.baseVitality}</b></span>
          <span className="hero-badge star"><b>{role.baseFocusPool}</b></span>
          <small>{theme.vitalityLabel}</small>
          <small>{theme.focusPoolLabel}</small>
        </div>
        <input className="hero-quirk" aria-label={t.quirk} value={draft.quirk} maxLength={60} onFocus={scrollIntoView} onChange={(e) => s.patchDraft(draft.id, { quirk: e.target.value })} />
      </div>

      <div className="sheet-panel">
        {draft.traveler && (
          <p className="sheet-hint" data-testid="traveler-badge">
            {t.traveler} {t.from} {draft.traveler.fromTitle} · {t.lvl} {draft.traveler.hero.level} · {draft.traveler.hero.xp} XP. {t.statsKept}
            {draft.traveler.souvenirs.length > 0 && <> {t.souvenirs}: {draft.traveler.souvenirs.map((x) => x.title).join(', ')}</>}
          </p>
        )}
        <fieldset className="chips"><legend>{theme.originLabel}</legend>
          {cartridge.origins.map((o) => (
            <button key={o.id} className={`pick-chip${o.id === draft.originId ? ' on' : ''}`} aria-pressed={o.id === draft.originId}
              onClick={() => s.patchDraft(draft.id, { originId: o.id })}><IconOrLetter resolver={resolver} iconId={o.iconId} label={o.name} />{o.name}</button>
          ))}
        </fieldset>
        <fieldset className="chips"><legend>{theme.roleLabel}</legend>
          {cartridge.roles.map((r) => (
            <button key={r.id} className={`pick-chip${r.id === draft.roleId ? ' on' : ''}`} aria-pressed={r.id === draft.roleId}
              onClick={() => s.patchDraft(draft.id, { roleId: r.id })}><IconOrLetter resolver={resolver} iconId={r.iconId} label={r.name} />{r.name}</button>
          ))}
        </fieldset>

        <div className="stats-head">
          <h3>{draft.traveler ? t.statsKept : t.bonusPoints}</h3>
          {!draft.traveler && <span className="badge" data-testid="bonus-left">{left} {t.left}</span>}
          <div className="field-row math-row" role="group" aria-label={t.mathMode}>
          <span>{t.mathMode}</span>
          <button className={`chip${draft.mathMode === 'math_quiz' ? ' on' : ''}`} onClick={() => s.patchDraft(draft.id, { mathMode: 'math_quiz' })}>{t.mathQuiz}</button>
          <button className={`chip${draft.mathMode === 'auto_calc' ? ' on' : ''}`} onClick={() => s.patchDraft(draft.id, { mathMode: 'auto_calc' })}>{t.autoCalc}</button>
        </div>
        </div>
        <ul className="gem-grid">
          {STAT_KEYS.map((k) => {
            const def = stats[k];
            const value = base[k] + (draft.traveler ? draft.traveler.hero.bonusAllocated[k] : draft.bonusAllocated[k]);
            const noMinus = !!draft.traveler || !canRemoveBonus(draft.bonusAllocated, k);
            const noPlus = !!draft.traveler || !canAddBonus(base, draft.bonusAllocated, k);
            return (
              <li key={k} className="gem" style={{ '--stat': def.colorHex } as CSSProperties}>
                <span className="gem-head">
                  <IconOrLetter resolver={resolver} iconId={def.iconId} label={def.label} color={def.colorHex} />
                  <span className="gem-label">{def.label}</span>
                </span>
                <button className={`gem-btn${noMinus ? ' off' : ''}`} aria-label={`${t.minus}: ${def.label}`} disabled={noMinus}
                  onClick={() => s.adjustDraftBonus(draft.id, k, -1)}>−</button>
                <strong className="gem-value">{value}</strong>
                <button className={`gem-btn${noPlus ? ' off' : ''}`} aria-label={`${t.plus}: ${def.label}`} disabled={noPlus}
                  onClick={() => s.adjustDraftBonus(draft.id, k, 1)}>+</button>
              </li>
            );
          })}
        </ul>

      </div>
    </section>
  );
}

export function PartyBuilder({ store }: { store: GameStore }) {
  const cartridge = useGame(store, (s) => s.cartridge)!;
  const drafts = useGame(store, (s) => s.drafts);
  const slots = useGame(store, (s) => s.slots);
  const companions = useGame(store, (s) => s.companionCount);
  const error = useGame(store, (s) => s.error);
  const travelers = useGame(store, (s) => s.travelers);
  useGame(store, (s) => s.unlockOverride);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [custom, setCustom] = useState<Record<string, boolean>>({});
  const [armed, setArmed] = useState<string | null>(null);
  const s = store.getState();
  const canUncharted = !!cartridge.unchartedKit && (s.unlockOverride || slots.some((e) => e.campaignCompleted));
  const { theme, shortTitle, title } = cartridge.manifest;
  const active = drafts.find((d) => d.id === activeId) ?? drafts[drafts.length - 1] ?? drafts[0];
  // Travelers carry fixed stats, so they open straight on the sheet.
  const isCustom = !!active && (custom[active.id] || !!active.traveler);
  const style = { '--paper': theme.parchmentTintHex, '--accent': theme.accentColorHex, '--second': theme.secondaryColorHex, '--paper-tint': theme.parchmentTintHex } as CSSProperties;

  const addHero = () => { s.addDraft(); setActiveId(null); setArmed(null); };
  const removeHero = (id: string) => {
    if (drafts.length <= 1) return;
    if (armed !== id) return setArmed(id);
    s.removeDraft(id); setArmed(null); setActiveId(null);
  };

  return (
    <main className="sheet-screen" style={style} data-testid="sheet">
      <header className="sheet-head">
        <button onClick={s.backToSelect}>← {t.back}</button>
        <h1>{shortTitle ?? title} <small>{t.buildParty}</small></h1>
      </header>

      <div className="sheet-tabs" role="tablist" aria-label={t.partyTabs}>
        {drafts.map((d, i) => (
          <div key={d.id} className={`sheet-tab${d.id === active?.id ? ' on' : ''}`}>
            <button role="tab" aria-selected={d.id === active?.id} className="tab-main" onClick={() => { setActiveId(d.id); setArmed(null); }}>
              <span className="tab-puppet"><DraftPuppet cartridge={cartridge} draft={d} /></span>
              <span>{d.name || `${t.hero} ${i + 1}`}</span>
            </button>
            {drafts.length > 1 && (
              <button className={`tab-remove${armed === d.id ? ' armed' : ''}`} aria-label={`${t.removeHero}: ${d.name}`} onClick={() => removeHero(d.id)}>
                {armed === d.id ? t.confirmRemove : '✕'}
              </button>
            )}
          </div>
        ))}
        {drafts.length < PARTY_MAX && <button className="sheet-tab add" onClick={addHero}>＋ {t.addHero}</button>}
      </div>

      <div className="sheet-body">
        <div className={`sheet-paper${isCustom ? ' bare' : ''}`}>
          {active && (isCustom
            ? <SheetStep key={active.id} store={store} cartridge={cartridge} draft={active} onPresets={() => setCustom({ ...custom, [active.id]: false })} />
            : <PresetStep key={active.id} store={store} cartridge={cartridge} draft={active} travelers={travelers} drafts={drafts}
                onCustomize={() => setCustom({ ...custom, [active.id]: true })} />)}
        </div>
      </div>

      <footer className="sheet-foot">
        {drafts.length === 1 && (
          <div className="field-row" role="group" aria-label={t.companions}>
            <span title={t.companionsHint}>{t.companions}</span>
            {([1, 2] as const).map((n) => (
              <button key={n} className={`chip${companions === n ? ' on' : ''}`} onClick={() => s.setCompanionCount(n)}>{n}</button>
            ))}
          </div>
        )}
        {canUncharted && <button onClick={s.startUnchartedFresh} title={t.unchartedHint} data-testid="uncharted-fresh">🧭 {t.unchartedFresh}</button>}
        {error && <span className="warn">{error}</span>}
        <button className="primary big start" onClick={s.startAdventure}>{t.startAdventure}</button>
      </footer>
    </main>
  );
}
