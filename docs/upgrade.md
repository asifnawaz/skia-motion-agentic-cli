# Upgrade Skia Motion without guessing

## Breaking change: new packs for old apps

**4.0.0 → unreleased candidate (expected major release).** The breaking
change is what a new CLI can **write by default**, not what the new runtime
can read. Keep existing 4.0.0 JSON and binary packs. No migration or repack
is required. A release note saying `Files: no change` refers to those
existing files, not new exports.

| Check | Published 4.0.0 | Candidate |
| --- | --- | --- |
| `skac asset pack` / `asset build` defaults | JSON / ordinary binary | Both can select compact automatically |
| Reader | JSON and ordinary SKMO v1 | Both old formats plus `skmo-v1-compact-tracks` |
| New scene features, e.g. text `glow` | Rejected even in JSON or ordinary binary | Supported |
| Offline export | Existing TypeScript/Remotion workflow | Also [packed-scene MP4](motion/asset-video.md) via `skac asset video` |
| App playback | `MotionPlayer` and `MotionPicture` | Also `MotionTimelinePicture` and `skia-motion-runtime/audio-timeline` for a [host media clock](motion/audio-timeline.md) |

The new CLI selects compact when lossless track encoding saves at least
256 bytes or ordinary binary would exceed 1 MiB. Otherwise `pack` prefers
JSON when it fits and `build` uses ordinary binary. Read the actual
`pack` result (`format`, `requiresCompactReader: true` for compact) or
`artifacts.pack` in the build's `receipt.json`. Even `--format=compact`
can produce ordinary binary if no tracks benefit.

Both binary variants start with `SKMO`, version 1. At byte offset 5 the
flags are `0x00` for ordinary binary or `0x01` for compact tracks. The
4.0.0 reader reports `invalid SKMO asset: unsupported header flags` for
compact. Do not clear the flag: the track data is encoded differently.

## Check the installed pair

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

Check the CLI's command list for `--format=auto|json|binary|compact` and
the installed runtime's `skacRuntime.assetContainers` for
`skmo-v1-compact-tracks`. If the marker is missing, do not send compact.
Check the installed exports before importing the new media-clock APIs.
A successful offline MP4 export neither upgrades the app nor proves smooth
playback on a phone.

## Keep a 4.0.0 audience working

Pin the known-good CLI and runtime in the build and app lockfiles. If using
the candidate CLI, choose a legacy container **and** stick to features the
old reader understands. In an empty directory, try this with the candidate:

```sh
skac asset sample game-hud
skac asset pack game-hud.motion.json --format=binary --out=game-hud-binary.skmotion
skac asset pack game-hud.motion.json --format=json --out=game-hud-json.skmotion
skac asset pack game-hud.motion.json --format=compact --out=game-hud-compact.skmotion
skac asset check game-hud-compact.skmotion
```

Repeat `skac asset check` on **each output** with a separate pinned 4.0.0
CLI. For this sample, binary and JSON pass; compact fails with the header
error above. By contrast, a text node with `"glow":{"color":"#FF0000","sigma":2}`
fails on 4.0.0 with `glow: unknown field` even in the first two containers.
Use the last compatible artwork or a separately authored fallback, not a
renamed file. A check with the newer CLI alone misses both failures.

For a mixed fleet, serve the compatible file to everyone or route separate,
versioned assets by **installed reader**. Never replace a legacy URL in
place. Check the file that actually ships: the automatic `asset build`
output can differ from an explicit `asset pack`. Use UTF-8 text for JSON and
`Uint8Array` for binary, including compact.

## Stage and roll back

1. Keep a known-good CLI pin, runtime pin, native build and asset manifest
   with the original bytes. In a sandbox app, test the candidate runtime on
   **unchanged** files first. The 4.0.0 indexed C++ binding is not new here.
   If adding or changing that binding, follow the native steps below.
2. Try a compact file and any new drawing fields separately. Compare frames,
   interactions, seeking and replay on the target build. Measure presented
   frame intervals and memory on device before claiming a hitch fix.
3. Enable new assets only for verified apps. If a check fails, revert the
   asset manifest first, including cached/offline variants. Restore the
   app's matching runtime and native build together and pin the previous CLI
   for subsequent builds. Do not downgrade the reader under compact files.

### Maintainers: publishing is separate from rollout

Inspect both packages locally with `npm pack --dry-run` and
`npm run pack:runtime` in a clean checkout. The CLI includes this guide
and skill; the standalone player has its own README, exports and native
sources. Check the PR's Files footer, unit, sampler and app type checks,
plus rendering tests when selected. The latest **push** CI run for the
exact current `main` SHA must pass; PR results alone do not unlock release.

Merging does not publish. Preview the manual `release.yml` workflow on
`main` with `dry_run=true` (default). An approved real release publishes
the CLI and GitHub release, then dispatches **another** workflow,
`publish-runtime.yml`, to verify the release archive and publish the
runtime to npm. That second workflow defaults to **publishing**, not
preview. Verify both exact npm versions, the installed capability marker
and a sandbox cold start before switching the asset pipeline. If only
the CLI is live, keep the old pins and packs.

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
   count as that evidence. Previous Android tests do not verify this candidate.
   Expo Go cannot install this native binding.
6. If installation fails, follow [Stage and roll back](#stage-and-roll-back).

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

## Match the agent skill

Prefer the copy shipped with the exact installed CLI.
With a pinned version of the `skills` CLI that supports local sync, use
`skills sync --include skia-motion-agentic-cli --no-remote --no-frozen-lockfile -y`
for the initial lock, then use `--frozen-lockfile` on repeat installs. Verify
the lock resolves the installed package, not a separately added Git skill.
Use matching tagged docs if local sync is unavailable.
