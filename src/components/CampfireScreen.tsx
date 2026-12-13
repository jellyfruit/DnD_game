import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { canLevelUp } from '../engine/heroBuilder';
import { heroesReadyToLevel } from '../engine/adventure';
import { playSfx } from '../engine/soundEngine';
import type { GameStore } from '../store/gameStore';
import { useGame } from '../store/gameStore';
import type { HeroInstance, StoryCartridge } from '../types/engine';
import { t } from '../ui-text/en';
import { HeroCard } from './HeroCard';
import { LevelUpPanel, StickerAlbum } from './HubPanels';
import { Puppet } from './stage/Puppet';
import '../styles/campfire.css';

type Tab = 'rest' | 'gear' | 'level' | 'album';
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
  const ready = heroesReadyToLevel(slot.party);
  const [tab, setTab] = useState<Tab>(mode === 'hub' && ready.length > 0 ? 'level' : 'rest');
  const [cardId, setCardId] = useState<string | null>(null);
  const stars = useStars(46);
  useEffect(() => { playSfx('crackle'); }, []);

  const scene = cartridge.scenes[slot.currentSceneId];
  const chapter = cartridge.chapters.find((c) => c.id === scene?.chapterId) ?? cartridge.chapters.find((c) => c.sceneIds.includes(slot.currentSceneId));
  // New adventures open on the chapter the save starts in.
  const intro = chapter ? cartridge.campIntros?.[chapter.id] : undefined;
  const party = [...slot.party.filter((h) => !h.isCompanion), ...slot.party.filter((h) => h.isCompanion)];
  const style = { '--paper': theme.parchmentTintHex, '--accent': theme.accentColorHex } as CSSProperties;
  const cardHero = party.find((h) => h.id === cardId);

  const tabs: { id: Tab; icon: string; title: string; sub: string; on?: boolean }[] = [
    { id: 'rest', icon: '🔥', title: t.campRest, sub: mode === 'recap' ? t.campRestRecap : mode === 'hub' ? `${t.campRestHub} · ${t.campSaved}` : t.campSaved },
    { id: 'gear', icon: '🎒', title: t.campGear, sub: t.campGearSub },
    { id: 'level', icon: '⭐', title: t.campLevelUp, sub: ready.length > 0 ? t.campHeroReady(ready.length) : t.campLevelUpNone, on: ready.length > 0 },
    { id: 'album', icon: '📒', title: t.stickerAlbum, sub: `${slot.unlockedStickerIds.length} / ${cartridge.stickers.length}` },
  ];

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
                <button className="camp-puppet" onClick={() => setCardId(h.id)} aria-label={`${t.campHeroCard}: ${h.name}`} data-testid={`puppet-${h.id}`}>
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
        <div className="camp-tabs" role="tablist">
          {tabs.map((x) => (
            <button key={x.id} role="tab" aria-selected={tab === x.id} className={`camp-tab${tab === x.id ? ' on' : ''}${x.on ? ' hot' : ''}`} onClick={() => setTab(x.id)} data-testid={`tab-${x.id}`}>
              <span className="camp-tab-ic" aria-hidden>{x.icon}</span>
              <span><b>{x.title}</b><small>{x.sub}</small></span>
            </button>
          ))}
        </div>
        <div className="camp-tabbody" role="tabpanel">
          {tab === 'rest' && <RestTab mode={mode} />}
          {tab === 'gear' && <GearTab party={party} cartridge={cartridge} full={notice === 'full'} onGive={g.giveItemTo} />}
          {tab === 'level' && <LevelUpPanel inline cartridge={cartridge} slot={slot} onPick={g.levelUpHero} onClose={() => setTab('rest')} />}
          {tab === 'album' && <StickerAlbum inline cartridge={cartridge} slot={slot} onClose={() => setTab('rest')} />}
        </div>
        <button className="camp-setout" onClick={g.setOut} data-testid="set-out">{t.campSetOut} ▶</button>
      </aside>

      {cardHero && (
        <div className="camp-modal" role="dialog" aria-modal="true" aria-label={`${t.campHeroCard}: ${cardHero.name}`} onClick={() => setCardId(null)} data-testid="hero-card-overlay">
          <div onClick={(e) => e.stopPropagation()}><HeroCard hero={cardHero} cartridge={cartridge} onClose={() => setCardId(null)} /></div>
        </div>
      )}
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

function GearTab({ party, cartridge, full, onGive }: {
  party: HeroInstance[]; cartridge: StoryCartridge; full: boolean; onGive(from: string, to: string, itemId: string): void;
}) {
  const [pick, setPick] = useState<{ heroId: string; itemId: string } | null>(null);
  const equipped = (h: HeroInstance) => Object.values(h.equipped).filter(Boolean).map((i) => i!.name);
  void cartridge;
  return (
    <div className="camp-gear" data-testid="gear">
      <p className="camp-hint">{t.campGearHint}</p>
      {party.map((h) => (
        <div key={h.id} className="camp-gear-row">
          <strong>{h.name}</strong>
          <div className="camp-items">
            {equipped(h).map((n, i) => <span key={`e${i}`} className="camp-item worn">{n}</span>)}
            {h.quickSlots.map((it) => (
              <button key={it.id} className={`camp-item${pick?.heroId === h.id && pick.itemId === it.id ? ' on' : ''}`} aria-pressed={pick?.heroId === h.id && pick.itemId === it.id}
                onClick={() => setPick(pick?.heroId === h.id && pick.itemId === it.id ? null : { heroId: h.id, itemId: it.id })} data-testid={`item-${h.id}-${it.id}`}>{it.name}</button>
            ))}
            {equipped(h).length + h.quickSlots.length === 0 && <span className="camp-none">{t.campNoItems}</span>}
          </div>
          {pick?.heroId === h.id && (
            <div className="camp-give">
              <span>{t.campGiveTo}</span>
              {party.filter((o) => o.id !== h.id).map((o) => (
                <button key={o.id} onClick={() => { onGive(h.id, o.id, pick.itemId); setPick(null); }} data-testid={`give-${o.id}`}>{o.name}</button>
              ))}
            </div>
          )}
        </div>
      ))}
      {full && <p className="camp-warn">{t.full}</p>}
    </div>
  );
}
