## **9\. Universal Map Engine: Route Map & Tile-Flip Grid (Addendum, 2026-12-12)**

> Merged from David's SPEC addendum. Keep the core engine strictly genre-agnostic: all map visuals, labels and node types come from the active Story Cartridge JSON. Where this section leaves a gap, docs/DESIGN.md §12 fills it.

### **9.1 Design Goals & Architectural Separation**

The Map System is a **single, reusable engine component (`MapBoard`)** that renders one of two layout modes, chosen by the active Story Cartridge:

1. **Chapter Route Mode (`route`):** A storybook journey map for main campaign chapters (nodes connected by paths, footprints/progress markers, subtle mist over locked nodes, explicit camp/hub nodes).
2. **Tile-Flip Exploration Mode (`grid`):** A fog-shrouded board inspired by *Carac* and *My First Carcassonne*, used by the post-campaign *Uncharted* mode (§5.3) and by optional dungeon/investigation chapters.

**Core Engine Responsibilities:**
* Render the map canvas, tap interactions optimized for iPad touch (pan/zoom where a board does not fit the screen), party token movement, mist/fog overlays, and flip/unlock animations.
* Track node/tile states (`locked` | `available` | `revealed` | `cleared`), the party position, and transitions between `MAP_VIEW` and `ENCOUNTER_VIEW` (the face-off stage + Storyteller scroll of §4) or `CAMP_VIEW`.
* Enforce expedition rules: consuming the shared expedition resource (`supplyLabel`) per revealed tile in `grid` mode, and triggering region-completion bonuses when connected tiles of the same terrain/zone are cleared.

**Story Cartridge Responsibilities (data only):** layout type, background texture/color tokens, node/tile definitions, icons, Storyteller map narration snippets, and the target `encounterId` or `campId` of each node.

### **9.2 Chapter Route Mode (`layoutType: "route"`)**

* **Visual Presentation:** Illustrated parchment / star-chart / sector map defined by the cartridge theme. Nodes are positioned with normalized coordinates (`x`, `y`: 0–100) and linked by `connections: string[]`.
* **Node States:**
  * `locked`: covered by soft mist or a dashed silhouette; not tappable.
  * `available`: gentle pulsing ring; tappable to move the Party Token there.
  * `cleared`: shows a collectible stamp/checkmark badge; revisitable only when `revisitable: true` (e.g. a Camp/Hub node).
* **Storyteller Integration:** Tapping a node shows a **Map Preview Banner** at the bottom with a 1–2 sentence hook for the Storyteller to read aloud, plus **Recommended Stat Badges** so kids can see which party member fits the upcoming challenge.

### **9.3 Tile-Flip Exploration Grid (`layoutType: "grid"`)**

* **Grid Dimensions:** configurable per cartridge/tier (default 6 columns × 4 rows for iPad landscape).
* **Fog & Back-of-Tile Clues:**
  * The party starts on an already-revealed **Base Camp / Entry Tile**.
  * Unrevealed tiles (`locked` or `available`) sit face-down. Tiles adjacent to any `cleared` tile become `available` and glow softly.
  * Face-down tiles show a subtle **back-pattern clue** (`terrainHint`, e.g. `forest`, `ruins`, `crystal`, `sector_bay`, `clue_alley`) so kids and the Storyteller can guess where to explore next.
* **Flip & Resolve Flow:**
  1. Tapping an `available` tile consumes 1 unit of the cartridge's shared expedition resource and plays a **2.5D card-flip animation**.
  2. If the tile holds an encounter, puzzle or hazard, the engine transitions into `ENCOUNTER_VIEW`.
  3. When the encounter resolves, the engine returns to `MAP_VIEW`, marks the tile `cleared`, makes adjacent tiles `available`, and checks for **Region Completion**.
* **Connected Region Completion Bonus (Carcassonne-inspired):** tiles share a `regionId` or `terrainTag`. When every tile of a contiguous cluster (minimum 3 tiles) is `cleared`, the engine plays a celebratory wave across those tiles and grants a small party bonus (e.g. +1 secondary resource restore, or a bonus loot/clue draw).
* **Key / Clue Gate for the Boss Tile:** the Boss / Final Objective tile stays sealed until the party collects `requiredClues` (default 2 or 3) hidden among the grid tiles.

