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
| `just play --shots DIR` | Bot run that saves fourteen PNGs to `DIR` and quits. `DIR` must exist |
| `just play --visit X --shots DIR` | One PNG from the last checkpoint before `X`. The quick way to look at a place |
| `just play --visit X --page NAME --shots DIR` | The same with a page of the menu open: `title`, `maps`, `solo`, `pause`, `options`, `controls`, `letters`, `album`, `keepsakes` or `ending` |
| `just play --tale NAME` | A scene of the story and then the game it leads to: `intro`, `winter`, `storm`, `roofs` or `ending`. With `--shots DIR`, one PNG of each part. With `--film DIR`, every frame in `film.bgra`, which may be a pipe, and the sound in `film.wav` |
| `just play --drive FILE --shots DIR` | Plays a script of mouse and keys into the real window and saves the pictures it asks for. `drive.blood` lists the commands. The pointer is not in the pictures, so it prints where it was. Works with `--visit X --page NAME` |
| `just play --checkpoints` | Opens the page to start at any checkpoint, alone or two. Does not touch the saved game |
| `just play --stretches` | Opens the page of maps, which is also on the title, at the first new one |
| `just play --map roofs` | Starts straight on that map, or on `storm` or `desert`. Works with `--visit`, `--solo`, `--demo`, `--film` and `--shots` (add `--visit` to that one). `--visit 0 --page maps` pictures the page of maps |
| `just sweep-winter` | Scripted people of every kind through the winter, two or alone, from the start and from every checkpoint. About a minute |
| `just sweep-desert` | Scripted people of every kind through the desert, two or alone, from the start and from every checkpoint. Some seconds |
| `just sweep-storm` | Plays the airship 840 times with scripted people of every kind and prints how they got on. A minute or two |
| `just sweep-sea` | Scripted people of every kind at the bottom of the sea, two or alone, from the start and from every checkpoint. Half a minute |
| `just play --visit X --solo pia` | Alone with that carrier from there, or `olmo`. `--demo` lets a scripted person play it |
| `just rehearse pia upper normal` | A scripted person next to the companion, without a window. Then `lower`, and `slow`, `clumsy`, `dawdling`, `backwards` or `falling`. Two more numbers print what happens between them, and one last number starts at that checkpoint |
| `just sweep` | Scripted people on the cables of the roofs, from careful to mashing, two or alone, as a table |
| `just sweep-moon` | Scripted people of every kind across the moon, two or alone, as a table. A few seconds |
| `just play --film DIR` | Bot run that saves every frame at 30 per second and the sound as `film.wav`, for `ffmpeg` |
| `just reel DIR` | The short film for posting: `reel.mp4` at 1080p60 and a light copy, drawn off screen with sound. The takes are in `reel.blood` |
| `just play --size 2560x1440` | Draws that many pixels, whatever the window. Works with all the others |
| `just play --frames 1800 --demo` | Prints frame times and where the slowest frame went |
| `just play --meter` | Shows the counter of frames per second from the start. Cmd+P does it in the game |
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
- In `sky-post`, `level.blood` is the route and its collision, `props.blood` places lamps, signs, fences and rocks and makes them solid to bodies but not to the rope, `scenery.blood` dresses it all, `looks.blood` lights each area and `words.blood` holds all text, in Spanish. What people see must match where they can stand: `route_tests` checks it.
- In `sky-post`, `menu.blood` decides what the menus do, `pages.blood` draws them, `film.blood` moves the camera and `save.blood` keeps the game in `~/Library/Application Support/Correo del cielo`. Bots, visits and shots neither read nor write that file.
- In `sky-post`, `pointer.blood` is the mouse. Whatever can be clicked is noted by the page that draws it, with the same rectangle: `button` does both, and a row calls `mark`. Never write a place down twice. The mouse moves the selection of `menu.blood`, and only a real movement or a click may do so. Nothing is clickable during play. After changing a page run `pointer_tests`.
- In `sky-post`, `tale.blood` lists the scenes that join the maps, `tale_words.blood` holds their lines, `session_tale.blood` runs them and leads from map to map, and `tale_pages.blood` draws the postcards and the map of the journey. They read only the first checkpoint, `finish.place`, a bench and the arrival of a map, so changing a map needs nothing here. The ending plays in the attic of the clock tower, around `finish.place` of the roofs. After moving either end of a map, run `tale_tests` and look at `just play --tale NAME --shots DIR`.
- In `sky-post`, `solo.blood` shares the devices between one person, a guest and the companion. `companion.blood` decides what the companion does at each place that takes two. After changing the route or how carriers move, run `companion_tests`. `walker.blood` is the scripted person in them.
- In `sky-post`, `maps.blood` lists the maps. `level.blood`, `scenery.blood`, `looks.blood`, `words.blood` and `machines.blood` belong to the first one, the islands. Every other map is a namespace of its own, such as `roofs.blood`, with its `Route`, light, scenery, texts, bot and companion rules, and a field in `World` for what it remembers. To add one: add it to `Map` and `STORY`, then give it an arm wherever `blood check` asks. The page of maps, the letters, the album and the saved game follow the `Route`. `maps_tests` plays every new map with the bot and alone. A `.Wood` block across the way bends underfoot, so its map must draw it from `world.planks`.
- In `sky-post`, the winter is `winter.blood`, with `winter_models.blood`, `winter_homes.blood` and `winter_scenery.blood` for its looks. Its rules live apart: `rink.blood` for the spin on ice and where a launch lands, `snowball.blood`, `thaw.blood` and `tracks.blood`. Nothing but the players ever ends a spin with a launch: no timer, and the companion never lets go. `winter_hands.blood` plays it for the bot and the companion, `winter_walker.blood` is its scripted person. Only a launch may get up its first wall. Its second half is `peaks.blood` (places and state), with the pure rules in `avalanche.blood` for the balls, `brittle.blood` for the ice that bears one, and `skein.blood` for the bridges of light. The bridges are drawn with the `WOVEN` material: its bright cord lies exactly on the border of what bears, so keep the two together. `peaks_hands.blood` plays it for everyone, and `peaks_models.blood` and `peaks_scenery.blood` draw it. All texts of the map are in `winter_words.blood`. After changing any of them, run `peaks_tests`, `winter_tests` and `just sweep-winter`: every row must finish.
- In `sky-post/storm/`, `ship.blood` is where everything stands and how it rocks, `current.blood` when the rope closes a circuit, `weather.blood` when lightning strikes, `jolt.blood` what it does to people and `machines.blood` what all of it does. `loads.blood` is what hangs, breaks and swings between the decks, `stones.blood` how somebody crosses it and `cargo_models.blood` how it looks. `hands.blood` plays the ship for the bot and `mate.blood` for the companion. A step gets only the boxes within 16 m of the carriers, and the rope's bends are renumbered for it. A deck is a row of narrow treads, so nothing may ask one solid whether a place on it is safe: ask the deck. Planted feet lock the rope's length, so `machines.blood` pays it out wherever one stays while the other goes on. The companion takes no end of a circuit before the person has chosen one. After changing any of it, run `play_tests` and `just sweep-storm`.
- In `sky-post`, the desert is a test stretch of a second season and no part of the story: `ALL` has it and `STORY` does not. `dunes.blood` is the sand, its hot air and where one slides, `kite.blood` the flight on the rope, `quicksand.blood` how one sinks and `desert.blood` what joins them. Sand is a curve and no solid, so ask `dunes.reach_at`. Nothing opens, folds or steers the cloth for a person, and the companion that hangs over the ravine is theirs to pull up. `desert_hands.blood` plays it for the bot and the companion, `desert_walker.blood` is its scripted person, `desert_models.blood` and `desert_scenery.blood` its looks. After changing any of them run `desert_tests` and `just sweep-desert`: every row must finish with nobody put back.
- In `sky-post`, the bottom of the sea is a stretch of the second season on trial: `sea.blood` has its rules and `sea/` the rest. `reef.blood` is where everything stands, `swim.blood` how the two move and trade boots for bubble, `hands.blood` who plays it for the bot, the companion and the sweep, `words.blood` its texts, `dress.blood`, `masonry.blood` and `fauna.blood` its looks. Only two people who both hold on ever change places: no timer, and the companion waits to be asked. Nobody stands on anybody there, or two mashers climb to the surface. A gap has to be too wide to hop. After changing any of it, run `sea/play_tests.blood` and `just sweep-sea`: every row must finish. The light that falls through water is `water` in `engine.look.Look`, 0 everywhere else.
- In `sky-post`, `cable.blood` is the pure ride of two on one rope over a cable. The city of roofs is one namespace in several files: `city.blood` is where everything stands, `roofs.blood` what the map remembers and how a ride starts and ends, `rooftop.blood` awnings, smoke, tray and shutter, `roofs_hands.blood` who plays it for the bot, the companion and the sweep, `roofs_words.blood` its texts, `skyline.blood`, `rooftops.blood` and `homes.blood` how it looks. What rises from a terrace in `homes.blood` is solid, so keep it to the edges. The trams of line 7 are `line7.blood`, the market `market.blood` and the clock tower `clockwork.blood`, each with its `_look` (`tower_look.blood` for the tower) and its hands in `line7_hands.blood` and `tower_hands.blood`. A hoist is a cable with a `notch`: it climbs one each time the balance swaps sides. After changing any of them run `rooftop_tests`, `night_tests` and `just sweep`: every row must finish. `just sweep-from CHECKPOINT PARTY MANNER` traces one of those games.
- In `sky-post`, the moon is a stretch on trial for the second season. `moon.blood` is where everything stands, what a pull on the rope does up there and who has the parcel, `moon_hands.blood` who plays it for the bot, the companion and the sweep, `moon_words.blood` its texts, `moon_models.blood`, `earth.blood` and `moon_scenery.blood` how it looks. One pull per flight, always from a person: the companion never pulls. Each carrier has legs of their own in `Crew.legs`, because the parcel weighs on one of them. A fall takes both back. After changing any of it run `moon_tests` and `just sweep-moon`: every row must finish.
- In `sky-post`, `floors.blood` says what a sole touches on each map and `treads.blood` how a step on it sounds. Steps are short noises without a note, a little under those on grass. A map with a new floor adds it there.
- In `sky-post`, `airs.blood` holds the music of the later maps, `map_clips.blood` and `map_cues.blood` their sounds. The second half of the winter has its own, `winter_clips.blood` and `winter_cues.blood`, which know a sheet of ice or a snowball by where the news comes from. That of the roofs has `night_clips.blood` and `night_cues.blood`: trams, stall covers, hoists, pendulums and the bell, told apart by what the map remembers. `just audition DIR` writes every sound, every air and the bot's way through every map to files, to measure and compare them.
- The shader sees only the first 96 images loaded, so load what is only drawn on pages last. In `sky-post`, `prints.blood` names the paintings of the stamps and letters of every map.
- In `sky-post`, `models/` builds the carriers and props from code and `art/` holds the paintings. Both are original. No third-party assets.
- In `sky-post`, the bot proves the route can be finished and `swing_tests` and `route_tests` that clumsy players can too. After changing the rope, the carriers or the level, run all three.

## Blood

The version is pinned in `workspace.blood`. It is pre-alpha with no backward compatibility, so upgrade on purpose: `blood toolchain use X.Y.Z`, `blood pkg update`, then every check.

Read `blood guide` (`ffi`, `effects`, `traps`) before writing Blood. Array literals in a `for` need a typed first element (`[0.5f32, 1.0]`).
