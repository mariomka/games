import { chapters, fetchFile, painter, pictures } from "./assets.mjs";
import { saveSlots } from "./storage.mjs";
import { renderer } from "./renderer.mjs";
import { page } from "./page.mjs";
import { audio } from "./audio.mjs";
import { input } from "./input.mjs";
import { drawingSize, isPhone } from "./display.mjs";

const SAVE = "correo-del-cielo.v1";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
// How long the browser may take to give a GPU back, and how often it is asked in a row.
const CONNECT_MS = 6000, TRIES = 3;
// More losses than this within a minute and it will not get better.
const LOSSES = 3;

function within(promise, ms, what) {
    let timer;
    const end = new Promise((_, reject) => { timer = setTimeout(() => reject(Error(what + " did not answer")), ms); });
    return Promise.race([promise, end]).finally(() => clearTimeout(timer));
}

// Keep compiling as the bytes arrive. Only a gap in the stream counts towards a stalled startup.
async function downloadWasm(listen, progress) {
    const response = await fetchFile("game.wasm", listen);
    const stream = response.body.pipeThrough(new TransformStream({
        transform(bytes, out) {
            progress();
            out.enqueue(bytes);
        },
    }));
    return new Response(stream, {headers: response.headers});
}

function start(wasm, mode, chapter, visit, load, tags) {
    const encoder = new TextEncoder();
    const saved = mode ? ["", ""] : load();
    const [progress, story, languages] = [...saved, tags.join(",")].map(text => encoder.encode(text));
    const size = progress.length + story.length + languages.length;
    const at = size ? wasm.blood_alloc(size, 16) : 0;
    const bytes = new Uint8Array(wasm.memory.buffer, at, size);
    bytes.set(progress);
    bytes.set(story, progress.length);
    bytes.set(languages, progress.length + story.length);
    const handle = wasm.sky_start(mode, at, progress.length, at + progress.length, story.length,
        at + progress.length + story.length, languages.length, chapter, visit);
    if (size) wasm.blood_free(at, size);
    return handle;
}

