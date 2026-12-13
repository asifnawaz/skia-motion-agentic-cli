# Commands

Every command prints exactly one JSON document on stdout. Success has `ok:true`; every failure is `{ok:false, error, hint}` (plus extras such as `did_you_mean` or `output_tail`) with exit code 1. Stderr is for crashes only. Every `next` list is a set of commands you can run as written.

Run it as `skac <cmd>` once installed. Without installing: `npx skia-motion-agentic-cli <cmd>`.

## Packed asset commands

Run `skac --version`, `skac asset`, and `skac asset guide` to see the installed command and guide lists. Use `skac asset guide --search="video export"` to find a topic by keyword. For Canvas ports, use `skac asset guide canvas-to-skac` and `skac asset sample canvas-loop`.

| Command | Use |
| --- | --- |
| `asset sample [name]` | List starter assets or write editable source, including the real-text `reward-counter` sample where listed. |
| `asset check <file>` | Validate a scene and report warnings. Use `--artboard` for a bundle and `--size`, `--commands` and `--trace` to sample attachment motion. Add `--text-layout` to detect overflow and repeat `--font=slot=font.ttf` to supply host faces. On a JSON source it also judges each declared landing (`skac/landing`), keeps drawn pieces 4 pt clear of text at rest (`skac/text-clear`) and centres text and icons on their plates (`skac/text-in-plate`), all by laid-out ink (the two text rules warn; `--strict` or `"checks": "strict"` in the asset makes them errors), and times an earned moment's beats from their causes (`skac/causal-chain`); see `asset guide landings` and `asset guide plates`. |
| `asset trace <file>` | Sample states, values, channels and markers at millisecond times. Event times in `--commands` use seconds. |
| `asset frame <file>` | Write a still for one sampled time. `--out=<name>.png` draws it with the app's own Skia draw code over CanvasKit, including blur, gradients, meshes, clips and shaped text. Device font fallback and playback still need device verification; `--background=#RRGGBB` fills behind it (default transparent). Otherwise it writes an SVG approximation. A scene with text returns `svg-text-approximate`: SVG text stays single-line, may clip, and does not show paragraph word marks. Use PNG or a storyboard to check shaped text. |
| `asset build <source.motion.json>` | Check and audit the source, replay declared rig attachments in every named clip, pack it, then render a storyboard from the actual pack. Publishes one new directory with `asset.skmotion`, `storyboard.png` and a compact receipt containing SHA-256 fingerprints. On failure it reports the phase and publishes nothing. Choose a new `--out` for each iteration. |
| `asset audit <file>` | Automatically scan named clips and channels for likely snaps and interior holds, with exact storyboard argv for each suspect. Replay inputs or sample a named clip directly with `--clip`. Repeat `--channel` to choose comparable units. Set `--max-step` (units between sample times) and `--max-hold` (ms) for findings; `--strict` makes findings a CI failure. Use the same cadence for comparisons. This tests authored motion, not render hitches on a device. |
| `asset storyboard <file>` | Replay a source or packed asset once and render a labelled PNG contact sheet with the CanvasKit renderer used by `asset frame`. Use `--commands` to replay inputs, `--trace` for explicit sample times, and `--size` for each tile’s viewport. Without explicit times it samples an even timeline and around the first few commands. The response lists tile coordinates, state and markers. Accepts `--artboard`, `--font`, `--reduced`, `--background`, `--columns`, and `--force`. Up to 48 tiles and 4096 pixels per sheet edge. |
| `asset pack <file>` | Write a `.skmotion` and report `sizeBreakdown`. Use `--format=binary` for raw resources or `--format=compact` for raw resources plus losslessly encoded numeric tracks (requires a compatible runtime). Both `pack` and `build` can select compact automatically. Check [container and drawing compatibility](upgrade.md) for older apps. Use `--fonts=host` for a scene that uses font slots or platform text. |
| `asset cost <file>` | Play the file's frames (every 16 ms of its longest clip, or `--trace`, with `--commands` for inputs) through the app's own draw code over CanvasKit. It reports prepare time, first-frame time, frame-time percentiles, the Skia objects drawing makes per frame by kind, and decoded image memory with mip levels. Use it to compare files and versions; the times are not a phone's. See `asset guide performance`. |
| `asset migrate <file>` | Upgrade a file to the CLI's format through the registered steps. `--dry-run` lists the steps and changed fields; otherwise it writes `<name>.migrated.<ext>` (or `--out`) in the input's format and checks it. A current file needs nothing. See `asset guide migrate`. |
| `asset video <file.skmotion>` | Render the packed scene to a fixed-clock H.264 MP4, with an optional embedded or local audio track. Replay `--commands` or sample one `--clip`. See [direct video export](motion/asset-video.md) for audio, limits and verification. |
| `compare reference.mp4 candidate.mp4 --parity` | Compare decoded RGB frames and timestamps. `--frames=N` limits the comparison window; `--size=WxH` normalises the dimensions and cannot prove exact parity. Audio is not compared. See [video parity](motion/video-parity.md). |
| `compare reference.mp4 candidate.mp4 --review [--out=review.png]` | Sample visual differences and missed motion beats. Reports three-second windows and optionally renders a paired PNG. Requires matching crop and start. Does not compare audio or decide visual parity. |
| `asset preview <file.skmotion>` | Open the actual packed asset in an offline interactive HTML preview. Supply required local fonts with repeatable `--font=slot=font.ttf`. The same mappings work in `asset frame`, `check`, `trace` and `pack`, where they only measure text (a landing with `aim` needs them for a target in a host slot) and embed nothing. For a fixed silent review window use `--duration-ms=47000`; with audio let `--audio-timeline` control the duration. |
| `asset unpack <file.skmotion>` | Recover editable JSON on builds that list this command. |
| `asset image`, `asset resource`, `asset types` | Embed artwork and media or generate typed app bindings. |

### Verification by use case

Use the same build pipeline for every asset, then enable the gates that apply. A successful build is not a claim that a skipped category passed.

