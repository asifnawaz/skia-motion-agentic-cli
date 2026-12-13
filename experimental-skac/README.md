# Experimental Skac streaming and pacing lab

**Source snapshot only. Not a runtime import, package, supported wire format or production player.** Keep outside the published package's files list. Nothing in this directory should be merged into the renderer by copying a folder. Use one independent delta at a time in a clean scratch tree. No device access or installation is needed for the checks below.

## Reproduce offline

From this directory, use Node 24 (checked with 24.19.0):

```sh
sha256sum -c SHA256SUMS
node verify.mjs
node mobile-wire-smoke.mjs
# Optional: supply an absolute path to your own trusted Skac f42d899 source
# with its normal CLI dependencies already installed.
node verify.mjs "$SKAC_SOURCE"
```

The runner uses a fresh temp directory and deletes only that directory. It synthesises ten tiny windows with simple ellipses. The historical lookahead tests expect two specific filenames and a 22,433 ms hint; these are generated using synthetic counts. No original recording, scene, wire pack or font is included. Run the wrapper, not a recursive test discovery: some original tests assume separately generated inputs. Node exercised **46 passing test cases** plus direct assertions for bounded cache/seek, scope isolation, cancellation, corruption, decoded cache and geometry handoff. The optional CLI path passed ten exporter round trips and 48 seeks. The wire smoke binds the archived mobile algorithm to Node hash/inflate and in-memory responses in place of Expo imports. It forces eviction (169,538 bytes peak retained compressed data under a 196,608-byte cap on the test host). On a backward seek after the last window it can reload packet zero as well as the target. This is not a bound on heap, decoded objects, network buffers or GPU resources. It does not test Hermes, Expo or actual display timing.

## Contents and prerequisites

