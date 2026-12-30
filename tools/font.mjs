import { parseArgs } from "node:util";
import { markdownPath } from "../.pi/lib/asset-worker.ts";
import { runFont, withPlainXnb } from "../.pi/lib/pack-xnb.ts";
import {
  assetFile,
  localFile,
  reportError,
  writeAsset,
} from "./pack-files.mjs";

const usage = [
  "node tools/font.mjs replace --target <font> --font <path> [--characters <text>] --out <xnb>",
  "node tools/font.mjs preview --source <font> --text <text> --out <png>",
].join("\n");

async function main([action, ...args]) {
  if (action === "--help" || args.includes("--help")) return console.log(usage);
  const replace = action === "replace";
  const str = { type: "string" };
  const { values: p } = parseArgs({
    args,
    options: replace
      ? { target: str, font: str, characters: str, out: str }
      : { source: str, text: str, out: str },
  });
  if (
    !p.out ||
    (replace
      ? !p.target || !p.font
      : action !== "preview" || !p.source || !p.text)
  )
    throw Error(usage);
  const source = assetFile(replace ? p.target : p.source, "Fonts");
  const { result, path } = await writeAsset(
    p.out,
    replace ? ".xnb" : ".png",
    (dest) =>
      withPlainXnb(source, (file) => {
        const options = replace
          ? ["--target", file, "--font", localFile(p.font)]
          : ["--source", file, "--text=" + p.text];
        if (p.characters !== undefined)
          options.push("--characters=" + p.characters);
        return runFont([action, ...options, "--out", dest]);
      }),
  );
  if (replace) {
    console.log("PASS: Font created.");
    console.log("XNB: " + path);
    console.log(`Replaced: ${result.replaced} characters.`);
    console.log(`Preserved: ${result.preserved} characters.`);
    if (result.missing) {
      console.log(
        `NOTE: The supplied font does not contain ${result.missing} requested characters.`,
      );
      console.log("The original glyphs were preserved.");
    }
  } else {
    console.log("PASS: Font preview created.");
    console.log(`[Font preview](${markdownPath(path)})`);
  }
}

main(process.argv.slice(2)).catch(reportError);
