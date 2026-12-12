import {
  actionOptions,
  buildCheck,
  currentHero,
  performAction,
  rerollSources,
  spendReroll,
  startBattle,
  type BattleOptions,
  isShielded,
  pageSpellsOf,
  type Action,
  type ActionGroup,
  type ActionOption,
  type Battle,
  pendingDamage,
  type DamageRoll,
  type Intent,
  type RerollSource,
} from '../engine/combat';
import { BACKGROUNDS, CLASSES, CONTENT, DEFAULT_PACK, listPacks, usePack, SPECIES, WEAPONS, getClass, getMonster, getSpecies } from '../engine/data';
import { introduceRuleCard, reminderCard, rulesTier, usesInitiative, initiativeBonus, MONSTER_INIT_BONUS, type RuleCard } from '../engine/rules';
import { MONSTER_SLOT } from '../engine/combat';
import { backupSave, equipRelic, recordWin, unequipRelic, buy, campLevelUps, deleteSave, exportProblem, exportSave, listBackups, listProblemSaves, restoreBackup, finishChapter, importSave, isFinished, listSaves, loadGame, newCampaign, saveGame, sell, shopItems, type Campaign } from '../engine/campaign';
import type { LevelUpResult } from '../engine/character';
import { d20Count, evaluateCheck, rollD20, rollKind, type CheckResult, type CheckSpec } from '../engine/dice';
import { awardStar, courageOf, earnCourage, giveCourage, spendCourage, createHero, isUp, rest, slotsUsedByGear, MAX_WEAPONS } from '../engine/character';
import { pickName } from '../engine/names';
import { quizChoices } from '../engine/quiz';
import { Rng } from '../engine/rng';
import type { DiceMode, Difficulty, Hero, LogEvent, MathMode } from '../engine/types';
import { TONES, getTone, setScope, setTier, setTone, t, type Tone } from '../i18n';
import { bonusDieHtml, colorNames, dieHtml, esc, heroColor, hearts, turnStrip } from './html';
import { applyBeat, buildBeats, diceShowHtml, liveView, sdie, slideBars, stageHtml, viewBefore, type Beat, type Cue, type DiceShow, type View } from './stage';
import { buzz, isMuted, setMuted, sfx } from './sound';
import { characterSheet, sheetBody } from './sheet';
import { bookView, campMain, shopView, trainingView, unboxOverlay, type BookPage, type CampUi, type CampView, type HeroTab } from './camp';
import { addToLibrary, loadLibrary } from '../engine/library';
import { dungeonScreen, introOverlay } from './dungeonView';
import {
  chapterOf,
  createDungeon,
  endTurn,
  helpUp,
  leaveDungeon,
  lootChoices,
  move,
  moveTargets,
  resolveFight,
  resolveStory,
  resolveTrap,
  skipStory,
  storyCheck,
  puzzleAction,
  puzzleForceCheck,
  puzzleForceResolve,
  puzzleSkip,
  takeLoot,
  trapCheck,
  canSearch,
  chestCheck,
  currentHero as dungeonHero,
  resolveChest,
  eventCheck,
  resolveEvent,
  searchCheck,
  resolveSearch,
  usePotion,
  type Dir,
  type Dungeon,
} from '../engine/dungeon';

// ---------------------------------------------------------------- state

interface HeroDraft {
  name: string;
  speciesId: string;
  classId: string;
  backgroundId: string;
  extraWeaponId: string;
  difficulty: Difficulty;
  mathMode: MathMode;
}

interface RollState {
  /** Who is rolling (gets the stars, uses the rerolls). */
  hero: Hero;
  spec: CheckSpec;
  /** What to do with the final result. */
  onDone: (result: CheckResult) => void;
  phase: 'ready' | 'rolling' | 'enter' | 'lucky' | 'quiz' | 'result';
  entered: (number | null)[];
  /** Halfling Lucky already used on this roll. */
  luckyUsed?: boolean;
  gotInspiration?: boolean;
  result?: CheckResult;
  choices?: number[];
  answer?: number;
}

interface State {
  screen: 'title' | 'packs' | 'setup' | 'arena' | 'battle' | 'dungeon' | 'camp';
  campaign: Campaign | null;
  /** Level-ups just earned at camp, shown once. */
  campUps: { hero: Hero; result: LevelUpResult }[];
  /** The cave being explored; fights from it return here. */
  dungeon: Dungeon | null;
  drafts: HeroDraft[];
  diceMode: DiceMode;
  party: Hero[];
  battle: Battle | null;
  roll: RollState | null;
  /** A fight being played back, one beat at a time. */
  play: Play | null;
  /** The child is rolling the damage dice for a hit. */
  dmg: DmgState | null;
  logOpen: boolean;
  /** Does the story go on by a tap on Next, or by itself? */
  pace: 'tap' | 'auto';
  reduceMotion: boolean;
  picking: ActionOption | null;
  showHint: boolean;
  /** Title screen: which save slot is asking "really delete?", and the name typed for the next campaign. */
  confirmDelete: string | null;
  campaignName: string;
  titleMsg: string | null;
  seen: Set<string>;
  flash: string | null;
  /** Hero id whose character sheet is open. */
  sheet: string | null;
  /** Which hero tab is open in the party builder. */
  editing: number;
  /** The cave's opening narration is showing. */
  dIntro: boolean;
  /** Setting: heroes act as a team (tier-1 turns) even in tier-2 boss fights. */
  teamTurns: boolean;
  /** A new rule card just earned at camp. */
  campCard: RuleCard | null;
  /** Physical dice: typing in initiative rolls before an elite or boss fight begins. */
  /** Camp: which page, which hero is open, which tab; the collection book page; the training grounds page. */
  campView: CampView;
  campSel: string | null;
  campTab: HeroTab;
  bookPage: BookPage;
  unboxOpen: boolean;
  /** Battle panel: the "More…" row and the "Talk or trick" menu are open. */
  more: boolean;
  talkOpen: boolean;
  trainChapter: number;
  trainMonster: string | null;
  initEntry: { monsterId: string; heroes: Hero[]; opts: BattleOptions; entered: Record<string, string> } | null;
}

const rng = new Rng();
const DEFAULT_DRAFTS: HeroDraft[] = [
  { name: '', speciesId: 'human', classId: 'fighter', backgroundId: 'soldier', extraWeaponId: '', difficulty: 'story', mathMode: 'quiz' },
];

const state: State = {
  screen: 'title',
  campaign: null,
  campUps: [],
  dungeon: null,
  drafts: DEFAULT_DRAFTS.map((d) => ({ ...d })),
  diceMode: 'virtual',
  party: [],
  battle: null,
  roll: null,
  play: null,
  dmg: null,
  logOpen: false,
  pace: localStorage.getItem('dd.pace') === 'auto' ? 'auto' : 'tap',
  reduceMotion: typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches,
  picking: null,
  showHint: false,
  confirmDelete: null,
  campaignName: '',
  titleMsg: null,
  seen: new Set(),
  flash: null,
  sheet: null,
  editing: 0,
  dIntro: false,
  teamTurns: localStorage.getItem('dd.teamTurns') === '1',
  campCard: null,
  campView: 'camp',
  campSel: null,
  campTab: 'pack',
  bookPage: 'monsters',
  unboxOpen: false,
  more: false,
  talkOpen: false,
  trainChapter: 0,
  trainMonster: null,
  initEntry: null,
};

const savedTone = localStorage.getItem('dd.tone') as Tone | null;
if (savedTone && TONES.includes(savedTone)) setTone(savedTone);

let root: HTMLElement;

export function mount(el: HTMLElement): void {
  root = el;
  // Dev server only: lets tests and debugging poke at the game state from the browser console.
  if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__dd = {
    state,
    render,
    /** Dev only: jump straight into a practice fight. */
    fight: (id: string, opts: BattleOptions = {}) => {
      const copies = state.party.map((h) => {
        const c = structuredClone(h);
        rest(c);
        return c;
      });
      beginBattle(id, copies, opts);
      render();
    },
  };
  root.addEventListener('click', onClick);
  root.addEventListener('change', onChange);
  root.addEventListener('input', onInput);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.sheet) {
      state.sheet = null;
      render();
      return;
    }
    const dir = ({ ArrowUp: 'N', ArrowRight: 'E', ArrowDown: 'S', ArrowLeft: 'W' } as Record<string, Dir>)[e.key];
    const d = state.dungeon;
    if (dir && state.screen === 'dungeon' && d && !state.roll && !state.sheet && !state.dIntro && moveTargets(d).some((m) => m.dir === dir)) {
      e.preventDefault();
      move(d, dir, rng);
      render();
    }
  });
  render();
}

/** Start a fight. Tier 2 elite and boss fights roll initiative first (physical dice players type their d20s in). */
function beginBattle(monsterId: string, heroes: Hero[], opts: BattleOptions): void {
  const m = getMonster(monsterId);
  if (usesInitiative(heroes, m.kind, state.teamTurns)) {
    if (state.diceMode === 'physical') {
      state.initEntry = { monsterId, heroes, opts, entered: {} };
      return;
    }
    opts = { ...opts, initiative: true };
  }
  enterBattle(monsterId, heroes, opts);
}

function enterBattle(monsterId: string, heroes: Hero[], opts: BattleOptions, auto = false): void {
  state.battle = startBattle(getMonster(monsterId), heroes, rng, auto || opts.initRolls ? { ...opts, initiative: true } : opts);
  state.showHint = false;
  state.screen = 'battle';
  stopPlay();
  state.logOpen = false;
  // A monster that goes first (initiative) acts before anyone chooses: show that, but skip the plain "appears" line.
  const b = state.battle;
  const beats = buildBeats(b.events);
  if (beats.some((x) => x.ev)) startPlay(b, 0, viewBefore(b, 0, -1, null, true));
}

