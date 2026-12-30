import { execFileSync } from "node:child_process";
import { copyFile, cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

const revision = "c59e20816cadc960c664dfe711e25af5dff74410";
const [checkoutPath, toolsPath] = process.argv.slice(2);
if (!checkoutPath || !toolsPath) {
  throw new Error("Usage: node scripts/vendor-world-parser.mjs <patched-checkout> <build-tools-prefix>");
}

const checkout = resolve(checkoutPath);
const actualRevision = execFileSync("git", ["rev-parse", "HEAD"], { cwd: checkout, encoding: "utf8" }).trim();
if (actualRevision !== revision) throw new Error(`Expected upstream revision ${revision}`);
const patch = await readFile(new URL("../vendor/terraria-world-file/reader.patch", import.meta.url));
execFileSync("git", ["apply", "--reverse", "--check", "--ignore-space-change", "-"], {
  cwd: checkout,
  input: patch,
});

const require = createRequire(resolve(toolsPath, "package.json"));
const { build } = require("esbuild");
const ts = require("typescript");
const printer = ts.createPrinter({ newLine: ts.NewLineKind.LineFeed });

function stripWriters(source) {
  const file = ts.createSourceFile("source.ts", source, ts.ScriptTarget.Latest, true);
  const transform = ts.transform(file, [(context) => {
    const visit = (node) => {
      if (ts.isImportDeclaration(node) && node.moduleSpecifier.text.endsWith("/BinarySaver")) return undefined;
      if (
        (ts.isMethodDeclaration(node) || ts.isMethodSignature(node)) &&
        /^(save([A-Z]|$)|setTile$|setSlope$|tilesEqual$)/.test(node.name.getText(file))
      ) return undefined;
      return ts.visitEachChild(node, visit, context);
    };
    return (root) => ts.visitNode(root, visit);
  }]);
  const result = printer.printFile(transform.transformed[0]);
  transform.dispose();
  return result;
}

const bundle = await build({
  absWorkingDir: checkout,
  stdin: {
    contents: 'export { default as FileReader } from "./FileReader";',
    resolveDir: resolve(checkout, "src"),
    sourcefile: "read-only.ts",
    loader: "ts",
  },
  plugins: [{
    name: "read-only-source",
    setup(build) {
      build.onLoad({ filter: /\.ts$/ }, async (file) => ({
        contents: stripWriters(await readFile(file.path, "utf8")),
        loader: "ts",
        resolveDir: dirname(file.path),
      }));
    },
  }],
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  logOverride: { "package.json": "silent" },
  banner: { js: `// Generated from TEdit/terraria-world-file-ts at ${revision}. See LICENSE and README.md.` },
  write: false,
});

await writeFile(new URL("../vendor/terraria-world-file/index.mjs", import.meta.url), bundle.outputFiles[0].contents);

const scratch = await mkdtemp(join(tmpdir(), "terraria-world-codec-"));
try {
  const source = join(scratch, "src");
  await cp(resolve(checkout, "src"), source, { recursive: true });
  const codecPatch = await readFile(new URL("../vendor/terraria-world-file/codec.patch", import.meta.url));
  execFileSync("git", ["apply", "--ignore-space-change", "-"], { cwd: scratch, input: codecPatch });
  await copyFile(new URL("../vendor/terraria-world-file/codec-entry.ts", import.meta.url), join(scratch, "codec-entry.ts"));
  const codec = await build({
    absWorkingDir: scratch,
    entryPoints: ["codec-entry.ts"],
    alias: { "codec-source": "./src" },
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node22",
    banner: { js: `// Generated from TEdit/terraria-world-file-ts at ${revision}. See LICENSE and README.md.` },
    write: false,
  });
  await writeFile(new URL("../vendor/terraria-world-file/codec.mjs", import.meta.url), codec.outputFiles[0].contents);
} finally {
  await rm(scratch, { recursive: true, force: true });
}
