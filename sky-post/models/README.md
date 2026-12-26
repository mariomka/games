# Correo del cielo model kit

All geometry lives in `sky_post.models`. The game and [viewer.blood](viewer.blood) both use [the same renderer adapter](../cast.blood). The model builders are independent of the Metal host.

## Inspect the models

Run these recipes from the workspace root on macOS.

```sh
just -f sky-post/models/justfile view
just -f sky-post/models/justfile shots /private/tmp/sky-model-review 1 83
just -f sky-post/models/justfile distant /private/tmp/sky-model-far 1 83
just -f sky-post/models/justfile rehearse /private/tmp/sky-model-contacts
just -f sky-post/models/justfile visits /private/tmp/sky-model-route 131 216 350 481
```

Left and right arrows change sheets. A and D turn the model or orbit a scene. W and S tilt the camera. Space pauses the clock. Escape closes the viewer. The gallery recipes accept an inclusive range, print vertex counts and close after saving PNGs. The default range covers all 83 sheets. `rehearse` shows the ten stamp designs and nine interactions from three angles each. It uses the game's controls, physics and renderer without opening a save file. `visits` opens the game at the checkpoint before each X coordinate.

| Sheets | What to inspect |
|---|---|
| 01–04 | Front, profile, back, faces, satchels and the optional letter |
| 05–10 | Run, jump, fall, brace, hang, climb, land, celebrate and blink |
| 11–13 | Orchard, sorting office and mill yard with carriers for scale |
| 14–27 | Two angles on the first 14 props in `PROPS` order |
| 28–29 | Trail surface and underside of the islands |
| 30–34 | Summit, courtyard, windmill, bridge and rope rescue |
| 35–46 | Barge, pulleys, windmill platforms, lamps and hollow plants |
| 47–55 | Street furniture, creatures, letter and stamp |
| 56–68 | Flowering trees, shrubs, rocks, flowers, fences and cloth |
| 69–78 | Idles, turns, skids, gestures, ledges, loads and anticipation |
| 79–80 | Shoulder lifts and crate contact |
| 81–83 | The four cats, cats at rest and cats on the move |

## Draw a model

Build each mesh once, then resample the pose for each frame. Positions use metres, +Y up, +Z forward. Put the root at the feet. For the existing game, subtract `sky_post.crew.TUNING.half_height()` from the body's centre Y.

```blood
let pia = sky_post.models.carrier(.Pia)
let olmo = sky_post.models.carrier(.Olmo)
let running = sky_post.models.pose(.Pia, sky_post.models.Motion {
    action: .Run, seconds: time, stride: distance * 2.95, speed: 0.9, look: 0.15, letter: true,
})
let mill = sky_post.models.prop(.Windmill)
let sails = sky_post.models.prop_pose(.Windmill, time, 0.0)
let trail = sky_post.models.island(sky_post.models.Island {
    width: 12.6, depth: 7.4, thickness: 5.2, seed: 9, ground: .Trail,
})
```

Each `Model.surfaces` entry contains local positions, unit normals, UVs and zero-based `u32` triangle indices with counterclockwise front faces. The UVs are local shape parameters. Colour comes from packed sRGB `surface.color` (`0xRRGGBB`). The helper `rgb` returns the three channels in the range 0–1. Use a distinct outline group per model instance plus `surface.ink` for internal contours. The cast adapter packs colours per vertex and uploads one mesh per joint.

Read `pose.parts[surface.part]` and skip invisible parts. Apply `part.point(position)` and `part.normal(normal)`, then the root yaw and placement. These transforms already include the parent chain. On the GPU, scale the point, rotate, then translate. Divide the normal by the scale before rotating and normalising it.

## Drive the carriers

Pass continuous time in seconds to `Motion.seconds` for blinking, movement and cloth. Set `elapsed` to seconds since entering the current action. `look` turns the head by up to 1.2 radians each way. `letter` reveals the wax-sealed envelope in the satchel. On an action change pass the previously displayed joints, the next pose's joints and a progress value from zero to one to `blend(who, from, to, progress)`. The 28 joints are shared by `carrier(who)` and `far_carrier(who)`. See [the actor](../actor.blood) for the controls, head turns and landing force.

