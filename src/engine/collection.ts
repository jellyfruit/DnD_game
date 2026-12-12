import type { Campaign } from './campaign';
import { isFinished } from './campaign';
import { CONTENT } from './data';
import type { Library } from './library';

export interface Badge {
  id: string;
  emoji: string;
  earned: boolean;
}

const friendsMade = (c: Campaign): string[] => Object.keys(c.flags).filter((k) => k.startsWith('friend:') && c.flags[k]).map((k) => k.slice(7));

/** Badges the party has earned so far (computed from the save, so there is nothing extra to store). */
export function badgesOf(c: Campaign, lib: Library): Badge[] {
  const friends = new Set([...friendsMade(c), ...lib.friends]);
  return [
    { id: 'firstLight', emoji: '🌅', earned: c.chapter >= 2 },
    { id: 'friendMaker', emoji: '🤝', earned: friends.size >= 2 },
    { id: 'dragonFriend', emoji: '🐲', earned: friends.has('babyDragon') },
    { id: 'monsterScholar', emoji: '📖', earned: new Set([...lib.monsters, ...c.collection]).size >= 12 },
    { id: 'relicHunter', emoji: '💎', earned: new Set([...lib.relics, ...c.relics]).size >= 5 },
    { id: 'lanternKeeper', emoji: '🏮', earned: isFinished(c) },
  ];
}

/** Friends the pack knows about (cards), and which of them the party has met. */
export function friendList(c: Campaign, lib: Library): { id: string; name: string; emoji: string; met: boolean }[] {
  const met = new Set([...friendsMade(c), ...lib.friends]);
  return Object.entries(CONTENT.pack.friendCards ?? {}).map(([id, f]) => ({ id, name: f.name, emoji: f.emoji, met: met.has(id) }));
}

/** Monsters met (this campaign or any before). */
export const metMonsters = (c: Campaign, lib: Library): Set<string> => new Set([...lib.monsters, ...c.collection]);

/** Relics found (this campaign or any before). */
export const foundRelics = (c: Campaign, lib: Library): Set<string> => new Set([...lib.relics, ...c.relics]);

/** 0 = met, 1 = known (beaten or befriended once), 2 = mastered (three times). */
export const mastery = (c: Campaign, monsterId: string): 0 | 1 | 2 => ((c.wins?.[monsterId] ?? 0) >= 3 ? 2 : (c.wins?.[monsterId] ?? 0) >= 1 ? 1 : 0);

/** Practice monsters of a chapter: its small and big monsters, each once. */
export function chapterMonsters(chapterIndex: number): string[] {
  const ch = CONTENT.chapters[chapterIndex];
  if (!ch) return [];
  const ids = new Set<string>();
  for (const z of Object.values(ch.zones)) for (const m of z.monsters) ids.add(m);
  return [...ids].filter((id) => {
    const m = CONTENT.monsters.find((x) => x.id === id);
    return m && (m.kind === 'minion' || m.kind === 'elite');
  });
}
