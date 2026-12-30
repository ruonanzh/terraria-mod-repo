---
name: music
description: Replace Terraria music with player audio in a Resource Pack.
---

# Replace a music track

Follow [mod creation](../mod-creator/SKILL.md) for the proposal, validation and installation approval.

## Find the track

Use [music.tsv](../../../docs/game-data/music.tsv) to find the track ID.
Check the selection code with [Game Inspector](../game-inspector/SKILL.md) if a scene can use several tracks.
Replacing a track affects every scene that uses it.

Example: replace only the classic title music.

```text
your_mods/title/pack/Content/Music/Music_6.ogg
```

The current title theme can use tracks 50 and 51. Track 50 includes the intro.
The console title theme uses track 60.

## Use the player's audio

Prefer Ogg Vorbis for loops. On Mac, WAV and MP3 can restart before the end.
Keep the actual extension when you copy a file. Renaming a file does not convert it.

Example: use one Ogg Vorbis file for both regular daytime forest tracks.
Rain and wind use other tracks.

Run this Node.js example from the workspace root after approval.
Use the attachment's `file://` URL from chat. This example expects Ogg Vorbis.

```js
import { copyFile, mkdir } from "node:fs/promises"
import { fileURLToPath } from "node:url"

const source = fileURLToPath("<player_file_url>")
const dir = "your_mods/forest/pack/Content/Music"
await mkdir(dir, { recursive: true })
for (const id of [1, 18]) {
  await copyFile(source, `${dir}/Music_${id}.ogg`)
}
```

## Check and deliver

`validate_mod`

```json
{"modDir":"your_mods/forest"}
```

Offline decoding cannot verify the loop in the game.
For an approved client test, check playback across the track ending.
In the same test, disable the pack and check that the original music returns.

Example: share one link for the same recording.

```md
[Listen to the replacement](your_mods/forest/pack/Content/Music/Music_1.ogg)
```
