import { graphics } from "./device.mjs";
import { isHandheld } from "./display.mjs";
import { downloadWasm, fetchFile } from "./files.mjs";
import { audio } from "./audio.mjs";
import { input } from "./input.mjs";
import { order } from "./maker.mjs";
import { recordings } from "./sound.mjs";
import { saveSlots } from "./storage.mjs";
import { thumbs } from "./thumbs.mjs";
import { icons } from "./touch-icons.mjs";

const SAVE = "juguetes-de-noche.v1";
const PAGE = 0, LEVEL = 1;
// What shows on the glass: nothing, the pause alone, or all that a level needs.
const NOTHING = 0, PAUSE = 1, PLAY = 2;
const layout = {
    modes: [[], ["pause"], ["move", "jump", "pause"]],
    drawings: {...icons, jump: "M12 2.6L14.8 8.6L21.4 9.4L16.5 13.9L17.8 20.4L12 17.2L6.2 20.4L7.5 13.9L2.6 9.4L9.2 8.6Z"},
};
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function openGame(canvas, options) {
    const {demo = 0, level = -1, progress = () => {}, muted = false} = options;
    const events = options.lifetime ?? new AbortController();
    const listen = {signal: events.signal};
    const phone = isHandheld();
    const touch = phone && !demo;
    let game, wasm, models, tunes, land, isSaved = false, hasNews = false, isBlocked = false, sizeChanged = false, state = PAGE;
    const memory = () => wasm.memory.buffer;
    const read = (at, length) => new TextDecoder().decode(new Uint8Array(memory(), at, length));
    const sound = audio(memory, events.signal);
    const keys = input(canvas, memory, sound.unlock, events.signal, touch, layout);
    const slots = saveSlots(SAVE, 1);
    const load = () => new TextEncoder().encode(demo ? "" : slots.load()[0]);
    const code = fetchFile(phone ? "phone.wgsl" : "game.wgsl", listen).then(response => response.text());
    const card = graphics(canvas, {memory, code, phone, signal: events.signal,
        measure: (wide, high) => { if (game) wasm.toys_pixels(game, wide, high); }});
    events.signal.addEventListener("abort", () => {
        models?.dismiss();
        tunes?.close();
        if (game) wasm.toys_close(game);
        card.close();
    }, {once: true});

    const [module] = await Promise.all([WebAssembly.compileStreaming(downloadWasm(listen, () => progress())), card.connect()]);
    events.signal.throwIfAborted();
    progress(1 / 6);

    // Borrows bytes for one call.
    function lend(bytes, call) {
        const at = bytes.length ? wasm.blood_alloc(bytes.length, 16) : 0;
        new Uint8Array(memory(), at, bytes.length).set(bytes);
        const result = call(at, bytes.length);
        if (bytes.length) wasm.blood_free(at, bytes.length);
        return result;
    }
    const env = Object.fromEntries(WebAssembly.Module.imports(module).map(({name}) =>
        [name, () => { throw Error("The game cannot call " + name); }]));
    Object.assign(env, {
        toys_want: tune => tunes?.want(tune),
        toys_news: () => { hasNews = true; },
        toys_save: (at, length) => { isSaved = slots.save(read(at, length), ""); },
        toys_error: (at, length) => { throw Error(read(at, length)); },
        engine_host_poll: at => keys.poll(at),
        engine_host_toggle_fullscreen: keys.fullscreen, engine_host_show_pointer: keys.pointer,
        engine_host_audio_room: muted ? () => -1n : sound.room, engine_host_write_audio: sound.write,
        engine_host_draw: (...args) => card.gpu.draw(...args),
        engine_host_error: () => 0n,
    });
    wasm = new WebAssembly.Instance(module, {env}).exports;
    wasm.__wasm_call_ctors?.();
    const canFill = document.fullscreenEnabled ? 1 : 0;
    game = lend(load(), (at, length) => wasm.toys_start(at, length, demo, level, canFill));
    wasm.toys_pixels(game, canvas.width, canvas.height);
    if (!muted) tunes = recordings({module, wasm, game});

    // The models go to the GPU piece by piece. A new GPU needs them once more.
    async function furnish() {
        models = order({module, what: "meshes", phone});
        for (let last = performance.now(), total; !events.signal.aborted; await wait(4)) {
            const now = performance.now();
            const seconds = Math.min(0.25, (now - last) / 1000);
            last = now;
            if (isBlocked) continue;
            const made = models.look(seconds);
            if (!made) continue;
            if (!land) {
                if (made.reach) lend(new Uint8Array(made.reach.buffer), at => wasm.toys_thrift(game, at, made.reach.length));
                land = card.gpu.landscape(made, [0, 0]);
                total = land.writes.length;
            }
            for (const end = now + 5; land.writes.length && performance.now() < end;) land.writes.shift()();
            progress(1 / 3 + (1 - land.writes.length / total) * 2 / 3);
            if (land.writes.length) continue;
            land.finish();
            card.gpu.show(land);
            break;
        }
        land = models = undefined;
    }
    await furnish();
    events.signal.throwIfAborted();

    const changed = () => { sizeChanged = true; };
    window.addEventListener("resize", changed, listen);
    window.visualViewport?.addEventListener("resize", changed, listen);
    screen.orientation?.addEventListener("change", changed, listen);
    matchMedia("(orientation: portrait)").addEventListener("change", () => { keys.clear(); changed(); }, listen);
    // Any other tab may have finished levels as well. Both end up with all of them.
    const keep = () => { lend(load(), (at, length) => wasm.toys_keep(game, at, length)); };
    const merge = () => { if (game && !demo) lend(load(), (at, length) => wasm.toys_merge(game, at, length)); };
    window.addEventListener("storage", event => { if (event.key === SAVE) merge(); }, listen);
    function visibility() {
        isBlocked = document.hidden;
        if (isBlocked) {
            keys.clear();
            if (game) wasm.toys_suspend(game);
            keys.panel?.show(NOTHING);
        } else merge();
        sound.suspend(isBlocked);
        changed();
    }
    document.addEventListener("visibilitychange", visibility, listen);
    window.addEventListener("pageshow", visibility, listen);
    visibility();

    const stick = touch ? thumbs(keys, events.signal) : null;
    // A finger anywhere else on the picture of a level is the button.
    if (touch) {
        const {fingers} = keys.panel;
        canvas.addEventListener("pointerdown", event => {
            if (state === LEVEL && event.pointerType === "touch") fingers.start(event.pointerId, "jump");
        }, listen);
        for (const [name, isCancelled] of [["pointerup", false], ["pointercancel", true]]) {
            canvas.addEventListener(name, event => fingers.end(event.pointerId, isCancelled), listen);
        }
    }

    // If a host call throws, Blood cannot give the game back. Even toys_close would trap.
    function frame(seconds) {
        try {
            return wasm.toys_tick(game, seconds);
        } catch (error) {
            game = undefined;
            throw error;
        }
    }
    // The game goes on in Blood, outside the device.
    async function reconnect() {
        if (await card.reconnect()) await furnish();
        return state;
    }
    function tick(seconds) {
        if (card.isLost) return reconnect();
        if (sizeChanged) {
            sizeChanged = false;
            card.resize();
        }
        tunes?.tend(Math.min(0.1, seconds));
        state = frame(seconds);
        if (hasNews) {
            hasNews = false;
            keep();
        }
        if (touch) {
            const isPaused = wasm.toys_paused(game) === 1;
            keys.panel.show(isPaused ? NOTHING : state === LEVEL ? PLAY : PAUSE);
            stick.tend();
            // Back leaves the site only from the page with the pictures. In a level it opens the pause.
            keys.page(0, state !== PAGE);
        }
        return state;
    }
    return {
        tick, close: () => events.abort(), memory,
        // The page may miss the event that says it is on show again.
        get blocked() { if (isBlocked !== document.hidden) visibility(); return isBlocked; },
        recover: card.lose, isWaiting: false, hasMenu: false,
        get isSaved() { return isSaved; }, get queue() { return card.queue; },
        skip: seconds => wasm.toys_skip(game, seconds),
        get isComplete() { return !tunes?.isComing; },
    };
}
