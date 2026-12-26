export PATH := env("HOME") / ".blood/bin:" + env("PATH")

shim := "engine/mac/host.m"

[group('Workspace')]
default:
    @just --list

# Each game keeps its own recipes. All recipes run from the workspace root.
import 'sky-post/justfile'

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

# Build all native games and the engine sandbox.
[group('Workspace')]
build: _build-sky-post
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

# Produce the static site without changing the locally served game.
[group('Workspace')]
pages: wasm
    node sky-post/web/pages.mjs

# Serve the local game on loopback.
[group('Workspace')]
serve-web:
    node engine/web/tools/serve.mjs

# Bind only to this Mac's Tailscale IPv4, supplied as REPORT_ADDRESS.
[group('Workspace')]
serve-report:
    @test -n "${REPORT_ADDRESS:-}" || { echo "Set REPORT_ADDRESS first" >&2; exit 1; }
    node engine/web/tools/serve.mjs --report
