// Plays the real Wasm without a browser: a game to the end, taps, saves and broken saves. Run it with "just quiz-night-test-web".
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { structs } from "../../engine/web/tools/layout.mjs";
import { shader } from "../../engine/web/tools/shader.mjs";
import { focus } from "./focus.mjs";
import { layers, paintings } from "./pictures.mjs";
import { texts } from "./texts.mjs";

const source = name => readFileSync(name, "utf8");
const {Label, Mouse, Snapshot} = structs;

// The last pass still has the places that the blur and the sliding card change.
assert.match(shader(1, {clay: true, mixed: true, finish: focus}), /const MIXED = true;/);
assert.match(shader(1, {clay: true}), /const MIXED = false;/);

const asked = [...["engine/web/loop.mjs", "engine/web/device.mjs", "quiz-night/web/index.html"].map(source).join("\n")
    .matchAll(/say\.(\w+)|hint: "(\w+)"|{{(\w+)}}|"(needs_\w+)"/g)].map(match => match.slice(1).find(Boolean));
assert.ok(asked.length > 15);
for (const name of asked) assert.ok(texts[name]?.trim(), "no text for " + name);
for (const path of [...layers.large, ...layers.small]) assert.ok(paintings.has(path), path);

const module = new WebAssembly.Module(readFileSync("build/quiz.wasm"));
const ESCAPE = 53n, ENTER = 36n, LEFT = 123n, DOWN = 125n;

function open({saved = "", volume = "", touch = 0, canFill = 1, canSave = true, wide = 1280, high = 720} = {}) {
    let wasm, input = {}, labels = [], pictures = 0;
    const memory = () => wasm.memory.buffer;
    const text = (at, length) => new TextDecoder().decode(new Uint8Array(memory(), at, length));
    const kept = {}, now = {name: undefined};
    const calls = {
        quiz_error: (at, length) => { throw Error(text(at, length)); },
        quiz_save(at, length, sound, bytes) { if (canSave) Object.assign(kept, {game: text(at, length), volume: text(sound, bytes)}); return Number(canSave); },
        quiz_name: (at, length, ...box) => { now.name = {text: text(at, length), box}; },
        quiz_text_height: (at, length, size) => size,
        engine_host_poll(at) {
            const data = new DataView(memory(), at, Snapshot.bytes), {key, tap} = input;
            new Uint8Array(memory(), at, Snapshot.bytes).fill(0);
            data.setBigUint64(Snapshot.keys + (key >= 64n ? 8 : 0), key === undefined ? 0n : 1n << (key % 64n), true);
            data.setUint32(Snapshot.width, wide, true);
            data.setUint32(Snapshot.height, high, true);
            if (tap) {
                data.setFloat32(Snapshot.mouse + Mouse.pressed_x, tap[0], true);
                data.setFloat32(Snapshot.mouse + Mouse.pressed_y, tap[1], true);
                data.setUint32(Snapshot.mouse + Mouse.has_pressed, 1, true);
            }
            input = {};
        },
        engine_host_write(at, count, words, length) {
            const data = new DataView(memory(), at, count * Label.bytes), all = new Uint8Array(memory(), words, length);
            labels = Array.from({length: count}, (_, n) => {
                const from = n * Label.bytes, start = data.getUint32(from + Label.start, true);
                return {words: new TextDecoder().decode(all.slice(start, start + data.getUint32(from + Label.length, true))),
                    box: [0, 4, 8, 12].map(byte => data.getFloat32(from + Label.rect + byte, true))};
            }).filter(({words}) => words);
        },
        engine_host_load_image: (at, length) => { assert.ok(paintings.has(text(at, length)), text(at, length)); return ++pictures; },
        engine_host_upload: () => 1, engine_host_draw: () => 1, engine_host_error: () => 0n, engine_host_audio_room: () => 0n, engine_host_write_audio() {},
        engine_host_toggle_fullscreen() {}, engine_host_show_pointer() {}, engine_host_stay_awake() {},
    };
    const env = Object.fromEntries(WebAssembly.Module.imports(module).map(({name}) => [name, calls[name] ?? (() => { throw Error("Not a call of the browser: " + name); })]));
    wasm = new WebAssembly.Instance(module, {env}).exports;
    wasm.__wasm_call_ctors?.();
    function lend(parts, call) {
        const places = parts.flatMap(part => {
            const bytes = typeof part === "string" ? new TextEncoder().encode(part) : part, at = wasm.blood_alloc(bytes.length + 1, 16);
            new Uint8Array(memory(), at, bytes.length).set(bytes);
            return [at, bytes.length];
        });
        return call(...places);
    }
    const decks = ["adults", "children"].map(name => readFileSync("quiz-night/questions/" + name + ".tsv"));
    const game = lend([saved, volume, ...decks], (...parts) => wasm.quiz_start(...parts, 99n, touch, canFill));
    wasm.quiz_pixels(game, wide, high, 0, 0, 1, 1);
    const tick = (count = 1) => { let state; for (let n = 0; n < count; n++) state = wasm.quiz_tick(game, 1 / 30); return state; };
    const words = () => labels.map(label => label.words);
    const press = key => { input = {key}; tick(); return tick(12); };
    function tap(wanted) {
        tick(12);
        const label = labels.find(({words}) => wanted instanceof RegExp ? wanted.test(words) : words === wanted);
        assert.ok(label, wanted + " is not among " + words().join(" | "));
        const [x, y, w, h] = label.box;
        input = {tap: [x + w / 2, y + h / 2]};
        return tick(2);
    }
    tick(2);
    return {press, tap, tick, words, now, kept, turn: () => JSON.parse(kept.game), rename: name => lend([name], (at, length) => wasm.quiz_rename(game, at, length)), close: () => wasm.quiz_close(game)};
}

