import { STAT_KEYS } from '../engine/diceEngine';
import { PARTY_MAX, baselineStats, bonusPointsLeft, canAddBonus, canRemoveBonus } from '../engine/heroBuilder';
import type { GameStore, HeroDraft } from '../store/gameStore';
import { useGame } from '../store/gameStore';
import { t } from '../ui-text/en';
import type { StoryCartridge } from '../types/engine';

/** Keeps the field above the iPad on-screen keyboard (SPEC §6.5). */
const scrollIntoView = (e: React.FocusEvent<HTMLInputElement>) =>
  setTimeout(() => e.target.scrollIntoView({ block: 'center', behavior: 'smooth' }), 300);

function HeroCard({ store, cartridge, draft, index, canRemove }: {
  store: GameStore; cartridge: StoryCartridge; draft: HeroDraft; index: number; canRemove: boolean;
}) {
  const s = store.getState();
  const { theme, stats } = cartridge.manifest;
  const origin = cartridge.origins.find((o) => o.id === draft.originId)!;
  const role = cartridge.roles.find((r) => r.id === draft.roleId)!;
  const base = draft.traveler ? draft.traveler.hero.baseStats : baselineStats(origin, role);
  const left = bonusPointsLeft(draft.bonusAllocated);
  return (
    <section className="hero-card">
      <header>
        <h2>{t.hero} {index + 1}</h2>
        {canRemove && <button onClick={() => s.removeDraft(draft.id)}>{t.removeHero}</button>}
      </header>

      {draft.traveler && (
        <p className="muted" data-testid="traveler-badge">
          {t.traveler} {t.from} {draft.traveler.fromTitle} · {t.lvl} {draft.traveler.hero.level} · {draft.traveler.hero.xp} XP. {t.statsKept}
          {draft.traveler.souvenirs.length > 0 && <> {t.souvenirs}: {draft.traveler.souvenirs.map((x) => x.title).join(', ')}</>}
        </p>
      )}
      <div className="row">
        <label>{t.presets}
          <select value="" onChange={(e) => e.target.value && s.applyPreset(draft.id, e.target.value)}>
            <option value="">{t.custom}</option>
            {cartridge.presets.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <button onClick={() => s.randomizeDraft(draft.id)}>🎲 {t.randomize}</button>
      </div>

      <div className="row">
        <label className="grow">{t.name}
          <input value={draft.name} maxLength={20} enterKeyHint="done" onFocus={scrollIntoView}
            onChange={(e) => s.patchDraft(draft.id, { name: e.target.value })} />
        </label>
        <button onClick={() => s.rerollName(draft.id)}>{t.randomName}</button>
      </div>

      <div className="row">
        <label className="grow">{theme.originLabel}
          <select value={draft.originId} onChange={(e) => s.patchDraft(draft.id, { originId: e.target.value })}>
            {cartridge.origins.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </label>
        <label className="grow">{theme.roleLabel}
          <select value={draft.roleId} onChange={(e) => s.patchDraft(draft.id, { roleId: e.target.value })}>
            {cartridge.roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </label>
      </div>
      <p className="muted">{origin.summary} {role.summary}</p>
      <p className="muted">{theme.vitalityLabel} {role.baseVitality} · {theme.focusPoolLabel} {role.baseFocusPool}</p>

      <label>{t.quirk}
        <input value={draft.quirk} maxLength={60} onFocus={scrollIntoView} onChange={(e) => s.patchDraft(draft.id, { quirk: e.target.value })} />
      </label>

      <h3>{draft.traveler ? t.statsKept : `${t.bonusPoints}: ${left} ${t.left}`}</h3>
      <ul className="stats">
        {STAT_KEYS.map((k) => {
          const bonus = draft.bonusAllocated[k];
          const def = stats[k];
          return (
            <li key={k} style={{ borderColor: def.colorHex }}>
              <span className="stat-name">{def.label} <small>{def.shortCode}</small></span>
              <button aria-label={`${t.minus}: ${def.label}`} disabled={!!draft.traveler || !canRemoveBonus(draft.bonusAllocated, k)}
                onClick={() => s.adjustDraftBonus(draft.id, k, -1)}>−</button>
              <strong className="stat-value">{base[k] + (draft.traveler ? draft.traveler.hero.bonusAllocated[k] : bonus)}</strong>
              <button aria-label={`${t.plus}: ${def.label}`} disabled={!!draft.traveler || !canAddBonus(base, draft.bonusAllocated, k)}
                onClick={() => s.adjustDraftBonus(draft.id, k, 1)}>+</button>
            </li>
          );
        })}
      </ul>

      <div className="row" role="group" aria-label={t.mathMode}>
        <span>{t.mathMode}</span>
        <button className={draft.mathMode === 'math_quiz' ? 'primary' : ''} onClick={() => s.patchDraft(draft.id, { mathMode: 'math_quiz' })}>{t.mathQuiz}</button>
        <button className={draft.mathMode === 'auto_calc' ? 'primary' : ''} onClick={() => s.patchDraft(draft.id, { mathMode: 'auto_calc' })}>{t.autoCalc}</button>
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
  const s = store.getState();
  const canUncharted = !!cartridge.unchartedKit && (s.unlockOverride || slots.some((e) => e.campaignCompleted));

  return (
    <main className="screen">
      <header className="bar">
        <button onClick={s.backToSelect}>← {t.back}</button>
        <h1>{cartridge.manifest.title}: {t.buildParty}</h1>
      </header>

      {slots.length > 0 && (
        <section className="saved">
          <h2>{t.saved}</h2>
          <ul>
            {slots.map((e) => (
              <li key={e.slotId}>
                <span>{e.heroNames.join(', ')}</span>
                <button className="primary" onClick={() => s.continueSlot(e.slotId)}>{t.continue}</button>
                {s.canStartUncharted(e.slotId) && e.mode !== 'uncharted' && <button onClick={() => s.startUncharted(e.slotId)} data-testid={`uncharted-${e.slotId}`}>🧭 {t.uncharted}</button>}
                <button onClick={() => s.deleteSlot(e.slotId)}>{t.delete}</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {travelers.length > 0 && (
        <section className="saved" data-testid="travelers">
          <h2>{t.travelers}</h2>
          <p className="muted">{t.travelersHint}</p>
          <ul>
            {travelers.map((tr) => (
              <li key={tr.key}>
                <span>{tr.hero.name} · {t.lvl} {tr.hero.level} · {tr.fromTitle}</span>
                <button onClick={() => s.addTraveler(tr.key)} disabled={drafts.length >= PARTY_MAX || drafts.some((d) => d.traveler?.key === tr.key)} data-testid={`bring-${tr.key}`}>{t.bringTraveler}</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="hero-grid">
        {drafts.map((d, i) => (
          <HeroCard key={d.id} store={store} cartridge={cartridge} draft={d} index={i} canRemove={drafts.length > 1} />
        ))}
      </div>

      <footer className="bar">
        {drafts.length < PARTY_MAX && <button onClick={s.addDraft}>＋ {t.addHero}</button>}
        {drafts.length === 1 && (
          <div className="row" role="group" aria-label={t.companions}>
            <span title={t.companionsHint}>{t.companions}</span>
            {([1, 2] as const).map((n) => (
              <button key={n} className={companions === n ? 'primary' : ''} onClick={() => s.setCompanionCount(n)}>{n}</button>
            ))}
          </div>
        )}
        {canUncharted && <button onClick={s.startUnchartedFresh} title={t.unchartedHint} data-testid="uncharted-fresh">🧭 {t.unchartedFresh}</button>}
        <button className="primary big" onClick={s.startAdventure}>{t.startAdventure}</button>
        {error && <span className="warn">{error}</span>}
      </footer>
    </main>
  );
}