export async function openGame(canvas, options) {
    const {mode = 0, progress = () => {}, speak = () => {}, choice, onlyShots = false, chapter = 0, visit = -1} = options;
    if (!navigator.gpu) throw Error("This browser has no WebGPU");
    const events = options.lifetime ?? new AbortController();
    const phone = isPhone(navigator.maxTouchPoints, screen.width, screen.height);
    const touch = mode === 0 && phone;
    const portrait = matchMedia("(orientation: portrait)");
    let game, wasm, shot, device, gpu, coming, lost = false, sizeChanged = false, losses = [], connection = 0;
    const memory = () => wasm.memory.buffer;
    const decoder = new TextDecoder();
    const read = (at, length) => decoder.decode(new Uint8Array(memory(), at, length));
    const sound = audio(memory, events.signal);
    // The GPU fills the screen. Only the paper and its hit targets scroll between the system bars.
    const paper = touch ? document.querySelector("#paper") : null;
    const view = paper?.parentElement;
    const keys = input(paper ?? canvas, memory, sound.unlock, events.signal, touch);
    const paint = painter(phone);
    const art = pictures(paint);
    const listen = {signal: events.signal};
    const {load, save, conflict} = choice.follow(SAVE, saveSlots(SAVE, 8));
    const code = fetchFile(phone ? "phone.wgsl" : "game.wgsl", listen).then(response => response.text());
    // The page can give up before there is a game, even while the GPU is still on its way.
    events.signal.addEventListener("abort", () => {
        connection++;
        coming?.drop();
        art.close();
        paint.close();
        if (game) wasm.sky_close(game);
        device?.destroy();
    }, {once: true});

    function measurePaper(wide, high) {
        const x = wide / Math.max(1, canvas.clientWidth), y = high / Math.max(1, canvas.clientHeight);
        wasm.sky_pixels(game, wide, high, view.offsetLeft * x, view.offsetTop * y,
            view.clientWidth * x, view.clientHeight * y);
    }

    function resize(force = false) {
        sizeChanged = false;
        const {width, height} = phone ? {width: canvas.clientWidth, height: canvas.clientHeight} : canvas.getBoundingClientRect();
        const [wide, high] = drawingSize(width, height, devicePixelRatio, device.limits.maxTextureDimension2D, phone);
        if (game && touch) measurePaper(wide, high);
        if (!force && canvas.width === wide && canvas.height === high) return;
        canvas.width = wide;
        canvas.height = high;
        gpu.resize();
    }
    async function connect() {
        const mine = ++connection;
        const adapter = await navigator.gpu.requestAdapter();
        events.signal.throwIfAborted();
        if (!adapter) throw Object.assign(Error("No WebGPU adapter"), {hint: "no_gpu"});
        const next = await adapter.requestDevice();
        // Whoever asked gave up and asked again.
        if (mine !== connection) return next.destroy();
        device = next;
        next.lost.then(() => { if (device === next) lost = true; });
        // Out of memory, or anything else it refuses. A new one starts with only the map on show.
        next.addEventListener("uncapturederror", event => {
            if (device !== next || lost) return;
            console.warn("The GPU refused.", event.error.message);
            lost = true;
        }, {signal: events.signal});
        const made = await renderer(canvas, next, memory, code, phone);
        if (mine !== connection) return;
        gpu = made;
        lost = false;
        resize(true);
    }

    const [module] = await Promise.all([
        WebAssembly.compileStreaming(downloadWasm(listen, progress)), connect(), code,
        document.fonts.load("900 24px Nunito"), document.fonts.load("700 24px Kalam"),
    ]);
    events.signal.throwIfAborted();
    const sheet = page(canvas, memory, art, sheet => gpu.write(sheet), keys.symbol, view);
    coming = chapters({module, phone, paint, gpu: () => gpu, adopt, progress});
    let latest, missed;
    const env = {
        // Only a landscape under construction calls these. See chapter.mjs.
        sky_chapter: unexpected, sky_built: unexpected, engine_host_load_image: unexpected,
        engine_host_upload: unexpected, engine_host_keep: unexpected,
        sky_want: (map, isNow) => coming.want(map, isNow === 1),
        sky_show() {
            const {land, plan} = coming.take();
            gpu.show(land);
            art.begin(plan);
        },
        sky_expect: (at, count) => art.expect(new Uint32Array(memory(), at, count)),
        engine_host_poll(at) { keys.poll(at, !sheet.isWaiting); },
        engine_host_toggle_fullscreen: keys.fullscreen, engine_host_show_pointer: keys.pointer,
        engine_host_audio_room: sound.room, engine_host_write_audio: sound.write,
        engine_host_write: sheet.write,
        engine_host_draw(...args) {
            sheet.refresh();
            return onlyShots && !shot ? 1 : gpu.draw(...args);
        },
        engine_host_error: () => 0n,
        sky_error: (at, length) => { throw Error(read(at, length)); },
        sky_speak: (at, length) => speak(read(at, length)),
        sky_shot: (at, length) => { shot = read(at, length); },
        sky_read(at, length) {
            if (!length) latest = new TextEncoder().encode((missed ?? load()).join("|"));
            else new Uint8Array(memory(), at, length).set(latest);
            return latest.length;
        },
        sky_save(at, length, story, bytes) { return Number(save(read(at, length), read(story, bytes))); },
    };
    function unexpected() { throw Error("The game cannot build a landscape"); }
    function adopt(words) {
        const at = wasm.blood_alloc(words.byteLength, 16);
        new Uint32Array(memory(), at, words.length).set(words);
        wasm.sky_adopt(game, at, words.length);
        wasm.blood_free(at, words.byteLength);
    }
    wasm = new WebAssembly.Instance(module, {env}).exports;
    wasm.__wasm_call_ctors?.();
    game = start(wasm, mode, chapter, visit, load, choice.automatic());
    window.addEventListener("storage", event => {
        missed = conflict(event);
        if (!missed) return;
        try { wasm.sky_reconcile(game); } finally { missed = undefined; }
    }, listen);
    if (touch) measurePaper(canvas.width, canvas.height);
    await all(() => !coming.isComing);
    events.signal.throwIfAborted();
    const changed = () => { sizeChanged = true; };
    window.addEventListener("resize", changed, listen);
    window.visualViewport?.addEventListener("resize", changed, listen);
    if (view) {
        view.addEventListener("scroll", changed, listen);
        screen.orientation?.addEventListener("change", changed, listen);
        const observer = new ResizeObserver(changed);
        observer.observe(view);
        events.signal.addEventListener("abort", () => observer.disconnect(), {once: true});
    }
    let blocked = false;
    function visibility() {
        blocked = document.hidden;
        if (blocked) {
            keys.clear();
            if (touch) {
                wasm.sky_suspend(game);
                keys.panel.show(0);
            }
        }
        sound.suspend(blocked);
        changed();
    }
    document.addEventListener("visibilitychange", visibility, listen);
    window.addEventListener("pageshow", visibility, listen);
    portrait.addEventListener("change", () => { keys.clear(); changed(); }, listen);
    visibility();

    // Without a picture to keep smooth: before the title, or for scripted pictures.
    async function all(isDone) {
        for (let last = performance.now(); !isDone() && !events.signal.aborted;) {
            const now = performance.now();
            tend(Math.min(0.25, (now - last) / 1000), Infinity);
            last = now;
            if (!isDone()) await pause(4);
        }
    }
    function tend(seconds, haste) {
        paint.tend(seconds);
        coming.step(seconds, haste);
    }
    // If a host call throws, Blood cannot release the borrowed game. Even sky_close would trap.
    // Keep the save status of the last completed frame and let the browser reclaim that instance.
    let isSaved = false;
    function frame(draw, value) {
        try {
            const state = draw(game, value);
            isSaved = wasm.sky_saved(game) === 1;
            return state;
        } catch (error) {
            game = undefined;
            throw error;
        }
    }
    // The session, controller seats, mixer and saves belong to Blood, outside the device. The game
    // goes on without a landscape and gets it back like any other map that is late.
    async function reconnect() {
        const now = performance.now();
        losses = [...losses.filter(at => now - at < 60000), now];
        if (losses.length > LOSSES) throw Error("The GPU was lost " + losses.length + " times");
        coming.restart();
        const old = device;
        device = undefined;
        old?.destroy();
        for (let n = 1; ; n++) {
            try {
                await within(connect(), CONNECT_MS, "The GPU");
                break;
            } catch (error) {
                console.warn(error);
                connection++;
                device?.destroy();
                device = undefined;
                if (n === TRIES) throw error;
                await pause(1000);
            }
            if (events.signal.aborted) return 0;
        }
        if (events.signal.aborted) return 0;
        frame(wasm.sky_present, 1);
        return 0;
    }
    // Scripted pictures wait for all of it.
    async function settle(state) {
        await all(() => !coming.isComing);
        if (!events.signal.aborted && !lost) frame(wasm.sky_present, 0);
        await all(() => art.missing === 0);
        if (!events.signal.aborted && !lost) frame(wasm.sky_present, 0);
        return state;
    }
    function tick(seconds) {
        if (lost) return reconnect();
        if (sizeChanged) resize();
        shot = undefined;
        tend(Math.min(0.1, seconds));
        const state = frame(wasm.sky_tick, seconds);
        if (touch) {
            keys.panel.show(wasm.sky_touch(game));
            const height = wasm.sky_paper(game);
            if (keys.page(Math.abs(height), height >= 0)) changed();
        }
        return onlyShots && (shot || coming.isUrgent) ? settle(state) : state;
    }
    return {
        tick, close: () => events.abort(), resize, memory,
        // The page may miss the event that says it is on show again.
        get blocked() { if (blocked !== document.hidden) visibility(); return blocked; },
        // The GPU does not finish its frames. Start over with a new one.
        recover: () => { lost = true; },
        get isWaiting() { return coming.isUrgent; }, get hasMenu() { return wasm.sky_paper(game) !== 0; },
        get isSaved() { return isSaved; },
        get queue() { return device?.queue; }, get shot() { return shot; },
    };
}
