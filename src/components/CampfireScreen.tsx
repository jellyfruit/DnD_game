import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { canLevelUp } from '../engine/heroBuilder';
import { playSfx } from '../engine/soundEngine';
import type { GameStore } from '../store/gameStore';
import { useGame } from '../store/gameStore';
import type { HeroInstance, StoryCartridge, UniversalStatKey } from '../types/engine';
import { t } from '../ui-text/en';
import { LevelUpPanel, StickerAlbum } from './HubPanels';
import { Puppet } from './stage/Puppet';
import '../styles/campfire.css';

const STAT_KEYS: UniversalStatKey[] = ['might', 'agility', 'grit', 'logic', 'sense', 'charm'];
const badgeOf = (name: string) => name.trim().slice(0, 2).toUpperCase();
const WALK_STAGGER_MS = 400;

/** Deterministic star field so the sky does not jump between renders. */
function useStars(n: number) {
  return useMemo(() => {
    let x = 7;
    const r = () => ((x = (x * 16807) % 2147483647) / 2147483647);
    return Array.from({ length: n }, () => ({ left: r() * 100, top: r() * 70, size: 1 + r() * 2.2, delay: r() * 4 }));
  }, [n]);
}

/** Seat i of n around the fire on an ellipse, as percentages of the ring. */
function seatOf(i: number, n: number) {
  const a = Math.PI / 2 + (2 * Math.PI * (i + 0.5)) / n;
  return { left: 50 + 25 * Math.cos(a), top: 60 + 20 * Math.sin(a) };
}

function Flames() {
  return (
    <div className="camp-fire" aria-hidden>
      <div className="camp-glow" />
      <div className="camp-flame f3" /><div className="camp-flame f2" /><div className="camp-flame f1" />
      <i className="camp-ember e1" /><i className="camp-ember e2" /><i className="camp-ember e3" />
      <div className="camp-logs" />
    </div>
  );
}

