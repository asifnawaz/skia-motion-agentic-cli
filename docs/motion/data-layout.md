# Verify data-driven layout

Start with `skac asset guide row` or `skac asset guide repeat`. Use a CLI and mobile runtime that
both understand the feature. Skac 4.0.0 cannot read these new fields. Keep the JSON source for checks
and render the packed file to verify what ships:

```sh
skac asset check board.motion.json --text-layout --font=Quran=./quran.ttf --size=360x640
skac asset pack board.motion.json --format=binary
skac asset frame board.skmotion --font=Quran=./quran.ttf --size=360x640 --trace=0 --out=board.png
```

## Wrap independent slots

Use `row: { "direction": "rtl", "gap": 5, "wrap": { "width": 300, "lineGap": 8, "maxLines": 3 } }`.
Give the row children in logical reading order. The first word stays on the right. Each line uses
the same start edge; the first line is centred vertically at the group's origin and subsequent lines
are below it. A line break is decided by measured ink, not by character count. Without `wrap`, the
existing one-line layout is unchanged. A wrapping row accepts up to 64 children. Single oversized
children are not truncated or split by the row. Optional `maxLines` is a diagnostic budget, not
a clip: `asset check` reports the worst sampled count and time in `rowWrap`, and emits
`row-wrap-line-budget` if the row exceeds its budget (an error under `--strict`). Change the layout or page the content
instead of hiding the extra line.

Do not split a shaped ayah just to highlight a word. Use one text node and its word marker when word
positions and Arabic shaping need to agree. Separate slots are useful when each word is genuinely a
separate object. Keep the words in their slots and animate their opacity for a timed reveal;
replacing values with empty strings changes measured widths and can reflow the layout. Do not use an
SVG to sign off on Arabic glyphs or line breaks. PNG frames and contact sheets use CanvasKit. Check
the longest content at the smallest width, and check with the actual bundled or host-provided font.

## Bound repetitive shapes

Use `repeat: { "count": { "value": "count" }, "max": 30, "columns": 6, "stepX": 12, "stepY": 12 }`
on a group with one ellipse or rounded rectangle child with no ID and a numeric machine value
called `count`. Copies have fixed spacing in group coordinates. A negative `stepX` fills from the
right. The host owns the count. Set it with `MotionPlayer` like any other number; when drawing a
stateless `MotionPicture`, use `numbers={{ count: 7 }}`. The count is truncated and clamped to
the group maximum. A board can reserve up to 8,192 instances; this is a safety limit, not a guarantee
of frame rate. At counts above 64, bounds diagnostics use the grid envelope rather than one
diagnostic box per copy. Repeat does not create interactive children, individual styling, or
arbitrary index expressions. Use separate groups for different shapes or host-rendered data rows.

For a small dust accent, add `"drift": { "x": "spreadX", "y": "spreadY", "seed": 12 }` to
`repeat` on a group with a maximum of 64 copies. Amplitudes can be constants or channels.
Each copy has a deterministic signed fraction of each amplitude, so animating the channels
fans the dots out and settles them reproducibly. There is no particle lifetime, random spawning,
or per-copy state. Use a normal grid without drift for dense counts.

In checks and packed PNG frames, replay the declared default, zero, the first cell on the second row,
the actual large count, and a value above the declared maximum. Example:
`--commands="count=0@0 count=7@0.25 count=30@0.5 count=999@0.75"`. Static, separated flat-colour cells batch into cached geometry at large counts.
Verify dense grids on the target device before using them in an animated scene.
