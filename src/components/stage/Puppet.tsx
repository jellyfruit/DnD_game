import type { CSSProperties } from 'react';
import type { PuppetMotionId } from '../../types/engine';

export interface PuppetProps {
  /** Short text on the badge: crest or visual placeholder label. */
  badge: string;
  primary: string;
  secondary: string;
  motion: PuppetMotionId;
  /** Bumps when the same motion should replay. */
  motionKey: number;
  facing: 'left' | 'right';
  kind: 'hero' | 'target';
  mood?: 'hostile' | 'wary' | 'mysterious' | 'friendly';
  name: string;
  /** Winded: droopy mouth and a sweat drop. */
  tired?: boolean;
  /** One-shot reactions: hit recoil, tag-in bounce, idle poke wobble (game_feel_spec §4). */
  reaction?: 'hit' | 'tagin' | 'wobble' | null;
  reactionKey?: number;
  onPoke?(): void;
}

const MOOD_MOUTH: Record<NonNullable<PuppetProps['mood']>, string> = {
  hostile: 'M-14 6 Q0 -6 14 6',
  wary: 'M-12 4 L12 4',
  mysterious: 'M-8 4 Q0 10 8 4',
  friendly: 'M-14 0 Q0 14 14 0',
};

/** A paper cut-out: flat shapes with a card-stock edge, animated with CSS motion verbs (SPEC §4.2). */
export function Puppet(p: PuppetProps) {
  const style = { '--primary': p.primary, '--secondary': p.secondary } as CSSProperties;
  return (
    <div className={`puppet puppet-${p.kind} face-${p.facing}`} data-motion={p.motion} data-key={p.motionKey} style={style} aria-label={p.name} role="img" onPointerDown={p.onPoke}>
      <div className="puppet-react" data-reaction={p.reaction ?? 'none'} key={`${p.reaction}-${p.reactionKey ?? 0}`}>
      {p.reaction === 'tagin' && [0, 1, 2, 3].map((i) => <i key={i} className="dust" style={{ '--i': i } as CSSProperties} aria-hidden />)}
      <div className="puppet-motion" key={`${p.motion}-${p.motionKey}`}>
        <svg viewBox="-60 -110 120 190" className="puppet-svg" aria-hidden="true">
          <ellipse cx="0" cy="76" rx="38" ry="6" fill="#0006" />
          <path d="M-34 70 L-26 -4 L26 -4 L34 70 Z" fill="var(--primary)" stroke="#fff8" strokeWidth="3" strokeLinejoin="round" />
          <path d="M-30 30 L30 18 L32 30 L-28 42 Z" fill="var(--secondary)" opacity="0.9" />
          <circle cx="0" cy="-48" r="34" fill="var(--secondary)" stroke="#fff8" strokeWidth="3" />
          <circle cx="-12" cy="-54" r="5" fill="#1b1b2a" />
          <circle cx="12" cy="-54" r="5" fill="#1b1b2a" />
          <path transform="translate(0 -34)" d={p.tired ? 'M-12 8 Q0 -2 12 8' : MOOD_MOUTH[p.mood ?? 'friendly']} stroke="#1b1b2a" strokeWidth="4" fill="none" strokeLinecap="round" />
          {p.tired && <path d="M26 -62 q8 12 0 18 q-8 -6 0 -18 z" fill="#7fd0ff" stroke="#fff8" strokeWidth="2" />}
          <circle cx="0" cy="18" r="15" fill="#fff9" />
          <text x="0" y="24" textAnchor="middle" transform={p.facing === 'left' ? 'scale(-1 1)' : undefined} fontSize="16" fontWeight="700" fill="#1b1b2a">{p.badge}</text>
        </svg>
      </div>
      </div>
    </div>
  );
}
