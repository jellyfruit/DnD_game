# src/components/map — TileBoard (SPEC §9.6, docs/design/14-tileboard.md)

Genre-neutral. All labels, colours, icons and terrain names come from the cartridge (`theme`, `manifest.stats`, the board definition, `pathEvents`) or `ui-text/en.ts`.

- `TileBoard.tsx` the MAP_VIEW screen: status bar 10% / grid 70% / Storyteller + action bar 20% (docs/spec/ui_layout_spec).
  - One CSS grid of square cards (min 72 px) with a 3D `rotateY` flip. Story tiles come from the board, every other cell is a path tile.
  - Sealed story tiles (`requires`, boss clue gate) show a lock; tapping one explains why in the banner and offers no Flip button.
  - Tap 1 selects (banner: title, hook, up to 2 stat icons); the big "Flip & Explore" button confirms. A flipped path tile reads its event in the banner; a hint flashes an arrow beside the token.
  - The party token glides 400 ms with footprint dots; a finished region ripples across its tiles. No pan or zoom.
- `RetreatModal.tsx` "Early Retreat" question (boards that spend supply).

The component is a pure view: rules live in `engine/mapEngine.ts`, state in the store (`selectTile`, `confirmFlip`, `goToCamp`, `retreat`).
