import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { shieldHint, unbrokenLayers } from '../../engine/encounterEngine';
import type { PlayState, StageEvent } from '../../store/adventure';
import type { AssetResolver } from '../../engine/moduleLoader';
import type { HeroInstance, PuppetMotionId, SaveSlotState, SceneSpec, StoryCartridge } from '../../types/engine';
import { t } from '../../ui-text/en';
import { Puppet } from './Puppet';
import { playSfx } from './sfx';
import { VfxLayer, type FloatInstance, type Point, type VfxInstance } from './VfxLayer';

const BEAT_MS: Record<StageEvent['kind'], number> = { motion: 520, vfx: 560, float: 260, sfx: 0 };

export interface StageProps {
  cartridge: StoryCartridge;
  scene: SceneSpec;
  slot: SaveSlotState;
  play: PlayState;
  assets: AssetResolver;
  /** Hero ids currently helping the pending check. */
  assisting: string[];
  /** The player is setting up a check, so Assist buttons are live. */
  canAssist: boolean;
  canSwitch: boolean;
  onHotspot(id: string): void;
  onSwitch(heroId: string): void;
  onAssist(heroId: string): void;
  onGiveItem(fromHeroId: string, itemId: string): void;
  onUseItem(itemId: string): void;
}

const pct = (n: number) => `${n}%`;

function Pips({ value, max, kind }: { value: number; max: number; kind: 'hp' | 'focus' | 'shield' }) {
  return (
    <span className={`pips pips-${kind}`} aria-label={`${value}/${max}`}>
      {Array.from({ length: max }, (_, i) => <i key={i} className={i < value ? 'on' : ''} />)}
    </span>
  );
}

/** Plays queued stage events one after another so kids can follow what happened. */
function useStagePlayer(events: PlayState['fx'], where: (who: 'hero' | 'target' | 'stage') => Point) {
  const [motion, setMotion] = useState<Record<'hero' | 'target', { id: PuppetMotionId; key: number }>>({ hero: { id: 'idle', key: 0 }, target: { id: 'idle', key: 0 } });
  const [vfx, setVfx] = useState<VfxInstance[]>([]);
  const [floats, setFloats] = useState<FloatInstance[]>([]);
  const [shake, setShake] = useState<'light' | 'medium' | 'heavy' | null>(null);
  const whereRef = useRef(where);
  whereRef.current = where;

  useEffect(() => {
    let cancelled = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    let counter = events.seq * 1000;
    const later = (fn: () => void, ms: number) => timers.push(setTimeout(() => !cancelled && fn(), ms));
    let at = 0;
    for (const ev of events.events) {
      const start = at;
      const id = ++counter;
      later(() => {
        if (ev.kind === 'sfx') playSfx(ev.name);
        else if (ev.kind === 'motion') {
          setMotion((m) => ({ ...m, [ev.who]: { id: ev.motion, key: m[ev.who].key + 1 } }));
          later(() => setMotion((m) => ({ ...m, [ev.who]: { id: 'idle', key: m[ev.who].key } })), 650);
        } else if (ev.kind === 'float') {
          const f: FloatInstance = { id, at: whereRef.current(ev.who), text: ev.text, tone: ev.tone };
          setFloats((l) => [...l, f]);
          later(() => setFloats((l) => l.filter((x) => x.id !== id)), 1300);
        } else if (ev.kind === 'vfx') {
          if (ev.spec.preset === 'screen_shake') {
            setShake(ev.spec.shakeIntensity ?? 'medium');
            later(() => setShake(null), 500);
          } else {
            const v: VfxInstance = { id, spec: ev.spec, from: whereRef.current(ev.from), to: whereRef.current(ev.to) };
            setVfx((l) => [...l, v]);
            later(() => setVfx((l) => l.filter((x) => x.id !== id)), 1100);
          }
        }
      }, start);
      at += BEAT_MS[ev.kind];
    }
    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
    };
  }, [events]);

  return { motion, vfx, floats, shake };
}

