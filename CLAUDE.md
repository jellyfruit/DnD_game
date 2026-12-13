# CLAUDE.md

Token rule: read ONLY what the task needs. Do not open every doc.
1. `SPEC.md` — core spec (stack, cartridge layout, stats, guardrails) + index of `docs/spec/*`. Source of truth.
2. `docs/DESIGN.md` — approved decisions (§0–10) + index of `docs/design/*`. Spec wins on conflict.
3. Then open only the phase/topic file you need (map → `docs/spec/09-map-engine.md` + `docs/design/14-tileboard.md` (+ `12-map-engine.md` for scene-chain/supply rules); Uncharted → `docs/spec/05c-uncharted-mode.md`; feel/animation/audio → `docs/spec/game_feel_spec.md`; art/puppet/assets → `docs/spec/art_asset_spec.md`; layout/screens → `docs/spec/ui_layout_spec.md` (+ `layout_priority_spec.md` for desktop/mobile fallback); starbell → `docs/design/11-phase3-starbell.md`). Types: read `src/types/engine.ts`, not `docs/spec/07-types.md`.
4. One task = one fresh session; don't read large JSON in `public/modules/` unless the task edits it.

Rules:
- `src/engine/`, `src/components/stage/`, `src/components/map/`, `src/store/` are genre-neutral: no genre nouns, stat aliases, item ids or biome names. Everything genre-specific lives in `src/modules/<id>/`.
- Engine code is pure TypeScript (no React), takes an injected RNG, and every rule has a Vitest test.
- Don't edit section A of `src/types/engine.ts` (copied from SPEC §7). Additions go in section B with a DESIGN.md reference.
- Not covered by SPEC or DESIGN → stop and ask for a design decision.
- Output only changed files/diffs; keep explanations ≤3 bullets.
- Before pushing: `npm run typecheck && npm test && npm run build`.
- Old v1 game: branch `archive/legacy-v1` (story source only).
