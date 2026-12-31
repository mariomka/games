# Web builds

Run commands from the workspace root. Each game supplies a web recipe. `loop.mjs` runs its `game.mjs` in the page, watches for freezes and tells the player when it cannot go on, `device.mjs` keeps a GPU at hand, and `worker.mjs` hires workers. The shared renderer, input, audio and storage live here, along with the [build tools](tools/).

The local build uses the following tools on Apple Silicon.

| Tool | Purpose |
| --- | --- |
| Blood 0.0.22, Apple Clang 21.0.0 | Compile the same game and engine for [wasm32-unknown](https://github.com/anomalyco/blood/blob/v0.0.22/docs/targets.md). |
| wasm-ld 21.1.8 | Link the freestanding module. The recipe checks `BLOOD_WASM_LD`, then PATH, then the linker shipped with the installed Rust 1.94.0 toolchain. |
| Node 24.22.3 | Generate layouts, compress with Brotli, serve locally and run the checks. No npm install. |
| cwebp 1.6.0 | Encode the browser copies of the artwork. |
| just 1.59.0 | Run the recipes from this workspace. |

## Games site

On a clean checkout run `blood pkg fetch` to verify the two dependencies in `package.lock`, then `just pages`. Only `build/pages/` goes to the host. A fresh build excludes Brotli sidecars. The static server needs the normal JavaScript and WebAssembly MIME types for `.mjs` and `.wasm`. The game uses a single Wasm memory without threads or SharedArrayBuffer, so it needs no cross-origin isolation headers.

The [site builder](../../tools/pages.mjs) fills the [home page](../../tools/home.html) from the lists in [games.mjs](../../tools/games.mjs). To list a game, add one entry to `games` with its folder, build recipe, cover painting, tests and texts in every language. Only those with `isPublished: true` get on the site. `SITE_ALL=1 just pages` builds the others too, to look at them here. To add a language, add its texts to `languages` and to each game. A missing or empty text stops the build. The recipe builds into `WEB_ROOT` and uses [bundle.mjs](tools/bundle.mjs) to include the runtime. The site builder asks it to skip local Brotli copies. The home page uses a 1080-pixel WebP cover at quality 85. Stable links lead to the latest game even from a cached home page.

The home page carries its texts in every language and [a small script](../../tools/home-language.js) in the head picks one before the first paint. The page and the games share [one rule](language.js), so they never disagree. The latest choice wins, whether the player made it on this page or in the options of a game. A game set to Automatic follows this page. Without a choice it is the first supported language of the browser, or English. The page reads the `language` line in the first record of each `save` and never writes there. Without JavaScript the page is in Spanish. `just test-pages` checks all this, and `just pages` runs it first.

Relative URLs work at the domain root or under a directory. `SITE_URL` defaults to `https://mariomka.github.io/games/`. For a different public address set it to the final HTTPS directory with a trailing slash when running `just pages`. Each game has its own directory, icon and share preview. Its entry page puts every asset under one content hash and retries once if the entry module has expired. Saved games stay on the same origin across releases. The Blood runtime licence, third-party notices and Unicode licence ship alongside both font licences in the release's `fonts/` directory.

For a new game, pass its first language as `page` to `bundle`. Put `<!-- share -->` and a link to `manifest.webmanifest` in the head. Supply a 1200×630 `web/share.jpg` and six PNGs in `web/icons/`. Use `favicon-16.png`, `favicon-32.png`, an opaque 180×180 `apple-touch-icon.png`, `icon-192.png`, `icon-512.png` and `maskable-512.png`. Keep the subject of the last one inside the central circle with a diameter of 80% of the image. The manifest opens the stable game page even after a new release. `just pages` checks the tags, links, sizes and launch address before replacing the site.

The home page uses a picture from `tools/share/` only when its filename matches the listed games. Join their sorted folder names with `+` and add a Spanish description to `previews` in `tools/games.mjs`. Without a group picture the first game's preview stands in.

Before upload, `node tools/test-published.mjs` runs each published game's checks against the Wasm built by `just pages`. Each test has 90 seconds. On timeout the runner names the file, asks Node for a stack trace and stops the child if it still has not exited five seconds later. Let tests finish naturally. A forced exit can [deadlock Node while it shuts down V8 workers](https://github.com/nodejs/node/pull/66171).

To preview under a subpath, copy the output to an empty directory as `games/`, serve its parent with `python3 -m http.server 18998 --bind 127.0.0.1 --directory PATH_TO_PARENT` and open [localhost:18998/games/](http://localhost:18998/games/).

To publish **only after approval**, merge the tested commit into `main` and push it. Set **Settings → Pages → Build and deployment → Source** to **GitHub Actions**. In **Actions → Publish games → Run workflow**, select **main** and run it. The [manual workflow](../../.github/workflows/pages.yml) builds on Ubuntu x64 with read-only repository access. A run from another branch only builds and keeps the site as an artifact for three days. Only the separate deployment job can publish. Pushes and pull requests never start it. Check the URL in the deployment summary and play through a checkpoint.

GitHub [limits a published site](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) to 1 GB, with a soft 100 GB monthly bandwidth limit and a ten-minute deployment timeout. The custom Actions workflow is exempt from the ten-builds-per-hour soft limit. The build prints the uncompressed site size.

## Type and symbols

The two WOFF2 files are self-hosted Latin subsets, unchanged from the listed archives. Both carry the SIL Open Font License 1.1. No Apple font or SF Symbol files are included.

| File | Source | Licence |
| --- | --- | --- |
| `fonts/nunito.woff2` | [@fontsource-variable/nunito 6.0.0](https://www.npmjs.com/package/@fontsource-variable/nunito/v/6.0.0), `nunito-latin-wght-normal.woff2` for the rounded interface | [Nunito OFL](fonts/nunito-OFL.txt) |
| `fonts/kalam.woff2` | [@fontsource/kalam 6.0.0](https://www.npmjs.com/package/@fontsource/kalam/v/6.0.0), `kalam-latin-700-normal.woff2` for handwriting | [Kalam OFL](fonts/kalam-OFL.txt) |

The host draws arrows, Shift, keycaps, controller symbols and volume dots with Canvas paths. It writes “Cmd” for the Command key.
