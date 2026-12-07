# Bake procedural motion into portable tracks

If a source composition describes motion as a function of elapsed time, run
that function **at authoring time**. Skac can store the sampled motion as normal
clip keyframes. The `.skmotion` contains the numbers, not JavaScript, the source
composition, or a stack of rendered images.

In a Node authoring script, import from the CLI package (not the mobile runtime):

```js
import { bakeClip } from 'skia-motion-agentic-cli/src/authoring.js';

const { clip, receipt } = bakeClip({
  durationMs: 1200,
  stepMs: 1000 / 120,
  tolerance: 0.25, // artboard points for x, overridden below for opacity
  tracks: {
    x: {
      sample: (ms) => 40 + 90 * (1 - Math.exp(-ms / 180) * Math.cos(ms / 80)),
      locks: [360, 800], // retain these exact key times even if they are off the grid
    },
    alpha: {
      sample: (ms) => ms < 240 ? 0 : 1,
      tolerance: 0,
      holds: [{ fromMs: 0, atMs: 240 }],
    },
  },
});

console.log(JSON.stringify(receipt));
// Put clip in scene.clips, declare x and alpha in scene.channels, and use them
// in node properties. Enter the clip through the asset's normal state machine.
```

`bakeTrack({ durationMs, sample, tolerance, stepMs, locks, sampleTimes, holds,
maxKeys })` returns a single `track` and its `receipt`. `bakeClip` merges the
named tracks into `clip.tracks` and returns one receipt per channel. The shared
`stepMs` and `tolerance` can be overridden per track. The default grid is 120
samples per second; a tolerance must be supplied. Time arguments are in
milliseconds. The sampler must be deterministic and return finite numbers.

- `locks` keeps the exact time and sampled value as a key. Use it for editorial beats or state handoffs.
- `sampleTimes` adds exact times to the error checks without forcing keys. Probe around peaks or between frame times where a narrow gesture might otherwise be missed.
- `holds: [{ fromMs, atMs }]` asserts a constant stretch up to a jump. The player keeps the value from `fromMs` until it reaches `atMs`, when it reads the new value. Both endpoints are locked. Supply the post-jump value in `sample(atMs)`. If the value changes before the jump, set `fromMs` to where it actually becomes constant. Do not fake a jump by letting linear keys smear it over a frame.
- The maximum is **1,024 keys per track** and **16,385 combined sample points**. A bake whose simplifier cannot meet the tolerance within the key limit fails instead of silently reducing quality. For longer or more complex scenes, choose tolerance in the channel’s units, remove unneeded locks, or split into clips.

The receipt reports `samples`, `keys`, `lockedKeys` (including clip and hold
endpoints), `holds`, `stepMs`, `tolerance`, `maxMeasuredError`, and
`maxMeasuredErrorAtMs`. Its `scope: "sample-grid-only"` matters: the error was
measured at grid samples and explicit probes, not proved at all times. A
coarse grid can miss a brief spike or an unmarked discontinuity. Use an
independent denser grid if a visual beat is sensitive, then verify the **packed
file**:

```sh
skac asset pack scene.motion.json --format=binary --out=scene.skmotion
skac asset check scene.skmotion --trace=0,239.9,240,360,800,1200
skac asset storyboard scene.skmotion --trace=0,239.9,240,360,800,1200 --out=beats.png
```

Use the same inputs, viewport, fonts and camera in the source reference and the
Skac test. Compare important frames and the motion between them. A track receipt
does not verify glyphs, scene geometry, video resemblance, or device frame pacing.

## Save space without changing any keyframes

Use a compatible CLI and runtime, then run:

```sh
skac asset pack scene.motion.json --format=binary --out=before.skmotion
skac asset pack scene.motion.json --format=compact --out=compact.skmotion
skac asset unpack before.skmotion --out=before.motion.json
skac asset unpack compact.skmotion --out=compact.motion.json
cmp before.motion.json compact.motion.json
```

Compact packing losslessly stores dense tracks as time and value deltas only
when their original numbers round-trip exactly. It leaves unsupported or
inefficient tracks unchanged. It does not remove keys, alter easing, resample
audio, or change the scene's runtime cost. The receipt's file and scene byte
counts show the actual saving. It can be used independently of authoring-time
curve simplification. Older runtimes reject the compact container clearly;
use ordinary binary packing if consumers haven't upgraded.
