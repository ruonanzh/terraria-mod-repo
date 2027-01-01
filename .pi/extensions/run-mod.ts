import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { project, toolFailure } from "../lib/mod-artifacts.ts";
import { launch, report } from "../lib/modder-run.ts";
import { truncate } from "../lib/tool-output.ts";

export default function register(pi: ExtensionAPI) {
  pi.registerTool({
    name: "run_mod",
    label: "run mod",
    description:
      "Launch the offline Terraria graphical client on Apple Silicon with isolated saves. Set reuseRunId to reuse saves from a closed test. Supply source and the complete modDirs list for start. Use [] for Core alone. Use runId for status or logs. This tool does not install mods or stop processes.",
    promptSnippet: "Launch a selected set of code mods or inspect a run by ID",
    promptGuidelines: [
      "Use run_mod with action=start only when the player explicitly requests or approves a client test. Headless approval does not authorize a client launch. For regular play, open TerrariaModder.app and select mods with F6. Confirm which code mods to run.",
      "Use run_mod with action=status to check loading. Verify gameplay separately.",
    ],
    parameters: Type.Object(
      {
        action: Type.Union([
          Type.Literal("start"),
          Type.Literal("status"),
          Type.Literal("logs"),
        ]),
        source: Type.Optional(
          Type.Union([Type.Literal("validated"), Type.Literal("installed")], {
            description:
              "Optional. Required for start. Use validated for workspace builds or installed for installed copies.",
          }),
        ),
        modDirs: Type.Optional(
          Type.Array(Type.String(), {
            description:
              "Optional. Required for start. Project directories under your_mods/ for either source. Use an empty array for Core alone.",
          }),
        ),
        runId: Type.Optional(
          Type.String({
            description:
              "Optional. Required for status and logs. Test run ID returned by start.",
          }),
        ),
        reuseRunId: Type.Optional(
          Type.String({
            description:
              "Optional. Previous test run ID for start. Defaults to fresh saves.",
          }),
        ),
      },
      { additionalProperties: false },
    ),
    async execute(_id, p, _signal, _update, ctx) {
      const start = p.action === "start";
      if (
        Object.keys(p).some(
          (key) =>
            !["action", "modDirs", "source", "runId", "reuseRunId"].includes(
              key,
            ),
        ) ||
        (start
          ? !Array.isArray(p.modDirs) ||
            !["validated", "installed"].includes(p.source ?? "") ||
            p.runId !== undefined ||
            (p.reuseRunId !== undefined &&
              !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(p.reuseRunId))
          : !["status", "logs"].includes(p.action) ||
            !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(
              p.runId ?? "",
            ) ||
            p.modDirs !== undefined ||
            p.source !== undefined ||
            p.reuseRunId !== undefined)
      )
        throw new Error(
          "INVALID_RUN: Supply source and modDirs for start or runId for status and logs.",
        );
      const projects = p.modDirs?.map((dir) => project(ctx.cwd, dir)) ?? [];
      let text: string;
      try {
        const r = start
          ? await launch(ctx.cwd, projects, p.source!, p.reuseRunId)
          : await report(p.runId!);
        const summary = `runId=${r.id} process=${r.process} selected=${JSON.stringify(r.mods)} observed=${JSON.stringify(r.observed)} gameplay=unverified`;
        text = r.loaded
          ? `PASS: Load confirmed. ${summary}`
          : r.process === "running" && !r.complete
            ? `PARTIAL: Load pending. ${summary}\nNEXT: Check run_mod status.`
            : `FAIL: Load unconfirmed. ${summary}\nNEXT: Inspect this run with run_mod logs.`;
        if (p.action === "logs") text += "\n" + r.logs;
      } catch (e) {
        toolFailure(e);
        text = `FAIL: ${String(e)}\nNEXT: Check the run ID, runtime, selected copies and save directory. Close the previous client before starting another run.`;
      }
      return {
        content: [{ type: "text" as const, text: truncate(text) }],
        details: { ok: text.startsWith("PASS:") },
      };
    },
  });
}
