# Verify motion driven by audio

Use `skac asset preview scene.skmotion --audio-timeline=cues.json`. The preview uses the selected audio's actual media position, not a wall-clock timer. Play, pause, seek and reset on the preview to check how the motion follows the audio. The CLI receipt should say `audioTimeline.clock: "media"` and give the expected cue count.

```json
{
  "resource": "verse",
  "cues": [
    { "name": "showWord", "ms": 320 },
    { "name": "showMeaning", "ms": 1250 }
  ]
}
```

Use exactly one source: `resource` for a name in the selected board's audio map, `file` for a local MP3/WAV/M4A/AAC file relative to the sidecar (embedded in the preview), or `url` for a directly playable HTTPS file. This is separate from a marker playing an embedded sound. Cues must be named input triggers in increasing or equal time order, at most once per name per instant. At equal times separate names are one batch. A forward seek applies all cues up to the target at their authored times, even when frames were skipped. A backwards seek rebuilds the machine from the beginning. Reset clears manual edits and resets media to zero. Cue times beyond the audio duration do not play.

**Verification:** open the HTML and confirm that audio plays. Pause before a cue, wait, and verify that the pose doesn't change. Seek before and after that cue and confirm the expected states. Seek backwards and replay to confirm the same state returns. Verify the same cue pattern independently with `skac asset trace scene.skmotion --trace=310,320,330 --commands=showWord@0.32` (trace is in milliseconds; `--commands` uses seconds). CLI SVG previews are not proof of native playback or paragraph layout; use PNG frames for visual layout and verify audio on the target app/device.

A remote URL is stored in the generated HTML: don't share previews that contain private or signed URLs. The preview only allows media requests to the declared HTTPS origin, so use a final URL that doesn't redirect to a different host.

The sidecar is not shipped inside `.skmotion`. In a native app the host loads and plays the audio, owns pause and seek, and supplies elapsed milliseconds. Use the playback approach in the runtime README. This feature does not infer timing from a recording or align Arabic words automatically.

## Play the packed timeline in an app

Use `MotionTimelinePicture` inside the host's Skia `Canvas` when voice or another media
track owns time and the packed machine has independent layers (for example weather, foreground
and a timed word reveal). Use `MotionPlayer` for live interactive state machines, or
`MotionPicture` when sampling just one named clip. A named clip on its own does not draw the
rest of the machine's layers.

```tsx
<MotionTimelinePicture
  asset={loadedAsset}
  timeMs={mediaTimeMs}
  durationMs={44_600}
  cues={[{ name: 'showWord', ms: 320 }]}
  width={width}
  height={height}
/>
```

The host creates the audio player and supplies its actual position using a Reanimated
`SharedValue<number>` in milliseconds. A paused clock holds the pose; a backwards seek
rebuilds the timeline; a late update applies due cues at their authored timestamps. This
component draws only, so seeking does not replay marker side effects or embedded audio.
Do not add a separate wall clock that continues during buffering or pause. If the audio API
only emits coarse status events, measure the resulting frame cadence before claiming smooth
playback. A host with access to a continuously sampled media clock can use that clock instead.

Set `active={false}` when an offscreen scene remains mounted but should not redraw.
Optional `frameRate={30}` buckets the *visual* samples while leaving audio and all cue times
unchanged. This can reduce updates, not make a costly blur free. Omit the cap for exact
seek positions and verify device frame pacing, first paint, and sync. Unchanged poses reuse
the last picture, including bound text. A host can also use `prepareAudioMotionTimeline`
and `sampleAudioMotionTimeline` from `skia-motion-runtime/audio-timeline` for custom drawing.

Ship the motion file and audio separately if their combined bytes exceed the pack cap. The
same media clock and cue sheet work whether the host audio is bundled, cached or streamed.

For an authored cue sheet, preparation keeps bounded state snapshots at every 32 cues (keeping simultaneous cues together). A timeline without writes or transitions pre-enters its layers once, and reuse avoids copying layer state at each frame. Drawing, effects and audio decoding are separate costs; these optimisations do not cache raster frames.
