export PATH := env("HOME") / ".blood/bin:" + env("PATH")

shim := "engine/mac/host.m engine/mac/haptics.m engine/mac/haptics.h engine/mac/haptics_tests.m engine/mac/joy_con_tests.m"

[group('Workspace')]
default:
    @just --list

# Each game keeps its own recipes. All recipes run from the workspace root.
import 'sky-post/justfile'
import 'night-toys/justfile'
import 'quiz-night/justfile'

# Install the pinned Blood compiler into ~/.blood
[group('Workspace')]
setup:
    sh tools/setup.sh

# Type-check and check ownership
[group('Workspace')]
check:
    blood check

[group('Workspace')]
lint:
    blood lint
    node sky-post/tools/stray_texts.mjs
    xcrun clang-format --dry-run --Werror {{ shim }}

# Blood 0.0.22 has no formatter, so this only tidies whitespace in .blood files
[group('Workspace')]
fmt:
    git ls-files -z --cached --others --exclude-standard '*.blood' | xargs -0 perl -pi -e 's/[ \t]+$//'
    xcrun clang-format -i {{ shim }}

# All tests, or one file: just test engine/physics_tests.blood
[group('Workspace')]
test *target:
    blood test {{ target }}

# Exercise the native controller adapter with fake devices, without opening a window or driving a motor.
[group('Workspace')]
test-mac-haptics:
    mkdir -p build
    xcrun clang -std=c23 -Wall -Wextra -Werror -fobjc-arc -framework AppKit -framework GameController -framework CoreHaptics -framework QuartzCore engine/mac/haptics_tests.m -o build/test-mac-haptics
    ./build/test-mac-haptics

# Replay the reports of a Joy-Con whose other half goes and comes back, without a window or a real one.
[group('Workspace')]
test-mac-joy-con:
    mkdir -p build
    xcrun clang -std=c23 -Wall -Wextra -Werror -fobjc-arc -framework AppKit -framework AVFAudio -framework Metal -framework GameController -framework CoreHaptics -framework QuartzCore -framework IOKit -framework ImageIO -framework UniformTypeIdentifiers engine/mac/joy_con_tests.m engine/mac/haptics.m -o build/test-mac-joy-con
    ./build/test-mac-joy-con

# Build all native games and the engine sandbox.
[group('Workspace')]
build: _build-sky-post _build-night-toys
    blood build sandbox.main -o build/sandbox

# Run the engine sandbox. Options: --demo, --shots DIR, --frames N, --crowd N
[group('Workspace')]
sandbox *args: build
    ./build/sandbox {{ args }}

# Rewrite engine/mac/types.h after changing a struct shared with C
[group('Workspace')]
types:
    mkdir -p build
    blood run engine.gen.main > build/types.h
    mv build/types.h engine/mac/types.h

# Check the home page, game resources and the test runner used before publication.
[group('Workspace')]
test-pages:
    node tools/tests/home.test.mjs
    node tools/tests/game.test.mjs
    node tools/tests/published.test.mjs

# Produce the static site without changing the locally served game.
[group('Workspace')]
pages: test-pages
    node tools/pages.mjs

# Serve the local build of the sky post on loopback. Options: --port N, --address A, --root DIR, --name NAME
[group('Workspace')]
serve-web *args:
    node engine/web/tools/serve.mjs {{ args }}
