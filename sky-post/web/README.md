# Correo del cielo in a browser

See the [game guide](../README.md) for all twelve maps, controls, seating and saves.

## Build and play

Use the [shared web toolchain](../../engine/web/README.md) and run these commands from the repository root.

```sh
just web
just serve-web
```

Open [localhost:18996](http://localhost:18996/) in desktop Chrome with hardware acceleration. WebGPU needs a secure context. Loopback qualifies. The server binds to 127.0.0.1 and serves only files in `build/web`. It never exposes the source artwork. To stage changes separately while the game is live, run `WEB_ROOT=build/trial just web` and point `WEB_PORT` at the local staging server for `just web-shots`. The server caches images and fonts privately for five minutes.

On desktop the canvas follows the window and display scale up to five million pixels to bound the multisampled render targets. Both 1920 × 1080 and 3440 × 1440 fit at native resolution. Larger windows retain their aspect ratio at a lower internal scale. If WebGPU loses a device, the browser rebuilds the current landscape and page from the running session. Hidden tabs and art loading pause the clock.

Browser saves use the local storage key `correo-del-cielo.v1` for twelve progress records and the story. A record from before the third season has eight, and keeps them all.

## Phones and tablets

The [phone controls](../README.md#on-a-phone) support one touch player alongside a controller. Tablets with touch as their main pointer get the same controls and keep desktop rendering quality. Touch targets are at least 48 CSS pixels. Body text starts at 16 CSS pixels. The phone camera follows both carriers more closely and pulls back when the rope stretches or a launch sends one ahead.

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

Open the printed HTTPS address on the phone and tap **Correo del cielo**. [Serve](https://tailscale.com/docs/reference/tailscale-cli/serve) exposes the build to permitted tailnet clients until you press Ctrl+C in both terminals. Avoid Funnel. [Certificate transparency](https://tailscale.com/docs/how-to/set-up-https-certificates) can disclose the machine and tailnet DNS names publicly. This origin has its own browser save.

## Static site

See the [site build and release steps](../../engine/web/README.md#games-site). `just pages` places the game in `build/pages/sky-post/` with its icon and share preview. `just serve-web` still opens the game directly at the local root.

## Controller layouts

Chrome exposes [standard gamepads](https://www.w3.org/TR/gamepad/#remapping) after a button press with the tab focused. Face symbols follow the active controller family. When two pads label the same face button differently, the game shows its position. Reconnecting the same model in the same browser slot restores the seat. If the slot changes, press jump to rejoin. Identical models have no hardware serial in the Gamepad API.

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

`just test-web` runs the compiled module in V8. It checks six tours of every map, the story from one map to the next, saving, the title, seating, options, pause, audio samples and delivery by the pair and both solo characters. Then it breaks the workers, the downloads and the GPU one by one and checks that the next map arrives or the game says why not. `just web-faults` rebuilds the page with `just web` and runs the faults in Chrome. To test an existing bundle without rebuilding it, run `WEB_ROOT=build/trial node sky-post/web/faults-page.mjs`.

`just web-shots` launches a separate headless Chrome with a disposable profile and a private DevTools pipe. Set `CHROME` to the executable if needed. The test advances Blood at 60 display steps per second and submits only the frames selected by `sky-post/shots.blood`. Use the live game to measure performance.

`just web-scenes build/scenes.json` plays the live page through the end of every map, its scenes, the map selector, the letters and the album, and prints the slowest frame of each. Run it with nothing else busy on the machine. `--phone` uses the size of a Pixel 10 Pro with the processor slowed down four times. `--only winter` measures one map and `--only pages` the menus. `--memory` samples the memory of Chrome's processes and `--trace` saves a trace: neither gives fair frame times.

## What crosses the boundary

- `game.blood` keeps a session in a Blood-owned box between `sky_start`, `sky_tick`, `sky_present` and `sky_close`. The host supplies the existing `engine_host_*` imports. The game still decides who moves, when a letter appears, where clicks count, what the companion does, what goes into a save and how to mix the next audio samples.
- `build.mjs` puts the texts of the page, from `sky-post/languages/`, into `index.html` with `speak.js`. That script picks the language before anything else arrives, by the rule of [`engine/web/language.js`](../../engine/web/language.js), which the list of games shares. The game gets the same list of preferences for Automatic. From the first frame on the game decides, and says so through `sky_speak`. Without scripts the page and its share preview are in Spanish.
- `main.mjs` advances the session from animation callbacks. The same 120 Hz fixed clock consumes elapsed seconds. Hidden tabs stop advancing and resume with a fresh timestamp. At most two frames are in flight. No shared memory, filesystem or Wasm threads are required.
- `engine/web/tools/layout.mjs` reads the assertions in the Blood-generated `engine/mac/types.h` and the material numbers in `engine/render.blood`. Run `just types` after changing those structs. The browser copies geometry when it builds a map and writes the frame constants and moving instances each frame.
- A map is built beside the game, so no frame waits for it. `Session.map_ahead` says which map comes next from the delivery on. `assets.mjs` starts a worker with `workshop.mjs`, which runs `sky_build` in an instance of its own and sends back the geometry in pieces of 1 MB and the Blood `Chapter` as words (`engine.wire`). The page hands the GPU one piece or one painting per frame. `sky_adopt` brings the `Chapter` into the game, and the first frame of the new map swaps both. Until then each frame reads a few bytes of every buffer and texture that waits, because the system would otherwise put them out of reach of the GPU and the first frame would stall. The old map goes one resource per frame. The worker ends as soon as the map is built and its memory goes with it. Another worker decodes every painting and page picture.
- The map selector cannot know the next map. The last picture stays behind the menu until the new map is ready. A scene or a game that gets there early waits without advancing, and the sound goes on.
- No wait on the way to a map lasts forever. The game asks for its map in every frame, and every frame looks at how far the work has got and pushes it on. Nothing waits for a signal that could get lost. Ages count seconds of running game, so a hidden tab does not grow old. An answer for a map nobody wants any more is closed.

  | What it waits for | If it does not come |
  |---|---|
  | Worker that builds the map | At once after an error, or after 4 s, the page builds it. That costs a long frame |
  | Worker that decodes pictures | The page decodes it, after the same time. It goes back to the worker once that answers |
  | Download | Another try, side by side after 4 s or 1 s after a failure, with any copy the browser kept |
  | Picture of a page of text | After 2 s the page shows without it, and gets it later |
  | GPU that finishes its frames | After 5 s it is replaced by a new one, like one that was lost or ran out of memory |
  | New GPU | Three tries of 6 s. From then on, if two maps were in memory, only one at a time |
  | Anything else | After 20 s without progress towards the map, or 25 s without startup progress or a frame, the player gets a message and a button to load the page again. New Wasm bytes count as progress. The game is saved in the frame where anything changes |

  After 1.5 s a line at the bottom says that the map is on its way. It stays hidden while a menu is open.
- The [Blood shader package](https://github.com/anomalyco/blood/tree/v0.0.22/pkg/shader) starts with WGSL. The native shader is Metal source in a Blood string. `engine/web/tools/shader.mjs` extracts the shared arithmetic for noise, snow, ice, bare rock, woven bridges, underwater light and the aurora. It translates only the small subset used by those helpers. Bindings, entry points and effects specific to each API stay separate. Both the build and `just test-web` reject changes to the native shader until the WebGPU code has been compared and the leading digest in `engine/web/scene.wgsl` updated. The build checks material numbers against `engine/render.blood` as well. Desktop uses standard 4× MSAA, a 4096² shadow map and RGBA16Float glow buffers.
- WebGPU's [core limits](https://www.w3.org/TR/webgpu/#limits) include 16 sampled textures per stage and 256 layers per array. Two mipmapped arrays hold the active map’s large and small paintings. Layer zero is transparent in each. Storm uses one additional 2D texture for its panoramic harbour. Canvas 2D uses the visible page images and those of the next scene, and the page on show stays until all the images of the new one are decoded. Stamps serve both paths. A map change releases the previous meshes and arrays, so two maps share the memory from the delivery to the change. No optional adapter features are requested.
- `pictures.mjs` assigns scene paintings per map. Keep the first seven slots together for the terrain and building shaders. `art.mjs` writes WebP copies in the output’s `art/` folder. It keeps the 4096 × 1365 harbour intact for the distant cranes and caps the longest side at 1024 for other world paintings and 1536 for pages, using quality 88 and 92 respectively, method 5, sharp YUV and alpha quality 100. Icons and keyboard diagrams use lossless WebP. The renderer resamples scene images into their square layers and uses the original normalised coordinates.
