## **4\. Dual-Zone iPad Stage, Data-Driven Motions & VFX Presets**

### **4.1 Dual-Zone Landscape Layout (1194 x 834 Baseline)**

* **Top 65% — Magical Face-Off Stage:**  
  * **Scene Backdrop & Interactive Hotspots:** Genre-styled background with 2–4 tappable hotspots (xPercent, yPercent) that trigger curious animations/sounds while the Storyteller reads.  
  * **Pokémon-Style Center Face-Off:** Active Hero on the left-center facing the Encounter Target (enemy, hazard, lock, or mystery object) on the right-center, with HP/pool bars, active status tokens, and multi-layer shield meters.  
  * **Side / Bottom Party Dock:** Shows remaining 1–3 heroes with **Switch Active Hero**, **Party Assist** (grants bonus or Advantage with a visual aid beam), and **Pass Item** (hands a quick-slot item to the Active Hero).  
* **Bottom 35% — Collapsible Storyteller Scroll:**  
  * Displays rich children's fantasy/genre novel prose, inline keyword badges, **Storyteller Cues** (tone, action\_prompt, sound\_effect), and large touch choice buttons showing the required **Stat Badge** and difficulty stars.

### **4.2 Standardized Puppet Motions & Data-Driven VFX Presets**

Scenes and choices reference standardized motion verbs and VFX presets so any cartridge can drive animations purely through data:

* **Puppet Motion Verbs (PuppetMotionId):** idle, lunge, cast\_channel, shield\_up, sneak, investigate, celebrate, stumble.  
* **VFX Presets (VfxSpec):**  
  * projectile\_arc: Launches a colored/icon projectile along a curve from source to target (fireball, laser bolt, magnifier beam, grappling line).  
  * radial\_burst: Expands a ring/spark burst around a character or target (spell sigil, EMP pulse, clue flash, heal aura).  
  * status\_float: Floats an expressive icon above a character/target (music note, question mark, heart, gear, lightning, Zzz).  
  * screen\_shake: Applies directional micro-shake to the stage (intensity: 'light' \| 'medium' \| 'heavy').