function HeroCard({ hero, cartridge, active, onSwitch, canSwitch, canAssist, assisting, onAssist, onGiveItem, onUseItem, activeCount }: {
  hero: HeroInstance; cartridge: StoryCartridge; active: boolean; canSwitch: boolean; canAssist: boolean; assisting: boolean; activeCount: number;
  onSwitch(): void; onAssist(): void; onGiveItem(itemId: string): void; onUseItem(itemId: string): void;
}) {
  const { theme } = cartridge.manifest;
  const style = { borderColor: hero.visuals.primaryColorHex } as CSSProperties;
  return (
    <div className={`dock-card${active ? ' active' : ''}${assisting ? ' assisting' : ''}`} style={style} data-testid={`hero-${hero.id}`}>
      <div className="dock-name">
        <strong>{hero.name}</strong>{hero.isCompanion && <em> · {t.companion}</em>}
        {hero.isWinded && <span className="token">{t.winded}</span>}
      </div>
      <div className="dock-bars" title={`${theme.vitalityLabel} ${hero.vitality}/${hero.maxVitality}`}>
        <Pips value={hero.vitality} max={hero.maxVitality} kind="hp" />
        <Pips value={hero.focusPool} max={hero.maxFocusPool} kind="focus" />
        {hero.focusStars > 0 && <span className="stars">★ {hero.focusStars}</span>}
      </div>
      <div className="dock-items">
        {[hero.equipped.main_hand, hero.equipped.off_hand, hero.equipped.trinket].filter(Boolean).map((i) => <span key={i!.id} className="chip equipped">{i!.name}</span>)}
        {hero.quickSlots.map((i) => (
          active
            ? (i.category === 'consumable' && <button key={i.id} className="chip" disabled={!canSwitch} onClick={() => onUseItem(i.id)}>{t.use} {i.name}</button>)
            : <button key={i.id} className="chip" disabled={!canSwitch} onClick={() => onGiveItem(i.id)}>{t.give} {i.name}</button>
        ))}
      </div>
      {!active && (
        <div className="dock-actions">
          {!hero.isCompanion && <button disabled={!canSwitch} onClick={onSwitch}>{t.switchHero}</button>}
          <button className={assisting ? 'primary' : ''} disabled={!canAssist} onClick={onAssist}>{assisting ? t.helping : t.assist}</button>
        </div>
      )}
      {active && activeCount > 1 && <div className="dock-actions"><span className="muted">{t.activeHero}</span></div>}
    </div>
  );
}

