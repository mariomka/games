# games

A Blood workspace. Each game gets its own top-level folder and depends on `engine`. No third-party engines or frameworks.

Use `sky-post` as the folder, package and code name (`sky_post` in Blood identifiers). Players see **Correo del cielo**. The English name may appear once beside that title in the game's English README.

See [sky-post/AGENTS.md](sky-post/AGENTS.md) for the game, its recipes and its checks. `tryouts` has four small throwaway games for a young child: see [tryouts/AGENTS.md](tryouts/AGENTS.md).

## Commands

| Command | Does |
|---|---|
| `just check` | Type and ownership check |
| `just lint` | Blood lint, plus clang-format on the shim |
| `just fmt` | Whitespace only for `.blood`: Blood has no formatter yet |
| `just test engine/physics_tests.blood` | One test file. No argument runs all |
| `just build` | Build all native programs in `build/` |
| `just sandbox --demo` | Engine test: scripted play: red through GameController, blue through key events |
| `just sandbox --shots DIR` | Demo that saves five PNGs to `DIR` and quits. `DIR` must exist |
| `just sandbox --frames 300` | Quits after 300 frames and prints frame times. Add `--crowd 10000` for load |
| `just sandbox --pads` | Prints what each controller sends whenever it changes: the stick in tenths and what each button does |
| `just tryouts` | Four small games for a young child, behind one page of pictures |
| `just types` | Regenerates `engine/mac/types.h` |
| `just pages` | Build the public site in `build/pages/` without deploying |
| `just test-pages` | Check the home page of the site in every language |
| `just serve-web` | Serve `build/web/` on loopback |

## Rules

- Work directly on `main` and push after each green commit. No branches, no PRs, never force-push.
- `engine/mac/host.m` supplies the native host. `engine/web/` supplies browser rendering, input, sound and storage. Hosts open the display, draw buffers and read devices. Game decisions belong in Blood.
- C and Metal struct layouts come from the Blood structs. After changing one that crosses over, run `just types`; a test fails if you forget.
- `physics`, `camera`, `input`, `clock`, `mesh` and a game's world are pure, so test them without a window.
- `engine/joy_con.blood` turns each Joy-Con, held sideways, into one more `Pad`, learns where its stick rests and names its real buttons. macOS joins a pair into one controller without SL and SR, so `host.m` reads each as a HID device and leaves out the joined one. The main loop calls `Rests.join` right after `Host.poll`. Hints ask `joy_con.button` for a name, so write them with `@a` and the rest, never with a symbol. In a `--drive` script, `joy left 524288` pretends one.
- Physics runs at a fixed 120 Hz. Never pass it the frame time.
- Load paintings for the world with `Host.load_image` and those only drawn on pages with `Host.load_page`.

## Blood

The version is pinned in `workspace.blood`. It is pre-alpha with no backward compatibility, so upgrade on purpose: `blood toolchain use X.Y.Z`, `blood pkg update`, then every check.

Read `blood guide` (`ffi`, `effects`, `traps`) before writing Blood. Array literals in a `for` need a typed first element (`[0.5f32, 1.0]`).
