# Historical source narrow allowlist (local evaluation only)

Compared against origin/main b6d31b8; none of these five exact branch tips is an ancestor of an observed remote-tracking origin ref or a git-cherry-equivalent whole commit. Do not declare them merged. Compare by feature:

- dec3520 (feat/asset-replay-scenarios). Original CLI scenario replay and comparator absent from main. Six-file archival diff only. Not a runtime performance fix. If revived, port to the latest CLI options, review trusted baseline-CLI invocation and test first.
- 7e0c023 (perf/asset-text-layout). Older approach based on a second reaction plus one-layout shared state, superseded by bb5fc0e draw-thread paragraph cache, tested on main in test/unit/worklets.test.js:339-341. Four-file historical diff, especially test/unit/mobile-layout.test.js:142-185 for a 600-frame two-width RTL, multi-player and host-driven clip regression. Do not double-cache.
- d366c8e (fix/runtime-npm-readme). README copy and installed package check match public 2283c7f, now scripts/pack-runtime.js:33 and test/unit/runtime-package.test.js:36-37. Use main; old UTF-8-only loading guidance is obsolete.
- 16e0d77 (feat/text-layout-qa). SKMO and OpenType features in 2bf68ed and d97dbb0 with stronger payload dedup; CRLF test on main test/unit/asset.test.js:118. README in 2283c7f. Use main.
- 8cecea2 (agent/skac-explainer-verification). 22/48 touched blobs in public main history. f42d899 retains exact repeat, words, ink, bounds logic and broader gradients and timeline. docs/motion/reel-lighting.md renamed lighting.md with title change only. Use main.

Each archival patch applies independently to 6225de879d751b2b2ab333a9d7caa298aa582969, NOT current main. Reapplication verified exact Git object identifiers for all changed paths, see reconstructed.txt. No install or execution needed. Keep labelled historical source separate from runtime. No worktree removals, branch deletion or remote operations in this review.
