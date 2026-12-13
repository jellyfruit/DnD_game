# src/engine — genre-neutral rules (no React, no genre nouns)

Phase 1: `moduleLoader.ts`, `diceEngine.ts`, `saveManager.ts`. Phase 4: `expeditionEngine.ts`.
Pure functions with injected RNG; every rule is unit-tested in `tests/`.
Phase 4.5: `mapEngine.ts` (unified tile-flip board: seals, path tiles and path events, scene ownership, region bonus, supply) and `mapValidate.ts` (campaign.json `tileBoards` and `pathEvents` checks, called by the loader). See docs/design/14-tileboard.md.
