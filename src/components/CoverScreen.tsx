import { useEffect, useMemo, useRef, useState } from 'react';
import type { AllSave, GameStore } from '../store/gameStore';
import { useGame } from '../store/gameStore';
import { isMuted, playSfx, setDuckEnabled, setMuted, unlockAudio } from './stage/sfx';
import { loadSettings, saveSettings, type TableSettings } from '../store/settings';
import type { StorageLike } from '../engine/saveManager';
import { PuppetBadges, SaveSummary } from './SaveCard';
import { t } from '../ui-text/en';
import '../styles/title.css';

const TURN_MS = 450;
const APP_VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '';
const COVER_URL = `${import.meta.env.BASE_URL}cover/cover.png`;

/** Applies persisted settings to the sound engine and store. */
export function applySettings(store: GameStore, s: TableSettings): void {
  setMuted(s.muted);
  setDuckEnabled(s.duck);
  store.getState().setDefaultMathMode(s.mathMode);
}

export function CoverScreen({ store, storage }: { store: GameStore; storage: StorageLike }) {
  const mathDefault = useGame(store, (s) => s.defaultMathMode);
  const [settings, setSettings] = useState<TableSettings>(() => loadSettings(storage));
  const [menu, setMenu] = useState(false);
  const [picker, setPicker] = useState(false);
  const [turning, setTurning] = useState(false);
  const [art, setArt] = useState(true);
  const [muted, setMutedState] = useState(isMuted());
  const timer = useRef<number | undefined>(undefined);
  const inited = useRef(false);
  if (!inited.current) { inited.current = true; applySettings(store, settings); }
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const all = useMemo(() => store.getState().listAllSaves(), [store]);
  const latest: AllSave | undefined = all[0];

  const update = (patch: Partial<TableSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    saveSettings(storage, next);
  };
  const go = (action: () => void) => {
    if (turning) return;
    unlockAudio();
    playSfx('tile_flip');
    setMenu(false);
    setPicker(false);
    setTurning(true);
    timer.current = window.setTimeout(action, TURN_MS);
  };
  const resume = (s: AllSave) => go(() => store.getState().continueSaved(s.cartridgeId, s.slotId));

  return (
    <main className={`cover${turning ? ' turning' : ''}`} data-testid="cover">
      <div className="cover-bg" aria-hidden>
        {art && <img className="cover-art" src={COVER_URL} alt={t.coverArtAlt} onError={() => setArt(false)} />}
        {Array.from({ length: 16 }, (_, i) => <i key={i} className="mote" style={{ '--i': i } as React.CSSProperties} />)}
      </div>

      <div className="cover-menu-anchor">
        <button className="cover-menu-btn" aria-label={menu ? t.closeMenu : t.settings} aria-expanded={menu} onClick={() => setMenu(!menu)}>{menu ? '✕' : '⚙'}</button>
        {menu && (
          <div className="cover-menu" role="dialog" aria-label={t.settings}>
            <button onClick={() => { const v = !muted; setMuted(v); setMutedState(v); update({ muted: v }); }}>{muted ? '🔇' : '🔊'} {muted ? t.soundOff : t.soundOn}</button>
            <button onClick={() => { setDuckEnabled(!settings.duck); update({ duck: !settings.duck }); }}>📖 {settings.duck ? t.duckOn : t.duckOff}</button>
            <div className="cover-menu-row">
              <span>➗ {t.tableMath}</span>
              <button className={mathDefault === 'math_quiz' ? 'primary' : ''} onClick={() => { store.getState().setDefaultMathMode('math_quiz'); update({ mathMode: 'math_quiz' }); }}>{t.mathQuiz}</button>
              <button className={mathDefault === 'auto_calc' ? 'primary' : ''} onClick={() => { store.getState().setDefaultMathMode('auto_calc'); update({ mathMode: 'auto_calc' }); }}>{t.autoCalc}</button>
            </div>
          </div>
        )}
      </div>

      <header className="cover-head">
        <h1 className="cover-logo">{t.brandName}</h1>
        <p className="cover-sub">{t.brandSubtitle}</p>
      </header>

      <div className="cover-cta-zone">
        <button className="primary cover-enter" disabled={turning} onClick={() => go(() => store.getState().backToSelect())}>{t.coverEnter}</button>
        {latest && (
          <div className="cover-continue">
            <button className="cover-continue-btn" disabled={turning} onClick={() => resume(latest)}>
              <PuppetBadges puppets={latest.puppets} />
              <span className="cover-continue-text">
                <strong>{t.continueAdventure}</strong>
                <small>{[latest.heroNames.join(', '), latest.shortTitle].filter(Boolean).join(' · ')}</small>
              </span>
            </button>
            {all.length > 1 && <button className="link cover-switch" onClick={() => setPicker(true)}>{t.switchSave}</button>}
          </div>
        )}
      </div>

      <footer className="cover-version">{t.version}{APP_VERSION}</footer>

      {picker && (
        <div className="overlay" role="dialog" aria-modal="true" aria-label={t.pickSave}>
          <div className="overlay-panel">
            <div className="overlay-head"><h2>{t.pickSave}</h2><button onClick={() => setPicker(false)} aria-label={t.close}>✕</button></div>
            <ul className="save-list">
              {all.map((s) => (
                <li key={`${s.cartridgeId}:${s.slotId}`}>
                  <button className="save-card" onClick={() => resume(s)}>
                    <PuppetBadges puppets={s.puppets} />
                    <SaveSummary save={s} showStory />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
      <div className="cover-turn" aria-hidden />
    </main>
  );
}
