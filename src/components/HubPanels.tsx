import { canLevelUp, STAT_CAP } from '../engine/heroBuilder';
import type { HeroInstance, SaveSlotState, StoryCartridge, UniversalStatKey } from '../types/engine';
import { t } from '../ui-text/en';

const STAT_KEYS: UniversalStatKey[] = ['might', 'agility', 'grit', 'logic', 'sense', 'charm'];

function Overlay({ title, onClose, children, testId, inline }: { title: string; onClose(): void; children: React.ReactNode; testId: string; inline?: boolean }) {
  // Inline: the same content as a plain block inside another panel (campfire tabs), no modal frame.
  if (inline) return <section className="inline-panel" aria-label={title} data-testid={testId}><div className="overlay-body">{children}</div></section>;
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label={title} data-testid={testId}>
      <div className="overlay-card">
        <header><h2>{title}</h2><button onClick={onClose} aria-label={t.close}>✕</button></header>
        <div className="overlay-body">{children}</div>
      </div>
    </div>
  );
}

/** Safe-hub level-up: each hero with an unspent level picks one stat to raise (DESIGN §5). */
export function LevelUpPanel({ cartridge, slot, onPick, onClose, inline, heroId }: {
  cartridge: StoryCartridge; slot: SaveSlotState; onPick(heroId: string, stat: UniversalStatKey): void; onClose(): void; inline?: boolean; heroId?: string;
}) {
  const stats = cartridge.manifest.stats;
  const shown = heroId ? slot.party.filter((h) => h.id === heroId) : slot.party;
  const ready = shown.filter((h) => canLevelUp(h));
  return (
    <Overlay title={`${cartridge.manifest.theme.hubLabel}: ${t.levelUp}`} onClose={onClose} testId="levelup" inline={inline}>
      {ready.length === 0 && <p className="muted">{t.allLeveled}</p>}
      {shown.map((h) => <LevelRow key={h.id} hero={h} cartridge={cartridge} onPick={onPick} stats={stats} />)}
      <div className="row"><button className="primary big" onClick={onClose}>{t.done}</button></div>
    </Overlay>
  );
}

function LevelRow({ hero, cartridge, stats, onPick }: {
  hero: HeroInstance; cartridge: StoryCartridge; stats: StoryCartridge['manifest']['stats']; onPick(heroId: string, stat: UniversalStatKey): void;
}) {
  const ready = canLevelUp(hero);
  const score = (k: UniversalStatKey) => hero.baseStats[k] + (hero.bonusAllocated[k] ?? 0);
  return (
    <div className={`level-row${ready ? ' ready' : ''}`}>
      <div className="level-who">
        <strong style={{ color: hero.visuals.primaryColorHex }}>{hero.name}</strong>
        <span>{t.lvl} {hero.level} · {hero.xp} XP · {cartridge.manifest.theme.vitalityLabel} {hero.maxVitality}</span>
      </div>
      <div className="level-stats">
        {STAT_KEYS.map((k) => (
          <button key={k} disabled={!ready || score(k) >= STAT_CAP} onClick={() => onPick(hero.id, k)} data-testid={`lvl-${hero.id}-${k}`}
            style={{ borderColor: stats[k].colorHex }} aria-label={`${t.raise} ${stats[k].label}`}>
            <span className="stat-badge" style={{ background: stats[k].colorHex }}>{stats[k].shortCode}</span>
            <b>{score(k)}</b>{ready && <small>+1</small>}
          </button>
        ))}
      </div>
      {ready && <div className="level-hint">{t.pickStat}</div>}
    </div>
  );
}

/** Sticker album: won stickers in colour, the rest as mystery slots (SPEC §5.2 item 4). */
export function StickerAlbum({ cartridge, slot, onClose, inline }: { cartridge: StoryCartridge; slot: SaveSlotState; onClose(): void; inline?: boolean }) {
  const got = new Set(slot.unlockedStickerIds);
  return (
    <Overlay title={`${t.stickerAlbum} ${got.size}/${cartridge.stickers.length}`} onClose={onClose} testId="album" inline={inline}>
      <div className="album">
        {cartridge.stickers.map((s, i) => (
          <div key={s.id} className={`sticker${got.has(s.id) ? ' got' : ''}`} data-testid={`sticker-${s.id}`}>
            <div className="sticker-art" style={{ background: got.has(s.id) ? `hsl(${(i * 47) % 360} 70% 62%)` : '#3a3a52' }}>{got.has(s.id) ? '★' : '?'}</div>
            <strong>{got.has(s.id) ? s.title : t.stickerLocked}</strong>
            <small>{got.has(s.id) ? s.description : ''}</small>
          </div>
        ))}
      </div>
    </Overlay>
  );
}
