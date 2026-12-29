# Concept maps

This project shows a reader how far a text is from what they know. It traces the
concepts needed to understand the text, writes one note per concept, and arranges
the concepts by depth.

To turn a text into notes, use the `build-map` skill. The Obsidian plugin draws the map
from the notes.

## Layout

- `vault/`: an Obsidian vault
  - `concepts/`: one note per concept; the file name is the concept's name
  - `sources/`: the texts that maps were built from
  - `templates/Concept.md`: the layout of a concept note
- `vault/.obsidian/plugins/graded-concept-map/`: an Obsidian plugin that draws the
  graded map when a concept is clicked in the graph. It is plain JavaScript with no
  build step. After changing it, switch it off and on in Obsidian's settings.

## The model

- **Arrow.** A `[[link]]` in a note's What or How section means the note cannot be
  understood without the linked concept. The notes are the only record of the
  arrows, so to change the map, edit a note. The plugin redraws the map by itself.
- **Grade.** The starting concept is grade 1. Any other concept's grade is the
  number of concepts on the longest chain from the start to it.
- **No loops.** If two concepts need each other, split one into a basic version and
  a deeper version, each with its own note.

## Writing a note

- **Properties.** Every note starts with an `understood` property, shown in Obsidian
  as a checkbox. It records whether the user understands the concept, so write new
  notes with `understood: false` and change it only when the user tells you to:

      ---
      understood: false
      ---

- **What** says what the concept is. Every note has it.
- **How** says how it works or how it is done. Leave the section out for a pure
  definition.
- **Test question** asks what the thing does in a simple case, followed by a line
  starting with `Answer:`. The note alone must be enough to answer it.

Rules:

- One concept per note, small enough that a reader can say whether they understand
  it.
- Keep only what is needed to understand the concept. If a sentence can be cut and
  the test question can still be answered, cut it.
- Link a concept if the explanation fails for a reader who does not know it. Do not
  link examples, analogies or side remarks.
- Name every concept the explanation relies on, and link it the first time it
  appears. Do not leave a needed technical term unlinked.
- Everyday words and ideas need no link.
- Name notes in the singular with a capital first letter, such as `Program counter`.
  To fit the sentence, use `[[Thread|threads]]`. Avoid `\ / : * ? " < > | # ^ [ ]`
  in names.

For example, `Compound interest.md`:

    ---
    understood: false
    ---
    ## What

    Compound interest is [[Interest]] that is paid on earlier interest as well as on
    the [[Principal]].

    ## How

    At the end of each period, the interest is added to the balance. The next period's
    interest is worked out on that larger balance.

    ## Test question

    You save 100 at 10% a year. How much interest do you earn in the second year?

    Answer: 11, because the balance is 110 by then.

The user checks and edits the notes by hand. Do not rewrite or delete an existing
note unless they ask.
