// Exercise the compiled program, including the ABI, in V8 without a display or audio device.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { buildChapter } from "./chapter.mjs";
import { panoramaId, phoneLayer } from "./pictures.mjs";
import { saveSlots } from "../../engine/web/storage.mjs";
import { packer } from "../../engine/web/packed.mjs";
import { structs } from "../../engine/web/tools/layout.mjs";
import { controllers } from "../../engine/web/controllers.mjs";
import { Fingers } from "../../engine/web/touch.mjs";
import "../../engine/web/tests/controllers.test.mjs";
import "../../engine/web/tests/display.test.mjs";
import "../../engine/web/tests/language.test.mjs";
import "../../engine/web/tests/page.test.mjs";
import "../../engine/web/tests/touch.test.mjs";
import { shader } from "../../engine/web/tools/shader.mjs";

const metal = readFileSync("engine/shader.blood", "utf8");
assert.throws(() => shader(panoramaId, {metal: metal.replace("ICE = 17", "ICE = 23")}), /Metal changed/);
const wgsl = shader(panoramaId);
const phone = shader(panoramaId, {phone: true});
assert.match(wgsl, /var shapes: texture_multisampled_2d<f32>/);
assert.match(phone, /var shapes: texture_2d<f32>/);
assert.match(phone, /const MULTISAMPLED = false/);
for (const name of ["gathered", "snowy", "icy", "woven", "barren", "northern_lights"]) {
    assert.equal(wgsl.split("fn " + name + "(").length, 2, name + " must have one definition");
    assert.ok(wgsl.split(name + "(").length >= 3, name + " must be called");
}

const module = new WebAssembly.Module(readFileSync("build/game.wasm"));
const decoder = new TextDecoder();
const maps = ["islands", "winter", "storm", "roofs", "desert", "forest", "sea", "moon", "circus", "sorting", "mine", "volcano"];
// How many there were before the third season.
const EARLIER = 8;
const {load, save} = saveSlots("correo-del-cielo.v1", maps.length, [EARLIER]);
const memory = new Map();
Object.defineProperty(globalThis, "localStorage", {value: {getItem: key => memory.get(key) ?? null,
    setItem: (key, value) => memory.set(key, value)}});
const letter = "correo-del-cielo 1\nplace 4790\nletters 63\n";
const tale = "correo-del-cielo 1\nmap islands\nbegun 1\nseen 1\n";
assert.deepEqual(load(), ["", ""]);
const shelves = maps.map((_, n) => letter.replace("4790", String(n + 1))).join("|");
save(shelves, tale);
assert.deepEqual(load(), [shelves, tale]);
assert.deepEqual(JSON.parse(memory.get("correo-del-cielo.v1")), [...shelves.split("|"), tale]);
// A record of the first two seasons keeps every game, and the third season starts empty.
memory.set("correo-del-cielo.v1", JSON.stringify([...shelves.split("|").slice(0, EARLIER), tale]));
assert.deepEqual(load(), [[...shelves.split("|").slice(0, EARLIER), "", "", "", ""].join("|"), tale]);
save(shelves, tale);
const separate = saveSlots("second", 2);
assert.deepEqual(separate.load(), ["", ""]);
separate.save("one|two", "story");
assert.deepEqual(separate.load(), ["one|two", "story"]);
assert.deepEqual(load(), [shelves, tale]);
const denied = saveSlots("second", 2);
assert.deepEqual(denied.load(), ["one|two", "story"]);
const getItem = localStorage.getItem;
const warn = console.warn;
try {
    localStorage.getItem = () => { throw new DOMException("Read denied", "SecurityError"); };
    console.warn = () => {};
    assert.deepEqual(denied.load(), ["", ""]);
    assert.equal(denied.save("empty|run", "new"), false, "refuse to overwrite a save that could not be read");
} finally {
    localStorage.getItem = getItem;
    console.warn = warn;
}
assert.deepEqual(denied.load(), ["one|two", "story"]);
assert.equal(denied.save("one|two", "story"), true);
const earlier = {key: "second", oldValue: null, newValue: JSON.stringify(["three", "four", "story"]), storageArea: localStorage};
assert.equal(separate.conflict({...earlier, key: "another"}), undefined);
assert.equal(separate.conflict({...earlier, storageArea: {}}), undefined);
assert.equal(separate.conflict({...earlier, newValue: null}), undefined);
assert.equal(separate.conflict({...earlier, newValue: memory.get("second")}), undefined);
assert.equal(separate.conflict({...earlier, oldValue: memory.get("second")}), undefined);
assert.deepEqual(separate.conflict(earlier), ["three|four", "story"]);
separate.save("one|four", "story");
assert.equal(separate.conflict(earlier), undefined, "already reconciled");
const overwritten = {...earlier, oldValue: memory.get("second")};
assert.deepEqual(separate.load(), ["one|four", "story"]);
separate.save("one|five", "story");
memory.set("second", earlier.newValue);
assert.equal(separate.conflict(overwritten), undefined, "another tab has moved on");
for (const broken of ["one|two", null, "x".repeat(8192)]) {
    memory.set("second", JSON.stringify([broken, "three", "story"]));
    assert.deepEqual(separate.load(), ["|three", "story"], "a damaged slot must not discard the other saves");
    memory.set("second", JSON.stringify(["one", "two", broken]));
    assert.deepEqual(separate.load(), ["one|two", ""]);
}
memory.set("second", JSON.stringify(["one", "story"]));
assert.deepEqual(separate.load(), ["", ""]);

