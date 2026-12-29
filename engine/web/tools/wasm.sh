#!/bin/sh
# Links a game for the browser: wasm.sh ENTRY OUTPUT. Uses wasm-ld, or the one that comes with Rust.
set -eu
if [ -z "${BLOOD_WASM_LD:-}" ] && ! command -v wasm-ld >/dev/null; then
    host=$(rustc -vV | sed -n 's/^host: //p')
    export BLOOD_WASM_LD="$(rustc --print sysroot)/lib/rustlib/$host/bin/gcc-ld/wasm-ld"
    test -x "$BLOOD_WASM_LD" || { echo "Set BLOOD_WASM_LD to wasm-ld" >&2; exit 1; }
fi
mkdir -p "$(dirname "$2")"
exec blood build "$1" --target wasm32-unknown --emit cdylib -o "$2"
