import { useEffect, useRef } from 'react';
import type { VfxSpec } from '../../types/engine';

export interface Point { x: number; y: number }
export interface VfxInstance { id: number; spec: VfxSpec; from: Point; to: Point }
export interface FloatInstance { id: number; at: Point; text: string; tone: 'good' | 'bad' | 'info' }

/** Neutral icon ids that map to glyphs; anything else shows a short placeholder label. */
const GLYPHS: Record<string, string> = {
  note: '♪', music_note: '♪', question: '?', heart: '♥', gear: '⚙', lightning: '⚡', zzz: 'Zzz', star: '★', spark: '✦', magnifier: '🔍',
};
export const glyphFor = (iconId: string | undefined) => (iconId ? GLYPHS[iconId] ?? iconId.slice(0, 2).toUpperCase() : '✦');

function Projectile({ v }: { v: VfxInstance }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof el.animate !== 'function') return;
    const { from, to } = v;
    const lift = Math.max(60, Math.abs(to.x - from.x) * 0.25);
    const frames = Array.from({ length: 9 }, (_, i) => {
      const t = i / 8;
      return { transform: `translate(${from.x + (to.x - from.x) * t}px, ${from.y + (to.y - from.y) * t - Math.sin(Math.PI * t) * lift}px) scale(${1 + 0.3 * Math.sin(Math.PI * t)})`, opacity: i === 8 ? 0.2 : 1 };
    });
    el.animate(frames, { duration: 400, easing: 'ease-in', fill: 'forwards' });
  }, [v]);
  return <div ref={ref} className="vfx vfx-projectile" style={{ background: v.spec.colorHex, boxShadow: `0 0 18px ${v.spec.colorHex}` }}>{v.spec.iconId ? glyphFor(v.spec.iconId) : ''}</div>;
}

/** Draws every active effect. Positions are in stage pixels; effects remove themselves via the owner's timers. */
export function VfxLayer({ items, floats, breaks = [] }: { items: VfxInstance[]; floats: FloatInstance[]; breaks?: { id: number; at: Point }[] }) {
  return (
    <div className="vfx-layer" aria-hidden="true">
      {items.map((v) => {
        if (v.spec.preset === 'projectile_arc') return <Projectile key={v.id} v={v} />;
        if (v.spec.preset === 'radial_burst') {
          return (
            <div key={v.id} className="vfx vfx-burst" style={{ left: v.to.x, top: v.to.y, borderColor: v.spec.colorHex, boxShadow: `0 0 24px ${v.spec.colorHex}` }}>
              {v.spec.iconId && <span>{glyphFor(v.spec.iconId)}</span>}
            </div>
          );
        }
        if (v.spec.preset === 'status_float') {
          return <div key={v.id} className="vfx vfx-status" style={{ left: v.to.x, top: v.to.y - 70, color: v.spec.colorHex }}>{glyphFor(v.spec.iconId ?? 'star')}</div>;
        }
        return null; // screen_shake is applied to the stage element itself
      })}
      {breaks.map((b) => (
        <div key={b.id} className="shield-break" style={{ left: b.at.x, top: b.at.y - 40 }}>
          <i className="half l" /><i className="half r" />
        </div>
      ))}
      {floats.map((f) => (
        <div key={f.id} className={`float float-${f.tone}`} style={{ left: f.at.x, top: f.at.y - 90 }}>{f.text}</div>
      ))}
    </div>
  );
}
