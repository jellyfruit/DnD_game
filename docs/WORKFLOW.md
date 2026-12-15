# Workflow

The 10-point workflow approved by David.

1. **Contract first.** For each PR, Opus writes the types, function signatures and acceptance tests. David approves them. Sonnet then fills in the implementation.
2. **Tests first.** Rules from `docs/ENGINE.md` become tests before code. Later, a golden full playthrough test with a fixed seed is added.
3. **One command.** `npm run check` = typecheck + lint + guard + test. CI runs the same command. A red check blocks merge.
4. **Automatic guards** (`npm run guard`, `scripts/guard.mjs`). `src/engine/**` may not import `preact` or `src/components`, may not use DOM APIs (`localStorage` only in `src/engine/persistence`), and may not use `Math.random` or `Date`. `src/engine/**` and `src/components/**` may not contain genre words from `scripts/genre-words.txt`. Violations print file:line and the rule broken, and exit non-zero.
5. **Short `CLAUDE.md`** acts as a file map and rule list. Details are only linked to `docs/ENGINE.md` sections, never copied.
6. **Small, single-purpose files.** Aim for under 300 lines each.
7. **Task tickets** with goal / files to read / files to change / acceptance tests / out of scope. They are stored outside the repo by the coordinator.
8. **`.claudeignore`** excludes big files (lockfile, `dist`, `node_modules`, assets). Tests use a tiny fixture cartridge, not the full game content.
9. **Output only diffs.** Never reprint unchanged files.
10. **Stop and ask.** When `docs/ENGINE.md` does not cover a case, stop and ask instead of deciding. Opus reviews core PRs (FSM, combat, map) against `docs/ENGINE.md` before merge.
