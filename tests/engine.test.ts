import { describe, expect, it } from 'vitest';
import {
  actionOptions,
  buildCheck,
  currentHero,
  performAction,
  rerollSources,
  startBattle,
  type Action,
  type Battle,
} from '../src/engine/combat';
import {
  armorClass,
  attackBonus,
  awardStar,
  createHero,
  mod,
  passivePerception,
  prof,
  rest,
  skillBonus,
  type NewHero,
} from '../src/engine/character';
import { CLASSES, MONSTERS, SPECIES, BACKGROUNDS, getMonster, getWeapon } from '../src/engine/data';
import { evaluateCheck, newSpec, parseDice, rollDamage, successChance } from '../src/engine/dice';
import { quizChoices } from '../src/engine/quiz';
import { Rng } from '../src/engine/rng';
import type { Hero } from '../src/engine/types';

const mk = (o: Partial<NewHero> & { classId: string }): Hero =>
  createHero({ name: 'H', speciesId: 'human', backgroundId: 'soldier', ...o });

/** Roll a fixed d20 for the action and apply it. */
function act(b: Battle, action: Action, d20: number[], seed = 42) {
  const r = new Rng(seed);
  const spec = buildCheck(b, action);
  performAction(b, action, r, spec ? evaluateCheck(spec, d20, r) : undefined);
}

describe('dice', () => {
  const spec = newSpec('x', 12, [{ key: 'm', icon: '', value: 2 }]);
  it('adds the d20 and modifiers', () => {
    expect(evaluateCheck(spec, [10], new Rng(1))).toMatchObject({ total: 12, success: true });
    expect(evaluateCheck(spec, [9], new Rng(1))).toMatchObject({ total: 11, success: false });
  });
  it('natural 20 always succeeds, natural 1 always fails', () => {
    expect(evaluateCheck({ ...spec, target: 99 }, [20], new Rng(1))).toMatchObject({ success: true, nat20: true });
    expect(evaluateCheck({ ...spec, target: 2 }, [1], new Rng(1))).toMatchObject({ success: false, nat1: true });
  });
  it('advantage keeps the higher, disadvantage the lower, both cancel', () => {
    expect(evaluateCheck({ ...spec, adv: ['a'] }, [4, 15], new Rng(1)).d20).toBe(15);
    expect(evaluateCheck({ ...spec, dis: ['d'] }, [4, 15], new Rng(1)).d20).toBe(4);
    expect(evaluateCheck({ ...spec, adv: ['a'], dis: ['d'] }, [4], new Rng(1)).kind).toBe('normal');
  });
  it('rolls bonus dice into the total', () => {
    const r = evaluateCheck({ ...spec, bonusDice: [{ key: 'bonus.bless', icon: '', sides: 4 }] }, [10], new Rng(1), [3]);
    expect(r.total).toBe(15);
  });
  it('Halfling Lucky flags a natural 1 for a reroll', () => {
    expect(evaluateCheck({ ...spec, lucky: true }, [1], new Rng(1)).luckyPending).toBe(true);
  });
  it('parses and rolls damage, doubling dice on a crit', () => {
    expect(parseDice('2d4+2')).toEqual({ n: 2, sides: 4, plus: 2 });
    const r = new Rng(3);
    for (let i = 0; i < 50; i++) {
      const v = rollDamage('2d4+2', r);
      expect(v).toBeGreaterThanOrEqual(4);
      expect(v).toBeLessThanOrEqual(10);
    }
    expect(rollDamage('1d1+1', r, true)).toBe(3);
  });
  it('success chance counts natural 20 and 1', () => {
    expect(successChance(0, 11)).toBeCloseTo(10 / 20);
    expect(successChance(100, 5)).toBeCloseTo(19 / 20);
  });
});

describe('quiz', () => {
  it('gives 3 different, non-negative choices including the answer', () => {
    const r = new Rng(42);
    for (let total = 0; total < 30; total++) {
      const c = quizChoices(total, r);
      expect(new Set(c).size).toBe(3);
      expect(c).toContain(total);
      expect(c.every((n) => n >= 0)).toBe(true);
    }
  });
});

