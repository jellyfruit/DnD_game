### **5.3 Post-Campaign Unlock: Replayable Expedition Mode (uncharted.json)**

Completing a cartridge's Main Campaign unlocks its **Replayable Expedition Mode** (with an optional settings override for testing), supporting both **Legend Party** (imported campaign heroes/stickers) and **Fresh Recruits** runs:

* **Mist-Shrouded Tile Grid:** Generates a 6x4 or 7x5 grid from a starting Safe Hub tile with biome edge hints; players collect 2–3 Relic/Clue tiles to unlock the **Realm Guardian** tile.  
* **Map Rendering:** The grid is the universal `TileBoard` in `expedition` mode (§9); main campaign chapters use the same board in `campaign` mode.  
* **Shared Supply & Safe Extraction vs. Emergency Retreat:** Revealing new tiles spends 1 unit of the cartridge's expedition supply (torchlight / supplyLabel); hitting 0 applies **Pitch/Low-Supply Disadvantage**. Players may **Safely Extract** to bank all XP, currency, and loot, or suffer **Emergency Retreat** (keeping XP and stickers while losing unbanked loot).  
* **Vanguard Fatigue Rotation:** Acting as the lead hero for 2 consecutive tiles applies **Winded** (\-1 to checks) until resting on the bench for 1 tile or using a recovery item.  
* **Randomized World Modifiers & Two-Layer Shield Bosses:** Each run draws 1–2 world modifiers that shift stat bonuses, advantage/disadvantage rules, and prose atmosphere. Bosses feature **2 shield layers** that deflect mismatched attacks and call for specific attributes/tags or teammate swaps to crack, followed by **3-Part Modular Storyteller Prose** (atmosphereLead \+ encounterDetail \+ storytellerCue).

