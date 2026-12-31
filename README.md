# Games

Small games written in [Blood](https://github.com/anomalyco/blood) on a shared 3D engine.

| Game | Players | Play in the browser |
| --- | --- | --- |
| [Correo del cielo](sky-post/) | 1–2, local | [Play](https://mariomka.github.io/games/sky-post/) |
| [Juguetes de noche](night-toys/) | 1–2, local, ages 5 and up | [Play](https://mariomka.github.io/games/night-toys/) |
| [¡Lo tengo!](quiz-night/) | 1–8, sharing one screen, in Spanish | [Play](https://mariomka.github.io/games/quiz-night/) |

[Browse the games](https://mariomka.github.io/games/) on a phone or computer with WebGPU.

## Play on a Mac

On Apple Silicon with macOS 15 or later, install [just](https://just.systems) and the Xcode Command Line Tools. From the repository root run

```sh
just setup        # install the pinned Blood compiler once
just play         # start Correo del cielo
just night-toys   # start Juguetes de noche
just quiz-night   # start ¡Lo tengo!
```

For Correo del cielo see the [controls and maps](sky-post/README.md) or the [browser build instructions](sky-post/web/README.md). Juguetes de noche has its own [controls](night-toys/README.md) and [browser build instructions](night-toys/web/README.md), and so does ¡Lo tengo!: [controls](quiz-night/README.md) and [browser build instructions](quiz-night/web/README.md).

## Shared folders

- [engine/](engine/) handles rendering, input, sound, physics and cameras on Mac and the web.
- [sandbox/](sandbox/) exercises the engine. Run `just sandbox --pads` to check a controller.
- [tools/](tools/) holds workspace setup and the [site builder](engine/web/README.md#games-site).
- [.github/](.github/) contains the manual Pages workflow.