function initOverlay(e: NonNullable<State['initEntry']>): string {
  const m = getMonster(e.monsterId);
  const rows = [...e.heroes.filter(isUp).map((h) => ({ id: h.id, label: `${getSpecies(h.speciesId).emoji} ${esc(h.name)} (${initiativeBonus(h) >= 0 ? '+' : ''}${initiativeBonus(h)})` })), { id: MONSTER_SLOT, label: `${m.emoji} ${m.name} (+${MONSTER_INIT_BONUS[m.kind === 'boss' ? 'boss' : 'elite']})` }];
  return `<div class="overlay"><div class="dialog roll-dialog">
    <h2>${t('battle.initiative.title')}</h2>
    <p>${t('battle.initiative.enter')}</p>
    <div class="enter-row">${rows.map((r) => `<label>${r.label} <input class="init-input d20-input" type="number" min="1" max="20" inputmode="numeric" data-id="${r.id}" value="${e.entered[r.id] ?? ''}"></label>`).join('')}</div>
    <button class="btn big primary" data-act="init-done">OK</button>
    <button class="btn small ghost" data-act="init-auto">🎲 ${t('battle.initiative.auto')}</button>
  </div></div>`;
}

/** The rule card to remind the party of as the chapter opens. */
function introCard(): string {
  const c = state.campaign;
  const card = c ? reminderCard(c.flags, c.chapter) : null;
  return card ? ruleCardHtml(card, 'remind') : '';
}

function ruleCardHtml(card: RuleCard, kind: 'new' | 'remind'): string {
  return `<div class="rule-card ${kind}">
    <div class="rc-tag">${t(kind === 'new' ? 'rulecard.new' : 'rulecard.remind')}</div>
    <div class="rc-icon">${t(`rulecard.${card.id}.icon`)}</div>
    <h3>${t(`rulecard.${card.id}.title`)}</h3>
    <p class="rc-rule read-aloud">${t(`rulecard.${card.id}.rule`)}</p>
    <p class="rc-example">💡 ${t(`rulecard.${card.id}.example`)}</p>
  </div>`;
}

function sheetOverlay(): string {
  const hero = state.sheet ? (state.battle?.heroes ?? state.party).find((h) => h.id === state.sheet) : undefined;
  return hero ? characterSheet(hero, state.screen !== 'battle') : '';
}

// ---------------------------------------------------------------- rendering

function render(): void {
  setTier(rulesTier(state.dungeon?.heroes ?? state.campaign?.party ?? state.party));
  setScope(state.dungeon?.chapter.id ?? (state.campaign && !isFinished(state.campaign) ? (chapterOf(state.campaign.chapter)?.id ?? '') : ''));
  switch (state.screen) {
    case 'title':
      root.innerHTML = titleScreen();
      break;
    case 'packs':
      root.innerHTML = packsScreen();
      break;
    case 'setup':
      root.innerHTML = setupScreen();
      break;
    case 'arena':
      root.innerHTML = arenaScreen();
      break;
    case 'battle':
      root.innerHTML = battleScreen();
      break;
    case 'dungeon':
      root.innerHTML = dungeonScreen(state.dungeon!, (state.dIntro ? introOverlay(state.dungeon!, introCard()) : '') + (state.roll ? rollOverlay(state.roll) : '') + sheetOverlay(), !!state.roll);
      break;
    case 'camp':
      root.innerHTML = campScreen();
      break;
  }
  if (state.initEntry) root.insertAdjacentHTML('beforeend', initOverlay(state.initEntry));
  if (state.screen === 'battle') slideBars(root);
  autosave();
  scheduleVictoryClose();
}

let victoryTimer = 0;
/** A small monster's victory screen goes away by itself after a moment. */
function scheduleVictoryClose(): void {
  window.clearTimeout(victoryTimer);
  const b = state.battle;
  if (state.screen !== 'battle' || !b || !isShortVictory(b)) return;
  victoryTimer = window.setTimeout(() => {
    if (state.screen === 'battle' && state.battle === b && isShortVictory(b)) {
      backFromFight();
      render();
    }
  }, 2400);
}

function backFromFight(): void {
  resolveFight(state.dungeon!, state.battle!);
  state.battle = null;
  state.screen = 'dungeon';
}

/** Save at calm moments only (not mid-battle or mid-roll), so a reload never lands in a half-finished fight. */
function autosave(): void {
  const c = state.campaign;
  if (!c || state.battle || state.roll || state.play || state.dmg || state.screen === 'title' || state.screen === 'setup') return;
  try {
    saveGame(localStorage, c, state.screen === 'dungeon' ? state.dungeon : null, rng);
  } catch {
    // Storage full or blocked: the game still works, it just won't be remembered.
  }
}

/** Switch to an adventure pack and start a fresh party builder with that pack's own species and classes. */
function startSetup(packId: string): void {
  usePack(packId);
  state.drafts = [{ name: '', speciesId: SPECIES[0].id, classId: CLASSES[0].id, backgroundId: BACKGROUNDS[0].id, extraWeaponId: '', difficulty: 'story', mathMode: 'quiz' }];
  state.editing = 0;
  state.screen = 'setup';
}

function packsScreen(): string {
  const cards = listPacks()
    .map((p) => `<button class="pack-card" data-act="pick-pack" data-v="${esc(p.id)}">
      <b>${esc(p.name)}</b>
      <span class="muted">${esc(p.genre)} · ${p.chapters} ${p.chapters === 1 ? 'chapter' : 'chapters'}${p.chaptersPlanned && p.chaptersPlanned > p.chapters ? ` (of ${p.chaptersPlanned} planned)` : ''}</span>
    </button>`)
    .join('');
  return `<main class="title-screen"><h1>${t('packs.title')}</h1><div class="pack-list">${cards}</div>
    <button class="btn ghost" data-act="to-title-keep">${t('arena.back')}</button></main>`;
}

function titleScreen(): string {
  const saves = listSaves(localStorage);
  const rows = saves
    .map((x) => {
      const done = x.chapters > 0 && x.chapter > x.chapters;
      const when = new Date(x.savedAt).toLocaleString();
      const confirming = state.confirmDelete === x.id;
      return `<div class="slot ${confirming ? 'confirm' : ''}">
        <div class="slot-info"><b>${esc(x.name)}</b>
          <span class="muted">${esc(x.packName)} · ${done ? t('app.slot.done') : t('app.slot.chapter', { n: x.chapter })}</span>
          <span class="muted">${x.party.map(esc).join(', ')} · ${esc(when)}</span></div>
        <div class="slot-actions">
          ${confirming
            ? `<span>${t('app.slot.sure')}</span><button class="btn small danger" data-act="slot-delete-yes" data-v="${esc(x.id)}">${t('app.slot.yes')}</button><button class="btn small ghost" data-act="slot-delete-no">${t('app.slot.no')}</button>`
            : `<button class="btn primary" data-act="continue" data-v="${esc(x.id)}">▶ ${t('app.slot.play')}</button>
               <button class="btn small ghost" data-act="slot-export" data-v="${esc(x.id)}" title="${t('app.slot.export')}">💾</button>
               <button class="btn small ghost" data-act="slot-delete" data-v="${esc(x.id)}" title="${t('app.slot.delete')}">🗑️</button>`}
        </div></div>`;
    })
    .join('');
  const problems = listProblemSaves(localStorage)
    .map((x) => {
      const backs = x.id ? listBackups(localStorage, x.id) : [];
      return `<div class="slot"><div class="slot-info"><b>${esc(x.id || '?')}</b>
        <span class="muted">${t(x.problem === 'newer' ? 'app.slot.problemNewer' : 'app.slot.problemOther')}</span></div>
        <div class="slot-actions">
          <button class="btn small ghost" data-act="problem-export" data-v="${esc(x.key)}" title="${t('app.slot.export')}">💾</button>
          ${backs[0] ? `<button class="btn small" data-act="backup-restore" data-v="${esc(backs[0].key)}">${t('app.slot.restore', { n: backs[0].chapter - 1 })}</button>` : ''}
        </div></div>`;
    })
    .join('');
  return `
  <main class="title-screen">
    <div class="title-art">🐉 🎲 🗡️</div>
    <h1>${t('app.title')}</h1>
    <p class="subtitle">${t('app.subtitle')}</p>
    ${problems ? `<section class="slots"><p class="info">${t('app.slot.problem')}</p>${problems}</section>` : ''}
    ${saves.length ? `<section class="slots"><h3>${t('app.slot.title')}</h3>${rows}</section>` : ''}
    <button class="btn big ${saves.length ? '' : 'primary'}" data-act="new-campaign">${t(saves.length ? 'app.new' : 'app.start')}</button>
    <label class="btn small ghost import">📂 ${t('app.slot.import')}<input type="file" accept=".json,application/json" data-field="import" hidden></label>
    ${state.titleMsg ? `<p class="info">${esc(state.titleMsg)}</p>` : ''}
    <p class="tiny muted">${t('app.prototype')}</p>
  </main>`;
}

// ---- setup

