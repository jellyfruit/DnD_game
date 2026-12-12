# CLAUDE.md

Read before any work:
1. `SPEC.md` — the product spec (source of truth).
2. `docs/DESIGN.md` — approved decisions that fill the spec's gaps. Spec wins on conflict.

Rules:
- `src/engine/`, `src/components/stage/`, `src/components/map/`, `src/store/` are genre-neutral: no genre nouns, stat aliases, item ids or biome names. Everything genre-specific lives in `src/modules/<id>/`.
- Engine code is pure TypeScript (no React), takes an injected RNG, and every rule has a Vitest test.
- Don't edit section A of `src/types/engine.ts` (copied from SPEC §7). Additions go in section B with a DESIGN.md reference.
- If something is not covered by SPEC or DESIGN, stop and ask for a design decision instead of inventing one.
- Before pushing: `npm run typecheck && npm test && npm run build`.
- The old v1 game lives on branch `archive/legacy-v1`; use it only as story source material.
