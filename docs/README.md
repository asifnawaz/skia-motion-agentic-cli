# Making motion with `skia-motion-agentic-cli`

`skac` (the package `skia-motion-agentic-cli`) authors and checks interactive `.skmotion` assets and
renders Skia projects to MP4. For video, draw with `@shopify/react-native-skia` and let Remotion
render every frame headlessly.

Every command prints exactly one JSON document. A failure is
`{"ok":false,"error":"...","hint":"..."}` with exit code 1. Read `ok` first.

Read any topic below with `skac docs <topic>`. The topic is the file name without `.md`, so
[workflow.md](workflow.md) is `docs workflow`. `docs` on its own returns this index, and
`docs --search <text>` lists each line, in every topic, that mentions the text.
Topics a project adds through the `docs` list in `skia-motion.json` appear too.
For Canvas ports, see [Canvas to Skac](motion/canvas-to-skac.md). For reusable 2D effects, see the [shared authoring kit](motion/shared-kit.md). For narrated lessons and captioned videos, see [explainer verification](motion/explainer-verification.md) or run `skac asset guide explainer`.

For the [4.0.0 compatibility matrix, rollout and rollback](upgrade.md), run `skac docs upgrade`.

## Pack an interactive asset

```sh
skac asset guide
skac asset sample game-hud
skac asset check game-hud.motion.json
skac asset pack game-hud.motion.json
```

In React Native or Expo, [check the installed player](upgrade.md#check-the-installed-pair)
before using a newly packed file. Pass JSON as UTF-8 text or binary as a
`Uint8Array` to `MotionPlayer` from `skia-motion-runtime`. See [native setup](app.md).

[Runtime on npm](https://www.npmjs.com/package/skia-motion-runtime) · [App playback example](https://github.com/asifnawaz/skia-motion-agentic-cli#play-an-asset-in-react-native-or-expo)

## The loop

You need no image until the end. Each command and its output are in [commands.md](commands.md).

```bash
skac Character --stats
skac Character --story
skac Character --check
skac Character --probe=195,475 --at=0
skac Character --render
```

1. **Write `meta` and the rig.** `src/<Name>.rig.ts` exports `meta` (fps, frames, size, `events`,
   the request's `beats`) and `rig(ms, events)`, a pure function of time. The drawing reads only from it.
2. **`--stats` and `--story`.** `--stats` gives each channel's and part's range and fastest moment.
   `--story` prints the motion as timed text lines, with the beats beside what moved.
3. **`--check`.** Lint, rig rules, the task's spec and, after a render, the pixel facts, in one reply.
   Fix each item in `failures` and run it again until `ok`. When the task gives a
   `<Name>.spec.json` (rest-pose boxes, colour points, beats), `--check` judges against it.
4. **`--probe=x,y --at=s`.** The colour at a point, in points, at `s` seconds (AARRGGBB).
5. **`--render`.** Writes the mp4 and returns a `compare` block. Only `spec_ok` and
   `blank_frames` decide `ok`; the other fields are advice with marks in `skac docs motion/checks`.

The task's spec file wins over the starter's example shapes: the sprout, its boxes and colours are
an example to replace.

New compositions run at 60 fps (frames = seconds × 60); 120 is allowed. The rules give the same
verdict at any rate, and `compare` measures at 30 fps instants, so its marks hold at 30, 60 and 120.

## Commands at a glance

| Command | Does |
|---|---|
| `create [dir]` | scaffold a project (`init` is an alias) |
| `add <Name>` | add a composition and its rig to a project |
| `samples` / `samples <name> [dir]` | list runnable example projects / copy one |
| `inspect <Name>` | the resolved scene: size, fps, frames, the props it reads |
| `schema [Name]` | a Skia drawing component's props (`schema Group`), not a composition's |
| `doctor` | version, environment, project, headless browser and GL |
| `<Name> --verify` / `--screenshot --at=a,b --sheet` | frame 0 as a PNG / stills at chosen times |

Every flag, file and output field is in [commands.md](commands.md).

## Where to look

| You need | Read |
|---|---|
| The loop, the rig and how to read a finding | `docs blind` |
| Every rule, its fix and its topic | `docs rules` |
| Every command, flag and output field | [commands.md](commands.md) |
| The order of work, step by step | [workflow.md](workflow.md) |
| Authoring, checking, and packing a `.skmotion` asset | `asset guide` |
| Shipping a checked scene to an app | [app.md](app.md) |
| Things that fail silently: colours, blank frames, setup order | [gotchas.md](gotchas.md) |
| Motion rules: start with `docs motion/skill`, then the topics it names | `docs motion/skill`, `motion/principles`, `motion/body`, `motion/faces`, `motion/anticipation`, `motion/idle`, `motion/remotion-and-app`, `motion/checks` |
| Anything your project adds | the `docs` list in `skia-motion.json` |
| A complete project that already works | `samples` |