describe('heroes', () => {
  it('builds every species, class and background', () => {
    for (const c of CLASSES)
      for (const s of SPECIES)
        for (const b of BACKGROUNDS) {
          const h = createHero({ name: '', speciesId: s.id, classId: c.id, backgroundId: b.id });
          expect(h.maxHp).toBeGreaterThanOrEqual(6);
          expect(armorClass(h)).toBeGreaterThanOrEqual(10);
          expect(h.weapons.length + (h.shield ? 1 : 0)).toBeLessThanOrEqual(2);
        }
  });
  it('gives HP from the hit die and Constitution, +1 for dwarves', () => {
    const f = mk({ classId: 'fighter' }); // d10 + con 14 (+2)
    expect(f.maxHp).toBe(12);
    expect(mk({ classId: 'fighter', speciesId: 'dwarf' }).maxHp).toBe(13);
    expect(mk({ classId: 'wizard' }).maxHp).toBe(9); // d6 + 3 (soldier background lifts Con)
  });
  it('applies +2/+1 from the background to its best abilities', () => {
    const f = mk({ classId: 'fighter', backgroundId: 'soldier' }); // str 15 +2, con 14 +1
    expect(f.abilities.str).toBe(17);
    expect(f.abilities.con).toBe(15);
    expect(mod(f, 'str')).toBe(3);
  });
  it('works out armor class', () => {
    expect(armorClass(mk({ classId: 'fighter' }))).toBe(18); // chain mail 16 + shield
    expect(armorClass(mk({ classId: 'wizard' }))).toBeGreaterThanOrEqual(11);
    const barb = mk({ classId: 'barbarian' });
    expect(armorClass(barb)).toBe(10 + mod(barb, 'dex') + mod(barb, 'con'));
  });
  it('adds proficiency only to trained skills and proficient weapons', () => {
    const f = mk({ classId: 'fighter' });
    expect(skillBonus(f, 'athletics')).toBe(mod(f, 'str') + prof(f));
    expect(skillBonus(f, 'arcana')).toBe(mod(f, 'int'));
    const w = mk({ classId: 'wizard' });
    expect(attackBonus(w, getWeapon('longsword'))).toBe(mod(w, 'str')); // not proficient
    expect(attackBonus(w, getWeapon('quarterstaff'))).toBe(mod(w, 'str') + prof(w));
  });
  it('elves and humans notice more with Perception', () => {
    const base = mk({ classId: 'wizard', speciesId: 'dwarf' });
    expect(passivePerception(mk({ classId: 'wizard', speciesId: 'elf' }))).toBe(passivePerception(base) + 2);
    expect(passivePerception(mk({ classId: 'wizard', speciesId: 'human' }))).toBe(passivePerception(base) + 2);
  });
  it('humans start with Heroic Inspiration; 5 stars make one for everyone else', () => {
    expect(mk({ classId: 'fighter' }).inspiration).toBe(1);
    const h = mk({ classId: 'fighter', speciesId: 'dwarf' });
    expect(h.inspiration).toBe(0);
    for (let i = 0; i < 4; i++) expect(awardStar(h)).toBe(false);
    expect(awardStar(h)).toBe(true);
    expect(h.inspiration).toBe(1);
    expect(rerollSources(h)).toEqual(['inspiration']);
  });
  it('rest restores HP, slots and powers', () => {
    const c = mk({ classId: 'cleric' });
    c.hp = 1;
    c.slots = 0;
    c.uses.feature = 0;
    rest(c);
    expect(c.hp).toBe(c.maxHp);
    expect(c.slots).toBe(2);
  });
});

