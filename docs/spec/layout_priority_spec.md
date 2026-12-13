# LAYOUT PRIORITY: IPAD LANDSCAPE PRIMARY, SAFE DESKTOP/MOBILE FALLBACK

> **Instruction for Claude Code:** Optimize UI layout and touch sizing primarily for iPad landscape viewports while ensuring desktop browsers and mobile portrait/landscape viewports remain playable with zero clipped controls or horizontal overflow. Output ONLY modified files or diffs; NEVER reprint unchanged files.

1. **Primary Target (iPad Landscape):** Prioritize generous touch targets (`>= 64px`), clear visual hierarchy for `TileBoard`, `DiceRoller`, `MathChallenge`, and `BattleStage`, and comfortable Storyteller text readability.
2. **Safe Fallback (Desktop & Mobile):**
   - Use `100dvh`, `env(safe-area-inset-*)`, and `clamp()` sizing so nothing clips on mobile browser bars or small screens.
   - Center the main stage within a `max-width` container on wide desktop screens to avoid over-stretching combatants or lines.
   - Allow scrollable or compact stacked/tabbed controls on narrow/short mobile viewports so every button stays reachable and playable.