function setupScreen(): string {
  const i = Math.min(state.editing, state.drafts.length - 1);
  const d = state.drafts[i];
  const tabs = state.drafts
    .map((x, n) => {
      const r = getSpecies(x.speciesId);
      const c = getClass(x.classId);
      return `<button class="hero-tab ${n === i ? 'on' : ''}" data-act="edit-hero" data-i="${n}">${r.emoji}${c.emoji} <span data-tab-name="${n}">${esc(x.name) || t('setup.hero', { n: n + 1 })}</span></button>`;
    })
    .join('');
  return `
  <main class="setup">
    <h1>${t('setup.title')}</h1>
    <nav class="hero-tabs">
      ${tabs}
      ${state.drafts.length < 4 ? `<button class="hero-tab add" data-act="add-hero">${t('setup.addHero')}</button>` : ''}
    </nav>
    <div class="sheet-card">${draftSheet(d, i)}</div>
    <section class="panel player-settings">
      <h3>${t('setup.playerSettings', { hero: esc(d.name) || t('setup.hero', { n: i + 1 }) })}</h3>
      <div class="row">
        <label class="field">${t('setup.difficulty')}
          <select data-field="difficulty" data-i="${i}">
            ${(['story', 'standard', 'hero'] as Difficulty[]).map((v) => `<option value="${v}" ${d.difficulty === v ? 'selected' : ''}>${t(`difficulty.${v}`)}</option>`).join('')}
          </select>
        </label>
        <label class="field">${t('setup.math')}
          <select data-field="mathMode" data-i="${i}">
            ${(['quiz', 'show'] as MathMode[]).map((v) => `<option value="${v}" ${d.mathMode === v ? 'selected' : ''}>${t(`math.${v}`)}</option>`).join('')}
          </select>
        </label>
      </div>
      <div class="row">
        <button class="btn small" data-act="random-hero" data-i="${i}">🎲 ${t('setup.randomHero')}</button>
        <button class="btn small" data-act="random-party">🎲 ${t('setup.randomParty')}</button>
        ${state.drafts.length > 1 ? `<button class="btn small ghost" data-act="remove-hero" data-i="${i}">🗑️ ${t('setup.remove')}</button>` : ''}
      </div>
    </section>
    <section class="panel">
      <h3>${t('setup.tone')}</h3>
      <div class="chips">
        ${TONES.map((m) => `<button class="chip ${getTone() === m ? 'on' : ''}" data-act="tone" data-v="${m}">${t(`tone.${m}`)}</button>`).join('')}
      </div>
      <p class="tiny muted">${t('tone.help')}</p>
    </section>
    <section class="panel">
      <h3>${t('setup.diceMode')}</h3>
      <div class="chips">
        ${(['virtual', 'physical'] as DiceMode[])
          .map((m) => `<button class="chip ${state.diceMode === m ? 'on' : ''}" data-act="dice-mode" data-v="${m}">${t(`dice.${m}`)}</button>`)
          .join('')}
      </div>
    </section>
    <section class="panel">
      <h3>${t('setup.turnMode')}</h3>
      <div class="chips">
        <button class="chip ${state.teamTurns ? '' : 'on'}" data-act="team-turns" data-v="0">${t('setup.turnMode.initiative')}</button>
        <button class="chip ${state.teamTurns ? 'on' : ''}" data-act="team-turns" data-v="1">${t('setup.turnMode.team')}</button>
      </div>
      <p class="tiny muted">${t('setup.turnMode.help')}</p>
    </section>
    <section class="panel">
      <h3>${t('setup.pace')}</h3>
      <div class="chips">
        <button class="chip ${state.pace === 'tap' ? 'on' : ''}" data-act="set-pace" data-v="tap">${t('setup.pace.tap')}</button>
        <button class="chip ${state.pace === 'auto' ? 'on' : ''}" data-act="set-pace" data-v="auto">${t('setup.pace.auto')}</button>
      </div>
      <p class="tiny muted">${t('setup.pace.help')}</p>
    </section>
    <section class="panel">
      <h3>${t('setup.campaignName')}</h3>
      <input class="name-input" type="text" maxlength="24" data-field="campaignName" value="${esc(state.campaignName)}" placeholder="${t('setup.campaignNamePlaceholder')}" aria-label="${t('setup.campaignName')}">
    </section>
    <button class="btn big primary" data-act="start-party">${t('setup.go')}</button>
  </main>`;
}

/** The hero being built, shown as a live character sheet with pickers in place. */
function draftSheet(d: HeroDraft, i: number): string {
  const preview = createHero({ ...d, extraWeaponId: d.extraWeaponId || undefined });
  const cls = getClass(d.classId);
  const free = slotsUsedByGear(preview) < MAX_WEAPONS;
  const weaponOpts = WEAPONS.filter((w) => !cls.kit.weapons.includes(w.id))
    .map((w) => `<option value="${w.id}" ${d.extraWeaponId === w.id ? 'selected' : ''}>${w.emoji} ${w.name} (${w.dice})</option>`)
    .join('');
  const picker = (label: string, act: string, list: { id: string; emoji: string; name: string }[], current: string) => `
    <div class="picker">
      <div class="frame-label">${label}</div>
      <div class="chips">
        ${list.map((x) => `<button class="chip ${current === x.id ? 'on' : ''}" data-act="${act}" data-i="${i}" data-v="${x.id}">${x.emoji} ${x.name}</button>`).join('')}
      </div>
    </div>`;
  return sheetBody(preview, {
    portrait:
      picker(t('setup.race'), 'pick-species', SPECIES, d.speciesId) +
      picker(t('setup.class'), 'pick-class', CLASSES, d.classId) +
      picker(t('setup.background'), 'pick-bg', BACKGROUNDS, d.backgroundId),
    name: `<input class="name-input" type="text" maxlength="16" data-field="name" data-i="${i}" value="${esc(d.name)}" placeholder="${t('setup.namePlaceholder')}" aria-label="${t('setup.name')}">`,
    weapons: free
      ? `<label class="weapon-pick">${t('setup.extraWeapon')}
        <select data-field="extraWeaponId" data-i="${i}">
          <option value="">${t('setup.none')}</option>${weaponOpts}
        </select>
      </label>`
      : '',
  });
}

// ---- arena

function campUi(): CampUi {
  const c = state.campaign!;
  return {
    campaign: c,
    view: state.campView,
    selected: state.campSel,
    tab: state.campTab,
    bookPage: state.bookPage,
    ups: state.campUps,
    cardHtml: state.campCard ? ruleCardHtml(state.campCard, 'new') : '',
    flash: state.flash,
    library: loadLibrary(localStorage),
    unboxOpen: state.unboxOpen,
    trainChapter: state.trainChapter,
    trainMonster: state.trainMonster,
  };
}

/** Everything found so far goes into the permanent collection (shared by all campaigns on this computer). */
function syncLibrary(): void {
  const c = state.campaign;
  if (!c) return;
  try {
    addToLibrary(localStorage, {
      monsters: [...state.seen],
      relics: c.relics,
      friends: Object.keys(c.flags).filter((k) => k.startsWith('friend:') && c.flags[k]).map((k) => k.slice(7)),
    });
  } catch {
    // Storage full: the campaign save still has everything.
  }
}

function campScreen(): string {
  syncLibrary();
  const ui = campUi();
  const body = ui.view === 'shop' ? shopView(ui) : ui.view === 'book' ? bookView(ui) : campMain(ui);
  return `<main class="camp-hub">${body}${ui.view === 'camp' ? unboxOverlay(ui) : ''}</main>`;
}

function arenaScreen(): string {
  syncLibrary();
  return `<main class="camp-hub training">${trainingView(campUi())}</main>`;
}


// ---- battle

/** The hero's seat color (same in the cave, in battle and at camp). */
const colorOf = (id: string): string => heroColor(Math.max(0, state.party.findIndex((h) => h.id === id)));
const heroNames = (b: Battle) => b.heroes.map((h) => ({ name: h.name, color: colorOf(h.id) }));

/** Tier 2 elite and boss fights: who goes when, best roll first. */
function initiativeStrip(b: Battle, slotNow: number, over: boolean): string {
  if (!b.order) return '';
  const cells = b.order.map((slot, i) => {
    const isMonster = slot.id === MONSTER_SLOT;
    const h = isMonster ? null : b.heroes.find((x) => x.id === slot.id)!;
    const icon = h ? getSpecies(h.speciesId).emoji : b.monster.emoji;
    const name = h ? esc(h.name) : b.monster.name;
    const now = !over && i === slotNow;
    const out = !!h && (state.play?.view.hp[h.id] ?? h.hp) <= 0;
    return `<div class="init-cell ${now ? 'now' : ''} ${out ? 'out' : ''} ${isMonster ? 'foe' : ''}" style="${h ? `--hero:${colorOf(h.id)}` : ''}" title="${t('battle.initiative.roll', { d20: slot.d20, total: slot.total })}"><span class="init-icon">${icon}</span><span class="init-name">${name}</span><small>${slot.total}</small></div>`;
  });
  return `<section class="init-strip" aria-label="${t('battle.initiative')}"><b>${t('battle.initiative')}</b>${cells.join('<span class="init-arrow">›</span>')}</section>`;
}

function battleScreen(): string {
  const b = state.battle!;
  const play = state.play;
  const view = play?.view ?? liveView(b);
  const busy = !!(play || state.roll || state.dmg);
  const over = !play && b.outcome !== 'ongoing';
  const hero = b.heroes[view.turn] ?? currentHero(b);
  return `
  <main class="battle hero-frame stage-page" style="--hero:${colorOf(view.actor && view.actor !== 'monster' ? view.actor : hero.id)}">
    ${initiativeStrip(b, view.slot, over)}
    ${!b.order && !over ? turnStrip(b.heroes, view.turn, (h) => getSpecies(h.speciesId).emoji + getClass(h.classId).emoji, t) : ''}
    ${shieldBanner(b)}
    ${stageHtml({
      b,
      view,
      cue: play?.cue ?? null,
      busy,
      colorOf,
      dice: stageDiceHtml(),
      intentText: (i) => intentText(b, i),
      banner: '',
      muted: isMuted(),
      pace: state.pace,
      hint: state.showHint ? b.monster.hint : null,
      canLeave: b.outcome === 'ongoing',
    })}
    ${state.showHint ? `<p class="hint stage-hint">${b.monster.hint}</p>` : ''}
    <div class="caption" style="--tc:${play?.cue && view.actor === 'monster' ? '#d9483b' : colorOf(hero.id)}" aria-live="polite"><span>${captionHtml()}</span></div>
    <div id="stage-controls" class="stage-controls">${controlsHtml()}</div>
    ${state.logOpen ? logOverlay(b) : ''}
    ${!play && !state.dmg && b.outcome === 'won' ? victoryOverlay(b) : !play && b.outcome !== 'ongoing' ? resultOverlay(b) : ''}
    ${sheetOverlay()}
  </main>`;
}

function logOverlay(b: Battle): string {
  return `<div class="overlay"><div class="dialog">
    <h2>${t('stage.log')}</h2>
    <section class="log">${b.log.slice(-30).reverse().map((e, i) => `<p class="${e.tone ?? ''} ${i === 0 ? 'latest' : ''}">${colorNames(t(e.key, e.params, e.v), heroNames(b))}</p>`).join('')}</section>
    <button class="btn big primary" data-act="log">${t('stage.close')}</button>
  </div></div>`;
}

// ---- the stage: dice in the middle, words under it, one button at a time

function captionHtml(): string {
  const b = state.battle!;
  const names = heroNames(b);
  if (state.play) return colorNames(state.play.caption, names);
  const hero = currentHero(b);
  if (state.dmg) return colorNames(state.dmg.need.crit ? t('stage.critCaption') : t('stage.hitCaption'), names);
  if (state.roll) {
    const r = state.roll;
    return colorNames(`${t('roll.need', { action: t(r.spec.actionKey), target: r.spec.target })}`, names) + reasonBadges(r.spec);
  }
  if (b.outcome !== 'ongoing') return '';
  return colorNames(t('stage.choose', { hero: esc(hero.name) }), names);
}

