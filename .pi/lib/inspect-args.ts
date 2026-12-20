export const maxOffset = 2147483647;

const actions = {
  api: {
    vanilla: ["search", "members", "decompile", "il", "strings"],
    modder: ["search", "members"],
  },
  code: {
    vanilla: ["status", "dump", "search", "type", "body"],
    modder: ["status", "search"],
  },
};

function invalid(message: string): never {
  throw Error("INVALID_ARGUMENT: " + message);
}

export function validateInspectArgs(kind: "api" | "code", q: unknown): void {
  if (!q || typeof q !== "object" || Array.isArray(q))
    invalid("Parameters must be an object.");
  const args = q as Record<string, unknown>;
  const fields = ["source", "action", "target", "member", "limit", "offset"];
  if (kind === "code") fields.push("context");
  for (const key of Object.keys(args))
    if (!fields.includes(key)) invalid(`Unknown parameter "${key}".`);

  const { source, action } = args;
  if (source !== "vanilla" && source !== "modder")
    invalid(`Unsupported source "${source}".`);
  if (typeof action !== "string" || !actions[kind][source].includes(action))
    invalid(`Unsupported action "${action}".`);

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
  integer("limit", 1, 500);
  integer("offset", 0, maxOffset);
  if (kind === "code") integer("context", 0, 50);

  for (const key of ["target", "member"]) {
    const value = args[key];
    if (value !== undefined && typeof value !== "string")
      invalid(`${key} must be a string.`);
    const required =
      key === "member"
        ? action === "body"
        : kind === "api"
          ? !["search", "strings"].includes(action)
          : !["status", "dump"].includes(action);
    if (required && !value?.trim())
      invalid(`${key} is required for ${action}.`);
  }
}
