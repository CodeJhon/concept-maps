# Concept maps

Trace the concepts needed to understand a text, and arrange them by depth.

Open this top folder in VS Code, for the plugin and the agent's files.

- `vault/`: notes. Open this folder as a vault in Obsidian.
  - `sources/`: one note per text to understand
  - `concepts/`: one note per concept
  - `templates/`: the starting layout for a concept note

A `[[link]]` in a note's What or How section is an arrow: the note cannot be
understood without the linked concept.

## Building a map from a text

Open Claude Code in this folder and give the `build-map` skill a text, or the path
to a file, and a number of grades:

    /build-map <paste the text here> 3 grades

The agent writes the missing concept notes. Then click the starting concept in
Obsidian's graph to see the map. Check the notes and edit them as you like.

- `CLAUDE.md`: what the agent knows about this project, including the rules for notes
- `.claude/skills/build-map/SKILL.md`: the steps it follows

## Seeing the map inside Obsidian

The vault includes a plugin, `graded-concept-map`. To turn it on, open Settings >
Community plugins, turn on community plugins, then enable "Graded concept map". If it
is not listed, press the reload button next to "Installed plugins".

- Click a concept in the graph: its graded map opens beside the graph.
- Click a concept in the map: the map is redrawn from there. Back returns.
- Click the top concept, or Ctrl+click any concept, to open its note.
- A dashed box is a linked concept that has no note yet.
- Click the circle on a concept to mark it as understood, or to unmark it. This is the
  same as the `understood` checkbox at the top of its note.

Under the map you see how many concepts you still have to learn, and how many are on
the longest chain of them.

The map redraws itself when you edit a note.