// The page picks its language before the game is there, by the rule of `sky_post.languages.preferred`.
const languages = JSON.parse(readFileSync("build/page-texts.json", "utf8"));
const speakSource = readFileSync("engine/web/language.js", "utf8") + readFileSync("sky-post/web/speak.js", "utf8").replace("TEXTS", JSON.stringify(languages));
function openPage(preferred, record, list) {
    const nodes = new Map();
    const node = name => {
        if (!nodes.has(name)) nodes.set(name, {dataset: {}, src: "v-1/art/title-logo.webp",
            getAttribute(key) { return this[key]; }, setAttribute(key, value) { this[key] = value; }});
        return nodes.get(name);
    };
    const move = Object.assign(node("move"), {dataset: {action: "move"}});
    const document = {documentElement: {}, querySelector: node, querySelectorAll: () => [move]};
    const kept = {"games.language": list, "correo-del-cielo.v1": record === undefined ? undefined : JSON.stringify([record, "story"])};
    const localStorage = {getItem: key => kept[key] ?? null};
    const listeners = {}, location = {reloads: 0, reload() { this.reloads++; }};
    const page = runInNewContext(speakSource + "\npage", {document, localStorage, location, navigator: {languages: preferred},
        addEventListener: (name, listener) => { listeners[name] = listener; }});
    return {page, document, node, kept, location, comeBack: () => listeners.pageshow({persisted: true})};
}
const picks = [
    [["es"], "es"], [["es-MX"], "es"], [["es-419", "en"], "es"], [["ES_ar"], "es"], [["en"], "en"], [["en-GB", "es"], "en"],
    [["fr", "de-DE", "es-ES", "en"], "es"], [["fr-FR"], "en"], [["est"], "en"], [[], "en"], [undefined, "en"],
];
for (const [preferred, tag] of picks) assert.equal(openPage(preferred).page.say.tag, tag, preferred);
assert.equal(openPage(["en"], letter + "language es\n").page.say.tag, "es", "the choice goes before the browser");
assert.equal(openPage(["es"], letter + "language en\n").page.say.tag, "en");
assert.equal(openPage(["es"], letter).page.say.tag, "es", "a save from before there were languages");
{
    const {page, kept, location, comeBack} = openPage(["es"], letter, '{"tag":"en"}');
    assert.equal(page.say.tag, "en", "the choice made on the list of games");
    comeBack();
    assert.equal(location.reloads, 0);
    kept["games.language"] = '{"tag":"es"}';
    comeBack();
    assert.equal(location.reloads, 1, "the list has changed since");
}
assert.equal(openPage(["es"], letter + "language xx\n").page.say.tag, "es", "a language we no longer have");
{
    const {page, document, node} = openPage(["es"]);
    for (const say of [languages[1], languages[0]]) {
        page.speak(say.tag);
        assert.equal(document.documentElement.lang, say.tag);
        assert.equal(document.title, say.title);
        assert.equal(node('meta[name="description"]').content, say.description);
        assert.equal(node("main img").src, "v-1/art/" + say.logo + ".webp");
        assert.equal(node("p").dataset.failed, say.not_loaded);
        assert.equal(node("move")["aria-label"], say["buttons.move"]);
        const shown = [...nodeValues(node)];
        assert.ok(!shown.includes(undefined), "a text of the page is missing");
    }
    function* nodeValues(node) {
        yield* [node("canvas")["aria-label"], node("progress")["aria-label"], node("main img").alt];
        for (const name of ["p", "main a", "#wait", "#fullscreen"]) yield node(name).textContent;
    }
}
// Every name that the page and its errors ask for is there in every language.
const pageCode = ["engine/web/loop.mjs", "engine/web/device.mjs", "sky-post/web/game.mjs", "sky-post/web/index.html"].map(name => readFileSync(name, "utf8")).join("\n");
const asked = [...pageCode.matchAll(/say\.(\w+)|hint: "(\w+)"|{{(\w+)}}|"(needs_\w+)"/g)].map(match => match.slice(1).find(Boolean));
assert.ok(asked.length > 15);
for (const say of languages) for (const name of asked) assert.ok(say[name], say.tag + " has no " + name);

