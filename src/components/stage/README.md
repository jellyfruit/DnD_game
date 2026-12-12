# src/components/stage — face-off stage, puppets, VFX

Genre-neutral. Every label, colour and icon comes from the loaded cartridge or `ui-text/en.ts`.

- `Stage.tsx` top 65%: backdrop, hotspots, hero vs target, party dock (switch / help / give item). Plays the store's `StageEvent` batches beat by beat.
- `Puppet.tsx` paper puppet, CSS keyframes per `PuppetMotionId`.
- `VfxLayer.tsx` projectile_arc / radial_burst / status_float (screen_shake lives on the stage element).
- `StoryScroll.tsx` bottom 35%: prose, cues, outcome line, choices. `CheckPanel.tsx` replaces the choices while a check is open.
- `sfx.ts` synthesized cues; the AudioContext unlocks on the first touch and every call is a silent no-op before that.
