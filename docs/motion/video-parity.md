# Render and verify the real packed scene

An SVG preview verifies state and timing, not finished pixels. Render the actual
packed asset through the CanvasKit path and mux the authored audio, then compare
at matching frames. Do not wrap the reference MP4 and call it an animation port.

```sh
skac asset pack scene.motion.json --format=binary --out=scene.skmotion
skac asset video scene.skmotion --clip=main --size=1080x1920 --fps=30 --audio=score --out=candidate.mp4
skac compare original.mp4 candidate.mp4 --parity
skac compare original.mp4 candidate.mp4 --parity --frames=180 --size=540x960
```

The last command is a bounded, normalised opening comparison. It cannot prove
1:1 parity. A full native-resolution run reports the first different frame,
the number of different frames, timing mismatches and `exactVideo`. The check
uses decoded RGB pixel hashes and relative presentation timestamps; it does
not compare audio or perceptual similarity, and a different encode can change
decoded pixels. Input is local MP4 or MOV. `audioCompared: false` is explicit. A prefix that matches still
has `exactVideo: false`. Use the usual Skac comparison or open same-time frames
to judge visual quality when exact parity is not the criterion.

## Find the parts worth opening

```sh
skac compare original.mp4 candidate.mp4 --review --out=review.png
```

On local MP4/MOV files with the same aspect ratio and starting beat, this
samples luma five times per second (up to 120 seconds). It lists three-second
windows, their image difference, and peak motion over 400 ms. A window with a
reference motion peak of 6 or more and a candidate peak below 6 is flagged as
a missing event; the reverse is marked as unexpected.
Open the paired PNG in the returned order (reference left, candidate right).
Inspect missed beats first, then the highest-difference windows; use the
original-size exports to judge captions and composition. The threshold is a
review heuristic, not a pass. Exact parity remains a separate command.

## Reuse layers, not the whole movie

- Keep vector drawings, named timing channels, masks, counters and audio cues in
  the scene. For a procedural effect, compute deterministic keyframes during
  authoring rather than evaluate a script inside the player. Compare both the
  authoring bake and actual packed frames at the intended FPS.
- A code-generated fixed grain or background image can stay a still resource.
  Keep motion, typography and transitions editable. An external pre-rendered
  video is a different deliverable and is not a Skac animation layer.
- Use a pinned mix or reciter asset. A short bundled track can fit under the pack
  budget. For long or multilingual In-App copies, keep narration in the host
  rather than increasing every asset download; keep a separate audio timeline
  and test pause, seek, synchronisation and replay.
- A source may have effects that the target cannot express. Write those down
  before claiming parity. The application runtime is not a general browser,
  Canvas API interpreter or full video editor. Re-encode on the intended delivery
  settings and inspect at phone size, with and without audio, including actual
  crop and occupied interface regions.
