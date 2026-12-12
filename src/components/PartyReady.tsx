import type { GameStore } from '../store/gameStore';
import { useGame } from '../store/gameStore';
import { t } from '../ui-text/en';

/** Phase 1 stand-in for the adventure stage (Phase 2). Shows the saved party. */
export function PartyReady({ store }: { store: GameStore }) {
  const slot = useGame(store, (s) => s.slot)!;
  const cartridge = useGame(store, (s) => s.cartridge)!;
  const { theme } = cartridge.manifest;
  return (
    <main className="screen">
      <h1>{t.sceneReady}</h1>
      <p className="muted">{t.sceneReadyHint}</p>
      <ul className="party-list">
        {slot.party.map((h) => (
          <li key={h.id} style={{ borderColor: h.visuals.primaryColorHex }}>
            <strong>{h.name}</strong> {h.isCompanion && <em>({t.companion})</em>}
            <div>{cartridge.origins.find((o) => o.id === h.originId)?.name} · {cartridge.roles.find((r) => r.id === h.roleId)?.name} · {t.lvl} {h.level}</div>
            <div>{theme.vitalityLabel} {h.vitality}/{h.maxVitality} · {theme.focusPoolLabel} {h.focusPool}/{h.maxFocusPool}</div>
          </li>
        ))}
      </ul>
      <button onClick={store.getState().backToSelect}>← {t.back}</button>
    </main>
  );
}
