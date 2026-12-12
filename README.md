# Dice & Dungeons (working title)

A co-op dice adventure for kids (7+) and grown-ups. Architecture and where things go: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Design index: [docs/README.md](docs/README.md).

**Current stage: M1.** Build a party (1–4 heroes, race + class), practise in the Training Grounds, then explore Chapter 1, the Goblin Cave: flip tiles, follow clues, and beat the Goblin King.

## Run it

```powershell
npm install
npm run dev
```

Open http://localhost:5173.

## Other commands

- `npm test`: rule tests (dice, heroes, combat)
- `npm run typecheck`: type-check
- `npm run build`: production build into `dist/`

## Where things are

- `data/genres/<genre>/` and `data/packs/<pack>/`: rules content and adventure packs (JSON). Change numbers here to rebalance.
- `src/engine/`: game rules (no UI code; tested in `tests/`)
- `src/i18n/en.ts`: all on-screen English text. Chinese will go in `zh.ts` with the same keys.
- `src/ui/`: screens and styles
