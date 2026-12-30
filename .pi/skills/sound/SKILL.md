---
name: sound
description: Replace Terraria sound effects with player audio in a Resource Pack.
---

# Replace a sound effect

Follow [mod creation](../mod-creator/SKILL.md) for the proposal,
validation and installation approval.

For background music, follow [music](../music/SKILL.md).

## Find the sound

Use [sounds.tsv](../../../docs/game-data/sounds.tsv) to find the
sound name, resource key and related variants.

Examples:

| Player request | Sound keys |
| --- | --- |
| Change the NPC conversation sound | Sounds/Chat |
| Change the menu opening sound | Sounds/Menu_Open |
| Change the menu closing sound | Sounds/Menu_Close |
| Change the menu selection sound | Sounds/Menu_Tick |
| Change regular digging sounds | Sounds/Dig_0, Dig_1 and Dig_2 |
| Change the common sword swing sound | Sounds/Item_1, Item_18 and Item_19 |

The game can select a random variant and change its pitch.
Replace each applicable variant when the player wants one sound.

Different items can share a sound.
For example, the Iron Broadsword and Iron Pickaxe share
the same swing sounds.

Explain shared changes that affect the request.
For a change limited to one item, check whether a
[code mod](../terraria-modder/SKILL.md) is necessary.

If the table does not explain the behavior,
use [Game Inspector](../game-inspector/SKILL.md).

For example, check `Terraria.ID.SoundID` and
`Terraria.Audio.LegacySoundPlayer.PlaySound`.

## Make the replacement

Run the examples from the workspace root.
Use the attachment's `file://` URL or a local file path.

Terraria loads sound effects from XNB files.
The sound CLI accepts WAV, MP3 and Ogg Vorbis.

Example: extract the original digging sound.

```sh
node tools/sound.mjs extract "Sounds/Dig_0" "your_mods/crystal/.preview/dig_original.wav"
```

Example: replace the NPC conversation sound with a player MP3.

```sh
node tools/sound.mjs pack "<player_mp3_url>" "your_mods/crystal/pack/Content/Sounds/Chat.xnb"
```

Example: replace a menu sound with a local WAV.

```sh
node tools/sound.mjs pack "your_mods/crystal/.preview/chime.wav" "your_mods/crystal/pack/Content/Sounds/Menu_Open.xnb"
```

Example: use the same recording for all three digging sounds.

```sh
node tools/sound.mjs pack "<player_ogg_url>" "your_mods/crystal/pack/Content/Sounds/Dig_0.xnb"
```

```js
import { copyFile } from "node:fs/promises"

const dir = "your_mods/crystal/pack/Content/Sounds"

for (const id of [1, 2]) {
  await copyFile(`${dir}/Dig_0.xnb`, `${dir}/Dig_${id}.xnb`)
}
```

Use separate recordings when the player wants different variants.

## Check and deliver

Validate the finished pack.

`validate_mod`

```json
{"modDir":"your_mods/crystal"}
```

Example: extract a WAV from the finished sound effect.

```sh
node tools/sound.mjs extract "your_mods/crystal/pack/Content/Sounds/Dig_0.xnb" "your_mods/crystal/.preview/dig_v1.wav"
```

Share one preview for each distinct recording.

```md
[Original digging sound](your_mods/crystal/.preview/dig_original.wav)

[New digging sound](your_mods/crystal/.preview/dig_v1.wav)
```

For an approved client test, trigger the action several times
and check the applicable variants.