/** Top 65%: backdrop, hotspots, hero-versus-target face-off and the party dock (SPEC §4.1). */
export function Stage(p: StageProps) {
  const { cartridge, scene, slot, play, assets } = p;
  const stageRef = useRef<HTMLDivElement>(null);
  const heroRef = useRef<HTMLDivElement>(null);
  const targetRef = useRef<HTMLDivElement>(null);
  const where = (who: 'hero' | 'target' | 'stage'): Point => {
    const stage = stageRef.current?.getBoundingClientRect();
    const el = who === 'hero' ? heroRef.current : who === 'target' ? targetRef.current : null;
    if (!stage) return { x: 0, y: 0 };
    if (!el) return { x: stage.width / 2, y: stage.height * 0.5 };
    const r = el.getBoundingClientRect();
    return { x: r.left - stage.left + r.width / 2, y: r.top - stage.top + r.height / 2 };
  };
  const fx = useStagePlayer(play.fx, where);

  const activeHero = slot.party.find((h) => h.id === slot.activeHeroId) ?? slot.party[0];
  const target = scene.targetEntity;
  const enc = play.encounter;
  const backdrop = assets.image(scene.backdropId);
  const backdropStyle: CSSProperties = backdrop.kind === 'image'
    ? { backgroundImage: `url(${backdrop.url})`, backgroundSize: 'cover' }
    : { background: `linear-gradient(180deg, ${backdrop.colorHex} 0%, #1b1b2a 130%)` };
  const heroCrest = assets.image(activeHero.visuals.crestId);
  const targetArt = target ? assets.image(target.visualId) : null;
  const layers = enc?.shieldLayers ?? [];
  const hint = enc ? shieldHint(enc) : null;
  const statLabel = (k: string) => cartridge.manifest.stats[k as keyof typeof cartridge.manifest.stats]?.label ?? k;

  return (
    <section ref={stageRef} className={`stage${fx.shake ? ` shake-${fx.shake}` : ''}`} style={backdropStyle} data-testid="stage">
      <div className="stage-title">{scene.title}{scene.isHubCheckpoint && <span className="token">{cartridge.manifest.theme.hubLabel}</span>}</div>

      {scene.hotspots.map((h) => (
        <button key={h.id} className="hotspot" style={{ left: pct(h.xPercent), top: pct(h.yPercent) }} aria-label={h.label} title={h.label} onClick={() => p.onHotspot(h.id)}>
          <span>{h.label.slice(0, 1)}</span>
        </button>
      ))}

      <div className="faceoff">
        <div className="side side-hero" ref={heroRef}>
          <div className="nameplate" style={{ borderColor: activeHero.visuals.primaryColorHex }}>
            <strong>{activeHero.name}</strong>
            <Pips value={activeHero.vitality} max={activeHero.maxVitality} kind="hp" />
          </div>
          <Puppet kind="hero" facing="right" name={activeHero.name} badge={heroCrest.kind === 'placeholder' ? heroCrest.label.slice(-2).toUpperCase() : ''}
            primary={activeHero.visuals.primaryColorHex} secondary={activeHero.visuals.secondaryColorHex}
            motion={fx.motion.hero.id} motionKey={fx.motion.hero.key} />
        </div>

        {target && enc && (
          <div className="side side-target" ref={targetRef}>
            <div className="nameplate target-plate">
              <strong>{target.name}</strong>
              <Pips value={enc.targetVitality} max={enc.targetMaxVitality} kind="hp" />
              {layers.length > 0 && (
                <div className="shields">
                  {layers.map((l) => (
                    <span key={l.id} className={`shield${l.isBroken ? ' broken' : ''}`} title={l.name}>
                      <small>{l.name}</small><Pips value={l.hp} max={l.maxHp} kind="shield" />
                    </span>
                  ))}
                </div>
              )}
            </div>
            <Puppet kind="target" facing="left" mood={target.mood} name={target.name}
              badge={targetArt?.kind === 'placeholder' ? targetArt.label.slice(-2).toUpperCase() : ''}
              primary={targetArt?.kind === 'placeholder' ? targetArt.colorHex : '#888'} secondary="#e8dcc0"
              motion={fx.motion.target.id} motionKey={fx.motion.target.key} />
          </div>
        )}
      </div>

      {play.outcome?.effect.kind === 'deflected' && hint && (
        <div className="hint-bubble" role="status">
          {t.shieldFears}: {[...new Set(unbrokenLayers(enc!).flatMap((l) => l.counterStats))].map(statLabel).join(' / ')}
        </div>
      )}

      <VfxLayer items={fx.vfx} floats={fx.floats} />

      <div className="dock">
        {slot.party.map((h) => (
          <HeroCard key={h.id} hero={h} cartridge={cartridge} active={h.id === activeHero.id} activeCount={slot.party.length}
            canSwitch={p.canSwitch} canAssist={p.canAssist} assisting={p.assisting.includes(h.id)}
            onSwitch={() => p.onSwitch(h.id)} onAssist={() => p.onAssist(h.id)}
            onGiveItem={(item) => p.onGiveItem(h.id, item)} onUseItem={p.onUseItem} />
        ))}
      </div>
    </section>
  );
}
