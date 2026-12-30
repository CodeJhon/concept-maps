// Graded concept map: click a concept in Obsidian's graph to see everything it
// depends on, arranged by grade.
//
// The rules for notes and arrows are in the concept-maps skill. Obsidian loads this file as it is;
// there is no build step.

const {
  FuzzySuggestModal, ItemView, Keymap, Modal, Notice, Plugin, debounce,
} = require("obsidian");

const VIEW_TYPE = "graded-concept-map";
const FOLDER = "concepts/";
const LINK = /\[\[([^\]|#]+)[^\]]*\]\]/g;
const HEADING = /^##[ \t]+(.+?)[ \t]*\r?$/m;

// --- The model -------------------------------------------------------------

/** Whether a note has nothing in it, as when Obsidian makes one for a clicked link. */
function isBlank(text) {
  return !text
    .replace(/^---\r?\n[\s\S]*?\r?\n---/, "")
    .replace(/^(#+[ \t].*|#+|Answer:|-)[ \t]*\r?$/gm, "")
    .trim();
}

/** Turn {concept: note text} into a Map of concept -> the concepts it needs. */
function parseNotes(texts) {
  const names = new Map(Object.keys(texts).map((n) => [n.toLowerCase(), n]));
  const notes = new Map();
  for (const [name, text] of Object.entries(texts)) {
    if (isBlank(text)) continue;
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

/** What the reader said about a concept: true, false, or null if not asked yet. */
function readMark(text) {
  const properties = text.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? "";
  const mark = properties.match(/^understood:[ \t]*(true|false)[ \t]*\r?$/im)?.[1];
  return mark ? mark.toLowerCase() === "true" : null;
}

/** Return the note's test question as { question, answer }, or null without one. */
function readTest(text) {
  const parts = text.split(HEADING);
  const i = parts.findIndex((part, n) => n % 2 && part.toLowerCase() === "test question");
  if (i < 0) return null;
  const [question, ...answer] = parts[i + 1].split(/^Answer:/m);
  if (!question.trim()) return null;
  return { question: question.trim(), answer: answer.join("Answer:").trim() };
}

/** Return the concepts a note needs that have no note, so are not on the map. */
function readUnmapped(text) {
  const parts = text.split(HEADING);
  const i = parts.findIndex((part, n) => n % 2 && part.toLowerCase() === "not mapped yet");
  if (i < 0) return [];
  return [...parts[i + 1].matchAll(/^[ \t]*[-*][ \t]+(.+?)[ \t]*\r?$/gm)]
    .map(([, name]) => plainText(name));
}

/** Return the sentence of a note's What or How section that first links `target`. */
function reasonFor(text, target) {
  const parts = text.split(HEADING);
  for (let i = 1; i < parts.length; i += 2) {
    if (!["what", "how"].includes(parts[i].toLowerCase())) continue;
    for (const sentence of parts[i + 1].split(/(?<=[.!?])\s+|\n\s*\n/)) {
      for (const [, link] of sentence.matchAll(LINK)) {
        const name = link.trim().split("/").pop().replace(/\.md$/, "");
        if (name.toLowerCase() === target.toLowerCase()) return plainText(sentence);
      }
    }
  }
  return "";
}

/** Replace links by the words they show. */
function plainText(text) {
  return text
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Measure what is left to learn. The search goes down from the start and stops at
 * every understood concept: what lies only below those is not needed.
 *
 * - toLearn: the concepts still to learn, in an order in which to learn them
 * - ready: those of them that need nothing else first, whether on the map or not
 * - skipped: the concepts that are only needed by understood ones
 * - longestChain: how many concepts are on the longest chain still to learn
 */
function measureDistance(notes, grades, understood, unmapped = new Map()) {
  const needed = new Set();
  const reached = new Set();
  const visit = (name) => {
    if (reached.has(name) || !grades.has(name)) return;
    reached.add(name);
    if (understood.has(name)) return;
    needed.add(name);
    for (const target of notes.get(name) ?? []) visit(target);
  };
  for (const [name, grade] of grades) if (grade === 1) visit(name);

  // An arrow always leads to a higher grade, so deepest first is a learning order.
  const toLearn = [...needed].sort((a, b) =>
    grades.get(b) - grades.get(a) || a.localeCompare(b));
  const chains = new Map();
  for (const name of toLearn) {
    const below = (notes.get(name) ?? []).map((target) => chains.get(target) ?? 0);
    chains.set(name, 1 + Math.max(0, ...below));
  }
  return {
    toLearn,
    // Looks past the grades shown, so a hidden prerequisite still counts.
    ready: new Set(toLearn.filter((name) => notes.has(name) && !unmapped.get(name)?.length &&
      notes.get(name).every((target) => understood.has(target)))),
    skipped: new Set([...grades.keys()].filter((name) => !reached.has(name))),
    longestChain: Math.max(0, ...chains.values()),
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
    return { from: path[0], d };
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

const MARKS = {
  true: { cls: "mark understood", title: "Understood. Click to unmark." },
  false: { cls: "mark unknown", title: "You don't know this yet. Click if you do now." },
  null: { cls: "mark", title: "Not asked yet. Click if you understand this." },
};

/**
 * Draw the map. `marks` has what the reader said about each note, `distance` comes
 * from measureDistance, `unmapped` what each note needs that is not on the map, and
 * `reasons(name)` says why a concept is on the map.
 * `onConcept(name, event)` runs when a concept is chosen, and `onMark(name)` when
 * its circle is.
 */
function drawMap(notes, grades, marks, distance, unmapped, reasons, onConcept, onMark) {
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
  const toLearn = new Set(distance.toLearn);
  for (const { from, d } of map.arrows) {
    make("path", {
      d, class: toLearn.has(from) ? "arrow" : "arrow skipped",
      "marker-end": "url(#graded-map-arrow)",
    }, svg);
  }
  for (const { name, x, y, width, height } of map.boxes) {
    const exists = notes.has(name);
    const known = marks.get(name) ?? null;
    const skipped = distance.skipped.has(name);
    const deeper = unmapped.get(name) ?? [];
    const classes = ["concept"];
    if (!exists) classes.push("missing");
    if (known) classes.push("understood");
    if (skipped) classes.push("skipped");
    if (distance.ready.has(name)) classes.push("ready");
    const group = make("g", { class: classes.join(" ") }, svg);
    make("rect", {
      x: x - width / 2, y: y - height / 2, width, height, rx: 17,
    }, group);
    make("text", { x, y: y + 5 }, group).textContent = name;
    if (deeper.length) {
      make("text", { x, y: y + height / 2 + 13, class: "deeper" }, group).textContent = "• • •";
    }
    make("title", {}, group).textContent = [
      exists ? "" : "No note yet.",
      skipped ? "Not needed: only concepts you understand rely on it." : "",
      distance.ready.has(name) ? "Ready to learn: you know everything it needs." : "",
      deeper.length ? `Not mapped yet: ${deeper.join(", ")}.` : "",
      ...reasons(name),
    ].filter(Boolean).join("\n");
    if (!exists) continue;
    group.setAttribute("tabindex", "0");
    group.setAttribute("role", "button");
    group.addEventListener("click", (event) => onConcept(name, event));
    group.addEventListener("keydown", (event) => {
      if (event.key === "Enter") onConcept(name, event);
    });

    const [cx, cy] = [x + width / 2 - 5, y - height / 2 + 2];
    const mark = make("g", {
      class: MARKS[known].cls + (skipped ? " skipped" : ""), tabindex: 0,
      role: "checkbox", "aria-checked": known ?? "mixed", "aria-label": `${name}: understood`,
    }, svg);
    make("circle", { cx, cy, r: 9 }, mark);
    if (known) make("path", { d: `M${cx - 4} ${cy} l3 3 l5 -6` }, mark);
    else if (known === false) {
      make("path", { d: `M${cx - 3} ${cy - 3} l6 6 m0 -6 l-6 6` }, mark);
    } else make("text", { x: cx, y: cy + 4 }, mark).textContent = "?";
    make("title", {}, mark).textContent = MARKS[known].title;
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
    const { texts, notes, marks } = await this.plugin.readNotes();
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
    const understood = new Set([...marks.keys()].filter((name) => marks.get(name) && notes.has(name)));
    const unmapped = new Map([...notes.keys()].map((name) => [name, readUnmapped(texts[name])]));
    const distance = measureDistance(notes, shown, understood, unmapped);
    const openNote = (name) => {
      const file = this.plugin.conceptFiles().find((f) => f.basename === name);
      if (file) this.app.workspace.openLinkText(file.path, "", "tab");
    };
    // Why a concept is on the map: the sentences that need it, one for each arrow.
    const reasons = (name, from = [...shown.keys()]) => from
      .filter((user) => notes.get(user)?.includes(name))
      .sort((a, b) => shown.get(a) - shown.get(b))
      .map((user) => `Needed for ${user}: ${reasonFor(texts[user], name)}`);

    this.contentEl.createDiv({ cls: "graded-map-drawing" }).appendChild(
      drawMap(notes, shown, marks, distance, unmapped, reasons, (name, event) => {
        if (name === this.start || Keymap.isModEvent(event)) openNote(name);
        else this.show(name);
      }, (name) => this.mark(name, texts[name], marks.get(name))));

    const { toLearn, ready, skipped, longestChain } = distance;
    const hidden = grades.size - shown.size;
    if (!toLearn.length) {
      say(`You understand ${this.start}, so there is nothing left to learn here.`);
    } else {
      say(
        `Still to learn: ${toLearn.length} of ${shown.size} concepts. ` +
        `Longest chain of them: ${longestChain}.` +
        (skipped.size
          ? ` Not needed, because you know what relies on them: ${skipped.size}.` : "") +
        (hidden ? ` Deeper concepts not shown: ${hidden}.` : ""));
      this.contentEl.createEl("h4", { text: "Learn in this order" });
      const list = this.contentEl.createEl("ol", { cls: "graded-map-order" });
      for (const name of toLearn) {
        const item = list.createEl("li");
        if (notes.has(name)) {
          const link = item.createEl("a", { text: name, href: "#" });
          link.addEventListener("click", (event) => {
            event.preventDefault();
            openNote(name);
          });
        } else item.createSpan({ text: name });
        const state = !notes.has(name) ? "no note yet" : ready.has(name) ? "ready to learn" : "";
        if (state) item.createSpan({ cls: "graded-map-state", text: state });
        const deeper = unmapped.get(name) ?? [];
        if (deeper.length) {
          item.createSpan({
            cls: "graded-map-state", text: `not mapped yet: ${deeper.join(", ")}`,
          });
        }
        const [reason] = reasons(name, toLearn);
        if (reason) item.createDiv({ cls: "graded-map-message", text: reason });
      }
    }
    say(
      "Click a concept to map it, or its circle to mark it as understood. " +
      "Click the top concept to open its note.");
  }

  /** Mark a concept, or unmark it. Marking asks the note's test question first. */
  async mark(name, text, known) {
    const save = async (value) => {
      await this.plugin.setUnderstood(name, value);
      await this.render();
    };
    const test = known ? null : readTest(text);
    if (test) new TestModal(this.app, name, test, save).open();
    else await save(!known);
  }
}

/** Ask a concept's test question, because "I understand this" can be wrong. */
class TestModal extends Modal {
  constructor(app, name, test, save) {
    super(app);
    Object.assign(this, { name, test, save });
  }

  onOpen() {
    this.titleEl.setText(this.name);
    const add = (text) => this.contentEl.createEl("p", { cls: "graded-map-test", text });
    const buttons = (...all) => {
      const bar = this.contentEl.createDiv({ cls: "modal-button-container" });
      for (const [text, run] of all) {
        bar.createEl("button", { text }).addEventListener("click", () => run(bar));
      }
      bar.querySelector("button").focus();
    };
    const finish = (value) => () => {
      this.close();
      this.save(value);
    };
    add(plainText(this.test.question));
    buttons(["Show answer", (bar) => {
      bar.remove();
      add(this.test.answer ? `Answer: ${plainText(this.test.answer)}` : "This note has no answer.");
      buttons(["I got it right", finish(true)], ["Not yet", finish(false)]);
    }], ["I don't know", finish(false)]);
  }

  onClose() { this.contentEl.empty(); }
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
    const marks = new Map();
    await Promise.all(this.conceptFiles().map(async (file) => {
      const text = await this.app.vault.cachedRead(file);
      texts[file.basename] = text;
      marks.set(file.basename, readMark(text));
    }));
    return { texts, notes: parseNotes(texts), marks };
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
  parseNotes, gradeConcepts, layOut, readMark, readTest, readUnmapped, reasonFor,
  isBlank, measureDistance,
};
