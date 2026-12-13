# Skia Motion Runtime

Play interactive `.skmotion` assets in React Native and Expo. A file can contain artwork, animation timelines, state machines, and inputs for game HUDs, characters, rewards, and other app interactions.

## Install

Upgrading from 4.0.0? Keep your existing files. New compact packs need
`skmo-v1-compact-tracks` in the installed `skacRuntime.assetContainers`.
A legacy container does not make new drawing fields readable by 4.0.0.
See `skac docs upgrade` in the matching CLI for rollout and rollback.
Check [native setup](#upgrade-to-c-playback) before loading assets.

```sh
npm install --save-exact skia-motion-runtime
```

The app supplies React 19+, React Native 0.79+, `react-native-skia` 3+, Reanimated 4+, and `react-native-worklets` 0.7+. In Expo, use a development build that includes Skia v3.

## React Native

Read a JSON `.skmotion` as UTF-8 text or pass a binary `.skmotion` as a `Uint8Array`. By default the player uses the available width and derives its height from the artboard. Supply `style`, `width`, or `height` to fit a specific layout.

```tsx
import { MotionPlayer, type MotionAssetData } from 'skia-motion-runtime';

export function LessonReward({ source }: { source: MotionAssetData }) {
  return <MotionPlayer source={source} />;
}
```

## Expo

Install the Expo asset loader dependencies in your app.

```sh
npx expo install expo-asset expo-file-system
```

Add `skmotion` to Metro's asset extensions in `metro.config.js`.

```js
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push('skmotion');
module.exports = config;
```

Load the bundled file with `useExpoMotionAsset` and render the player when it is ready.

```tsx
import { Text } from 'react-native';
import { MotionPlayer } from 'skia-motion-runtime';
import { useExpoMotionAsset } from 'skia-motion-runtime/expo';

export function LessonReward() {
  const result = useExpoMotionAsset(require('./lesson-reward.skmotion'));
  if (result.status === 'error') {
    return <Text accessibilityRole="alert">{result.error.message}</Text>;
  }
  if (result.status !== 'ready') return null;
  return <MotionPlayer source={result.asset} />;
}
```

## Control playback

- Attach a `MotionPlayerHandle` ref to call `set(name, value)`, `setValues(values)`, or `fire(name)` using the asset's named inputs. Handle asset cues with `onMarker` and `onAudio`.
- Call the mounted handle's `setOnUI(name, value)` from a Reanimated worklet. A host-formatted string can update the digits in a bound text node during a count-up.
- A `row` group places an icon and its count by their ink on a plate that never resizes. It measures the ink with `SkParagraph.extendedVisit` (react-native-skia 3.10.2 or later); older react-native-skia and React Native Web fall back to advances and cap height, which is approximate.
- For a rolling count, give the text node `roll: { progress, from }`: set the old and new strings with `setValues`, then `fire` the trigger whose clip runs `progress` from 0 to 1. Each digit place turns in its own column.
- Use `live={false}` to pause a mounted player. The player uses system reduced motion by default and accepts a `reduced` override.
- The player pauses by itself only when the app is in the background. iOS 'inactive' (permission prompts, StoreKit and sign-in sheets, the app switcher, Notification Center) keeps it playing, as on Android.
- A stalled frame (an image decode, a sheet opening) delays motion instead of skipping a clip's start; a steadily slow device keeps real time.
- Images drawn smaller than their size are filtered through mip levels. `preloadMotionAsset(text, { uploadImages: true })` uploads textures with their mip levels.
- Bound text, rows and rolling numbers are laid out once per distinct string, so updating a counter is cheap; a string that changes every frame is laid out every frame.
- Drawing keeps one paint, rect and (for a still mesh) vertex set per node, and remakes a blur, light or dash only when its value moves. A frame allocates almost no Skia objects on the UI thread. `skac asset cost <file>` reports a file's per-frame cost.
- Select a board by name with the `artboard` option when loading a multi-artboard file.
- Prepare a shared file with `loadMotionAsset(text)` or `await preloadMotionAsset(text)`. Each player keeps its own state while sharing prepared artwork and image handles.
- To have a screen's players ready on their first render, call `preloadMotionAssets(sources, options)` (or `preloadExpoMotionAssets([require('./reward.skmotion')])` from `skia-motion-runtime/expo`) before it opens. Use the same options its `useMotionAsset` or `useExpoMotionAsset` passes. The files stay prepared until you call the returned `release()`, so release when the screen is no longer about to open: prepared images stay in memory while held.
- Use `MotionPicture` for a named clip in an existing Skia Canvas at a shared `timeMs`. Provide `width` and `height` to draw without a separate player layout pass. A time where the clip's channels hold records no new picture. Use `MotionPlayer` when the asset owns transitions and markers.
- In your own `createPicture` worklet, sample a clip once with `motionClipChannels(asset, clip, timeMs, options)` and draw it with `drawMotionPose(canvas, asset, channels, options)`. `drawMotionClip` does both. `MotionPicture` does this for you and records nothing while the pose holds, so prefer it unless you draw your own layer on top of the pose.

The text schema supports 1–16 lines and optional OpenType features such as `tnum` for fonts
with tabular digits. Skia can ellipsize overflow. Check representative labels with the CLI's
`asset check --text-layout` before shipping. The entire packed file has a 1 MiB budget
for motion data and embedded resources, including fonts.

For an asset that declares host font slots, supply the app’s loaded Skia typefaces during
preparation, for example `loadMotionAsset(bytes, { fontSlots: { Counter: counterTypeface } })`.
The same options work with `useMotionAsset` and `useExpoMotionAsset`. On web, name
the font family on each text node and supply the matching host typeface for
host-only assets; do not rely on a system font fallback. Keep borrowed faces
available while the prepared file is in use. An embedded fallback is optional and a missing
required slot produces a load error. Run `skac asset guide font-slots` for the authoring recipe.

[Project and examples](https://github.com/asifnawaz/skia-motion-agentic-cli) · [Release notes](https://github.com/asifnawaz/skia-motion-agentic-cli/releases)

## Upgrade to C++ playback

A C++-enabled runtime package advertises
`skacRuntime.trackSampler: "cpp-indexed"`, `nativeBinding: "manual-jsi"`, and
`typescriptSamplerFallback: false`. Inspect the installed package: local tarballs
can carry the same version as a published build. No marker does not prove native
support.

This app runtime requires the indexed C++ track sampler. The previous
`trackSampler` option and JavaScript fallback are gone; asset preparation reports a
missing or outdated native binding instead. Existing `.skmotion` files, asset options,
state-machine APIs and draw APIs remain unchanged. The CLI's standalone HTML preview
uses its own offline reference sampler. Expo Go cannot load the native binding.

If the installed manifest also advertises `webBinding: "wasm-indexed"`, Expo
web selects the same C++ sampler compiled to WebAssembly. Initialise CanvasKit
before importing the package and supply `fontSlots` for text. There is no JSI
setup or additional sampler file to host. The package adds no npm dependencies
for the browser sampler. Its browser-only modules are excluded from Metro's
Android and iOS bundles. A strict Content Security Policy must permit Wasm
compilation. The root and `/expo` loading APIs remain the same.

A custom React Native native build compiles the shipped C++ sampler and JSI adapter,
links React Native JSI, and calls `skac::installTrackSampler(runtime)` before preparing
motion assets. For Android CMake, add the shipped `runtime/native` directory as a
subdirectory with `SKAC_WITH_JSI=ON` and link `skac_track_sampler`. The app owns
installation; the sources are not auto-linked. An iOS native target would similarly
need the shipped sources and `-ffp-contract=off`; the iOS path has not been verified.
Only track sampling moved to C++; the state machine and drawing APIs are unchanged.

For an upgrade, keep the old runtime and binary as a rollback pair. Pin the
new runtime and rebuild the native app; Metro or OTA alone cannot add the binding.
A missing binding means check app startup and installation order. An outdated
binding means rebuild the binary with the matching adapter. Neither requires
repacking your existing `.skmotion` files. Verify a cold launch and real playback
on each supported platform before removing the old build.

Use `npm run test:native-sampler` in the Skac repo to compare the real C++ core against the
TypeScript reference with the bundled fixtures. The test needs a C++17 compiler and Node
headers (`CXX` / `SKAC_NODE_HEADERS` can override discovery). Optionally pass a local pack
with `npm run test:native-sampler -- /path/to/file.skmotion`. This test uses a Node binding,
not a React Native integration test or a phone rendering benchmark.

### Drive motion from an audio clock

The host owns the audio player. For a single exactly synced clip, supply the
current media position (milliseconds) to `MotionPicture` as `timeMs`. This also
lets pause/seek follow the actual recording position rather than a second clock.

For discrete events use the optional dependency-free
`skia-motion-runtime/audio-timeline` entry:

```ts
import { createAudioCueCursor } from 'skia-motion-runtime/audio-timeline';

const cues = createAudioCueCursor([
  { name: 'showWord', ms: 320 },
  { name: 'showMeaning', ms: 1250 },
]);

// The host calls update using its player's actual elapsed milliseconds.
function update(mediaMs: number) {
  const batch = cues.sample(mediaMs);
  // On rewind, first restore the target's start state, then apply due cues.
  applyToHostMotion(batch);
}
```

`applyToHostMotion` is your app's event handler, not a runtime API. On ordinary
forward playback, dispatch newly due triggers using the mounted player's
`fire` method. The cursor preserves the authored timestamps so a deterministic
simulation can rebuild history at those times; firing all past triggers into a
live player at your seek destination does **not** reconstruct the historical
pose. For seekable playback without state history, prefer `MotionPicture`
driven by the media position. On a source change call `cues.reset()` or construct
a new cursor. The `./expo-audio` entry is the opposite direction: motion markers
request playback of their embedded audio by the host.

### Media-clock scenes

For a packed multi-layer animation driven by separately loaded audio, use `MotionTimelinePicture` inside a Skia `Canvas`. Provide the host's media position as `timeMs`, the scene duration, and the cue sheet. It keeps looping layers while following one absolute clock, including backward seeks. It does not create or play an audio player. Use `MotionPlayer` for live touch/state input, and `MotionPicture` for one named clip.