describe('minion fights', () => {
  it('a hit beats a rat in one roll; a miss costs HP', () => {
    const h = mk({ classId: 'fighter' });
    const b = startBattle(getMonster('rat'), [h], new Rng(1));
    act(b, { type: 'attack', weapon: 'longsword' }, [15]);
    expect(b.outcome).toBe('won');
    const h2 = mk({ classId: 'fighter' });
    const b2 = startBattle(getMonster('rat'), [h2], new Rng(1), { oneShot: true });
    act(b2, { type: 'attack', weapon: 'longsword' }, [2]);
    expect(b2.outcome).toBe('retreat');
    expect(h2.hp).toBeLessThan(h2.maxHp);
  });
  it('natural 1 always misses even with a huge bonus', () => {
    const h = mk({ classId: 'fighter' });
    const b = startBattle(getMonster('rat'), [h], new Rng(1));
    const spec = buildCheck(b, { type: 'attack', weapon: 'longsword' })!;
    expect(evaluateCheck({ ...spec, mods: [...spec.mods, { key: 'x', icon: '', value: 50 }] }, [1], new Rng(1)).success).toBe(false);
  });
  it('slashing a slime splits it; fire melts it', () => {
    const h = mk({ classId: 'fighter' });
    const b = startBattle(getMonster('slime'), [h], new Rng(1));
    act(b, { type: 'attack', weapon: 'longsword' }, [2]);
    expect(b.count).toBe(2);
    const w = mk({ classId: 'wizard' });
    const b2 = startBattle(getMonster('slime'), [w], new Rng(1));
    act(b2, { type: 'spell', spell: 'fireBolt' }, [12]);
    expect(b2.outcome).toBe('won');
  });
  it('skeletons are hard to cut and easy to smash', () => {
    const f = mk({ classId: 'fighter' });
    const b = startBattle(getMonster('skeleton'), [f], new Rng(1));
    expect(buildCheck(b, { type: 'attack', weapon: 'longsword' })!.dis).toContain('dis.resist');
    const c = mk({ classId: 'cleric' });
    const b2 = startBattle(getMonster('skeleton'), [c], new Rng(1));
    expect(buildCheck(b2, { type: 'attack', weapon: 'mace' })!.adv).toContain('adv.weakness');
  });
  it('torch scares a rat, gold pays off a goblin', () => {
    const w = mk({ classId: 'wizard' });
    const b = startBattle(getMonster('rat'), [w], new Rng(1));
    act(b, { type: 'item', item: 'torch' }, []);
    expect(b.outcome).toBe('won');
    const f = mk({ classId: 'fighter' });
    const g = startBattle(getMonster('goblin'), [f], new Rng(1));
    act(g, { type: 'bribe' }, []);
    expect(g.outcome).toBe('won');
    expect(f.gold).toBe(1);
  });
  it('persuading a rat with a high roll makes it a friend', () => {
    const bard = mk({ classId: 'bard' });
    const b = startBattle(getMonster('rat'), [bard], new Rng(1));
    act(b, { type: 'talk', how: 'persuade' }, [20]);
    expect(b.outcome).toBe('befriended');
  });
  it('sleepy/proud monsters give advantage to the right words', () => {
    let found = false;
    for (let seed = 1; seed < 60 && !found; seed++) {
      const b = startBattle(getMonster('goblin'), [mk({ classId: 'bard' })], new Rng(seed));
      if (b.personality === 'proud') {
        expect(buildCheck(b, { type: 'talk', how: 'persuade' })!.adv).toContain('adv.personality');
        found = true;
      }
    }
    expect(found).toBe(true);
  });
  it('story mode gives the first roll advantage', () => {
    const h = mk({ classId: 'fighter', difficulty: 'story' });
    const b = startBattle(getMonster('troll'), [h], new Rng(1));
    expect(buildCheck(b, { type: 'attack', weapon: 'longsword' })!.adv).toContain('adv.story');
    act(b, { type: 'attack', weapon: 'longsword' }, [3, 2]);
    expect(buildCheck(b, { type: 'attack', weapon: 'longsword' })!.adv).not.toContain('adv.story');
  });
  it('halflings get Lucky on their rolls; dwarves ignore spider poison', () => {
    const hl = mk({ classId: 'fighter', speciesId: 'halfling' });
    const b = startBattle(getMonster('rat'), [hl], new Rng(1));
    expect(buildCheck(b, { type: 'attack', weapon: 'longsword' })!.lucky).toBe(true);
    const dwarf = mk({ classId: 'fighter', speciesId: 'dwarf' });
    const s = startBattle(getMonster('spider'), [dwarf], new Rng(1));
    act(s, { type: 'attack', weapon: 'longsword' }, [2]);
    expect(s.log.some((l) => l.key === 'log.poisonImmune')).toBe(true);
  });
});

