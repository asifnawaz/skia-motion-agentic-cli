# Pixel playback acceptance
Do not label a render optimisation a jank fix just because its CPU timers or
average FPS improve. Compare actual visible frame presentation on the specific
Skia SurfaceView. The 30 fps target means ~33.3 ms between unique moving poses;
measure duplicate/skipped pose targets independently when adding native markers.
A static hold is not a missed frame. A known 50+ ms gap on a moving passage
during steady playback is still a hitch.

1. Run equivalent production-like configurations and the same motion, audio,
   size and session conditions. Keep original artwork, effects, easing, clock
   and 30 fps. Compare a cold and warm heavy passage, then the complete 44.6 s
   streamed Word Open from a cold start, with >=3 valid candidate repetitions.
2. For each run, report p95/p99/max visible gap and counts >=49.5 ms and >=80 ms
   in moving regions, startup separately, and actual presented frame counts.
   Narrow stress target: p99 <=34.5 ms and no >=49.5 ms unexplained gaps.
   Also score fixed-mode spacing in recorded physical display refresh ticks.
   At 90 Hz a 4-tick interval followed by 2 is a phase hitch, even if neither
   crosses 49.5 ms and no pose was skipped. Count mode transitions separately.
   Join the dedicated layer's buffers, not the parent UI frame timeline.
   Check input/presentation logs to verify sampler/presentation didn't just
   duplicate or omit intended poses. Do not claim audio sync solely from
   expo-audio callback status; check matched known visual/audio cues.
3. Match end and known onset/seam/peak poses with an exact same device render
   where possible, then watch the full recording for rhythm and transparency.
   Check chunk handoff and up/down seek, pause/resume, background/foreground.
   Real throttled-network stalls, if deliberately induced, must jointly pause
   motion and audio, resume from the expected timestamp, and not show blanks.
4. Confirm no runtime/load error or sustained memory growth, and keep existing
   decoded packet bounds and GPU cache limit. Benchmark corpus: Word Open,
   isolated rain, and chest as cheap control; no per-file optimisation.
5. Only count Android Pixel evidence towards Android. iPhone untested until
   measured on hardware. Nothing published from the QA harness.
