# GAME FEEL & JUICE SPECIFICATION (iPad Touch & Visual Feedback)

> **Instruction for Claude Code:** Apply these timing, spring physics, and procedural Web Audio rules across `TileBoard`, `DiceRoller`, `MathChallenge`, and `BattleStage`. Keep all visual/audio triggers genre-agnostic (driven by cartridge theme colors and action preset keys).

---

## 1. Global iPad Touch & Input Feel
* **Tactile Button Press:** All interactive cards, action buttons, and math choices must use spring physics:
  * `onPointerDown`: `scale: 0.94`, `y: 3px` (compresses bottom shadow).
  * `onPointerUp`: Spring back (`stiffness: 500, damping: 25`) to `scale: 1.0, y: 0` + play `sfx_tap`.
* **Action Lock (Debounce):** While dice roll, math verification, or combat animations are playing, lock action controls (`pointer-events: none`, `opacity: 0.6`) to prevent accidental double-triggers.

---

## 2. `TileBoard` (Karak-Style Tile-Flip Pacing)
Total flip sequence ≈ `1.1s`:
1. **Tap 1 (Focus Preview):** Tile elevates (`scale: 1.06, y: -6px`) with a soft pulsing theme border; bottom Storyteller preview slides up in `220ms`.
2. **Tap 2 (Travel & Flip):**
   * Party Token hops along an arc (`350ms` ease-out) to the tile edge, spawning 3–4 dust particles on landing.
   * Tile performs a 3D `rotateY(180deg)` flip (`450ms`: `150ms` slight lift anticipation + `300ms` brisk flip with subtle overshoot).
   * **Reveal Beat (`450ms` pause):** Burst particle feedback based on node `kind` (e.g., red pulse for encounter, gold sparkles for treasure, warm embers for camp) before transitioning to `ENCOUNTER_VIEW` or `CAMP_VIEW`.

---

## 3. `DiceRoller` & `MathChallenge` Chain
1. **Roll Physics (`900ms`):** Support both press-drag-release throw and single tap. Dice tumbles with 3–4 decelerating bounce ticks (`sfx_dice_bounce`).
2. **Advantage / Disadvantage (`250ms` settle):** Both `d20`s land side-by-side; the chosen die scales up (`1.2x`) with a theme glow while the discarded die shrinks (`0.8x`, `opacity: 0.35`).
3. **Nat 20 / Nat 1 Drama:**
   * `Nat 20`: `150ms` hit-stop + golden radial burst + `sfx_crit`.
   * `Nat 1`: Comedy wobble animation + floating sweat/question icon (`sfx_fumble`).
4. **Math Quiz Energy Chain (Mode A):**
   * Stat modifier badges fly into the equation bar (`300ms`, e.g., `14 + 3 = ?`).
   * **Correct Choice:** Button flashes emerald (`250ms`), equation snaps into final sum (`17`), and fires an energy beam straight into the active character—immediately triggering their action animation with zero dead air.
   * **Wrong Choice:** Button shakes horizontally (`x: [-8, 8, -6, 6, 0]`, `300ms`), turns disabled/muted, and lets the child pick from remaining choices with zero HP penalty.

---

## 5. `BattleStage` (Pokémon-Style 3-Beat Action Sequence)
* **Idle Breathing:** Active hero and enemy/target run asynchronous subtle vertical bobbing loops (`2.4s` ease-in-out).
* **3-Beat Action Sequence (`1.2s` total):**
  1. **Anticipation (`0–250ms`):** Active puppet pulls back slightly (`x: -14px, scaleX: 0.95`).
  2. **Execution (`250–650ms`):** Executes cartridge-specified `motion` (`lunge` forward `+80px` with slash arc, or `cast_channel` firing a themed `projectile_arc` toward the target).
  3. **Impact & Shield Break (`650–1200ms`):** Target flashes white (`100ms`), recoils (`x: +24px`), and triggers subtle stage shake (`4px`). If a boss shield layer breaks, animate the shield icon splitting into two halves that drift outward and fade.
* **Tag-In Swap (`350ms`):** Active puppet slides out left while the newly selected party member bounces in from the left with dust/spark particles.
* **Idle Touch Toys:** Tapping background props (lanterns, bushes, creatures) while the adult reads triggers playful micro-wobbles without advancing story state.

---

## 6. Zero-Asset Procedural Web Audio (`src/engine/soundEngine.ts`)
Unlock `AudioContext` on first pointer event. Synthesize lightweight fallback sounds when cartridge audio files are omitted:
* `sfx_tap`: Crisp `60ms` filtered wood-click transient.
* `sfx_tile_flip`: `120ms` band-pass noise swoosh + soft thud.
* `sfx_dice_bounce`: Multi-tap triangle wave (`300Hz → 180Hz`) ending in a clear chime.
* `sfx_math_ok` / `sfx_crit`: Bright major arpeggio (`C5 - E5 - G5 - C6`).
* `sfx_math_retry`: Gentle low marimba double-tap (`E3 → C3`, non-punitive).
* `sfx_hit` / `sfx_shield_break`: Low punch thud + high crystalline shimmer.
* **Storyteller Ducking:** Automatically attenuate SFX/ambient volume to `30%` while the Storyteller scroll is expanded for reading.
