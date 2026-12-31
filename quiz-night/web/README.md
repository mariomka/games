# ¡Lo tengo! in the browser

The same game as on the Mac, with the renderer, input, sound and page of [`engine/web`](../../engine/web/README.md). The rules, the board, the questions and the sounds are the same files.

It is not on the public site yet. `isPublished` in [`tools/games.mjs`](../../tools/games.mjs) is the switch. `SITE_ALL=1 just pages` builds the whole site with it into `build/pages/`, to look at it here.

## Play it

```sh
just quiz-night-web     # build into build/quiz-web/
just quiz-night-serve   # http://localhost:18992/
```

### On a phone

Browsers only offer WebGPU over HTTPS or on localhost. A plain `http://` address of this machine opens the page, which then says so. The phone needs an address with HTTPS that leads to this server, as [for Juguetes de noche](../../night-toys/web/README.md#on-a-phone):

```sh
just quiz-night-serve --name NAME
tailscale serve --https=8443 http://127.0.0.1:18992
```

On Android with a cable, `adb reverse tcp:18992 tcp:18992` makes `http://localhost:18992/` on the phone lead here.

## How one plays

The keyboard and controllers work [as on the Mac](../README.md). A finger or a mouse does everything too:

- A tap on a menu, a subject or the arrows of a value acts at once. An answer or a lit space is marked first. A second tap on it, or the yellow button, confirms, because neither can be taken back.
- A tap anywhere while the die rolls or the toy walks finishes the move.
- A tap on a name writes another one. A phone gets a text field that stays upright above its keyboard.
- The hints show the control somebody used last: keys, the buttons of that controller, or buttons to press.

Phones have a page of their own in [`phone.blood`](../phone.blood), with letters of 17 px or more, or 14 px on a screen as low as an old iPhone with its bars open. Tablets and computers have the one of the Mac. The game lies on its side. Held upright, a phone gets the whole picture turned.

Nothing closes a page from inside, so there is no button for it. Back in the browser of a phone pauses, and leaves from the start screen. **Pantalla completa** is missing where the browser cannot do it, as on an iPhone.

The game and the sound setting stay in this browser under `lo-tengo.partida.v1` and `lo-tengo.sonido.v1`. If the browser keeps nothing, the page says so and the game goes on. After five minutes without a touch the screen may turn off.

## Check a change

```sh
just quiz-night-test-web                                  # the real Wasm in Node, then the page in Chrome
node quiz-night/web/page-test.mjs --pictures DIR "taps"   # only the checks with that word, with pictures
just quiz-night-cover                                     # home card, link previews and icons again
```

The page plays whole games with taps, keys and a controller, reloads in the middle of a question, loses its GPU, its files and its storage, and measures every question of both decks at five screen sizes.

## How it works

- `game.blood` keeps a `Session`, the same as `main.blood` on the Mac, between `quiz_start`, `quiz_tick` and `quiz_close`.
- The page asks for nothing after the first picture, so a lost connection does not stop a game.
- The models are made in an instance of the Wasm that ends there. A new GPU makes them once more.
- `focus.mjs` makes the same two changes to the last pass as `focus.blood` on the Mac. `MIXED` in the shader lets the clay toys stand on painted paper and wood.
- `texts.mjs` has only Spanish, like the game.