- `indexed/`: original offline indexed exporter, bounded player, seek/parity probes and loopback fault server. `packet-request.mjs` is byte-identical to the mobile transport helper. The original `export.mjs` expects ten matching source windows beginning at 0 in 4,500 ms steps with a 44,600 ms end. From a scratch copy: `node export.mjs "$SKAC_SOURCE" "$YOUR_CHUNKS" wire`, then `node indexed.test.mjs "$SKAC_SOURCE" "$YOUR_CHUNKS"`. Optional `render-seeks.mjs` takes the same arguments. Original network tests require independently launching `fault-server.cjs wire` locally on port 8875 before `test-http.mjs`; use only trusted inputs.
- `mobile/`: the actual Expo QA entry, packet validation, indexed wire, localhost paced server (8877), private dependency list and the older heavy-window A/B JS pair. Metro keeps local resolution, omitting one workstation-only watch path. No dependencies, generated native projects, private native module, assets, audio, or binaries included. To reconstruct the JS source, use the f42d899 runtime and templates under `mobile/new/` and apply `runtime-f42d899.patch` **inside new/**. It captures the only two runtime differences, mobile.tsx and asset-draw.ts. Supply your own compatible track sampler native binding, Skia host with fixedFrameRate support, a local fflate 0.8.2 module exposing gunzipSync and strFromU8, and licensed fixtures matching the file references. This is not a standalone Expo build. Do not deploy or expose the loopback protocol: index authenticity, recursive object validation, pre-allocation limits and arbitrary input safety are not guaranteed. Compressed size/hash checks do not make an untrusted index safe.
- `probes/`: separate experiments for geometry handoff, inline header/range/admission, timing and frame cursor, decoded cache, passive native scene, group flattening, worker clock, preroll and on-layer gap analysis. Worker/vote JS sources are **replacement host sketches**, not normal entry points. The Skia frame-rate patch is a host-version trial, not part of the stock package. `hitch-first/ACCEPTANCE.md` describes measurement requirements, not a pass.
- `candidates/`: standalone corrections and benchmarks, **never applied by the QA runner**. The QA base is `f42d899d2f1cbffd0bc263c258acb9112829e9b7`. The release 4.0.0 base is `c3d02c767fcc9e551a49d13e96bd4a1e8d917f02`. The two are not format-equivalent. Never combine the release and QA row-ink alternatives.

| Independent delta | What was checked | Disposition |
| --- | --- | --- |
| float32/qa-f42d899-trim.patch | Near-full stroke reproduces a rejected trim on the old release code. Matched regression passed on QA; same patch applied with zero fuzz to the release base and all six asset-canvaskit tests passed. | Review as correctness fix only. No frame-time claim. |
| row-ink/skac-4.0.0-row-ink.patch | 11/11 asset-row tests on release snapshot | Hold for paired device, preparation and memory proof. |
| row-ink/qa-f42d899-row-ink.patch | 11/11 asset-row tests on QA snapshot | Different base; same hold. |
| mobile/runtime-f42d899.patch | Exact reconstruction and reversal of both modified files | Diagnostics only; not the shipped runtime. |

For a single candidate, check and apply its patch from the matching scratch checkout root using `git apply --check "$PATCH"`, `git apply "$PATCH"`, then `node --test test/unit/asset-canvaskit.test.js` (trim) or `node --test test/unit/asset-row.test.js` (row). Run the full suite before integrating. Original row timing scripts require scratch subdirectories named release or qa with only the corresponding candidate applied, original drawing files beside them as release.ts or qa.ts, and a separate licensed QA fixture root with assets. Example: `node compare.mjs qa "$YOUR_FIXTURES"`. They write local reports, not part of this snapshot. The supplemental literal fallback test is run at test/unit/literal.test.js within a prepared disposable source tree.

## What the historic measurements support

The original Pixel 7 Android 17 SurfaceView 20–32 s ABBA comparison of a 30 fps passage measured 32–34 ms spacing on 424/711 presented buffers on automatic versus 692/716 under the fixed hint. Gaps of 50–250 ms fell from 29 to 14, **not zero**. Median post-to-present increased from 32 to 42 ms. This was a particular earlier build and content, not validation of the later indexed host. Surface buffers do not identify unique poses or guarantee audio synchronisation.

Prior broader prepared-row experiments measured 8/9/10/11 long gaps in ABBA order. Another bounds trial changed seven halo pixels and regressed 34 to 38 long gaps. Do not promote these as wins. The separate row-ink QA host comparison reported exact RGBA at 1,339 small poses and 20 full-size samples; its window p95 recording moved only 1.16 to 1.15 ms while preparation increased 12.91 to 16.99 ms. This is CPU-side evidence, not Android pacing. No new device, GPU, iOS or end-to-end measurements were made in this preservation pass.

## Public host mapping

All package identifiers, scheme, native sampler name and private scene-specific filenames are example placeholders. For a private test host, replace the example Expo identifiers with your own and register your compatible module as `SkacExampleTrackSampler` or substitute its local name at `requireNativeModule(...).install()` in the selected host. Supply your licensed audio as `assets/example.m4a`, the referenced fonts and a matching `assets/control.skmotion`. No mapping to a proprietary app or module is required for the Node checks.

- **Packet retention source:** `mobile/indexed-wire.js` is the original next-use algorithm. Under pressure it drops first the item whose next forward use is farthest away, choosing the larger on a tie. `indexed/indexed-player.mjs` is a *different*, least-recently-used comparison, not the next-use algorithm.
- **Host compiler trial:** under `probes/hitch-first/skia-version`, `isolated-rnskia.py` reproduces the bridge compilation delta (`control` vs `o2`, without changing NDEBUG or scheduler defaults). Only the generated CMake subdirectory ID was replaced with a required argument. For a trusted local Android arm64 Debug build of react-native-skia 3.14.0 staged at the adjacent `package/` path, compare `python3 isolated-rnskia.py control --build-id ID --dry-run` with `python3 isolated-rnskia.py o2 --build-id ID --dry-run`. The script reads local Ninja rules and writes a local commands file in its own scratch directory. It does not invoke a device. Keep generated commands private. `worklets-debug-o2.cmake` is the separate exact source fragment for the debug Worklets target, not another change to the Skia renderer. Neither trial was rebuilt here. Do not enable either globally.
