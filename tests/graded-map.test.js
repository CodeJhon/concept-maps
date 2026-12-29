// Tests for the plugin's model. Run from the project folder: node --test tests/*.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

// The plugin only needs Obsidian's classes to exist when it is loaded.
const load = Module._load;
Module._load = (name, ...rest) => name === "obsidian"
  ? { FuzzySuggestModal: class {}, ItemView: class {}, Modal: class {}, Plugin: class {} }
  : load(name, ...rest);
const {
  parseNotes, gradeConcepts, layOut, readMark, readTest, reasonFor, measureDistance,
} = require("../vault/.obsidian/plugins/graded-concept-map/main.js").model;

const graph = (arrows) => new Map(Object.entries(arrows));
const measure = (notes, start, known = [], limit = Infinity) => {
  const grades = new Map([...gradeConcepts(notes, start)].filter(([, g]) => g <= limit));
  return measureDistance(notes, grades, new Set(known));
};

// The example of the paper, Figure 2.
const PAPER = graph({
  "Warp divergence": ["SIMT execution", "Branch"],
  "SIMT execution": ["Warp", "Instruction"],
  Branch: ["Instruction", "Program counter"],
  Warp: ["Thread"],
  "Program counter": ["Instruction", "Memory address"],
  Thread: [], Instruction: [], "Memory address": [],
});

/** The rule worked out the slow way: list every chain of unknown concepts. */
function bruteForce(notes, start, known, grades) {
  const chains = [];
  const walk = (chain) => {
    const last = chain.at(-1);
    if (known.has(last) || !grades.has(last)) return;
    chains.push(chain);
    for (const target of notes.get(last) ?? []) walk([...chain, target]);
  };
  walk([start]);
  return {
    toLearn: new Set(chains.flat()),
    longestChain: Math.max(0, ...chains.map((chain) => chain.length)),
  };
}

function checkAllMarks(notes, start) {
  const all = gradeConcepts(notes, start);
  const names = [...all.keys()].filter((name) => notes.has(name));
  let cases = 0;
  for (let limit = 1; limit <= Math.max(...all.values()); limit++) {
    const grades = new Map([...all].filter(([, g]) => g <= limit));
    for (let bits = 0; bits < 2 ** names.length; bits++) {
      const known = new Set(names.filter((_, i) => bits & (1 << i)));
      const got = measureDistance(notes, grades, known);
      const want = bruteForce(notes, start, known, grades);
      assert.deepEqual(new Set(got.toLearn), want.toLearn);
      assert.equal(got.toLearn.length, want.toLearn.size);
      assert.equal(got.longestChain, want.longestChain);
      got.toLearn.forEach((name, i) => {
        for (const target of notes.get(name) ?? []) {
          if (want.toLearn.has(target)) assert.ok(got.toLearn.indexOf(target) < i);
        }
        assert.equal(got.ready.has(name),
          notes.has(name) && notes.get(name).every((target) => known.has(target)));
      });
      for (const name of got.skipped) {
        assert.ok(!want.toLearn.has(name));
        for (const [user, targets] of notes) {
          if (targets.includes(name)) assert.ok(!want.toLearn.has(user));
        }
      }
      cases++;
    }
  }
  return cases;
}

test("grades follow the longest chain, as in the paper's Figure 2", () => {
  assert.deepEqual(Object.fromEntries(gradeConcepts(PAPER, "Warp divergence")), {
    "Warp divergence": 1, "SIMT execution": 2, Branch: 2, Warp: 3, "Program counter": 3,
    Thread: 4, Instruction: 4, "Memory address": 4,
  });
});

test("a shortcut arrow does not lower a grade", () => {
  assert.equal(gradeConcepts(graph({ A: ["C", "B"], B: ["C"], C: [] }), "A").get("C"), 3);
});

test("a loop is refused and named", () => {
  assert.throws(() => gradeConcepts(graph({ A: ["B"], B: ["C"], C: ["B"] }), "A"), /B → C → B/);
  assert.throws(() => gradeConcepts(graph({ A: ["A"] }), "A"), /A → A/);
});

test("with nothing understood, everything is left to learn", () => {
  const { toLearn, longestChain, skipped } = measure(PAPER, "Warp divergence");
  assert.equal(toLearn.length, 8);
  assert.equal(longestChain, 4);
  assert.equal(skipped.size, 0);
});

