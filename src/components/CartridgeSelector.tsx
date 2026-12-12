import { useState } from 'react';
import type { GameStore } from '../store/gameStore';
import { useGame } from '../store/gameStore';
import { t } from '../ui-text/en';

export function CartridgeSelector({ store }: { store: GameStore }) {
  const cartridges = useGame(store, (s) => s.cartridges);
  const select = useGame(store, (s) => s.selectCartridge);
  const [open, setOpen] = useState<string | null>(null);

  return (
    <main className="screen">
      <h1>{t.chooseStory}</h1>
      {cartridges.length === 0 && <p>{t.noCartridges}</p>}
      <div className="card-grid">
        {cartridges.map((c) => (
          <article key={c.id} className={`card ${c.ok ? '' : 'card-broken'}`}>
            <h2>{c.title}</h2>
            <p className="muted">{c.genreTag} · {c.ageRecommendation}</p>
            <p>{c.description}</p>
            {c.ok ? (
              <button className="primary" onClick={() => select(c.id)}>{t.play}</button>
            ) : (
              <>
                <p className="warn">{t.brokenCartridge}</p>
                <button onClick={() => setOpen(open === c.id ? null : c.id)}>{t.showDetails}</button>
                {open === c.id && (
                  <ul className="diagnostics">
                    {c.diagnostics.map((d, i) => (
                      <li key={i}>{d.file} {d.path}: {d.message}</li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </article>
        ))}
      </div>
    </main>
  );
}
