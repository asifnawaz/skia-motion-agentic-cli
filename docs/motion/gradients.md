# Linear gradients in portable assets

Run `skac asset guide lighting` for JSON examples and verification commands. Use a
matching CLI and runtime that both declare gradient support. The 4.0.0 release
rejects the new linear fields.

## Shapes

Use the same `fill` slot as a solid color or a radial fill on a path,
ellipse, or rounded rectangle:

```json
{
  "kind": "linear",
  "x1": 0,
  "y1": 0,
  "x2": 0,
  "y2": "lightY",
  "colors": ["#040912", "#07141F", "#0A1A22"],
  "positions": [0, 0.55, 1]
}
```

Declare `lightY` as a channel before using it. The endpoints are in the shape's
parent coordinate system, like its `x` and `y`, not fractions of its bounds.
Use 2 to 16 hex colors, optionally with alpha. `positions` gives one normalized
offset per color in nondecreasing order. With no positions, stops are evenly
spaced, including the original two-stop syntax. This applies equally to a radial
fill, whose geometry is `x`, `y` and `radius`. Outside the endpoints the stop
colors continue; coincident linear endpoints paint the final color. For a fixed light
wash, use numeric coordinates. Move a group or fade a stable fill where that
gives the same look and avoids rebuilding an animated shader every frame.

## Text

Keep the solid `fill` and set `gradient` to a linear object whose coordinates
are **numbers relative to the paragraph origin**, not channel names. For gold
type, make a short vertical gradient around the glyph height. The paint does not
change shaping or the measured line layout. The whole text can fade with
`opacity`; gradient endpoints on text do not animate, and rolling numbers
cannot use `gradient`. Use `wordMark` to highlight one shaped word, not a second
text node placed over the paragraph.

## What counts as verification

Check the source and pack it. Render the packed file to PNG at the start,
midpoint and end at the actual viewport. Inspect whether both stops appear
where intended, including when the text moves or aligns RTL. For text with
embedded-font variation, wrapping or glow, SVG and the HTML preview are
reference views, not proof of the paragraph the Skia app draws. PNG uses the
app drawing code via CanvasKit. Check actual handset playback before reporting
Android or iOS parity.

## Backdrop-dependent lighting and texture

Use `blend: "overlay"` on a shape, or a group containing the image or shapes to
blend. For grain, create a group with `opacity: 0.05`, `blend: "overlay"`, and one
child image. Put the group after the backdrop it should affect. The blend mode
uses that backdrop; render over the intended art rather than judging it on an
empty transparent board. Skin and text colors can shift if you put the grain
group after them instead of behind them.