const {Snapshot, Pad, Mouse, Label, Frame, Pulse} = structs;

// Moving the cutout from left to right reveals more sky on that side. The original safe
// rectangle must keep the same world coordinates, even with the gesture bar below it.
function checkExtents(safe, full, left, top, width, height) {
    const near = (a, b) => assert.ok(Math.abs(a - b) < 0.00005, a + " != " + b);
    const x = (2 * left + 1278) / width - 1, y = 1 - (2 * top + 590) / height;
    for (let i = Frame.view_projection / 4; i < Frame.view_projection / 4 + 16; i += 4) {
        near(full[i] - x * full[i + 3], safe[i] * 1278 / width);
        near(full[i + 1] - y * full[i + 3], safe[i + 1] * 590 / height);
        near(full[i + 2], safe[i + 2]);
        near(full[i + 3], safe[i + 3]);
    }
    for (let i = 0; i < 3; i++) {
        const right = full[Frame.right / 4 + i], up = full[Frame.above / 4 + i];
        near(right * 1278 / width, safe[Frame.right / 4 + i]);
        near(up * 590 / height, safe[Frame.above / 4 + i]);
        near(full[Frame.forward / 4 + i] + x * right + y * up, safe[Frame.forward / 4 + i]);
    }
}

// Walls that people climb in the city of roofs: the face, the foot and the edge of each.
const walls = [[76, 9, 12.4], [306, 12.6, 19], [395, 13, 17.8], [404, 17.8, 22.2], [474, 16.8, 23.2]];

// The camera stands where the first, second and fourth rows of the projection are all zero.
function eyeOf(matrix) {
    const rows = [0, 1, 3].map(row => [0, 1, 2, 3].map(column => matrix[row + 4 * column]));
    const det = (a, b, c) => a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
    const all = det(...rows);
    return [0, 1, 2].map(axis => det(...rows.map(row => row.map((value, column) => column === axis ? -row[3] : value))) / all);
}

// Returns how many carriers are on a wall now, after checking that the building hides none of them.
function checkClimbers(data) {
    const eye = eyeOf(data.subarray(Frame.view_projection / 4));
    let climbers = 0;
    for (const index of [0, 1]) {
        const [x, y, z] = data.subarray(Frame.players / 4 + 4 * index);
        const wall = walls.find(([face, foot, top]) => x > face - 2.6 && x < face && y > foot + 0.5 && y < top);
        if (!wall) continue;
        climbers++;
        let hidden = 0;
        for (const high of [0.3, 0.9, 1.5]) for (const side of [-0.25, 0.25]) {
            // Where the line of sight goes through the face of the wall.
            const from = [x + side, y + high, z], t = (wall[0] - from[0]) / (eye[0] - from[0]);
            const isBehind = t > 0 && t < 1 && from[1] + t * (eye[1] - from[1]) < wall[2] && Math.abs(from[2] + t * (eye[2] - from[2])) < 4;
            if (isBehind) hidden++;
        }
        assert.ok(hidden <= 2, `the building hides a climber at ${x} ${y} ${z}`);
    }
    return climbers;
}

