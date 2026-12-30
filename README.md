# Concept maps

See how far a text is from what you know: which concepts you need to understand it, in
what order to learn them, and how many are left.

There are two tools. The `concept-maps` skill for Claude Code reads a text and writes one
short note per concept. The "Graded concept map" plugin for Obsidian draws the map from
those notes.

## Using it from this folder

Open `vault/` as a vault in Obsidian and turn on the plugin, as in step 3 below. Open
Claude Code in this folder to build maps. The notes go in `vault/concepts/`.

## Setting it up in a project

1. Copy `.claude/skills/concept-maps/` into the project's `.claude/skills/`.
2. Copy `vault/.obsidian/plugins/graded-concept-map/` into `.obsidian/plugins/` of the
   project's Obsidian vault. The vault can be anywhere in the project.
3. In Obsidian, open Settings > Community plugins, turn on community plugins, then enable
   "Graded concept map". If it is not listed, press the reload button next to "Installed
   plugins".
4. In Settings > Files and links, set "Default location for new notes" to the folder
   `concepts`.

The notes go in a folder called `concepts` at the top of the vault. The skill makes it if
it is not there.

## Building a map

Open Claude Code in the project and give the skill a text, or the path to a file, and how
many rounds to do:

    /concept-maps <paste the text here> 3 rounds
    /concept-maps docs/design.md 3 rounds

For a folder of documents, say which concept you want to understand:

    /concept-maps docs/ virtual memory, 3 rounds

In the first round it writes a note for the starting concept. In each later round it
writes notes for the concepts the notes so far depend on. Without a number it does 4
rounds.

**To be asked what you know as the map grows**, add the word `guided`:

    /concept-maps docs/design.md 5 rounds guided

After each round it asks which of the new concepts you understand, and goes deeper only
below the ones you do not. It stops when every branch ends in something you know, or at
the number of rounds you gave.

Every concept on the map gets a note, named in lowercase with dashes, such as
`program-counter.md`. What the last notes need beyond that is listed at
their end, under "Not mapped yet".

**To go deeper later**, name any concept on the map that you do not understand:

    /concept-maps add 2 rounds from warp

If its note has nothing listed under "Not mapped yet", the skill first explains more in that
note, one level further down, and goes on from there.

**To remove concepts**, name them:

    /concept-maps remove warp and fetch-stage

This deletes their notes and the links to them. If other notes are left that nothing else
needs, it lists them and asks before deleting them. If you want a concept to stop counting
because you already know it, mark it as understood instead.

Check the notes and edit them as you like. A `[[link]]` in a note's What or How section is
an arrow on the map: the note cannot be understood without the linked concept.
If you link to a concept that has no note, ask for a round from the note you changed.

## Reading the map in Obsidian

Click a concept in the graph, or the plugin's button in the left bar, to open its map.

The map is arranged in grades. The concept you start from is grade 1, and every other
concept's grade is the length of the longest chain that leads to it, so deeper needs sit
lower. There can be more grades than you did rounds, because concepts found in the same
round can need each other.

| On the map | Meaning |
|---|---|
| Tick | You understand the concept |
| Cross | You do not understand it yet |
| Question mark | You have not been asked |
| Thick border | Ready to learn: you know everything it needs |
| Faded | Not needed: only concepts you understand rely on it |
| Three dots below | It needs more concepts that are not mapped yet. Hover to see which |
| Dashed | It has no note, or a blank one. This happens if you link to a new concept by hand |

- **Mark a concept as understood** by clicking its circle. You first get the note's test
  question, because it is easy to think you understand something. Click again to unmark
  it. You can also change the `understood` property at the top of the note.
- **See why a concept is there** by hovering over it.
- **Move around** by clicking a concept, which redraws the map from there. Back returns.
- **Open a note** by clicking the top concept, or by Ctrl+clicking any other.
- **Limit the grades shown** with the menu at the top.

Under the map you see how many concepts you still have to learn, how many are on the
longest chain of them, and an order to learn them in. The count stops at the concepts you
understand, and at the grade you chose. The map redraws itself when a note changes.
