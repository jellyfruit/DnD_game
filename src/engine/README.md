# src/engine — genre-neutral rules (no React, no genre nouns)

Phase 1: `moduleLoader.ts`, `diceEngine.ts`, `saveManager.ts`. Phase 4: `expeditionEngine.ts`.
Pure functions with injected RNG; every rule is unit-tested in `tests/`.
Phase 3.5: `mapEngine.ts` (route/grid rules, scene ownership, region bonus, supply) and `mapValidate.ts` (campaign.json `mapBoards` checks, called by the loader). DESIGN §12.
