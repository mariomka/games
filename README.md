# games

Small games written in [Blood](https://github.com/anomalyco/blood), one per folder, on our own engine. macOS 15+ on Apple Silicon.

```sh
just setup   # install the pinned Blood compiler, once
just run     # play the sandbox
```

You need [just](https://just.systems) and the Xcode Command Line Tools (Clang).

| Folder | What it is |
|---|---|
| `engine/` | Shared 3D engine: window, Metal, input, physics, camera |
| `sandbox/` | Throwaway app that exercises the engine. Not a game |

Sandbox controls: red uses WASD and Space, blue uses the arrow keys and Return. Game controllers join in the order they connect. Esc quits.
