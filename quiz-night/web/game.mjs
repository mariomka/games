import { audio } from "./audio.mjs";
import { graphics } from "./device.mjs";
import { isHandheld, isPhone } from "./display.mjs";
import { downloadWasm, fetchFile } from "./files.mjs";
import { input } from "./input.mjs";
import * as structs from "./layout.mjs";
import { names } from "./names.mjs";
import { packer } from "./packed.mjs";
import { measure, page } from "./page.mjs";
import { fileOf, layers, paintings } from "./pictures.mjs";

const GAME = "lo-tengo.partida.v1", VOLUME = "lo-tengo.sonido.v1";
// The screen stays on this long after somebody last touched it. People think and read aloud.
const AWAKE_MS = 300000;
const TRIES = 3;
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

function read(key) {
    try {
        return localStorage.getItem(key) ?? "";
    } catch (error) {
        console.warn("The browser keeps no games.", error.message);
        return "";
    }
}

async function patiently(work, signal) {
    for (let n = 1; ; n++) {
        try {
            return await work(n);
        } catch (error) {
            signal.throwIfAborted();
            if (n === TRIES) throw error;
            console.warn("Once more.", error.message);
            await wait(400 * n);
        }
    }
}

// Asks the system to leave the screen on. It lets go by itself whenever the page is hidden.
function waker(signal) {
    let lock, isAsking = false, touched = performance.now();
    for (const name of ["pointerdown", "keydown"]) window.addEventListener(name, () => { touched = performance.now(); }, {signal});
    signal.addEventListener("abort", () => lock?.release(), {once: true});
    return async isWanted => {
        const isNeeded = isWanted || performance.now() - touched < AWAKE_MS;
        if (!navigator.wakeLock || isAsking || document.hidden || isNeeded === Boolean(lock && !lock.released)) return;
        isAsking = true;
        try {
            if (isNeeded) lock = await navigator.wakeLock.request("screen");
            else await lock.release();
        } catch {
            // A battery saver may refuse. Ask again after the next touch.
            touched = -AWAKE_MS;
        }
        isAsking = false;
    };
}

