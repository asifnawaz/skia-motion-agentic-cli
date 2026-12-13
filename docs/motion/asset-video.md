# Render a motion asset directly to MP4

Use the same packed scene in a native app and for an offline, fixed-clock video. A
video is one recorded path through the scene, not an interactive replacement for
`.skmotion`. Export keeps source and packed files unchanged.

```sh
skac asset check scene.motion.json --text-layout
skac asset pack scene.motion.json --format=binary
skac asset video scene.skmotion --duration-ms=2400 --fps=30 --size=720x960 \
  --commands='reveal@0.32' --audio-file=voice.m4a --out=scene.mp4
```

The command replays the same inputs as `asset trace`, then renders the scene with
the CanvasKit PNG renderer used for shaped text, masks and other drawing. Use
`--clip=name` instead of `--commands` for an isolated clip; its duration is the
default if positive. Machine replays require an explicit `--duration-ms`.
Commands use seconds and must land at or before the last sampled frame. The
receipt reports the actual frame-rounded output length. Use `--background=#RRGGBB`
for an opaque backdrop (default black), plus `--artboard` and repeatable `--font`
if applicable. Output is H.264/yuv420p, not alpha video.

## Audio

- `--audio=name` uses one embedded resource on the selected artboard.
- `--audio-file=voice.m4a` uses one existing local MP3, WAV, M4A or AAC file. It is
  render-only, never added to the `.skmotion`, and is useful when the full
  recording does not fit the asset. This command does not download URLs.
- `--audio-timeline=cues.json` uses one embedded resource and its motion
  cue list, with the same syntax as the [audio preview](audio-timeline.md).
  Omit `--audio`, `--audio-file`, `--commands`, and `--clip` in this mode.
- Omit these options for silent export. Asset markers do not automatically mix
  sounds into the export. Mix narration and effects ahead of time if you need both.

Selected audio starts at zero, is independently checked as an audio-only source
(up to 120 seconds and 32 MiB), and is encoded as AAC. It is trimmed or padded with
silence to the frame-rounded output length. The receipt reports source duration,
source type and the output codec.

## Verify the output

1. Inspect the receipt for `renderer: "canvaskit"`, frame count, duration, and
   the requested audio (or `null` for silent). The `rendering` receipt counts
   rasterized frames and identical consecutive poses reused without redrawing.
   A held pose still emits every frame at the requested FPS; changing motion
   is drawn normally.
2. Inspect the actual MP4 streams: `ffprobe -v error -show_streams scene.mp4`.
   It should report H.264 at the requested size and frame rate, plus AAC only if
   selected. Skac itself verifies these metadata before publishing the output.
3. Watch/listen before and after a cue. Reproduce visual details at a specific
   time with `asset frame --out=frame.png`. The receipt does not prove artistic
   quality, narrative timing or native app performance.

Requires FFmpeg and ffprobe on PATH with libx264/AAC encoders. Render limits:
1–60 fps, up to 60 seconds, 1,800 frames, 4 billion pixels across all frames,
even width/height of 2–1,920 pixels, and a maximum 256 MiB MP4. Without
`--size`, the artboard is used and odd dimensions are rounded up. Split longer
or larger work. Export stages and probes the file before writing it to the
chosen destination; `--force` replaces an existing destination only on success.
