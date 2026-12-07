# Reuse pure-code 2D effects across scenes

Keep reusable scene-building functions in one Node module, and import them from
every child scene, like a Canvas scene kit. The included module is
`skia-motion-agentic-cli/src/authoring-kit.js`. Pin the CLI version in the
authoring project so a kit update does not alter locked scenes.

- `rainLayer({ id, width, height, tileHeight, periodMs, seed, count, ... })`
  draws a seeded vector tile and scrolls the whole tile with two position keys.
  Add separate layers with distinct IDs, speeds and seeds for near/far depth.
  Drops in one layer share a clock. This is not an emitter or a simulation.
- `glow({ x, y, radius, color, opacity, blend })` returns a bounded radial
  vector halo. Bind `x` or `y` to a declared channel for movement without
  animating the gradient itself.
- `composeScene({ name, width, height, fragments, values })` combines fragments
  back to front. A fragment may contain `nodes`, `channels`, `clips` and
  machine `layers`. Duplicate channel, clip and layer names fail. Add a
  foreground clip independently of any looping effect.

The kit generates normal editable `.motion.json`. It does not add a runtime
plugin, custom expression parser, background image or executable code to the
pack. Shape geometry and animation data still belong to each generated scene.

## Run the two examples

Use the bundled generators from any working directory:

```sh
skac asset sample kit-street street.motion.json
skac asset sample kit-observatory observatory.motion.json
skac asset check street.motion.json
skac asset pack street.motion.json --format=binary
skac asset pack observatory.motion.json --format=binary
skac asset storyboard street.skmotion --trace=0,200,430 --out=street.png
skac asset storyboard observatory.skmotion --trace=0,200,430 --out=observatory.png
```

For the source, see `templates/authoring-kit/street.mjs` and
`templates/authoring-kit/observatory.mjs` in the CLI package. Both scripts
can also run directly in a checkout, for example
`node templates/authoring-kit/street.mjs street.motion.json`.

Render the machine, not a named foreground clip, to keep both background and
foreground moving. For a long review use `asset preview --duration-ms=60000`,
then inspect actual packed CanvasKit frames before and after a loop seam.
The packed rain-only regression test checks identical pixels at 0, 1,000 and
60,000 ms while requiring different pixels at 250 ms. Both example scenes
also render the same pixels individually and as selected bundle artboards.

## What the kit saves

The same two-key rain clip serves a one-second or one-minute machine replay.
The size of the *motion* therefore does not grow with rain duration, but the
vector tile geometry still has to be stored. Keep the number of layers and
drops appropriate to the viewport and test the cost on the target device.

| Code-only example, ordinary binary packs | Bytes |
| --- | ---: |
| Street (two rain layers, one glow) | 13,967 |
| Observatory (one rain layer, moving glow) | 12,740 |
| Two separate packs | 26,707 |
| Same two artboards in one package | 26,785 |

These examples have no embedded fonts, images or audio. An existing binary
bundle deduplicates identical resource bytes when present; it does not
deduplicate these vector recipes or their paths. The shared code saves
authoring duplication; a versioned cross-file runtime library would be
separate work. Check the consuming runtime's supported fields: forcing
`--format=binary` does not teach a previous runtime to draw new gradient stops.
