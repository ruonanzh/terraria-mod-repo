(() => {
  const modes = ["pan", "brush", "fill", "picker", "select", "eraser"];
  const layers = ["tile", "wall", "liquid"];
  const copy = {
    "en-US": {
      modes: "Map tools", pan: "Move", brush: "Brush", fill: "Fill area", picker: "Pick material", select: "Select rectangle", eraser: "Eraser",
      history: "Edit history", undo: "Undo", redo: "Redo", layer: "Layer", tile: "Block", wall: "Wall", liquid: "Liquid",
      size: "Size", amount: "Amount", materials: "Materials", search: "Search materials", empty: "No matching materials",
      preview: "Local preview", previewDetail: "Edits are held in this preview and are discarded when the map is refreshed or closed.",
    },
    "zh-CN": {
      modes: "\u5730\u56fe\u5de5\u5177", pan: "\u5e73\u79fb", brush: "\u753b\u7b14", fill: "\u586b\u5145\u533a\u57df", picker: "\u62fe\u53d6\u6750\u6599", select: "\u9009\u62e9\u77e9\u5f62\u533a\u57df", eraser: "\u6a61\u76ae\u64e6",
      history: "\u7f16\u8f91\u5386\u53f2", undo: "\u64a4\u9500", redo: "\u91cd\u505a", layer: "\u56fe\u5c42", tile: "\u65b9\u5757", wall: "\u5899", liquid: "\u6db2\u4f53",
      size: "\u5927\u5c0f", amount: "\u6db2\u91cf", materials: "\u6750\u6599", search: "\u641c\u7d22\u6750\u6599", empty: "\u6ca1\u6709\u5339\u914d\u7684\u6750\u6599",
      preview: "\u672c\u5730\u9884\u89c8", previewDetail: "\u6539\u52a8\u4ec5\u4fdd\u7559\u5728\u5f53\u524d\u9884\u89c8\u4e2d，\u5237\u65b0\u6216\u5173\u95ed\u5730\u56fe\u4f1a\u6e05\u9664\u6539\u52a8。",
    },
    "zh-TW": {
      modes: "\u5730\u5716\u5de5\u5177", pan: "\u5e73\u79fb", brush: "\u756b\u7b46", fill: "\u586b\u6eff\u5340\u57df", picker: "\u62fe\u53d6\u6750\u6599", select: "\u9078\u53d6\u77e9\u5f62\u5340\u57df", eraser: "\u6a61\u76ae\u64e6",
      history: "\u7de8\u8f2f\u8a18\u9304", undo: "\u5fa9\u539f", redo: "\u91cd\u505a", layer: "\u5716\u5c64", tile: "\u78da\u584a", wall: "\u7246", liquid: "\u6db2\u9ad4",
      size: "\u5927\u5c0f", amount: "\u6db2\u91cf", materials: "\u6750\u6599", search: "\u641c\u5c0b\u6750\u6599", empty: "\u6c92\u6709\u7b26\u5408\u7684\u6750\u6599",
      preview: "\u672c\u6a5f\u9810\u89bd", previewDetail: "\u8b8a\u66f4\u50c5\u4fdd\u7559\u65bc\u76ee\u524d\u7684\u9810\u89bd，\u91cd\u65b0\u6574\u7406\u6216\u95dc\u9589\u5730\u5716\u6703\u6e05\u9664\u8b8a\u66f4。",
    },
  };

  const catalog = Object.fromEntries(Object.entries(globalThis.TerrariaMaterials).map(([layer, entries]) =>
    [layer, new Map(entries.map((entry) => [entry.id, entry]))]));

  function availableMaterials(materials) {
    return Object.fromEntries(layers.map((layer) => {
      const list = (materials?.[layer] ?? []).map(([id, en, zh]) => {
        const entry = catalog[layer].get(id);
        return { ...entry, id, en: en || entry?.en || String(id), zh: zh || entry?.zh };
      });
      return [layer, list];
    }));
  }

  function materialName(entry, locale) {
    if (locale === "zh-TW") return entry.tw || entry.zh || entry.en;
    if (locale === "zh-CN") return entry.zh || entry.en;
    return entry.en;
  }

  function filterMaterials(entries, search) {
    const term = search.normalize("NFKC").trim().toLowerCase();
    if (!term) return entries;
    if (/^#?\d+$/.test(term)) return entries.filter(({ id }) => id === Number(term.replace(/^#/, "")));
    return entries.filter((entry) => [entry.key, entry.en, entry.zh, entry.tw].some((name) =>
      name?.normalize("NFKC").toLowerCase().includes(term)));
  }

  function boundedNumber(input, fallback) {
    return Number.isFinite(input.valueAsNumber)
      ? Math.max(Number(input.min), Math.min(input.max ? Number(input.max) : Number.MAX_SAFE_INTEGER, Math.trunc(input.valueAsNumber)))
      : fallback;
  }

  function create({ locale = "en-US", onChange = () => {} } = {}) {
    const $ = (id) => document.getElementById(id);
    const panel = $("palette-panel");
    const layerInput = $("palette-layer");
    const sizeInput = $("brush-size");
    const amountInput = $("liquid-amount");
    const search = $("palette-search");
    const list = $("material-list");
    const toggle = $("toggle-materials");
    const selected = $("selected-material");
    const modeButtons = new Map(modes.map((mode) => [mode, $(`${mode}-mode`)]));
    let mode = "pan";
    let enabled = false;
    let materials = availableMaterials(null);
    let chosen = {};
    let size = 1;
    let amount = 255;
    let expanded = true;
    let canUndo = false;
    let canRedo = false;

    function getSettings() {
      const layer = layerInput.value;
      return {
        layer,
        id: chosen[layer] ?? null,
        size: boundedNumber(sizeInput, size),
        amount: boundedNumber(amountInput, amount),
      };
    }

    function buttonText(button, label) {
      button.title = label;
      button.setAttribute("aria-label", label);
    }

    function highlightSelection() {
      const { layer, id } = getSettings();
      const entry = materials[layer].find((item) => item.id === id);
      selected.textContent = entry ? `${materialName(entry, locale)} · #${id}` : "";
      selected.title = selected.textContent;
      selected.hidden = !entry;
      selected.style.setProperty("--swatch", entry?.color === "transparent" ? "" : entry?.color ?? "");
      for (const button of list.children) {
        button.setAttribute("aria-pressed", String(Number(button.dataset.id) === id));
      }
    }

    function renderList() {
      const { layer } = getSettings();
      const entries = filterMaterials(materials[layer], search.value);
      $("material-empty").hidden = entries.length > 0;
      const fragment = document.createDocumentFragment();
      for (const entry of entries) {
        const name = materialName(entry, locale);
        const button = document.createElement("button");
        button.className = "material-option";
        button.type = "button";
        button.dataset.id = String(entry.id);
        buttonText(button, `${name} · #${entry.id}`);
        button.disabled = !enabled;
        const swatch = document.createElement("i");
        swatch.setAttribute("aria-hidden", "true");
        if (entry.color && entry.color !== "transparent") swatch.style.setProperty("--swatch", entry.color);
        const caption = document.createElement("span");
        caption.textContent = name;
        button.append(swatch, caption);
        fragment.append(button);
      }
      list.replaceChildren(fragment);
      list.scrollTop = 0;
      highlightSelection();
    }

    function renderMode() {
      const painting = mode === "brush" || mode === "fill";
      panel.hidden = !painting && mode !== "eraser" && mode !== "picker";
      $("material-heading").hidden = !painting;
      toggle.setAttribute("aria-expanded", String(expanded));
      $("material-picker").hidden = !painting || !expanded;
      $("brush-size-field").hidden = mode !== "brush" && mode !== "eraser";
      $("liquid-amount-field").hidden = !painting || layerInput.value !== "liquid";
      for (const [tool, button] of modeButtons) button.setAttribute("aria-pressed", String(tool === mode));
      panel.closest(".workbench").classList.toggle("has-palette", !panel.hidden);
    }

    function setHistory(undo, redo) {
      canUndo = undo;
      canRedo = redo;
      $("undo-edit").disabled = !enabled || !canUndo;
      $("redo-edit").disabled = !enabled || !canRedo;
    }

    function setEnabled(value) {
      if (enabled === value) return;
      enabled = value;
      for (const input of [layerInput, sizeInput, amountInput, search, toggle, ...modeButtons.values(), ...list.children]) {
        input.disabled = !enabled;
      }
      setHistory(canUndo, canRedo);
    }

    function setMode(value) {
      mode = value;
      renderMode();
    }

    function setLocale(value) {
      locale = copy[value] ? value : "en-US";
      const labels = copy[locale];
      for (const [tool, button] of modeButtons) buttonText(button, labels[tool]);
      buttonText($("undo-edit"), labels.undo);
      buttonText($("redo-edit"), labels.redo);
      $("mode-controls").setAttribute("aria-label", labels.modes);
      $("edit-history").setAttribute("aria-label", labels.history);
      panel.setAttribute("aria-label", labels.materials);
      list.setAttribute("aria-label", labels.materials);
      search.setAttribute("aria-label", labels.search);
      search.placeholder = labels.search;
      $("preview-note").title = labels.previewDetail;
      for (const element of document.querySelectorAll("[data-palette-copy]")) {
        element.textContent = labels[element.dataset.paletteCopy];
      }
      renderList();
    }

    function setMaterials(value) {
      materials = availableMaterials(value);
      chosen = Object.fromEntries(layers.map((layer) => {
        const previous = materials[layer].find(({ id }) => id === chosen[layer]);
        return [layer, (previous ?? materials[layer][0])?.id];
      }));
      renderList();
    }

    function select(layer, id, liquidAmount) {
      if (!materials[layer]?.some((entry) => entry.id === id)) return false;
      const layerChanged = layerInput.value !== layer;
      layerInput.value = layer;
      chosen[layer] = id;
      if (layer === "liquid" && Number.isInteger(liquidAmount) && liquidAmount > 0 && liquidAmount <= 255) {
        amount = liquidAmount;
        amountInput.value = String(amount);
      }
      if (layerChanged || search.value && !filterMaterials(materials[layer], search.value).some((entry) => entry.id === id)) {
        search.value = "";
        renderList();
      } else {
        highlightSelection();
      }
      renderMode();
      onChange(getSettings());
      return true;
    }

    toggle.addEventListener("click", () => {
      expanded = !expanded;
      renderMode();
    });
    list.addEventListener("click", (event) => {
      const button = event.target.closest(".material-option");
      if (enabled && button) select(layerInput.value, Number(button.dataset.id));
    });
    search.addEventListener("input", renderList);
    layerInput.addEventListener("change", () => {
      search.value = "";
      renderList();
      renderMode();
      onChange(getSettings());
    });
    sizeInput.addEventListener("input", () => onChange(getSettings()));
    amountInput.addEventListener("input", () => onChange(getSettings()));
    sizeInput.addEventListener("change", () => {
      size = boundedNumber(sizeInput, size);
      sizeInput.value = String(size);
      onChange(getSettings());
    });
    amountInput.addEventListener("change", () => {
      amount = boundedNumber(amountInput, amount);
      amountInput.value = String(amount);
      onChange(getSettings());
    });

    setLocale(locale);
    setMode(mode);
    return { getSettings, select, setLocale, setMode, setEnabled, setMaterials, setHistory };
  }

  globalThis.TerrariaPalette = { create, availableMaterials, filterMaterials, materialName };
})();
