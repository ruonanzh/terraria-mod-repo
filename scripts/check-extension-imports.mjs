// Run with Bun. Scan only imports reachable from the Agent Host entry points.
// A fresh CLI has its own module cache and is outside this graph.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

const seen = new Set();
const parser = new Bun.Transpiler({ loader: "ts" });
const violations = [];
function visit(file) {
  if (seen.has(file)) return;
  seen.add(file);
  for (const dep of parser.scanImports(readFileSync(file, "utf8"))) {
    if (!dep.path.startsWith(".")) continue;
    const target = relative(
      process.cwd(),
      Bun.resolveSync(dep.path, dirname(resolve(file))),
    );
    if (target.endsWith(".ts")) visit(target);
    else if (/\.[cm]?js$/i.test(target)) violations.push(file + " -> " + target);
  }
}

for (const file of readdirSync(".pi/extensions")) {
  if (file.endsWith(".ts")) visit(join(".pi/extensions", file));
}
// The asset worker starts by filename, outside the static import graph.
visit(join("tools", "find-game-asset-worker.ts"));
if (violations.length)
  throw Error("Agent Host requires TypeScript for local code:\n" + violations.join("\n"));
