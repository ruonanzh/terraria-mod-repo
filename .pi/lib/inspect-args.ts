import {
  validateRelationArgs,
  type Query,
} from "../../vendor/csharp-game-inspector/lib/api-references.ts";
import { truncateInspect } from "./tool-output.ts";

export const maxOffset = 2147483647;

const actions = {
  api: [
    "search",
    "members",
    "decompile",
    "il",
    "strings",
    "references",
    "callees",
    "derived",
  ],
  code: {
    vanilla: ["status", "dump", "search", "type", "body"],
    modder: ["status", "search"],
  },
};

function invalid(message: string): never {
  throw Error(truncateInspect("INVALID_ARGUMENT: " + message, Infinity));
}

export function validateInspectArgs(kind: "api" | "code", q: unknown): void {
  if (!q || typeof q !== "object" || Array.isArray(q))
    invalid("Parameters must be an object.");
  const args = q as Record<string, unknown>;
  const fields = ["source", "action", "target", "member", "limit", "offset"];
  if (kind === "code") fields.push("context", "force");
  else fields.push("access");
  for (const key of Object.keys(args))
    if (!fields.includes(key)) invalid(`Unknown parameter "${key}".`);

  const { source = "vanilla", action, access } = args;
  if (source !== "vanilla" && source !== "modder")
    invalid(`Unsupported source "${source}".`);
  if (
    typeof action !== "string" ||
    !(kind === "code" ? actions.code[source] : actions.api).includes(action)
  )
    invalid(`Unsupported action "${action}".`);

  if (
    args.force !== undefined &&
    (action !== "dump" || typeof args.force !== "boolean")
  )
    invalid('Unsupported action "' + action + '".');
  if (access !== undefined) {
    if (action !== "references")
      invalid("access is only valid for references.");
    if (
      typeof access !== "string" ||
      !["all", "call", "read", "write", "address", "method_ref"].includes(
        access,
      )
    )
      invalid(`Unsupported access "${access}".`);
  }

  function integer(key: string, min: number, max: number) {
    const value = args[key];
    if (value === undefined) return;
    if (
      typeof value !== "number" ||
      !Number.isInteger(value) ||
      value < min ||
      value > max
    )
      invalid(`${key} must be an integer from ${min} to ${max}.`);
  }
  const { limit } = args;
  if (
    limit !== undefined &&
    (typeof limit !== "number" || !Number.isSafeInteger(limit) || limit < 1)
  )
    invalid("limit must be a positive safe integer.");
  if (
    kind === "code" &&
    (action === "status" || action === "dump") &&
    args.offset !== undefined
  )
    invalid(`offset is not valid for ${action}.`);
  integer("offset", 0, maxOffset);
  if (kind === "code") integer("context", 0, 50);

  for (const key of ["target", "member"]) {
    const value = args[key];
    if (value !== undefined && typeof value !== "string")
      invalid(`${key} must be a string.`);
    const required =
      key === "member"
        ? action === "body" || action === "references" || action === "callees"
        : kind === "api"
          ? !["search", "strings"].includes(action)
          : !["status", "dump"].includes(action);
    if (required && !value?.trim())
      invalid(`${key} is required for ${action}.`);
  }
  if (kind === "api") validateRelationArgs(q as Query, []);
}
