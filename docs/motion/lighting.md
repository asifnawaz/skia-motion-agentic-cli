# Lighting and compositing in Skac

Read the installed CLI first: `skac asset guide lighting`. The effects below need the version that introduces these fields in both the CLI and the app runtime. They are not supported by 4.0.0.

- **Combine light:** use `"blend": "screen"`, `"plus"` or `"multiply"` on a group, path, ellipse or round rectangle. `plus` adds light, `screen` brightens more gradually, and `multiply` darkens. A group composites its children as one layer, so two overlapping shapes in the group do not apply the group's blend twice.
- **Soften a layer:** `"blur": 5` on a group applies a Gaussian blur with a sigma of 5 artboard points. Use a number from 0 to 64 or a declared channel. Wrap an image or shape in a group to blur it. Use a separate copy behind sharp type when the foreground must remain legible.
- **Glow or shadow behind text:** `"glow": {"color":"#FFD367","sigma":4,"opacity":"light","x":0,"y":2}` on a text node uses the same shaped text and font. `sigma`, `x`, `y` and `opacity` can read channels. Use a bright colour and zero offset for a halo, or a dark colour and a small offset for a shadow. This does not alter paragraph width or line breaks; rolling numbers do not support it.
- **Soften shape edges:** use a feathered duplicate beneath the sharp shape. Group blur and feather are not interchangeable: the former softens the composited image, the latter only the shape's own edge.

## Verify the effect, not just the schema

1. Run `skac asset check scene.motion.json --strict --text-layout` using the real fonts and viewport. Schema accepts valid effects; a green check does not mean glow or blur will stay clear of the labels. Bounds use the underlying shapes and text ink, without the text glow or group blur fringes.
2. Pack the asset and render it with `skac asset frame scene.skmotion --trace=190 --out=lighting.png`. Inspect an earlier frame, the peak and settled frame with the actual art backdrop. Compare the effect at 100% zoom and phone size. Check that the key word remains readable and the glow does not bloom into the next line. Use `asset storyboard` for multiple times.
3. HTML and SVG preview approximate these effects using browser compositing. Do not use them as proof of paragraph geometry or exact blend pixels. Native Skia and the CanvasKit PNG renderer use the same drawing implementation; check playback and frame cost on the target device before shipping. Large blurred layers can be expensive even if the asset file is tiny.

**Not supported:** arbitrary named filter chains, custom shaders, a particle emitter, glow on rolling digits, or 3D lighting. Put several simple groups together rather than inventing unsupported fields.
