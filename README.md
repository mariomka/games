# games

Small games written in [Blood](https://github.com/anomalyco/blood), one per folder, on our own engine. macOS 15+ on Apple Silicon.

```sh
just setup   # install the pinned Blood compiler, once
just play    # play the game
```

You need [just](https://just.systems) and the Xcode Command Line Tools (Clang).

| Folder | What it is |
|---|---|
| `engine/` | Shared 3D engine: window, Metal, input, physics, camera |
| `sky-post/` | First game, for two: rookie postal carriers tied by an elastic rope |
| `sandbox/` | Throwaway app that exercises the engine. Not a game |

## Playing sky-post

| | Pía (coral) | Olmo (teal) | Controller |
|---|---|---|---|
| Move | WASD | Arrows | Left stick |
| Jump | Space | Return | A |
| Brace (hold) | Left Shift | Right Shift | B, X, Y or a shoulder |

- Brace to become an anchor. Hold jump while bracing to pull the rope in.
- Hanging from a braced partner, press and hold jump to climb. Hold a direction to swing further.
- Letting go while your partner swings upwards flings them.

Alone, choose "Jugar solo" and a carrier. A companion plays the other one, and either key set or one controller moves yours. E (or the left stick's click) calls the companion, and Q (or the right stick's click) changes carriers. A second player takes over from the companion by touching the other keys or a controller. The companion returns after 12 seconds without input, or after a pause.

F toggles full screen, Cmd+P shows frames per second, Esc pauses. Controllers join in the order they connect: the first is Pía.

Five letters and ten stamps are spread over five areas, from a morning meadow to a mailbox at sunset. Letters are on the way. Stamps are for the curious.
