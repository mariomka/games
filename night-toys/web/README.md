# Juguetes de noche in the browser

The same game as on the Mac, with the renderer, input, sound and page of [`engine/web`](../../engine/web/README.md). It is on the public site at [mariomka.github.io/games/night-toys](https://mariomka.github.io/games/night-toys/).

## Play it

```sh
just night-toys-web     # build into build/toys-web/
just night-toys-serve   # http://localhost:18995/
```

`just night-toys-serve --port 18990` takes another port. [One scripted toy](http://localhost:18995/?demo), [both](http://localhost:18995/?demo=2) or [both in the garden](http://localhost:18995/?demo=2&level=3) play by themselves and save nothing.

### On a phone

Browsers only offer WebGPU over HTTPS or on localhost. A plain `http://` address of this machine opens the page, which then says so. The phone needs an address with HTTPS that leads to this server.

With both devices on the same tailnet, look at `tailscale serve status` first and leave any existing listener alone. If port 8443 is free, run these in two terminals. `NAME` is what the second one prints, with its port and without `https://`.

```sh
just night-toys-serve --name NAME
tailscale serve --https=8443 http://127.0.0.1:18995
```

The server refuses every name it was not told, so without `--name` the phone gets an empty page. Avoid Funnel, which is public. `--address` binds another address of this machine, for a proxy that runs elsewhere.

On Android with a cable, `adb reverse tcp:18995 tcp:18995` makes `http://localhost:18995/` on the phone lead here, and localhost needs no HTTPS.

## How one plays

The keyboard and controllers work [as on the Mac](../README.md), including both Joy-Con as two controllers where the browser tells them apart. A phone or a tablet has a stick, a big star and a pause, for one player. The stick comes to the thumb in the lower half of its side. A thumb that drags on the side of the star brings the stick there, and the two change places from then on. The browser remembers it under `juguetes-de-noche.hand`. A finger anywhere else on the picture counts as the star, and so does a tap. A tap on a picture of the page opens its level, and a tap on a sign of the pause picks it. A mouse does the same.

Nothing closes a page from inside, so the pause of the page has no door. It offers to fill the screen instead, where the browser can. An iPhone cannot. Back opens the pause in a level and leaves from the page. A level that goes out of sight waits in its pause.

Finished levels stay in this browser under `juguetes-de-noche.v1`. Two tabs end up with the levels of both.

## Check a change

```sh
just night-toys-test-web    # the real Wasm in Node, and the page in Chrome with fingers, a lost GPU and failed downloads
node night-toys/web/shots.mjs DIR --level 1 --demo 2 --times 14,40   # the pictures of `just night-toys --shots`
node night-toys/web/scenes.mjs build/scenes.json --level 1 --phone   # frame times of the live page
```

The last two need the server. `shots.mjs` also takes `--phone`. `scenes.mjs` opens a level, plays, celebrates and comes back, in real time. Run it with nothing else busy on the machine. Without `--level` it does all six in four minutes. `--phone` has the size of a Pixel 10 Pro and a processor slowed down four times, but the GPU of this machine. `--triangles` counts what each frame draws. `--memory` and `--trace` disturb the frame times.

## How it works

- `game.blood` keeps a `Desk`, the same as `window.blood` on the Mac, between `toys_start`, `toys_tick` and `toys_close`.
- There are no images and no recordings to download. `maker.mjs` makes the models, the sounds and the tune of each level in workers, each in an instance of its own whose memory goes with it. A worker that fails, or says nothing for 6 seconds, leaves the work to the page.
- The sounds come into the game in pieces of half a megabyte, 2 ms of each frame. A level asks for its tune in every frame until it has it, which happens during its silent bedtime. It waits for the last tune to fade away.
- A phone gets each model twice, the second with fewer corners. `Brush.mesh_for` draws the coarse one for what is small in the picture and leaves out what nobody can see. The boards of the floor and whatever comes by the dozen are always coarse there. The Mac and big screens draw everything as it is.
- The materials of this game and those of `sky-post` never meet. `CLAY` in the shader leaves out the ones that the game does not have.
- `build.mjs` puts `texts.mjs` and `speak.js` into `index.html`. Only grown-ups need those texts: errors, and names for screen readers. While it loads, six stars light up one by one.
