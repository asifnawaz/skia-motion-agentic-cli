# Agent tooling benchmark: Catu 2D

This is a vector-only asset sample, not the 3D game. `node bench/catu2d/recipe.mjs` emits a blocking pass and a refined pass as editable source. The refined pass retains the turnaround's forehead stripes, smirk, teal bomber and cream cargo trousers, with separate pivots for the face, tail and wave. It makes no 1:1 or 3D claim.

```sh
out=skia-motion-out/catu-benchmark
node bench/catu2d/recipe.mjs
node bin/skac.js asset pack "$out/catu-after.motion.json" --format=binary --out="$out/Catu-after.skmotion" --force
node bin/skac.js asset audit "$out/Catu-after.skmotion"
node bin/skac.js asset storyboard "$out/Catu-after.skmotion" --trace=0,195,373,545,720,1100 --commands='greet@0.1 skip@0.49 greet@0.63' --size=280x366 --force
node bench/asset-storyboard.mjs "$out/catu-after.motion.json" '0,195,373,545,720,1100' '280x366' 'greet@0.1 skip@0.49 greet@0.63'
```

On Asif's Linux PC, five paired runs of the same refined packed asset took a median 1,281 ms as six standalone PNG renders and 281 ms for one six-tile storyboard (4.56× faster for this CLI render/replay task). This excludes time spent designing artwork, LLM token use, and performance on a phone. A packed comparison regression checks the rendered tile pixels against standalone PNGs.

The first refined wave passed schema validation but peaked at 41.7 degrees across one 16 ms interval. The audit made that transition visible. After the motion adjustment it measured 14.3 degrees at the same cadence. The rapid intentional blink is still an advisory. The released-format packed files contain only vector data.

The next workflow candidate is a named-patch command with one staged verification/pack receipt. Audit authoring and device frame timing as separate gates. No runtime speed claim and no WordQuran app edits.

`node bench/catu2d/build-bench.mjs` compares four separate commands (check, audit, pack, storyboard) to one `asset build` across five paired runs and verifies byte-identical packed output. Median: 696 to 320 ms; CLI JSON on stdout: 10,154 to 383 bytes. Receipts live on disk. Stdout bytes are not LLM token counts, and this is not a full authoring benchmark.

## Recut elbow and rig contract

The third recipe output, `catu-recut.motion.json`, splits the sleeve into independently painted upper and lower groups. It bends through an elbow channel while reassembling to the previous uncut art at rest.

```sh
node bin/skac.js asset frame "$out/Catu-after.skmotion" --trace=0 --out="$out/Catu-uncut-rest.png"
node bin/skac.js asset build "$out/catu-recut.motion.json" --rig-contract="$out/catu-rig.json" --require-rig --commands='greet@0.1 skip@0.49 greet@0.63' --trace=0,237,382,545,720,1100 --out="$out/recut-verified"
```

The accepted neutral raster differed on 52 of 36,183 painted pixels above the 12-level colour/alpha threshold (0.14%; limits are explicit for this case). The isolated paint groups overlapped throughout 244 elbow samples; both planted paw markers held at 0 pt drift. These are not a global art-quality score. An independent region/edge review can still spot an imperfect cuff or fold. The regression fixtures deliberately change neutral paint, pull the sleeve's paint away while leaving its anchor aligned and cover the scene with a backdrop, or let a painted foot slide: all must fail before publication.

### Greeting pose regression

Generate the recipe and copy the existing pinned uncut rest reference into its output directory. Build `catu-greet.motion.json` with `--require-rig --clip=greet --trace=0,170,255,310,405,490,650,870`. The contract checks the raised paw relative to the wrist and cheek. Inspect the lift, both extremes and return in the packed storyboard; a pass does not assess the drawing.

Apply the same contract to `catu-greet-regression.motion.json` using `--rig-contract=catu-greet.rig.json --require-rig`. This variant advances the previous shoulder/elbow curves and locks its wrist. The wrist stays attached, but the contract rejects its sideways paw. Do not regenerate the pinned rest reference from either variant.

### Continuous sleeve and hand pacing

For `catu-continuous-greet.motion.json`, the sleeve and its trim deform across the elbow instead of rotating clipped pieces. Use the generated sidecar with `--require-rig --commands="greet@0.12 greet@0.82" --trace=0,440,570,805,935,1070,1380,1580,1950`. The generated sidecar independently replays one and two taps, confirms the greet actually started, and requires the same state and motion at sampled times, even when the build command omits `--commands`. Review a full, uncut replay as well as the worst-speed interval. The contour assertion verifies construction, not appearance.

For a regression comparison, apply the `paw-travel` speed limit to the older `catu-greet.motion.json` over its own 870 ms duration; the quick lift fails the same speed limit. Point `one-sleeve-silhouette` at `sleeveSocket` in the old cut rig to see its clipped, layered sleeve fail the new contour construction check.