| Action | Motion |
|---|---|
| `.Idle` | Breathing and small shifts of weight |
| `.Run` | `stride` gives the phase in radians from distance covered. `speed` sets amplitude from 0 to 1 |
| `.Jump` | Takeoff stretch relaxes as `elapsed` increases |
| `.Fall` | Arms out, scarf up and startled eyes |
| `.Blown` | Thrown up by smoke: arms and legs flail and the coat stands up. The actor tips the whole figure over |
| `.Brace` | Wide planted stance with the hands in front, facing the pull |
| `.Hang` | Paired overhead grip and swinging legs |
| `.Climb` | Hands trade places on the rope as the opposite knee lifts. `stride` gives the phase in radians |
| `.Land` | Deepest compression at 0.085 seconds, recovered at 0.345 seconds |
| `.Celebrate` | Repeated hops, raised arms and smiling closed eyes |
| `.Tired`, `.Cheerful` | Catching breath after a run and a lighter idle |
| `.Turn`, `.Skid` | Signed `turn` from −1 to +1 controls the pivot. Braking plants the feet |
| `.HighFive` | `side` chooses the arm. Set `span` to half the gap in local metres and `meet_height` to the palm height |
| `.Sit`, `.Wave` | Use `SEAT_HEIGHT` and `SEAT_SPACING` for two seats. Waving can carry a letter |
| `.LedgeGrab`, `.Push` | Hands reach up or forward. `parcel` gives the local midpoint between palms on a crate |
| `.Carry` | Both hands hold a letter. Blending swings it around the outside of the coat |
| `.Support`, `.Balance` | Align the upper carrier's feet with `support_height(base)` |

`hitch(pose.parts)`, `grip(pose.parts, 0)` and `grip(pose.parts, 1)` return the knot on the brass ring and two palm centres in model space. Apply the same root yaw and placement as the mesh. Use the ring and hands for the visible rope, retaining the game's existing physical anchors and bends. See `rescue` in the viewer.

`hold_on(who, joints, hands, feet)` puts gloves and boots on given points over any pose. See [climbing.blood](../climbing.blood), which chooses the points.

## Draw a cat

Build `cat(coat)` once per coat and pass a `CatMotion` to `cat_pose`. `posture`, `from` and `shown` blend between any two of `POSTURES`. A full turn of `stride` covers four times `WALK_REACH` times the drawn size, so paws stay on the ground. `look` and `rise` aim the head, and `awake` lifts it from `.Curl`.

## Place scenery

Use `prop(kind)` or `far_prop(kind)` for all 48 entries of `PROPS`. Use `Pose {}` for static models and `prop_pose(kind, seconds, flag_down)` for movable props. Local Y = 0 is the support plane.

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
| `.Barge`, `.Basket`, `.SailPlatform`, `.LeafPlatform` | The top centre is the walking surface. Use `barge(size)` to fit a collision deck |
| `.Pulley`, `.Counterweight`, `.MillWheel` | Place on the axle or suspension point. The mill wheel has four spokes around its origin |
| `.GlowLantern`, `.LampPost`, `.Bellflowers`, `.GlowFern`, `.GlowCaps` | Separate the frame or stems from luminous parts when uploading |
| `.Bench`, `.Bell`, `.MailPipe`, `.Windsock` | Use the bench seat constants. Windsock strength runs from 0 to 1 |
| `.Pigeon`, `.Sheep`, `.Fireflies` | Time drives the loops. The last parameter sets pigeon flight from perched to airborne |
| `.Letter`, `.Stamp` | Centre on the pickup. Use `stamp_paper()` with the album art for a curled print |
| `.Willow`, `.Apricot`, `.Rosehip`, `.Hydrangea` | Plant at the centre of the base. The scenery batches add leaf and blossom cards |
| `.Boulder`, `.RockCluster`, `.Daisies`, `.Poppies`, `.Lupines` | Ground-level clusters for the path edges |
| `.PicketFence`, `.RopeFence`, `.WashingLine`, `.Bunting` | Run along X. Time folds the cloth while the cable stays fixed |

`island(Island { ... })` creates a seeded island centred in XZ with its walking surface at Y = 0. Set `ground` to `.Meadow`, `.Trail` for a path along X, or `.Courtyard` for paving. The grass lip extends past the nominal dimensions. Minimum width and depth are 1 m and minimum thickness is 0.9 m. `cloud()` builds a low bank of billows for the horizon. Both use `Pose {}`.

## Check changes

```sh
just test sky-post/models/mesh_tests.blood sky-post/models/poses_tests.blood sky-post/models/distance_tests.blood
just test sky-post/models/actor_tests.blood sky-post/models/gesture_tests.blood sky-post/models/rehearsal_tests.blood
```

When changing the carriers, include `sky-post/bot_tests.blood`, `sky-post/swing_tests.blood` and `sky-post/route_tests.blood`. Inspect the PNGs for cloth intersections, face readability and alignment of the rope with the hands.
