# games

A Blood workspace. Each game gets its own top-level folder and depends on `engine`. No third-party engines or frameworks.

## Commands

| Command | Does |
|---|---|
| `just check` | Type and ownership check |
| `just lint` | Blood lint, plus clang-format on the shim |
| `just fmt` | Whitespace only for `.blood`: Blood has no formatter yet |
| `just test engine/physics_tests.blood` | One test file. No argument runs all |
| `just build` | Release builds in `build/` |
| `just play` | The game, `sky-post`. `--demo` lets the bot play, `--mute` silences it |
| `just play --shots DIR` | Bot run that saves seven PNGs to `DIR` and quits. `DIR` must exist |
| `just play --frames 1800 --demo` | Prints frame times and where the slowest frame went |
| `just sandbox --demo` | Engine test: scripted play: red through GameController, blue through key events |
| `just sandbox --shots DIR` | Demo that saves five PNGs to `DIR` and quits. `DIR` must exist |
| `just sandbox --frames 300` | Quits after 300 frames and prints frame times. Add `--crowd 10000` for load |
| `just types` | Regenerates `engine/mac/types.h` |

## Rules

- Work directly on `main` and push after each green commit. No branches, no PRs, never force-push.
- `engine/mac/host.m` is the only non-Blood code. It opens the window, draws buffers and reads devices. Decisions belong in Blood.
- C and Metal struct layouts come from the Blood structs. After changing one that crosses over, run `just types`; a test fails if you forget.
- `physics`, `camera`, `input`, `clock`, `mesh` and a game's world are pure, so test them without a window.
- Physics runs at a fixed 120 Hz. Never pass it the frame time.
- Check visual changes with `just play --shots DIR` and look at the images.
- In `sky-post`, every number that shapes the rope's feel is in `tuning.blood`. `bends.blood` decides where the rope bends over edges, `rope.blood` how it pulls and is drawn.
- In `sky-post`, the bot proves the island can be finished and `swing_tests` that clumsy players can swing. After changing the rope, the carriers or the level, run both.

## Blood

The version is pinned in `workspace.blood`. It is pre-alpha with no backward compatibility, so upgrade on purpose: `blood toolchain use X.Y.Z`, `blood pkg update`, then every check.

Read `blood guide` (`ffi`, `effects`, `traps`) before writing Blood. Array literals in a `for` need a typed first element (`[0.5f32, 1.0]`).
