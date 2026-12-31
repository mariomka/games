import { drawingSize } from "./display.mjs";
import { renderer } from "./renderer.mjs";

// How long the browser may take to give a GPU back, and how often it is asked in a row.
const CONNECT_MS = 6000, TRIES = 3;
// More losses than this within a minute and it will not get better.
const LOSSES = 3;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export function within(promise, ms, what) {
    let timer;
    const end = new Promise((_, reject) => { timer = setTimeout(() => reject(Error(what + " did not answer")), ms); });
    return Promise.race([promise, end]).finally(() => clearTimeout(timer));
}

// The GPU of a game, and a new one whenever it gets lost. `code` is a promise of the shader and
// `measure` hears the size of the canvas in pixels before it changes.
export function graphics(canvas, {memory, code, phone, rotates = phone, signal, measure = () => {}}) {
    let device, gpu, lost = false, losses = [], connection = 0;

    function resize(force = false) {
        // A tablet can turn the canvas sideways and still use desktop rendering quality.
        const {width, height} = rotates ? {width: canvas.clientWidth, height: canvas.clientHeight} : canvas.getBoundingClientRect();
        const [wide, high] = drawingSize(width, height, devicePixelRatio, device.limits.maxTextureDimension2D, phone);
        measure(wide, high);
        if (!force && canvas.width === wide && canvas.height === high) return;
        canvas.width = wide;
        canvas.height = high;
        gpu.resize();
    }
    async function connect() {
        const mine = ++connection;
        const adapter = await navigator.gpu.requestAdapter();
        signal.throwIfAborted();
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
        }, {signal});
        const made = await renderer(canvas, next, memory, code, phone);
        if (mine !== connection) return;
        gpu = made;
        lost = false;
        resize(true);
    }
    // Whoever draws has to bring everything again. Returns whether there is a new one.
    async function reconnect() {
        const now = performance.now();
        losses = [...losses.filter(at => now - at < 60000), now];
        if (losses.length > LOSSES) throw Error("The GPU was lost " + losses.length + " times");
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
            if (signal.aborted) return false;
        }
        return !signal.aborted;
    }
    function close() {
        connection++;
        device?.destroy();
    }
    return {
        connect, reconnect, resize, close,
        // It does not finish its frames. Start over with a new one.
        lose: () => { lost = true; },
        get isLost() { return lost; }, get gpu() { return gpu; }, get queue() { return device?.queue; },
    };
}