/** The d20 or damage dice in the middle of the table while someone is rolling (empty = show the last roll, if any). */
function stageDiceHtml(): string {
  if (state.dmg) return dmgDiceHtml(state.dmg);
  const r = state.roll;
  if (!r) return '';
  const count = d20Count(r.spec);
  if (r.phase === 'ready') return `<div class="dice-show"><div class="sdice">${Array.from({ length: count }, () => sdie('20')).join('')}</div></div>`;
  if (r.phase === 'rolling') return `<div class="dice-show"><div class="sdice rolling" id="rolling-dice">${Array.from({ length: count }, () => sdie(1, 'shake')).join('')}</div></div>`;
  if (r.phase === 'enter') {
    const at = Math.max(0, r.entered.slice(0, count).findIndex((x) => x === null));
    return numberPad(20, t(count === 2 ? 'stage.padRoll2' : 'stage.padRoll', { sides: 20 }) + (count === 2 ? ` (${at + 1}/2)` : ''), 'pad');
  }
  if (r.phase === 'lucky') return `<div class="dice-show"><div class="sdice">${sdie(1, 'nat1')}</div><div class="roll-line bad">${t('roll.lucky')}</div></div>`;
  return diceShowHtml(d20Show(r.spec, r.result!, r.hero, r.answer !== undefined || r.phase === 'result'));
}

function numberPad(sides: number, title: string, act: string): string {
  return `<div class="pad"><div class="pad-title">${title}</div><div class="pad-grid ${sides > 12 ? 'wide' : ''}">${Array.from({ length: sides }, (_, i) => `<button type="button" class="pad-btn" data-act="${act}" data-v="${i + 1}">${i + 1}</button>`).join('')}</div></div>`;
}

/** The d20 and its sum, as shown on the stage. */
function d20Show(spec: CheckSpec, res: CheckResult, hero: Hero, showTotal: boolean): DiceShow {
  const kept = res.rolls.length > 1 ? res.rolls.indexOf(res.d20) : undefined;
  const parts = [...spec.mods.map((m) => `${m.value < 0 ? '−' : '+'} ${Math.abs(m.value)}`), ...res.bonus.map((x) => `+ ${x.value}`)];
  const total = hero.mathMode === 'show' || showTotal ? `${res.total}` : '?';
  const verdict = res.nat20 ? '20!' : res.success ? (spec.attack ? t('stage.hit') : t('stage.ok')) : spec.attack ? t('stage.missed') : t('stage.nope');
  const line = `${res.d20} ${parts.join(' ')} = ${total}${total === '?' ? '' : `  ${verdict}`}`;
  return { sides: 20, values: res.rolls, kept, line, tone: res.nat20 ? 'gold' : res.success ? 'good' : 'bad', gold: res.nat20 };
}

function dmgDiceHtml(d: DmgState): string {
  const { need } = d;
  if (d.phase === 'pad') {
    return numberPad(need.sides, t('stage.padDamage', { sides: need.sides, n: d.vals.length + 1, total: need.n }), 'dmg-pad');
  }
  if (d.phase === 'rolling') return `<div class="dice-show"><div class="sdice rolling" id="rolling-dice">${Array.from({ length: need.n }, () => sdie(1, 'shake', need.sides)).join('')}</div></div>`;
  if (d.phase === 'landed') {
    const sum = d.vals.reduce((a, n) => a + n, 0);
    return diceShowHtml({ sides: need.sides, values: d.vals, line: t('stage.dmgLine', { sum, bonus: need.bonus, total: sum + need.bonus }), tone: 'gold', gold: need.crit });
  }
  return `<div class="dice-show"><div class="sdice">${Array.from({ length: need.n }, () => sdie(need.sides, '', need.sides)).join('')}</div></div>`;
}

/** The one place the child's finger goes: the action buttons, or Roll, or Next. */
function controlsHtml(): string {
  const b = state.battle!;
  const big = (cls: string, label: string, small = '', act = '', extra = '') => `<button class="btn big-action stage-btn ${cls}" data-act="${act}" ${extra}><b>${label}</b>${small ? `<small>${small}</small>` : ''}</button>`;
  if (state.play) {
    return state.play.waiting
      ? big('next', t('stage.next'), t('stage.nextHelp'), 'next')
      : `<div class="watching">${t('stage.watch')}</div>`;
  }
  if (state.dmg) {
    const d = state.dmg;
    if (d.phase === 'ready') return big('dmg pulse', t(d.need.crit ? 'stage.rollDamageCrit' : 'stage.rollDamage'), `${d.need.n > 1 ? `${d.need.n}× ` : ''}d${d.need.sides}`, 'dmg-roll');
    return '';
  }
  if (state.roll) return rollControlsHtml(state.roll);
  return b.outcome === 'ongoing' ? actionPanel(b) : '';
}

function rollControlsHtml(r: RollState): string {
  const big = (label: string, act: string, cls = 'primary') => `<button class="btn big-action stage-btn ${cls}" data-act="${act}"><b>${label}</b></button>`;
  const kind = rollKind(r.spec);
  if (r.phase === 'ready') return `${courageButtons(r)}${big(`🎲 ${t(kind === 'adv' ? 'roll.rollAdv' : kind === 'dis' ? 'roll.rollDis' : 'roll.roll')}`, 'roll', 'roll')}`;
  if (r.phase === 'rolling') return `<div class="watching">${t('stage.watch')}</div>`;
  if (r.phase === 'enter') return courageButtons(r);
  if (r.phase === 'lucky') return big(`🎲 ${t('roll.roll')}`, 'lucky-reroll', 'roll');
  if (r.phase === 'quiz') return `<p class="question">${t('roll.whatTotal')}</p><div class="choices">${r.choices!.map((c) => `<button class="btn big choice" data-act="answer" data-v="${c}">${c}</button>`).join('')}</div>`;
  const rerolls = r.result!.success ? [] : rerollSources(r.hero);
  const quiz = r.answer === undefined ? '' : r.answer === r.result!.total ? `<p class="good">${t('roll.correct')}${r.gotInspiration ? ' ✨ Heroic Inspiration!' : ''}</p>` : `<p class="info">${t('roll.wrong', { total: r.result!.total })}</p>`;
  return `${quiz}<div class="choices">${rerolls.map((s) => `<button class="btn" data-act="reroll" data-v="${s}">🔄 ${t('roll.rerollWith', { source: t(`reroll.${s}`) })}</button>`).join('')}${big(t('roll.continue') + ' ▶', 'roll-continue')}</div>`;
}

// ---- playing a fight back, one beat at a time

interface Play {
  beats: Beat[];
  i: number;
  view: View;
  cue: Cue | null;
  caption: string;
  tone: string;
  waiting: boolean;
  timer: number;
}

interface DmgState {
  hero: Hero;
  action: Action;
  result: CheckResult | undefined;
  need: DamageRoll;
  phase: 'ready' | 'rolling' | 'pad' | 'landed';
  vals: number[];
}

const textOf = (e: LogEvent) => t(e.key, e.params, e.v);

function beatCaption(b: Battle, beat: Beat): string {
  const ev = beat.ev;
  const lines: string[] = [];
  if (ev?.t === 'act') {
    const h = b.heroes.find((x) => x.id === ev.hero)!;
    const key = `stage.act.${ev.kind}`;
    if (t(key) !== key) lines.push(t(key, { hero: esc(h.name) }));
  }
  const says = beat.says.map((e) => textOf(e));
  lines.push(...says);
  if (ev?.t === 'monster' && !says.length) lines.push(t('stage.monsterTurn', { monster: b.monster.name }));
  return lines.join(' ');
}

function stopPlay(): void {
  if (state.play) window.clearTimeout(state.play.timer);
  state.play = null;
  state.dmg = null;
}

/** Play what the engine just did, one beat at a time. */
function startPlay(b: Battle, from: number, view: View): void {
  const beats = buildBeats(b.events.slice(from));
  if (!beats.length) {
    afterBattleStep();
    return;
  }
  state.play = { beats, i: 0, view, cue: null, caption: '', tone: '', waiting: false, timer: 0 };
  playNext();
}

function playNext(): void {
  const p = state.play;
  const b = state.battle;
  if (!p || !b) return;
  window.clearTimeout(p.timer);
  p.waiting = false;
  if (p.i >= p.beats.length) {
    state.play = null;
    afterBattleStep();
    if (b.outcome === 'won' || b.outcome === 'befriended') sfx('win');
    render();
    return;
  }
  const beat = p.beats[p.i++];
  const cue = applyBeat(p.view, beat);
  p.cue = state.reduceMotion ? { ...cue, quake: false } : cue;
  const text = beatCaption(b, beat);
  if (text) p.caption = text;
  p.tone = beat.says[beat.says.length - 1]?.tone ?? '';
  if (cue.sfx) sfx(cue.sfx);
  if (cue.buzz) buzz(cue.buzz);
  render();
  const chars = text.replace(/<[^>]*>/g, '').length;
  if (beat.hold) {
    const show = () => {
      if (state.play !== p) return;
      p.waiting = true;
      refreshControls();
      if (state.pace === 'auto') p.timer = window.setTimeout(playNext, 1400 + 45 * chars);
    };
    p.timer = window.setTimeout(show, cue.ms);
    return;
  }
  const ms = Math.max(cue.ms, text ? 800 + 28 * chars : 0);
  p.timer = window.setTimeout(playNext, ms);
}

/** Change just the button area (no redraw, so nothing that is animating starts over). */
function refreshControls(): void {
  const el = document.getElementById('stage-controls');
  if (el && state.screen === 'battle') el.innerHTML = controlsHtml();
}

/** Settle an action in the engine, then play it back. */
function commitAction(action: Action, result: CheckResult | undefined, damage: number[] | undefined, show: DiceShow | null): void {
  const b = state.battle!;
  const view = viewBefore(b, b.turn, b.slot, b.intent, false);
  view.dice = show;
  const from = b.events.length;
  performAction(b, action, rng, result, { damage });
  startPlay(b, from, view);
}

/** The d20 is in: a hit on an elite lets the child roll the damage dice themselves. */
function afterAttackRoll(action: Action, result: CheckResult, show: DiceShow): void {
  const b = state.battle!;
  const need = pendingDamage(b, action, result);
  if (!need) return commitAction(action, result, undefined, show);
  state.dmg = { hero: currentHero(b), action, result, need, phase: state.diceMode === 'virtual' ? 'ready' : 'pad', vals: [] };
}

