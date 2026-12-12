import { has, setPackText, setScope } from '../i18n';
import { CONTENT, FRIEND_EFFECTS, buildContent, type Content } from './data';
import { EFFECT_ACTIONS, TRIGGERS, type Effect } from './effects';
import { PLUGINS } from './plugins';
import { SKILL_ABILITY } from './types';

export interface Report {
  packId: string;
  errors: string[];
  warnings: string[];
}

const KNOWN_FEATURES = ['secondWind', 'rage', 'sneakAttack', 'huntersMark', 'bardicInspiration'];
const KNOWN_MONSTER_TRAITS = ['fearsTorch', 'greedy', 'splits', 'fireKills', 'regen', 'armWrestle', 'befriend', 'enrage'];
const KNOWN_INTENTS = ['attack', 'charge', 'guard', 'breath'];
const KNOWN_ENDINGS = ['defeated', 'befriended', 'armWrestle', 'tricked', 'scared', 'bribed', 'fled', 'surrender', 'shared', 'together'];
const EVENT_EFFECTS = ['star', 'gold', 'courage', 'loot', 'clue'];
const KNOWN_EFFECTS = ['clue', 'loot', 'star', 'gold', 'hurt', 'back', 'fight'];
/** Content rules for young kids: no gore, no real-world dark themes. */
const FORBIDDEN = ['blood', 'gore', 'corpse', 'murder', 'drug', 'bleed', 'torture', 'suicide'];

function dupes(list: { id: string }[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const x of list) {
    if (seen.has(x.id)) out.push(x.id);
    seen.add(x.id);
  }
  return out;
}