### **9.4 iPad Touch & Child-Friendly Visual Feedback**

* **Large Hit Targets:** every map node or grid tile has a minimum touch target of 64×64 px with clear spacing (stricter than the 48 px rule of §6.5).
* **Party Token Animation:** moving to a node or newly flipped tile glides the Party Token along the path/grid with a trail (footsteps, thruster particles … supplied by the cartridge) before entering the encounter.
* **Tactical Preview Icons (no walls of text):** each available node/tile shows up to **2 circular stat/tag icons** indicating the challenge type (Combat/Hazard, Puzzle/Clue, Treasure/Rest, Boss) without spoiling the twist.
* **Quick Camp / Retreat Button:** a persistent corner button on `MAP_VIEW` returns the party to the nearest unlocked Camp/Hub (`route`) or performs an **Early Retreat with Loot** (`grid`, = Safe Extraction of §5.3) when resources run low.

### **9.5 TypeScript Data Structures (add to src/types/engine.ts section A)**

```typescript
export type MapLayoutType = 'route' | 'grid';

export type MapNodeStatus = 'locked' | 'available' | 'revealed' | 'cleared';

export type MapNodeKind =
  | 'start'
  | 'encounter'
  | 'puzzle_clue'
  | 'treasure_boon'
  | 'camp_hub'
  | 'boss';

export interface MapNodeDefinition {
  id: string;
  kind: MapNodeKind;
  title: string;
  storytellerHook: string;        // Short atmospheric prompt read aloud before entering
  recommendedStats: UniversalStatKey[]; // Circular icon hints on the map
  iconKey: string;
  targetEncounterId?: string;     // Links to an encounter/beat definition in the cartridge
  campId?: string;                // Links to camp/hub configuration if kind === 'camp_hub'
  revisitable?: boolean;

  // Used when layoutType === 'route'
  x?: number;                     // Percentage 0-100
  y?: number;                     // Percentage 0-100
  connections?: string[];         // IDs of connected next nodes

  // Used when layoutType === 'grid'
  row?: number;
  col?: number;
  terrainTag?: string;            // Used for connected region completion bonuses
  backHintIconKey?: string;       // Subtle clue shown on the face-down tile back
  grantsObjectiveClue?: boolean;  // Counts toward unlocking the Boss tile
}

// MapBoardDefinition / MapBoardState: derived in docs/DESIGN.md §12.1 (the addendum
// defines the component props below but not the state shape).
```

### **9.6 MapBoard Component Specification (David, 2026-12-12)**

**Role & Placement:** `MapBoard` is the primary navigation screen (`MAP_VIEW`) between encounters and camp/hub screens. It stays 100% genre-agnostic: all colors, icons, terrain textures and labels come from the active Story Cartridge (`theme` + `MapBoardState`).

**Layout & Viewport (iPad landscape):**
* **Top Status Bar (10% height):** Campaign/Chapter title, party summary badges (mini avatars + vitality/focus bars), shared expedition resource counter (shown when `layoutType === 'grid'`), Objective Clue counter (e.g. `1 / 3`), and a persistent **Camp / Retreat** button.
* **Main Interactive Canvas (72% height):**
  * `route`: an SVG/Canvas path layer connecting nodes (`connections`) over the cartridge map background (`backgroundAssetKey`, or a procedural parchment/grid fallback). Nodes are placed at normalized `(x%, y%)`.
  * `grid`: a centered, responsive CSS Grid (`cols × rows`, default 6×4) of square/rounded cards (min 72×72 px on iPad) with a 3D CSS `rotateY` flip. `locked`/`available` show the back pattern + `backHintIconKey`; `revealed`/`cleared` show the front icon, terrain border and cleared stamp.
  * **Party Token:** a distinct animated pawn/badge on `partyCurrentNodeId` that interpolates (300–450 ms ease-out) whenever the party moves.
