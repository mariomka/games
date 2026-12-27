// Measures the real page while maps end, stories play and pages open. Run against a served build.
// WEB_PORT=18990 node sky-post/web/scenes.mjs OUTPUT.json [--phone] [--trace] [--memory] [--pictures DIR] [--rounds 2] [--only winter|pages]
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { withChrome } from "../../engine/web/tools/chrome.mjs";

const output = process.argv[2];
if (!output?.endsWith(".json")) throw Error("Choose a .json file for the results");
const has = name => process.argv.includes(name);
const after = name => has(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined;
const phone = has("--phone"), traced = has("--trace"), rounds = Number(after("--rounds") ?? 1);
const address = "http://localhost:" + (process.env.WEB_PORT ?? "18996") + "/";
const maps = ["islands", "winter", "storm", "roofs", "desert", "forest", "sea", "moon"];
const first = Math.max(0, maps.indexOf(after("--only")));
const pages = !has("--only") || after("--only") === "pages";
const count = !has("--only") ? maps.length : after("--only") === "pages" ? 0 : 1;
const LONG = 33.4;
const pictures = after("--pictures");
if (pictures) mkdirSync(pictures, {recursive: true});

// Runs before the page's own code. It counts what the game asks for and changes none of it.
function watch(traced, maps) {
    const probe = window.probe = {draws: [], done: [], state: 0, chapter: "", chapters: [], ticks: [], played: 0, late: [], bytes: 0, peak: 0, gaps: [], errors: [], warnings: []};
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
    // A page that was written but whose pictures are not there yet.
    let isPageDue = false;
    const copy = GPUQueue.prototype.copyExternalImageToTexture;
    GPUQueue.prototype.copyExternalImageToTexture = function (from, ...rest) {
        if (from.source instanceof OffscreenCanvas) isPageDue = false;
        return copy.call(this, from, ...rest);
    };
    WebAssembly.Instance = new Proxy(WebAssembly.Instance, {construct(Real, [module, {env}]) {
        const {engine_host_draw: draw, engine_host_write: write, sky_want: want, sky_show: show} = env;
        let wanted;
        const instance = new Real(module, {env: {...env,
            engine_host_write(...args) {
                isPageDue = true;
                write(...args);
            },
            engine_host_draw(...args) {
                const drawn = draw(...args);
                probe.draws.push(performance.now());
                if (isPageDue) probe.late.push(performance.now());
                if (traced) performance.mark("sky-draw");
                return drawn;
            },
            sky_want(map, isNow) {
                wanted = maps[map];
                want(map, isNow);
            },
            sky_show() {
                probe.chapter = wanted;
                probe.chapters.push([performance.now(), wanted]);
                show();
            },
        }});
        const exports = {...instance.exports};
        probe.wasm = () => exports.memory.buffer.byteLength;
        exports.sky_start = (...args) => probe.handle = instance.exports.sky_start(...args);
        exports.sky_tick = (...args) => {
            const from = performance.now();
            probe.played += Math.min(0.05, args[1]);
            probe.state = instance.exports.sky_tick(...args);
            probe.ticks.push([from, performance.now() - from]);
            return probe.state;
        };
        probe.finish = () => instance.exports.sky_finish(probe.handle);
        return {exports};
    }});
}

try { await withChrome(async ({send, tab, evaluate, open, events}) => {
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    const [width, height, deviceScaleFactor] = phone ? [915, 412, 3.5] : [1920, 1080, 1];
    await tab("Emulation.setDeviceMetricsOverride", {width, height, deviceScaleFactor, mobile: phone, screenWidth: width, screenHeight: height});
    if (phone) {
        await tab("Emulation.setTouchEmulationEnabled", {enabled: true, maxTouchPoints: 5});
        await tab("Emulation.setCPUThrottlingRate", {rate: 4});
    }
    const trace = [];
    if (traced) {
        events.on("Tracing.dataCollected", ({value}) => { for (const event of value) trace.push(event); });
        await send("Tracing.start", {transferMode: "ReportEvents", traceConfig: {recordMode: "recordAsMuchAsPossible", includedCategories: [
            "devtools.timeline", "v8", "gpu", "blink.user_timing", "cc", "toplevel", "disabled-by-default-devtools.timeline",
            "disabled-by-default-v8.gc", "disabled-by-default-v8.cpu_profiler", "gpu.dawn", "disabled-by-default-gpu.dawn", "viz",
        ]}});
    }
    await tab("Page.addScriptToEvaluateOnNewDocument", {source: "(" + watch + ")(" + traced + "," + JSON.stringify(maps) + ")"});
    const HEADER = "correo-del-cielo 1\n";
    const story = HEADER + "map " + maps[first] + "\nbegun 1\nseen 1\n";
    await tab("Page.addScriptToEvaluateOnNewDocument", {source:
        "if (!localStorage.length) localStorage.setItem('correo-del-cielo.v1', " + JSON.stringify(JSON.stringify([
            ...maps.map(() => HEADER + "letters 63\nstamps 1023\n"), story])) + ")"});
    await open(address);

    const keys = {Space: " ", Enter: "Enter", Escape: "Escape", KeyS: "s", KeyD: "d", KeyW: "w"};
    async function press(code, held = 70) {
        const key = {code, key: keys[code]};
        await tab("Input.dispatchKeyEvent", {type: "rawKeyDown", ...key});
        await wait(held);
        await tab("Input.dispatchKeyEvent", {type: "keyUp", ...key});
        await wait(120);
    }
    const now = () => evaluate(() => performance.now());
    const state = () => evaluate(() => {
        const cover = document.querySelector("main"), {state, chapter, draws, errors, played} = window.probe;
        if (errors.length || document.querySelector("a:not([hidden])")) throw Error("The game failed: " + errors + cover.textContent);
        return {state, chapter, played, ready: cover.hidden, draws: draws.length};
    });
    async function until(test, seconds = 60) {
        for (const end = Date.now() + seconds * 1000; Date.now() < end;) {
            const seen = await state();
            if (test(seen)) return seen;
            await wait(50);
        }
        throw Error("Nothing happened in " + seconds + " s: " + JSON.stringify({...await state(), warnings: await evaluate(() => window.probe.warnings)}));
    }
    let taken = 0;
    // Looks at what was measured. It disturbs the frames, so it is for a run of its own.
    async function look(name) {
        if (!pictures) return;
        const {data} = await tab("Page.captureScreenshot", {format: "png"});
        writeFileSync(join(pictures, String(++taken).padStart(2, "0") + "-" + name + ".png"), Buffer.from(data, "base64"));
    }
    const phases = [];
    async function phase(name, run) {
        const from = await now();
        const chapterAtStart = (await state()).chapter;
        await evaluate(() => { window.probe.peak = window.probe.bytes; });
        await run(chapterAtStart);
        const {bytes, peak, wasm} = await evaluate(() => ({bytes: window.probe.bytes, peak: window.probe.peak, wasm: window.probe.wasm()}));
        phases.push({name, from, to: await now(), bytes, peak, wasm});
        console.error(name, Math.round(phases.at(-1).to - from) + " ms");
    }
    async function play() {
        for (let n = 0; n < 40 && (await state()).state !== 1; n++) await press(n % 2 ? "Enter" : "Space", 40);
        await until(seen => seen.state === 1);
    }

    // What the operating system charges to the page and to Chrome's GPU process. Asking takes time
    // from both, so no frame times come from such a run.
    let sampling = has("--memory"), footprints = [];
    const {processInfo} = await send("SystemInfo.getProcessInfo");
    const pids = processInfo.filter(({type}) => type === "renderer" || type === "GPU");
    const sampler = (async () => {
        while (sampling) {
            const at = await now().catch(() => 0);
            const sizes = pids.map(({id}) => {
                try {
                    return Number(/phys_footprint: (\d+)/.exec(execFileSync("footprint", ["-f", "bytes", String(id)], {encoding: "utf8", stdio: ["ignore", "pipe", "ignore"]}))?.[1] ?? 0);
                } catch { return 0; }
            });
            footprints.push([at, ...sizes]);
            await wait(100);
        }
    })();

    await until(seen => seen.ready);
    await wait(1000);
    for (let round = 1; count && round <= rounds; round++) {
        if (round > 1) await press("KeyS");
        await play();
        for (let n = first; n < first + count; n++) {
            await wait(1500);
            await phase("round " + round + ": " + maps[n] + " to " + (maps[n + 1] ?? "title"), async chapter => {
                await evaluate(() => window.probe.finish());
                // The end page takes no press for a while of game time, and a stall counts little there.
                const played = await evaluate(() => window.probe.played);
                await until(seen => seen.played > played + 2.2);
                await press("Space");
                if (maps[n + 1]) await until(seen => seen.state === 1 && seen.chapter === maps[n + 1], 120);
                else await until(seen => seen.chapter !== chapter, 120);
                await wait(1500);
            });
        }
    }
    if (pages) {
        // The first key wakes the sound, which costs a long frame of its own. It also leaves the seats.
        await press("Escape");
        await wait(1500);
        for (let n = 0; n < 3; n++) await press("KeyS");
        await look("title");
        await phase("map selector", async () => {
            await press("Space");
            const shown = new Set();
            for (let n = 0; n < maps.length; n++) {
                await wait(1500);
                await look("maps");
                shown.add((await state()).chapter);
                await press("KeyD");
            }
            if (shown.size !== maps.length) throw Error("The selector showed only " + [...shown]);
            await wait(1500);
            await press("Escape");
            await wait(1500);
        });
        for (let n = 0; n < 4; n++) await press("KeyS");
        await press("Space");
        await look("keepsakes");
        for (const name of ["letters", "album"]) {
            await phase(name, async () => {
                await press("Space");
                for (let n = 0; n < 8; n++) { await wait(500); if (n % 4 === 0) await look(name); await press("KeyD"); }
                await press("Escape");
                await wait(500);
            });
            await look("keepsakes");
            await press("KeyS");
        }
    }
    sampling = false;
    await sampler;
    if (traced) {
        const complete = new Promise(resolve => events.once("Tracing.tracingComplete", resolve));
        await send("Tracing.end");
        await complete;
        writeFileSync(output + ".trace.gz", gzipSync(JSON.stringify({traceEvents: trace})));
    }
    const {draws, ticks, done, gaps, late, chapters} = await evaluate(() => {
        const {draws, ticks, done, gaps, late, chapters} = window.probe;
        return {draws, ticks, done, gaps, late, chapters};
    });
    const between = (times, {from, to}) => times.map((at, i) => [at, at - times[i - 1]]).filter(([at, gap]) => gap && at > from && at <= to);
    const MB = 1024 * 1024;
    for (const span of phases) {
        const frames = between(draws, span), long = frames.filter(([, gap]) => gap > LONG);
        const inside = ([at]) => at > span.from && at <= span.to;
        Object.assign(span, {
            frames: frames.length, worst: Math.max(...frames.map(([, gap]) => gap)), long: long.length,
            dropped: frames.filter(([, gap]) => gap > 20).length, freezes: long.map(([at, gap]) => [Math.round(at - gap - span.from), Math.round(gap)]),
            gpuWorst: Math.max(...between(done, span).map(([, gap]) => gap)),
            tick: Math.max(...ticks.filter(inside).map(([, ms]) => ms)),
            silence: gaps.filter(inside).map(([, ms]) => Math.round(ms)),
            late: late.filter(at => inside([at])).map(at => Math.round(at - span.from)),
            footprint: Math.max(0, ...footprints.filter(inside).map(([, ...sizes]) => sizes.reduce((sum, size) => sum + size, 0))),
        });
        console.log([span.name.padEnd(28), "worst", span.worst.toFixed(0), "ms, over 33 ms", span.long, "of", span.frames,
            "| tick", span.tick.toFixed(0), "| GPU gap", span.gpuWorst.toFixed(0), "| silences", span.silence.join(" ") || "none",
            "| frames with a late page", span.late.length,
            "| art and geometry", (span.peak / MB).toFixed(0), "MB, after", (span.bytes / MB).toFixed(0), "| wasm", (span.wasm / MB).toFixed(0),
            "| processes", (span.footprint / MB).toFixed(0)].join(" "));
    }
    writeFileSync(output, JSON.stringify({phone, phases, chapters, footprints}, null, 1));
});
} catch (error) {
    console.log("FAILED " + error.message);
    writeFileSync(output, JSON.stringify({phone, failure: error.message}, null, 1));
    process.exitCode = 1;
}
