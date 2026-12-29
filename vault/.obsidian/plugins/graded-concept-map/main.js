// Graded concept map: click a concept in Obsidian's graph to see everything it
// depends on, arranged by grade.
//
// The rules for notes and arrows are in CLAUDE.md. Obsidian loads this file as it is;
// there is no build step.

const {
  FuzzySuggestModal, ItemView, Keymap, Notice, Plugin, debounce,
} = require("obsidian");

const VIEW_TYPE = "graded-concept-map";
const FOLDER = "concepts/";
const LINK = /\[\[([^\]|#]+)[^\]]*\]\]/g;
const HEADING = /^##[ \t]+(.+?)[ \t]*\r?$/m;

// --- The model -------------------------------------------------------------

/** Turn {concept: note text} into a Map of concept -> the concepts it needs. */
function parseNotes(texts) {
  const names = new Map(Object.keys(texts).map((n) => [n.toLowerCase(), n]));
  const notes = new Map();
  for (const [name, text] of Object.entries(texts)) {
    const parts = text.split(HEADING);
    const targets = [];
    for (let i = 1; i < parts.length; i += 2) {
      if (!["what", "how"].includes(parts[i].toLowerCase())) continue;
      for (const [, link] of parts[i + 1].matchAll(LINK)) {
        let target = link.trim().split("/").pop().replace(/\.md$/, "");
        target = names.get(target.toLowerCase()) ?? target;
        if (!targets.includes(target)) targets.push(target);
      }
    }
    notes.set(name, targets);
  }
  return notes;
}

/** Return Map of concept -> grade for all that `start` needs. Throws on a loop. */
function gradeConcepts(notes, start) {
  const order = [];
  const done = new Set();
  const chain = [];
  const visit = (name) => {
    if (chain.includes(name)) {
      const loop = [...chain.slice(chain.indexOf(name)), name].join(" → ");
      throw new Error(
        `These concepts need each other: ${loop}\n` +
        "Split one into a basic version and a deeper version."
      );
    }
    if (done.has(name)) return;
    chain.push(name);
    for (const target of notes.get(name) ?? []) visit(target);
    chain.pop();
    done.add(name);
    order.push(name);
  };
  visit(start);

  const grades = new Map(order.map((name) => [name, 1]));
  for (const name of [...order].reverse()) {
    for (const target of notes.get(name) ?? []) {
      grades.set(target, Math.max(grades.get(target), grades.get(name) + 1));
    }
  }
  return grades;
}

/** Whether a note's properties say `understood: true`. */
function isUnderstood(text) {
  const properties = text.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? "";
  return /^understood:[ \t]*true[ \t]*\r?$/im.test(properties);
}

/** Count the concepts still to learn, and those on the longest chain of them. */
function measureDistance(notes, grades, understood) {
  const chains = new Map();
  const deepestFirst = [...grades.keys()].sort((a, b) => grades.get(b) - grades.get(a));
  for (const name of deepestFirst) {
    const below = (notes.get(name) ?? []).map((target) => chains.get(target) ?? 0);
    chains.set(name, understood.has(name) ? 0 : 1 + Math.max(0, ...below));
  }
  return {
    toLearn: deepestFirst.filter((name) => !understood.has(name)).length,
    longestChain: Math.max(...chains.values()),
  };
}

// --- The drawing -----------------------------------------------------------

/** Return positions for the boxes and arrows, with one row per grade. */
function layOut(notes, grades) {
  const rowHeight = 110, boxHeight = 34, gap = 36, left = 100, top = 50;

  // An arrow that skips rows gets an invisible point in each row it crosses, so
  // that it is routed around the boxes there. Boxes are strings, points objects.
  const rows = Array.from({ length: Math.max(...grades.values()) }, () => []);
  for (const [name, grade] of grades) rows[grade - 1].push(name);
  const paths = [];
  for (const name of grades.keys()) {
    for (const target of notes.get(name) ?? []) {
      if (!grades.has(target)) continue;
      const path = [name];
      for (let g = grades.get(name) + 1; g < grades.get(target); g++) {
        const point = {};
        rows[g - 1].push(point);
        path.push(point);
      }
      paths.push([...path, target]);
    }
  }

  const above = new Map(), below = new Map();
  const add = (map, key, value) =>
    map.has(key) ? map.get(key).push(value) : map.set(key, [value]);
  for (const path of paths) {
    for (let i = 1; i < path.length; i++) {
      add(below, path[i - 1], path[i]);
      add(above, path[i], path[i - 1]);
    }
  }

  // Reorder each row by the average position of its neighbours, which reduces
  // crossings.
  const reorder = (row, other, neighbours) => {
    const place = new Map(other.map((item, i) => [item, (i + 0.5) / other.length]));
    const keys = new Map(row.map((item, i) => {
      const near = (neighbours.get(item) ?? []).map((n) => place.get(n));
      const key = near.length
        ? near.reduce((a, b) => a + b, 0) / near.length
        : (i + 0.5) / row.length;
      // Rounded so that ties stay ties.
      return [item, Math.round(key * 1e9) / 1e9];
    }));
    row.sort((a, b) => keys.get(a) - keys.get(b));
  };
  for (let n = 0; n < 8; n++) {
    for (let i = 1; i < rows.length; i++) reorder(rows[i], rows[i - 1], above);
    for (let i = rows.length - 2; i >= 0; i--) reorder(rows[i], rows[i + 1], below);
  }

  const widthOf = (item) => (typeof item === "string" ? 28 + 8 * item.length : 10);
  const rowWidths = rows.map((row) =>
    row.reduce((sum, item) => sum + widthOf(item), 0) + gap * (row.length - 1));
  const drawingWidth = Math.max(...rowWidths);
  const at = new Map();
  rows.forEach((row, i) => {
    let x = left + (drawingWidth - rowWidths[i]) / 2;
    for (const item of row) {
      at.set(item, [x + widthOf(item) / 2, top + i * rowHeight]);
      x += widthOf(item) + gap;
    }
  });

  const arrows = paths.map((path) => {
    let d = "";
    for (let i = 1; i < path.length; i++) {
      let [x1, y1] = at.get(path[i - 1]);
      let [x2, y2] = at.get(path[i]);
      if (typeof path[i - 1] === "string") y1 += boxHeight / 2;
      if (typeof path[i] === "string") y2 -= boxHeight / 2 + 2;
      const middle = (y1 + y2) / 2;
      if (!d) d = `M${x1} ${y1}`;
      d += ` C${x1} ${middle} ${x2} ${middle} ${x2} ${y2}`;
    }
    return d;
  });
  const boxes = [...grades.keys()].map((name) => {
    const [x, y] = at.get(name);
    return { name, x, y, width: widthOf(name), height: boxHeight };
  });
  return {
    width: left + drawingWidth + 40,
    height: top + (rows.length - 1) * rowHeight + 50,
    gradeLabels: rows.map((_, i) => top + i * rowHeight + 5),
    arrows,
    boxes,
  };
}

/**
 * Draw the map. `onConcept(name, event)` runs when a concept is chosen, and
 * `onMark(name)` when its "understood" circle is.
 */
function drawMap(notes, grades, understood, onConcept, onMark) {
  const make = (tag, attributes, parent) => {
    const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, value);
    parent?.appendChild(el);
    return el;
  };
  const map = layOut(notes, grades);
  const svg = make("svg", {
    class: "graded-map-svg", width: map.width, height: map.height,
  });
  const marker = make("marker", {
    id: "graded-map-arrow", viewBox: "0 0 10 10", refX: 9, refY: 5,
    markerWidth: 8, markerHeight: 8, orient: "auto",
  }, make("defs", {}, svg));
  make("path", { d: "M0 0 L10 5 L0 10 z", class: "arrow-head" }, marker);

  map.gradeLabels.forEach((y, i) => {
    make("text", { x: 20, y, class: "grade" }, svg).textContent = `Grade ${i + 1}`;
  });
  for (const d of map.arrows) {
    make("path", { d, class: "arrow", "marker-end": "url(#graded-map-arrow)" }, svg);
  }
  for (const { name, x, y, width, height } of map.boxes) {
    const exists = notes.has(name);
    const known = understood.has(name);
    const group = make("g", {
      class: `concept${exists ? "" : " missing"}${known ? " understood" : ""}`,
    }, svg);
    make("rect", {
      x: x - width / 2, y: y - height / 2, width, height, rx: 17,
    }, group);
    make("text", { x, y: y + 5 }, group).textContent = name;
    if (!exists) {
      make("title", {}, group).textContent = "No note yet";
      continue;
    }
    group.setAttribute("tabindex", "0");
    group.setAttribute("role", "button");
    group.addEventListener("click", (event) => onConcept(name, event));
    group.addEventListener("keydown", (event) => {
      if (event.key === "Enter") onConcept(name, event);
    });

    const [cx, cy] = [x + width / 2 - 5, y - height / 2 + 2];
    const mark = make("g", {
      class: known ? "mark understood" : "mark", tabindex: 0, role: "checkbox",
      "aria-checked": known, "aria-label": `${name}: understood`,
    }, svg);
    make("circle", { cx, cy, r: 9 }, mark);
    if (known) make("path", { d: `M${cx - 4} ${cy} l3 3 l5 -6` }, mark);
    make("title", {}, mark).textContent =
      known ? "Understood. Click to unmark." : "Click if you understand this.";
    mark.addEventListener("click", () => onMark(name));
    mark.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      onMark(name);
    });
  }
  return svg;
}

