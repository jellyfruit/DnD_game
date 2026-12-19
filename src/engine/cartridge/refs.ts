import { INTENT_IDS, PUZZLE_TYPE_IDS, SKILL_IDS, TARGETING_IDS, TRAIT_IDS } from './knownIds';
import { RefCheck } from './refContext';
import { checkRoomMap } from './roomMapCheck';
import type { Cartridge, CartridgeError } from './types';

function checkManifest(c: Cartridge, f: string): CartridgeError[] {
  const r = new RefCheck(c, f);
  const m = c.manifest;
  r.text('title', m.title);
  if (m.map.width % 2 === 0)
    r.fail('map.width', `${m.map.width} is even. Use an odd width (7, 9, 11...).`);
  if (m.map.height % 2 === 0)
    r.fail('map.height', `${m.map.height} is even. Use an odd height (7, 9, 11...).`);
  m.victory.forEach((cond, i) => {
    r.condition(`victory[${i}]`, cond);
  });
  return r.errors;
}

function checkLabels(c: Cartridge, f: string): CartridgeError[] {
  const r = new RefCheck(c, f);
  const l = c.labels;
  l.stats.forEach((s, i) => {
    r.text(`stats[${i}].name`, s.name);
  });
  for (const k of ['health', 'energy', 'gold', 'stars'] as const) r.text(`${k}.name`, l[k].name);
  for (const k of ['nap', 'feast'] as const) r.text(`rest.${k}.name`, l.rest[k].name);
  l.puzzleSymbols?.forEach((s, i) => {
    r.text(`puzzleSymbols[${i}].name`, s.name);
  });
  for (const [id, d] of Object.entries(l.damageTypes)) r.text(`damageTypes.${id}.name`, d.name);
  return r.errors;
}

function checkRaces(c: Cartridge, f: string): CartridgeError[] {
  const r = new RefCheck(c, f);
  r.duplicates(
    'races',
    c.races.map((x) => x.id),
  );
  c.races.forEach((x, i) => {
    r.text(`races[${i}].name`, x.name);
    r.known(`races[${i}].trait.id`, x.trait.id, 'trait', TRAIT_IDS);
  });
  return r.errors;
}

function checkArchetypes(c: Cartridge, f: string): CartridgeError[] {
  const r = new RefCheck(c, f);
  r.duplicates(
    'archetypes',
    c.archetypes.map((x) => x.id),
  );
  c.archetypes.forEach((a, i) => {
    r.text(`archetypes[${i}].name`, a.name);
    r.known(`archetypes[${i}].skill.id`, a.skill.id, 'skill', SKILL_IDS);
    const sum = a.stats.reduce((x, y) => x + y, 0);
    if (sum !== 8)
      r.fail(`archetypes[${i}].stats`, `stats add up to ${sum}. They must add up to exactly 8.`);
    r.duplicates(
      `archetypes[${i}].moves`,
      (a.moves ?? []).map((m) => m.id),
    );
    a.moves?.forEach((m, j) => {
      r.text(`archetypes[${i}].moves[${j}].name`, m.name);
    });
    a.startingItems?.forEach((id, j) => {
      r.ref(`archetypes[${i}].startingItems[${j}]`, id, 'item', c.byId.items);
    });
  });
  return r.errors;
}

function checkItems(c: Cartridge, f: string): CartridgeError[] {
  const r = new RefCheck(c, f);
  r.duplicates(
    'items',
    c.items.map((x) => x.id),
  );
  c.items.forEach((it, i) => {
    r.text(`items[${i}].name`, it.name);
    if (it.kind === 'weapon' && it.weapon === undefined) {
      r.fail(
        `items[${i}].weapon`,
        `"${it.id}" is a weapon but has no "weapon" section (stat and damage). Add one.`,
      );
    }
    if (it.kind !== 'weapon' && it.weapon !== undefined) {
      r.fail(
        `items[${i}].weapon`,
        `"${it.id}" has a "weapon" section but its kind is "${it.kind}". Set kind to "weapon" or remove the section.`,
      );
    }
    if (it.kind === 'consumable' && it.use === undefined && it.reroll !== true) {
      r.fail(
        `items[${i}].use`,
        `"${it.id}" is a consumable but has no "use" effects. Add a list of effects.`,
      );
    }
    if (it.kind !== 'consumable' && it.use !== undefined) {
      r.fail(
        `items[${i}].use`,
        `"${it.id}" has "use" effects but its kind is "${it.kind}". Set kind to "consumable" or remove them.`,
      );
    }
    if (it.weapon?.damageType !== undefined) {
      r.damageType(`items[${i}].weapon.damageType`, it.weapon.damageType);
    }
    r.effects(`items[${i}].use`, it.use);
  });
  return r.errors;
}

