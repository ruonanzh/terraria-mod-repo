(() => {
  function failure(code) {
    return Object.assign(new Error(code), { code });
  }

  function parseManifest(file) {
    if (file?.encoding !== "utf8" || typeof file.revision !== "string" || !file.revision) {
      throw failure("MANIFEST_INVALID");
    }
    const manifest = JSON.parse(file.data);
    if (manifest?.version !== 1) throw failure("MANIFEST_INVALID");
    return manifest;
  }

  function makeChangeId() {
    const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  function create({ sendMessage, worldDirectory, readManifest, onState, onSaved, pollInterval = 4000 }) {
    let state = { status: "unloaded" };
    let revision;
    let generation = 0;
    let confirmedRevision;
    let pending;
    let sequence = 0;
    let poll;
    let checking;

    function setState(status, code) {
      if (state.status === status && state.code === code) return;
      state = code ? { status, code } : { status };
      onState?.(state);
    }

    function load(file) {
      parseManifest(file);
      if (state.status === "saving") return file.revision === confirmedRevision;
      revision = file.revision;
      generation++;
      setState("idle");
      return true;
    }

    async function verifyRevision() {
      const attempt = generation;
      try {
        const file = await readManifest();
        if (generation !== attempt || state.status === "stale") return false;
        parseManifest(file);
        if (file.revision === revision) return true;
        setState("stale", "WORLD_CHANGED");
      } catch {
        if (generation === attempt && state.status !== "stale") setState("stale", "RELOAD_REQUIRED");
      }
      return false;
    }

    function guard() {
      if (state.status !== "idle" && state.status !== "error") return Promise.resolve(false);
      return verifyRevision();
    }

    function check() {
      checking ??= guard().finally(() => { checking = undefined; });
      return checking;
    }

    function start() {
      poll ??= setInterval(() => { void check(); }, pollInterval);
    }

    function stop() {
      clearInterval(poll);
      poll = undefined;
    }

    function request(type, expected, fields, timeout) {
      return new Promise((resolve, reject) => {
        const requestId = `world-save-${++sequence}`;
        const settle = (error) => {
          clearTimeout(timer);
          pending = undefined;
          if (error) reject(error);
          else resolve();
        };
        const timer = timeout === undefined ? undefined : setTimeout(() => settle(failure("SAVE_FAILED")), timeout);
        pending = { requestId, expected, settle };
        try {
          sendMessage({ type, requestId, ...fields });
        } catch (error) {
          settle(error);
        }
      });
    }

    function receive(message) {
      if (!pending || message?.requestId !== pending.requestId) return false;
      if (message.type === pending.expected) pending.settle();
      else if (message.type === "editor:error") pending.settle(failure(message.code ?? "SAVE_FAILED"));
      else return false;
      return true;
    }

    async function save(operations) {
      if ((state.status !== "idle" && state.status !== "error") || !Array.isArray(operations) || !operations.length) {
        return false;
      }
      generation++;
      setState("saving");
      try {
        const changeId = makeChangeId();
        const baseRevision = revision;
        const data = JSON.stringify({ version: 1, changeId, baseRevision, operations });
        if (!await verifyRevision()) return false;
        await request("editor:save", "editor:saved", { path: `${worldDirectory()}/changes-${changeId}.json`, data }, 30000);

        // Saving a world can take longer than a file request. Wait for the host's outcome.
        let applyError;
        try {
          await request("editor:apply", "editor:applied", { changeId });
        } catch (error) {
          applyError = error;
        }

        let file;
        let found;
        try {
          file = await readManifest();
          found = parseManifest(file);
        } catch {
          setState("stale", "RELOAD_REQUIRED");
          return false;
        }
        if (file.revision === baseRevision && applyError) throw applyError;
        if (file.revision === baseRevision || found.lastEditorChangeId !== changeId) {
          setState("stale", file.revision === baseRevision ? "RELOAD_REQUIRED" : "WORLD_CHANGED");
          return false;
        }

        confirmedRevision = file.revision;
        try {
          if (await onSaved?.(file) === false) throw failure("RELOAD_REQUIRED");
        } catch {
          setState("stale", "RELOAD_REQUIRED");
          return false;
        }
        revision = file.revision;
        if (!await verifyRevision()) return false;
        setState("idle");
        return true;
      } catch (error) {
        setState("error", error.code ?? "SAVE_FAILED");
        return false;
      } finally {
        confirmedRevision = undefined;
      }
    }

    return { load, check, start, stop, guard, save, receive, getState: () => state };
  }

  globalThis.WorldSave = { create };
})();