function checkPhoneView(data) {
    const matrix = data.subarray(Frame.view_projection / 4);
    for (const index of [0, 1]) {
        const [x, y, z] = data.subarray(Frame.players / 4 + 4 * index);
        const clip = (i, h) => x * matrix[i] + (y + h) * matrix[i + 4] + z * matrix[i + 8] + matrix[i + 12];
        const screenY = h => (1 - clip(1, h) / clip(3, h)) * 393 / 2;
        const head = screenY(2.1), feet = screenY(0);
        const middle = (1 + clip(0, 1) / clip(3, 1)) * 852 / 2;
        assert.ok(head > 58 && feet < 393 - 48, "a carrier is under the title or hint");
        assert.ok(middle > 150 && middle < 852 - 150, "a carrier is under a thumb");
        assert.ok(feet - head > 120, "the opening view is too distant on a phone");
    }
}

const assemble = (map, phone) => buildChapter(module, map, memory => packer(memory, phone, structs));
const built = new Map();
function landscape(map) {
    if (!built.has(map)) built.set(map, assemble(map, false));
    return built.get(map);
}
const same = assemble(4, true);
assert.deepEqual(same.words, landscape(4).words, "a phone draws from another landscape");
assert.equal(same.geometry.index.size, Math.ceil(landscape(4).geometry.index.size / 8) * 4);