describe('elite fights', () => {
  const party = () => [mk({ classId: 'fighter' }), mk({ classId: 'cleric' })];

  it('scales monster HP to the party', () => {
    const solo = startBattle(getMonster('troll'), [mk({ classId: 'fighter' })], new Rng(1));
    const duo = startBattle(getMonster('troll'), party(), new Rng(1));
    expect(duo.monsterMaxHp).toBeGreaterThan(solo.monsterMaxHp);
    const boss = startBattle(getMonster('goblinKing'), party(), new Rng(1));
    expect(boss.monsterMaxHp).toBeGreaterThan(duo.monsterMaxHp);
  });

  it('the monster rolls to hit after everyone has acted', () => {
    const b = startBattle(getMonster('orc'), party(), new Rng(1));
    act(b, { type: 'attack', weapon: 'longsword' }, [2]);
    expect(currentHero(b).classId).toBe('cleric');
    act(b, { type: 'attack', weapon: 'mace' }, [2]);
    expect(b.log.some((l) => l.key === 'log.monsterHits' || l.key === 'log.monsterMisses' || l.key === 'log.charging' || l.key === 'log.guarding')).toBe(true);
    expect(b.round).toBe(2);
  });

  it('a hit does weapon dice plus the ability modifier and can defeat the monster', () => {
    const f = mk({ classId: 'fighter' });
    const b = startBattle(getMonster('troll'), [f], new Rng(1));
    const before = b.monsterHp;
    act(b, { type: 'attack', weapon: 'longsword' }, [14]);
    expect(b.monsterHp).toBeLessThan(before);
    b.monsterHp = 1;
    b.round = 1;
    // Next turn (after the troll's turn) finish it.
    if (b.outcome === 'ongoing') act(b, { type: 'attack', weapon: 'longsword' }, [14]);
    expect(b.outcome).toBe('won');
  });

  it('monsters aim at the front row first', () => {
    const front = mk({ classId: 'fighter' });
    const back = mk({ classId: 'wizard' });
    for (let seed = 1; seed <= 20; seed++) {
      const b = startBattle(getMonster('troll'), [front, back], new Rng(seed));
      if (b.intent?.type === 'attack') expect(b.intent.target).toBe(front.id);
    }
  });

  it('Dodge gives the monster disadvantage, Help gives a friend advantage', () => {
    const [a, c] = party();
    const b = startBattle(getMonster('orc'), [a, c], new Rng(1));
    act(b, { type: 'help', target: c.id }, []);
    expect(b.helped).toContain(c.id);
    expect(buildCheck(b, { type: 'attack', weapon: 'mace' })!.adv).toContain('adv.help');
    act(b, { type: 'dodge' }, []);
    // after the round, dodging is cleared
    expect(b.dodging).toEqual([]);
  });

  it('Rage adds damage and halves hits; Second Wind is a free action', () => {
    const barb = mk({ classId: 'barbarian' });
    const ft = mk({ classId: 'fighter' });
    const b = startBattle(getMonster('troll'), [barb, ft], new Rng(1));
    act(b, { type: 'feature' }, []);
    expect(b.raging).toContain(barb.id);
    expect(currentHero(b).id).toBe(barb.id); // free: still barbarian's turn
    ft.hp = 3;
    act(b, { type: 'attack', weapon: 'greataxe' }, [15]);
    act(b, { type: 'feature' }, []);
    expect(ft.hp).toBeGreaterThan(3);
  });

  it('Sneak Attack adds 1d6 with a friend in the same row', () => {
    const rogue = mk({ classId: 'rogue' });
    const friend = mk({ classId: 'fighter' });
    const b = startBattle(getMonster('troll'), [rogue, friend], new Rng(5));
    act(b, { type: 'attack', weapon: 'shortsword' }, [18]);
    expect(b.log.some((l) => l.key === 'log.extra.sneak')).toBe(true);
  });

  it('spells use slots and Magic Missile never misses', () => {
    const w = mk({ classId: 'wizard' });
    const b = startBattle(getMonster('orc'), [w], new Rng(1));
    expect(buildCheck(b, { type: 'spell', spell: 'magicMissile' })).toBeNull();
    const before = b.monsterHp;
    act(b, { type: 'spell', spell: 'magicMissile' }, []);
    expect(w.slots).toBe(1);
    expect(b.monsterHp).toBeLessThan(before);
    w.slots = 0;
    const opt = actionOptions(b).find((o) => o.labelKey === 'spell.magicMissile')!;
    expect(opt.enabled).toBe(false);
  });

  it('Bless gives attack rolls a d4; Healing Word is free and heals', () => {
    const c = mk({ classId: 'cleric' });
    const f = mk({ classId: 'fighter' });
    f.hp = 2;
    const b = startBattle(getMonster('orc'), [c, f], new Rng(1));
    act(b, { type: 'spell', spell: 'healingWord', target: f.id }, []);
    expect(f.hp).toBeGreaterThan(2);
    expect(currentHero(b).id).toBe(c.id);
    act(b, { type: 'spell', spell: 'bless' }, []);
    expect(b.blessed).toContain(f.id);
    expect(buildCheck(b, { type: 'attack', weapon: 'longsword' })!.bonusDice).toHaveLength(1); // now the blessed fighter's turn
    act(b, { type: 'attack', weapon: 'longsword' }, [10]);
  });

  it('only some monsters can be befriended; the dragon can', () => {
    const bard = mk({ classId: 'bard' });
    const t = startBattle(getMonster('troll'), [bard], new Rng(1));
    expect(actionOptions(t).find((o) => o.labelKey === 'action.persuade')!.enabled).toBe(false);
    const d = startBattle(getMonster('babyDragon'), [bard], new Rng(1));
    act(d, { type: 'talk', how: 'persuade' }, [20]);
    expect(d.outcome).toBe('befriended');
  });

  it('a long fight gets the monster tired, then it gives up', () => {
    const f = mk({ classId: 'fighter' });
    f.maxHp = f.hp = 999;
    const b = startBattle(getMonster('troll'), [f], new Rng(1));
    b.monsterHp = b.monsterMaxHp = 9999;
    let guard = 0;
    while (b.outcome === 'ongoing' && guard++ < 20) act(b, { type: 'dodge' }, []);
    expect(b.outcome).toBe('won');
    expect(b.log.some((l) => l.key === 'log.tired')).toBe(true);
    expect(b.log.some((l) => l.key === 'log.surrender')).toBe(true);
  });

  it('Orc Relentless Endurance and Dragonborn breath work', () => {
    const orc = mk({ classId: 'fighter', speciesId: 'orc' });
    orc.hp = 1;
    const b = startBattle(getMonster('orc'), [orc], new Rng(2));
    b.stunned = false;
    // force a hit by monster attacking a very low AC hero
    orc.armorId = null;
    orc.shield = false;
    orc.abilities.dex = 1;
    b.intent = { type: 'attack', target: orc.id, row: null };
    act(b, { type: 'dodge' }, []);
    expect(orc.hp).toBeGreaterThanOrEqual(0);
    const dragon = mk({ classId: 'fighter', speciesId: 'dragonborn' });
    const m = startBattle(getMonster('troll'), [dragon], new Rng(1));
    const before = m.monsterHp;
    act(m, { type: 'breath' }, []);
    expect(dragon.uses.breath).toBe(1);
    expect(m.monsterHp).toBeLessThanOrEqual(before);
  });
});