/** CAMP_VIEW (ui_layout_spec §3): the campfire shown for a new adventure, a loaded save and a hub checkpoint. */
export function CampfireScreen({ store }: { store: GameStore }) {
  const slot = useGame(store, (s) => s.slot)!;
  const cartridge = useGame(store, (s) => s.cartridge)!;
  const mode = useGame(store, (s) => s.campfire)!.mode;
  const notice = useGame(store, (s) => s.play.notice);
  const g = store.getState();
  const { theme } = cartridge.manifest;
  const [heroId, setHeroId] = useState<string | null>(null);
  const stars = useStars(46);
  useEffect(() => { playSfx('crackle'); }, []);
  // Phones: the panel sits below the fire, so bring a freshly opened hero page into view.
  useEffect(() => {
    if (heroId && window.matchMedia('(max-width: 760px), (max-aspect-ratio: 1/1)').matches) document.querySelector('.camp-panel')?.scrollIntoView?.({ block: 'start' });
  }, [heroId]);

  const scene = cartridge.scenes[slot.currentSceneId];
  const chapter = cartridge.chapters.find((c) => c.id === scene?.chapterId) ?? cartridge.chapters.find((c) => c.sceneIds.includes(slot.currentSceneId));
  // New adventures open on the chapter the save starts in.
  const intro = chapter ? cartridge.campIntros?.[chapter.id] : undefined;
  const party = [...slot.party.filter((h) => !h.isCompanion), ...slot.party.filter((h) => h.isCompanion)];
  const style = { '--paper': theme.parchmentTintHex, '--accent': theme.accentColorHex } as CSSProperties;
  const selected = party.find((h) => h.id === heroId);

  return (
    <main className={`campfire mode-${mode}`} style={style} data-testid="campfire" data-mode={mode}>
      <div className="camp-sky" aria-hidden>
        {stars.map((s, i) => <i key={i} className="camp-star" style={{ left: `${s.left}%`, top: `${s.top}%`, width: s.size, height: s.size, animationDelay: `${s.delay}s` }} />)}
      </div>

      <header className="camp-head">
        <button className="camp-menu" onClick={g.toCover} aria-label={t.backToMenu} data-testid="camp-menu">☰</button>
        <div>
          <h1>{t.campfireTitle}{chapter ? ` · ${chapter.title}` : ''}</h1>
          <p>{cartridge.manifest.title}</p>
        </div>
      </header>

      <section className="camp-ring" aria-label={t.campfireTitle}>
        <div className="camp-ground" aria-hidden />
        <Flames />
        {party.map((h, i) => {
          const pos = seatOf(i, party.length);
          const lv = canLevelUp(h);
          return (
            <div key={h.id} className="camp-seat" style={{ left: `${pos.left}%`, top: `${pos.top}%`, zIndex: Math.round(pos.top) }} data-testid={`seat-${h.id}`}>
              <div className="camp-seat-in" style={{ animationDelay: mode === 'new' ? `${i * WALK_STAGGER_MS}ms` : '0ms' }} data-walk={mode === 'new' ? 'yes' : 'no'}>
                <button className={`camp-puppet${h.id === heroId ? ' sel' : ''}`} aria-pressed={h.id === heroId} onClick={() => setHeroId(h.id === heroId ? null : h.id)} aria-label={`${t.campHeroCard}: ${h.name}`} data-testid={`puppet-${h.id}`}>
                  {lv && <span className="camp-lv" data-testid={`lv-${h.id}`}>{t.lvl} {h.level + 1}!</span>}
                  {mode === 'hub' && <span className="camp-sparkle" aria-hidden><i /><i /><i /></span>}
                  <Puppet kind="hero" facing={pos.left < 50 ? 'right' : 'left'} motion="idle" motionKey={0} name={h.name} badge={badgeOf(h.name)} primary={h.visuals.primaryColorHex} secondary={h.visuals.secondaryColorHex} mood="friendly" />
                </button>
                <span className="camp-name">{h.name}</span>
                {h.isCompanion
                  ? <span className="camp-companion">{t.campCompanion}</span>
                  : (
                    <span className="camp-badges">
                      <span title={theme.vitalityLabel} aria-label={`${theme.vitalityLabel} ${h.vitality}/${h.maxVitality}`}>❤️ {h.vitality}/{h.maxVitality}</span>
                      <span title={theme.focusPoolLabel} aria-label={`${theme.focusPoolLabel} ${h.focusPool}`}>⭐ {h.focusPool}</span>
                    </span>
                  )}
              </div>
            </div>
          );
        })}
      </section>

      <section className="camp-scroll" aria-label={t.campReadAloud} data-testid="camp-scroll">
        <strong className="camp-scroll-tag">📖 {t.campReadAloud}</strong>
        <ScrollText mode={mode} cartridge={cartridge} chapterTitle={chapter?.title} sceneTitle={scene?.title} prose={scene?.proseParagraphs} intro={intro} />
      </section>

      <aside className="camp-panel" aria-label={t.campPanel}>
        <div className="camp-tabbody">
          {selected
            ? <HeroPage key={selected.id} hero={selected} party={party} cartridge={cartridge} slot={slot} full={notice === 'full'} onClose={() => setHeroId(null)} onGive={g.giveItemTo} onLevel={g.levelUpHero} />
            : (
              <>
                <RestTab mode={mode} />
                <h3 className="camp-album-h">📒 {t.stickerAlbum} {slot.unlockedStickerIds.length}/{cartridge.stickers.length}</h3>
                <StickerAlbum inline cartridge={cartridge} slot={slot} onClose={() => undefined} />
              </>
            )}
        </div>
        <button className="camp-setout" onClick={g.setOut} data-testid="set-out">{t.campSetOut} ▶</button>
      </aside>

    </main>
  );
}

function ScrollText({ mode, cartridge, chapterTitle, sceneTitle, prose, intro }: {
  mode: 'new' | 'recap' | 'hub'; cartridge: StoryCartridge; chapterTitle?: string; sceneTitle?: string; prose?: string[]; intro?: NonNullable<StoryCartridge['campIntros']>[string];
}) {
  if (mode === 'recap') return <p>{t.campLastTime}: {[chapterTitle, sceneTitle].filter(Boolean).join(' · ')}</p>;
  if (mode === 'hub') return <>{(prose ?? []).map((p, i) => <p key={i}>{p}</p>)}</>;
  if (!intro) return <p>{chapterTitle ?? cartridge.manifest.title}</p>;
  return (
    <>
      {intro.proseParagraphs.map((p, i) => <p key={i}>{p}</p>)}
      {intro.cues && intro.cues.length > 0 && (
        <div className="camp-cues">{intro.cues.map((c, i) => <span key={i} className={`camp-cue cue-${c.type}`}>{t.cue[c.type]}: {c.text}</span>)}</div>
      )}
    </>
  );
}

function RestTab({ mode }: { mode: 'new' | 'recap' | 'hub' }) {
  if (mode === 'recap') {
    return (
      <div className="camp-rest" data-testid="rest-recap">
        <button className="camp-rest-btn" disabled>🔥 {t.campRest}</button>
        <p>{t.campRecapHint}</p>
      </div>
    );
  }
  return (
    <div className="camp-rest" data-testid="rest-done">
      {mode === 'hub' && <p className="camp-ok">✓ {t.campRested}</p>}
      <p className="camp-ok">✓ {t.campSaved}</p>
    </div>
  );
}

