> ⚠️ **已過時（2026-12-12）。** 實際格式以 `src/engine/types.ts`（和 `dungeon.ts` 的 `Chapter`、`data.ts` 的 `PackManifest`）為準，並由 `npm run validate-pack` 檢查。新內容請拿現有的 `data/packs/*` 當範本，見 [../ARCHITECTURE.md](../ARCHITECTURE.md) §5。

# 資料格式（JSON）

> **整理日期：** 2026-12-10。例子是「形狀」，欄位之後寫程式時可以微調；改了要同步更新這份文件
> 所有顯示文字都用 i18n key（例如 `"name": "monster.goblin.name"`），這裡為了好讀直接寫英文

## 1. 種族 `species.json`
```json
{ "id": "dwarf", "emoji": "🪓", "size": "medium", "speed": 6,
  "darkvision": 120,
  "traits": ["dwarvenResilience", "dwarvenToughness", "stonecunning"],
  "unlock": null }
```

## 2. 職業 `classes.json`
```json
{ "id": "fighter", "emoji": "🛡️", "hitDie": 10,
  "primary": ["str", "dex"],
  "standardArray": { "str": 15, "con": 14, "dex": 13, "wis": 12, "cha": 10, "int": 8 },
  "saves": ["str", "con"],
  "kit": { "armor": "chainMail", "shield": true, "weapons": ["longsword"], "items": ["potion"] },
  "features": { "1": ["secondWind", "fightingStyle"], "2": ["actionSurge"], "3": ["subclass:champion"],
                "4": ["asi"], "5": ["extraAttack"] },
  "unlock": null }
```
- `features` 的每個 id 對應 `src/engine/features/` 的處理，加上 `tier`（第幾階才顯示正式名稱）

## 3. 背景 `backgrounds.json`
```json
{ "id": "acolyte", "abilityChoices": ["int", "wis", "cha"], "skills": ["insight", "religion"] }
```

## 4. 怪物 `monsters.json`
```json
{ "id": "goblin", "emoji": "👺", "kind": "minion", "chapter": [1],
  "ac": 13, "attack": 4, "damage": "1d4",
  "talk": { "dc": 12, "reaction": "leavesWithClue" },
  "weakness": [{ "if": "bribe:2", "effect": "autoSuccess" }],
  "mods": { "blunt": "advantage" },
  "personality": true,
  "intents": null }
```
- 菁英 / 魔王多 `"baseHp"`、`"targetRounds": 3`、`"intents": ["club:front", "guard", "club:front"]`（有規律就照順序）

## 5. 個性標籤 `personalities.json`
```json
{ "id": "greedy", "emoji": "😋", "effect": [{ "if": "give:food|gold:2", "effect": "befriend" }] }
```

## 6. 章節 `chapters/1-goblin-cave.json`
```json
{ "id": "goblinCave", "chapter": 1, "mechanic": "torchWick",
  "zones": { "mouth": { "tiles": { "corridor": 3, "monster": 2 }, "monsters": ["rat", "bats"] } },
  "boss": "goblinKing", "bossDistance": [5, 6],
  "roomPool": { "fixed": ["bridge", "prisoner"], "draw": 3, "pool": ["shadowMatch", "chefSoup", "codeDoor", "armory"] },
  "events": ["talkingCoin", "lostHatSprite"],
  "loot": [{ "type": "weapon", "id": "warhammer" }],
  "branches": [{ "id": "riverPath", "next": 2, "modifiers": { "zones": "+water" } },
               { "id": "huntersTrail", "next": 2, "modifiers": { "traps": "+2" } }] }
```

## 7. 劇情房、謎題、事件、任務、徽章
```json
// 擲骰房
{ "id": "bridge", "type": "check", "zone": "mouth",
  "options": [{ "id": "climb", "ability": "str", "skill": "athletics", "dc": 13 }],
  "success": ["star"], "fail": ["hurt:1d4", "back"] }

// 謎題房：產生器在 src/engine/puzzles/<kind>.ts
{ "id": "chefSoup", "type": "puzzle", "kind": "sumToTarget",
  "params": { "target": [5, 9], "ingredients": { "chili": 3, "mushroom": 2, "ratTail": 1 } },
  "bruteForce": { "ability": "cha", "dc": 13 },
  "reward": { "solved": ["star", "loot"], "forced": ["loot"] } }

// 走廊事件卡
{ "id": "talkingCoin", "chapter": null, "check": null, "effect": ["gold:1", "nextStealth:disadvantage"] }

// 祕密任務：條件是遊戲事件的計數
{ "id": "peacemaker", "when": { "event": "monster.defeated", "where": { "byWeapon": false }, "count": 1 },
  "reward": { "badge": "peacemaker", "party": "heal:1d4" } }

// 徽章
{ "id": "dragonFriend", "when": { "flag": "babyDragonFriend" }, "unlocks": "class:sorcerer" }
```

## 8. 存檔
```json
{ "version": 2,
  "profile": { "bestiary": { "goblin": "mastered" }, "badges": ["dragonFriend"],
               "trinkets": ["singingShell"], "heroArt": ["data:image/png;base64,…"],
               "unlocks": ["class:sorcerer"], "endings": ["shareTheLight"] },
  "campaigns": [{
    "id": "c1", "name": "Dad & Me", "status": "active",
    "chapter": 2, "half": 1, "route": ["riverPath"],
    "flags": { "babyDragonFriend": true, "bramRescued": true },
    "friends": ["fox"], "gold": 12, "campUpgrades": ["bigCampfire"],
    "heroes": [{ "id": "h1", "name": "Mia", "species": "elf", "class": "rogue", "background": "criminal",
                 "level": 2, "abilities": { "str": 8, "dex": 17 }, "hp": 14, "maxHp": 16,
                 "inventory": { "armor": "leather", "weapons": ["shortsword", "shortbow"], "items": ["potion"] },
                 "stars": 3, "inspiration": false, "courage": 1, "quirk": "Afraid of spiders" }],
    "session": { "rngSeed": 12345, "rngState": 987, "wick": 7, "map": "…", "turn": 14 },
    "log": [{ "t": 1, "event": "monster.defeated", "params": { "id": "goblin" } }] }],
  "settings": { "tone": "adventurous", "diceMode": "physical", "breakReminder": true } }
```