// --- Obsidian --------------------------------------------------------------

class GradedMapView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.start = null;
    this.limit = 0; // 0 shows every grade
    this.earlier = [];
  }

  getViewType() { return VIEW_TYPE; }
  getDisplayText() { return this.start ? `Map: ${this.start}` : "Graded concept map"; }
  getIcon() { return "network"; }

  // Obsidian saves this, so that the map is still there after a restart.
  getState() { return { ...super.getState(), start: this.start, limit: this.limit }; }

  async setState(state, result) {
    this.start = state?.start ?? this.start;
    this.limit = state?.limit ?? this.limit;
    await super.setState(state, result);
    await this.render();
  }

  async onOpen() { await this.render(); }

  async show(start) {
    if (this.start && this.start !== start) this.earlier.push(this.start);
    this.start = start;
    await this.render();
    this.app.workspace.requestSaveLayout();
  }

  async render() {
    // If a newer render starts while the notes are being read, let it win.
    const turn = (this.turn = (this.turn ?? 0) + 1);
    const { notes, understood } = await this.plugin.readNotes();
    if (turn !== this.turn) return;

    this.contentEl.empty();
    this.leaf.updateHeader?.();
    const say = (text) =>
      this.contentEl.createDiv({ cls: "graded-map-message", text });

    if (!this.start) {
      say("Click a concept in the graph to see what it depends on.");
      return;
    }
    const bar = this.contentEl.createDiv({ cls: "graded-map-bar" });
    if (this.earlier.length) {
      const back = bar.createEl("button", { text: "Back" });
      back.addEventListener("click", () => {
        this.start = this.earlier.pop();
        this.render();
        this.app.workspace.requestSaveLayout();
      });
    }
    bar.createDiv({ cls: "graded-map-title", text: this.start });
    if (!notes.has(this.start)) {
      say(`There is no note called "${this.start}" in ${FOLDER}`);
      return;
    }

    let grades;
    try {
      grades = gradeConcepts(notes, this.start);
    } catch (error) {
      say(error.message);
      return;
    }

    const deepest = Math.max(...grades.values());
    const select = bar.createEl("select", { cls: "dropdown" });
    select.setAttribute("aria-label", "Number of grades to show");
    select.createEl("option", { text: "All grades", value: "0" });
    for (let n = 2; n < deepest; n++) {
      select.createEl("option", { text: `Grades 1 to ${n}`, value: String(n) });
    }
    select.value = String(this.limit < deepest ? this.limit : 0);
    select.addEventListener("change", () => {
      this.limit = Number(select.value);
      this.render();
      this.app.workspace.requestSaveLayout();
    });

    const shown = new Map(
      [...grades].filter(([, grade]) => !this.limit || grade <= this.limit));
    this.contentEl.createDiv({ cls: "graded-map-drawing" }).appendChild(
      drawMap(notes, shown, understood, (name, event) => {
        if (name === this.start || Keymap.isModEvent(event)) {
          const file = this.plugin.conceptFiles().find((f) => f.basename === name);
          if (file) this.app.workspace.openLinkText(file.path, "", "tab");
        } else {
          this.show(name);
        }
      }, async (name) => {
        await this.plugin.setUnderstood(name, !understood.has(name));
        await this.render();
      }));
    const { toLearn, longestChain } = measureDistance(notes, shown, understood);
    say(toLearn
      ? `Still to learn: ${toLearn} of ${shown.size} concepts. ` +
        `Longest chain of them: ${longestChain}.`
      : "You understand every concept on this map.");
    const hidden = grades.size - shown.size;
    say(
      (hidden ? `Deeper concepts not shown: ${hidden}. ` : "") +
      "Click a concept to map it, or its circle to mark it as understood. " +
      "Click the top concept to open its note.");
  }
}

