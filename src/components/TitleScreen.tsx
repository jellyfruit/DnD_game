import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { GameStore, TitleSave } from '../store/gameStore';
import { useGame } from '../store/gameStore';
import { Puppet } from './stage/Puppet';
import { isMuted, playSfx, setDuckEnabled, setMuted, unlockAudio } from './stage/sfx';
import { loadSettings, saveSettings, type TableSettings } from '../store/settings';
import type { StorageLike } from '../engine/saveManager';
import { t } from '../ui-text/en';
import '../styles/title.css';

const TURN_MS = 600;
const APP_VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '';

/** Applies persisted settings to the sound engine and store once, before the first paint of the title. */
export function applySettings(store: GameStore, s: TableSettings): void {
  setMuted(s.muted);
  setDuckEnabled(s.duck);
  store.getState().setDefaultMathMode(s.mathMode);
}

const summary = (s: TitleSave) => [s.heroNames.join(', '), s.chapterTitle].filter(Boolean).join(' · ');

export function TitleScreen({ store, storage }: { store: GameStore; storage: StorageLike }) {
  const cartridges = useGame(store, (s) => s.cartridges);
  const mathDefault = useGame(store, (s) => s.defaultMathMode);
  const [settings, setSettings] = useState<TableSettings>(() => loadSettings(storage));
  const [focusId, setFocusId] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [turning, setTurning] = useState(false);
  const [armed, setArmed] = useState<string | null>(null); // two-step delete
  const [rev, setRev] = useState(0); // bumps after a delete so peeks re-read
  const [wobble, setWobble] = useState<Record<string, number>>({});
  const timer = useRef<number | undefined>(undefined);
  const inited = useRef(false);

  if (!inited.current) { inited.current = true; applySettings(store, settings); }
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const focused = cartridges.find((c) => c.id === focusId)
    ?? cartridges.find((c) => c.id === settings.focusedId && c.ok)
    ?? cartridges.find((c) => c.ok) ?? cartridges[0];
  const peek = useMemo(() => (focused?.ok ? store.getState().peekCartridge(focused.id) : { saves: [], puppets: [] }), [store, focused, rev]);
  const latest = peek.saves[0];
  const [muted, setMutedState] = useState(isMuted());

  const update = (patch: Partial<TableSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    saveSettings(storage, next);
  };
  const focus = (id: string) => { setFocusId(id); update({ focusedId: id }); };

  const go = (action: () => void) => {
    if (turning) return;
    unlockAudio();
    playSfx('tile_flip');
    setMenu(false);
    setTurning(true);
    timer.current = window.setTimeout(action, TURN_MS);
  };

  const theme = focused
    ? ({ '--accent': focused.accentColorHex, '--second': focused.secondaryColorHex, '--paper': focused.parchmentTintHex } as CSSProperties)
    : undefined;

  const saved = cartridges.filter((c) => c.ok).flatMap((c) => store.getState().peekCartridge(c.id).saves.map((sv) => ({ c, sv })));
  void rev;

  return (
    <main className={`title${turning ? ' turning' : ''}`} style={theme} data-testid="title">
      <header className="title-head">
        <p className="title-brand">{t.brandName}:</p>
        <h1 className="title-name">{focused?.title ?? t.appTitle}</h1>
        <p className="title-sub">{t.brandSubtitle}</p>
      </header>

      <div className="title-menu-anchor">
        <button className="title-menu-btn" aria-label={menu ? t.closeMenu : t.menu} aria-expanded={menu} onClick={() => { setMenu(!menu); setArmed(null); }}>{menu ? '✕' : '☰'}</button>
        {menu && (
          <div className="title-menu" role="dialog" aria-label={t.menu}>
            <button onClick={() => { const v = !muted; setMuted(v); setMutedState(v); update({ muted: v }); }}>{muted ? '🔇' : '🔊'} {muted ? t.soundOff : t.soundOn}</button>
            <button onClick={() => { setDuckEnabled(!settings.duck); update({ duck: !settings.duck }); }}>📖 {settings.duck ? t.duckOn : t.duckOff}</button>
            <div className="title-menu-row">
              <span>➗ {t.tableMath}</span>
              <button className={mathDefault === 'math_quiz' ? 'primary' : ''} onClick={() => { store.getState().setDefaultMathMode('math_quiz'); update({ mathMode: 'math_quiz' }); }}>{t.mathQuiz}</button>
              <button className={mathDefault === 'auto_calc' ? 'primary' : ''} onClick={() => { store.getState().setDefaultMathMode('auto_calc'); update({ mathMode: 'auto_calc' }); }}>{t.autoCalc}</button>
            </div>
            {focused?.ok && <button onClick={() => go(() => store.getState().selectCartridge(focused.id))}>✚ {t.newAdventure}</button>}
            <h2>📚 {t.savedAdventures}</h2>
            {saved.length === 0 && <p className="muted">{t.noSaves}</p>}
            <ul className="title-saves">
              {saved.map(({ c, sv }) => {
                const key = `${c.id}:${sv.slotId}`;
                return (
                  <li key={key}>
                    <span className="title-save-text"><strong>{c.title}</strong><small>{summary(sv)}</small></span>
                    <button onClick={() => go(() => store.getState().continueSaved(c.id, sv.slotId))}>{t.continue}</button>
                    {sv.unchartedReady && <button onClick={() => go(() => store.getState().startUnchartedSaved(c.id, sv.slotId))}>🧭 {t.uncharted}</button>}
                    {armed === key
                      ? <button className="danger" onClick={() => { store.getState().deleteSaved(c.id, sv.slotId); setArmed(null); setRev(rev + 1); }}>{t.confirmDelete}</button>
                      : <button aria-label={t.delete} onClick={() => setArmed(key)}>🗑</button>}
                  </li>
                );
              })}
            </ul>
            {cartridges.some((c) => !c.ok) && (
              <section>
                <h2>{t.storyDiagnostics}</h2>
                {cartridges.filter((c) => !c.ok).map((c) => (
                  <details key={c.id}>
                    <summary>{c.title} · {t.brokenCartridge}</summary>
                    <ul className="diagnostics">{c.diagnostics.map((d, i) => <li key={i}>{d.file} {d.path}: {d.message}</li>)}</ul>
                  </details>
                ))}
              </section>
            )}
          </div>
        )}
      </div>

      <section className="title-stage" aria-label={focused?.title}>
        <div className="title-puppets">
          {peek.puppets.map((p) => (
            <div className="title-puppet" key={p.id}>
              <Puppet kind="hero" facing="right" name={p.name} badge={p.badge} primary={p.primary} secondary={p.secondary} motion="idle" motionKey={0}
                reaction={wobble[p.id] ? 'wobble' : null} reactionKey={wobble[p.id] ?? 0}
                onPoke={() => { setWobble((w) => ({ ...w, [p.id]: (w[p.id] ?? 0) + 1 })); playSfx('tap'); }} />
            </div>
          ))}
        </div>
      </section>

      <div className="title-cta-zone">
        {focused?.ok ? (
          <button className="primary title-cta" disabled={turning}
            onClick={() => go(() => (latest ? store.getState().continueSaved(focused.id, latest.slotId) : store.getState().selectCartridge(focused.id)))}>
            <span>{latest ? t.continueAdventure : t.titleStart}</span>
            {latest && <small>{summary(latest)}</small>}
          </button>
        ) : (
          <p className="warn">{cartridges.length === 0 ? t.noCartridges : t.brokenCartridge}</p>
        )}
        <nav className="title-strip" aria-label={t.storyStrip}>
          {cartridges.map((c) => (
            <button key={c.id} className={`title-chip${c.id === focused?.id ? ' on' : ''}${c.ok ? '' : ' broken'}`} aria-pressed={c.id === focused?.id} title={c.title}
              style={{ '--dot': c.accentColorHex } as CSSProperties} onClick={() => focus(c.id)}>
              <i aria-hidden /> {c.shortTitle}
            </button>
          ))}
        </nav>
      </div>

      <footer className="title-version">{t.version}{APP_VERSION}{focused?.version ? ` · ${focused.title} ${t.version}${focused.version}` : ''}</footer>
      <div className="title-turn" aria-hidden />
    </main>
  );
}
