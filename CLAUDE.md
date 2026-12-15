# CLAUDE.md

Adventure Engine: genre-agnostic, turn-based co-op tile adventure. Preact + TypeScript + Vite, static build on GitHub Pages.

## Rules
- `docs/ENGINE.md` overrides `docs/SPEC.md`. If neither covers a case, **stop and ask**; never decide a design question in code.
- One task per PR. Read the task ticket first; do only what it says. Out of scope means out of scope.
- Tests first. Rules from ENGINE.md become tests.
- Engine (`src/engine`, `src/components`) is genre-agnostic: all labels and text come from the cartridge in `public/modules/<id>/` or from `src/i18n/en.json`. No genre words (see `scripts/genre-words.txt`).
- Engine is pure: no `preact`, no DOM, no `Math.random`, no `Date` (ENGINE.md section 1). Randomness comes from the seeded RNG in state.
- Target desktop, phone and iPad browsers. No orientation lock. Touch targets at least 64px (SPEC.md 10.1).
- UI strings go through `t(key)`; never hard-code text in components.
- Small single-purpose files, aim under 300 lines.
- Output diffs only; never reprint unchanged files.
- Done = `npm run check` green (typecheck + lint + guard + test), and `npm run build` passes.

## Commands
- `npm run check` one command used locally and by CI
- `npm run dev` / `build` / `preview` / `test` / `lint` / `typecheck` / `guard`

## File map
- `docs/SPEC.md` product spec; `docs/ENGINE.md` engine design (wins); `docs/WORKFLOW.md` how we work
- `src/engine/core` state, actions, FSM, events (ENGINE.md section 1)
- `src/engine/rules` rng, checks, effects, conditions
- `src/engine/systems` party, map, combat, puzzle, camp, loot, turn
- `src/engine/cartridge` schemas, loader, validator
- `src/engine/persistence` autosave, slots, roster, export (only place allowed to use localStorage)
- `src/engine/version.ts` `ENGINE_VERSION`
- `src/components` Preact UI, renders from `getAvailableActions`, holds no rules
- `src/i18n` `en.json` and `t(key, params?)`
- `public/modules/<id>/` cartridges (game content)
- `scripts/guard.mjs` architecture guard; `scripts/genre-words.txt` banned words; `scripts/__fixtures__/` guard test fixtures
- `.github/workflows` CI (`ci.yml`) and Pages deploy (`deploy.yml`)