class ConceptPicker extends FuzzySuggestModal {
  constructor(plugin) {
    super(plugin.app);
    this.plugin = plugin;
    this.setPlaceholder("Which concept do you want to understand?");
  }
  getItems() { return this.plugin.conceptFiles().map((file) => file.basename); }
  getItemText(name) { return name; }
  onChooseItem(name) { this.plugin.openMap(name); }
}

class GradedMapPlugin extends Plugin {
  async onload() {
    this.hooked = new Map();
    this.registerView(VIEW_TYPE, (leaf) => new GradedMapView(leaf, this));
    const pick = () => new ConceptPicker(this).open();
    this.addRibbonIcon("network", "Show a graded concept map", pick);
    this.addCommand({ id: "pick", name: "Choose a concept to map", callback: pick });

    const { workspace, vault } = this.app;
    this.registerEvent(workspace.on("layout-change", () => this.hookGraphs()));
    this.registerEvent(workspace.on("active-leaf-change", () => this.hookGraphs()));
    workspace.onLayoutReady(() => {
      this.hookGraphs();
      const redraw = debounce(() => {
        for (const leaf of workspace.getLeavesOfType(VIEW_TYPE)) leaf.view.render?.();
      }, 500, true);
      const refresh = (file, oldPath) => {
        if (file.path.startsWith(FOLDER) || oldPath?.startsWith(FOLDER)) redraw();
      };
      for (const event of ["create", "modify", "delete", "rename"]) {
        this.registerEvent(vault.on(event, refresh));
      }
    });
  }

