import test from "node:test";
import assert from "node:assert/strict";
import {
  freshness,
  extractMethod,
  findTypeFile,
} from "../.pi/lib/decompile.ts";
test("code inspection distinguishes search and method limits", async () => {
  let tool;
  (await import("../.pi/extensions/inspect-game-code.ts")).default({
    registerTool: (value) => (tool = value),
  });
  const fields = tool.parameters.properties ?? tool.parameters;
  assert.match(
    (fields.limit.inner ?? fields.limit).description,
    /search hits.*50.*body.*20/,
  );
  assert.ok(fields.context);
  const context = fields.context.inner ?? fields.context;
  assert.equal(context.minimum, 0);
  assert.match(context.description, /before and after/i);
});

test("source, build, coverage and binary must match", () => {
  const key = {
    source: "vanilla",
    build: "1",
    sha256: "a",
    coverage: ["Terraria.exe"],
    probe: "v1",
  };
  assert.equal(freshness(key, null), "missing");
  assert.equal(freshness(key, { key }), "fresh");
  for (const field of Object.keys(key))
    assert.equal(
      freshness(key, { key: { ...key, [field]: "changed" } }),
      "stale",
    );
});
test("type lookup refuses ambiguous names and mismatched namespaces", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "lookup-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const name of ["Alpha", "Beta"]) {
    await mkdir(join(root, name));
    await writeFile(join(root, name, "Example.cs"), "class Example {}");
  }
  assert.equal(findTypeFile(root, "Example"), null);
  assert.equal(findTypeFile(root, "Alpha.Example"), "Alpha/Example.cs");
  await rm(join(root, "Beta"), { recursive: true });
  assert.equal(findTypeFile(root, "Beta.Example"), null);
  assert.equal(findTypeFile(root, "Example"), "Alpha/Example.cs");
});
test("truncation preserves complete UTF-8 characters and reports omitted lines", () => {
  const text = truncate("a" + "€".repeat(20000));
  assert(!text.includes("�"));
  assert.match(truncate("one\ntwo\nthree", 1), /2 more lines truncated/);
});
test("extract method", () =>
  assert.equal(extractMethod("public void Load()\n{\n}\n", "Load").length, 1));
import { tmpdir } from "node:os";
import { inspect, truncate } from "../.pi/lib/decompile.ts";
import {
  mkdir,
  mkdtemp,
  cp,
  copyFile,
  symlink,
  writeFile,
  readFile,
  rm,
} from "node:fs/promises";
import { basename, join } from "node:path";
test("UTF-8 truncation", () =>
  assert.ok(Buffer.byteLength(truncate("€".repeat(50000))) < 50000));
