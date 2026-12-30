---
name: music
description: Replace Terraria music with player audio in a Resource Pack.
---

# Replace a music track

Follow [mod creation](../mod-creator/SKILL.md) for the proposal, validation and installation approval.

For short sounds triggered by an action,
follow [sound effects](../sound/SKILL.md).

## Find the track

Use [music.tsv](../../../docs/game-data/music.tsv) to find the track ID.
Replacing a track affects every scene that uses it, including Music Boxes.

Examples:

| Player request | Track IDs |
| --- | --- |
| Replace the classic title music | 6 |
| Replace the current title music, including the intro | 50 and 51 |
| Replace the console title music | 60 |
| Replace regular daytime forest music | 1 and 18 |
| Replace regular nighttime forest music | 3 |
| Replace regular underground music | 4 and 31 |
| Replace Skeletron music | 104 |
| Replace Skeletron Prime music | 98 |

The forest and underground themes can use alternate tracks.
Use the same recording for both tracks when the player wants one song.

If the table and examples do not explain the requested behavior,
use [Game Inspector](../game-inspector/SKILL.md).

For example, check `Terraria.Main.UpdateAudio_DecideOnNewMusic`
for music selection.

## Use the player's audio

Terraria supports Ogg Vorbis, WAV and MP3.
Copy supported audio directly by default. Keep the original extension.

On Mac, WAV and MP3 can restart before the end.
Conversion to Ogg Vorbis is optional.

Run these Node.js examples from the workspace root after approval.
Use the attachment's `file://` URL from chat.

Example: replace the classic title music with an MP3.

```js
import { copyFile, mkdir } from "node:fs/promises"
import { fileURLToPath } from "node:url"

const source = fileURLToPath("<player_mp3_url>")
const dir = "your_mods/title/pack/Content/Music"

await mkdir(dir, { recursive: true })
await copyFile(source, `${dir}/Music_6.mp3`)
```

Example: use one Ogg Vorbis file for both regular daytime forest tracks.
Rain and wind use other tracks.

```js
import { copyFile, mkdir } from "node:fs/promises"
import { fileURLToPath } from "node:url"

const source = fileURLToPath("<player_ogg_url>")
const dir = "your_mods/forest/pack/Content/Music"

await mkdir(dir, { recursive: true })
for (const id of [1, 18]) {
  await copyFile(source, `${dir}/Music_${id}.ogg`)
}
```

Example: use an MP3 underground and a WAV for a boss fight.

```js
import { copyFile, mkdir } from "node:fs/promises"
import { fileURLToPath } from "node:url"

const underground = fileURLToPath("<player_mp3_url>")
const boss = fileURLToPath("<player_wav_url>")
const dir = "your_mods/adventure/pack/Content/Music"

await mkdir(dir, { recursive: true })
for (const id of [4, 31]) {
  await copyFile(underground, `${dir}/Music_${id}.mp3`)
}
await copyFile(boss, `${dir}/Music_104.wav`)
```

## Check and deliver

Use `validate_mod` to check the pack and decode the audio.

`validate_mod`

```json
{"modDir":"your_mods/forest"}
```

Offline decoding cannot verify the loop in the game.
For an approved client test, check playback across the track ending.
Disable the pack and check that the original music returns.

Share one link for each distinct recording.

Example: one recording for two tracks.

```md
[Listen to the forest music](your_mods/forest/pack/Content/Music/Music_1.ogg)
```

Example: two different recordings.

```md
[Underground music](your_mods/adventure/pack/Content/Music/Music_4.mp3)

[Skeletron music](your_mods/adventure/pack/Content/Music/Music_104.wav)
```
