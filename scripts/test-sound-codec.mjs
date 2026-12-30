import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { desktopDotnet, desktopEnv } from "../.pi/lib/desktop-dotnet.ts";
import { bundledReader } from "../.pi/lib/desktop-helpers.ts";
import { readPaths } from "../.pi/lib/game-paths.ts";

const runtime = {
  skip: !process.env.PI_DESKTOP_DOTNET && "Pi Desktop runtime is required",
};

function fixture(t, assembly) {
  const dir = mkdtempSync(join(tmpdir(), "sound codec "));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const dotnet = desktopDotnet();
  const dll = bundledReader(process.cwd());
  const wav = join(dir, "input.wav");
  const xnb = join(dir, "sound.xnb");
  const output = join(dir, "output.wav");
  function run(action, ...paths) {
    const args = [
      dll,
      "--sound",
      action,
      assembly ?? join(dir, "absent.exe"),
      ...paths,
    ];
    return JSON.parse(
      execFileSync(dotnet, args, { env: desktopEnv(dotnet), encoding: "utf8" }),
    );
  }
  return { wav, xnb, output, run };
}

function wave(pcm, channels, bits = 16) {
  const align = (channels * bits) / 8;
  const header = Buffer.alloc(44);
  header.write("RIFF");
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(48000, 24);
  header.writeUInt32LE(48000 * align, 28);
  header.writeUInt16LE(align, 32);
  header.writeUInt16LE(bits, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

test(
  "sound packing reproduces Terraria PCM headers, samples and duration without game DLLs",
  runtime,
  (t) => {
    const { wav, xnb, output, run } = fixture(t);
    // The original 48 kHz sound with 48240 frames stores 1004 ms.
    const frames = 48240;
    const info = { rate: 48000, channels: 2, ms: 1004 };
    const pcm = Buffer.alloc(frames * 4, Buffer.from([1, 128, 255, 127]));
    const input = wave(pcm, 2);
    writeFileSync(wav, input);
    assert.deepEqual(run("pack", wav, xnb), info);
    const bytes = readFileSync(xnb);
    assert.equal(bytes.toString("ascii", 0, 6), "XNBw\x05\x01");
    assert.equal(bytes.readInt32LE(6), bytes.length);
    assert.equal(
      bytes.toString("ascii", 10, 61),
      "\x01\x31Microsoft.Xna.Framework.Content.SoundEffectReader",
    );
    assert.deepEqual(
      [...bytes.subarray(61, 71)],
      [0, 0, 0, 0, 0, 1, 18, 0, 0, 0],
    );
    assert.deepEqual(bytes.subarray(71, 87), input.subarray(20, 36));
    assert.equal(bytes.readUInt16LE(87), 0);
    assert.equal(bytes.readInt32LE(89), pcm.length);
    assert.deepEqual(bytes.subarray(93, -12), pcm);
    assert.deepEqual(
      [12, 8, 4].map((n) => bytes.readInt32LE(bytes.length - n)),
      [0, frames, 1004],
    );
    assert.deepEqual(run("check", xnb), { status: "ok" });
    assert.deepEqual(run("extract", xnb, output), info);
    assert.deepEqual(readFileSync(output), input);
  },
);

test(
  "packing converts integer WAV samples to PCM16 and rejects partial frames",
  runtime,
  (t) => {
    const { wav, xnb, run } = fixture(t);
    for (const [bits, samples, expected] of [
      [8, "0080ff01", "00800000007f0081"],
      [24, "011234ffffff", "1234ffff"],
      [32, "00000080ffffff7f", "0080ff7f"],
    ]) {
      writeFileSync(wav, wave(Buffer.from(samples, "hex"), 1, bits));
      assert.deepEqual(run("pack", wav, xnb), {
        rate: 48000,
        channels: 1,
        ms: 0,
      });
      assert.equal(
        readFileSync(xnb).subarray(93, -12).toString("hex"),
        expected,
      );
    }
    const before = readFileSync(xnb);
    writeFileSync(wav, wave(Buffer.alloc(6), 2));
    assert.ok(run("pack", wav, xnb).error);
    assert.deepEqual(readFileSync(xnb), before);
  },
);

test(
  "check validates the selected XNB root and distinguishes damage from unsupported formats",
  runtime,
  (t) => {
    const { wav, xnb, output, run } = fixture(t);
    writeFileSync(wav, wave(Buffer.alloc(200), 1));
    run("pack", wav, xnb);
    const valid = readFileSync(xnb);
    function check(bytes, status) {
      writeFileSync(xnb, bytes);
      assert.deepEqual(run("check", xnb), { status });
    }
    function withReaders(names, root) {
      const bytes = Buffer.concat([
        valid.subarray(0, 10),
        Buffer.from([names.length]),
        ...names.map((name) =>
          Buffer.concat([
            Buffer.from([name.length]),
            Buffer.from(name),
            Buffer.alloc(4),
          ]),
        ),
        Buffer.from([0, root]),
        valid.subarray(67),
      ]);
      bytes.writeInt32LE(bytes.length, 6);
      return bytes;
    }
    const sound = "Microsoft.Xna.Framework.Content.SoundEffectReader";
    const font = "ReLogic.Graphics.DynamicSpriteFontReader, ReLogic";
    check(withReaders([font, sound], 1), "wrong");
    check(withReaders([font, sound], 2), "ok");
    check(withReaders(["Custom.SoundReader"], 1), "unknown");
    check(withReaders([sound], 2), "invalid");
    const adpcm = Buffer.from(valid);
    adpcm.writeUInt16LE(2, 71);
    check(adpcm, "unknown");
    const short = valid.subarray(0, -1);
    short.writeUInt32LE(short.length, 6);
    check(short, "invalid");
    writeFileSync(output, "previous output");
    assert.ok(run("extract", xnb, output).error);
    assert.equal(readFileSync(output, "utf8"), "previous output");
  },
);

test(
  "MP3 packing removes declared encoder padding only when the decoded length matches",
  {
    skip: process.env.TERRARIA_ASSET_LIVE !== "1",
  },
  (t) => {
    const { gameAssembly } = readPaths(process.cwd());
    assert.ok(gameAssembly);
    const { wav, xnb, run } = fixture(t, gameAssembly);
    const mp3 = wav + ".mp3";
    // Silent MPEG-1 Layer III frames, 128 kbps, 44.1 kHz, mono.
    const frame = Buffer.alloc(417);
    frame.set([0xff, 0xfb, 0x90, 0xc0]);
    const tag = Buffer.from(frame);
    tag.write("Xing", 21);
    tag.writeUInt32BE(1, 25);
    tag.writeUInt32BE(3, 29);
    tag.write("LAME3.100", 33);
    tag.writeUIntBE((576 << 12) | 768, 54, 3);
    function frames(first) {
      writeFileSync(mp3, Buffer.concat([first, frame, frame, frame]));
      const result = run("pack", mp3, xnb);
      assert.equal(result.rate, 44100);
      const bytes = readFileSync(xnb);
      return bytes.readInt32LE(bytes.length - 8);
    }
    assert.equal(frames(tag), 3 * 1152 - 576 - 768);
    tag.writeUInt32BE(9, 29);
    assert.equal(frames(tag), 4 * 1152);
    assert.equal(frames(frame), 4 * 1152);
  },
);