  onunload() {
    for (const [renderer, { original, replacement }] of this.hooked) {
      if (renderer.onNodeClick === replacement) renderer.onNodeClick = original;
    }
  }

  // Obsidian has no official way to react to a click in the graph, so this
  // replaces the graph's own click handler. If an update to Obsidian removes it,
  // the graph behaves as usual and the ribbon button still opens maps.
  hookGraphs() {
    const { workspace } = this.app;
    const current = new Map();
    for (const type of ["graph", "localgraph"]) {
      for (const { view } of workspace.getLeavesOfType(type)) {
        const renderer = view.renderer;
        if (typeof renderer?.onNodeClick !== "function") continue;
        const known = this.hooked.get(renderer);
        if (known && renderer.onNodeClick === known.replacement) {
          current.set(renderer, known);
          continue;
        }
        const original = renderer.onNodeClick;
        const replacement = (event, id, nodeType) => {
          const file = this.conceptFiles().find((f) => f.path === id);
          if (!file || Keymap.isModEvent(event)) {
            return original.call(renderer, event, id, nodeType);
          }
          this.openMap(file.basename);
        };
        renderer.onNodeClick = replacement;
        current.set(renderer, { original, replacement });
      }
    }
    this.hooked = current;
  }

  conceptFiles() {
    return this.app.vault.getMarkdownFiles()
      .filter((file) => file.path.startsWith(FOLDER))
      .sort((a, b) => (a.path < b.path ? -1 : 1));
  }

  async readNotes() {
    const texts = {};
    const understood = new Set();
    await Promise.all(this.conceptFiles().map(async (file) => {
      const text = await this.app.vault.cachedRead(file);
      texts[file.basename] = text;
      if (isUnderstood(text)) understood.add(file.basename);
    }));
    return { notes: parseNotes(texts), understood };
  }

  async setUnderstood(name, value) {
    const file = this.conceptFiles().find((f) => f.basename === name);
    if (!file) return;
    try {
      await this.app.fileManager.processFrontMatter(file, (properties) => {
        properties.understood = value;
      });
    } catch (error) {
      new Notice(`Could not update the properties of "${name}": ${error.message}`);
    }
  }

  async openMap(name) {
    const { workspace } = this.app;
    let [leaf] = workspace.getLeavesOfType(VIEW_TYPE);
    if (!leaf) {
      leaf = workspace.getLeaf("split", "vertical");
      await leaf.setViewState({ type: VIEW_TYPE, active: true });
    }
    await workspace.revealLeaf(leaf);
    if (leaf.view instanceof GradedMapView) await leaf.view.show(name);
    else new Notice("The graded map could not be opened.");
  }
}

module.exports = GradedMapPlugin;
module.exports.model = {
  parseNotes, gradeConcepts, layOut, isUnderstood, measureDistance,
};