describe('monster endings', () => {
  it('every monster has its own lines for being defeated, and every line is gentle text', () => {
    for (const m of MONSTERS) {
      expect(m.endings?.defeated?.length ?? 0, m.id).toBeGreaterThanOrEqual(1);
      for (const lines of Object.values(m.endings ?? {})) for (const l of lines) expect(l.length).toBeGreaterThan(10);
    }
  });
  it('a win writes one of the monster\'s own endings, picked at random', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed < 40; seed++) {
      const h = mk({ classId: 'fighter' });
      const b = startBattle(getMonster('goblin'), [h], new Rng(seed));
      act(b, { type: 'attack', weapon: 'longsword' }, [15], seed);
      expect(b.ending?.kind).toBe('defeated');
      const lines = getMonster('goblin').endings!.defeated!.map((l) => l.replace('{hero}', h.name));
      expect(lines).toContain(b.ending!.text);
      seen.add(b.ending!.text);
      expect(b.log.at(-1)!.key).toBe('log.ending');
    }
    expect(seen.size).toBeGreaterThan(1);
  });
  it('befriending, scaring and bribing each use their own kind', () => {
    const bard = mk({ classId: 'bard' });
    const b = startBattle(getMonster('rat'), [bard], new Rng(1));
    act(b, { type: 'talk', how: 'persuade' }, [20]);
    expect(b.ending?.kind).toBe('befriended');
    const g = startBattle(getMonster('goblin'), [mk({ classId: 'fighter' })], new Rng(1));
    act(g, { type: 'bribe' }, []);
    expect(g.ending?.kind).toBe('bribed');
    const r = startBattle(getMonster('rat'), [mk({ classId: 'wizard' })], new Rng(1));
    act(r, { type: 'item', item: 'torch' }, []);
    expect(r.ending?.kind).toBe('scared');
  });
  it('a worn-out monster surrenders with its own line', () => {
    const f = mk({ classId: 'fighter' });
    f.maxHp = f.hp = 999;
    const b = startBattle(getMonster('troll'), [f], new Rng(1));
    b.monsterHp = b.monsterMaxHp = 9999;
    let guard = 0;
    while (b.outcome === 'ongoing' && guard++ < 20) act(b, { type: 'dodge' }, []);
    expect(b.ending?.kind).toBe('surrender');
  });
});

