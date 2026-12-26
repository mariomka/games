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
| Brace (hold) | Left Shift | Right Shift | B or right shoulder |
| Reel or climb (hold) | Space | Return | Y or left shoulder |

Hold each Nintendo Switch Joy-Con sideways, with SL and SR on top. Each one is a player's controller:

| | Left Joy-Con | Right Joy-Con |
|---|---|---|
| Jump | Bottom button (◀, which points down in this grip) | Bottom button (A) |
| Brace (hold) | Right button (▼) or SR | Right button (X) or SR |
| Reel or climb (hold) | Left button (▲) or SL | Left button (B) or SL |
| Pause | − | + |
| Alone: call, change carriers | Press the stick, top button (▶) | Press the stick, top button (Y) |

macOS shows a pair as one controller. The game reads each one by itself, so you don't need to split them or grant a permission. If you start with both connected and no other controller, the left one is Pía. A Joy-Con that disconnects gets its carrier back when it returns.

- Brace to become an anchor. Hold brace and reel together to pull your partner up.
- While hanging from a braced partner, hold reel to climb. Hold a direction to swing further.
- Letting go while your partner swings upwards flings them.

Alone, choose "Jugar solo" and a carrier. A companion plays the other one, and either key set or one controller moves yours. E (or the left stick's click) calls the companion, and Q (or the right stick's click) changes carriers. A second player takes over from the companion by touching the other keys or a controller. The companion returns after 12 seconds without input, or after a pause.

F toggles full screen, Cmd+P shows frames per second, Esc pauses. Controllers join in the order they connect: the first is Pía.

The islands have six letters and ten stamps across six areas, from a morning meadow to a mailbox at sunset. Letters are on the way. Stamps are for the curious.