for (const run of ["rumble", "climb", "tour", "journey", "tales", "touch", 0, 1, 2, 3]) {
    const mode = run === "climb" ? 1 : typeof run === "number" ? run : 0;
    let game, meshes = 0, batches = 0, frames = 0, keys = 0n, page = "", saved = "", peak = 0;
    let other = new Uint8Array(), savedStory, full = false, attempts = 0;
    const shots = new Set(), spoken = [];
    const fingers = run === "touch" ? new Fingers() : null;
    const hands = [{id: 17n, buttons: 0, x: 0}, {id: 9n, buttons: 0, x: 0}], effects = [];
    const pads = controllers(Pad, Snapshot);
    const targets = new Map();
    let tap, drift = 0, picture, phoneHeight = 393, commanded = 0n;
    let art, wanted, adopted, shown, expected = [];
    const wants = [];
    const read = (at, length) => decoder.decode(new Uint8Array(game.memory.buffer, at, length));
    const env = {
        ...Object.fromEntries(["sky_chapter", "sky_built", "engine_host_load_image", "engine_host_upload", "engine_host_keep"]
            .map(name => [name, () => assert.fail(name + " would stop the game to build a landscape")])),
        sky_want(map, isNow) {
            // It asks in every frame, and delivering twice does no harm.
            wanted = map < 0 || map === adopted ? undefined : map;
            const last = wants.at(-1);
            if (map >= 0 && (last?.[0] !== maps[map] || last[1] !== isNow)) wants.push([maps[map], isNow]);
        },
        sky_show() {
            const {geometry, plan} = landscape(shown = adopted);
            adopted = undefined;
            meshes = geometry.meshes.length - 1;
            batches = geometry.batches.length - 1;
            art = plan;
        },
        sky_expect(at, count) { expected = [...new Uint32Array(game.memory.buffer, at, count)].map(id => art.pages.get(id)); },
        engine_host_poll(at) {
            const view = new DataView(game.memory.buffer, at);
            view.setBigUint64(Snapshot.keys, keys, true);
            view.setUint32(Snapshot.width, fingers ? 852 : 1920, true);
            view.setUint32(Snapshot.height, fingers ? phoneHeight : 1080, true);
            if (run === "rumble") {
                view.setUint32(Snapshot.pad_count, hands.length, true);
                for (const [index, hand] of hands.entries()) {
                    const p = Snapshot.pads + index * Pad.bytes;
                    view.setBigUint64(p + Pad.id, hand.id, true);
                    view.setFloat32(p + Pad.stick_x, hand.x, true);
                    view.setUint32(p + Pad.buttons, hand.buttons, true);
                    view.setUint32(p + Pad.can_vibrate, 1, true);
                }
            }
            if (!fingers) return;
            view.setBigUint64(Snapshot.commanded, commanded, true);
            pads.poll(view, true, fingers);
            if (drift) {
                view.setUint32(Snapshot.pad_count, 2, true);
                view.setBigUint64(Snapshot.pads + Pad.bytes + Pad.id, 12n, true);
                view.setFloat32(Snapshot.pads + Pad.bytes + Pad.stick_x, drift, true);
            }
            view.setUint32(Snapshot.mouse + Mouse.has_pressed, tap ? 1 : 0, true);
            if (tap) {
                view.setFloat32(Snapshot.mouse + Mouse.x, tap[0], true);
                view.setFloat32(Snapshot.mouse + Mouse.y, tap[1], true);
                view.setFloat32(Snapshot.mouse + Mouse.pressed_x, tap[0], true);
                view.setFloat32(Snapshot.mouse + Mouse.pressed_y, tap[1], true);
                tap = undefined;
            }
        },
        engine_host_draw(frame, instances, count, draws, length) {
            assert.ok(count && length);
            if (fingers || run === "climb") picture = new Float32Array(game.memory.buffer, frame, Frame.bytes / 4).slice();
            frames++;
            return 1;
        },
        engine_host_write(labels, count, at, length) {
            page = read(at, length);
            if (!fingers) return;
            targets.clear();
            for (let i = 0; i < count; i++) {
                const label = new DataView(game.memory.buffer, labels + i * Label.bytes, Label.bytes);
                const text = read(at + label.getUint32(Label.start, true), label.getUint32(Label.length, true));
                const [x, y, w, h] = new Float32Array(game.memory.buffer, labels + i * Label.bytes + Label.rect, 4);
                targets.set(text, [x + w / 2, y + h / 2]);
            }
        },
        engine_host_show_pointer() {},
        engine_host_vibrate(id, at, count) {
            assert.equal(run, "rumble", "vibration without a capable controller");
            assert.equal(typeof count, "number");
            const view = new DataView(game.memory.buffer);
            const shape = Array.from({length: count}, (_, i) => {
                const p = at + i * Pulse.bytes;
                return [view.getUint32(p + Pulse.at, true), view.getUint32(p + Pulse.duration, true),
                    view.getFloat32(p + Pulse.low, true), view.getFloat32(p + Pulse.high, true)];
            });
            effects.push({id, shape});
        },
        engine_host_toggle_fullscreen() {},
        engine_host_audio_room() { return frames < 60 ? 735n : -1n; },
        engine_host_write_audio(at, length) {
            const samples = new Float32Array(game.memory.buffer, at, length);
            for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
        },
        engine_host_error() { assert.fail("host error"); },
        sky_error(at, count) { assert.fail(read(at, count)); },
        sky_read(at, count) {
            if (count) new Uint8Array(game.memory.buffer, at, count).set(other);
            return other.length;
        },
        sky_save(at, count, story, bytes) {
            assert.equal(mode, 0, "a demo tried to save");
            attempts++;
            if (full) return 0;
            saved = read(at, count);
            savedStory = read(story, bytes);
            return 1;
        },
        sky_speak(at, count) { spoken.push(read(at, count)); },
        sky_shot(at, count) { shots.add(read(at, count)); },
    };
    game = new WebAssembly.Instance(module, {env}).exports;
    game.__wasm_call_ctors?.();
    const book = run === "tales" ? new TextEncoder().encode(tale.replace("seen 1", "seen 65535"))
        : run === "journey" ? new TextEncoder().encode(tale) : null;
    const story = book ?? new Uint8Array(), tags = new TextEncoder().encode("ca-ES,es-ES,en");
    const at = game.blood_alloc(story.length + tags.length, 16);
    new Uint8Array(game.memory.buffer, at).set([...story, ...tags]);
    const handle = game.sky_start(mode, 0, 0, at, story.length, at + story.length, tags.length, run === "climb" ? maps.indexOf("roofs") : 0, -1);
    if (fingers || run === "climb") game.sky_pixels(handle, 1278, 590, 0, 0, 1278, 590);
    game.blood_free(at, story.length + tags.length);
    // The worker's part, done in no time.
    function deliver() {
        if (wanted === undefined) return;
        const {words} = landscape(wanted);
        const at = game.blood_alloc(words.byteLength, 16);
        new Uint32Array(game.memory.buffer, at, words.length).set(words);
        game.sky_adopt(handle, at, words.length);
        game.blood_free(at, words.byteLength);
        adopted = wanted;
        wanted = undefined;
    }
    function step(seconds = 1 / 60) {
        deliver();
        return game.sky_tick(handle, seconds);
    }
    assert.ok(handle);
    assert.equal(game.sky_present(handle, 0), 1);
    assert.equal(frames, 0, "drew without a landscape");
    if (mode === 0) {
        const press = key => {
            keys = 1n << BigInt(key);
            step();
            keys = 0n;
            step();
        };
        step();
        assert.match(page, /Partida nueva/);
        assert.match(page, /Mapas/);
        assert.doesNotMatch(page, /Salir/);
        if (run === "rumble") {
            const join = hand => { hand.buttons = 1; step(); hand.buttons = 0; step(); };
            for (let n = 0; n < 3; n++) press(1);
            press(49);
            assert.match(page, /Vibración del mando/);
            for (let n = 0; n < 5; n++) press(1);
            press(49);
            for (const file of saved.split("|")) assert.match(file, /\nvibration 0\n/);
            press(2);
            assert.doesNotMatch(saved, /vibration/);
            press(53);
            for (let n = 0; n < 3; n++) press(13);
            press(49);
            assert.match(page, /¿Quién juega\?/);
            join(hands[1]);
            join(hands[0]);
            assert.match(page, /Todo listo/);
            join(hands[0]);
            for (let n = 0; n < 3600 && step() !== 1; n++) {}
            for (let n = 0; n < 60; n++) step();
            assert.equal(effects.length, 0, "menu or scene reached the controllers");
            // Pull apart on the first lawn, before the step on the right.
            hands[1].x = -1;
            hands[0].x = 1;
            for (let n = 0; n < 150 && !effects.length; n++) step();
            assert.deepEqual(effects.map(effect => effect.id), [9n, 17n]);
            for (const {shape} of effects) {
                assert.deepEqual(shape.map(beat => beat.slice(0, 2)), [[0, 26], [26, 62]]);
                assert.ok(shape[1][2] > shape[0][2] && shape[1][2] >= 0.6 && shape[1][2] <= 1);
                assert.ok(Math.abs(shape[1][3] / shape[1][2] - 0.3) < 0.0001);
            }
            game.sky_suspend(handle);
            step();
            assert.deepEqual(effects.slice(2), [{id: 9n, shape: []}, {id: 17n, shape: []}]);
            game.sky_close(handle);
            console.log("Controller seats, settings, pull and pause passed in Wasm");
            continue;
        }
        if (fingers) {
            assert.ok(game.sky_paper(handle) < 0);
            for (const text of ["Mapas", "Con Pía"]) {
                tap = targets.get(text);
                assert.ok(tap, "Missing touch target " + text);
                step();
                step();
                if (text === "Mapas") assert.equal(game.sky_paper(handle), 320, "the postcards fit without scrolling at 320 px");
            }
            assert.doesNotMatch(page, /Quién juega/);
            for (let n = 0; n < 180 && step() !== 1; n++) {}
            assert.equal(game.sky_touch(handle), 2);
            assert.equal(game.sky_paper(handle), 0);
            for (let n = 0; n < 90; n++) step();
            checkPhoneView(picture);
            const safe = picture;
            for (const [left, top] of [[63, 0], [0, 36]]) {
                game.sky_pixels(handle, 1341, 626, left, top, 1278, 590);
                game.sky_present(handle, 0);
                checkExtents(safe, picture, left, top, 1341, 626);
            }
            drift = 0.3;
            step();
            assert.equal(game.sky_touch(handle), 2, "stick drift stole the seat");
            drift = 0;
            // Hold the landscape back while the player presses Pause.
            assert.equal(game.sky_present(handle, 1), 1);
            fingers.start(1, "pause");
            fingers.end(1);
            assert.equal(game.sky_tick(handle, 1 / 60), 0, "Pause was lost while waiting for the landscape");
            assert.match(page, /Pausa/);
            assert.equal(game.sky_touch(handle), 0);
            assert.equal(step(), 0, "the arrival of the landscape unpaused play");
            tap = targets.get("Seguir jugando");
            assert.equal(step(), 1);
            fingers.start(1, "pause");
            fingers.end(1);
            step();
            assert.match(page, /Pausa/);
            assert.equal(game.sky_touch(handle), 0);
            assert.equal(game.sky_present(handle, 1), 1);
            tap = targets.get("Seguir jugando");
            assert.equal(game.sky_tick(handle, 1 / 60), 1);
            assert.doesNotMatch(page, /Seguir jugando/, "a closed menu still covers the landscape");
            step();
            assert.equal(game.sky_touch(handle), 2);
            // With the browser bars open there is room above the stamp count, not under it.
            phoneHeight = 224;
            game.sky_pixels(handle, 1065, 280, 0, 0, 1065, 280);
            commanded = 1n << 35n;
            step();
            commanded = 0n;
            step();
            const [, y, dot, shows] = picture.subarray(Frame.meter_place / 4);
            assert.equal(shows, 1);
            assert.ok(y >= 60 * 1.25 && y + 9 * dot < 83 * 1.25, "frame counter under the stick");
            phoneHeight = 393;
            game.sky_pixels(handle, 1278, 590, 0, 0, 1278, 590);
            step();
            press(2);
            assert.equal(game.sky_touch(handle), 3, "the keyboard takes over but Pause stays on the screen");
            fingers.start(1, "pause");
            fingers.end(1);
            assert.equal(step(), 0);
            assert.match(page, /Pausa/);
            assert.equal(game.sky_touch(handle), 0);
            tap = targets.get("Seguir jugando");
            assert.equal(step(), 1);
            assert.equal(game.sky_touch(handle), 3);
            game.sky_close(handle);
            console.log("Touch seats, pause and keyboard handoff passed");
            continue;
        }
        if (run === "journey") {
            // The story plays through. Each landscape is asked for at the delivery, and is there before
            // the game gets to it, so no frame waits. A postcard is expected before its scene.
            press(49);
            for (let n = 0; n < maps.length; n++) {
                for (let i = 0; i < 3000 && (step() !== 1 || shown !== n); i++) if (i % 20 === 0) press(i % 40 ? 36 : 49);
                assert.equal(maps[shown], maps[n], "the story did not get there");
                wants.length = 0;
                game.sky_finish(handle);
                step();
                step();
                const next = n % 4 === 3 ? "islands" : maps[n + 1];
                assert.deepEqual(wants, [[next, 0]], "the next landscape has to be asked for at the delivery");
                assert.ok(expected.length && expected.every(name => name.startsWith("story-") || name.startsWith("mark-")), expected);
                for (let i = 0; i < 100; i++) step();
                press(49);
                for (let i = 0; i < 6000 && shown === n; i++) step();
                assert.equal(maps[shown], next);
                assert.ok(!wants.some(([, isNow]) => isNow), "a scene waited for its landscape");
            }
            game.sky_close(handle);
            console.log("Twelve closing scenes, every landscape ahead of its map");
            continue;
        }
        press(1); // S
        press(1);
        if (run === "tales") {
            press(1);
            press(1);
            press(49); // Keepsakes
            assert.match(page, /Recuerdos/);
            press(1);
            press(1);
            const titles = new Set();
            for (let n = 0; n < 16; n++) {
                if (n) press(2);
                titles.add(page);
                press(49);
                assert.doesNotMatch(page, /Recuerdos/);
                for (let i = 0; i < 1800 && !page.includes("Recuerdos"); i++) step(0.1);
                assert.match(page, /Recuerdos/);
            }
            assert.equal(titles.size, 16);
            game.sky_close(handle);
            console.log("Replayed all sixteen story scenes");
            continue;
        }
        if (run === "tour") {
            press(49); // Maps
            const sizes = new Map();
            let warm;
            // The peak settles in the third tour. From then on nothing may grow.
            const [settled, last] = [maps.length * 3, maps.length * 6];
            for (let i = 0; i <= last; i++) {
                if (i) press(2); // D advances one preview.
                step();
                const name = maps[i % maps.length];
                assert.equal(art.map, name);
                assert.equal(art.panorama, name === "storm" ? "harbour-storm" : null);
                const counts = [meshes, batches, art.large.length, art.small.length];
                for (const large of art.large) assert.deepEqual(phoneLayer(large), [512, 512], large);
                for (const small of art.small) assert.deepEqual(phoneLayer(small), [256, 256], small);
                if (art.panorama) assert.deepEqual(phoneLayer(art.panorama), [1536, 0]);
                const stamps = art.small.filter(file => file.startsWith("stamp-"));
                assert.equal(stamps.length, 10);
                const prefix = name === "islands" ? /^stamp-\d/ : new RegExp("^stamp-" + name + "-");
                for (const file of stamps) assert.match(file, prefix);
                if (i < maps.length) sizes.set(name, counts);
                else assert.deepEqual(counts, sizes.get(name));
                if (i === settled) warm = game.memory.buffer.byteLength;
            }
            assert.equal(game.memory.buffer.byteLength, warm, "more tours grew Wasm memory");
            const before = page;
            assert.equal(game.sky_present(handle, 1), 1);
            assert.equal(step(), 0, "a menu goes on without a landscape");
            deliver();
            assert.equal(game.sky_present(handle, 0), 1);
            assert.equal(page, before, "rebuilding the GPU changed the page");
            game.sky_close(handle);
            console.log("Six tours, every map, stable Wasm bytes", warm);
            continue;
        }
        press(1);
        press(49); // Space
        assert.match(page, /Música/);
        assert.doesNotMatch(page, /Vibración del mando/);
        // A second tab reached the last checkpoint while this one was on the title.
        const winter = "correo-del-cielo 1\nplace 324\nletters 1\n";
        const roofs = "correo-del-cielo 1\nplace 4794\nletters 7\nrun-letters ";
        other = new TextEncoder().encode([letter, winter, "", roofs, ...maps.slice(4).map(() => ""), tale].join("|"));
        press(0); // A turns music down.
        assert.equal(saved.split("|").length, maps.length);
        for (const file of saved.split("|")) assert.match(file, /\nmusic 9\n/);
        assert.match(saved, /\nplace 4790\n/);
        assert.match(saved.split("|")[1], /\nrun-letters 1\n/);
        assert.match(saved.split("|")[3], /\nrun-letters 7\n/);
        for (const index of [1, 3]) assert.match(saved.split("|")[index], /\nrebuilt 1\n/);
        assert.equal(savedStory, tale + "learned -\n", "nobody has learned anything by turning the music down");
        // A failed change stays local until the next edit, without writing on every frame.
        other = new TextEncoder().encode(saved + "|" + savedStory);
        full = true;
        const tried = attempts;
        press(0);
        step();
        assert.equal(attempts, tried + 1);
        assert.match(saved, /\nmusic 9\n/);
        full = false;
        press(1);
        press(0);
        assert.match(saved, /\nmusic 8\neffects 9\n/);
        assert.match(saved, /\nplace 4790\n/);
        assert.deepEqual(spoken, ["es"], "the page has to know the language of the game from its first frame");
        assert.doesNotMatch(saved, /language/, "nobody chose one");
        press(1); // Full screen
        press(1); // Frames per second
        press(1); // Language
        press(2); // Español
        assert.match(saved.split("|")[0], /\nlanguage es\n/);
        press(2); // English, at once
        assert.match(page, /Music/);
        assert.match(saved.split("|")[0], /\nlanguage en\n/);
        assert.deepEqual(spoken, ["es", "en"]);
        press(2); // Automatic again
        assert.match(page, /Música/);
        assert.doesNotMatch(saved, /language/);
        assert.deepEqual(spoken, ["es", "en", "es"]);
        press(53);
        press(13); // W
        press(13);
        press(13);
        press(49);
        assert.match(page, /¿Quién juega\?/);
        press(49);
        press(36); // Return joins on the other keyboard half.
        assert.match(page, /Todo listo/);
        press(36);
        for (let n = 0; n < 3600 && step() !== 1; n++) {}
        assert.equal(step(), 1);
        assert.equal(game.sky_touch(handle), 0);
        game.sky_suspend(handle);
        game.sky_suspend(handle);
        assert.equal(step(), 0);
        assert.match(page, /Pausa/);
        press(53);
        assert.equal(step(), 1);
        press(53);
        assert.match(page, /Pausa/);
    } else if (run === "climb") {
        let climbing = 0;
        for (let n = 0; n < 30000; n++) {
            step();
            climbing += checkClimbers(picture);
            const last = Math.min(picture[Frame.players / 4], picture[Frame.players / 4 + 4]);
            if (last > 476) break;
        }
        assert.ok(climbing > 200, "nobody climbed");
        game.sky_close(handle);
        console.log("Climbers in sight of the phone in", climbing, "frames");
        continue;
    } else {
        const limit = 30000;
        while (frames < limit) {
            const delivered = step() === 2;
            if (delivered && (mode !== 1 || shots.size === 14)) break;
        }
        assert.ok(frames < limit, "delivery or final picture missing");
    }
    assert.ok(peak > 0 && peak <= 1, "bad audio");
    game.sky_close(handle);
    console.log({mode, frames, meshes, batches, shots: shots.size, peak});
}
