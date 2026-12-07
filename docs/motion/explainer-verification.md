# Verify a narrated or captioned video

Start from the installed package, not a guessed API. Check both the CLI and the consuming runtime's versions. New source capabilities do not ship until both packages have been released. Run `skac asset guide explainer` for the machine-readable checklist and use the same source, fonts, viewport and cue input for every verification step.

```sh
skac --version
skac asset guide explainer
skac asset check scene.motion.json --strict --text-layout --size=360x640 --font=Arabic=fonts/Arabic.ttf
skac asset frame scene.motion.json --trace=95 --size=360x640 --font=Arabic=fonts/Arabic.ttf --out=midpoint.png
skac asset pack scene.motion.json --font=Arabic=fonts/Arabic.ttf --out=scene.skmotion
# If building for delivery, this also fails if text is unmeasured or still overflows:
skac asset build scene.motion.json --strict --require-text-layout --font=Arabic=fonts/Arabic.ttf --out=verified-build
skac asset check scene.skmotion --text-layout --font=Arabic=fonts/Arabic.ttf
skac asset preview scene.skmotion --audio-timeline=cues.json --font=Arabic=fonts/Arabic.ttf
```

Add the real `--commands` and trace times whenever the action or text is not shown in the default pose. Inspect start, before/during/after the effect, and the last reading pose. Repeat on the narrowest supported screen, in English and Urdu. Read text layout receipts, not just `ok`: no measured text, an unmeasured font, or an overflow warning is not proof the caption fits.

| What you need | How to author and verify it |
| --- | --- |
| Fade a caption or a layer | Use `opacity` on the text or group, with a literal or channel from 0 to 1. A group composites the children first and then fades them together. Inspect normal and overlapping child regions at midpoint. A motion lint warning about long fades is not a runtime restriction. |
| Catch crowded text | Check source with `--strict --text-layout`; use its measured overlap receipt and render the reported times. Source-only IDs and allowances disappear when packed. Intentional overlaps need a named pair and a reason. |
| Highlight or land on a word | Use `asset guide word-marks`. A `wordMark` decorates one word in a single shaped paragraph; `landings[].word` checks or aims at its measured box. Use logical order, even for RTL. These are word backgrounds, not arbitrary rich-text styling or font changes. |
| Keep long Arabic legible | Set a sensible `minFontSize` and inspect `textLayout.fit`. If the text still exceeds its line budget at the floor, page it at meaningful recitation breaks in the host. Do not omit words or keep shrinking. Use a wrapping RTL row for separate chips or timed slots, not to split a single joined word. |
| Add repeated marks | Use the repeat guide and its bounded grid API. Verify the visible count at zero, a normal value and the cap. A grid is not an arbitrary particle emitter or a branching tree layout. |
| Match audio timing | Use [the audio timeline](audio-timeline.md). The preview follows media time. The app owns playback; verify the consuming screen with a pause, seek and replay. |
| Verify type and light | Use PNG or storyboard for paragraph wrapping, word decorations, and Skia effects. SVG/HTML previews are useful for controls, but carry approximation warnings. A PNG is not proof of Android/iOS frame pacing or in-device font fallback. |
| Camera movement and visible drawing | Animate group position and scale with channels; use stroke trim and dash on paths. Inspect PNG frames before, during and after the movement. Use images/meshes for illustrations and plates; check the pack budget. There is no 3D scene node. |

A clean receipt is not a visual review. Open the frames, watch the packed scene with audio, and list any platform or visual condition that remains untested.
