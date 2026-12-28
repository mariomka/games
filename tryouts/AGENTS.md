# Tryouts

Small throwaway games to find out which way of playing a five-year-old enjoys most. Same garden, same children, same dragon with a birthday: only the way of playing differs. Native Mac only. Copy from `sky-post`, never depend on it.

## Commands

| Command | Does |
|---|---|
| `just tryouts` | The page with the pictures |
| `just tryouts --game 1 --demo 2` | Two scripted children play that game. `--demo 1` for one, `--wild` for random presses, `--joins S --leaves S` for a second one who comes and goes. `--mute` silences it |
| `just tryouts --game 1 --demo 2 --shots DIR --times 5,20,60` | Saves a picture at each of those seconds, off screen, and quits. `DIR` must exist. Without `--game`, pictures of the page |
| `just test tryouts/carry_tests.blood` | The tests of one game. `base_tests.blood` has those of the base |

## Controls

One stick and one button: Space or E with WASD, Return or the right Shift with the arrows, any face or shoulder button of a controller. The first device used is the first child's, the next one brings the second. Q, Backspace or a short press of the menu button leaves. Esc, or holding the menu button, goes back to the pictures, and Esc there quits. F fills the screen.

## Add a game

1. Write `NAME.blood` with a type that implements `tryouts.game.Game`. `carry.blood` is the example.
2. Add `desk.offer<tryouts.NAME.Type>()?` to `games.blood`.
3. Write `NAME_tests.blood` with `tryouts.rehearsal.play<Type>(...)`: alone, together, with a visitor and wild.

Nothing else changes. A game says what its `stage` is, does its part in `step`, draws its own things in `draw`, plays itself in `hand` and shows itself in `picture`. It ends with `stage.celebrate()`: the base gathers everybody, plays the song and goes back to the page.

## What the base gives

- `stage.blood`: `stage.kids` walk, bump and hop. In `step`, read `pressed`, `run` and `at`, call `stage.answer(n)` when a press did something (otherwise it is a hop), and set `pace`, `arms` or `is_led` (the game moves that child itself). `stage.dragon` and `stage.friends` have a `mood` (`feel`), a `goal` to walk to, `is_shown`, `is_solid` and `size`. `bumps` are round obstacles. `reach` is how far apart two may get before the bubble. `feast` is where the celebration is, and `has_cake` says that the game brings its own. `burst`, `confetti` and `say` throw signs and sounds. `say` takes a loudness too, and each animal has a voice (`Squeak`, `Growl`, `Quack`, `Meow`, `Croak`, `Oink`). `inside`, `softened` and `beside_bumps` do for other things what they do for children.
  `band` from 0 to 1 says how many instruments of the tune play.
- `things.blood`: every model, as a `Thing`. The first five are plain white shapes to stretch and colour.
- `brush.blood`: `thing`, `shape`, `begin` with `part` for things of several parts, and `thought` for a wish in a cloud, which stays in the picture. `brush.grey` from 0 to 1 takes the colour out of whatever is drawn while it is set. While `brush.clears_children` is set, what is drawn lets the children at `brush.feet` show through.
- `figures.blood`: `child` and `friend` draw somebody anywhere, `head_top`, `crown` and `hands_of` say where hats and loads go.
- `garden.blood`: `ground` draws the meadow with its hedge. A game calls it, or draws its own.
- `hands.blood`: `toward` walks around obstacles and `tap` presses, for `hand`.

Steps are `tryouts.stage.DT` long. Keep all but `desk.blood` and `main.blood` pure. Nobody may lose, fall, get stuck or have to read.