| Use case | What to verify | Evidence still needed |
| --- | --- | --- |
| Characters and cut-out rigs | Approved rest image, overlapping painted seams or a single deforming contour, planted contacts, pose range, limb speed | Full-speed silhouette, expression and material style |
| Props and earned reveals | Contact geometry at the declared beat, causal graph, and timing; keep light or sound cues as timing only | Visual surface contact and whether the reaction feels motivated |
| HUDs, counters and localised UI | Required packed text measurement, short and long strings, missing glyphs/fonts, normal and/or narrow viewport | Intended typeface and in-app text scale on device |
| Input-driven state transitions | Replay normal, repeated and intentionally interrupted paths. Check blended attachments and require the expected state. | Behaviour outside the supplied replay and platform frame pacing |
| Packaging, styles and resources | Pack and decode with recorded settings; inspect rendered output, resolve host slots and compare byte or pixel parity when the result should not change | Appearance at target display size and real device memory/frame cost |

For text-critical artboards, `skac asset build scene.motion.json --require-text-layout` checks the staged pack before publishing. It rejects sampled overflow, unavailable layout, and zero eligible text samples. Pass `--font=slot=path.ttf` for a required host face without a fallback and supply the expected host strings with `--commands`. Re-run at required sizes with `--size`. Without this flag, existing text layout checks remain advisory. Viewport and sample counts are in the receipt; the result cannot prove behaviour for text or sizes it never sampled.

For an authored causal beat, a contact may be a cue time (or `"end"`) or `{"at":100,"from":"striker","to":"target","maxDistance":2}`. The physical form measures transformed points in natural artboard coordinates at that exact clip time. Cue-only effects do not need physical points. Authoring rejects disconnected causal loops. Named-point contact is not pixel collision.

### Rig paint, contact and key poses

Run `skac asset build scene.motion.json --rig-contract=scene.rig.json --require-rig`. Builds look for a matching `<name>.rig.json` sidecar automatically. `--require-rig` fails instead of silently skipping it. Tests run against the staged **packed** asset before the build releases it.

```json
{
  "schema": "skac.rig-contract/1",
  "rest": {"reference":"uncut-rest.png","pixelDelta":12,"maxChangedFraction":0.005},
  "seams": [{"id":"elbow","parent":"sleeveSocket","child":"sleeveJoint","clip":"wave","radius":6,"minOverlap":0.55,"stepMs":32}],
  "plants": [{"id":"support","point":"pawGround","clip":"wave","fromMs":0,"toMs":870,"maxDrift":0.5,"groundY":343}],
  "poses": [{"id":"paw-upright","point":"pawTip","relativeTo":"wrist","clip":"wave","fromMs":255,"toMs":525,"dx":[-8,8],"dy":[-27,-21]}]
}
```

- `rest.reference` is the independently approved neutral PNG in natural artboard size. Paths are relative to the contract. Optionally set `referenceSha256` to pin the accepted bytes. Pixels compare premultiplied colour and alpha on the union of painted pixels. Do not replace a failing reference with a render from the candidate.
- `seams` point to two independent painted groups. Each is rendered in isolation, retaining its ancestor transforms and clipping. The gate measures the fraction of a disk around the join where **both** have at least 50% alpha. It tests regular time samples, affecting keys and their midpoints. Backgrounds or props elsewhere cannot hide a detached sleeve.
- `plants` use named points owned by painted groups. The gate measures total positional drift from the window’s first pose and, if declared, deviation from the floor. Windows are in clip milliseconds, not host wall time.
- `poses` enforce distances or directions in artboard coordinates over an authored clip window. `dx` and `dy` are inclusive ranges for subject minus reference (positive right/down); use either or both. Mark the painted subject and reference on their rig groups. The gate samples every 16 ms, affected keys and their midpoints, and returns the worst frame. Block the key poses visually and set the intended bounds before tuning. Render the worst frame and inspect the full gesture at display size; a numerical pass is not an art review.
- A pose can add `maxSpeed` (artboard points per second) on a nonzero window. This limits sampled movement relative to the reference point, not rotation of the rig controller. The receipt includes the two times bracketing the fastest sampled interval. Choose the budget for the asset and still watch playback.
- Optional `contours` entries such as `{"id":"sleeve-silhouette","part":"sleeveOutline"}` assert that the named group owns one closed filled path with one subpath and no group clip. Use it where the design requires a single deforming outline; trim belongs in sibling groups. It catches a replacement with overlapping cut-outs, not self-intersection or the quality of the deformation.
- An optional `replays` comparison runs two packed state-machine input sequences. Example: `{"id":"no-restart","baseline":[["greet",120]],"candidate":[["greet",120],["greet",820]],"throughMs":2200,"requireState":{"layer":"reaction","state":"greet","atMs":500}}`. Each input is a declared trigger and machine time in milliseconds. The build checks both sides reach the expected state at that time, then compares sampled states and motion channels, including exact input times. Use the contract for behaviours that should be identical, such as ignoring a second tap mid-greet; not for actions that should interrupt or restart. The check does not compare device timing or judge the art.
- A valid rig contract reports independent findings together in `problems`; use `inspectArgv` on failing poses and replays to render around the reported time. Malformed contracts or unreadable inputs still stop immediately.
- These gates check declared art and motion properties, not anatomy, style, universal physics, all possible blends, or device frame timing. The receipt reports budgets, sample counts and worst poses. Current checks use integer natural artboards up to 1024×1024 and embedded image resources.