// Nothing is kept before anybody does something, and Back on the first screen belongs to the browser.
let one = open();
assert.equal(one.tick(), 0);
assert.ok(one.words().includes("Partida nueva") && !one.words().some(words => /Cerrar|Continuar/.test(words)));
one.press(ENTER);
assert.equal(one.tick(), 1);
for (let n = 0; n < 4; n++) one.press(LEFT);
one.press(ENTER);
assert.ok(one.now.name.box[2] > 100, "somewhere to write");
one.rename("  Íñigo  [2:x] ñandú larguísimo ");
one.tick(2);
for (let n = 0; n < 3; n++) one.press(ENTER);
const {name} = one.turn().players[0];
assert.ok(name.startsWith("Íñigo") && [...name].length <= 12 && !name.includes("["), name);
assert.equal(one.now.name.box[2], 0, "nowhere to write");
one.press(ENTER);
assert.equal(one.turn().phase, "Pass");

// The rest with the keyboard, right every time, until somebody wins. Each step can be closed and opened again.
let steps = 0;
for (; one.turn().phase !== "Winner" && steps < 400; steps++) {
    const {phase, card, cursor} = one.turn();
    if (phase === "Question" && cursor !== card.right) one.press(DOWN);
    else if (phase === "Walk") one.tick(20);
    else one.press(ENTER);
    one.tick(40);
    if (steps % 5 === 4) {
        const {game: saved, volume} = one.kept;
        const before = JSON.parse(saved);
        one.close();
        one = open({saved, volume});
        if (before.phase === "Winner") break;
        assert.ok(one.words().includes("Continuar"), before.phase);
        one.press(ENTER);
        const {phase, turn, card} = one.turn();
        assert.deepEqual({phase, turn, card}, {phase: before.phase, turn: before.turn, card: before.card});
    }
}
assert.ok(steps > 8 && steps < 400, "steps: " + steps);

// The same by touch on a phone: an answer needs a second tap, a choice of a menu does not.
const seated = {phase: "Question", count: 2, seated: true, goal: 3, turn: 0, cursor: 2, die: 4, step: 0, category: 0,
    card: {prompt: "¿Uno?", answers: ["A", "B", "C", "D"], right: 1}, is_final: false, awarded: false, seed: 7,
    players: ["Ana", "Leo", "c", "d", "e", "f", "g", "h"].map((name, piece) => ({name, piece, child: false, deck_chosen: true, space: 36, earned: 0})),
    piles: Array.from({length: 12}, () => ({used: [], carried: 0}))};
const phone = {touch: 1, canFill: 0, wide: 844, high: 390, saved: JSON.stringify(seated)};
let hand = open(phone);
hand.tap("Continuar");
hand.tap("A");
assert.deepEqual([hand.turn().phase, hand.turn().cursor], ["Question", 0]);
hand.tap("B");
hand.tap("B");
assert.deepEqual([hand.turn().phase, hand.turn().players[0].earned], ["Reveal", 1]);
hand.press(ESCAPE);
assert.ok(hand.words().includes("Pausa") && !hand.words().includes("Pantalla completa"), "no button for what an iPhone cannot do");
assert.ok(!hand.words().some(words => /\[/.test(words)), "a finger reads no keys");
hand.tap("Volver al inicio");
assert.equal(hand.tick(), 0);
hand.close();

// Two quick taps never fall through to the next screen.
hand = open(phone);
hand.tap("Continuar");
hand.tap("B");
hand.tap("Confirmar");
assert.equal(hand.turn().phase, "Reveal");

// Without storage one can still play, and reads that nothing stays. A broken save starts again.
one = open({canSave: false});
one.press(ENTER);
one.press(LEFT);
assert.ok(one.words().includes("No se ha podido guardar"));
for (const saved of ["{", "null", JSON.stringify({...seated, turn: 9}), JSON.stringify({...seated, players: []})]) {
    one = open({saved, volume: "loud"});
    assert.ok(one.words().includes("Partida nueva") && !one.words().includes("Continuar"), saved.slice(0, 40));
}
console.log("The browser game plays, saves and comes back:", steps, "steps");
