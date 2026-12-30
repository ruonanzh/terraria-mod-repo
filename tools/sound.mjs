import { readPaths } from "../.pi/lib/game-paths.ts";
import { markdownPath } from "../.pi/lib/asset-worker.ts";
import { runReader, withPlainXnb } from "../.pi/lib/pack-xnb.ts";
import {
  assetFile,
  localFile,
  reportError,
  writeAsset,
} from "./pack-files.mjs";

const usage = "node tools/sound.mjs <extract|pack> <source> <out>";

async function main([action, source, out]) {
  if (action === "--help") return console.log(usage);
  if (!["extract", "pack"].includes(action) || !source || !out)
    throw Error(usage);
  const pack = action === "pack";
  const { gameAssembly } = readPaths(process.cwd());
  const { result, path } = await writeAsset(
    out,
    pack ? ".xnb" : ".wav",
    (dest) => {
      const convert = async (file) =>
        (
          await runReader(["--sound", action, gameAssembly ?? "", file, dest])
        )[0];
      return pack
        ? convert(localFile(source))
        : withPlainXnb(assetFile(source, "Sounds"), convert);
    },
  );
  console.log(
    pack ? "PASS: Sound effect created." : "PASS: Sound effect extracted.",
  );
  if (pack) console.log("XNB: " + path);
  const { rate, channels, ms } = result;
  console.log(
    `Audio: ${rate} Hz, ${channels} channel${channels === 1 ? "" : "s"}, ${ms} ms.`,
  );
  if (!pack) console.log(`[Listen to the sound](${markdownPath(path)})`);
}

main(process.argv.slice(2)).catch(reportError);
