# Correo del cielo in a browser

This branch plays the islands from the title through the sixth letter and delivery. Two people can share a keyboard. For one person, the other carrier is the usual companion. Delivery returns to the title. The other seven maps and controller input are outside this experiment.

## Build and play

Start at the repository root with the pinned Blood toolchain. The build used the following installed tools on Apple Silicon.

| Tool | Purpose |
| --- | --- |
| Blood 0.0.22, Apple Clang 21.0.0 | Compile the same game and engine for [wasm32-unknown](https://github.com/anomalyco/blood/blob/v0.0.22/docs/targets.md). |
| wasm-ld 21.1.8 | Link the freestanding module. The recipe checks `BLOOD_WASM_LD`, then PATH, then the linker shipped with the installed Rust 1.94.0 toolchain. |
| Node 24.22.3 | Generate layouts, compress with Brotli, serve locally and run the checks. No npm install. |
| cwebp 1.6.0 | Encode the browser copies of the artwork. |
| just 1.59.0 | Run the recipes from this workspace. |

```sh
just web
just serve-web
```

Open [localhost:18996](http://localhost:18996/) in desktop Chrome with hardware acceleration. WebGPU needs a secure context. Loopback qualifies. The server binds to 127.0.0.1 and serves only files in `build/web`. It never exposes the source artwork. Rebuild with `just web` after edits. The server caches images and fonts privately for five minutes.

The canvas follows the window and display scale up to five million pixels to bound the multisampled render targets. Both 1920 × 1080 and 3440 × 1440 fit at native resolution. Larger windows retain their aspect ratio at a lower internal scale. A lost WebGPU device requires a reload.

1. Choose **Partida nueva** with Space or click. On **¿Quién juega?**, press Space and Return to claim the keyboard halves. The first takes Pía. Wait for the countdown or press jump again.
2. Hold Space or Return to skip the story once it starts. WASD and arrows move the carriers. Space and Return jump or reel. Hold the corresponding Shift key to brace. Brace and reel together to pull the other carrier up.
3. For one player choose **Jugar solo**, a carrier and one keyboard half. E calls the companion and Q swaps carriers. Touching the second keyboard half brings in a guest.
4. Esc pauses. F requests full screen if the browser allows it. The **Opciones** page includes the frame counter. The browser may reserve Esc or keyboard shortcuts in full screen.
5. The first key press or click unlocks sound. Progress, collected items, the intro flag and settings use the browser's local storage under `correo-del-cielo.islas.v1`. Reopen the same origin and profile to continue after reaching a checkpoint. Clearing site data removes that save. The Mac save is separate.

[Watch two carriers](http://localhost:18996/?demo), [Pía with the companion](http://localhost:18996/?demo=pia) or [Olmo with the companion](http://localhost:18996/?demo=olmo). These runs leave storage alone.

## Check a change

```sh
just test-web
just web
just serve-web
```

In a second terminal, with the server running, capture the same 14 moments on each host. Each command finishes before the next starts. Choose empty directories.

```sh
mkdir -p build/compare/mac build/compare/chrome
just play --shots build/compare/mac --size 1920x1080 --mute
just web-shots build/compare/chrome
```

`just test-web` runs the compiled module in V8. It checks the title, seating, options, saving, pause, audio samples and delivery by the pair and both solo characters. `just web-shots` launches a separate headless Chrome with a disposable profile and a private DevTools pipe. Set `CHROME` to the executable if needed. The test advances Blood at 60 display steps per second and submits only the frames selected by `sky-post/shots.blood`. Use the live game to measure performance.

## What crosses the boundary

- `game.blood` keeps a session in a Blood-owned box between `sky_start`, `sky_tick` and `sky_close`. The host supplies the existing `engine_host_*` imports. The game still decides who moves, when a letter appears, where clicks count, what the companion does, what goes into a save and how to mix the next audio samples.
- `main.mjs` advances the session from animation callbacks. The same 120 Hz fixed clock consumes elapsed seconds. Hidden tabs stop advancing and resume with a fresh timestamp. At most two frames are in flight. No worker, shared memory, filesystem or Wasm threads are required.
- `layout.mjs` reads the assertions in the Blood-generated `engine/mac/types.h` and the material numbers in `engine/render.blood`. Run `just types` after changing those structs. The browser copies geometry once and writes the frame constants and moving instances each frame.
- The [Blood shader package](https://github.com/anomalyco/blood/tree/v0.0.22/pkg/shader) starts with WGSL. The native shader is Metal source in a Blood string. Its island passes are translated by hand in `engine/web/*.wgsl`. Keep both implementations aligned when changing a shared material. The port uses standard 4× MSAA, a 4096² shadow map and RGBA16Float glow buffers.
- WebGPU's [core limits](https://www.w3.org/TR/webgpu/#limits) include 16 sampled textures per stage and 256 layers per array. Two mipmapped arrays hold the 16 large and 25 small scene paintings. Layer zero is transparent in each. The 31 page images stay in Canvas 2D and stamps serve both paths. No optional adapter features are requested.
- `pictures.mjs` lists the island files. Keep the first seven slots together for the terrain and building shaders. `art.mjs` writes WebP copies only under `build/web/art`. It caps the longest side at 1024 for the world and 1536 for pages, using quality 88 and 92 respectively, method 5, sharp YUV and alpha quality 100. Icons and keyboard diagrams use lossless WebP. The renderer resamples scene images into their square layers and uses the original normalised coordinates.

## Type and symbols

The two WOFF2 files are self-hosted Latin subsets, unchanged from the listed archives. Both carry the SIL Open Font License 1.1. No Apple font or SF Symbol files are included.

| File | Source | Licence |
| --- | --- | --- |
| `fonts/nunito.woff2` | [@fontsource-variable/nunito 6.0.0](https://www.npmjs.com/package/@fontsource-variable/nunito/v/6.0.0), `nunito-latin-wght-normal.woff2` for the rounded interface | [Nunito OFL](fonts/nunito-OFL.txt) |
| `fonts/kalam.woff2` | [@fontsource/kalam 6.0.0](https://www.npmjs.com/package/@fontsource/kalam/v/6.0.0), `kalam-latin-700-normal.woff2` for handwriting | [Kalam OFL](fonts/kalam-OFL.txt) |

The host draws arrows, Shift, keycaps and volume dots with Canvas paths. It writes “Cmd” for the Command key. The logo, illustrations, menu icons and keyboard diagrams are the game's original artwork.
