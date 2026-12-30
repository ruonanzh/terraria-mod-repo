import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createGenerator, serverInput } from "../tools/world/native.ts";

const opts = { size: "small", difficulty: "classic", evil: "random", name: "Lake", seed: "314159" };

test("dedicated server menus use platform input encodings and preserve complete seeds", () => {
  const input = {
    ...opts,
    size: "large",
    difficulty: "journey",
    evil: "crimson",
    name: "\u6e56\u7554",
    seed: "3.4.2.256." + "a".repeat(40),
  };
  for (const os of ["darwin", "win32"]) {
    const text = serverInput(input, os).toString(os === "win32" ? "utf16le" : "utf8");
    assert.deepEqual(text.trimEnd().split("\n"), ["n", "3", "4", "3", input.name, input.seed]);
  }
  assert.equal(serverInput(opts, "darwin").toString().split("\n")[3], "1");
  for (const invalid of [{ name: "a".repeat(27) }, { name: "foo\n2" }, { seed: "1\r2" }])
    assert.throws(() => serverInput({ ...opts, ...invalid }, "darwin"));
});

async function setup(t) {
  const root = await mkdtemp(join(tmpdir(), "vanilla world "));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dir = join(root, "staging");
  await mkdir(dir);
  return { root, dir };
}

test("generation never replaces another candidate or writes outside the project", async (t) => {
  const { root, dir } = await setup(t);
  const generate = await createGenerator("unused", root);
  await writeFile(join(dir, "world.wld"), "keep");
  await assert.rejects(generate(opts, dir), /empty/i);
  assert.equal(await readFile(join(dir, "world.wld"), "utf8"), "keep");
  const other = await setup(t);
  await assert.rejects(generate(opts, other.dir), /project/);
  await assert.rejects(generate(opts, other.dir, AbortSignal.abort()), { name: "AbortError" });
  assert.deepEqual(await readdir(other.dir), []);
});

test(
  "the isolated menu receives only creation options and returns a single save",
  {
    skip: process.platform === "win32",
    timeout: 15000,
  },
  async (t) => {
    const { root, dir } = await setup(t);
    const game = join(root, "game");
    const contents = join(game, "Terraria.app", "Contents");
    const mac = join(contents, "MacOS");
    await mkdir(join(mac, "osx"), { recursive: true });
    await mkdir(join(contents, "Resources"));
    await writeFile(join(contents, "Resources", "TerrariaServer.exe"), "server");
    const exe = join(mac, "TerrariaServer.bin.osx");
    await writeFile(
      exe,
      `#!${process.execPath}
const fs=require("fs"), path=require("path")
const save=process.argv[process.argv.indexOf("-savedirectory")+1]
if(!save || process.argv.includes("-world") || process.argv.includes("-autocreate") ||
   process.env.SDL_AUDIODRIVER!=="dummy" || process.cwd()===${JSON.stringify(mac)})process.exit(2)
process.stdout.write("Choose ")
setTimeout(()=>process.stdout.write("World: "),10)
let text=""
process.stdin.on("data", chunk => {
  text+=chunk
  if(text.split("\\n").length<7)return
  if(text.includes("badseed")) process.stdout.write("The seed entered is too long! (Max characters: 40)")
  process.stdout.write("Creating world - Seed: The seed entered is too long!")
  const file=path.join(save, "Worlds","Generated_File.wld")
  fs.mkdirSync(path.dirname(file),{recursive:true})
  fs.writeFileSync(file,text.trimEnd())
  process.stdout.write("1\\t\\tLake\\nChoose World: ")
})
`,
      { mode: 0o755 },
    );
    const generate = await createGenerator(game, root);
    await generate({ ...opts, evil: "corruption" }, dir, AbortSignal.timeout(8000));
    assert.deepEqual(await readdir(dir), ["world.wld"]);
    assert.equal(await readFile(join(dir, "world.wld"), "utf8"), "n\n1\n1\n2\nLake\n314159");
    assert.deepEqual((await readdir(root)).sort(), ["game", "staging"]);
    const canceled = join(root, "canceled");
    await mkdir(canceled);
    await assert.rejects(
      generate({ ...opts, seed: "badseed" }, canceled, AbortSignal.timeout(3000)),
      /seed entered is too long/,
    );
    assert.deepEqual(await readdir(canceled), []);
    await writeFile(exe, `#!${process.execPath}\nsetInterval(()=>{},1000)\n`);
    const controller = new AbortController();
    const pending = generate(opts, canceled, controller.signal);
    setTimeout(() => controller.abort(), 200);
    await assert.rejects(pending, { name: "AbortError" });
    assert.deepEqual(await readdir(canceled), []);
  },
);