test("upgrades and invalid assemblies preserve vanilla and never dump Core", async (t) => {
  const sandbox = await mkdtemp(join(tmpdir(), "terra-code-"));
  t.after(() => rm(sandbox, { recursive: true, force: true }));
  const cacheRoot = join(
    sandbox,
    ".gamer-agent-pi/decompiled/terraria-mod-repo",
  );
  await mkdir(cacheRoot, { recursive: true });
  const root = await mkdtemp(join(cacheRoot, "fixture-"));
  // Only the self-built test assembly is inspected in this disposable home.
  const file = join(root, "Fixture.exe");
  const cwd = process.cwd();
  const run = (source, action, build = "1") =>
    inspect(
      cwd,
      file,
      build,
      { source, action, target: "ApiProbe" },
      true,
      undefined,
      root,
    );
  const manifest = (source) =>
    readFile(join(root, source, "MANIFEST.json"), "utf8");

  // Build the bundled probe by inspecting metadata, then use that small assembly as a fixture.
  await inspect(
    cwd,
    join(cwd, "tools/api-probe/lib/System.Collections.Immutable.dll"),
    "1",
    { source: "modder", action: "search", target: "ImmutableArray" },
    false,
  );
  await copyFile(
    join(cwd, "tools/api-probe/bin/Release/net8.0/api-probe.dll"),
    file,
  );
  const core = join(root, "TerrariaModder.Core.dll");
  await copyFile(file, core);
  const hidden = await inspect(
    cwd,
    core,
    "test",
    { source: "modder", action: "search", target: "ApiProbe" },
    false,
  );
  assert.equal(hidden.emptyList, true);
  await run("vanilla", "search");
  assert.match(
    await run("vanilla", "search"),
    /# search "ApiProbe": .*\n[^\n]*ApiProbe\.cs\r?\n/,
  );
  await assert.rejects(
    inspect(
      cwd,
      file,
      "1",
      {
        source: "vanilla",
        action: "body",
        target: "ApiProbe",
        member: "NoSuchMember",
      },
      true,
      undefined,
      root,
    ),
    /# members in this file: [1-9][0-9]* listed[\s\S]*Main\(/,
  );

  const before = await manifest("vanilla");
  await t.test("failed types invalidate a complete file count", async () => {
    const damaged = JSON.parse(before);
    damaged.summary.failed = 1;
    const path = join(root, "vanilla", "MANIFEST.json");
    await writeFile(path, JSON.stringify(damaged));
    try {
      assert.match(await run("vanilla", "status"), / stale/);
    } finally {
      await writeFile(path, before);
    }
  });
  await t.test(
    "registered API distinguishes misses from tool errors",
    async (t) => {
      const { registerHooks } = await import("node:module");
      const stub = registerHooks({
        resolve(id, ctx, next) {
          if (id !== "typebox") return next(id, ctx);
          return {
            url: "data:text/javascript,export const Type=new Proxy({},{get:()=>x=>x})",
            shortCircuit: true,
          };
        },
      });
      let tool;
      try {
        (await import("../.pi/extensions/inspect-game-api.ts")).default({
          registerTool: (value) => (tool = value),
        });
      } finally {
        stub.deregister();
      }
      if (process.platform === "win32") {
        await symlink(join(cwd, "tools"), join(root, "tools"), "junction");
      } else {
        await cp(join(cwd, "tools/api-probe"), join(root, "tools/api-probe"), {
          recursive: true,
          filter: (path) => !["bin", "obj"].includes(basename(path)),
        });
      }
      await writeFile(
        join(root, ".gamer-agent.local.json"),
        JSON.stringify({ gameAssembly: file, gameBuild: "fixture" }),
      );
      const query = (action, target, limit = 50) =>
        tool.execute(
          "id",
          { source: "vanilla", action, target, limit },
          undefined,
          undefined,
          { cwd: root },
        );
      for (const action of ["search", "strings", "members"])
        await t.test(action, async () => {
          const result = await query(action, "ApiProbz", 1);
          assert.deepEqual(result.details, {
            ok: true,
            matches: 0,
            target: "ApiProbz",
            source: "vanilla",
            build: "fixture",
          });
          assert.match(
            result.content[0].text,
            /^PASS: vanilla fixture Fixture\.exe .*\nMatches: 0\nTarget: ApiProbz/,
          );
          assert.doesNotMatch(result.content[0].text, /FAIL:|NEXT:|# ERROR/);
          if (action === "members")
            assert.match(result.content[0].text, /Did you mean: .*ApiProbe/);
        });
      for (const action of ["decompile", "il"]) {
        const result = await query(action, "ApiProbz", 1);
        assert.equal(result.details.ok, false);
        assert.equal(result.details.reason, "NO_MATCH");
        assert.match(
          result.content[0].text,
          /^FAIL:.*Fixture\.exe[\s\S]*NEXT:/,
        );
      }
      await assert.rejects(
        query("members", ""),
        /INVALID_ARGUMENT: target is required for members/,
      );
      assert.match(
        (await query("members", "ApiProbe", 1)).content[0].text,
        /^PASS: [^\n]+\n## [^\n]+\n[^\n]+\nNext page: offset=1\.$/,
      );
      const damaged = join(root, "Damaged.dll");
      await writeFile(damaged, "invalid");
      await writeFile(
        join(root, ".gamer-agent.local.json"),
        JSON.stringify({ gameAssembly: damaged, gameBuild: "fixture" }),
      );
      await assert.rejects(query("search", "ApiProbz"), /CODE_QUERY/);
    },
  );
  await run("vanilla", "search");
  assert.equal(await manifest("vanilla"), before);
  await run("vanilla", "search", "2");
  const after = await manifest("vanilla");
  assert.notEqual(after, before);
  await writeFile(file, "invalid");
  assert.match(await run("vanilla", "status", "2"), / stale/);
  await assert.rejects(run("vanilla", "search", "2"), /Rebuild failed.*stale/);
  assert.equal(await manifest("vanilla"), after);
  await assert.rejects(manifest("modder"), /ENOENT/);
});

// STS2@6a9e411 scripts/pi-lib/decompile.test.mjs adapted for node:test.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import {
  bodyHeader,
  memberListHeader,
  searchHeader,
  searchTree,
  takeCapped,
} from "../.pi/lib/decompile.ts";

test("takeCapped separates the end of a list from a cut list", () => {
  const exact = takeCapped(
    Array.from({ length: 50 }, (_, i) => i),
    50,
  );
  assert.equal(exact.hits.length, 50);
  assert.equal(exact.capped, false);

  const more = takeCapped(
    Array.from({ length: 51 }, (_, i) => i),
    50,
  );
  assert.equal(more.hits.length, 50);
  assert.equal(more.capped, true);
  assert.equal(more.hits.at(-1), 49);
});