export async function openGame(canvas, options) {
    const {progress = () => {}} = options;
    const events = options.lifetime ?? new AbortController();
    const listen = {signal: events.signal};
    const phone = isPhone(navigator.maxTouchPoints, screen.width, screen.height), touch = isHandheld();
    const paper = touch ? document.querySelector("#paper") : null, view = paper?.parentElement;
    let game, wasm, art, isSaved = true, isBlocked = false, sizeChanged = false, state = 0;
    const memory = () => wasm.memory.buffer;
    const text = (at, length) => new TextDecoder().decode(new Uint8Array(memory(), at, length));
    const sound = audio(memory, events.signal);
    // No controls on the glass: every finger points at the picture itself.
    const keys = input(paper ?? canvas, memory, sound.unlock, events.signal, touch, {modes: [[], ["move"]], anyFinger: true});
    const awake = waker(events.signal);
    const code = patiently(() => fetchFile(phone ? "phone.wgsl" : "game.wgsl", listen).then(file => file.text()), events.signal);
    const card = graphics(canvas, {memory, code, phone, rotates: touch, signal: events.signal,
        measure: (wide, high) => { if (game) measurePaper(wide, high); }});
    events.signal.addEventListener("abort", () => {
        for (const image of art?.values() ?? []) image.close();
        if (game) wasm.quiz_close(game);
        card.close();
    }, {once: true});

    // The page keeps clear of the notch while the picture goes under it.
    function measurePaper(wide, high) {
        const part = view ? [view.offsetLeft / canvas.clientWidth, view.offsetTop / canvas.clientHeight,
            view.clientWidth / canvas.clientWidth, view.clientHeight / canvas.clientHeight] : [0, 0, 1, 1];
        wasm.quiz_pixels(game, wide, high, ...part);
    }

    let done = 0;
    const total = paintings.size + 4;
    const step = value => { progress(++done / total); return value; };
    const painting = path => patiently(async n => {
        const file = await fetchFile("art/" + fileOf(path), {...listen, cache: n > 1 ? "reload" : "default"});
        return createImageBitmap(await file.blob(), {premultiplyAlpha: "premultiply"});
    }, events.signal).then(step);
    const deck = name => patiently(() => fetchFile("questions/" + name + ".tsv", listen).then(file => file.arrayBuffer()), events.signal)
        .then(bytes => step(new Uint8Array(bytes)));
    const [module, , adults, children, images] = await Promise.all([
        patiently(() => WebAssembly.compileStreaming(downloadWasm(listen, () => progress())), events.signal).then(step), card.connect(),
        deck("adults"), deck("children"), Promise.all([...paintings.keys()].map(painting)),
        document.fonts.load("900 24px Nunito"), document.fonts.load("700 24px Nunito"),
    ]);
    events.signal.throwIfAborted();
    art = new Map([...paintings.values()].map((id, n) => [id, images[n]]));

    // The models reach the GPU from an instance that ends there. A new GPU needs them once more.
    async function furnish() {
        let exports;
        const {upload, finish} = packer(() => exports.memory.buffer, phone, structs);
        const env = Object.fromEntries(WebAssembly.Module.imports(module).map(({name}) =>
            [name, () => { throw Error("Nobody plays here, but it called " + name); }]));
        Object.assign(env, {
            engine_host_upload: upload, engine_host_error: () => 0n,
            quiz_error: (at, length) => { throw Error(new TextDecoder().decode(new Uint8Array(exports.memory.buffer, at, length))); },
        });
        exports = new WebAssembly.Instance(module, {env}).exports;
        exports.__wasm_call_ctors?.();
        exports.quiz_meshes();
        const land = card.gpu.landscape(finish(), [layers.large.length, layers.small.length]);
        for (const array of ["large", "small"]) {
            for (const [n, path] of layers[array].entries()) land.place(array, n, await sized(art.get(paintings.get(path)), array));
        }
        for (let end = performance.now() + 5; land.writes.length;) {
            land.writes.shift()();
            if (performance.now() < end) continue;
            await wait(0);
            end = performance.now() + 5;
        }
        land.finish();
        card.gpu.show(land);
    }
    // Every layer of an array has the same size.
    const sides = phone ? {large: 512, small: 256} : {large: 1024, small: 512};
    const sized = (image, array) => createImageBitmap(image,
        {resizeWidth: sides[array], resizeHeight: sides[array], resizeQuality: "high", premultiplyAlpha: "premultiply"});
    await furnish();
    step();

    const pictures = {prepare: () => true, get: id => art.get(id), missing: 0};
    const sheet = page(canvas, memory, pictures, drawn => card.gpu.write(drawn), keys.symbol, view);
    const heights = measure(touch);
    const writer = names({view, listen,
        rename: name => lend([name], (at, length) => wasm.quiz_rename(game, at, length)),
    });

    // Lends texts or bytes for one call, which takes the address and the length of each.
    function lend(parts, call) {
        const bytes = parts.map(part => typeof part === "string" ? new TextEncoder().encode(part) : part);
        const size = bytes.reduce((sum, part) => sum + part.length, 0) + 1;
        const start = wasm.blood_alloc(size, 16), places = [];
        let at = start;
        for (const part of bytes) {
            new Uint8Array(memory(), at, part.length).set(part);
            places.push(at, part.length);
            at += part.length;
        }
        const result = call(...places);
        wasm.blood_free(start, size);
        return result;
    }
    const env = Object.fromEntries(WebAssembly.Module.imports(module).map(({name}) =>
        [name, () => { throw Error("The game cannot call " + name); }]));
    let models = 0;
    Object.assign(env, {
        quiz_error: (at, length) => { throw Error(text(at, length)); },
        quiz_save(at, length, volume, bytes) {
            try {
                localStorage.setItem(GAME, text(at, length));
                localStorage.setItem(VOLUME, text(volume, bytes));
                isSaved = true;
            } catch (error) {
                if (isSaved) console.warn("The game could not be saved.", error.message);
                isSaved = false;
            }
            return Number(isSaved);
        },
        quiz_name: (at, length, x, y, wide, high) => writer.place(text(at, length), [x, y, wide, high]),
        quiz_text_height: (at, length, face, size, width) => heights(text(at, length), size, face, width),
        engine_host_upload: () => ++models,
        engine_host_load_image: (at, length) => paintings.get(text(at, length)) ?? 0,
        engine_host_poll: at => keys.poll(at),
        engine_host_toggle_fullscreen: keys.fullscreen, engine_host_show_pointer: keys.pointer,
        engine_host_stay_awake: isWanted => { awake(isWanted === 1); },
        engine_host_audio_room: sound.room, engine_host_write_audio: sound.write,
        engine_host_write: sheet.write,
        engine_host_draw(...args) {
            sheet.refresh();
            return card.gpu.draw(...args);
        },
        engine_host_error: () => 0n,
    });
    wasm = new WebAssembly.Instance(module, {env}).exports;
    wasm.__wasm_call_ctors?.();
    const canFill = document.fullscreenEnabled ? 1 : 0;
    const seed = crypto.getRandomValues(new BigUint64Array(1))[0];
    game = lend([read(GAME), read(VOLUME), adults, children], (...parts) => wasm.quiz_start(...parts, seed, Number(touch), canFill));
    measurePaper(canvas.width, canvas.height);

    const changed = () => { sizeChanged = true; };
    window.addEventListener("resize", changed, listen);
    window.visualViewport?.addEventListener("resize", changed, listen);
    screen.orientation?.addEventListener("change", changed, listen);
    matchMedia("(orientation: portrait)").addEventListener("change", () => { keys.clear(); changed(); }, listen);
    function visibility() {
        isBlocked = document.hidden;
        if (isBlocked) keys.clear();
        sound.suspend(isBlocked);
        changed();
    }
    document.addEventListener("visibilitychange", visibility, listen);
    window.addEventListener("pageshow", visibility, listen);
    visibility();

    // The turn goes on in Blood, outside the device.
    async function reconnect() {
        if (await card.reconnect()) {
            await furnish();
            wasm.quiz_refresh(game);
        }
        return state;
    }
    function tick(seconds) {
        if (card.isLost) return reconnect();
        if (sizeChanged) {
            sizeChanged = false;
            const {width, height} = canvas;
            card.resize();
            // A new surface has no page on it yet.
            if (canvas.width !== width || canvas.height !== height || touch) wasm.quiz_refresh(game);
        }
        try {
            state = wasm.quiz_tick(game, Math.min(0.1, seconds));
        } catch (error) {
            // If a host call throws, Blood cannot give the game back. Even quiz_close would trap.
            game = undefined;
            throw error;
        }
        // Back leaves the site only from the start screen. Everywhere else it is the key of the game.
        if (touch) keys.page(0, state !== 0);
        return state;
    }
    return {
        tick, close: () => events.abort(), memory,
        // The page may miss the event that says it is on show again.
        get blocked() { if (isBlocked !== document.hidden) visibility(); return isBlocked; },
        recover: card.lose, isWaiting: false, hasMenu: false,
        get isSaved() { return isSaved; }, get queue() { return card.queue; },
    };
}
