import { truncateInspect } from "./tool-output.ts";

export const maxOffset = 2147483647;

const actions = {
  api: {
    vanilla: ["search", "members", "decompile", "il", "strings", "references"],
    modder: ["search", "members"],
  },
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
  fields.push(kind === "code" ? "context" : "access");
  for (const key of Object.keys(args))
    if (!fields.includes(key)) invalid(`Unknown parameter "${key}".`);

  const { source, action, access } = args;
  if (source !== "vanilla" && source !== "modder")
    invalid(`Unsupported source "${source}".`);
  if (typeof action !== "string" || !actions[kind][source].includes(action))
    invalid(`Unsupported action "${action}".`);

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
        ? action === "body" || action === "references"
        : kind === "api"
          ? !["search", "strings"].includes(action)
          : !["status", "dump"].includes(action);
    if (required && !value?.trim())
      invalid(`${key} is required for ${action}.`);
  }
  if (action === "references") {
    const { target, member } = args;
    if (
      !/^[^\s.()]+(?:\.[^\s.()]+)+$/.test(
        String(target).replace(/, +/g, ","),
      ) ||
      (member !== ".ctor" && /[\s.()]/.test(String(member)))
    )
      invalid(
        "Use the full declaring type name and a separate member name for references.",
      );
  }
}