function rollDamageDice(): void {
  const d = state.dmg;
  if (!d || d.phase !== 'ready') return;
  d.phase = 'rolling';
  render();
  const final = Array.from({ length: d.need.n }, () => rng.int(1, d.need.sides));
  let ticks = 0;
  const timer = window.setInterval(() => {
    ticks++;
    const box = document.getElementById('rolling-dice');
    if (state.dmg === d && box && ticks < 10) {
      sfx('tick');
      box.innerHTML = final.map(() => sdie(rng.int(1, d.need.sides), 'shake', d.need.sides)).join('');
      return;
    }
    window.clearInterval(timer);
    if (state.dmg === d) landDamage(final);
  }, 80);
}

function landDamage(vals: number[]): void {
  const d = state.dmg!;
  d.vals = vals;
  d.phase = 'landed';
  sfx('land');
  render();
  window.setTimeout(() => {
    if (state.dmg !== d) return;
    state.dmg = null;
    const sum = vals.reduce((a, n) => a + n, 0);
    commitAction(d.action, d.result, vals, { sides: d.need.sides, values: vals, line: t('stage.dmgLine', { sum, bonus: d.need.bonus, total: sum + d.need.bonus }), tone: 'gold', gold: d.need.crit });
  }, 1000);
}


function shieldBanner(b: Battle): string {
  if (b.parley === 'open' && b.outcome === 'ongoing') return `<div class="shield open">${t('battle.parley')}</div>`;
  if (!b.shield || !b.resources || b.outcome !== 'ongoing') return '';
  const s = b.monster.shield!;
  const res = [...new Set(s.options.map((o) => o.resource))].map((r) => `${t(`resource.${r}.icon`)} ${b.resources![r] ?? 0}`).join(' ');
  const key = b.shield.exposed ? 'battle.shield.open' : isShielded(b) ? `battle.shield.${s.mode}` : 'battle.shield.faded';
  return `<div class="shield ${b.shield.exposed ? 'open' : ''}">${t(key)} <b>${res}</b></div>`;
}

function intentText(b: Battle, i: Intent = b.intent!): string {
  const icon = { attack: '⚔️', charge: '⚡', guard: '🛡️', breath: '🔥' }[i.type];
  const target = i.target ? b.heroes.find((h) => h.id === i.target)?.name ?? '' : '';
  const dmg = `${b.monster.damage}${b.chargeBonus ? `+${b.chargeBonus}` : ''}`;
  const copying = b.monster.mimic && b.copying ? `${t('battle.intent.mimic', { hero: esc(b.heroes.find((h) => h.id === b.copying)?.name ?? '') })} ` : '';
  return `${copying}${icon} ${t(`battle.intent.${i.type}`, { monster: b.monster.name, hero: esc(target), dmg, row: i.row ?? '' })}`;
}

function actionPanel(b: Battle): string {
  const hero = currentHero(b);
  if (state.picking) {
    const opt = state.picking;
    return `
    <section class="panel actions">
      <h3>${t('battle.chooseTarget')}</h3>
      <div class="action-grid">
        ${(opt.targets ?? []).map((id) => {
          const h = b.heroes.find((x) => x.id === id)!;
          return `<button class="btn" data-act="target" data-v="${id}">${getSpecies(h.speciesId).emoji} ${esc(h.name)} ${hearts(h)}</button>`;
        }).join('')}
        <button class="btn ghost" data-act="cancel-target">${t('battle.cancel')}</button>
      </div>
    </section>`;
  }
  const cls = getClass(hero.classId);
  const opts = actionOptions(b);
  const groups: ActionGroup[] = ['attack', 'magic', 'team', 'talk', 'item'];
  const button = (o: ActionOption, i: number) => `
        <button class="btn action ${o.enabled ? '' : 'disabled'}" data-act="action" data-i="${i}" ${o.enabled ? '' : 'aria-disabled="true"'}>
          <span class="a-icon">${o.icon}</span>
          <span class="a-label">${t(o.labelKey, o.labelParams)}${o.free ? ` <small>(${t('battle.freeAction')})</small>` : ''}</span>
          ${!o.enabled && o.reasonKey ? `<span class="a-reason">${t(o.reasonKey)}</span>` : ''}
        </button>`;
  const indexed = opts.map((o, i) => ({ o, i }));
  // Three big buttons: fight with the best attack, the class's own move, and talking.
  const cantrip = cls.cantrip;
  const isCantrip = (o: ActionOption) => o.action.type === 'spell' && !!cantrip && o.action.spell === cantrip && !o.action.page;
  const fight =
    (cls.martial === 'none' ? indexed.find((x) => isCantrip(x.o) && x.o.enabled) : undefined) ??
    indexed.find((x) => x.o.group === 'attack' && x.o.action.type === 'attack' && x.o.enabled) ??
    indexed.find((x) => isCantrip(x.o) && x.o.enabled) ??
    indexed.find((x) => x.o.group === 'attack' && x.o.action.type === 'attack');
  const specials = indexed.filter((x) => x !== fight && (x.o.action.type === 'feature' || x.o.action.type === 'breath' || (x.o.action.type === 'spell' && !isCantrip(x.o))));
  const rank = (x: { o: ActionOption }) => (x.o.action.type === 'feature' ? 0 : x.o.action.type === 'spell' ? 1 : 2);
  const special = [...specials].sort((p, q) => Number(q.o.enabled) - Number(p.o.enabled) || rank(p) - rank(q))[0];
  const talks = indexed.filter((x) => x.o.group === 'talk');
  const big = (x: { o: ActionOption; i: number } | undefined, cls2: string, fallbackIcon: string, fallbackLabel: string, title: string) =>
    x
      ? `<button class="btn big-action ${cls2} ${x.o.enabled ? '' : 'disabled'}" data-act="action" data-i="${x.i}" ${x.o.enabled ? '' : 'aria-disabled="true"'}><span class="a-icon">${x.o.icon}</span><b>${title}</b><small>${t(x.o.labelKey, x.o.labelParams)}</small>${!x.o.enabled && x.o.reasonKey ? `<small class="a-reason">${t(x.o.reasonKey)}</small>` : ''}</button>`
      : `<button class="btn big-action ${cls2} disabled" aria-disabled="true"><span class="a-icon">${fallbackIcon}</span><b>${title}</b><small>${fallbackLabel}</small></button>`;
  const talkBtn = `<button class="btn big-action talk ${talks.some((x) => x.o.enabled) ? '' : 'disabled'} ${state.talkOpen ? 'on' : ''}" data-act="talk-menu"><span class="a-icon">💬</span><b>${t('action.talk')}</b></button>`;
  const others = indexed.filter((x) => !talks.includes(x));
  const restHtml = groups
    .map((g) => {
      const items = others.filter((x) => x.o.group === g);
      if (!items.length) return '';
      return `<div class="action-group"><h4>${t(`group.${g}`)}</h4><div class="action-grid">${items.map(({ o, i }) => button(o, i)).join('')}</div></div>`;
    })
    .join('');
  // Parley and other special moments have only a few choices: show them all.
  const plain = !fight && !special && !talks.length;
  return `
  <section class="panel actions big3" style="--hero:${colorOf(hero.id)}">
    <h3>${getSpecies(hero.speciesId).emoji}${getClass(hero.classId).emoji} ${t('turn.banner', { hero: esc(hero.name) })}</h3>
    ${plain ? '' : `<div class="big3-row">
      ${big(fight, 'fight', '⚔️', '', t('action.fight'))}
      ${big(special, 'special', '⭐', t('action.noSpecial'), t('action.classMove'))}
      ${talkBtn}
    </div>`}
    ${state.talkOpen ? `<div class="action-group"><div class="action-grid">${talks.map(({ o, i }) => button(o, i)).join('')}</div></div>` : ''}
    ${plain ? '' : `<button class="btn small ghost more-btn" data-act="more-menu">${state.more ? t('action.less') : t('action.more')}</button>`}
    ${state.more || plain ? restHtml : ''}
  </section>`;
}

function reasonBadges(spec: CheckSpec): string {
  const kind = rollKind(spec);
  const adv = spec.adv.map((k) => `<span class="badge">▲ ${t(k)}</span>`).join('');
  const dis = spec.dis.map((k) => `<span class="badge dis">▼ ${t(k)}</span>`).join('');
  const note = spec.adv.length && spec.dis.length ? `<span class="badge dis">=</span>` : '';
  const save = spec.save ? `<span class="badge">${t('roll.savingThrow')}</span>` : '';
  return `<div class="m-tags">${kind === 'adv' ? `<b>${t('roll.advantage')}!</b> ` : kind === 'dis' ? `<b>${t('roll.disadvantage')}</b> ` : ''}${save}${adv}${dis}${note}</div>`;
}