* **Bottom Storyteller Preview Banner (18% height):** tapping an `available` (or `revisitable`) node/tile once only **selects** it. The banner shows the node `title`, `storytellerHook`, up to 2 circular `recommendedStats` icons, and a large high-contrast **"Explore / Enter"** button (**"Flip Tile"** in `grid` mode). Confirming moves the token, flips the tile (grid), and transitions to `ENCOUNTER_VIEW` or `CAMP_VIEW`.

```typescript
export interface MapBoardProps {
  boardState: MapBoardState;
  party: CharacterState[];          // = HeroInstance[] in this codebase (DESIGN §12.1)
  theme: CartridgeThemeConfig;
  expeditionResource?: {
    label: string;
    iconKey: string;
    current: number;
    max: number;
  };
  selectedNodeId: string | null;
  onSelectNode: (nodeId: string) => void;      // First tap: focuses node & updates Storyteller banner
  onConfirmTravel: (nodeId: string) => void;   // Second tap ("Enter / Flip"): moves token & launches encounter/camp
  onRequestCampOrRetreat: () => void;          // Opens Camp (route) or Early Retreat modal (grid)
}
```


[image1]: <data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADUAAAAlCAYAAADiMKHrAAABoUlEQVR4Xu3W3ytDYRzH8f0nuzEk5Maf4M4uuGBYS5PZhLVkmbQskR8jRW2jtTZnflwRIxGL+XGDf8HPGyWEiJsPzy50ep4tOxdP7VnPxavW8z17Tu+zndPRrZx9o9Do6IVCIKNEIaNEIaNEIVTU0sknPNPrCGxcMTO1vI9aPHyFd24HzXYvKqqqYSguhT9+yRynJkSUL7CH0XAKbb1+PlHK0RtcwzFEk8/MjDd7/yyfqOXTL7Q6x/7dmAduUQTZ1NzpQ/z4g5nxxDWK/Fpd3nn0ja+mP9NzXjRFRfYfsbB9r0kwcYN6iwtNtkFED56YjWnkXqT3yCa8+5DxYuUcFUu+wOaeQYPVrVmN0Zw+idU1ASX1zmyuRp5g9PezsXSPpC80vUfOUfRCrvzKBWobOxBK3DIzXrhGkb9HnbkHwc1rZsYT1yinLwLP1BqzzhuJKjKUYFI5Z2ZqmqPIDW9qH0Bo646Z8UDueaPJgdKySuj1+j/lv69MLY4h5nhCcxR5KpG3iUxPp3yhOUoEMkoUMkoUMkoUMkoUMkoUMkoUMkoUP1Duqvbo1bbvAAAAAElFTkSuQmCC>

[image2]: <data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACUAAAAlCAYAAADFniADAAACF0lEQVR4Xu2V30uTURjH/U82FCVRGJggQdaFuCudpOIvhorg/JEob6hlTWEoaKllGTUnMZ1TC4TCVkSiQyu7MW+9Csy8CdQkRbGbrz4HBr7n7J3n3cXw4lx82LvvOez5nJ09z5Jef/+Py0YSH1wGlJQsSkoWJSVLQqUml/bQ0u1DWV0n6tsfY/zjtrCHSJiU9/0mcnLt0PqmEFw5gOflArJybmAwuCbsTYjU9NcjlNa2o6DMxZ4jeW3bAPILnZha/qfbb1qKTqn1BjAZ/iusGfHi3U9k2rLReG9Ul7ufhpCadgVD0+u63LTU7OoJOyH/QbHo9YVhtVoFqZ7nn2CxWHB3cE6Xm5YiSMjZ7NFdRSwixY2k+DwuKfq2Wnp86Hj4hj3z6zxUNFrxmFL+xR3Wnmbwhn6huFpDpcvNWp0XOc9ttzdqcUOpQHgfrs4RNjvMQp1DP9Q67RGCXw4FmYuKG+VxXR8xFPyBgvIGjIW2hDWefv8qkpNThOIRKerC83lcUq8+/8EtZysbiPxaNMY+/Ibt6jVUNXTrcq0vgPQMG57NbejyuKTaPH50Db8VciOoGeiKr+c5MLG4y7KZs84tLG+Eo7JZ6GLTUjQ8K+rvs9Pza7EgGXtRNRwVTewvpqTmDm7ai6Nev2kpOjVNc5lRwDPz7ZjNuAdP5tkrvef3EKalEoGSkkVJyaKkZFFSsigpWZSULEpKllPo3Ly28OIjLAAAAABJRU5ErkJggg==>

