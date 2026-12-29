// What the measurements of every game share. They run the real page in Chrome.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

// Runs before the page's own code. It counts what the game asks for and changes none of it. The exports of the game begin
// with `name`. `probe.extend` can wrap more of its imports.
export function watch(traced, name) {
    const probe = window.probe = {draws: [], done: [], state: 0, ticks: [], played: 0, bytes: 0, peak: 0, gaps: [], errors: [], warnings: []};
    window.addEventListener("error", event => probe.errors.push(event.message));
    for (const kind of ["warn", "error"]) {
        const real = console[kind];
        console[kind] = (...words) => {
            probe[kind === "warn" ? "warnings" : "errors"].push(words.map(word => word?.message ?? String(word)).join(" "));
            real(...words);
        };
    }
    const add = bytes => { probe.bytes += bytes; probe.peak = Math.max(probe.peak, probe.bytes); };
    const sizes = new WeakMap();
    function owned(prototype, make, size, free) {
        const real = prototype[make];
        prototype[make] = function (options) {
            const made = real.call(this, options), bytes = size(options);
            sizes.set(made, bytes);
            add(bytes);
            return made;
        };
        const drop = free.prototype.destroy;
        free.prototype.destroy = function () { add(-(sizes.get(this) ?? 0)); sizes.delete(this); return drop.call(this); };
    }
    const wide = {rgba16float: 8, rgba8unorm: 4, bgra8unorm: 4, depth32float: 4};
    owned(GPUDevice.prototype, "createBuffer", options => options.size, GPUBuffer);
    owned(GPUDevice.prototype, "createTexture", ({size, format, mipLevelCount = 1, sampleCount = 1}) =>
        size[0] * size[1] * (size[2] ?? 1) * wide[format] * sampleCount * (mipLevelCount > 1 ? 4 / 3 : 1), GPUTexture);
    const decode = window.createImageBitmap;
    window.createImageBitmap = async (...args) => {
        const image = await decode(...args);
        sizes.set(image, image.width * image.height * 4);
        add(sizes.get(image));
        return image;
    };
    const close = ImageBitmap.prototype.close;
    ImageBitmap.prototype.close = function () { add(-(sizes.get(this) ?? 0)); sizes.delete(this); close.call(this); };
    const start = AudioBufferSourceNode.prototype.start;
    let end = 0;
    AudioBufferSourceNode.prototype.start = function (at) {
        const now = this.context.currentTime;
        if (end && now > end + 0.0005) probe.gaps.push([performance.now(), (now - end) * 1000]);
        end = Math.max(now, at) + this.buffer.duration;
        start.call(this, at);
    };
    const finished = GPUQueue.prototype.onSubmittedWorkDone;
    GPUQueue.prototype.onSubmittedWorkDone = function () {
        const work = finished.call(this);
        work.then(() => probe.done.push(performance.now()));
        return work;
    };
    WebAssembly.Instance = new Proxy(WebAssembly.Instance, {construct(Real, [module, {env}]) {
        const {engine_host_draw: draw} = env;
        const instance = new Real(module, {env: {...env, ...probe.extend?.(env),
            engine_host_draw(...args) {
                const drawn = draw(...args);
                probe.draws.push(performance.now());
                probe.count?.(args);
                if (traced) performance.mark("game-draw");
                return drawn;
            },
        }});
        const exports = {...instance.exports};
        probe.wasm = () => exports.memory.buffer.byteLength;
        exports[name + "_start"] = (...args) => probe.handle = instance.exports[name + "_start"](...args);
        exports[name + "_tick"] = (...args) => {
            const from = performance.now();
            probe.played += Math.min(0.05, args[1]);
            probe.state = instance.exports[name + "_tick"](...args);
            probe.ticks.push([from, performance.now() - from]);
            return probe.state;
        };
        probe.finish = () => instance.exports[name + "_finish"](probe.handle);
        return {exports};
    }});
}

export const injected = (run, ...args) => "(" + run + ")(..." + JSON.stringify(args) + ");";

