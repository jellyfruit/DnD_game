# src/store — Zustand stores (Phase 1+)

Holds the loaded cartridge, the active save slot and the current encounter state. No genre nouns.

Phase 3.5: `slot.view` (`map` / `encounter` / `camp`) and `slot.map` drive the play screen. `advance()` returns to the board when a choice leaves a tile (`"@map"` or another tile's entry scene); `selectTile` / `confirmFlip` / `goToCamp` / `retreat` run the board. A path tile reads its event into `pathBanner`, or (search events) adds run-time `pe-` scenes to the cartridge until the party leaves the tile. `travelDelayMs` (5th argument of `createGameStore`, 0 in tests) is how long the token glides before the scene opens.
