# Correo del cielo in a browser

See the [game guide](../README.md) for all eight maps, controls, seating and saves.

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

Open [localhost:18996](http://localhost:18996/) in desktop Chrome with hardware acceleration. WebGPU needs a secure context. Loopback qualifies. The server binds to 127.0.0.1 and serves only files in `build/web`. It never exposes the source artwork. To stage changes separately while the game is live, run `WEB_ROOT=build/trial just web` and point `WEB_PORT` at the local staging server for `just web-shots`. The server caches images and fonts privately for five minutes.

On desktop the canvas follows the window and display scale up to five million pixels to bound the multisampled render targets. Both 1920 × 1080 and 3440 × 1440 fit at native resolution. Larger windows retain their aspect ratio at a lower internal scale. If WebGPU loses a device, the browser rebuilds the current landscape and page from the running session. Hidden tabs and art loading pause the clock.

Browser saves use the local storage key `correo-del-cielo.v1` for eight progress records and the story. A first run can read the original `correo-del-cielo.islas.v1` without changing it. The origin and browser profile identify a save. Paths and release names have no effect.

## Phones

The [phone controls](../README.md#on-a-phone) support one touch player alongside a controller. Touch targets are at least 48 CSS pixels. Body text starts at 16 CSS pixels. The phone camera follows both carriers more closely and pulls back when the rope stretches or a launch sends one ahead.

[Safari 26](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/) added WebGPU. [Chrome 121](https://developer.chrome.com/blog/new-in-webgpu-121) enabled it on Android 12 and later with supported Qualcomm and Arm GPUs. The browser still has to return an adapter. Phones with a touch screen and a short side of at most 600 CSS pixels use up to 1.5× density and 900,000 pixels, one sample, a 1024² shadow map, 512² and 256² WebP layers and a 1536-pixel harbour. Geometry keeps all triangles. With `Float16Array`, each vertex takes 24 bytes. Indices use 16 bits when every mesh fits.

The [WebGPU limits](https://www.w3.org/TR/webgpu/#limits) describe individual resources. They give no total memory allowance. Both [iOS](https://developer.apple.com/documentation/xcode/reducing-your-app-s-memory-use) and [Android](https://developer.android.com/topic/performance/issues/lmk) can end processes under memory pressure. Check long sessions on the target device.

The [Gamepad API](https://www.w3.org/TR/gamepad/) depends on what [WebKit](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/platform/gamepad/cocoa/GameControllerGamepad.mm) and [Chrome on Android](https://chromium.googlesource.com/chromium/src/+/main/device/gamepad/android/java/src/org/chromium/device/gamepad/GamepadMappings.java) expose. A joined pair needs separate stick and rail reports to take two seats.

On Android the full screen option requests [landscape lock](https://www.w3.org/TR/screen-orientation/). [Full screen on iPhone](https://bugs.webkit.org/show_bug.cgi?id=328773) is limited to video. Whenever the browser stays in portrait the whole game turns sideways, including swipes and safe areas. Browser bars resize the view without restarting play. The game leaves the system’s [screen timeout](https://developer.chrome.com/docs/capabilities/web-apis/wake-lock) alone. System gestures near the edges can still interrupt touches.

### Private test before release

With both devices on the same tailnet, check `tailscale serve status` first. Leave any existing listener alone. If port 8443 is free and the tailnet already allows HTTPS, run these two commands in separate terminals after `just pages`.

```sh
python3 -m http.server 18998 --bind 127.0.0.1 --directory build/pages
tailscale serve --https=8443 http://127.0.0.1:18998
```

Open the printed HTTPS address on the phone. [Serve](https://tailscale.com/docs/reference/tailscale-cli/serve) exposes the build to permitted tailnet clients until you press Ctrl+C in both terminals. Avoid Funnel. [Certificate transparency](https://tailscale.com/docs/how-to/set-up-https-certificates) can disclose the machine and tailnet DNS names publicly. This origin has its own browser save.

## Static site and GitHub Pages

On a clean checkout run `blood pkg fetch` to verify the two dependencies in `package.lock`, then `just pages`. Only `build/pages/` goes to the host. A fresh build excludes local reports and Brotli sidecars. The static server needs the normal JavaScript and WebAssembly MIME types for `.mjs` and `.wasm`. The game uses a single Wasm memory without threads or SharedArrayBuffer, so it needs no cross-origin isolation headers.

Relative URLs work at a domain root or under a directory. The share card defaults to `https://mariomka.github.io/games/`. For a different public address set `SITE_URL` to the final HTTPS directory with a trailing slash when running `just pages`. The entry page puts every asset under one content hash. A stale page retries once if its entry module has expired. Saved games stay on the same origin across releases. The Blood runtime licence, third-party notices and Unicode licence ship alongside both font licences in the release’s `fonts/` directory.

To preview under a subpath, copy the output to an empty directory as `games/`, serve its parent with `python3 -m http.server 18998 --bind 127.0.0.1 --directory PATH_TO_PARENT` and open [localhost:18998/games/](http://localhost:18998/games/). The separate local report server requires `REPORT_ADDRESS` set to this Mac’s Tailscale IPv4 before `just serve-report`.

To publish **only after approval**, merge the tested commit into `main` and push it. Set **Settings → Pages → Build and deployment → Source** to **GitHub Actions**. In **Actions → Publish games → Run workflow**, select **main** and run it. The [manual workflow](../../.github/workflows/pages.yml) builds on Ubuntu x64 with read-only repository access. A run from another branch only builds and keeps the site as an artifact for three days. Only the separate deployment job can publish. Pushes and pull requests never start it. Check the URL in the deployment summary and play through a checkpoint.

GitHub [limits a published site](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) to 1 GB, with a soft 100 GB monthly bandwidth limit and a ten-minute deployment timeout. The custom Actions workflow is exempt from the ten-builds-per-hour soft limit. The build prints the uncompressed site size.

### Controller layouts

Chrome exposes [standard gamepads](https://www.w3.org/TR/gamepad/#remapping) after a button press with the tab focused. Face symbols follow the active controller family. Reconnecting the same model in the same browser slot restores the seat. If the slot changes, press jump to rejoin. Identical models have no hardware serial in the Gamepad API.

On the Microntek USB Joystick (`0079:0006`), bottom, right, top and left correspond to indices `2 1 0 3`. Chromium's [Mac mapper](https://github.com/chromium/chromium/blob/159.0.8154.113/device/gamepad/gamepad_standard_mappings_mac.mm#L333-L342) converts the hat and sticks but leaves the [clockwise face buttons](https://github.com/libretro/retroarch-joypad-autoconfig/blob/master/udev/Microntek%20%20%20%20%20%20%20%20%20%20%20%20%20%20USB%20Joystick%20%20%20%20%20%20%20%20%20%20.cfg) in device order despite `mapping: "standard"`. The host draws the positions and corrects this product name and ID with 16 buttons and four axes, or the raw 12-button, ten-axis HID layout with its hat on axis 9. [Other devices share this ID](https://github.com/mdqinc/SDL_GameControllerDB/issues/202). Unknown raw layouts cannot claim a seat.

### Separate Joy-Con in Chrome

Chromium [rotates a single Joy-Con](https://github.com/chromium/chromium/blob/main/device/gamepad/nintendo_controller.cc#L618-L794) for sideways use. Its [Mac mapping](https://github.com/chromium/chromium/blob/main/device/gamepad/gamepad_standard_mappings_mac.mm#L893-L905) exposes a Bluetooth pair as one virtual device with four axes and [22 buttons](https://github.com/chromium/chromium/blob/main/device/gamepad/gamepad_standard_mappings.cc#L101-L121). The host separates the two sticks and button sets and gives each a Blood Joy-Con identity. Chrome already calibrates the sticks. A docked USB grip without the four extra rail buttons remains one standard pad. The extra buttons are a Chromium convention beyond the W3C standard. This path needs no WebHID grant.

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
just play --map winter --visit 100 --shots build/compare/mac --size 1920x1080 --mute
just web-shots build/compare/chrome winter 100
```

`just test-web` runs the compiled module in V8. It checks two tours of all eight maps, storage migration, the title, seating, options, pause, audio samples and delivery by the pair and both solo characters. `just web-shots` launches a separate headless Chrome with a disposable profile and a private DevTools pipe. Set `CHROME` to the executable if needed. The test advances Blood at 60 display steps per second and submits only the frames selected by `sky-post/shots.blood`. Use the live game to measure performance.

## What crosses the boundary

- `game.blood` keeps a session in a Blood-owned box between `sky_start`, `sky_tick`, `sky_present` and `sky_close`. The host supplies the existing `engine_host_*` imports. The game still decides who moves, when a letter appears, where clicks count, what the companion does, what goes into a save and how to mix the next audio samples.
- `main.mjs` advances the session from animation callbacks. The same 120 Hz fixed clock consumes elapsed seconds. Hidden tabs stop advancing and resume with a fresh timestamp. At most two frames are in flight. No worker, shared memory, filesystem or Wasm threads are required.
- `engine/web/tools/layout.mjs` reads the assertions in the Blood-generated `engine/mac/types.h` and the material numbers in `engine/render.blood`. Run `just types` after changing those structs. The browser copies geometry when the chapter changes and writes the frame constants and moving instances each frame.
- The [Blood shader package](https://github.com/anomalyco/blood/tree/v0.0.22/pkg/shader) starts with WGSL. The native shader is Metal source in a Blood string. `engine/web/tools/shader.mjs` extracts the shared arithmetic for noise, snow, ice, bare rock, woven bridges, underwater light and the aurora. It translates only the small subset used by those helpers. Bindings, entry points and effects specific to each API stay separate. Both the build and `just test-web` reject changes to the native shader until the WebGPU code has been compared and the leading digest in `engine/web/scene.wgsl` updated. The build checks material numbers against `engine/render.blood` as well. Desktop uses standard 4× MSAA, a 4096² shadow map and RGBA16Float glow buffers.
- WebGPU's [core limits](https://www.w3.org/TR/webgpu/#limits) include 16 sampled textures per stage and 256 layers per array. Two mipmapped arrays hold the active map’s large and small paintings. Layer zero is transparent in each. Storm uses one additional 2D texture for its panoramic harbour. Canvas 2D loads visible page images on demand. Stamps serve both paths. A map change releases the previous meshes, arrays and page bitmaps. No optional adapter features are requested.
- `pictures.mjs` assigns scene paintings per map. Keep the first seven slots together for the terrain and building shaders. `art.mjs` writes WebP copies only under `build/web/art`. It keeps the 4096 × 1365 harbour intact for the distant cranes and caps the longest side at 1024 for other world paintings and 1536 for pages, using quality 88 and 92 respectively, method 5, sharp YUV and alpha quality 100. Icons and keyboard diagrams use lossless WebP. The renderer resamples scene images into their square layers and uses the original normalised coordinates.

## Type and symbols

The two WOFF2 files are self-hosted Latin subsets, unchanged from the listed archives. Both carry the SIL Open Font License 1.1. No Apple font or SF Symbol files are included.

| File | Source | Licence |
| --- | --- | --- |
| `fonts/nunito.woff2` | [@fontsource-variable/nunito 6.0.0](https://www.npmjs.com/package/@fontsource-variable/nunito/v/6.0.0), `nunito-latin-wght-normal.woff2` for the rounded interface | [Nunito OFL](fonts/nunito-OFL.txt) |
| `fonts/kalam.woff2` | [@fontsource/kalam 6.0.0](https://www.npmjs.com/package/@fontsource/kalam/v/6.0.0), `kalam-latin-700-normal.woff2` for handwriting | [Kalam OFL](fonts/kalam-OFL.txt) |

The host draws arrows, Shift, keycaps, controller symbols and volume dots with Canvas paths. It writes “Cmd” for the Command key. The logo, illustrations, menu icons and keyboard diagrams are the game's original artwork.
