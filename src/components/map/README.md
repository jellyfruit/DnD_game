# src/components/map — MapBoard (SPEC §9.6, DESIGN §12)

Genre-neutral. All labels, colours, icons and terrain names come from the cartridge (`theme`, `manifest.stats`, the board definition) or `ui-text/en.ts`.

- `MapBoard.tsx` the MAP_VIEW screen: status bar 10% / canvas 72% / Storyteller banner 18%.
  - `route`: SVG path layer over a parchment fallback (or `backgroundAssetKey`), nodes at `x%, y%` (72 px discs).
  - `grid`: CSS grid of square cards (min 72 px) with a 3D `rotateY` flip; face-down shows the terrain hint, face-up the node and a cleared stamp.
  - First tap only selects (banner shows title, hook, up to 2 stat icons); the big button (Explore / Enter / Flip Tile) confirms. No pan or zoom.
  - The party token glides 400 ms with footprint dots; a finished region ripples across its tiles.
- `RetreatModal.tsx` grid "Early Retreat" question.

The component is a pure view: rules live in `engine/mapEngine.ts`, state in the store (`selectNode`, `confirmTravel`, `goToCamp`, `retreat`).