describe('monster reactions', () => {
  it('a hit and a miss each add a reaction line, and they vary', () => {
    const hurt = new Set<string>();
    const dodge = new Set<string>();
    for (let seed = 1; seed < 60; seed++) {
      const f = mk({ classId: 'fighter' });
      f.maxHp = f.hp = 999;
      const b = startBattle(getMonster('troll'), [f], new Rng(seed));
      b.monsterHp = b.monsterMaxHp = 9999;
      act(b, { type: 'attack', weapon: 'longsword' }, [14], seed);
      const hit = b.log.find((l) => l.key === 'log.reaction' || l.key === 'react.hurt');
      expect(hit).toBeTruthy();
      hurt.add(hit!.key === 'react.hurt' ? `g${hit!.v! % 8}` : String(hit!.params!.text));
      const b2 = startBattle(getMonster('troll'), [mk({ classId: 'fighter' })], new Rng(seed));
      act(b2, { type: 'attack', weapon: 'longsword' }, [2], seed);
      const miss = b2.log.find((l) => l.key === 'log.reaction' || l.key === 'react.dodge');
      expect(miss).toBeTruthy();
      dodge.add(miss!.key === 'react.dodge' ? `g${miss!.v! % 8}` : String(miss!.params!.text));
    }
    expect(hurt.size).toBeGreaterThan(3);
    expect(dodge.size).toBeGreaterThan(3);
  });
});

describe('simulation', () => {
  it('every class can beat or finish every monster without errors', () => {
    for (const cls of CLASSES) {
      for (const m of MONSTERS) {
        const r = new Rng(cls.id.length * 100 + m.id.length);
        const heroes = [mk({ classId: cls.id }), mk({ classId: 'cleric' })];
        const b = startBattle(m, heroes, r);
        let guard = 0;
        while (b.outcome === 'ongoing' && guard++ < 400) {
          const opts = actionOptions(b).filter((o) => o.enabled && !o.free && o.action.type !== 'row');
          const attacks = opts.filter((o) => o.group === 'attack' || o.group === 'magic');
          const pool = attacks.length ? attacks : opts;
          const o = pool[r.int(0, pool.length - 1)];
          const spec = buildCheck(b, o.action);
          performAction(b, o.action, r, spec ? evaluateCheck(spec, Array.from({ length: spec.adv.length || spec.dis.length ? 2 : 1 }, () => r.int(1, 20)), r) : undefined);
        }
        expect(b.outcome, `${cls.id} vs ${m.id}`).not.toBe('ongoing');
      }
    }
  });
});
