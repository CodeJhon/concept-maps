# Concept maps

This project develops two tools that will move into other projects:

- `.claude/skills/build-map/SKILL.md`: the skill that turns a text into concept notes. It
  must work on its own, so keep every rule for the notes in that file and none here.
- `vault/.obsidian/plugins/graded-concept-map/`: the Obsidian plugin that draws the map
  from the notes. It is plain JavaScript with no build step. After changing it, switch it
  off and on in Obsidian's settings, and run `node --test tests/*.test.js`.

`README.md` is for the people who use the tools. The notes in `vault/` are examples to
try them on.