function rollOverlay(r: RollState): string {
  const hero = r.hero;
  const count = d20Count(r.spec);
  const header = `<h2>${t('roll.need', { action: t(r.spec.actionKey), target: r.spec.target })}</h2>${reasonBadges(r.spec)}`;
  let body = '';
  if (r.phase === 'ready') {
    const kind = rollKind(r.spec);
    body = `<div class="dice-row">${Array.from({ length: count }, () => dieHtml('20')).join('')}</div>
      ${courageButtons(r)}
      <button class="btn big primary" data-act="roll">🎲 ${t(kind === 'adv' ? 'roll.rollAdv' : kind === 'dis' ? 'roll.rollDis' : 'roll.roll')}</button>`;
  } else if (r.phase === 'rolling') {
    body = `<div class="dice-row rolling" id="rolling-dice">${Array.from({ length: count }, () => dieHtml(1, 'shake')).join('')}</div>`;
  } else if (r.phase === 'enter') {
    body = `<p>${t(count === 2 ? 'roll.enterDice2' : 'roll.enterDice')}</p>
      <div class="enter-row">${Array.from({ length: count }, (_, d) => `<label>${t('roll.die', { n: d + 1 })} <input class="d20-input" type="number" min="1" max="20" inputmode="numeric" data-d="${d}" value="${r.entered[d] ?? ''}"></label>`).join('')}</div>
      ${courageButtons(r)}
      <button class="btn big primary" data-act="enter-done">OK</button>`;
  } else if (r.phase === 'lucky') {
    body = `<div class="dice-row">${dieHtml(1, 'nat1')}</div><p class="funny">${t('roll.lucky')}</p>
      <button class="btn big primary" data-act="lucky-reroll">🎲 ${t('roll.roll')}</button>`;
  } else {
    const res = r.result!;
    const showTotal = hero.mathMode === 'show' || r.answer !== undefined;
    const kept = res.rolls.indexOf(res.d20);
    const dice = res.rolls.map((n, i) => dieHtml(n, `${res.rolls.length > 1 && i !== kept ? 'dim' : ''} ${i === kept && res.nat20 ? 'nat20' : ''} ${i === kept && res.nat1 ? 'nat1' : ''}`)).join('');
    const eq = `
      <div class="equation">
        ${dice}
        ${r.spec.mods.map((m) => `<span class="op">${m.value < 0 ? '−' : '+'}</span><span class="mod" title="${t(m.key)}">${m.icon} ${Math.abs(m.value)}<small>${t(m.key)}</small></span>`).join('')}
        ${res.bonus.map((b) => `<span class="op">+</span><span class="mod">${bonusDieHtml(b.sides, b.value)}<small>${t(b.key)}</small></span>`).join('')}
        <span class="op">=</span><span class="total">${showTotal ? res.total : '?'}</span>
      </div>`;
    if (r.phase === 'quiz') {
      body = `${eq}<p class="question">${t('roll.whatTotal')}</p>
        <div class="choices">${r.choices!.map((c) => `<button class="btn big choice" data-act="answer" data-v="${c}">${c}</button>`).join('')}</div>`;
    } else {
      const quizMsg = r.answer === undefined ? '' : r.answer === res.total ? `<p class="good">${t('roll.correct')}${r.gotInspiration ? ' ✨ Heroic Inspiration!' : ''}</p>` : `<p class="info">${t('roll.wrong', { total: res.total })}</p>`;
      let special = '';
      if (res.nat1) special = `<p class="funny">${t('roll.nat1')}</p>`;
      else if (res.nat20) special = `<p class="good">${t('roll.nat20')}${r.spec.attack ? ' ' + t('roll.crit') : ''}</p>`;
      const verdict = res.success
        ? `<p class="verdict good">✅ ${t('roll.success', { total: res.total, target: r.spec.target })}</p>`
        : `<p class="verdict bad">❌ ${t('roll.fail', { total: res.total, target: r.spec.target })}</p>`;
      const rerolls = res.success ? [] : rerollSources(hero);
      body = `${eq}${quizMsg}${special}${verdict}
        <div class="choices">
          ${rerolls.map((s) => `<button class="btn" data-act="reroll" data-v="${s}">🔄 ${t('roll.rerollWith', { source: t(`reroll.${s}`) })}</button>`).join('')}
          <button class="btn big primary" data-act="roll-continue">${t('roll.continue')}</button>
        </div>`;
    }
  }
  return `<div class="overlay"><div class="dialog roll-dialog">${header}${body}</div></div>`;
}

function courageButtons(r: RollState): string {
  const hero = r.hero;
  const have = courageOf(hero);
  if (have < 1) return '';
  const spend = r.spec.adv.length ? '' : `<button class="btn small" data-act="use-courage">💪 ${t('roll.useCourage', { n: have })}</button>`;
  const give = state.party
    .filter((h) => h !== hero && courageOf(h) < 3)
    .map((h) => `<button class="btn small ghost" data-act="give-courage" data-v="${h.id}">🎁 ${t('roll.giveCourage', { hero: esc(h.name) })}</button>`)
    .join('');
  return `<div class="courage-row">${spend}${give}</div>`;
}

/** A small monster's win is quick: it closes by itself (or on a tap). Bigger wins wait for "Hooray!". */
function isShortVictory(b: Battle): boolean {
  return b.outcome === 'won' && !!state.dungeon && b.monster.kind === 'minion';
}

/** The big celebration: the hero who landed the last blow, then the loot popping in one by one. */
function victoryOverlay(b: Battle): string {
  const hero = b.heroes.find((h) => h.id === b.finisher) ?? b.heroes.find(isUp) ?? b.heroes[0];
  const color = heroColor(state.party.findIndex((h) => h.id === hero.id));
  const short = isShortVictory(b);
  const d = state.dungeon;
  const chips: string[] = [];
  if (d && b.monster.kind === 'minion') chips.push(`🪙 ${t('victory.gold', { n: 1 })}`);
  if (d && (b.monster.kind === 'elite' || b.monster.id === 'mimic')) chips.push(`🎁 ${t('victory.treasure')}`);
  const confetti = Array.from({ length: short ? 10 : 22 }, (_, i) => `<span class="confetti" style="left:${(i * 37) % 100}%;animation-delay:${(i % 7) * 0.18}s">${['🎉', '⭐', '✨', '🎊'][i % 4]}</span>`).join('');
  const close = d ? 'back-dungeon' : 'back-arena';
  const boss = d && b.monster.kind === 'boss';
  return `
  <div class="victory ${short ? 'short' : ''}" ${short ? `data-act="${close}"` : ''} style="--hero:${color}">
    ${confetti}
    <div class="victory-card">
      <h1 class="victory-title">${t('victory.title')}</h1>
      <div class="victory-hero"><span class="avatar big">${getSpecies(hero.speciesId).emoji}${getClass(hero.classId).emoji}</span></div>
      <p class="victory-who">${t('victory.finisher', { hero: esc(hero.name) })}</p>
      ${boss ? `<p class="victory-chapter">🏮 ${t(`chapter.${d!.chapter.id}.wonTitle`)}</p>` : ''}
      ${!short && b.ending ? `<div class="read-aloud ending">${esc(b.ending.text)}</div>` : ''}
      <div class="victory-loot">${chips.map((c, i) => `<span class="loot-chip" style="animation-delay:${0.5 + i * 0.5}s">${c}</span>`).join('')}</div>
      ${short ? '' : `<button class="btn big primary" data-act="${close}">🎉 ${t('victory.cheer')}</button>`}
    </div>
  </div>`;
}

function resultOverlay(b: Battle): string {
  const icon = b.ending ? b.monster.emoji : { won: '🏆', befriended: '💛', fled: '💨', lost: '💫', retreat: '👣', ongoing: '' }[b.outcome];
  return `
  <div class="overlay"><div class="dialog result">
    <div class="result-icon">${icon}</div>
    <h1>${t(`result.${b.outcome}`)}</h1>
    ${b.ending ? `<div class="read-aloud ending">${esc(b.ending.text)}</div>` : ''}
    ${b.outcome === 'lost' ? `<p>${t(state.dungeon ? 'result.lostDungeon' : 'result.lostSub')}</p>` : ''}
    ${b.outcome === 'retreat' ? `<p>${t('result.retreatSub')}</p>` : ''}
    <section class="log result-log" aria-label="${t('result.whatHappened')}"><h4>${t('result.whatHappened')}</h4>${b.log.filter((e) => e.key !== 'log.ending').slice(-10).reverse().map((e, i) => `<p class="${e.tone ?? ''} ${i === 0 ? 'latest' : ''}">${t(e.key, e.params, e.v)}</p>`).join('')}</section>
    ${state.dungeon
      ? `<button class="btn big primary" data-act="back-dungeon">${t('result.backCave')}</button>`
      : `<button class="btn big primary" data-act="back-arena">${t('result.back')}</button>`}
  </div></div>`;
}

// ---------------------------------------------------------------- events

function onInput(e: Event): void {
  const el = e.target as HTMLInputElement;
  if (el.dataset.field === 'campaignName') {
    state.campaignName = el.value;
    return;
  }
  if (el.dataset.field !== 'name') return;
  const i = Number(el.dataset.i);
  state.drafts[i].name = el.value;
  // Update the tab label without re-rendering, so the text box keeps focus.
  const tab = root.querySelector(`[data-tab-name="${i}"]`);
  if (tab) tab.textContent = el.value || t('setup.hero', { n: i + 1 });
}

function onChange(e: Event): void {
  const el = e.target as HTMLSelectElement;
  const field = el.dataset.field;
  if (field === 'import') {
    const file = (el as unknown as HTMLInputElement).files?.[0];
    if (!file) return;
    void file.text().then((text) => {
      const id = importSave(localStorage, text);
      state.titleMsg = id ? t('app.slot.imported') : t('app.slot.importFail');
      render();
    });
    return;
  }
  if (!field || field === 'name' || field === 'campaignName') return;
  const d = state.drafts[Number(el.dataset.i)];
  (d as unknown as Record<string, string>)[field] = el.value;
  render();
}

/** A mistake inside a button press must never freeze the screen: show the game as it is, with a note. */
function onClick(e: Event): void {
  try {
    handleClick(e);
  } catch (err) {
    console.error(err);
    state.roll = null;
    state.picking = null;
    if (state.dungeon && state.screen === 'dungeon') state.dungeon.log.push({ key: 'app.hiccup', params: {}, tone: 'bad' });
    else state.flash = t('app.hiccup');
    try {
      render();
    } catch (err2) {
      console.error(err2);
    }
  }
}

