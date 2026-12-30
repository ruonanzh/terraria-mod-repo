import test from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readPaths, savePaths } from "../.pi/lib/game-paths.ts";
import { validate, verified } from "../.pi/lib/mod-artifacts.ts";

function fixture(t, gameAssembly) {
  const cwd = mkdtempSync(join(tmpdir(), "music pack "));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const mod = join(cwd, "your_mods/forest");
  const dir = join(mod, "pack/Content/Music");
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(mod, "pack/pack.json"),
    JSON.stringify({ Name: "Forest", Version: { major: 1, minor: 0 } }),
  );
  savePaths(cwd, {
    gameAssembly: gameAssembly ?? join(cwd, "Terraria.exe"),
    gameBuild: "123",
  });
  cpSync("tools/xnb-reader/dist", join(cwd, "tools/xnb-reader/dist"), {
    recursive: true,
  });
  return {
    cwd,
    mod,
    write: (name, bytes) => writeFileSync(join(dir, name), bytes),
  };
}

function wave() {
  const bytes = Buffer.alloc(44 + 2048);
  bytes.write("RIFF");
  bytes.writeUInt32LE(bytes.length - 8, 4);
  bytes.write("WAVEfmt ", 8);
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(2, 22);
  bytes.writeUInt32LE(44100, 24);
  bytes.writeUInt32LE(176400, 28);
  bytes.writeUInt16LE(4, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write("data", 36);
  bytes.writeUInt32LE(bytes.length - 44, 40);
  return bytes;
}

test("music validation rejects empty or broken PCM, then accepts a repaired file", async (t) => {
  const { mod, write } = fixture(t);
  for (const bytes of ["", "not music", wave().subarray(0, 48)]) {
    write("Music_6.wav", bytes);
    const failed = await validate(mod);
    assert.equal(failed.ok, false);
    assert.match(failed.text, /Music_6\.wav/);
    assert.equal(failed.text.match(/NEXT:/g)?.length, 1);
  }
  write("Music_6.wav", wave());
  const result = await validate(mod);
  assert.equal(result.ok, true, result.text);
  assert.match(result.text, /Music_6\.wav decoded, 44100 Hz, 2 channels/);
  assert.match(result.text, /NOTE: .*playback/);
  assert.equal((await verified(mod)).kind, "pack");
});

test("music warnings preserve installation and respect the version of the ID table", async (t) => {
  const { mod, cwd, write } = fixture(t);
  mkdirSync(join(cwd, "docs/game-data"), { recursive: true });
  writeFileSync(join(cwd, "docs/game-data/manifest.json"), '{"build":"123"}');
  writeFileSync(
    join(cwd, "docs/game-data/music.tsv"),
    "id\tkey\n1\tOverworldDay\n",
  );
  const other = wave();
  other.writeUInt16LE(3, 20); // Non-PCM. No claim about game compatibility.
  write("Music_1.wav", other);
  write("Music_1.mp3", "no decoder available");
  write("Music_9.wav", wave());
  const result = await validate(mod);
  assert.equal(result.ok, true, result.text);
  assert.match(result.text, /WARN: .*Music_1.*Music_1.mp3.*Music_1.wav/);
  assert.match(result.text, /WARN: .*Unknown music track 9/);
  assert.doesNotMatch(result.text, /Unknown music track 1 /);
  assert.match(result.text, /NOTE: .*Music_1.wav: Audio format not verified/);
  assert.match(result.text, /NOTE: Audio decoding was unavailable/);
  assert.equal((await verified(mod)).kind, "pack");
  savePaths(cwd, { gameBuild: "456" });
  rmSync(join(cwd, "tools/xnb-reader/dist"), { recursive: true });
  const recheck = await validate(mod);
  assert.equal(recheck.ok, true, recheck.text);
  assert.doesNotMatch(recheck.text, /Unknown music track/);
  assert.equal(
    recheck.text.match(/NOTE: Audio decoding was unavailable/g)?.length,
    1,
  );
  assert.match(recheck.text, /WARN: Multiple files/);
});

test(
  "the installed game decoders reject fake OGG and MP3 files",
  { skip: process.env.TERRARIA_ASSET_LIVE !== "1" },
  async (t) => {
    const { gameAssembly } = readPaths(process.cwd());
    assert.ok(gameAssembly);
    for (const ext of ["ogg", "mp3"]) {
      const { mod, write } = fixture(t, gameAssembly);
      write("Music_6." + ext, "not a track");
      const result = await validate(mod);
      assert.equal(result.ok, false, result.text);
      assert.match(result.text, /Cannot decode this music file/);
    }
  },
);
