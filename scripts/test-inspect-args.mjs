import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";
import registerApi from "../.pi/extensions/inspect-game-api.ts";
import registerCode from "../.pi/extensions/inspect-game-code.ts";

// With no assembly configured, only valid calls should reach the missing-file result.
const cwd = await mkdtemp(join(tmpdir(), "terraria-inspect-args-"));
after(() => rm(cwd, { recursive: true, force: true }));

for (const register of [registerApi, registerCode]) {
  let tool;
  register({ registerTool: (value) => (tool = value) });
  const code = register === registerCode;
  const execute = (args) =>
    tool.execute("id", { source: "vanilla", ...args }, undefined, undefined, {
      cwd,
    });
  const search = { action: "search", target: "Item" };

  test(tool.name + " rejects unsupported arguments before lookup", async () => {
    await assert.rejects(
      execute({ ...search, source: "other" }),
      /INVALID_ARGUMENT: .*source/i,
    );
    await assert.rejects(
      execute({ action: "export" }),
      /INVALID_ARGUMENT: Unsupported action "export"\./,
    );
    await assert.rejects(
      execute({ ...search, typeid: 1 }),
      /INVALID_ARGUMENT: Unknown parameter "typeid"\./,
    );
    const unsupported = code
      ? ["dump", "type", "body"]
      : ["strings", "decompile", "il"];
    for (const action of unsupported) {
      await assert.rejects(
        execute({ source: "modder", action, target: "Item", member: "Use" }),
        { message: `INVALID_ARGUMENT: Unsupported action "${action}".` },
      );
    }
    if (!code)
      await assert.rejects(
        execute({ ...search, context: 1 }),
        /INVALID_ARGUMENT: .*context/,
      );
  });

  test(tool.name + " checks integer ranges", async () => {
    const fields = tool.parameters.properties ?? tool.parameters;
    assert.equal(
      (fields.limit.inner ?? fields.limit).maximum,
      Number.MAX_SAFE_INTEGER,
    );
    for (const limit of [
      0,
      -1,
      1.5,
      "1",
      Infinity,
      Number.MAX_SAFE_INTEGER + 1,
    ]) {
      await assert.rejects(execute({ ...search, limit }), {
        message: "INVALID_ARGUMENT: limit must be a positive safe integer.",
      });
    }
    for (const offset of [-1, 1.5, 2147483648]) {
      await assert.rejects(
        execute({ ...search, offset }),
        /INVALID_ARGUMENT: .*offset/,
      );
    }
    if (code)
      for (const context of [-1, 51, 1.5]) {
        await assert.rejects(
          execute({ ...search, context }),
          /INVALID_ARGUMENT: .*context/,
        );
      }
  });

  test(tool.name + " checks target and member", async () => {
    const actions = code
      ? ["search", "type", "body"]
      : ["members", "decompile", "il"];
    for (const action of actions) {
      for (const args of [{}, { target: "  " }]) {
        await assert.rejects(
          execute({ action, ...args, member: "Use" }),
          new RegExp("INVALID_ARGUMENT: target is required for " + action),
        );
      }
    }
    const action = code ? "body" : "il";
    await assert.rejects(
      execute({ action, target: 123 }),
      /INVALID_ARGUMENT: .*target/,
    );
    await assert.rejects(
      execute({ action, target: "Item", member: 123 }),
      /INVALID_ARGUMENT: .*member/,
    );
    if (code)
      for (const args of [{}, { member: " " }]) {
        await assert.rejects(
          execute({ action, target: "Item", ...args }),
          /INVALID_ARGUMENT: member is required for body\./,
        );
      }
  });

  if (code) {
    for (const action of ["status", "dump"]) {
      test(action + " rejects explicit offsets, including zero", async () => {
        for (const offset of [0, 1]) {
          await assert.rejects(execute({ action, offset }), {
            message: `INVALID_ARGUMENT: offset is not valid for ${action}.`,
          });
        }
      });
    }
  }

  test(tool.name + " accepts optional fields and boundary values", async () => {
    const valid = code
      ? [
          { action: "status" },
          { action: "dump" },
          { action: "type", target: "Item", offset: 1 },
          { action: "body", target: "Item", member: "Use", offset: 1 },
        ]
      : [
          { action: "search" },
          { action: "strings", target: "" },
          { action: "il", target: "Item" },
        ];
    for (const args of [
      ...valid,
      { ...search, limit: 501 },
      { ...search, limit: Number.MAX_SAFE_INTEGER },
      { ...search, limit: 1, offset: 0, ...(code && { context: 0 }) },
      {
        ...search,
        limit: 500,
        offset: 2147483647,
        ...(code && { context: 50 }),
      },
    ]) {
      const result = await execute(args);
      assert.match(result.content[0].text, /^FAIL: Missing vanilla assembly/);
    }
  });
}

test("references validates vanilla member names and access before lookup", async () => {
  let tool;
  registerApi({ registerTool: (value) => (tool = value) });
  const execute = (args) =>
    tool.execute(
      "id",
      {
        source: "vanilla",
        action: "references",
        target: "Terraria.Item",
        member: "NewItem",
        ...args,
      },
      undefined,
      undefined,
      { cwd },
    );
  for (const access of [
    undefined,
    "all",
    "call",
    "read",
    "write",
    "address",
    "method_ref",
  ]) {
    assert.match(
      (await execute({ access })).content[0].text,
      /^FAIL: Missing vanilla assembly/,
    );
  }
  assert.match(
    (await execute({ member: ".ctor" })).content[0].text,
    /^FAIL: Missing vanilla assembly/,
  );
  for (const target of ["Sample.Box<T, U>", "Sample.Box<T, U>.Nested"]) {
    assert.match(
      (await execute({ target })).content[0].text,
      /^FAIL: Missing vanilla assembly/,
    );
  }
  for (const [args, message] of [
    [{ source: "modder" }, 'Unsupported action "references".'],
    [{ target: undefined }, "target is required for references."],
    [{ member: " " }, "member is required for references."],
    [{ access: "bad" }, 'Unsupported access "bad".'],
    [
      { action: "search", access: "all" },
      "access is only valid for references.",
    ],
  ])
    await assert.rejects(execute(args), {
      message: "INVALID_ARGUMENT: " + message,
    });
  for (const args of [
    { target: "Item" },
    { target: "Box<T, U>" },
    { target: "Sample.Box T" },
    { target: "Terraria.Item()" },
    { member: "Item.NewItem" },
    { member: "NewItem()" },
  ]) {
    await assert.rejects(execute(args), {
      message:
        "INVALID_ARGUMENT: Use the full declaring type name and a separate member name for references.",
    });
  }
});