function handleClick(e: Event): void {
  const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
  if (!btn || btn.hasAttribute('disabled')) return;
  const act = btn.dataset.act!;
  const v = btn.dataset.v ?? '';
  const i = Number(btn.dataset.i ?? -1);

  // While the dice are on screen, only the dice buttons count.
  const ROLL_ACTS = ['use-courage', 'give-courage', 'roll', 'enter-done', 'pad', 'lucky-reroll', 'answer', 'reroll', 'roll-continue'];
  // On the battle stage a few small buttons always work; everything else waits for the dice or the story.
  const STAGE_ACTS = ['open-sheet', 'close-sheet', 'mute', 'pace', 'log', 'hint', 'leave', 'skip', 'next', 'dmg-roll', 'dmg-pad'];
  if (state.screen === 'battle' && (state.play || state.dmg)) {
    if (!STAGE_ACTS.includes(act)) return;
  } else if (state.roll && state.screen === 'battle' && !ROLL_ACTS.includes(act) && !STAGE_ACTS.includes(act)) return;
  else if (state.roll && !ROLL_ACTS.includes(act)) return;
  if (!state.roll && ROLL_ACTS.includes(act) && act !== 'roll-continue') return;
  if (!state.roll && act === 'roll-continue') return;

  switch (act) {
    case 'goto-setup':
      state.screen = 'setup';
      break;
    case 'new-campaign':
      // One pack: straight to the party builder. Several: choose the adventure first.
      if (listPacks().length > 1) state.screen = 'packs';
      else startSetup(listPacks()[0]?.id ?? DEFAULT_PACK);
      break;
    case 'pick-pack':
      startSetup(v);
      break;
    case 'add-hero':
      state.drafts.push({ name: '', speciesId: rng.pick(SPECIES).id, classId: rng.pick(CLASSES).id, backgroundId: rng.pick(BACKGROUNDS).id, extraWeaponId: '', difficulty: 'standard', mathMode: 'show' });
      state.editing = state.drafts.length - 1;
      break;
    case 'edit-hero':
      state.editing = i;
      break;
    case 'remove-hero':
      state.drafts.splice(i, 1);
      state.editing = Math.max(0, Math.min(state.editing, state.drafts.length - 1));
      break;
    case 'random-hero':
      randomizeDraft(state.drafts[i]);
      break;
    case 'random-party':
      state.drafts.forEach(randomizeDraft);
      break;
    case 'pick-species':
      state.drafts[i].speciesId = v;
      break;
    case 'pick-bg':
      state.drafts[i].backgroundId = v;
      break;
    case 'pick-class':
      state.drafts[i].classId = v;
      state.drafts[i].extraWeaponId = '';
      break;
    case 'tone':
      setTone(v as Tone);
      localStorage.setItem('dd.tone', v);
      break;
    case 'team-turns':
      state.teamTurns = v === '1';
      localStorage.setItem('dd.teamTurns', v);
      break;
    case 'init-done': {
      const e = state.initEntry!;
      const vals = Object.fromEntries([...root.querySelectorAll<HTMLInputElement>('.init-input')].map((el) => [el.dataset.id!, Number(el.value)]));
      e.entered = Object.fromEntries(Object.entries(vals).map(([k, n]) => [k, String(n)]));
      if (Object.values(vals).some((n) => !Number.isInteger(n) || n < 1 || n > 20)) break;
      state.initEntry = null;
      enterBattle(e.monsterId, e.heroes, { ...e.opts, initRolls: vals });
      break;
    }
    case 'init-auto': {
      const e = state.initEntry!;
      state.initEntry = null;
      enterBattle(e.monsterId, e.heroes, e.opts, true);
      break;
    }
    case 'dice-mode':
      state.diceMode = v as DiceMode;
      break;
    case 'start-party':
      for (const d of state.drafts) if (!d.name.trim()) d.name = pickName(state.drafts.map((x) => x.name), rng);
      state.party = state.drafts.map((d) => createHero({ ...d, extraWeaponId: d.extraWeaponId || undefined }));
      state.campaign = newCampaign(CONTENT.pack.id, state.party, state.campaignName.trim() || state.party.map((h) => h.name).join(' & '));
      state.campaignName = '';
      state.flash = null;
      state.campView = 'camp';
      state.campSel = null;
      state.campUps = [];
      state.campCard = null;
      state.screen = 'camp';
      break;
    case 'rest':
      state.party.forEach(rest);
      state.flash = t('arena.rested');
      break;
    case 'fight': {
      // Practice uses copies of the heroes, so nothing real is used up.
      const copies = state.party.map((h) => {
        const copy = structuredClone(h);
        rest(copy);
        return copy;
      });
      state.flash = null;
      state.sheet = null;
      beginBattle(v, copies, {});
      break;
    }
    case 'talk-menu':
      state.talkOpen = !state.talkOpen;
      break;
    case 'more-menu':
      state.more = !state.more;
      break;
    case 'hint':
      state.showHint = !state.showHint;
      break;
    case 'action':
      chooseAction(i);
      break;
    case 'target':
      if (state.picking) doAction(withTarget(state.picking.action, v));
      state.picking = null;
      break;
    case 'cancel-target':
      state.picking = null;
      break;
    case 'roll':
      startRolling();
      return;
    case 'pad': {
      const r = state.roll!;
      const need = d20Count(r.spec);
      const at = r.entered.slice(0, need).findIndex((x) => x === null);
      if (at < 0) return;
      r.entered[at] = Number(v);
      sfx('land');
      if (r.entered.slice(0, need).every((x) => x !== null)) showDice(r.entered.slice(0, need) as number[]);
      break;
    }
    case 'next':
      sfx('tap');
      playNext();
      return;
    case 'skip':
      if (state.play && !state.play.waiting) playNext();
      return;
    case 'dmg-roll':
      rollDamageDice();
      return;
    case 'dmg-pad': {
      const d = state.dmg;
      if (!d || d.phase !== 'pad') return;
      d.vals.push(Number(v));
      sfx('land');
      if (d.vals.length >= d.need.n) landDamage(d.vals);
      else render();
      return;
    }
    case 'mute':
      setMuted(!isMuted());
      break;
    case 'pace':
      state.pace = state.pace === 'tap' ? 'auto' : 'tap';
      localStorage.setItem('dd.pace', state.pace);
      break;
    case 'set-pace':
      state.pace = v === 'auto' ? 'auto' : 'tap';
      localStorage.setItem('dd.pace', state.pace);
      break;
    case 'log':
      state.logOpen = !state.logOpen;
      break;
    case 'enter-done': {
      const r = state.roll!;
      const vals = [...root.querySelectorAll<HTMLInputElement>('.d20-input')].map((el) => Number(el.value));
      r.entered = vals;
      if (vals.some((n) => !Number.isInteger(n) || n < 1 || n > 20)) break;
      showDice(vals);
      break;
    }
    case 'lucky-reroll': {
      const r = state.roll!;
      r.luckyUsed = true;
      r.entered = [null, null];
      if (state.diceMode === 'virtual') {
        startRolling();
        return;
      }
      r.phase = 'enter';
      break;
    }
    case 'answer': {
      const r = state.roll!;
      r.answer = Number(v);
      if (r.answer === r.result!.total) r.gotInspiration = awardStar(r.hero);
      r.phase = 'result';
      autoContinue(r);
      break;
    }
    case 'reroll': {
      spendReroll(state.roll!.hero, v as RerollSource);
      const r = state.roll!;
      r.result = undefined;
      r.answer = undefined;
      r.gotInspiration = false;
      r.luckyUsed = false;
      r.entered = [null, null];
      r.phase = state.diceMode === 'virtual' ? 'ready' : 'enter';
      break;
    }
    case 'use-courage':
      spendCourage(state.roll!.hero, state.roll!.spec);
      break;
    case 'give-courage': {
      const to = state.party.find((h) => h.id === v);
      if (to) giveCourage(state.roll!.hero, to);
      break;
    }
    case 'roll-continue':
      finishRoll();
      return;
    case 'open-sheet':
      state.sheet = v;
      break;
    case 'close-sheet':
      state.sheet = null;
      break;
    case 'leave':
      stopPlay();
      state.logOpen = false;
      state.roll = null;
      state.picking = null;
      if (state.dungeon && state.battle) {
        resolveFight(state.dungeon, state.battle);
        state.screen = 'dungeon';
      } else state.screen = 'arena';
      state.battle = null;
      state.more = false;
      state.talkOpen = false;
      break;
    case 'back-dungeon':
      backFromFight();
      break;
    case 'enter-cave':
      state.party.forEach(rest);
      state.dungeon = createDungeon(chapterOf(state.campaign?.chapter ?? 1), state.party, rng, state.campaign?.flags ?? {}, state.campaign?.relics ?? []);
      state.campUps = [];
      state.campCard = null;
      state.dIntro = true;
      state.flash = null;
      state.sheet = null;
      state.screen = 'dungeon';
      break;
    case 'move':
      move(state.dungeon!, v as Dir, rng);
      break;
    case 'end-turn':
      endTurn(state.dungeon!);
      break;
    case 'd-helpup':
      helpUp(state.dungeon!, v, rng);
      break;
    case 'd-potion':
      usePotion(state.dungeon!, v, rng);
      break;
    case 'd-fight': {
      const d = state.dungeon!;
      const p = d.pending;
      if (p?.type !== 'fight') break;
      const heroes = p.heroIds.map((id) => d.heroes.find((h) => h.id === id)!);
      beginBattle(p.monster, heroes, { oneShot: p.oneShot, resources: d.resources, pageSpells: pageSpellsOf(d.chapter.resources), friends: [...Object.keys(state.campaign?.flags ?? {}).filter((k) => k.startsWith('friend:')).map((k) => k.slice(7)), ...d.friends] });
      break;
    }
    case 'd-trap': {
      const d = state.dungeon!;
      const p = d.pending;
      if (p?.type !== 'trap') break;
      const hero = d.heroes.find((h) => h.id === p.heroId)!;
      startRoll(hero, trapCheck(d), (result) => resolveTrap(d, result.success, rng));
      break;
    }
    case 'd-chest': {
      const d = state.dungeon!;
      const p = d.pending;
      if (p?.type !== 'chest') break;
      const hero = d.heroes.find((h) => h.id === p.heroId)!;
      startRoll(hero, chestCheck(d), (result) => resolveChest(d, result.success));
      break;
    }
    case 'd-event': {
      const d = state.dungeon!;
      const p = d.pending;
      if (p?.type !== 'event') break;
      const hero = d.heroes.find((h) => h.id === p.heroId)!;
      const spec = eventCheck(d, v);
      if (spec) startRoll(hero, spec, (result) => resolveEvent(d, v, result.success));
      else resolveEvent(d, v, true);
      break;
    }
    case 'd-search': {
      const d = state.dungeon!;
      if (!canSearch(d)) break;
      startRoll(dungeonHero(d), searchCheck(d), (result) => resolveSearch(d, result.success, rng));
      break;
    }
    case 'd-take': {
      const d = state.dungeon!;
      const p = d.pending;
      if (p?.type !== 'loot') break;
      const hero = d.heroes.find((h) => h.id === p.heroId)!;
      takeLoot(d, lootChoices(hero, p.loot)[i] ?? null);
      break;
    }
    case 'd-intro':
      state.dIntro = false;
      break;
    case 'd-story': {
      const d = state.dungeon!;
      const p = d.pending;
      if (p?.type !== 'story') break;
      const hero = d.heroes.find((h) => h.id === p.heroId)!;
      const spec = storyCheck(d, v);
      if (spec) startRoll(hero, spec, (result) => resolveStory(d, v, result.success, rng));
      else resolveStory(d, v, true, rng);
      break;
    }
    case 'pz-hint':
      puzzleAction(state.dungeon!, { type: 'hint' });
      break;
    case 'pz-pick':
      puzzleAction(state.dungeon!, { type: 'pick', i: Number(v) });
      break;
    case 'pz-add':
      puzzleAction(state.dungeon!, { type: 'add', v });
      break;
    case 'pz-clear':
      puzzleAction(state.dungeon!, { type: 'clear' });
      break;
    case 'pz-serve':
      puzzleAction(state.dungeon!, { type: 'serve' });
      break;
    case 'pz-symbol':
      puzzleAction(state.dungeon!, { type: 'symbol', v });
      break;
    case 'pz-skip':
      puzzleSkip(state.dungeon!);
      break;
    case 'pz-force': {
      const d = state.dungeon!;
      const p = d.pending;
      const spec = puzzleForceCheck(d);
      if (p?.type !== 'puzzle' || !spec) break;
      const hero = d.heroes.find((h) => h.id === p.heroId)!;
      startRoll(hero, spec, (result) => puzzleForceResolve(d, result.success));
      break;
    }
    case 'd-story-skip':
      skipStory(state.dungeon!);
      break;
    case 'd-leave-loot':
      takeLoot(state.dungeon!, null);
      break;
    case 'd-exit':
    case 'd-quit': {
      const d = state.dungeon!;
      leaveDungeon(d);
      state.dungeon = null;
      if (state.campaign && d.outcome === 'won') {
        finishChapter(state.campaign, d, state.seen);
        state.campUps = campLevelUps(state.campaign);
        try {
          backupSave(localStorage, state.campaign, rng); // end-of-chapter safety copy, kept on this device
        } catch {
          // Storage full: skip the backup, the game goes on.
        }
        state.campCard = introduceRuleCard(state.campaign.flags, state.campaign.party, state.campaign.chapter);
        state.campView = 'camp';
        state.campSel = null;
        state.unboxOpen = false;
        state.screen = 'camp';
        break;
      }
      state.flash = t('arena.backFromCave');
      state.campView = 'camp';
      state.screen = 'camp';
      break;
    }
    case 'slot-delete':
      state.confirmDelete = v;
      break;
    case 'slot-delete-no':
      state.confirmDelete = null;
      break;
    case 'slot-delete-yes':
      deleteSave(localStorage, v);
      state.confirmDelete = null;
      break;
    case 'backup-restore': {
      const id = v.split(':')[0] === 'quest-table-backup' ? v.split(':')[1] : '';
      const b = listBackups(localStorage, id).find((x) => x.key === v);
      state.titleMsg = b && restoreBackup(localStorage, b) ? t('app.slot.restored') : t('app.slot.importFail');
      break;
    }
    case 'camp-backup':
    case 'problem-export':
    case 'slot-export': {
      const id = act === 'camp-backup' ? state.campaign?.id ?? '' : v;
      const text = act === 'problem-export' ? exportProblem(localStorage, v) : exportSave(localStorage, id);
      const name = listSaves(localStorage).find((x) => x.id === id)?.name ?? 'save';
      if (text) {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
        a.download = `quest-table-${name.replace(/[^\w\u4e00-\u9fff-]+/g, '_')}.json`;
        a.click();
        URL.revokeObjectURL(a.href);
        if (act === 'camp-backup') state.flash = t('app.slot.exported');
        else state.titleMsg = t('app.slot.exported');
      }
      break;
    }
    case 'continue': {
      const saved = loadGame(localStorage, v || undefined);
      if (!saved) break;
      state.campaign = saved.campaign;
      state.party = saved.campaign.party;
      rng.setState(saved.rng.getState());
      state.seen = new Set(saved.campaign.collection);
      state.dungeon = saved.dungeon;
      state.battle = null;
      state.roll = null;
      state.flash = null;
      state.dIntro = false;
      state.campView = 'camp';
      state.campSel = null;
      state.campUps = [];
      state.campCard = null;
      state.unboxOpen = false;
      state.screen = saved.dungeon ? 'dungeon' : 'camp';
      break;
    }
    case 'to-title-keep':
      state.confirmDelete = null;
      state.titleMsg = null;
      state.screen = 'title';
      break;
    case 'to-title':
      if (state.campaign) deleteSave(localStorage, state.campaign.id);
      state.campaign = null;
      state.screen = 'title';
      break;
    case 'camp-buy': {
      const h = state.campaign!.party[i];
      const item = shopItems().find((x) => x.id === v);
      if (h && item) buy(h, item);
      break;
    }
    case 'camp-sell': {
      const h = state.campaign!.party[i];
      if (h) sell(h, v as never);
      break;
    }
    case 'camp-fork': {
      const fork = chapterOf((state.campaign?.chapter ?? 2) - 1)?.fork;
      if (fork && fork.options.includes(v)) state.campaign!.flags[fork.id] = v;
      break;
    }
    case 'camp-hero':
      state.campSel = state.campSel === v ? null : v;
      break;
    case 'camp-tab':
      state.campTab = v as HeroTab;
      break;
    case 'camp-view':
      state.campView = v as CampView;
      state.flash = null;
      break;
    case 'book-page':
      state.bookPage = v as BookPage;
      break;
    case 'to-training':
      state.flash = null;
      state.screen = 'arena';
      break;
    case 'to-camp':
      state.flash = null;
      state.campView = 'camp';
      state.screen = 'camp';
      break;
    case 'train-chapter':
      state.trainChapter = Number(v);
      state.trainMonster = null;
      break;
    case 'train-pick':
      state.trainMonster = v;
      break;
    case 'relic-on': {
      const h = state.campaign?.party.find((x) => x.id === state.campSel);
      if (h && state.campaign) equipRelic(state.campaign, h, v);
      break;
    }
    case 'relic-off': {
      const h = state.campaign?.party.find((x) => x.id === state.campSel);
      if (h) unequipRelic(h, v);
      break;
    }
    case 'unbox-open':
      state.unboxOpen = true;
      break;
    case 'unbox-next':
      state.campaign?.relicsNew.shift();
      state.unboxOpen = false;
      break;
    case 'back-arena':
      state.battle = null;
      state.more = false;
      state.talkOpen = false;
      state.screen = 'arena';
      break;
    default:
      return;
  }
  render();
}

