# Upgrade Skia Motion without guessing

## Unreleased: automatic compact packing

Upgrade the CLI and app runtime together before shipping new default packs. When
tracks save at least 256 bytes, or ordinary binary would exceed the pack limit,
the CLI's default uses the compact container. Content is unchanged, but the
published 4.0.0 runtime cannot decode this container. Existing packs remain
readable. Look for `skmo-v1-compact-tracks` in the runtime's published
`skacRuntime.assetContainers` before shipping compact packs. To ship to existing consumers, choose `--format=binary` or
`--format=json` explicitly until the new reader is installed.



The CLI, installed app runtime, compiled native app, and asset format are
different version surfaces. Inspect the actual installation before choosing a
migration. Do not infer it from GitHub main, a skill, a browser preview, or the
runtime package version alone: a local candidate tarball can carry the same
version as the current npm release.

```sh
skac --version
skac asset
npm ls skia-motion-runtime --depth=0
node -e "const p=JSON.parse(require('node:fs').readFileSync('node_modules/skia-motion-runtime/package.json')); console.log(JSON.stringify({version:p.version,capabilities:p.skacRuntime??null}))"
```

| Evidence | What to do |
| --- | --- |
| Installed manifest has no `skacRuntime` marker | Read the installed package README and lockfile. Do not add, require, or claim C++ based on an example from a newer checkout. |
| Manifest advertises `trackSampler: "cpp-indexed"`, `nativeBinding: "manual-jsi"`, `typescriptSamplerFallback: false` | This app runtime requires the indexed C++ sampler. Pin the exact archive or resolved dependency and pair it with a new native build. The package ships source, not an auto-linked module. |
| Only the CLI changed | Keep the app dependency and native build unchanged unless the asset uses a format or feature the installed runtime cannot read. |

## Move a native app to C++ playback

1. Save the last working runtime pin and native build as the rollback pair. In
   a disposable app or separate development variant, install the new runtime
   at an exact version. Inspect its manifest and verify that the installed
   package includes `runtime/native/CMakeLists.txt`, the sampler and JSI sources,
   and their headers.
2. In the app's native target, link React Native JSI and build the C++ sampler
   and bridge. For Android CMake, add the installed `runtime/native` directory
   with `SKAC_WITH_JSI=ON` and link `skac_track_sampler`. Preserve React
   Native's own registration target, `appmodules`, and its stock `OnLoad.cpp`;
   adding Skac must not replace them. Keep the no-FP-contraction settings.
3. Use the app's synchronous native installer to call
   `skac::installTrackSampler(runtime)` on its JS runtime **before** any
   `loadMotionAsset`, `useExpoMotionAsset` or preload. This checkout does not
   supply an app's bootstrap module. Do not invent a JavaScript install
   function, promise autolinking, or patch a missing binding with a JS shim.
4. Remove any old `trackSampler` option from app calls. Keep the normal loaders,
   player/drawing API, TypeScript types, and packed assets. Rebuild the native
   app; an OTA or Metro reload alone cannot replace the compiled binding.
5. Cold-launch that build and load existing files through the real app path.
   Verify the indexed binding, poses, state transitions, repeat and interrupt
   inputs, markers/audio, and draw output. Record Android evidence separately
   from iOS. If making a jank claim, compare actually presented frames on the
   same device in equivalent builds; host timing and browser playback do not
   count as that evidence. Android device playback has been verified; iOS device
   playback has not. Expo Go cannot install this native binding.
6. On a failure roll back the app dependency and corresponding native build
   together. Do not roll back or rewrite the art unless it independently fails
   asset compatibility.

| Symptom | Check |
| --- | --- |
| `Skac C++ playback binding is not installed` | Installation order, app bootstrap and whether the device actually has the rebuilt binary. |
| `Skac indexed sampler requires an updated native binding` | Old native library paired with updated JavaScript. Rebuild, don't change the asset. |
| React Native cannot find `PlatformConstants`, before Skac loads | Inspect the Android app registration and whether the APK contains `libappmodules.so`. This is a startup problem, not proof that Skac parsing or sampling failed. |

## Upgrade an Expo web app

Check for `skacRuntime.webBinding: "wasm-indexed"` in the installed manifest.
If absent, keep the last working pin for a browser consumer. If present, Expo
Metro selects the browser sampler. It is compiled from the same C++ code and
embedded in the web bundle; there is no TypeScript sampler, separate sampler
download, JSI setup, or extra npm dependency for the browser sampler. Metro
excludes the browser modules from Android and iOS bundles.

Initialise CanvasKit before importing the runtime. Keep using the root
`loadMotionAsset` and `preloadMotionAsset` or the `/expo` hooks. A site
with a strict Content Security Policy must allow WebAssembly compilation.
Custom bundlers must resolve `.web.ts` files ahead of plain `.ts` and select
the `browser` condition for the `/expo` export.

For text, give each node a named font family. If the asset uses host font
slots, pass the matching app-loaded Skia typefaces when preparing it:

```ts
loadMotionAsset(bytes, { fontSlots: { Display: displayTypeface } });
```

Use the slot name (here `Display`) in the node's `fonts` list. Pass the same
options to async and Expo loaders. Skia Web can fail to lay out text if no
font provider is available; rolling digits can fail during asset load.
This is independent of the sampler. Host-font assets do not need repacking
or embedded fonts to upgrade.

Verify the exact installed archive using an Expo web export, not the CLI
preview. Exercise loading, a visible frame change and input replay in the
app. For text-bearing assets, also inspect a rendered label from the motion
canvas, not the app's fallback UI. Export Android separately to check it
resolves the native adapter.

## Migrate an asset only when the format requires it

Run `skac asset migrate ./asset.skmotion --dry-run` only if the installed CLI
lists it. A sampler-only change does **not** change the asset format; keep the
same bytes for A/B tests. If a migration really is required, write to a new file,
check every artboard, and compare renders and real playback before replacing the
original. `skac asset preview` uses an independent browser reference sampler;
it is not a web build of the C++ app runtime.

For the agent skill, prefer the copy shipped with the exact installed CLI.
With a pinned version of the `skills` CLI that supports local sync, use
`skills sync --include skia-motion-agentic-cli --no-remote --no-frozen-lockfile -y`
for the initial lock, then use `--frozen-lockfile` on repeat installs. Verify
the lock resolves the installed package, not a separately added Git skill.
Use matching tagged docs if local sync is unavailable.
