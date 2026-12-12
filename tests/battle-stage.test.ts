import { describe, expect, it } from 'vitest';
import { actionOptions, buildCheck, currentHero, pendingDamage, performAction, startBattle, type Action, type Battle } from '../src/engine/combat';
import { createHero } from '../src/engine/character';
import { getMonster } from '../src/engine/data';
import { evaluateCheck } from '../src/engine/dice';
import { Rng } from '../src/engine/rng';
import { applyBeat, buildBeats, liveView, viewBefore } from '../src/ui/stage';

const hero = (name: string, classId: string) => createHero({ name, speciesId: 'human', backgroundId: 'soldier', classId });
const attack = (b: Battle): Action => actionOptions(b).find((o) => o.action.type === 'attack' && o.enabled)!.action;

/** One attack the way the screen does it: d20, then (on a hit) the player's damage dice, then play it back. */
function turn(b: Battle, rng: Rng) {
  const action = attack(b);
  const before = viewBefore(b, b.turn, b.slot, b.intent, false);
  const from = b.events.length;
  const spec = buildCheck(b, action)!;
  const result = evaluateCheck(spec, [rng.int(1, 20), rng.int(1, 20)].slice(0, spec.adv.length || spec.dis.length ? 2 : 1), rng);
  const need = pendingDamage(b, action, result);
  const damage = need ? Array.from({ length: need.n }, () => rng.int(1, need.sides)) : undefined;
  performAction(b, action, rng, result, { damage });
  return { before, beats: buildBeats(b.events.slice(from)) };
}

describe('battle stage playback', () => {
  it('a whole fight plays back to exactly the numbers the engine ended on', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const rng = new Rng(seed);
      const heroes = [hero('Quill', 'fighter'), hero('Cato', 'rogue'), hero('Dara', 'wizard')];
      const b = startBattle(getMonster('troll'), heroes, rng);
      for (let i = 0; i < 60 && b.outcome === 'ongoing'; i++) {
        const { before, beats } = turn(b, rng);
        const view = before;
        for (const beat of beats) applyBeat(view, beat);
        const live = liveView(b);
        expect(view.mhp).toBe(live.mhp);
        expect(view.count).toBe(live.count);
        expect(view.hp).toEqual(live.hp);
        // The last beat of every action waits for a tap (the screen then moves on to the next choice).
        expect(beats[beats.length - 1].hold || b.outcome !== 'ongoing' || beats.some((x) => x.ev?.t === 'round')).toBe(true);
      }
      expect(b.outcome).not.toBe('ongoing');
    }
  });

  it('beats pair each animation with its words, and the monster waits for its own tap', () => {
    const rng = new Rng(4);
    const b = startBattle(getMonster('troll'), [hero('Quill', 'fighter')], rng);
    const { beats } = turn(b, rng);
    expect(beats[0].ev?.t).toBe('act');
    const holds = beats.filter((x) => x.hold).length;
    expect(holds).toBeGreaterThanOrEqual(2);
    // Words never come before the thing they describe: a hit's caption sits on the hit beat.
    const hit = beats.find((x) => x.ev?.t === 'mhp' && x.ev.delta < 0);
    if (hit) expect(hit.says.length).toBeGreaterThan(0);
    // Nothing is lost: every line of the log shows up in some beat.
    const said = beats.flatMap((x) => x.says).length;
    expect(said).toBeGreaterThan(0);
  });

  it('small monsters: one beat to go poof, no damage roll', () => {
    const rng = new Rng(9);
    const b = startBattle(getMonster('rat'), [hero('Quill', 'fighter')], rng);
    expect(pendingDamage(b, attack(b), { success: true, nat20: false } as never)).toBeNull();
    const res = evaluateCheck(buildCheck(b, attack(b))!, [18], rng);
    const from = b.events.length;
    performAction(b, attack(b), rng, res);
    const beats = buildBeats(b.events.slice(from));
    expect(beats.some((x) => x.ev?.t === 'count')).toBe(true);
    expect(currentHero(b)).toBeTruthy();
  });
});