test("the count stops at understood concepts", () => {
  const { toLearn, skipped } = measure(PAPER, "Warp divergence", ["SIMT execution"]);
  assert.deepEqual([...skipped].sort(), ["Thread", "Warp"]);
  // Instruction is still needed, through Branch.
  assert.deepEqual(toLearn,
    ["Instruction", "Memory address", "Program counter", "Branch", "Warp divergence"]);
});

test("understanding all direct needs leaves only the start", () => {
  const { toLearn, ready } = measure(PAPER, "Warp divergence", ["SIMT execution", "Branch"]);
  assert.deepEqual(toLearn, ["Warp divergence"]);
  assert.ok(ready.has("Warp divergence"));
});

test("understanding the start leaves nothing", () => {
  const { toLearn, longestChain, skipped } = measure(PAPER, "Warp divergence", ["Warp divergence"]);
  assert.deepEqual(toLearn, []);
  assert.equal(longestChain, 0);
  assert.equal(skipped.size, 7);
});

test("understanding only a deep concept skips nothing above it", () => {
  assert.equal(measure(PAPER, "Warp divergence", ["Thread"]).toLearn.length, 7);
});

test("the count stops at the grade limit, and a hidden need is not called ready", () => {
  const { toLearn, ready, longestChain } = measure(PAPER, "Warp divergence", [], 2);
  assert.deepEqual(toLearn, ["Branch", "SIMT execution", "Warp divergence"]);
  assert.equal(longestChain, 2);
  assert.equal(ready.size, 0);
});

test("a concept without a note counts as left to learn, but is not ready", () => {
  const { toLearn, ready } = measure(graph({ A: ["B"] }), "A");
  assert.deepEqual(toLearn, ["B", "A"]);
  assert.equal(ready.size, 0);
});

test("every set of marks and every limit on the paper's map", (t) => {
  t.diagnostic(`${checkAllMarks(PAPER, "Warp divergence")} cases`);
});

test("every set of marks and every limit on 300 random maps", (t) => {
  let seed = 1, cases = 0;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let n = 0; n < 300; n++) {
    const names = "ABCDEFGH".slice(0, 1 + Math.floor(random() * 8)).split("");
    const notes = new Map(names.map((name, i) =>
      [name, names.slice(i + 1).filter(() => random() < 0.4)]));
    for (const name of names.slice(1)) if (random() < 0.15) notes.delete(name);
    cases += checkAllMarks(notes, "A");
  }
  t.diagnostic(`${cases} cases`);
});

test("marks: understood, not understood, and not asked", () => {
  const note = (line) => `---\n${line}\n---\n## What\n`;
  assert.equal(readMark(note("understood: true")), true);
  assert.equal(readMark(note("understood: false")), false);
  assert.equal(readMark(note("understood:")), null);
  assert.equal(readMark(note("tags: x")), null);
  assert.equal(readMark("## What\nunderstood: true"), null);
  assert.equal(readMark("---\r\nunderstood: true\r\n---\r\n"), true);
});

test("arrows come only from What and How", () => {
  const notes = parseNotes({
    A: "## What\nx [[b|the b]] [[B]] [[C#Part]]\n## How\n[[dir/D]]\n## Test question\n[[E]]",
    B: "## what\r\nnone\r\n",
  });
  assert.deepEqual(notes.get("A"), ["B", "C", "D"]);
  assert.deepEqual(notes.get("B"), []);
});

test("the test question and its answer are read apart", () => {
  assert.deepEqual(readTest("## What\nx\n\n## Test question\n\nWhy?\n\nAnswer: because.\n"),
    { question: "Why?", answer: "because." });
  assert.deepEqual(readTest("## Test question\nWhy?"), { question: "Why?", answer: "" });
  assert.equal(readTest("## What\nx"), null);
  assert.equal(readTest("## What\nx\n## Test question\n\n"), null);
});

test("the reason is the sentence with the link, in plain words", () => {
  const text = "## What\n\nA warp is a group. It runs [[Thread|threads]] on a\n[[GPU]]. End.\n";
  assert.equal(reasonFor(text, "Thread"), "It runs threads on a GPU.");
  assert.equal(reasonFor(text, "gpu"), "It runs threads on a GPU.");
  assert.equal(reasonFor(text, "Other"), "");
});

test("the drawing has one box per concept and one arrow per need", () => {
  const map = layOut(PAPER, gradeConcepts(PAPER, "Warp divergence"));
  assert.equal(map.boxes.length, 8);
  assert.equal(map.arrows.length, [...PAPER.values()].flat().length);
  assert.ok(map.arrows.every(({ from, d }) => PAPER.has(from) && !d.includes("NaN")));
});
