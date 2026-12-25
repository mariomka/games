# games

A Blood workspace. Each game gets its own top-level folder and depends on `engine`. No third-party engines or frameworks.

## Commands

| Command | Does |
|---|---|
| `just check` | Type and ownership check |
| `just lint` | Blood lint, plus clang-format on the shim |
| `just fmt` | Whitespace only for `.blood`: Blood has no formatter yet |
| `just test engine/physics_tests.blood` | One test file. No argument runs all |
| `just build` | Release build in `build/sandbox` |
| `just run --demo` | Scripted play: red through GameController, blue through key events |
| `just run --shots DIR` | Demo that saves five PNGs to `DIR` and quits. `DIR` must exist |
| `just run --frames 300` | Quits after 300 frames and prints frame times. Add `--crowd 10000` for load |
| `just types` | Regenerates `engine/mac/types.h` |

## Rules

- Work directly on `main` and push after each green commit. No branches, no PRs, never force-push.
- `engine/mac/host.m` is the only non-Blood code. It opens the window, draws buffers and reads devices. Decisions belong in Blood.
- C and Metal struct layouts come from the Blood structs. After changing one that crosses over, run `just types`; a test fails if you forget.
- `physics`, `camera`, `input`, `clock`, `mesh` and a game's world are pure, so test them without a window.
- Physics runs at a fixed 120 Hz. Never pass it the frame time.
- Check visual changes with `just run --shots DIR` and look at the images.

## Blood

The version is pinned in `workspace.blood`. It is pre-alpha with no backward compatibility, so upgrade on purpose: `blood toolchain use X.Y.Z`, `blood pkg update`, then every check.

Read `blood guide` (`ffi`, `effects`, `traps`) before writing Blood. Array literals in a `for` need a typed first element (`[0.5f32, 1.0]`).
