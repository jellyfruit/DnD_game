import { useMemo, useState, type CSSProperties } from 'react';
import type { GameStore } from '../store/gameStore';
import { useGame } from '../store/gameStore';
import type { CartridgeSummary } from '../engine/moduleLoader';
import { assetUrlsFor } from '../modules';
import { unlockAudio } from './stage/sfx';
import { PuppetBadges, SaveSummary } from './SaveCard';
import { t } from '../ui-text/en';
import '../styles/title.css';

export function LibraryScreen({ store }: { store: GameStore }) {
  const cartridges = useGame(store, (s) => s.cartridges);
  const [open, setOpen] = useState<string | null>(null); // book whose choice panel is open
  const [details, setDetails] = useState<string | null>(null);
  const [armed, setArmed] = useState<string | null>(null); // two-step delete
  const [rev, setRev] = useState(0);

  const book = cartridges.find((c) => c.id === open && c.ok);
  const mine = useMemo(() => (book ? store.getState().listAllSaves().filter((s) => s.cartridgeId === book.id) : []), [store, book, rev]);
  const covers = useMemo(() => Object.fromEntries(cartridges.map((c) => [c.id, c.coverImageId ? assetUrlsFor(c.id)[c.coverImageId] : undefined])), [cartridges]);

  const pick = (c: CartridgeSummary) => {
    if (!c.ok) return;
    unlockAudio();
    if (!store.getState().listAllSaves().some((s) => s.cartridgeId === c.id)) store.getState().selectCartridge(c.id);
    else { setOpen(c.id); setArmed(null); }
  };
  const g = () => store.getState();

  return (
    <main className="library" data-testid="library">
      <header className="library-head">
        <button className="library-back" onClick={() => g().toCover()}>← {t.back}</button>
        <h1>{t.libraryTitle}</h1>
      </header>

      {cartridges.length === 0 && <p className="warn library-empty">{t.noCartridges}</p>}
      <div className="library-row" role="list">
        {cartridges.map((c) => (
          <article key={c.id} role="listitem" className={`book${c.ok ? '' : ' broken'}`}
            style={{ '--accent': c.accentColorHex, '--second': c.secondaryColorHex, '--paper': c.parchmentTintHex } as CSSProperties}>
            <div className="book-cover" style={covers[c.id] ? { backgroundImage: `url(${covers[c.id]})` } : undefined}>
              <span className="book-age">{c.ageRecommendation}</span>
            </div>
            <div className="book-body">
              <h2>{c.title}</h2>
              <p className="book-desc">{c.description}</p>
              {c.ok ? (
                <button className="primary book-pick" onClick={() => pick(c)}>{t.play}</button>
              ) : (
                <>
                  <p className="warn">{t.brokenCartridge}</p>
                  <button onClick={() => setDetails(details === c.id ? null : c.id)} aria-expanded={details === c.id}>{t.showDetails}</button>
                  {details === c.id && <ul className="diagnostics">{c.diagnostics.map((d, i) => <li key={i}>{d.file} {d.path}: {d.message}</li>)}</ul>}
                </>
              )}
            </div>
          </article>
        ))}
      </div>

      {book && (
        <div className="overlay" role="dialog" aria-modal="true" aria-label={book.title}>
          <div className="overlay-panel">
            <div className="overlay-head"><h2>{book.title}</h2><button onClick={() => setOpen(null)} aria-label={t.close}>✕</button></div>
            <button className="primary big new-adventure" onClick={() => g().selectCartridge(book.id)}>✚ {t.newAdventure}</button>
            <h3>{t.savedAdventures}</h3>
            <ul className="save-list">
              {mine.map((s) => {
                const key = `${book.id}:${s.slotId}`;
                return (
                  <li key={key} className="save-row">
                    <PuppetBadges puppets={s.puppets} />
                    <SaveSummary save={s} showStory={false} />
                    <span className="save-actions">
                      <button className="primary" onClick={() => { unlockAudio(); g().continueSaved(book.id, s.slotId); }}>{t.continue}</button>
                      {s.unchartedReady && <button onClick={() => { unlockAudio(); g().startUnchartedSaved(book.id, s.slotId); }}>🧭 {t.uncharted}</button>}
                      {armed === key
                        ? <button className="danger" onClick={() => { g().deleteSaved(book.id, s.slotId); setArmed(null); setRev(rev + 1); if (mine.length <= 1) setOpen(null); }}>{t.confirmDelete}</button>
                        : <button aria-label={t.delete} onClick={() => setArmed(key)}>🗑</button>}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}
    </main>
  );
}