test("searchHeader says when the list was cut", () => {
  assert.equal(
    searchHeader("Item", 12, 4, false),
    '# search "Item": 12 match(es) in 4 file(s)',
  );
  assert.equal(
    searchHeader("Item", 50, 37, true),
    '# search "Item": 50 match(es) in 37 file(s) - capped at 50 hits, so more may match',
  );
});

test("bodyHeader says when the overload list was cut", () => {
  assert.equal(
    bodyHeader("A/B.cs", "Show", 2, false),
    "# A/B.cs :: Show: 2 block(s)",
  );
  assert.equal(
    bodyHeader("A/B.cs", "Show", 20, true),
    "# A/B.cs :: Show: 20 block(s) - capped at 20 blocks, so more overloads may match",
  );
});

test("memberListHeader says when the member list was cut", () => {
  assert.equal(memberListHeader(3, false), "# members in this file: 3 listed");
  assert.equal(
    memberListHeader(60, true),
    "# members in this file: 60 listed - capped at 60 members. Search for the member instead",
  );
});

test("searchTree reports one hit past the limit, so the caller can tell", async () => {
  const dir = mkdtempSync(join(tmpdir(), "tree-"));
  try {
    mkdirSync(join(dir, "Game"), { recursive: true });
    writeFileSync(join(dir, "Game", "A.cs"), "hit\nhit\nhit\n");
    writeFileSync(join(dir, "Game", "B.cs"), "hit\nhit\n");

    const cut = takeCapped(await searchTree(dir, "hit", 5), 4);
    assert.equal(cut.hits.length, 4);
    assert.equal(cut.capped, true);

    const whole = takeCapped(await searchTree(dir, "hit", 6), 6);
    assert.equal(whole.hits.length, 5);
    assert.equal(whole.capped, false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("extractMethod reports one block past the limit, so the caller can tell", () => {
  const one = (i) => `\tpublic int Foo(int a${i})\n\t{\n\t\treturn ${i};\n\t}`;
  const src = `public class T\n{\n${Array.from({ length: 25 }, (_, i) => one(i)).join("\n")}\n}`;

  const cut = takeCapped(extractMethod(src, "Foo", 21), 20);
  assert.equal(cut.hits.length, 20);
  assert.equal(cut.capped, true);

  const few = takeCapped(extractMethod(src, "Foo", 21).slice(0, 3), 20);
  assert.equal(few.capped, false);
});

test("code search returns readable absolute paths and merges overlapping context", async (t) => {
  const { searchCode } = await import("../.pi/lib/decompile.ts");
  const dir = await mkdtemp(join(tmpdir(), "game code "));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, "Player.cs");
  await writeFile(
    file,
    "hit first\r\n  shared\r\n  hit again\r\ncontext\r\nskip\r\nbefore\r\nhit last\r\n",
  );
  const plain = await searchCode(dir, "hit", 50);
  assert.ok(plain.includes("Path: " + file + "\n"));
  assert.equal(plain, await searchCode(dir, "hit", 50, 0));
  assert.doesNotMatch(plain, /shared|context|skip|before/);
  assert.match(plain, /3 match\(es\) in 1 file/);
  const nearby = await searchCode(dir, "hit", 50, 1);
  assert.deepEqual(nearby.split("\n").slice(1), [
    "Path: " + file,
    "1: hit first",
    "2-   shared",
    "3:   hit again",
    "4- context",
    "6- before",
    "7: hit last",
  ]);
  assert.equal(
    await searchCode(dir, "missing", 50, 2),
    '# search "missing": 0 match(es) in 0 file(s)\n0 matches',
  );
  const byPath = await searchCode(dir, "Player.cs", 50, 2);
  assert.ok(byPath.endsWith("Path: " + file));
  assert.equal(
    await readFile(byPath.split("Path: ")[1], "utf8"),
    await readFile(file, "utf8"),
  );
  await writeFile(join(dir, "Z.cs"), "other\nhit second file");
  const both = await searchCode(dir, "hit", 50, 1);
  assert.ok(
    both.includes(
      "Path: " + join(dir, "Z.cs") + "\n1- other\n2: hit second file",
    ),
  );
  const capped = await searchCode(dir, "hit", 1, 1);
  assert.match(capped, /capped at 1 hits/);
  assert.equal(capped.match(/^\d+:/gm).length, 1);
  assert.doesNotMatch(capped, /second file/);
});

test("reject loader source before reading assemblies", async () => {
  await assert.rejects(
    inspect(".", "missing.dll", "", { source: "tml", action: "search" }, true),
    /Invalid source/,
  );
});