// A desktop, or the size of a Pixel 10 Pro with the processor slowed down four times.
export async function emulate(tab, phone) {
    const [width, height, deviceScaleFactor] = phone === "tablet" ? [1280, 800, 2] : phone ? [915, 412, 3.5] : [1920, 1080, 1];
    await tab("Emulation.setDeviceMetricsOverride", {width, height, deviceScaleFactor, mobile: !!phone, screenWidth: width, screenHeight: height});
    if (!phone) return;
    await tab("Emulation.setTouchEmulationEnabled", {enabled: true, maxTouchPoints: 5});
    await tab("Emulation.setCPUThrottlingRate", {rate: 4});
}

// Returns what ends the trace and writes it next to `output`.
export async function trace(send, events) {
    const seen = [];
    events.on("Tracing.dataCollected", ({value}) => { for (const event of value) seen.push(event); });
    await send("Tracing.start", {transferMode: "ReportEvents", traceConfig: {recordMode: "recordAsMuchAsPossible", includedCategories: [
        "devtools.timeline", "v8", "gpu", "blink.user_timing", "cc", "toplevel", "disabled-by-default-devtools.timeline",
        "disabled-by-default-v8.gc", "disabled-by-default-v8.cpu_profiler", "gpu.dawn", "disabled-by-default-gpu.dawn", "viz",
    ]}});
    return async output => {
        const complete = new Promise(resolve => events.once("Tracing.tracingComplete", resolve));
        await send("Tracing.end");
        await complete;
        writeFileSync(output + ".trace.gz", gzipSync(JSON.stringify({traceEvents: seen})));
    };
}

// What the operating system charges to the page and to Chrome's GPU process. Asking takes time from both, so no frame times
// come from such a run. Returns what stops it and gives the sizes.
export async function sample(send, now) {
    const footprints = [];
    let isOn = true;
    const {processInfo} = await send("SystemInfo.getProcessInfo");
    const pids = processInfo.filter(({type}) => type === "renderer" || type === "GPU");
    const sampler = (async () => {
        while (isOn) {
            const at = await now().catch(() => 0);
            const sizes = pids.map(({id}) => {
                try {
                    return Number(/phys_footprint: (\d+)/.exec(execFileSync("footprint", ["-f", "bytes", String(id)], {encoding: "utf8", stdio: ["ignore", "pipe", "ignore"]}))?.[1] ?? 0);
                } catch { return 0; }
            });
            footprints.push([at, ...sizes]);
            await new Promise(resolve => setTimeout(resolve, 100));
        }
    })();
    return async () => {
        isOn = false;
        await sampler;
        return footprints;
    };
}

const LONG = 33.4;

// Adds to a span of time how its frames went.
export function summarise(span, {draws, ticks, done, gaps, footprints}) {
    const inside = ([at]) => at > span.from && at <= span.to;
    const between = times => times.map((at, i) => [at, at - times[i - 1]]).filter(([at, gap]) => gap && inside([at]));
    const frames = between(draws), long = frames.filter(([, gap]) => gap > LONG);
    Object.assign(span, {
        frames: frames.length, worst: Math.max(...frames.map(([, gap]) => gap)), long: long.length,
        dropped: frames.filter(([, gap]) => gap > 20).length, freezes: long.map(([at, gap]) => [Math.round(at - gap - span.from), Math.round(gap)]),
        gpuWorst: Math.max(...between(done).map(([, gap]) => gap)),
        tick: Math.max(...ticks.filter(inside).map(([, ms]) => ms)),
        silence: gaps.filter(inside).map(([, ms]) => Math.round(ms)),
        footprint: Math.max(0, ...footprints.filter(inside).map(([, ...sizes]) => sizes.reduce((sum, size) => sum + size, 0))),
    });
}

const MB = 1024 * 1024;
export function line(span) {
    return [span.name.padEnd(28), "worst", span.worst.toFixed(0), "ms, over 33 ms", span.long, "of", span.frames,
        "| tick", span.tick.toFixed(0), "| GPU gap", span.gpuWorst.toFixed(0), "| silences", span.silence.join(" ") || "none",
        "| art and geometry", (span.peak / MB).toFixed(0), "MB, after", (span.bytes / MB).toFixed(0), "| wasm", (span.wasm / MB).toFixed(0),
        "| processes", (span.footprint / MB).toFixed(0)].join(" ");
}
