# Sky Post model kit

All geometry lives in `sky_post.models`. Only [viewer.blood](viewer.blood) knows the Metal host's vertex and draw formats. The game entry point, collision geometry and rope simulation are unchanged.

## Inspect the models

Run these recipes from the workspace root on macOS.

```sh
just -f sky-post/models/justfile view
just -f sky-post/models/justfile shots /private/tmp/sky-model-review
```

Left and right arrows change sheets. A and D turn the model or orbit a scene. W and S tilt the camera. Space pauses the clock. Escape closes the viewer. The shots recipe creates the directory, writes 34 PNGs, prints vertex and batch counts and exits.

| Sheets | What to inspect |
|---|---|
| 01–04 | Front, profile, back, faces, satchels and the optional letter |
| 05–10 | All actions, the two expressions and closed eyelids |
| 11–13 | Orchard, sorting office and mill yard with carriers for scale |
| 14–27 | Two angles on every prop, in `PROPS` order |
| 28–29 | Trail surface and underside of the islands |
| 30–34 | Summit, courtyard, windmill, bridge and rope rescue |

## Draw a model

Build each mesh once, then resample the pose for each frame. Positions use metres, +Y up, +Z forward. Put the root at the feet. For the existing game, subtract `sky_post.crew.TUNING.half_height()` from the body's centre Y.

```blood
let pia = sky_post.models.carrier(.Pia)
let olmo = sky_post.models.carrier(.Olmo)
let running = sky_post.models.pose(.Pia, sky_post.models.Motion {
    action: .Run, seconds: time, speed: 0.9, look: 0.15, letter: true,
})
let mill = sky_post.models.prop(.Windmill)
let sails = sky_post.models.prop_pose(.Windmill, time, 0.0)
let trail = sky_post.models.island(sky_post.models.Island {
    width: 12.6, depth: 7.4, thickness: 5.2, seed: 9, ground: .Trail,
})
```

Each `Model.surfaces` entry contains local positions, unit normals, UVs and zero-based `u32` triangle indices with counterclockwise front faces. The UVs are local shape parameters. Colour comes from packed sRGB `surface.color` (`0xRRGGBB`). The helper `rgb` returns the three channels in the range 0–1. Use a distinct outline group per model instance plus `surface.ink` for internal contours. The viewer reserves 32 group numbers per carrier.

Read `pose.parts[surface.part]` and skip invisible parts. Apply `part.point(position)` and `part.normal(normal)`, then the root yaw and placement. These transforms already include the parent chain. On the GPU, scale the point, rotate, then translate. Divide the normal by the scale before rotating and normalising it. A vertex-colour renderer can combine surfaces by putting the part index, colour and ink on each vertex.

## Drive the carriers

Pass continuous time in seconds to `Motion.seconds` for blinking, movement and cloth. Set `elapsed` to seconds since entering the current action. `look` turns the head by up to 1.2 radians each way. `letter` reveals the wax-sealed envelope in the satchel.

| Action | Motion |
|---|---|
| `.Idle` | Breathing and small shifts of weight |
| `.Run` | Alternating strides and swinging arms. `speed` sets amplitude from 0 to 1 |
| `.Jump` | Takeoff stretch relaxes as `elapsed` increases |
| `.Fall` | Arms out, scarf up and startled eyes |
| `.Brace` | Wide planted stance with the hands in front, facing the pull |
| `.Hang` | Paired overhead grip and swinging legs |
| `.Climb` | Hands trade places on the rope as the opposite knee lifts |
| `.Land` | Deepest compression at 0.085 seconds, recovered at 0.345 seconds |
| `.Celebrate` | Repeated hops, raised arms and smiling closed eyes |

`pose.waist()`, `pose.hitch()`, `pose.grip(0)` and `pose.grip(1)` return the torso pivot, brass ring and two palm centres in model space. Apply the same root yaw and placement as the mesh. Use the ring and hands for the visible rope, retaining the game's existing physical anchors and bends. See `rescue` in the viewer.

## Place scenery

Use `prop(kind)` for the entries below. Use `Pose {}` for static models and `prop_pose(kind, seconds, flag_down)` for movable props. Local Y = 0 is the support plane.

| Kind | Placement and controls |
|---|---|
| `.PearTree`, `.Broadleaf`, `.Bush` | Centre the trunk or foliage at the origin. Allow room for the root flare |
| `.Mailbox` | Slot faces +Z. Move `flag_down` from 0 to 1 for delivery. `FLAG` identifies the hinged part |
| `.Windmill` | Door faces +Z. Four sail parts starting at `FIRST_BLADE` share a pivot and rotate at 0.44 rad/s |
| `.Arch`, `.Wall` | Align along X. The arch opening is centred at X = 0 |
| `.Counter`, `.SortingShelves` | Place with their customer or cubby side facing +Z |
| `.Fence`, `.Signpost` | The fence spans about 3 m along X. The sign points along +X |
| `.Lantern`, `.Crate` | Place the base on the ground, a shelf or another crate |
| `.Bridge` | Centre between the landings. Ends lie at X = ±3 m. The planks sag towards the middle |

`island(Island { ... })` creates a seeded island centred in XZ with its walking surface at Y = 0. Set `ground` to `.Meadow`, `.Trail` for a path along X, or `.Courtyard` for paving. The grass lip extends past the nominal dimensions. Minimum width and depth are 1 m and minimum thickness is 0.9 m. `cloud()` builds a low bank of billows for the horizon. Both use `Pose {}`.

## Check changes

```sh
just test sky-post/models/mesh_tests.blood sky-post/models/poses_tests.blood sky-post/models/props_tests.blood sky-post/models/islands_tests.blood
```

When changing the carriers, include `sky-post/bot_tests.blood` and `sky-post/swing_tests.blood`. Inspect the PNGs for cloth intersections, face readability and alignment of the rope with the hands.
