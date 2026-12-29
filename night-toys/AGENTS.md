# Juguetes de noche

Follow the [workspace rules](../AGENTS.md). Run commands from the repository root. File names below are relative to this folder.

Two games for a five-year-old and a parent, at night, when the toys wake up: Carry and Paint, with room for three levels each. Copy from `sky-post`, never depend on it. It runs on the Mac and in a [browser](web/README.md). Anything new in `engine/shader.blood` has to be written in `engine/web/scene.wgsl` too, or the browser build stops.

## Commands

| Command | Does |
|---|---|
| `just night-toys` | The page with the pictures |
| `just night-toys --level 1 --demo 2` | Two scripted players play that level. `--demo 1` for one, `--wild` for random presses, `--joins S --leaves S` for a second one who comes and goes. `--pause S` pauses at that second and moves the choice on every second, and `--pick N` picks sign N, from 0. `--mute` silences it. Levels 1 to 3 are Carry, 4 to 6 are Paint |
| `just night-toys --level 1 --demo 2 --shots DIR --times 14,40` | Saves a picture at each of those seconds, off screen, and quits. `DIR` must exist. The first 10 seconds are bedtime. Without `--level`, pictures of the first page |
| `just night-toys --level 1 --demo 2 --frames 1800` | Prints the frame times |
| `just night-toys-audition DIR` | Writes every tune to its own file, every sound, and every level as two scripted players hear them, as WAV files. Prints how loud each is. Add `songs` for the tunes alone, in a few seconds |
| `just night-toys-noise 1` | Counts how often each sound is heard in a minute, by name, when nobody plays, at random, alone and together. Without a number, all levels |
| `just night-toys-pace 1 2` | How many seconds level 1 lasts with two players, for those who play well and for eight who press anything, with the longest pause in which nothing came true. Without numbers, every level, alone and together |
| `just night-toys-web` | Builds the browser game in `build/toys-web/`, and `just night-toys-serve` serves it at [localhost:18995](http://localhost:18995/) |
| `just night-toys-test-web` | Plays the browser build in Node, and its page in Chrome |
| `just test night-toys/carry_tests.blood` | The tests of one mode. `paint_tests.blood` has the other and `base_tests.blood` the base |

## Rules of the game

- One stick and one button. One or two players, and the second comes and goes at any moment. Nothing needs two.
- Nobody loses, falls, gets stuck or runs out of time. There is nothing to read.
- Every press answers.
- Whatever goes on by itself can be hurried, by either player with any action button. A press does it in bedtime, the turning of a page and the morning, from their first second on. In the show of the last toy and in the feast short presses play, so there the button is held for a second while the picture closes. The press that hurries does nothing else. A new scene says how in `Play.skip` or `Mode.skip`, and `skip_tests.blood` hurries all of them in every level.
- Everything can be paused, and nothing moves meanwhile.
- Whatever comes next calls for attention after a while.
- The camera looks straight ahead and down, turned five degrees at most, and shows both players.
- Everything is smooth clay in clear colours, without outlines. Only the colouring book has black lines.

## Who touches what

| Part | Files |
|---|---|
| Carry | `carry.blood` (rules), `scenery.blood`, `covers.blood`, `trinkets.blood`, `shows.blood`, `seats.blood` (who sits where on a toy), `looks/props.blood`, `looks/corners.blood`, `carry_tests.blood`, `feast_tests.blood`, `seats_tests.blood`, `looks/bodies_tests.blood`, `looks/brush_tests.blood` |
| Bedroom | `bedroom.blood` (the level), `railway.blood`, `looks/carry_models.blood`, `railway_tests.blood` |
| Bathroom | `bathroom.blood` (the level), `bath.blood` (the water and what floats), `bath_acts.blood`, `carry_bath.blood`, `looks/bathroom.blood`, `looks/bath_*.blood`, `bath_tests.blood` |
| Garden | `garden.blood` (the level), `glows.blood` (fireflies that open things), `garden_*.blood`, `looks/garden_*.blood`, `garden_tests.blood` |
| Paint | `paint.blood` (rules), `drawings.blood`, `creatures.blood`, `illustration.blood`, `looks/book.blood`, `looks/beings.blood`, `looks/paint_models.blood`, `paint_tests.blood`, `looks/book_tests.blood` |
| First book | `first_page.blood` (the level) |
| Journey | `journey.blood` (the level), `journey_ink.blood`, `journey_play.blood`, `stamps.blood`, `looks/journey_*.blood`, `looks/stamps.blood`, `journey_tests.blood` |
| Tale | `storybook.blood` (the level), `story_ink.blood`, `story_play.blood`, `carpet.blood`, `looks/story_*.blood`, `looks/carpet.blood`, `story_tests.blood` |
| Pause | `pause.blood` (what there is to choose), `Watch` in `devices.blood` (who asks), `Desk.ask`, `looks/pause.blood`, `pause_tests.blood`. Shared |
| Places | `place.blood` (data), `looks/room.blood`, `looks/grounds.blood`. Shared |
| Browser | `web/`. Shared |
| Shared | Everything else here, and `engine/` |

`looks/models.blood` lists every model. Its enum has a stretch for each mode, and each mode may add its own names there. The shape goes in `paint_models.blood`, or in the model file of the level.

Carry and its helpers ask each level about its own toys, gifts, covers and shows in one of two ways. The bathroom has one nested name in each list, such as `Gift.Bath(thing)`, and answers in `bath*.blood`. The garden has its names in the lists themselves, and the last arm of each match goes to a function that starts with `garden_`. For a new level take the nested way: the compiler then finds every place that is missing.

A level asks for shared things like this:

- **A toy.** Put a `night_toys.stage.Toy` in the plan. `toy.feel(mood)` changes its face and moves, `goal` makes it walk. `looks/figures.blood` draws it. A new kind of toy is a shared change.
- **A ride.** Whoever a toy takes along needs a seat in `seats.blood`, where no body goes through another. `seats_tests.blood` measures the models as they are drawn, on every ride of the three levels.
- **A model.** Add it to your own model file with `looks/shapes.blood`, whose `Clay` makes soft shapes, and draw it with `brush.thing(.Name, at, yaw, size)`.
- **A sound.** `stage.say(.Name, at, gain, rate)`. The names are in `stage.Sound`. Every name needs its sound in `clips.blood` (`Take.play`, and `loudness` if it is not an ordinary one). A level may add the sounds of its own names there. The audition prints how loud it came out.
- **Silence.** `Stage.hush` drops the sounds of what the picture does not show and those that repeat too soon (`Sound.rest`). The answer to a press beside it is always heard. Use `stage.announce` for what belongs to no place, such as the ending. `stage.sees(at)` tells a mode whether the picture shows a place, with the picture of the last frame. What nobody has touched should stay silent: `just night-toys-noise` counts it.
- **Music.** `stage.band`, from 0 to 1, says how many instruments play. `air` in the plan is the tune, and every level has one of its own: another metre, pace and leading instrument. A new one is a name in `airs.NAMES` and its notes there, written as text. Set its `loudness` with `just night-toys-audition DIR songs` until it is as loud as the others, and its name in `audition.SONGS`. `sounds.levels` keeps all the music under the sounds. The game holds the tune of the page and that of one level in memory.
- **Light.** `brush.light(at, strength)` puts a warm lamp there; the eight nearest shine. Set `brush.glow` before drawing what shines by itself, 0.1 to 0.3, and put it back to 0. No lamp gets brighter than `STRONGEST_LAMP`, and what is drawn with `brush.is_sign` keeps its own colours in any light. Other pale things right beside a lamp bleach: look at them. The mood of a whole level is `light` in its place.
- **Acts.** `Wish.act` stages a level of Carry: one or two wishes near each other at a time, counted from 0 and in order. What they miss comes with their act, and covers show nothing before it. `Plan.help` says when help begins and when it is full; it is about one wish at a time.
- **Help.** It grows while nothing comes true (`Carry.help_given`), sooner until two wishes have come true (`FIRST_HELP`), and whoever plays well never sees it. Check both with `just night-toys-pace` after changing where things are.
- **Night.** `looks/room.blood` draws the place dark and makes lamps stronger. Whatever a level draws after `room.place` gets `brush.lift`, a little light of its own, so that it stands out. Set it to 0 for scenery that should stay in the dark, and put it back.
- **Whoever plays, behind things.** They hide behind what is in front of them, like everything else. Set `brush.clears_heroes = true` while drawing something tall enough to cover them whole, and back to `false` after: it opens a soft window over them. Clouds of thought (`Brush.thought`) and the sign at the edge for a toy out of the picture (`figures.waiting`, only one at a time) look for a place where they cover nobody. For that a mode puts everybody who matters in `brush.bodies` first.
- **Place.** `place` in the plan is a `night_toys.place.Place`: floor, wall, furniture, lamp, window, light, and the tale: where the heroes and their guests stand at bedtime and in the morning, what the camera shows and what is left behind. The bear wears what is left behind the first time, and the robot once the level has its star (`Level.wearer`). Start from `night_toys.place.of(.Bathroom)` or `.Garden` and change its fields. A new kind of floor or wall is a name in `place.blood`, its drawing in `looks/room.blood` and its model in `looks/grounds.blood`.
- **Camera.** `stage.rig` in `Mode.stage`. A steeper `pitch` fills the picture with the floor, a flatter one shows the wall. A toy that flies near a hero stays in the picture whole: the camera looks up and backs off for it, but never turns.
- **The feast.** Toys walk to their places around everybody (`Stage.gather`) and the pond of the garden (`Stage.pond`), and `feast_tests.blood` measures that nobody goes through anybody. What has a fixed place (`Kind.stays_put`) goes home, and the others step aside.
- **A tub.** What a toy gets into slides to where it hides nobody and no show comes past (`Carry.free_spot`).
- **Nobody plays.** Heroes look at whoever wants something after 5 seconds, sit after 10, yawn after 20 and wave at each other (`Stage.rest`, `figures.sit`). It makes no sound, and any press ends it. Nobody sits in water. A mode where they cannot sit keeps `hero.still` at `SITS`.
- **Steps.** Only every second one sounds. `stage.step_gain` says how loud.
- **Signs.** `stage.burst`, `confetti`, `dust` and `spatter`.
- **Engine.** Ask. `sky-post` must look the same afterwards.

## Who plays

`devices.blood` decides. The first device somebody touches is the first player's. A button on another controller, or on the keyboard beside a controller, brings in the second one.

| | Stick | Button | Leave |
|---|---|---|---|
| Left half of the keyboard | WASD | Space or E | Q |
| Right half | arrows | Return or right Shift | Backspace |
| Controller | stick or D-pad | any but the menu, the triggers and the clicks of the sticks | the toy asleep in the pause |

One child alone has the whole keyboard. Two on it become two players when both halves steer at once, or both press, for 0.3 seconds. A controller that is unplugged takes its hero away, and a press brings them back.

Escape, or the menu button of any controller, pauses at any moment, also in the scenes and for a controller nobody plays with. Any device moves the choice and picks. The signs are: go on, this level again, the page with the pictures and, while there are two, the toy of whoever opened the pause, asleep, which leaves the other one playing. From Escape that is the robot. On the page the pause has only going on and the door, which closes the game. A browser has four blue corners instead, which fill the screen. In both the last sign is a speaker with two waves, one, or a bar: all, soft and silent. A press changes it and the pause stays. The choice is saved, and the last one counts in every window (`saved.joined`). Escape or the menu closes the pause too. What is held when it closes counts for nothing until somebody lets go (`Devices.resume`). There are no words, because the players cannot read.

## The page and what it remembers

All levels are open from the start. A finished one gets a star, kept in `~/Library/Application Support/Juguetes de noche/partida.txt` by the names in `levels.NAMES`. The line `sound` in the same file keeps the choice of the speaker. The page that shows the sixth star plays `Peace` in `looks/pictures.blood` once, and its moon and stars stay. Scripted players keep nothing. `--keep DIR` uses `DIR` instead of the home folder.

## Add a level

A level is data. Write a file with a `plan()` that returns `night_toys.carry.Plan` or `night_toys.paint.Plan`, put its line in `plan` in `levels.blood` and draw its picture in `looks/pictures.blood`, where a match has one arm for each level. The page, the saved stars, the commands and the tools take it from there. A new way to play is a type that implements `night_toys.mode.Mode`. Test both with `night_toys.rehearsal.play`: alone, together, with a visitor and wild. `rehearsal.standing` and `hold` set up a single moment of Carry.

Steps are `night_toys.stage.DT` long. Keep all but `desk.blood`, `window.blood` and `main.blood` pure. `Desk.step` runs one frame for any host.
