export PATH := env("HOME") / ".blood/bin:" + env("PATH")

shim := "engine/mac/host.m"

default:
    @just --list

# Install the pinned Blood compiler into ~/.blood
setup:
    sh tools/setup.sh

# Type-check and check ownership
check:
    blood check

lint:
    blood lint
    xcrun clang-format --dry-run --Werror {{ shim }}

# Blood 0.0.22 has no formatter, so this only tidies whitespace in .blood files
fmt:
    git ls-files -z --cached --others --exclude-standard '*.blood' | xargs -0 perl -pi -e 's/[ \t]+$//'
    xcrun clang-format -i {{ shim }}

# All tests, or one file: just test engine/physics_tests.blood
test *target:
    blood test {{ target }}

build:
    mkdir -p build
    blood build sky_post.main -o build/sky-post
    blood build sandbox.main -o build/sandbox

# The game with browser imports. Keep compiler output away from the live server.
wasm:
    #!/bin/sh
    set -eu
    if [ -z "${BLOOD_WASM_LD:-}" ] && ! command -v wasm-ld >/dev/null; then
        host=$(rustc -vV | sed -n 's/^host: //p')
        export BLOOD_WASM_LD="$(rustc --print sysroot)/lib/rustlib/$host/bin/gcc-ld/wasm-ld"
        test -x "$BLOOD_WASM_LD" || { echo "Set BLOOD_WASM_LD to wasm-ld" >&2; exit 1; }
    fi
    mkdir -p build
    blood build web.start --target wasm32-unknown --emit cdylib -o build/game.wasm

# Run the real Wasm simulation through delivery without a GPU.
test-web: wasm
    node web/test.mjs

# Bundle all maps. Set WEB_ROOT to stage a build away from a running game.
web: wasm
    node web/art.mjs
    node web/build.mjs

# Produce the static site without changing the locally served game.
pages: wasm
    node web/pages.mjs

serve-web:
    node web/serve.mjs

# The same cues as just play --shots. Add a map name and one or more --visit positions.
web-shots dir *places:
    node web/shots.mjs "{{ dir }}" {{ places }}

# Bind only to this Mac's Tailscale IPv4, supplied as REPORT_ADDRESS.
serve-report:
    @test -n "${REPORT_ADDRESS:-}" || { echo "Set REPORT_ADDRESS first" >&2; exit 1; }
    node web/serve.mjs --report

# Play the game. Options: --demo, --shots DIR, --frames N, --mute
play *args: build
    ./build/sky-post {{ args }}

# Film a short reel into DIR: reel.mp4 at 1920x1080, 60 frames per second. The cuts are in sky-post/cuts. Needs ffmpeg
reel dir cut="sky-post/cuts/maps.cut":
    mkdir -p build
    blood build sky_post.main --release -o build/sky-post
    sh tools/reel.sh {{ dir }} {{ cut }}

# A scripted person next to the solo companion, as text: just rehearse pia upper slow 200 260
rehearse *args:
    mkdir -p build
    blood build sky_post.rehearsal.main -o build/rehearsal
    ./build/rehearsal {{ args }}

# Scripted people of every kind on the airship, as text: two, two swapped, and each carrier alone
sweep-storm:
    mkdir -p build
    blood build sky_post.storm.sweep.main --release -o build/sweep-storm
    for party in 0 1 2 3; do for part in whole stops; do ./build/sweep-storm $party $part 2>&1 & done; done; wait

# Scripted people of every kind on the moon, as text: two, two that differ, and each carrier alone
sweep-moon:
    mkdir -p build
    blood build sky_post.moon_sweep.main --release -o build/sweep-moon
    for party in 0 1 2 3; do ./build/sweep-moon $party 2>&1 & done; wait

# Scripted people of every kind through the winter, as text: two, and each carrier alone
sweep-winter:
    mkdir -p build
    blood build sky_post.winter_sweep.main --release -o build/sweep-winter
    for party in 0 1 2; do for half in 0 1; do ./build/sweep-winter $party $half 2>&1 & done; done; wait

# Scripted people of every kind through the desert, two or alone, from the start and from every checkpoint
sweep-desert:
    mkdir -p build
    blood build sky_post.desert_sweep.main --release -o build/sweep-desert
    for party in 0 1 2; do for half in 0 1; do ./build/sweep-desert $party $half 2>&1 & done; done; wait

# Scripted people of every kind at the bottom of the sea, as text: two, and each carrier alone
sweep-sea:
    mkdir -p build
    blood build sky_post.sea.sweep.main --release -o build/sweep-sea
    for party in 0 1 2; do for part in whole stops; do ./build/sweep-sea $party $part 2>&1 & done; done; wait

# Scripted people of every kind through the giant forest, as text: two, and each carrier alone
sweep-forest:
    mkdir -p build
    blood build sky_post.forest_sweep.main --release -o build/sweep-forest
    for party in 0 1 2; do for manner in 0 1 2 3; do echo $party $manner; done; done | xargs -P 6 -L 1 ./build/sweep-forest 2>&1

# Every sound on its own and the bot's way through every map, as files in DIR
audition dir:
    mkdir -p build
    blood build sky_post.audition.main --release -o build/audition
    for part in sounds airs islands roofs winter storm desert forest; do ./build/audition {{ dir }} $part & done; wait

# Run the engine sandbox. Options: --demo, --shots DIR, --frames N, --crowd N
sandbox *args: build
    ./build/sandbox {{ args }}

# Rewrite engine/mac/types.h after changing a struct shared with C
types:
    mkdir -p build
    blood run engine.gen.main > build/types.h
    mv build/types.h engine/mac/types.h

# Scripted people on the cables of the city of roofs, as a table
sweep:
    mkdir -p build
    blood build --release sky_post.ride_sweep.main -o build/sweep
    for party in 0 1 2 3; do for manner in 0 1 2 3 4; do echo $party $manner; done; done | xargs -P 8 -L 1 ./build/sweep 2>&1

# One of those games from a checkpoint, second by second. Party 0 is two, 2 Pía alone, 3 Olmo alone. Manner 0 normal, 1 slow, 2 clumsy, 3 mashing, 4 idle
sweep-from checkpoint party manner:
    mkdir -p build
    blood build --release sky_post.ride_sweep.main -o build/sweep
    ./build/sweep {{ checkpoint }} {{ party }} {{ manner }}