/** Random species, class and background (the hero's name and settings stay). */
function randomizeDraft(d: HeroDraft): void {
  d.speciesId = rng.pick(SPECIES).id;
  d.classId = rng.pick(CLASSES).id;
  d.backgroundId = rng.pick(BACKGROUNDS).id;
  d.extraWeaponId = '';
  if (!d.name.trim()) d.name = pickName(state.drafts.map((x) => x.name), rng);
}

function chooseAction(index: number): void {
  const opt = actionOptions(state.battle!)[index];
  if (!opt?.enabled) return;
  if (opt.targets && opt.targets.length > 1) {
    state.picking = opt;
    return;
  }
  doAction(opt.action);
}

function withTarget(action: Action, target: string): Action {
  return 'target' in action ? { ...action, target } : action;
}

function doAction(action: Action): void {
  const b = state.battle!;
  const spec = buildCheck(b, action);
  if (!spec) {
    state.more = false;
    state.talkOpen = false;
    commitAction(action, undefined, undefined, null);
    return;
  }
  const hero = currentHero(b);
  startRoll(hero, spec, (result) => afterAttackRoll(action, result, d20Show(spec, result, hero, true)));
}

function startRoll(hero: Hero, spec: CheckSpec, onDone: (result: CheckResult) => void): void {
  state.roll = { hero, spec, onDone, phase: state.diceMode === 'virtual' ? 'ready' : 'enter', entered: [null, null] };
}

function afterBattleStep(): void {
  const b = state.battle!;
  if (b.outcome === 'won' || b.outcome === 'befriended') {
    state.seen.add(b.monster.id);
    if (state.campaign && !counted.has(b)) {
      counted.add(b);
      recordWin(state.campaign, b.monster.id);
    }
  }
  state.more = false;
  state.talkOpen = false;
}
/** Battles already counted as a win for the training grounds. */
const counted = new WeakSet<Battle>();

/** Shake the dice for a moment, then show the real roll. */
function startRolling(): void {
  const r = state.roll!;
  r.phase = 'rolling';
  render();
  const count = d20Count(r.spec);
  const final = Array.from({ length: count }, () => rollD20(rng));
  let ticks = 0;
  const timer = setInterval(() => {
    const box = document.getElementById('rolling-dice');
    ticks++;
    if (box && ticks < 10) {
      sfx('tick');
      box.innerHTML = final.map(() => (state.screen === 'battle' ? sdie(rng.int(1, 20), 'shake') : dieHtml(rng.int(1, 20), 'shake'))).join('');
      return;
    }
    clearInterval(timer);
    showDice(final);
    render();
  }, 80);
}

function showDice(rolls: number[]): void {
  const r = state.roll!;
  const hero = r.hero;
  r.result = evaluateCheck(r.spec, rolls, rng);
  if (r.result.luckyPending && !r.luckyUsed) {
    r.phase = 'lucky';
    return;
  }
  if (hero.mathMode === 'quiz') {
    r.choices = quizChoices(r.result.total, rng);
    r.phase = 'quiz';
  } else {
    r.phase = 'result';
    sfx('land');
    autoContinue(r);
  }
}

/** One continue for every finished roll (the button, or by itself on the stage when there is nothing to decide). */
function finishRoll(): void {
  const r = state.roll;
  if (!r || !r.result) return;
  state.roll = null;
  if (!r.result.success && earnCourage(r.hero)) state.dungeon?.log.push({ key: 'dlog.courage', params: { hero: r.hero.name }, tone: 'good' });
  r.onDone(r.result);
  render();
}

/** On the battle stage a roll with nothing left to decide moves on by itself after a moment. */
function autoContinue(r: RollState): void {
  if (state.screen !== 'battle' || r.phase !== 'result') return;
  const res = r.result!;
  if (!res.success && rerollSources(r.hero).length) return;
  window.setTimeout(() => {
    if (state.roll === r) finishRoll();
  }, 1300);
}
