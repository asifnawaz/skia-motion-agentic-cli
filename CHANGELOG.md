# [5.0.0](https://github.com/asifnawaz/skia-motion-agentic-cli/compare/v4.0.0...v5.0.0) (2026-12-13)


* feat!: add Skia video tools and media-clock playback ([f42d899](https://github.com/asifnawaz/skia-motion-agentic-cli/commit/f42d899d2f1cbffd0bc263c258acb9112829e9b7))


### BREAKING CHANGES

* The CLI can write compact packs by default. Upgrade
the runtime to play newly generated compact packs, or use
--format=binary or --format=json for compatible drawing fields on 4.0.0.

Files: no change. Existing .skmotion files play without migration.


### Existing .skmotion files

**No change.** Existing files play as before. No step is needed.

* No change: add Skia video tools and media-clock playback (f42d899). Existing .skmotion files play without migration.

# [4.0.0](https://github.com/asifnawaz/skia-motion-agentic-cli/compare/v3.6.4...v4.0.0) (2026-12-05)


* feat(runtime)!: use C++ playback on native and Expo web ([26d4b32](https://github.com/asifnawaz/skia-motion-agentic-cli/commit/26d4b32759664efffadf2df0b8f6e7704d03ae30))


### Features

* **cli:** verify packed Skia Motion assets in one build ([70f93fb](https://github.com/asifnawaz/skia-motion-agentic-cli/commit/70f93fbadbcef037201d6c9f9eabc0e08c5ffd92))


### BREAKING CHANGES

* Native apps must rebuild with the Skia Motion JSI
binding before loading assets. Expo Go and OTA-only upgrades cannot add
this binding. Remove any trackSampler option; there is no JavaScript
sampler fallback. iOS device playback is not yet verified.

Files: no change. Keep existing .skmotion files; no migration or repack is required.


### Existing .skmotion files

**No change.** Existing files play as before. No step is needed.

* No change: use C++ playback on native and Expo web (26d4b32). Keep existing .skmotion files; no migration or repack is required.
* No change: verify packed Skia Motion assets in one build (70f93fb)

## [3.6.4](https://github.com/asifnawaz/skia-motion-agentic-cli/compare/v3.6.3...v3.6.4) (2026-11-26)


### Bug Fixes

* **runtime:** an animated mesh rebuilds its vertices only when a channel moving it changes ([7f8ab15](https://github.com/asifnawaz/skia-motion-agentic-cli/commit/7f8ab15fc06200f48931027267df2e2a91d01d5d))


### Existing .skmotion files

**Not stated.** A change below does not say what it means for existing files: run skac asset check on each file, and skac asset migrate <file> --dry-run, before upgrading.

* Not stated: an animated mesh rebuilds its vertices only when a channel moving it changes (7f8ab15)

## [3.6.3](https://github.com/asifnawaz/skia-motion-agentic-cli/compare/v3.6.2...v3.6.3) (2026-11-25)


### Bug Fixes

* **runtime:** an animated mesh reads each position once ([407e396](https://github.com/asifnawaz/skia-motion-agentic-cli/commit/407e39606ed7b41ca04628ae4a2c232005232022))


### Performance Improvements

* **runtime:** an animated mesh makes new vertices only when a position changes ([2802d61](https://github.com/asifnawaz/skia-motion-agentic-cli/commit/2802d61f04219c69b578d978c394559dfef4b18b))


### Existing .skmotion files

**No change.** Existing files play as before. No step is needed.

* No change: an animated mesh reads each position once (407e396)
* No change: an animated mesh makes new vertices only when a position changes (2802d61)

## [3.6.2](https://github.com/asifnawaz/skia-motion-agentic-cli/compare/v3.6.1...v3.6.2) (2026-11-25)


### Bug Fixes

* **runtime:** a reused path matches its commands too, and clips of any group are reused ([7314a75](https://github.com/asifnawaz/skia-motion-agentic-cli/commit/7314a7598ae5f4abc2aa0299f7636b3ed7388ed9))


### Performance Improvements

* **runtime:** an animated path builds a new path only when a coordinate changes ([9e60aab](https://github.com/asifnawaz/skia-motion-agentic-cli/commit/9e60aab1b165b02814972ad7765721f6df5033ba))


### Existing .skmotion files

**No change.** Existing files play as before. No step is needed.

* No change: a reused path matches its commands too, and clips of any group are reused (7314a75)
* No change: an animated path builds a new path only when a coordinate changes (9e60aab)

## [3.6.1](https://github.com/asifnawaz/skia-motion-agentic-cli/compare/v3.6.0...v3.6.1) (2026-11-25)


### Bug Fixes

* **runtime:** MotionPicture keeps its memo off shared values and matches props by value ([c40af86](https://github.com/asifnawaz/skia-motion-agentic-cli/commit/c40af8648f4c37c6e63b0e96801ec741dd5bc919))


### Performance Improvements

* **runtime:** MotionPicture records no picture while its clip holds, and hosts can sample a pose once ([359d0ab](https://github.com/asifnawaz/skia-motion-agentic-cli/commit/359d0ab049b41f8e4db083150bbe25f5bb4b5dba))


### Existing .skmotion files

**No change.** Existing files play as before. No step is needed.

* No change: MotionPicture keeps its memo off shared values and matches props by value (c40af86)
* No change: MotionPicture records no picture while its clip holds, and hosts can sample a pose once (359d0ab)

# [3.6.0](https://github.com/asifnawaz/skia-motion-agentic-cli/compare/v3.5.1...v3.6.0) (2026-11-25)


### Bug Fixes

* **format:** the CLI refuses every newer-minor file, and the way forward comes first ([6d9178a](https://github.com/asifnawaz/skia-motion-agentic-cli/commit/6d9178a3123f774da757926d7ec59817e0d14965))


### Features

* **format:** files carry a format minor, newer minors play, and skac asset migrate upgrades files ([552419c](https://github.com/asifnawaz/skia-motion-agentic-cli/commit/552419c467a341f3ec25ca7f068c2ec7ce22bc13))


### Existing .skmotion files

**No change.** Existing files play as before. No step is needed.

* No change: the CLI refuses every newer-minor file, and the way forward comes first (6d9178a)
* No change: files carry a format minor, newer minors play, and skac asset migrate upgrades files (552419c). Existing files stay 1.0; packs are byte-identical to 3.5.1's.

## [3.5.1](https://github.com/asifnawaz/skia-motion-agentic-cli/compare/v3.5.0...v3.5.1) (2026-11-25)


### Bug Fixes

* **runtime:** a frame where nothing drawn changed records no new picture ([148cd34](https://github.com/asifnawaz/skia-motion-agentic-cli/commit/148cd348c9ed36ca704ebfed5abe55375677bfe2))

# [3.5.0](https://github.com/asifnawaz/skia-motion-agentic-cli/compare/v3.4.2...v3.5.0) (2026-11-25)


### Features

* **cli:** skac asset cost reports what each frame of a file costs ([3d787e8](https://github.com/asifnawaz/skia-motion-agentic-cli/commit/3d787e8ba024677674c2720aab8517d2218bbb54))
* **runtime:** preload files so a screen's players are ready on first render ([0507013](https://github.com/asifnawaz/skia-motion-agentic-cli/commit/050701312ccb138aeddc312522de169b0f5d6994))


### Performance Improvements

* **runtime:** a frame reuses each node's paint, rect and vertices ([00f339b](https://github.com/asifnawaz/skia-motion-agentic-cli/commit/00f339b7be70c0ea8befbaf7c88d48f2e52be731))

## [3.4.2](https://github.com/asifnawaz/skia-motion-agentic-cli/compare/v3.4.1...v3.4.2) (2026-11-25)


### Bug Fixes

* **runtime:** bound text narrows without a cast, so strict apps typecheck ([bbd84b7](https://github.com/asifnawaz/skia-motion-agentic-cli/commit/bbd84b766ed03c7e016cab4a501516c1c7cb2cb0))

## [3.4.1](https://github.com/asifnawaz/skia-motion-agentic-cli/compare/v3.4.0...v3.4.1) (2026-11-25)


### Bug Fixes

* **runtime:** a stall delays motion, never eats it ([d996b10](https://github.com/asifnawaz/skia-motion-agentic-cli/commit/d996b10881dc8bad3d99d72c711c06aeaef88403))
* **runtime:** art drawn small samples its mip levels ([d994a36](https://github.com/asifnawaz/skia-motion-agentic-cli/commit/d994a3660606924910be8d0d4f9aa2a28e64e037))
* **runtime:** only 'background' pauses a player, on both platforms ([d006dd4](https://github.com/asifnawaz/skia-motion-agentic-cli/commit/d006dd43919e811d98d1514efd5063277f74e93d))


### Performance Improvements

* **runtime:** cache laid-out text, row ink and image paints ([bb5fc0e](https://github.com/asifnawaz/skia-motion-agentic-cli/commit/bb5fc0e181b65c14c916ddbf119bbf6623ebe8d2))

# [3.4.0](https://github.com/asifnawaz/skia-motion-agentic-cli/compare/v3.3.1...v3.4.0) (2026-11-24)


### Bug Fixes

* **runtime:** a missing font slot draws in the default face, never throws ([d8fbec8](https://github.com/asifnawaz/skia-motion-agentic-cli/commit/d8fbec8d8ecb8105c4d3906b71783c6928a883eb))


### Features

* **asset:** CanvasKit PNG frames ([c73ea77](https://github.com/asifnawaz/skia-motion-agentic-cli/commit/c73ea77505ef8e3d9e867e1c13c46319e2eadca3))
* **asset:** causal-chain check ([79b6ba3](https://github.com/asifnawaz/skia-motion-agentic-cli/commit/79b6ba30cf2b836c001d1957baebcbf168d9b5ee))
* **asset:** landing aim ([27f4734](https://github.com/asifnawaz/skia-motion-agentic-cli/commit/27f4734e4ab5874d472364c24a7b3050fa9f338c))
* **asset:** landings and text-clear checks ([78be856](https://github.com/asifnawaz/skia-motion-agentic-cli/commit/78be856944e4d58092afe9c58a5934d39fc7679c))
* **asset:** text-in-plate check ([83f5b86](https://github.com/asifnawaz/skia-motion-agentic-cli/commit/83f5b86195b91c5231eea903afa5e902cb78e0df))
* **runtime:** rolling counts ([f2f3ede](https://github.com/asifnawaz/skia-motion-agentic-cli/commit/f2f3ede965dfe21bf445a327950c31a0bb2485b6))
* **runtime:** row and plate auto, with the older-Skia fallback ([878959b](https://github.com/asifnawaz/skia-motion-agentic-cli/commit/878959b8bc7e4a93688bac67a7928e3958842b25))

## [3.3.1](https://github.com/asifnawaz/skia-motion-agentic-cli/compare/v3.3.0...v3.3.1) (2026-11-24)


### Bug Fixes

* **docs:** earned moments get a wild register and drawn motion ships as an asset ([40f02ea](https://github.com/asifnawaz/skia-motion-agentic-cli/commit/40f02ea7ba87ea2cdc05000da4517ecfc6e7088d))

# [3.3.0](https://github.com/asifnawaz/skia-motion-agentic-cli/compare/v3.2.0...v3.3.0) (2026-11-19)


### Features

* reuse app fonts in packed motion assets ([2283c7f](https://github.com/asifnawaz/skia-motion-agentic-cli/commit/2283c7f0152c5a51d46cba45b1b517aa2a2ee1f6))

# [3.2.0](https://github.com/asifnawaz/skia-motion-agentic-cli/compare/v3.1.1...v3.2.0) (2026-11-19)


### Features

* add binary .skmotion packs for Skia Canvas ([2bf68ed](https://github.com/asifnawaz/skia-motion-agentic-cli/commit/2bf68edfa273e8434e97daedd64de45380a6b8b9))
* add OpenType features and sampled text layout checks ([d97dbb0](https://github.com/asifnawaz/skia-motion-agentic-cli/commit/d97dbb0adb32525f268cfff3d38067dd0ab7999b))

## [3.1.1](https://github.com/asifnawaz/skia-motion-agentic-cli/compare/v3.1.0...v3.1.1) (2026-11-18)


### Bug Fixes

* preserve smooth asset playback and guide upgrades ([86e9421](https://github.com/asifnawaz/skia-motion-agentic-cli/commit/86e9421ae0464e15f5165783c6fc316d880724be))

# [3.1.0](https://github.com/asifnawaz/skia-motion-agentic-cli/compare/v3.0.0...v3.1.0) (2026-11-18)


### Features

* add interactive motion previews and native asset bindings ([9040642](https://github.com/asifnawaz/skia-motion-agentic-cli/commit/904064252a133ffb26ebe7ad8333c7331d333744))

# [3.0.0](https://github.com/asifnawaz/skia-motion-agentic-cli/compare/v2.1.0...v3.0.0) (2026-11-18)


### Features

* ship a standalone React Native and Expo runtime ([c365786](https://github.com/asifnawaz/skia-motion-agentic-cli/commit/c36578626ee4018333ca7bbc2d9697eab391b7a1))


### BREAKING CHANGES

* New machine exports import
`skia-motion-runtime/machine`. Install the matching app runtime release
before regenerating machine components. Existing `.skmotion` files
work with the standalone player.

# [2.1.0](https://github.com/asifnawaz/skia-motion-agentic-cli/compare/v2.0.0...v2.1.0) (2026-11-18)


### Features

* animate painted character meshes and pins in motion assets ([a9862af](https://github.com/asifnawaz/skia-motion-agentic-cli/commit/a9862af9782c5bc54493388d01e481563559218b))

# [2.0.0](https://github.com/asifnawaz/skia-motion-agentic-cli/compare/v1.3.0...v2.0.0) (2026-11-18)


### Features

* ship single-file Skia Motion assets for React Native and Expo ([1136d7b](https://github.com/asifnawaz/skia-motion-agentic-cli/commit/1136d7b05dd9f4fc6829ffe381260fd7458568ce))


### BREAKING CHANGES

* Mobile playback and generated app components require
`react-native-skia` 3.0.0 or later. Upgrade Skia in the host app, rebuild
the native app or Expo development client, and regenerate existing
components with `skac <Name> --export <dir>`. Pin Skia Motion to `1.3.0`
if the app still needs Skia v2. Offline Remotion renders keep using
the CLI's pinned renderer.

# [1.3.0](https://github.com/asifnawaz/skia-motion-agentic-cli/compare/v1.2.0...v1.3.0) (2026-11-18)


### Features

* interface motion, a one-file --export behind a draft gate, and project libs ([89c8c62](https://github.com/asifnawaz/skia-motion-agentic-cli/commit/89c8c62b066af0e0ff4464650782447203436fe8))
* state machines for interface motion (M1), exported as one Name.tsx that imports the runtime ([ba7be25](https://github.com/asifnawaz/skia-motion-agentic-cli/commit/ba7be2538b5cc52693093456b1cf56813f1ef124))

# [1.2.0](https://github.com/asifnawaz/skia-motion-agentic-cli/compare/v1.1.2...v1.2.0) (2026-11-13)


### Features

* skac <Name> --export writes the checked rig and draw into an app ([374ffe1](https://github.com/asifnawaz/skia-motion-agentic-cli/commit/374ffe12a173e7f113a0bb5cd902107584240d4a))

## [1.1.2](https://github.com/asifnawaz/skia-motion-agentic-cli/compare/v1.1.1...v1.1.2) (2026-11-13)


### Bug Fixes

* **skill:** agents find the skill for app motion and read the docs first ([96b6977](https://github.com/asifnawaz/skia-motion-agentic-cli/commit/96b69774729fa03c8834216e7a12d3bb2ad190d3))

## [1.1.1](https://github.com/asifnawaz/skia-motion-agentic-cli/compare/v1.1.0...v1.1.1) (2026-11-13)


### Bug Fixes

* skac --version prints the version ([3d0c881](https://github.com/asifnawaz/skia-motion-agentic-cli/commit/3d0c881a23eeb8af39031e8cba0bb9de51ede31e))

# [1.1.0](https://github.com/asifnawaz/skia-motion-agentic-cli/compare/v1.0.0...v1.1.0) (2026-11-13)


### Features

* --probe-box, and one answer from --check, --stats and --probe ([bc459f1](https://github.com/asifnawaz/skia-motion-agentic-cli/commit/bc459f1a48e959003d3afa095c8bfc313a2eef02))

# 1.0.0 (2026-11-13)


### Features

* skac, a JSON-only motion CLI for agents ([2bcadac](https://github.com/asifnawaz/skia-motion-agentic-cli/commit/2bcadac95918125e33f65c0c482e1dff21cf7f48))