[image3]: <data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADUAAAAlCAYAAADiMKHrAAAB3ElEQVR4Xu2W2StEURzH5z+ZF8sk5IHy6MWLzIMl61iayS6aREYahpJlLIUYmjSM7YlsWUL2Fzz4B6wlJYSIlx+/qdHt/pJ7jJs503n41O37O/d3z6d7zulopg7eIdDQyINAQEjxgpDiBSHFC1xJTey9gqVrFgbmTklNit9LjW09grVvGbKKrRARFQPBITqwjx+TcVL+Vap76gRyyppILgWlbANr0OLcAVOVXR0p9/YTmJtHwbV5T2qs4OQyC+tJ/h3Ftb3qSE3uv0F+ZeuPjZXgN1IINjWU2mB894XUWPArKfxb5dYhqG6b9jzL60pRVWpk/RaGl66YGFw4h+Rcs2dSro070lgKijtXb0iPJsc6pOZVkRzBvSvvo1hqdPMBCmt6IM1Yw0y83uD5iNHcDu6dZ9Lci3PlGnLKm8n7CSkmiI6NIzmCJ568j2IpeaAUu/sIEtOLwLFwQWpKUXX5sYJLKclQAYPzZ6TGgl9JVdpGwNI5Q3JWfiMVFBwKHe5DUpPCLIUbOKOgDhyLl6TGihIp3PP6jBLQhUWCVqv9IvzzypRd0kjGI8xSeJLhbcKXo9yLEqnfwCz1l+DR3dC/THJf+VcptRBSvCCkeEFI8YKQ4gUhxQtCihcCUuoDEPKWtFAMr6gAAAAASUVORK5CYII=>

[image4]: <data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADUAAAAlCAYAAADiMKHrAAACgElEQVR4Xu2V30uTURjH958MjGKJTSayFkgK/S69yIZLmCVaJiXJsEZmVNuCyhYKNdq0MdRpRhdGWrnKRr/sprroti76/QOioqKom289B94xz3mF97wWdsZ78YF3z3POec9nz3mfYxu9/wuFho0PFAKWlCpYUqpgSamCElIj937gcCwD37ZORlfPJQzd+iKM0/jvpUbufkd9ywE0d0QRu/gUgSNDWLjIAXfFSsTHnwnjiXmV6hl9jIZdYSGeTzh+Ays21CNx+WUuFuy+ALvdDm/jHgz/kebnSEulb39FIDKIgewnISdLdPgRqwIfz6d136mcgBZLTLyA0+WGy12Bs5NvhDnSUuemf6Kx/RjbEJ+TxYhUNP0QnuVr2B+pxfqvvEJpmYdBz/wcaSmCNuPfGdItvQxGpPQ4mppGUdECrN/UzE4OnzclRdVqO9iHvcfPs2c+bxQzUtQ4arcE4Fi8BCfSD4Q8waRSUx9YGWWITzxni9OmBm5+FBbOh8ST194La4QTU/Bu7RDihF4FiK7ecZSUliPSlxVyGrbB7Ge0BHtR1xSUZlWNn7XXpkA30ne+CYtrJDNv0dAWEebT8Sn3VAlxInTmurAOVWZZ5bpZK6Rh6vgR9AFX+3awTsTnjCJz/EikcnUtTo89Yb/pe6bWTqeMH2tKio7SRv/uWS8/oxiVovdU17XMeF8y845VVO9qMSXVHkqh8+SYEJfFiFT/1deoWuuFo9gJZ9nSHMUlLtT4WnU7sLQUfcCbt++fccObxYiUdvnqQfclP56QlqJORiWfSyvXMCJlBmmpvwm17kOxSSE+V+ZV6l9hSamCJaUKlpQqWFKqYEmpgiWlCgUp9RuuNn24sVIb5AAAAABJRU5ErkJggg==>

