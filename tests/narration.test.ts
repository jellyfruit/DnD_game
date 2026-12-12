import { describe, expect, it } from 'vitest';
import { CHAPTER_1, ZONES } from '../src/engine/dungeon';
import { TONES, has, setTone, t } from '../src/i18n';

describe('narration', () => {
  it('has every line a story room needs', () => {
    for (const room of CHAPTER_1.story) {
      for (const k of ['title', 'text']) expect(has(`story.${room.id}.${k}`), `${room.id}.${k}`).toBe(true);
      for (const o of room.options) {
        for (const k of ['opt', 'win', 'fail']) expect(has(`story.${room.id}.${k}.${o.id}`), `${room.id}.${k}.${o.id}`).toBe(true);
      }
    }
  });

  it('describes every zone and introduces every monster in the cave', () => {
    for (const zone of ZONES) {
      for (const sense of ['sight', 'sound', 'smell']) expect(has(`room.${zone}.${sense}`)).toBe(true);
      for (const m of CHAPTER_1.zones[zone].monsters) expect(has(`appear.${m}`), m).toBe(true);
    }
    expect(has(`appear.${CHAPTER_1.boss}`)).toBe(true);
  });

  it('changes voice with the tone setting and picks different lines', () => {
    const lines = TONES.map((tone) => {
      setTone(tone);
      return t('chapter.goblinCave.intro');
    });
    expect(new Set(lines).size).toBe(3);
    setTone('adventurous');
    expect(t('log.miss', { hero: 'A', monster: 'Rat' }, 0)).not.toBe(t('log.miss', { hero: 'A', monster: 'Rat' }, 1));
  });

  it('fills translated params like {dir} from dirKey', () => {
    expect(t('sense.mid', { dirKey: 'dir.N' })).toContain('north');
  });
});