/** Checks one pack's content. Errors break the game; warnings are things the design docs ask for that aren't there yet. */
export function validateContent(c: Content): Report {
  const errors: string[] = [];
  const warnings: string[] = [];
  const err = (m: string) => errors.push(m);
  const warn = (m: string) => warnings.push(m);
  const ids = (list: { id: string }[]) => new Set(list.map((x) => x.id));
  const species = ids(c.species), weapons = ids(c.weapons), armors = ids(c.armors), spells = ids(c.spells);
  const items = ids(c.items), monsters = ids(c.monsters), backgrounds = ids(c.backgrounds);

  // manifest
  const p = c.pack;
  if (!(p.chapters >= 1 && p.chapters <= 5)) err(`pack.json: chapters must be 1-5 (got ${p.chapters})`);
  if (p.chapters !== c.chapters.length) err(`pack.json says ${p.chapters} chapter(s) but ${c.chapters.length} chapter file(s) found`);
  if (!p.engine) err('pack.json: engine version range missing');
  if (p.levelCap < p.startLevel) err('pack.json: levelCap below startLevel');

  for (const [what, list] of [['species', c.species], ['class', c.classes], ['background', c.backgrounds], ['weapon', c.weapons], ['armor', c.armors], ['spell', c.spells], ['item', c.items], ['monster', c.monsters], ['relic', c.relics]] as const) {
    for (const d of dupes(list)) err(`duplicate ${what} id: ${d}`);
  }

  const checkEffects = (where: string, list: Effect[] | undefined) => {
    const seen = new Set<string>();
    for (const e of list ?? []) {
      if (seen.has(e.id)) err(`${where}: duplicate effect id "${e.id}"`);
      seen.add(e.id);
      if (!(TRIGGERS as readonly string[]).includes(e.on)) err(`${where}: effect "${e.id}" has unknown trigger "${e.on}"`);
      for (const a of e.do) {
        const kind = Object.keys(a)[0];
        if (!EFFECT_ACTIONS.includes(kind)) err(`${where}: effect "${e.id}" has unknown action "${kind}"`);
        if ('skill' in a && !(a.skill in SKILL_ABILITY)) err(`${where}: effect "${e.id}" gives unknown skill "${a.skill}"`);
        if ('log' in a && !has(a.log)) err(`${where}: effect "${e.id}" logs missing text "${a.log}"`);
        if ('adv' in a && !has(a.adv)) err(`${where}: effect "${e.id}" uses missing text "${a.adv}"`);
      }
      // A spent resource must be handed out by some 'rest' effect of the same owner.
      if (e.uses && !(list ?? []).some((r) => r.on === 'rest' && r.do.some((a) => 'resource' in a && a.resource.id === e.uses))) err(`${where}: effect "${e.id}" spends "${e.uses}" but nothing recharges it`);
    }
  };
  for (const s of c.species) checkEffects(`species ${s.id}`, s.effects);
  for (const m of c.monsters) checkEffects(`monster ${m.id}`, m.effects);
  for (const k of c.classes) for (const f of [...(k.feature ? [k.feature] : []), ...Object.values(k.unlocks ?? {}).flat()]) checkEffects(`class ${k.id} power ${f.id}`, f.effects);
  for (const r of c.relics) {
    checkEffects(`relic ${r.id}`, r.effects);
    if (!c.chapters.some((ch) => ch.id === r.chapter)) err(`relic ${r.id}: chapter "${r.chapter}" doesn't exist`);
    if (r.effects.some((e) => e.uses)) err(`relic ${r.id}: relics can't spend uses (nothing recharges them)`);
    for (const w of FORBIDDEN) if (`${r.name} ${r.desc}`.toLowerCase().includes(w)) err(`relic ${r.id}: text contains "${w}" (content rules)`);
  }
  for (const ch of c.chapters) if (c.relics.some((r) => r.chapter === ch.id) && !c.relics.some((r) => r.chapter === ch.id && r.from === 'boss')) warn(`chapter ${ch.id}: has relics but none comes from the boss`);
  for (const b of c.backgrounds) for (const sk of b.skills) if (!(sk in SKILL_ABILITY)) err(`background ${b.id}: unknown skill "${sk}"`);

  for (const k of c.classes) {
    for (const w of k.kit.weapons) if (!weapons.has(w)) err(`class ${k.id}: kit weapon "${w}" doesn't exist`);
    if (k.kit.armor && !armors.has(k.kit.armor)) err(`class ${k.id}: kit armor "${k.kit.armor}" doesn't exist`);
    for (const i of k.kit.items) if (!items.has(i)) err(`class ${k.id}: kit item "${i}" doesn't exist`);
    for (const s of [...k.spells, ...(k.cantrip ? [k.cantrip] : [])]) {
      if (!spells.has(s)) err(`class ${k.id}: spell "${s}" doesn't exist`);
      else if (!has(`spell.${s}`)) err(`missing UI text spell.${s}`);
    }
    if (k.feature && !KNOWN_FEATURES.includes(k.feature.id)) err(`class ${k.id}: unknown feature "${k.feature.id}"`);
    if (k.feature && !has(`feature.${k.feature.id}`) && !k.feature.passive) err(`missing UI text feature.${k.feature.id}`);
    for (const sk of k.skills) if (!(sk in SKILL_ABILITY)) err(`class ${k.id}: unknown skill "${sk}"`);
    if (k.slots > 0 && !k.spellAbility) err(`class ${k.id}: has spell slots but no spellAbility`);
  }

  for (const [id, fc] of Object.entries(c.pack.friendCards ?? {})) {
    if (!FRIEND_EFFECTS.includes(fc.effect)) err(`pack friend card "${id}": unknown effect "${fc.effect}"`);
  }
  for (const m of c.monsters) {
    for (const t of m.traits) if (!KNOWN_MONSTER_TRAITS.includes(t)) err(`monster ${m.id}: unknown trait "${t}"`);
    for (const w of m.weaknesses ?? []) {
      if (m.kind === 'minion' ? !w.minion : !w.elite?.length) err(`monster ${m.id}: weakness "${w.id}" has no effect for a ${m.kind}`);
      if (w.cost?.item && !c.items.some((i) => i.id === w.cost!.item)) err(`monster ${m.id}: weakness "${w.id}" needs unknown item "${w.cost.item}"`);
      for (const k of [`weak.${m.id}.${w.id}`, `weak.${m.id}.${w.id}.log`]) if (!has(k)) err(`monster ${m.id}: missing text ${k}`);
    }
    for (const i of m.intents ?? []) {
      if (!KNOWN_INTENTS.includes(i)) err(`monster ${m.id}: unknown intent "${i}"`);
      if (i === 'breath' && !m.breath) err(`monster ${m.id}: has a breath intent but no breath data`);
    }
    if (m.opening && !KNOWN_INTENTS.includes(m.opening)) err(`monster ${m.id}: unknown opening intent "${m.opening}"`);
    if (m.opening && !(m.intents ?? []).includes(m.opening)) err(`monster ${m.id}: opens after "${m.opening}" but never does it`);
    if (m.opening && !has(`opening.${m.id}`)) err(`monster ${m.id}: missing text opening.${m.id}`);
    if (m.burns && !has(`burn.${m.id}`)) err(`monster ${m.id}: missing text burn.${m.id}`);
    if ((m.opening || m.mimic) && m.kind === 'minion') err(`monster ${m.id}: opening/mimic only work for elites and bosses`);
    if (m.kind !== 'minion' && !m.intents?.length) warn(`monster ${m.id}: elite/boss without an intent pattern`);
    if (m.kind !== 'minion' && !m.rounds) err(`monster ${m.id}: elite/boss needs "rounds"`);
    if (!m.endings?.defeated?.length) err(`monster ${m.id}: needs at least one "defeated" ending`);
    for (const k of Object.keys(m.endings ?? {})) if (!KNOWN_ENDINGS.includes(k)) err(`monster ${m.id}: unknown ending kind "${k}"`);
    if (!m.reactions?.hurt?.length || !m.reactions?.dodge?.length) warn(`monster ${m.id}: no own hurt/dodge reactions (generic lines will be used)`);
    if (m.traits.includes('befriend') && !m.talk) err(`monster ${m.id}: can be befriended but can't talk`);
    const text = [m.desc, m.hint, ...Object.values(m.endings ?? {}).flat(), ...Object.values(m.reactions ?? {}).flat()].join(' ').toLowerCase();
    for (const w of FORBIDDEN) if (text.includes(w)) err(`monster ${m.id}: text contains "${w}" (content rules)`);
  }

  c.chapters.forEach((ch, n) => {
    const at = `chapter ${n + 1} (${ch.id})`;
    setScope(ch.id);
    if (!monsters.has(ch.boss)) err(`${at}: boss "${ch.boss}" doesn't exist`);
    else if (c.monsters.find((m) => m.id === ch.boss)!.kind !== 'boss') err(`${at}: "${ch.boss}" is not a boss`);
    if (!has(`chapter.${ch.id}.intro`)) err(`${at}: missing narration chapter.${ch.id}.intro`);
    if (!has(`appear.${ch.boss}`)) err(`${at}: missing narration appear.${ch.boss}`);
    for (const [zone, def] of Object.entries(ch.zones)) {
      for (const mid of def.monsters) {
        if (!monsters.has(mid)) err(`${at}: zone ${zone} uses unknown monster "${mid}"`);
        else if (!has(`appear.${mid}`)) err(`${at}: missing narration appear.${mid}`);
      }
      for (const s of ['sight', 'sound', 'smell']) if (!has(`room.${zone}.${s}`)) err(`${at}: missing narration room.${zone}.${s}`);
    }
    for (const l of ch.loot) {
      if (l.type === 'weapon' && !weapons.has(l.id)) err(`${at}: loot weapon "${l.id}" doesn't exist`);
      if (l.type === 'armor' && !armors.has(l.id)) err(`${at}: loot armor "${l.id}" doesn't exist`);
      if (l.type === 'item' && !items.has(l.id)) err(`${at}: loot item "${l.id}" doesn't exist`);
    }
    for (const room of ch.story) {
      for (const k of ['title', 'text']) if (!has(`story.${room.id}.${k}`)) err(`${at}: missing narration story.${room.id}.${k}`);
      if (room.puzzle) for (const k of ['solved', 'wrong', 'forced', 'forceFail']) if (!has(`story.${room.id}.${k}`)) err(`${at}: missing narration story.${room.id}.${k}`);
      for (const o of room.options) {
        for (const k of ['opt', 'win', 'fail']) if (!has(`story.${room.id}.${k}.${o.id}`)) err(`${at}: missing narration story.${room.id}.${k}.${o.id}`);
        if (o.skill && !(o.skill in SKILL_ABILITY)) err(`${at}: room ${room.id}: unknown skill "${o.skill}"`);
        if (o.item && !items.has(o.item)) err(`${at}: room ${room.id}: unknown item "${o.item}"`);
        if (!o.item && !(o.ability && o.dc)) err(`${at}: room ${room.id} option ${o.id}: needs ability+dc or an item`);
      }
      for (const e of [...room.success, ...room.fail]) {
        const [what, arg] = e.split(':');
        if (!KNOWN_EFFECTS.includes(what)) err(`${at}: room ${room.id}: unknown effect "${e}"`);
        if (what === 'fight' && !monsters.has(arg)) err(`${at}: room ${room.id}: fight with unknown monster "${arg}"`);
      }
    }
    for (const id of Object.keys(ch.resources ?? {})) for (const k of ['label', 'icon']) if (!has(`resource.${id}.${k}`)) err(`${at}: missing text resource.${id}.${k}`);
    for (const l of ch.loot) if (l.type === 'resource' && !has(`dlog.resourceFound.${l.id}`)) err(`${at}: missing text dlog.resourceFound.${l.id}`);
    for (const [id, def] of Object.entries(ch.resources ?? {})) if (def.carry && !has(`dlog.resourceCarried.${id}`)) err(`${at}: missing text dlog.resourceCarried.${id}`);
    for (const def of Object.values(ch.resources ?? {})) {
      for (const s of def.spells ?? []) {
        if (!spells.has(s)) err(`${at}: page spell "${s}" doesn't exist`);
        else if (!has(`page.${s}`)) err(`${at}: missing text page.${s}`);
      }
    }
    for (const [id, def] of Object.entries(ch.resources ?? {})) if (def.campfire && !has(`dlog.resourceCampfire.${id}`)) err(`${at}: missing text dlog.resourceCampfire.${id}`);
    for (const pl of ch.plugins ?? []) if (!PLUGINS[pl]) err(`${at}: unknown plugin "${pl}"`);
    if (ch.door) for (const k of ['title', 'text', 'solved', 'wrong', 'forced', 'forceFail']) if (!has(`story.codeDoor.${k}`)) err(`${at}: missing narration story.codeDoor.${k}`);
    if (ch.story.length < 5) warn(`${at}: only ${ch.story.length} story rooms (design asks for a pool of 5-6)`);
    if (!ch.story.some((r) => r.puzzle)) warn(`${at}: no puzzle room yet (design asks for at least 1 per chapter)`);
  });
  setScope('');

  // corridor event cards
  for (const d of dupes(c.events)) err(`duplicate event id: ${d}`);
  const chapterIds = new Set(c.chapters.map((x) => x.id));
  for (const ev of c.events) {
    const at = `event ${ev.id}`;
    if (ev.chapter && !chapterIds.has(ev.chapter)) err(`${at}: unknown chapter "${ev.chapter}"`);
    if (!has(`event.${ev.id}.text`)) err(`${at}: missing narration event.${ev.id}.text`);
    if (!ev.options.length || ev.options.length > 2) err(`${at}: needs one or two options`);
    for (const o of ev.options) {
      const roll = !!o.ability;
      if (roll && !o.dc) err(`${at} option ${o.id}: roll needs a dc`);
      if (o.skill && !(o.skill in SKILL_ABILITY)) err(`${at} option ${o.id}: unknown skill "${o.skill}"`);
      for (const k of roll ? ['opt', 'win', 'fail'] : ['opt', 'win']) if (!has(`event.${ev.id}.${k}.${o.id}`)) err(`${at}: missing narration event.${ev.id}.${k}.${o.id}`);
      for (const e of [...o.success, ...(o.fail ?? [])]) if (!EVENT_EFFECTS.includes(e.split(':')[0])) err(`${at} option ${o.id}: unknown effect "${e}"`);
    }
  }
  if (!c.events.length) warn('no corridor event cards yet (design asks for 15 general + 5 per chapter)');

  // a tiny sanity check that heroes can actually be made
  for (const k of c.classes) for (const s of species) if (!k.id || !s) err('empty id');
  if (!c.backgrounds.length || !backgrounds.size) err('no backgrounds');
  return { packId: p.id, errors, warnings };
}

export function validatePack(all: Record<string, unknown>, packId: string): Report {
  const content = buildContent(all, packId);
  // The pack's own wording counts when checking that every text exists.
  setPackText(content.text);
  try {
    return validateContent(content);
  } finally {
    setPackText(CONTENT.text);
  }
}