function checkMonsters(c: Cartridge, f: string): CartridgeError[] {
  const r = new RefCheck(c, f);
  r.duplicates(
    'monsters',
    c.monsters.map((x) => x.id),
  );
  c.monsters.forEach((m, i) => {
    const p = `monsters[${i}]`;
    r.text(`${p}.name`, m.name);
    r.known(`${p}.targeting`, m.targeting, 'targeting rule', TARGETING_IDS);
    if (m.damageType !== undefined) r.damageType(`${p}.damageType`, m.damageType);
    m.immuneTo?.forEach((d, j) => {
      r.damageType(`${p}.immuneTo[${j}]`, d);
    });
    m.loot?.forEach((id, j) => {
      r.ref(`${p}.loot[${j}]`, id, 'item', c.byId.items);
    });
    m.telegraph.forEach((t, j) => {
      r.known(`${p}.telegraph[${j}].type`, t.type, 'intent', INTENT_IDS);
      r.text(`${p}.telegraph[${j}].text`, t.text);
      r.effects(`${p}.telegraph[${j}].effects`, t.effects);
    });
    r.effects(`${p}.onDefeat`, m.onDefeat);
    r.texts(`${p}.narration.intro`, m.narration.intro);
    r.text(`${p}.narration.defeat`, m.narration.defeat);
    r.texts(`${p}.narration.miss`, m.narration.miss);
    if (m.narration.pacified !== undefined) r.text(`${p}.narration.pacified`, m.narration.pacified);
    r.texts(`${p}.narration.pacifyFail`, m.narration.pacifyFail ?? []);
  });
  return r.errors;
}

function checkTiles(c: Cartridge, f: string): CartridgeError[] {
  const r = new RefCheck(c, f);
  r.duplicates(
    'shapes',
    c.tiles.shapes.map((x) => x.id),
  );
  c.tiles.shapes.forEach((s, i) => {
    if (s.id === 'camp')
      r.fail(`shapes[${i}].id`, `"camp" is reserved for camp tiles. Choose another shape id.`);
  });
  r.duplicates(
    'story',
    c.tiles.story.map((x) => x.id),
  );
  c.tiles.story.forEach((s, i) => {
    r.ref(`story[${i}].encounter`, s.encounter, 'encounter', c.byId.encounters);
  });
  return r.errors;
}

const REF_TABLE = {
  minion: ['monster', 'monsters'],
  elite: ['monster', 'monsters'],
  boss: ['monster', 'monsters'],
  event: ['event', 'events'],
  treasure: ['event', 'events'],
  puzzle: ['puzzle', 'puzzles'],
} as const;

function checkEncounters(c: Cartridge, f: string): CartridgeError[] {
  const r = new RefCheck(c, f);
  r.duplicates(
    'encounters',
    c.encounters.map((x) => x.id),
  );
  c.encounters.forEach((e, i) => {
    const p = `encounters[${i}]`;
    r.texts(`${p}.narration`, e.narration);
    if (e.kind === 'empty') {
      if (e.ref !== undefined)
        r.fail(`${p}.ref`, `"${e.ref}" is not allowed on an "empty" encounter. Remove "ref".`);
      return;
    }
    const [noun, table] = REF_TABLE[e.kind];
    if (e.ref === undefined) {
      r.fail(`${p}.ref`, `a "${e.kind}" encounter needs a "ref" naming a ${noun}. Add one.`);
    } else {
      r.ref(`${p}.ref`, e.ref, noun, c.byId[table]);
      if (noun === 'monster') {
        const tier = c.byId.monsters[e.ref]?.tier;
        if (tier !== undefined && tier !== e.kind)
          r.fail(
            `${p}.kind`,
            `"${e.kind}" encounter points to "${e.ref}", whose tier is "${tier}". Make them match.`,
          );
      }
    }
  });
  return r.errors;
}

function checkEvents(c: Cartridge, f: string): CartridgeError[] {
  const r = new RefCheck(c, f);
  r.duplicates(
    'events',
    c.events.map((x) => x.id),
  );
  c.events.forEach((e, i) => {
    const p = `events[${i}]`;
    r.texts(`${p}.narration`, e.narration);
    if (e.condition) r.condition(`${p}.condition`, e.condition);
    r.effects(`${p}.effects`, e.effects);
    r.effects(`${p}.check.onSuccess`, e.check?.onSuccess);
    r.effects(`${p}.check.onFail`, e.check?.onFail);
    r.effects(`${p}.check.onCrit`, e.check?.onCrit);
    r.texts(`${p}.check.failNarration`, e.check?.failNarration ?? []);
  });
  return r.errors;
}

function checkPuzzles(c: Cartridge, f: string): CartridgeError[] {
  const r = new RefCheck(c, f);
  r.duplicates(
    'puzzles',
    c.puzzles.map((x) => x.id),
  );
  c.puzzles.forEach((x, i) => {
    const p = `puzzles[${i}]`;
    r.known(`${p}.type`, x.type, 'puzzle type', PUZZLE_TYPE_IDS);
    r.texts(`${p}.narration`, x.narration);
    r.effects(`${p}.onSolve`, x.onSolve);
    r.effects(`${p}.onFail`, x.onFail);
  });
  return r.errors;
}

export function checkReferences(c: Cartridge): CartridgeError[] {
  const f = c.manifest.files;
  return [
    ...checkManifest(c, 'manifest.json'),
    ...checkLabels(c, f.labels),
    ...checkRaces(c, f.races),
    ...checkArchetypes(c, f.archetypes),
    ...checkItems(c, f.items),
    ...checkMonsters(c, f.monsters),
    ...checkTiles(c, f.tiles),
    ...checkEncounters(c, f.encounters),
    ...checkEvents(c, f.events),
    ...checkPuzzles(c, f.puzzles),
    ...checkRoomMap(c, f.map ?? 'map.json'),
  ];
}
