import { large, small, pages } from "./pictures.mjs";
import { renderer } from "./renderer.mjs";
import { page } from "./page.mjs";
import { audio } from "./audio.mjs";
import { input } from "./input.mjs";

const saveKey = "correo-del-cielo.islas.v1";
const names = [...large, ...small, ...pages];
const paths = new Map(names.map((name, i) => ["sky-post/art/" + name + ".png", i + 1]));

async function fetchFile(name) {
    const response = await fetch(name);
    if (!response.ok) throw Error(name + " (" + response.status + ")");
    return response;
}

async function paintings(progress) {
    const cards = new Map();
    let done = 0;
    async function read(name, size) {
        const blob = await (await fetchFile("art/" + name + ".webp")).blob();
        const options = {premultiplyAlpha: "premultiply"};
        if (size) Object.assign(options, {resizeWidth: size, resizeHeight: size, resizeQuality: "high"});
        const bitmap = await createImageBitmap(blob, options);
        if (!size || name.startsWith("stamp-")) cards.set(names.indexOf(name) + 1, bitmap);
        progress(++done / names.length);
        return bitmap;
    }
    const [big, little] = await Promise.all([
        Promise.all(large.map(name => read(name, 1024))),
        Promise.all(small.map(name => read(name, 512))),
        Promise.all(pages.map(name => read(name))),
    ]);
    return {large: big, small: little, cards};
}

function load() {
    try {
        const lines = JSON.parse(localStorage.getItem(saveKey));
        if (Array.isArray(lines) && lines.length === 2 && lines.every(s => typeof s === "string" && s.length < 8192)) return lines;
    } catch (error) {
        console.warn("No se pudo leer la partida.", error);
    }
    return ["", ""];
}

function start(wasm, mode) {
    if (mode) return wasm.sky_start(mode, 0, 0, 0, 0);
    const encoder = new TextEncoder();
    const [progress, story] = load().map(text => encoder.encode(text));
    const size = progress.length + story.length;
    const at = size ? wasm.blood_alloc(size, 16) : 0;
    const bytes = new Uint8Array(wasm.memory.buffer, at, size);
    bytes.set(progress);
    bytes.set(story, progress.length);
    const handle = wasm.sky_start(mode, at, progress.length, at + progress.length, story.length);
    if (size) wasm.blood_free(at, size);
    return handle;
}

export async function openGame(canvas, {mode = 0, progress = () => {}, failed, onlyShots = false} = {}) {
    if (!navigator.gpu) throw Error("Este navegador necesita WebGPU y aceleración por hardware.");
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) throw Error("No hay una tarjeta gráfica disponible para WebGPU.");
    const device = await adapter.requestDevice();
    const events = new AbortController();
    device.lost.then(info => {
        if (!events.signal.aborted) failed(Error("Se perdió la conexión con la GPU. " + info.message));
    });
    device.addEventListener("uncapturederror", event => failed(Error(event.error.message)), {signal: events.signal});

    let wasm, shot;
    const memory = () => wasm.memory.buffer;
    const decoder = new TextDecoder();
    const read = (at, length) => decoder.decode(new Uint8Array(memory(), at, length));
    const sound = audio(memory, events.signal);
    const keys = input(canvas, memory, sound.unlock, events.signal);
    const pictures = paintings(progress);
    const code = fetchFile("game.wgsl").then(response => response.text());
    const [gpu, art, module] = await Promise.all([
        renderer(canvas, device, memory, pictures, code), pictures,
        WebAssembly.compileStreaming(fetchFile("game.wasm")),
        document.fonts.load("900 24px Nunito"), document.fonts.load("700 24px Kalam"),
    ]);
    for (const [i, image] of [...art.large, ...art.small].entries()) {
        if (!art.cards.has(i + 1)) image.close();
    }

    function save(at, length, story, bytes) {
        try {
            localStorage.setItem(saveKey, JSON.stringify([read(at, length), read(story, bytes)]));
        } catch (error) {
            console.warn("No se pudo guardar la partida.", error);
        }
    }

    // Shared catalogues also name other maps. They get an unused, nonzero handle and no file request.
    const env = {
        engine_host_load_image: (at, length) => paths.get(read(at, length)) ?? 65535,
        engine_host_upload: gpu.upload, engine_host_keep: gpu.keep,
        engine_host_poll: keys.poll, engine_host_toggle_fullscreen: keys.fullscreen, engine_host_show_pointer: keys.pointer,
        engine_host_audio_room: sound.room, engine_host_write_audio: sound.write,
        engine_host_write: page(canvas, memory, art.cards, gpu.write),
        engine_host_draw: (...args) => onlyShots && !shot ? 1 : gpu.draw(...args),
        engine_host_error: () => 0n,
        sky_error: (at, length) => { throw Error(read(at, length)); },
        sky_shot: (at, length) => { shot = read(at, length); },
        sky_save: save,
    };
    wasm = new WebAssembly.Instance(module, {env}).exports;
    wasm.__wasm_call_ctors?.();
    const game = start(wasm, mode);
    gpu.ready();
    let hasSize = false, sizeChanged = false;
    function resize() {
        const {width, height} = canvas.getBoundingClientRect();
        const scale = Math.min(devicePixelRatio, Math.sqrt(5000000 / Math.max(1, width * height)),
            device.limits.maxTextureDimension2D / Math.max(width, height, 1));
        const wide = Math.max(1, Math.round(width * scale));
        const high = Math.max(1, Math.round(height * scale));
        if (hasSize && canvas.width === wide && canvas.height === high) return;
        hasSize = true;
        canvas.width = wide;
        canvas.height = high;
        gpu.resize();
    }
    resize();
    window.addEventListener("resize", () => { sizeChanged = true; }, {signal: events.signal});

    function tick(seconds) {
        // A window can shrink and return to the same size between frames. Keep the cached page then.
        if (sizeChanged) {
            sizeChanged = false;
            resize();
        }
        shot = undefined;
        return wasm.sky_tick(game, seconds);
    }
    function close() {
        events.abort();
        wasm.sky_close(game);
        for (const image of art.cards.values()) image.close();
        device.destroy();
    }
    return {tick, close, resize, queue: device.queue, memory, get shot() { return shot; }};
}