function HeroPage({ hero, party, cartridge, slot, full, onClose, onGive, onLevel }: {
  hero: HeroInstance; party: HeroInstance[]; cartridge: StoryCartridge; slot: NonNullable<ReturnType<GameStore['getState']>['slot']>; full: boolean;
  onClose(): void; onGive(from: string, to: string, itemId: string): void; onLevel(heroId: string, stat: UniversalStatKey): void;
}) {
  const { theme, stats } = cartridge.manifest;
  const [levelOpen, setLevelOpen] = useState(false);
  const [pick, setPick] = useState<string | null>(null);
  const origin = cartridge.origins.find((o) => o.id === hero.originId)?.name;
  const role = cartridge.roles.find((r) => r.id === hero.roleId)?.name;
  const worn = Object.values(hero.equipped).filter(Boolean).map((i) => i!);
  const others = party.filter((o) => o.id !== hero.id);
  const can = canLevelUp(hero);
  const bar = (label: string, cur: number, max: number, cls: string) => (
    <div className={`camp-bar ${cls}`} role="meter" aria-label={label} aria-valuenow={cur} aria-valuemin={0} aria-valuemax={max}>
      <span className="camp-bar-fill" style={{ width: `${max > 0 ? Math.max(0, Math.min(100, (cur / max) * 100)) : 0}%` }} />
      <span className="camp-bar-txt">{label} {cur}/{max}</span>
    </div>
  );
  return (
    <div className="camp-hero" data-testid="hero-page">
      <header className="camp-hero-head">
        <div className="camp-hero-puppet">
          <Puppet kind="hero" facing="right" motion="idle" motionKey={0} name={hero.name} badge={badgeOf(hero.name)} primary={hero.visuals.primaryColorHex} secondary={hero.visuals.secondaryColorHex} mood="friendly" />
        </div>
        <div className="camp-hero-who">
          <h2>{hero.name}</h2>
          <span>{[origin, role].filter(Boolean).join(' · ') || (hero.isCompanion ? t.campCompanion : '')}</span>
          <b>{t.lvl} {hero.level}</b>
        </div>
        <button className="camp-hero-close" onClick={onClose} aria-label={t.campCloseHero} data-testid="hero-close">✕</button>
      </header>
      {can && !levelOpen && <button className="camp-levelup-btn" onClick={() => setLevelOpen(true)} data-testid="hero-levelup">⭐ {t.campLevelUp}</button>}
      {can && levelOpen && <LevelUpPanel inline heroId={hero.id} cartridge={cartridge} slot={slot} onPick={onLevel} onClose={() => setLevelOpen(false)} />}
      {bar(theme.vitalityLabel, hero.vitality, hero.maxVitality, 'vit')}
      {bar(theme.focusPoolLabel, hero.focusPool, hero.maxFocusPool, 'foc')}
      <ul className="camp-gems" aria-label={t.campStats}>
        {STAT_KEYS.map((k) => (
          <li key={k} style={{ borderColor: stats[k].colorHex }}>
            <span style={{ color: stats[k].colorHex }}>{stats[k].label}</span>
            <b>{hero.baseStats[k] + (hero.bonusAllocated[k] ?? 0)}</b>
          </li>
        ))}
      </ul>
      <section className="camp-sec" data-testid="hero-pack">
        <h3>{t.campPack}</h3>
        {hero.quickSlots.length > 0 && <p className="camp-hint">{t.campPackHint}</p>}
        <div className="camp-items">
          {hero.quickSlots.map((it) => (
            <button key={it.id} className={`camp-item${pick === it.id ? ' on' : ''}`} aria-pressed={pick === it.id} onClick={() => setPick(pick === it.id ? null : it.id)} data-testid={`item-${hero.id}-${it.id}`}>{it.name}</button>
          ))}
          {hero.quickSlots.length === 0 && <span className="camp-none">{t.campNoItems}</span>}
        </div>
        {pick && (
          <div className="camp-give" data-testid="give-picker">
            <span>{t.campGiveTo}</span>
            {others.map((o) => (
              <button key={o.id} onClick={() => { onGive(hero.id, o.id, pick); setPick(null); }} data-testid={`give-${o.id}`}>{o.name}</button>
            ))}
          </div>
        )}
        {full && <p className="camp-warn">{t.full}</p>}
      </section>
      <section className="camp-sec" data-testid="hero-equipped">
        <h3>{t.campEquipped}</h3>
        <div className="camp-items">
          {worn.map((it) => <span key={it.id} className="camp-item worn">{it.name}</span>)}
          {worn.length === 0 && <span className="camp-none">{t.campNoneEquipped}</span>}
        </div>
      </section>
    </div>
  );
}