[image5]: <data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADUAAAAlCAYAAADiMKHrAAACt0lEQVR4Xu2V70tTURjH959sL1pOS8UR6YsCIYuoDLKhm7kUV9NMtGHN38Y2kFJDy2KbIaZtpiRGaZLVEvr5oh8v6kXUm7KCCvoFRVFvvvUcuGOco3DPVtiV++LDvTzPc8+5n3vPeY5h7N4vLDcMfGA5oEtpBV1KK+hSWkETUufu/kT32fsorWpHyZ5mtPRexMjcF6FO4b+Xit7+jtLqDlTUH0F4+hVOTj5H/mYb1q4rQGjqpVBPLKlU79hjOPf7hXgiJyaeIn1VNgoKd2F47jOLNXZPwGg0sj/H1xPSUpGbX+EJjMQnSIWe6CM43G1CPJH+yWfIyLQid/0mDF59z2Jtx6eZlK3ioFBPSEvR+qalQC/E52RRI0UMxT7EPyLNb3e3wmQyMTm+lpCWIuhlymp8bL3zORnUSimQkD8cgyUjiy3b0UXmT0qKBq/tGMCho+Psns+rRUYqMDCHLGsuMlbnoNjViMHZd0KNApOi33t65o0Uoel5FO32sJcavvFJGDgREqf9wI9BX91W3iDECdq7/DjE6J0fKK/rhCU9k4nyecJA/d7t7UNxpVeajYVlMK+0oNLThcitb8LgCoOzb+GsDQjPb9npwpq8fCFO+ILXhHEUuiMPsMKcxto6jc3nk1p+RE/kIbaVVLGzg8+pRc3y6xt/wlo3XZUY/clsax77oAs1rKSkaCntKKtb9PBTixqpIucB1r7pmvgcCdH5RecY/0xSUvW+ITQfuyDEZVEjVd3U/+ecyoE/dD0e83adZ6IlrqYFO7C0FG1g+94WhC+/FnKyqJE6E/uI7Y4abNjqQENnFDWtQZjT0lFo38dyfD0hLUWdjA7CVFq5ghopguYKXnqB9v4ZRmhqXqhJRFrqb0Ib/vCpK0I8VZZU6l+hS2kFXUor6FJaQZfSCrqUVtCltMKylPoNvpx9GCBNJP0AAAAASUVORK5CYII=>

[image6]: <data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADUAAAAlCAYAAADiMKHrAAACMUlEQVR4XmNYcfzX/+GGGdAFhgMe9dRQwaOeGip41FNDBQ9JT9VO3vY/LqcFQxyGh5ynpm+6/9/QzOZ/UGwBhhwMD6in+ldc+h+b3YQhjgsvO/Ltf0hCyX95eXnqemrJoc//C5sX/V+4/z2GHKm4Z+m5/5FpNRjiuHBV/8b/MVmN//UMzajrqeXHfv5PyO8AOwhdjlRMiqdAyS4sqez/5LU3/usbWVDXUyAMcgwoxJYCkwO6HCmYWE+Bkh0omXYvPv1/9rYntPEUKLZy6mb9L+1cCWajyxOLifVU9YTN/7NrZoDtItpT8/e+ASsmBc/Y8vB/UFwh2FEL973DMBgZgxwzd9dLDDOaZu79HxJfjCEOwqC8C9I7Y/OD/6GJpf8X7H0L5oPkCHpq0f4P/9PKJoDTK6nY1Tfmv6qaxv+kwq7/Sw5/wTAchufufP4/NqcZQ79XcPJ/EwsHDHEQbpy+G5y843JbwckOZhZRnkIXIBb3LDn73yc8/f/MLY8w5IjFhJIfKDAc3IP/6xmZw7GOgSm4SFdUUgbzC5oXYugjy1OgpBQYkwdOGuhypGBCnsKGaRZT+Y3z/1f2rscQJxWT4ylQygDVU/5ROTgLKZI9BcrAEalV/2dufYwhRyomxVOgvO8bkQlOdqDkB8IaWnrUSX6g0AG1JnCFEimYFE+Rgkn2FDUxKH/UT92BIU4pHlBP0QqPemqo4FFPDRU86qmhgkc9NVTwqKeGCh711FDBw9JTACqkhQQSzUH5AAAAAElFTkSuQmCC>

