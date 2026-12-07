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
