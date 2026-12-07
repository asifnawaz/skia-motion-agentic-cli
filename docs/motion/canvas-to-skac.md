# Port a Canvas animation to Skac

Keep the original as a visual reference. Translate the scene and its timing,
not the Canvas API calls one by one. Use the same viewport, fonts and sound.
Save editable `.motion.json`, pack it, then compare actual renders.

| Canvas | Skac | What to check |
| --- | --- | --- |
| `globalAlpha` | A node or group's `opacity`, bound to a channel for fades | Group opacity composites once. If Canvas faded each draw separately, fade the children instead. |
| `globalCompositeOperation` | `blend`: `plus` for `lighter`, or `screen`, `multiply`, `overlay` where supported | Inspect overlapping shapes on the actual backdrop. Not all Canvas blend modes are supported. |
| `shadowBlur` / shadow colour and offset | Text `glow` for a halo or offset shadow; group `blur` for an entire layer; shape `feather` for soft edges | Canvas blur values are not interchangeable with Skia sigma. Compare the visible extent. |
| `setLineDash` / `lineDashOffset` | `stroke.dash.intervals` and `stroke.dash.phase` | Use an even list of positive dash and gap lengths. Repeat an odd-length Canvas list twice; omit dash for a solid stroke. Match the offset direction visually. |
| `createLinearGradient` / `createRadialGradient` | A linear or radial gradient fill with ordered stops | Use the [gradient examples](gradients.md). Canvas two-circle gradients do not generally map to one radial fill. |
| `fillText` / `measureText` | A shaped text node, plus `asset check --text-layout` and CanvasKit frames | Declare host font names in top-level `fontSlots` and supply the actual files with `--font=Name=path.ttf`. The check is not a standalone text-metrics API. |
| Highlight a word in a paragraph | `wordMark` behind the word and `wordAnchors` for a landing target | These are not glyph recolouring. Keep joined Arabic in one paragraph; independent text nodes are appropriate for genuinely separate labels, not for simulating rich text within Arabic. |

## Loop a background without baking the whole timeline

Run `skac asset guide canvas-to-skac` for the same workflow and support limits as JSON.

Give each machine layer its own channels. One background clip loops via
`loop: "loop"`; a separate foreground clip plays once. For a scrolling
pattern, place an extra copy past the viewport edge. Move the group by
exactly one tile period, so resetting its position does not change the
visible pattern. This example moves a repeating pattern with
one background channel and two keys; the clip can repeat for the whole video.

```sh
skac asset sample canvas-loop loop.motion.json
skac asset check loop.motion.json
skac asset pack loop.motion.json --out=loop.skmotion
skac asset preview loop.skmotion --duration-ms=1200
skac asset storyboard loop.skmotion --trace=0,100,350,400,500,800,1100 --size=128x128 --out=loop-sheet.png
skac asset video loop.skmotion --duration-ms=1200 --fps=20 --out=loop.mp4
```

Do not export with `--clip=foreground`: it isolates that clip and does not
replay the machine's background layer. Do not put the same output channel
in both layers. For rain or dust, use seamless, static vector tiles with a
few separately timed group transforms. This is not a particle emitter:
there is no per-copy clock, phase, speed, spawn or lifetime. `repeat.drift`
only fans out up to 64 copies along fixed seeded offsets. Use an actual
contact sheet to check that a tiling workaround looks good enough.

## Verify before doing a full encode

1. Run `asset check --text-layout` on the source, at delivery size with the
   actual fonts. For an aimed landing, declare `wordAnchors` on the text and
   give the moving node channel-driven x and y. Check the same moments with
   and without `--strict`: a strict placement failure can return before
   the fit report. Use the non-strict run to collect text fit and overlap
   warnings, then rerun strict as a gate.
2. Open the generated `.preview.html` to play, pause, seek and try inputs without encoding a video. Set `--duration-ms=47000` to review a longer timeline of short looping clips; for synced audio, use `--audio-timeline` instead and let the media set the duration. The HTML renderer is SVG, not the release pixel reference. Render a packed storyboard at cut points, caption peaks, and either
   side of loop boundaries. The routine is fast to iterate because it renders
   only chosen times, not because the exporter is GPU accelerated. For audio,
   render a short proof with the original mix before exporting the full scene.
3. Compare decoded frames with [video parity](video-parity.md). That check
   measures pixels and presentation times, not audio or reading time. Current
   layout checks report sampled geometry and overlap, not per-caption intervals
   of effective opacity or a reading-time verdict. Test onset and legibility
   from the real preview or output.
4. Pack early and read the size receipt. Looping chops out repeated time;
   compact packing losslessly reduces the stored tracks. Neither makes an
   expensive scene draw faster. For long mixes, use `--audio-file` for export
   or have the app play audio separately rather than embedding it in every pack.
5. Ship with a CLI and app runtime that support the fields in use. Forcing
   `--format=binary` only makes the container legacy-readable; it does not
   make new fields such as gradients compatible with runtime 4.0.0.
