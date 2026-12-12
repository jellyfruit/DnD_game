# src/store — Zustand stores (Phase 1+)

Holds the loaded cartridge, the active save slot and the current encounter state. No genre nouns.

Phase 3.5: `slot.view` (`map` / `encounter` / `camp`) and `slot.map` drive the play screen. `advance()` returns to the map when a choice leaves a node (`"@map"` or another node's entry scene); `selectNode` / `confirmTravel` / `goToCamp` / `retreat` run the map. `travelDelayMs` (5th argument of `createGameStore`, 0 in tests) is how long the token glides before the scene opens.
