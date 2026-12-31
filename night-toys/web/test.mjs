// Plays the real Wasm without a browser, and breaks the workers behind it. Run it with "just night-toys-test-web".
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { runInNewContext } from "node:vm";
import { layout, structs } from "../../engine/web/tools/layout.mjs";
import { shader } from "../../engine/web/tools/shader.mjs";
import { icons } from "../../engine/web/touch-icons.mjs";
import { texts } from "./texts.mjs";

const source = name => readFileSync(name, "utf8");
const {Frame, Mouse, Pad, Snapshot} = structs;

// The shader draws clay, and only this game's does.
const wgsl = shader(1, {clay: true, phone: true});
assert.match(wgsl, /const CLAY = true;/);
assert.match(wgsl, /fn waxy\(/);
assert.match(shader(1), /const CLAY = false;/);

// Every language says the same things, and all that the page and its errors ask for.
const [first, ...others] = texts;
for (const say of others) assert.deepEqual(Object.keys(say), Object.keys(first), say.tag);
for (const say of texts) for (const name in say) assert.ok(say[name].trim(), say.tag + " " + name);
const code = ["engine/web/loop.mjs", "engine/web/device.mjs", "night-toys/web/index.html", "night-toys/web/speak.js"].map(source).join("\n");
const asked = [...code.matchAll(/say\.(\w+)|hint: "(\w+)"|{{(\w+)}}|"(needs_\w+)"/g)].map(match => match.slice(1).find(Boolean)).filter(name => name !== "stars");
assert.ok(asked.length > 15);
for (const name of asked) assert.ok(first[name], "no text for " + name);

function openPage(languages, memory = {}) {
    const elements = {};
    const element = selector => elements[selector] ??= {dataset: {}, setAttribute(name, value) { this[name] = value; }};
    const document = {documentElement: {}, querySelector: element};
    runInNewContext(source("engine/web/language.js") + source("night-toys/web/speak.js").replace("TEXTS", () => JSON.stringify(texts)), {
        document, addEventListener() {}, navigator: {languages}, localStorage: {getItem: key => memory[key] ?? null},
    });
    return {...document, elements};
}
assert.equal(openPage(["es-MX"]).title, "Juguetes de noche · Para uno o dos niños pequeños");
assert.equal(openPage(["fr"]).documentElement.lang, "en");
assert.equal(openPage(["en"], {"games.language": '{"tag":"es"}'}).documentElement.lang, "es", "the list of games decides");
assert.ok(!openPage(["es"]).elements.p.textContent, "nothing to read while it loads");

registerHooks({resolve(name, context, next) {
    if (name === "./layout.mjs") return {url: "data:text/javascript," + encodeURIComponent(layout), shortCircuit: true};
    const isShared = ["./worker.mjs", "./packed.mjs"].includes(name);
    return next(isShared ? new URL("../../engine/web/" + name, import.meta.url).href : name, context);
}});
const {make} = await import("./maker.mjs");
const {recordings} = await import("./sound.mjs");
const module = new WebAssembly.Module(readFileSync("build/toys.wasm"));
console.log("Loaded the night toys module");

// What the workers make.
const fine = make({module, what: "meshes", phone: false}), thrifty = make({module, what: "meshes", phone: true});
const models = fine.meshes.length - 1;
const corners = made => made.meshes.reduce((sum, mesh) => sum + (mesh?.length ?? 0), 0);
assert.equal(fine.reach, undefined);
assert.equal(thrifty.meshes.length - 1, models * 2, "a phone needs a copy of every model");
assert.equal(thrifty.reach.length, models);
assert.ok(thrifty.reach.every(reach => reach > 0));
assert.ok(thrifty.narrow, "a mesh does not fit 16 bits, and all the indices of the phone take twice as much");
assert.ok(corners(thrifty) < corners(fine) * 1.1);
const sounds = make({module, what: "sounds"});
const songs = Array.from({length: 7}, (_, tune) => make({module, what: "song", tune}));
assert.ok(sounds.length > 20 && sounds.every(samples => samples.length > 0));
for (const song of songs) assert.deepEqual(song.map(layer => layer.length), Array(4).fill(song[0].length), "layers drift apart");
console.log("Made", models, "models,", sounds.length, "sounds and", songs.length, "songs");

const decoder = new TextDecoder();
const WIDTH = 1600, HEIGHT = 900;
// Plays in a page made of stubs. `workers` says what becomes of them.
function play({store = {text: ""}, saved = store.text, demo = 0, level = -1, canFill = 1, workers = "fine", hasSound = true} = {}) {
    let wasm, game, tunes, hasNews = false;
    store.text = saved;
    const seen = {saves: [], frames: 0, instances: 0, peak: 0, wants: new Set(), fullscreen: 0, made: 0, viewport: [], pointer: undefined};
    const held = {keys: 0n, tap: undefined, pad: 0};
    globalThis.Worker = class {
        constructor() { if (workers === "none") throw Error("no workers"); }
        postMessage({id, what, tune}) {
            if (workers === "silent") return;
            setImmediate(() => {
                if (this.isGone) return;
                if (workers === "broken") return this.onerror({message: "script gone"});
                seen.made++;
                this.onmessage({data: {id, made: structuredClone(what === "sounds" ? sounds : songs[tune])}});
            });
        }
        terminate() { this.isGone = true; }
    };
    const memory = () => wasm.memory.buffer;
    const env = Object.fromEntries(WebAssembly.Module.imports(module).map(({name}) => [name, () => assert.fail("called " + name)]));
    Object.assign(env, {
        toys_want(tune) { if (tune >= 0) seen.wants.add(tune); tunes?.want(tune); },
        toys_news: () => { hasNews = true; },
        toys_save: (at, length) => { seen.saves.push(store.text = decoder.decode(new Uint8Array(memory(), at, length))); },
        toys_error: (at, length) => assert.fail(decoder.decode(new Uint8Array(memory(), at, length))),
        engine_host_poll(at) {
            const data = new DataView(memory(), at, Snapshot.bytes);
            data.setBigUint64(Snapshot.keys, held.keys, true);
            data.setUint32(Snapshot.width, WIDTH, true);
            data.setUint32(Snapshot.height, HEIGHT, true);
            data.setUint32(Snapshot.pad_count, 1, true);
            data.setBigUint64(Snapshot.pads + Pad.id, 4n << 56n, true);
            data.setUint32(Snapshot.pads + Pad.buttons, held.pad, true);
            if (!held.tap) return;
            data.setFloat32(Snapshot.mouse + Mouse.pressed_x, held.tap[0], true);
            data.setFloat32(Snapshot.mouse + Mouse.pressed_y, held.tap[1], true);
            data.setUint32(Snapshot.mouse + Mouse.has_pressed, 1, true);
            held.tap = undefined;
        },
        engine_host_draw(frame, instances, count) {
            seen.frames++;
            seen.instances = count;
            seen.viewport = [...new Float32Array(memory(), frame + Frame.viewport, 2)];
            return 1;
        },
        engine_host_show_pointer: isShown => { seen.pointer = isShown; },
        engine_host_toggle_fullscreen: () => { seen.fullscreen++; },
        engine_host_audio_room: () => hasSound ? 735n : -1n,
        engine_host_write_audio(at, length) { for (const sample of new Float32Array(memory(), at, length)) seen.peak = Math.max(seen.peak, Math.abs(sample)); },
        engine_host_error: () => 0n,
    });
    wasm = new WebAssembly.Instance(module, {env}).exports;
    wasm.__wasm_call_ctors?.();
    const lend = (text, call) => {
        const bytes = new TextEncoder().encode(text), at = wasm.blood_alloc(bytes.length + 1, 16);
        new Uint8Array(memory(), at, bytes.length).set(bytes);
        const result = call(at, bytes.length);
        wasm.blood_free(at, bytes.length + 1);
        return result;
    };
    game = lend(saved, (at, length) => wasm.toys_start(at, length, demo, level, canFill));
    tunes = recordings({module, wasm, game});
    let state;
    const step = () => {
        tunes.tend(1 / 60);
        state = wasm.toys_tick(game, 1 / 60);
        if (hasNews) {
            hasNews = false;
            lend(store.text, (at, length) => wasm.toys_keep(game, at, length));
        }
        return state;
    };
    return {
        seen, wasm, get game() { return game; }, get state() { return state; }, get isComing() { return tunes.isComing; },
        isPaused: () => wasm.toys_paused(game) === 1,
        // Some seconds of play, with room for the workers to answer.
        async run(seconds) {
            for (let n = 0; n < seconds * 60; n++) {
                step();
                if (n % 20 === 0) await new Promise(resolve => setImmediate(resolve));
            }
        },
        press(code, frames = 2) {
            held.keys = 1n << BigInt(code);
            for (let n = 0; n < frames; n++) step();
            held.keys = 0n;
            step();
        },
        pad(buttons) {
            held.pad = buttons;
            step();
            held.pad = 0;
            step();
        },
        tap(x, y) { held.tap = [x * WIDTH, y * HEIGHT]; step(); step(); },
        // Sign `n` of the `count` in a pause, as `looks/pause.blood` hangs them.
        sign(n, count) {
            const aspect = WIDTH / HEIGHT, gap = Math.min(aspect * 2 * 0.92 / Math.max(count, 3), 1.02);
            this.tap(((n - (count - 1) / 2) * gap / aspect + 1) / 2, 0.5);
        },
        merge: text => lend(text, (at, length) => wasm.toys_merge(game, at, length)),
        close() { tunes.close(); wasm.toys_close(game); },
    };
}
const ESCAPE = 53, SPACE = 49, PAUSE = 32;

{
    // A tap on a picture opens its level. The pause has go on, again and the pictures, and a tap chooses there too.
    const toys = play();
    await toys.run(1);
    assert.equal(toys.state, 0);
    assert.equal(toys.seen.pointer, 1);
    assert.deepEqual(toys.seen.viewport, [WIDTH, HEIGHT]);
    toys.wasm.toys_pixels(toys.game, 1200, 675);
    await toys.run(0.1);
    assert.deepEqual(toys.seen.viewport, [1200, 675], "the picture has its own size");
    toys.tap(0.5, 0.02);
    await toys.run(1.5);
    assert.equal(toys.state, 0, "a tap on the wall opened a level");
    toys.tap(0.5, 0.36);
    await toys.run(1.5);
    assert.equal(toys.state, 1);
    assert.equal(toys.seen.pointer, 0);
    toys.pad(PAUSE);
    assert.equal(toys.state, 2);
    await toys.run(0.5);
    toys.tap(0.5, 0.05);
    assert.equal(toys.state, 2, "a tap beside the signs closed the pause");
    toys.sign(0, 4);
    assert.equal(toys.state, 1, "go on");
    // Out of sight it waits, and only once.
    toys.wasm.toys_suspend(toys.game);
    toys.wasm.toys_suspend(toys.game);
    await toys.run(0.5);
    assert.equal(toys.state, 2);
    toys.press(SPACE);
    assert.equal(toys.state, 1);
    toys.press(ESCAPE);
    await toys.run(0.5);
    toys.sign(2, 4);
    assert.equal(toys.state, 0, "back to the pictures");
    toys.close();
}
for (const canFill of [1, 0]) {
    // Nothing closes a game in a browser, so the page has no door. It offers to fill the screen where the browser can.
    const toys = play({canFill});
    await toys.run(0.5);
    toys.wasm.toys_suspend(toys.game);
    assert.ok(!toys.isPaused(), "the page has nothing to wait for");
    toys.press(ESCAPE);
    await toys.run(0.5);
    assert.ok(toys.isPaused());
    if (canFill) toys.sign(1, 3);
    else toys.sign(0, 2);
    assert.ok(!toys.isPaused());
    assert.equal(toys.seen.fullscreen, canFill);
    toys.close();
}
{
    // What somebody finishes is saved once, and joins what another tab saved.
    const HEADER = "juguetes-de-noche 1\n";
    const toys = play({saved: HEADER + "done garden\n", level: 0});
    await toys.run(2);
    toys.wasm.toys_finish(toys.game);
    await toys.run(0.5);
    assert.equal(toys.seen.saves.length, 1);
    const [saved] = toys.seen.saves;
    assert.ok(saved.startsWith(HEADER));
    assert.equal(saved.match(/^done /gm).length, 2, saved);
    toys.merge(saved);
    await toys.run(0.1);
    assert.equal(toys.seen.saves.length, 1, "saved what was already there");
    const names = ["bedroom", "bathroom", "garden"];
    toys.merge(HEADER + names.map(name => "done " + name + "\n").join("") + "done nonsense\n");
    await toys.run(0.1);
    assert.equal(toys.seen.saves.at(-1).match(/^done /gm).length, 3, toys.seen.saves.at(-1));
    toys.merge("");
    toys.merge("rubbish");
    await toys.run(0.1);
    assert.equal(toys.seen.saves.length, 2, "rubbish took something away");
    toys.close();
}
{
    // The Mac closes after a scripted level. A page has to go on.
    const toys = play({demo: 2, level: 3});
    toys.wasm.toys_finish(toys.game);
    await toys.run(60);
    const {frames} = toys.seen;
    await toys.run(1);
    assert.equal(toys.seen.frames, frames + 60, "the picture froze");
    toys.close();
}
{
    // The choice of sound: a save from before there was one, two tabs at once, and a reload.
    const HEADER = "juguetes-de-noche 1\n", store = {text: HEADER + "done garden\n"};
    const said = () => store.text.match(/^sound (.*)$/m)?.[1];
    const [one, two] = [play({store}), play({store})];
    // What anybody hears of the tune of the page in a second.
    async function heard(toys) {
        await toys.run(1.5);
        toys.seen.peak = 0;
        await toys.run(1);
        return toys.seen.peak;
    }
    const loud = await heard(one);
    assert.ok(loud > 0.005, "the page is silent before anybody chose");
    async function turn(toys, times) {
        toys.press(ESCAPE);
        await toys.run(0.5);
        for (let n = 0; n < times; n++) toys.sign(2, 3);
        assert.ok(toys.isPaused(), "the speaker closed the pause");
        toys.press(ESCAPE);
    }
    await turn(one, 1);
    assert.equal(said(), "soft");
    const soft = await heard(one);
    assert.ok(soft > 0 && soft < loud * 0.6, soft + " is not softer than " + loud);
    await turn(one, 1);
    assert.equal(said(), "silent");
    assert.equal(await heard(one), 0);
    // The other tab has not heard of it yet, and saves a star.
    two.tap(0.23, 0.36);
    await two.run(1.5);
    two.wasm.toys_finish(two.game);
    await two.run(0.2);
    assert.equal(said(), "silent", "a star of another tab brought the sound back");
    assert.deepEqual(store.text.match(/^done .*$/gm), ["done bedroom", "done garden"]);
    one.merge(store.text);
    await one.run(0.2);
    assert.equal(said(), "silent");
    // The last choice wins in both, also while the pause is open.
    one.press(ESCAPE);
    await one.run(0.5);
    two.close();
    const three = play({store});
    assert.equal(await heard(three), 0, "a reload forgot it");
    await turn(three, 1);
    assert.equal(said(), "all");
    one.merge(store.text);
    one.sign(2, 3);
    assert.equal(said(), "soft", "the open pause did not hear of the other tab");
    one.press(ESCAPE);
    // A browser that remembers nothing.
    one.merge("");
    await one.run(0.2);
    assert.ok(await heard(one) < loud * 0.6, "an empty store brought the sound back");
    one.close();
    three.close();
}
console.log("Checked the night toys menus, saves and sound settings");
const tunesHeard = new Set();
for (let level = 0; level < 6; level++) {
    // Two scripted toys in every level, with its own tune. They never save.
    const toys = play({demo: 2, level});
    await toys.run(25);
    assert.equal(toys.state, 1);
    assert.equal(toys.seen.wants.size, 1, "level " + (level + 1) + " wants one tune");
    tunesHeard.add([...toys.seen.wants][0]);
    assert.ok(!toys.isComing, "a recording is still on its way");
    assert.equal(toys.seen.made, 2);
    assert.ok(toys.seen.instances > 100);
    assert.ok(toys.seen.peak > 0.02 && toys.seen.peak <= 1, "peak " + toys.seen.peak);
    toys.wasm.toys_finish(toys.game);
    await toys.run(1);
    assert.deepEqual(toys.seen.saves, [], "a scripted player saved");
    toys.close();
    console.log("level", level + 1, "draws", toys.seen.instances, "things, peak", toys.seen.peak.toFixed(2));
}
assert.equal(tunesHeard.size, 6, "two levels share a tune");
const warn = console.warn;
for (const workers of ["none", "broken", "silent"]) {
    // Without workers the page makes it all by itself.
    let warnings = 0;
    console.warn = () => { warnings++; };
    const toys = play({level: 3, workers});
    await toys.run(12);
    console.warn = warn;
    assert.ok(!toys.isComing, workers);
    assert.equal(warnings, 2, workers);
    assert.ok(toys.seen.peak > 0.005, workers + " left it silent");
    toys.close();
}
{
    // Somebody who changes their mind gets the tune of the last choice, whatever arrives in between.
    const toys = play();
    await toys.run(1);
    for (const at of [0.23, 0.5, 0.76]) {
        toys.tap(at, 0.36);
        await toys.run(1.2);
        assert.equal(toys.state, 1);
        toys.press(ESCAPE);
        await toys.run(0.5);
        toys.sign(2, 4);
        await toys.run(0.8);
    }
    toys.tap(0.5, 0.36);
    await toys.run(3);
    assert.ok(!toys.isComing);
    assert.equal(toys.seen.wants.size, 3);
    toys.close();
}
for (const name of ["move", "jump", "pause"]) assert.ok(icons[name]);
console.log("The night toys play without a browser");