See [app playback and the count-up recipe](app.md#packed-motion-and-skia-canvas) for `setOnUI`, `MotionPicture`, and font limits.

## Config and global flags

The nearest `skia-motion.json` walking up from the working directory:

```json
{ "entry": "src/index.ts", "root": "src/Root.tsx", "out": "skia-motion-out", "docs": [], "gl": "angle-egl", "rules": {} }
```

`rules` sets a rule's severity (`"error"`, `"warn"` or `"off"`), for example `{ "skac/speed-cap": "error" }`. Every rule is in `skac docs rules`.

`libs` loads motion libraries by name, as `"libs": { "onetake": "~/.claude/skills/onetake/lib/motion.js" }` (a name and the path of the lib's `.js`; `~` is expanded; see Libs below). onetake needs no entry: skac fetches it at `create` and `update`; an entry for the name is the offline route.

Relative paths in the file are relative to the file. Flags beat the file and defaults apply without it. Global flags: `--entry <file>`, `--root <file>`, `--out-dir <dir>` (where renders and `docs-reads.jsonl` go), `--docs-dir <dir>` (repeatable; extra docs topics), `--gl <backend>`, `--help`, `--version` (prints `{"ok":true,"name":"skac","version":...}`).

`gl` is the backend Remotion's headless browser draws Skia with: `angle-egl` (default, needs a GPU), `angle`, `egl`, `swangle` (software, for CI and machines without a GPU), `swiftshader` or `vulkan`. `--gl` beats the `SKAC_GL` environment variable, which beats the file.

## Commands at a glance

| Command | Flags | Answers with |
| --- | --- | --- |
| `doctor` | | `ok`, `version`, `environment`, `project`, `checks[]`, `fix[]` |
| `docs [topic]` | `--search <text>`, `--as <reader>` | `index`+`topics[]`, or `topic`+`text`, or `hits[]` |
| `create [dir]` (alias `init`) | `--force` | `dir`, `files[]`, `next[]` |
| `samples [name] [dir]` | `--force` | `samples[]`, or `sample`, `dir`, `files[]` |
| `add <Name>` | `--size 390x867`, `--fps 60`, `--frames 480`, `--draw` | `file`, `rig`, `draw?`, `registered`, `next[]`. `--draw` also writes `<Name>.draw.ts` and a composition that draws through it |
| `<Name> --export <dir>` | `--force` | `ok`, `dir`, `files[]` (exactly one: `<Name>.tsx`), `usage`. Needs `src/<Name>.draw.ts`, `'worklet'` first in `rig()` and `draw()`, and a `--check` that passed after a change (see draft below); overwrites only a file with the skac header |
| `schema [Name]` | | Skia drawing components: `components[]`, or `declaration`+`props[]`. Not a composition's props: use `inspect` |
| `inspect [Name]` | | `compositions[]`, or the resolved scene |
| `<Name>` | | the scene plus `next[]` |
| `<Name> --verify` | | `still`, `bytes` |
| `<Name> --screenshot` | `--at=0.5,4.0`, `--advance=<s>`, `--sheet` | `preview`, `captures[]`, `sheet` |
| `<Name> --render` | `--out <file.mp4>`, `--scale <n>` (default 2), `--event <s>` | `path`, `scale`, `compare` |
| `<Name> --stats` | | `fps`, `frames`, `samples`, per channel and part: range and fastest moment (a part's speed is the mean over one 30 fps frame, as `skac/speed-cap` measures it) |
| `<Name> --story` | | `lines[]`: the motion as text, with the beats beside what moved |
| `<Name> --check` | | the first check of a scene is a draft: `ok: false`, `draft: true`, `message`, `weakest[]`. Then `ok`, `failures[]`, `warnings[]`, `skipped[]`, `spec`, `views`, `pixels?`; exit 1 on an error |
| `<Name> --probe=x,y[;x,y]` | `--at=<s>` (one time, default 0) | `probes[]`: `{x, y, color}` in AARRGGBB |
| `<Name> --probe-box=x,y,w,h` | `--at=<s>` (one time, default 0) | `colors[]`: top 8 `{color, pixels, share, bbox}` |
| `lint [files...]` | `--fix` | `findings[]`, `fixed[]` |
| `update` | `--force` | `ok`, `version`, `latest`, `upgrade`, `files[]` |
| `<Name> --commands <inline or file>` | with `--verify`, `--screenshot` or `--render` | as that command; alone it renders |
| `compare <mp4...>` | `--event=4.0`, `--expect=780x1734@60/8` (or `none`, the default), `--baseline=<name>` | `videos[]`, `summary` |

## From rive to skac

| rive | skac | Difference |
| --- | --- | --- |
| `create` | `create [dir]` | Copies the project template into `dir`; installs nothing. `add <Name>` adds a composition to an existing project. |
| `docs` | `docs [topic] [--search]` | Reads the package's own docs and any `docs` dirs from the config; every read is logged to `docs-reads.jsonl`. |
| `schema` | `schema [Name]` | Reads the Skia component types in `node_modules`, not a runtime schema. |
| `inspect` | `inspect [Name]` | Reads the root file and the composition source; events come from a string match on `name === '...'`. |
| `samples` | `samples [name] [dir]` | Lists the bundled examples and copies one: `character` (a vector character, idle and a tap reaction) and `interface` (the Welcome hand-over and five interface moments, `meta.kind: 'interface'`). |
| `doctor` | `doctor` | Version, environment, project, then GL/Chrome in place of devices; reports Remotion's browser status and never downloads. |
| `<dir> --verify` | `<Name> --verify` | Renders frame 0 as a still; a composition id replaces the project directory. |
| `--screenshot --advance` | `--screenshot --advance=<s>` | Renders once at scale 1 and extracts frames; `--at=` takes several times and `--sheet` joins them. |
| `--commands` | `--commands <inline or file>` | Lines `event <name> <seconds>`, `advance <seconds>`, `screenshot`; inline `tap@4.0` is shorthand. Events become `--props`, the composition reads them. |

Not covered, with the reason: `login`, `logout`, `whoami`, `push`, `pull`, `library`, `ls`, `workspace`, `open`, `build`, `aot`, `lsp`, `switch`, `uninstall` and `analytics`. There is no account or editor for Skia motion, and publishing is npm's job.

## Each command with real output

Output below comes from real runs. Absolute paths are shown as `./...`, `text` fields are cut at 200 characters with an ellipsis, and long lists are cut to the first entries.

The `doctor` example is from a Remotion project. Its renderer dependency is separate from
the `react-native-skia` v3 dependency used by the app runtime.

### doctor

Version, environment, project and checks. GL/Chrome stands where rive lists devices: it runs `npx --no-install remotion browser ensure` and reports; it never downloads. `ok` is false when any check fails; each failed check carries a `fix`.

```
skac doctor
```

Exit code 0.

```json
{
  "ok": true,
  "version": "0.0.0-development",
  "environment": {
    "node": "24.19.0",
    "platform": "linux",
    "gl": "angle-egl"
  },
  "project": {
    "dir": ".",
    "config": null,
    "entry": "./src/index.ts",
    "root": "./src/Root.tsx",
    "out": "./run-out"
  },
  "checks": [
    {
      "name": "node",
      "ok": true,
      "detail": "24.19.0"
    },
    {
      "name": "remotion",
      "ok": true,
      "detail": "remotion 4.0.543"
    },
    {
      "name": "skia",
      "ok": true,
      "detail": "@shopify/react-native-skia 2.14.0"
    },
    {
      "name": "ffmpeg",
      "ok": true,
      "detail": "ffmpeg version 8.0.1-3ubuntu2 Copyright (c) 2000-2025 the FFmpeg developers"
    },
    {
      "name": "ffprobe",
      "ok": true,
      "detail": "ffprobe version 8.0.1-3ubuntu2 Copyright (c) 2007-2025 the FFmpeg developers"
    },
    {
      "name": "entry",
      "ok": true,
      "detail": "./src/index.ts"
    },
    {
      "name": "root",
      "ok": true,
      "detail": "./src/Root.tsx"
    },
    {
      "name": "out",
      "ok": true,
      "detail": "./run-out"
    },
    {
      "name": "chrome",
      "ok": true,
      "detail": " | npm warn Unknown env config \"store-dir\". This will stop working in the next major version of npm. See `npm help npmrc` for supported config options. | npm warn Unknown project config \"store-dir\". T…"
    }
  ]
}
```

### docs

The index (docs/README.md) and every topic. With a topic name the whole file comes back in `text`. Every read is appended to `<out>/docs-reads.jsonl` as `{time, topic, path, lines, as}`.

```
skac docs
```

Exit code 0.

```json
{
  "ok": true,
  "index": {
    "path": "./docs/README.md",
    "lines": 66,
    "text": "# Making motion with `skia-motion-agentic-cli`\n\n`skac` (the package `skia-motion-agentic-cli`) turns a project of Skia drawings into an mp4. You draw with\n`@shopify/react-native-skia`; Remotion render…"
  },
  "topics": [
    {
      "name": "gotchas",
      "path": "./docs/gotchas.md",
      "lines": 49,
      "heading": "Gotchas"
    },
    {
      "name": "workflow",
      "path": "./docs/workflow.md",
      "lines": 27,
      "heading": "Workflow"
    }
  ]
}
```

### docs <topic>

One topic. `--as` names the reader in the log (default `agent`). An unknown topic is `ok:false` with `did_you_mean`.

A topic of 250 lines or fewer comes back whole in `text`. A longer one comes back as `sections` plus a `notice`: one entry per `##` or `###` heading, each with `heading`, `lines` (its length; a `##` counts its `###` children) and `read`, the exact command for that section. `skac docs commands` lists about 40 sections instead of 913 lines.

```
skac docs workflow --as agent
```

Exit code 0.

```json
{
  "ok": true,
  "topic": "workflow",
  "path": "./docs/workflow.md",
  "lines": 27,
  "text": "# Workflow\n\nEach step names the command and the JSON field to read afterwards.\n\n1. **Start.** `skac create my-motion` scaffolds a project with a\n   sample character, then `npm install` once. Inside a …"
}
```

A long topic:

```
skac docs commands
```

```json
{
  "ok": true,
  "topic": "commands",
  "path": "./docs/commands.md",
  "lines": 913,
  "notice": "This topic has 913 lines, so only its sections are listed. Read one with: skac docs commands \"<heading>\"",
  "sections": [
    { "heading": "Config and global flags", "lines": 14, "read": "skac docs commands \"Config and global flags\"" }
  ]
}
```

### docs <topic> <section>

One section of a topic: the text from that heading to the next heading of the same or a higher level. The heading matches case-insensitively, exact first, then the one heading that holds all the words you gave. The reply is `{ok, topic, path, section, lines, from, text}`, where `from` is the section's first line in the file. No match, or several: `ok:false`, and `hint` lists the closest headings as read commands.

```
skac docs commands "<Name> --check"
```

### docs --search

Case-insensitive line search over the index and every topic. `text` is cut to 200 characters.

```
skac docs --search motion
```

Exit code 0.

```json
{
  "ok": true,
  "query": "motion",
  "hits": [
    {
      "topic": "README",
      "line": 1,
      "text": "# Making motion with `skia-motion-agentic-cli`"
    },
    {
      "topic": "README",
      "line": 3,
      "text": "`skac` (the package `skia-motion-agentic-cli`) turns a project of Skia drawings into an mp4. You draw with"
    }
  ]
}
```

### create

Scaffolds a project from templates/init. Refuses a non-empty directory unless `--force`. It installs nothing. `init` is an alias.

```
skac create ./my-motion
```

`create` also fetches onetake (see Libs below), so it needs the network unless a local path overrides that name. If `~/.config/skac/libs.json` exists (same shape as `"libs"`, for example `{ "onetake": "~/.claude/skills/onetake/lib/motion.js" }`), `create` and `samples` record those libs in the new project's `skia-motion.json` and write their files (see Libs below). `SKAC_LIBS_FILE` names another file to read instead (a path that does not exist, or an empty file such as `/dev/null`, means no default libs). A missing lib path is an error with a hint.

Exit code 0.

```json
{
  "ok": true,
  "dir": "./fresh-proj",
  "files": [
    ".gitignore",
    "package.json",
    "remotion.config.ts",
    "skia-motion.json",
    "src/Character.tsx",
    "src/Root.tsx",
    "src/index.ts",
    "tsconfig.json"
  ],
  "next": [
    "npm install",
    "skac Character --verify",
    "skac Character --render"
  ]
}
```

### samples

Lists the bundled example projects (name, description, files).

```
skac samples
```

Exit code 0.

```json
{
  "ok": true,
  "samples": [
    {
      "name": "character",
      "description": "A friendly vector character with a breathing, blinking idle and a squash-and-stretch reaction to tap events.",
      "files": [
        ".gitignore",
        "package.json",
        "remotion.config.ts",
        "skia-motion.json",
        "src/Character.tsx",
        "src/Root.tsx",
        "src/index.ts",
        "tsconfig.json"
      ]
    }
  ],
  "next": [
    "skac samples character ./my-motion"
  ]
}
```

### samples <name> [dir]

Copies one sample into `dir` (default: the sample name). Same non-empty rule as `create`.

```
skac samples character ./sample
```

Exit code 0.

```json
{
  "ok": true,
  "sample": "character",
  "dir": "./sample-proj",
  "files": [
    ".gitignore",
    "package.json",
    "remotion.config.ts",
    "skia-motion.json",
    "src/Character.tsx",
    "src/Root.tsx",
    "src/index.ts",
    "tsconfig.json"
  ],
  "next": [
    "npm install",
    "skac Character --verify",
    "skac Character --render"
  ]
}
```

### add

Writes `src/<Name>.tsx` from templates/composition.tsx.tmpl and `src/<Name>.rig.ts` from templates/rig.ts.tmpl next to the root file, and registers the composition in the root file (an import and a `<Composition>` line). The defaults are 60 fps and 480 frames (8 s): frames = seconds × fps. `--fps 120` is allowed; the rules give the same verdict at any rate.

```
skac add Pip
```

Exit code 0.

```json
{
  "ok": true,
  "name": "Pip",
  "file": "./src/Pip.tsx",
  "rig": "./src/Pip.rig.ts",
  "root": "./src/Root.tsx",
  "registered": {
    "id": "Pip",
    "width": 390,
    "height": 867,
    "fps": 60,
    "frames": 480
  },
  "next": [
    "skac Pip --check",
    "skac Pip --story",
    "skac Pip --verify"
  ]
}
```

### schema

For Skia's drawing components, not your compositions: a composition's props come from `inspect <Name>`. The drawing components exported by @shopify/react-native-skia, read from its .d.ts files in the project's node_modules.

```
skac schema
```

Exit code 0.

```json
{
  "ok": true,
  "skia_version": "2.14.0",
  "count": 62,
  "components": [
    {
      "name": "Blend",
      "file": "lib/typescript/src/renderer/components/Blend.d.ts"
    },
    {
      "name": "Group",
      "file": "lib/typescript/src/renderer/components/Group.d.ts"
    },
    {
      "name": "ImageFilter",
      "file": "lib/typescript/src/renderer/components/ImageFilter.d.ts"
    },
    {
      "note": "… 59 more"
    }
  ],
  "next": [
    "skac schema Group"
  ]
}
```

### schema <Name>

The component's declaration, its props type text and every type it extends, each with its file.

```
skac schema Group
```

Exit code 0.

```json
{
  "ok": true,
  "name": "Group",
  "file": "lib/typescript/src/renderer/components/Group.d.ts",
  "declaration": "export declare const Group: ({ layer, ...props }: SkiaProps<PublicGroupProps>) => React.JSX.Element;",
  "props": [
    {
      "type": "PublicGroupProps",
      "file": "lib/typescript/src/renderer/components/Group.d.ts",
      "text": "export interface PublicGroupProps extends Omit<GroupProps, \"layer\"> {\n    layer?: GroupProps[\"layer\"] | ChildrenProps[\"children\"];\n}"
    },
    {
      "type": "GroupProps",
      "file": "lib/typescript/src/dom/types/Common.d.ts",
      "text": "export interface GroupProps extends PaintProps, CTMProps {\n    zIndex?: number;\n}"
    }
  ]
}
```

### inspect

No name: every registered composition with its file.

```
skac inspect
```

Exit code 0.

```json
{
  "ok": true,
  "root": "./src/Root.tsx",
  "count": 21,
  "compositions": [
    {
      "id": "PlayMoment",
      "file": "./src/PlayMoment.tsx",
      "lines": 63
    },
    {
      "id": "Mascot",
      "file": "./src/Mascot.tsx",
      "lines": 121
    },
    {
      "note": "… 19 more"
    }
  ]
}
```

### inspect <Name>

The resolved scene: registration, line count, top-level consts, the props it reads (`events`) and the event names it handles (string match on `name === '…'`). `frames` is null with `frames_expr` when the registration is an expression. A bare `skac <Name>` returns the same.

```
skac inspect Character
```

Exit code 0.

```json
{
  "ok": true,
  "id": "Character",
  "component": "Character",
  "width": 390,
  "height": 867,
  "fps": 60,
  "frames": 480,
  "file": "./src/Character.tsx",
  "lines": 64,
  "consts": [
    "COLOR",
    "leafPath",
    "Character"
  ],
  "reads_events": true,
  "props": [
    "events"
  ],
  "events_handled": [],
  "next": [
    "skac Character --verify",
    "skac Character --screenshot --at=0.5,4.0 --sheet",
    "skac Character --render",
    "skac Character --commands \"tap@4.0\" --render"
  ]
}
```

**The `events` prop.** Every composition takes `events`, an array of `{name, at}` with `at` in seconds, for example `[{"name":"tap","at":4.0}]`. `--commands` fills it. With no `--commands` the composition uses its own default: the starter's `Character` and every composition from `add` default to `meta.events` (the starter's is a tap at 4.0 s). `--check`, `--stats` and `--story` use `meta.events` when no events are passed, so the render and the checks see the same events.

### <Name> --verify

Renders frame 0 as a still to `<out>/<Name>/verify.png` with the configured GL backend (`angle-egl` by default). On failure: `ok:false` with `output_tail`.

```
skac SkiaMotionSmoke --verify
```

Exit code 0.

```json
{
  "ok": true,
  "name": "SkiaMotionSmoke",
  "still": "./run-out/SkiaMotionSmoke/verify.png",
  "bytes": 11626,
  "next": [
    "skac SkiaMotionSmoke --screenshot --at=0.5 --sheet"
  ]
}
```

### <Name> --screenshot

One render at scale 1 to `preview.mp4`, then one PNG per time. Each call appends `{at, times}` to `<out>/views.jsonl`; `--check` reports that count. `--sheet` hstacks them with time labels into `sheet.png` (`sheet_labels:false` when ffmpeg lacks drawtext).

```
skac Character --screenshot --at=0.5,4.2 --sheet
```

Exit code 0.

```json
{
  "ok": true,
  "name": "Character",
  "preview": "./run-out/Character/preview.mp4",
  "captures": [
    {
      "t": 0.5,
      "path": "./run-out/Character/0.5.png"
    },
    {
      "t": 4.2,
      "path": "./run-out/Character/4.2.png"
    }
  ],
  "sheet": "./run-out/Character/sheet.png"
}
```

### <Name> --stats

Samples the rig without rendering. Needs `src/<Name>.rig.ts` (see `skac docs blind`). `fps` and `frames` are the composition's; `samples` counts the fixed 120 Hz grid the rules sample on (960 for 8 s), whatever the fps. Each channel has its range and `fastest_at_s`, `fastest_speed_per_ms`; each part has `x` and `y` ranges, `fastest_at_s` and `fastest_speed_pt_per_ms`. A part's speed is the mean over one 30 fps frame (in its parent's frame where `meta.parents` says so), the same measure `skac/speed-cap` judges, so `--stats` and `--check` never disagree.

```
skac Character --stats
```

```json
{
  "ok": true,
  "name": "Character",
  "fps": 60,
  "frames": 480,
  "samples": 960,
  "duration_s": 7.9917,
  "events": [{ "name": "tap", "at": 4 }],
  "beats": [{ "name": "crouch", "from_ms": 4000, "to_ms": 4200, "channel": "stretch" }],
  "channels": { "…": "one entry per channel" },
  "parts": { "…": "one entry per part" },
  "next": ["skac Character --story", "skac Character --check"]
}
```

### <Name> --story

Prints the motion as text in `lines`, derived from the rig: each stretch where a channel or part moves, with its time, change, duration and curve, and the beats beside what moved. With a spec file it adds the spec's beats and what each reached. Read it in place of a frame sheet.

```
skac Character --story
```

```json
{
  "ok": true,
  "name": "Character",
  "events": [{ "name": "tap", "at": 4 }],
  "lines": [
    "0.00–0.44 s `sy` 1→1.02 (442 ms, ease-out)",
    "0.40–0.51 s `lid` 0→1 (108 ms, ease-in-out)",
    "0.59–0.89 s part `body` (119.43, 384.59)→(114.63, 385.13) pt, peak 0.02 pt/ms at 0.75 s (300 ms, linear)"
  ]
}
```

### <Name> --probe=x,y --at=s

The colour at one or more points (`'x,y;x,y'`, quoted for the shell), in points from the top left, at `s` seconds (one time; default 0), as AARRGGBB, as rive's `--probe`. It renders one still. Use it to check a colour the task names. (The rig summary is `--stats`.)

```
skac Character --probe='195,475;30,30' --at=0
```

The reply is `{ok, name, at, frame, units: "pt", px_per_pt, probes: [{x, y, color}], next}`. Points are always in the composition's points, whatever the rig's `meta.scale`: `px_per_pt` is worked out from the still itself.

### <Name> --probe-box=x,y,w,h --at=s

The distinct colours inside a box (points from the top left), at `s` seconds, top 8 by pixel count. It renders one still. Use it to see what is drawn in a region, or to find a colour to give `--probe` or the spec.

```
skac Character --probe-box=140,400,110,110 --at=0
```

The reply is `{ok, name, at, frame, units: "pt", px_per_pt, box, pixels, colors: [{color, pixels, share, bbox: [x, y, w, h]}], next}`; `color` is AARRGGBB, `share` is of the box's pixels inside the frame, `bbox` is in points. A box wholly outside the frame is an error.

### <Name> --check

Runs every layer in one report, cheapest first: lint on the composition's file and its rig, the rig rules on the 120 Hz samples, the task's spec file, and, when a render of this name exists in `<out>`, the pixel facts from `compare`. All rules: `skac docs rules`. The loop: `skac docs blind`.

```
skac Character --check
```

**The first check is a draft.** The first `--check` of a scene, and any check whose rig and draw file hash the same as the last check that answered draft, answers `ok: false` and `draft: true`. The `message` is `DRAFT_MESSAGE` in `src/draft.js`: "This first draft is crap. Why did you build it this way? Do not answer: improve it." `weakest[]` holds the two weakest beats from the measured findings (a bare or cross-faded boundary, a stall, an abrupt start, then the speed nearest its limit), each with `rule`, `at_s`, `value`, `limit`, `message` and `fix`; `failures[]` and a `warnings` count come with it. Change the rig or the draw file and the next check runs normally. `--export` refuses a scene until a check that came after a change has passed. skac keeps one small file per project, `.skac/drafts.json` (the sha256 of the rig and draw file per scene, in the scaffolded `.gitignore`); deleting it makes the next check a draft again.

Exit code 0 when `ok`, 1 otherwise. The reply:

| Field | Holds |
|---|---|
| `ok` | false when any finding has severity `error` |
| `failures[]` | the `error` findings |
| `warnings[]` | the `warn` findings; reported, never fail |
| `skipped[]` | rules or layers that did not run, each with `reason` (and `run` when a render would add it) |
| `spec` | `{file, beats}`; without a spec file `{file: null, beats: "self-declared", note}` |
| `views` | looks logged so far; with failures, a `hint` says check first, look once |
| `pixels` | after a render: `jerk`, `peak`, `motion`, `still_frames`, `blank_frames`, `spec_ok` |
| `next` | the commands to run next |

A finding is `{ruleId, severity, message, fix, docs, file?, line?, column?, at_s?, channel?, part?, value?, limit?}`. Rig-rule findings also carry `category` (`speed`, `timing`, `face`, `contact`, `framing`, `determinism`, `request`). Stacked peaks and jerk are judged on the render by compare's `peak` and `jerk`. Two engine errors cannot be turned off in `rules`: `skac/samples` (a channel or part came back NaN or missing; it names the channel and the first time) and `skac/no-rules` (no rule ran).

**The spec file.** `<Name>.spec.json` beside the composition is written by whoever sets the task. When it is there, `--check` judges against it; its shapes and colours win over the starter's.

```json
{
  "parts":  { "body": { "x": 118, "y": 388, "w": 154, "h": 174, "tol": 2 } },
  "points": [ { "name": "stem", "x": 195, "y": 376, "color": "FF3E8A57", "at": 0 } ],
  "open":   [ { "number": "hop height", "reading": "left to the builder" } ],
  "beats":  [
    { "name": "crouch", "channel": "stretch", "from_ms": 4000, "to_ms": 4200, "direction": "down" },
    { "name": "hop", "part": "body", "after": "crouch", "direction": "up", "reaches": { "channel": "lift", "min": 55 } }
  ]
}
```

- `parts`: rest-pose boxes in pt at t = 0, checked by `skac/rest-spec`; `tol` per box or `spec.tol`, default 2.
- `points`: a colour at a point; `at` is in seconds (default 0), `color` is `#RRGGBB` or AARRGGBB. Checked by `skac/spec-point`.
- `open`: numbers the author left open; not checked.
- `beats`: windows use `_ms`. A beat watches a `channel` or a `part`. Channel beats use `up` or `down`; part beats also take `left` or `right` (`up` means y falls). `reaches` names the value a channel must hit. An explicit `from_ms`/`to_ms` window wins over `after` and `overlaps`, which then go unjudged. An unmet beat is a `skac/spec-beat` error.
- Without a spec file, `--check` uses `meta.beats` and says the beats are self-declared: the rig is graded against itself.

### lint

Lints source files with the TypeScript compiler's parser and prints findings in ESLint's JSON shape (`ruleId`, `severity`, `message`, `line`, `column`, `fix`, `docs`). With no files it lints the project's compositions and rigs. TypeScript comes from the project, else from skac. `--fix` applies the fixable rules (`skac/no-random`) and lists the files it changed in `fixed`.

```
skac lint src/Character.tsx src/Character.rig.ts --fix
```

### update

Refreshes the project's `src/motion/` files and `AGENTS.md` and `CLAUDE.md` from the installed skac. A file the project never edited is replaced (`updated`, or `same` when nothing changed). A file you edited is kept and listed as `kept-edited`; `--force` replaces it. A file new in the template is `added`. "Edited" means the file differs from the hash recorded in `<project>/.skac-files.json` when the project got it; a project with no record treats files equal to the current template as `same` and the rest as `kept-edited`.

Each lib is managed the same way: its files are rebuilt from the lib's source, so a changed lib reaches the project with `skac update`. A lib whose path no longer exists is an error naming the path. onetake comes by fetch, and a copy already in the project with the right hash is reused, so an update with nothing to change needs no network.

The reply has `version` (installed) and, when `npm view` answers within 5 s, `latest` and `upgrade` (`npm i -g skia-motion-agentic-cli@latest`). Offline is not an error: `latest` is left out.

```
skac update
skac update --force
```

### Libs

A lib is a motion library a project loads by name. **onetake comes from GitHub.** skac's own table (`BUILTIN_LIBS` in `src/libs.js`) holds its repo `feitangyuan/onetake`, one commit and the sha256 of two files. `skac create` and `skac update` fetch `lib/motion.js` and `LICENSE` over https from `raw.githubusercontent.com/<repo>/<commit>/<path>`, refuse a file whose hash differs (nothing is written), write `motion.js` byte for byte to `src/motion/lib/onetake.js` and the licence to `onetake.LICENSE`, and build the other two files. Moving to a newer onetake is one commit and two hashes in that table, checked by the golden test. There is no postinstall step.

**Offline route.** A local path under `"libs"` (in `skia-motion.json`, in `~/.config/skac/libs.json`, or in the file `SKAC_LIBS_FILE` names) overrides the fetch for that name and needs no network: `"libs": { "onetake": "~/.claude/skills/onetake/lib/motion.js" }`. With no network and no override, `create` and `update` fail with an error that names this route.

For a lib, `create` and `update` write three files in `src/motion/lib/` (four for a fetched one, with `<name>.LICENSE`):

| File | What it is |
|---|---|
| `onetake.js` | the lib, copied byte for byte (its header and `Required Notice:` stay). Remotion scenes import it whole: `import OM from './motion/lib/onetake'`. |
| `onetake.d.ts` | a loose typing, `declare const OM: Record<string, any>`. |
| `onetake.worklet.ts` | generated, never edited: the lib unwrapped with the TypeScript API, every function (nested ones too) starting with `'worklet'`, each OM key a named export. The app imports this one: `import { morphRect } from './motion/lib/onetake.worklet'`. |

The worklet build leaves out what a worklet cannot carry and lists it in its header: for onetake `sim`, `silk`, `carouselLoop` and `lattice` (they hold their own state or build buffers), and any function that closes over a `let` or a host global. `--export` bundles the parts of a scene's `.worklet` import that it uses into the one exported file, keeping the lib's header and `Required Notice:` line above them, and refuses an import of the plain build with a hint. Named imports are the form to use in a rig that runs on the UI thread; `import * as OM` type-checks and runs in Node but has not been tried on a device. Which move to use for which moment is in `skac docs motion/interface`.

Two known limits of the worklet build, not yet tried on a device:

- **Device risk: a self-referring object.** onetake's `ease` object calls itself (`expoInOut` calls `ease.expoIn`), so a worklet that captures `ease` captures a cycle. Node and Remotion run it; Reanimated has not been seen to serialise it on the UI thread. A worklet captures every outer name its body uses, default parameters included, so passing your own `curve` does not help: every export that names `ease` carries it (in the onetake build of 13 Nov: `ease` itself, `tween`, `morphRect`, `iris`, `zoomThrough`, `hop`, `gather`, `ribbon`, `seal`, `impactSplit`, `camera`, `whip`, `ripple`). Run one of them on a device before an app depends on it; skac's own moves (moves.ts, points.ts) carry no such object. The generator does not rewrite the object, because a rewrite would make the build differ from the lib it mirrors.
- **Options typed from their defaults.** The build is `// @ts-nocheck`, but its exports are still typed from their source: `morphRect(..., { spring: sp = null })` types `spring` as `null`, so a typed rig that passes a spring fails `tsc`. (`Type '{ k: number; c: number; }' is not assignable to type 'null | undefined'`). Pass the option object with a cast, checked with `tsc --strict`: `morphRect(t, t0, t1, A, B, { spring: SPRING } as never)`, or keep the call in the plain build for a Remotion-only scene. The fix belongs in the lib (a JSDoc type on the option), not in the generated file.

### <Name> --screenshot --advance

One PNG at a single time, as rive's `--advance`.

```
skac Character --screenshot --advance=1
```

Exit code 0.

```json
{
  "ok": true,
  "name": "Character",
  "preview": "./run-out/Character/preview.mp4",
  "captures": [
    {
      "t": 1,
      "path": "./run-out/Character/1.png"
    }
  ]
}
```

### <Name> --commands (file)

A commands file, one per line: `event <name> <seconds>`, `advance <seconds>`, `screenshot` (capture at the current time), `#` comments. Here run.txt is `event tap 1.0`, `advance 0.5`, `screenshot`, `advance 1`, `screenshot`. Events become `--props '{"events":[...]}'`; `captures` lists every PNG. Inline `--commands "tap@4.0 correct@6.5"` is shorthand for `event` lines; inline text on its own means `--render`.

For a machine enum option that looks like a boolean or number, keep the double quotes in the command. Use `set mode "true" 1` in a file or `--commands 'mode="true"@1'` inline.

```
skac Character --commands run.txt
```

Exit code 0.

```json
{
  "ok": true,
  "name": "Character",
  "preview": "./run-out/Character/preview.mp4",
  "captures": [
    {
      "t": 0.5,
      "path": "./run-out/Character/0.5.png"
    },
    {
      "t": 1.5,
      "path": "./run-out/Character/1.5.png"
    }
  ]
}
```

### <Name> --render

`npx remotion render … --gl=<gl> --scale=<n>` to `<out>/<Name>/<Name>.mp4`, then compare. `--out` takes a file path, such as `--out=renders/pip.mp4`, not a folder; the render is also copied to `<out>/<Name>/<Name>.mp4`, so `--check` always sees the latest render. `--scale` defaults to 2, so a 390×867 pt composition renders at 780×1734 px. The expected size (pt × scale, odd sides rounded down to even for h264), fps and length come from the registration. compare splits before and after at `--event`, else the first `--commands` event, else 4.0 s. `ok` is false when compare fails.

The example below is a 30 fps render from before 60 became the default. A 60 fps render shows `fps: 60`, `frames: 480` and `measured_at_fps: 30`, and every compare reply now has `measured_at_fps` and `longest_still_s`.

```
skac Character --render --scale 2
```

Exit code 0.

```json
{
  "ok": true,
  "name": "Character",
  "path": "./run-out/Character/Character.mp4",
  "scale": 2,
  "compare": {
    "ok": true,
    "event_s": 4,
    "expect": "780x1734@30/8",
    "videos": [
      {
        "name": "Character",
        "path": "./run-out/Character/Character.mp4",
        "probe": {
          "width": 780,
          "height": 1734,
          "fps": 30,
          "duration": 8,
          "codec": "h264",
          "pix_fmt": "yuv420p"
        },
        "spec_ok": true,
        "frames": 240,
        "blank_frames": 0,
        "motion": {
          "before_event": 0.152,
          "after_event": 0.677
        },
        "still_frames": 73,
        "jerk": 0.179,
        "peak": {
          "ydif": 5.25,
          "at_s": 4.4
        }
      }
    ],
    "summary": {
      "smoothest_first": [
        "Character"
      ],
      "gentlest_peak_first": [
        "Character"
      ],
      "liveliest_after_event_first": [
        "Character"
      ],
      "failures": []
    }
  }
}
```

### compare

Measures renders with ffprobe and ffmpeg signalstats. `--expect` has one form, `--expect=WxH@fps/seconds` in video pixels, for example `--expect=780x1734@60/8` for a 390×867 pt composition at the default scale 2; it defaults to `none` (only h264 and yuv420p are required). `--render` builds it from the registration for you. `--event=<s>` defaults to 4.0.

What gates `ok`, and what is advice:

| Field | Meaning | Gates `ok`? |
|---|---|---|
| `spec_ok` | h264, yuv420p, and the probe matches `--expect` (size and fps exact, duration within 0.05 s) | yes |
| `blank_frames` | frames with mean luma above 200, counted on every frame; must be 0 | yes |
| `measured_at_fps` | the rate the motion numbers below were measured at: 30 for a 30, 60 or 120 fps render (measured on the 30 fps instants from frame 0, every 2nd or 4th frame, so the numbers equal a 30 fps render's; blank frames are still counted on every frame); a rate that is not a multiple of 30 is measured as it is | no, a fact |
| `motion.before_event`, `motion.after_event` | mean YDIF before and after `--event` | advice (read before against a reference build of the same size; after > before) |
| `still_frames` | frames with YDIF below 0.05 | advice |
| `longest_still_s` | the longest run of still frames, in seconds | advice (≤ 0.5 s) |
| `jerk` | mean absolute second difference of YDIF; lower is smoother | advice (≤ 0.25) |
| `peak` | largest single-frame change (`ydif`) and when (`at_s`) | advice (≤ 5.25) |

The marks come from `skac docs motion/checks`. Because the motion numbers are measured at 30 fps instants, the marks hold at 30, 60 and 120 fps. `ok` is false only when a video fails its spec or has blank frames; `--check` turns those two into the errors `skac/video-spec` and `skac/blank-frames`.

```
skac compare loose-a.mp4 loose-b.mp4 --event=4.0 --baseline=loose-a --expect=780x1734@30/8
```

These two renders are 30 fps, so this example names `@30`; it predates `measured_at_fps` and `longest_still_s`.

Exit code 0.

```json
{
  "ok": true,
  "event_s": 4,
  "expect": "780x1734@30/8.0",
  "videos": [
    {
      "name": "loose-rossark",
      "path": "./loose-rossark.mp4",
      "probe": {
        "width": 780,
        "height": 1734,
        "fps": 30,
        "duration": 8,
        "codec": "h264",
        "pix_fmt": "yuv420p"
      },
      "spec_ok": true,
      "frames": 240,
      "blank_frames": 0,
      "motion": {
        "before_event": 0.152,
        "after_event": 0.677
      },
      "still_frames": 73,
      "jerk": 0.179,
      "peak": {
        "ydif": 5.25,
        "at_s": 4.4
      },
      "vs_baseline": {
        "jerk": 1,
        "peak": 1
      }
    },
    {
      "name": "loose-huashu",
      "path": "./loose-huashu.mp4",
      "probe": {
        "width": 780,
        "height": 1734,
        "fps": 30,
        "duration": 8,
        "codec": "h264",
        "pix_fmt": "yuv420p"
      },
      "spec_ok": true,
      "frames": 240,
      "blank_frames": 0,
      "motion": {
        "before_event": 0.311,
        "after_event": 0.809
      },
      "still_frames": 56,
      "jerk": 0.424,
      "peak": {
        "ydif": 5.6,
        "at_s": 4.73
      },
      "vs_baseline": {
        "jerk": 2.37,
        "peak": 1.07
      }
    }
  ],
  "summary": {
    "smoothest_first": [
      "loose-rossark",
      "loose-huashu"
    ],
    "gentlest_peak_first": [
      "loose-rossark",
      "loose-huashu"
    ],
    "liveliest_after_event_first": [
      "loose-huashu",
      "loose-rossark"
    ],
    "failures": []
  }
}
```

### errors

Every failure is one document, exit code 1, nothing on stderr: `{ok:false, error, hint}` plus extras such as `did_you_mean` or `output_tail`.

```
skac NoSuchComposition
```

Exit code 1.

```json
{
  "ok": false,
  "error": "no composition \"NoSuchComposition\" in ./src/Root.tsx",
  "hint": "run `skac inspect` to list them, or `skac add <Name>`"
}
```

